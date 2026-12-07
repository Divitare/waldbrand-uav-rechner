/* ===================================================================
   Kenngrößen für Anforderungen und Entwurfsvorschläge
   - baseResult(P, comps): Grundergebnis am Auslegungstag (klarer Himmel),
     wie es die Oberfläche anzeigt
   - lazyResult(P, comps): dasselbe, aber jede Teilrechnung erst bei Bedarf
     (für den Optimierer: nur, was Ziel und Bedingungen brauchen)
   - KENN: Ergebnisgrößen mit Bezeichnung, Einheit, besserer Richtung und
     Rechenaufwand ('case' Rechenfall, 'day' Tagesbilanz, 'mid' bis 50 ms,
     'high' Schwingungsrechnung, etwa 0,5 s)
   - DESIGN_CHECKS: Grundbedingungen, ohne die ein Entwurf nicht taugt
     (dieselben Grenzen wie die kritischen Hinweise der Übersicht)
   =================================================================== */
const pConsC = C => C.pProp + C.comp.always + C.comp.mission + C.comp.day;
function dayTotals(ser) {
  let eSol = 0, eCons = 0, eNight = 0, peak = 0, cold = 0;
  for (let i = 0; i < NSTEP; i++) { eSol += ser.ps[i] * DT; eCons += ser.pc[i] * DT; if (ser.ps[i] < ser.pc[i]) eNight += (ser.pc[i] - ser.ps[i]) * DT; peak = Math.max(peak, ser.ps[i]); cold += ser.cold[i]; }
  return { eSol, eCons, eNight, peak, cold: cold * DT };
}
function baseResult(P, comps, ov) {
  const C = buildCase(P, comps, undefined, ov), n = dayOfYear(P.date), y = yearOf(P.date);
  const e = envClear(P, n, y), ser = daySeries(C, e);
  const mis = mission(C, ser, ser, true), per = periodic(C, ser, true), margin = missionMargin(C, ser);
  const pc = powerCurve(C), so = sora(P, C.m), mp = missionPerf(C);
  return { P, comps, C, n, y, e, ser, mis, per, margin, pc, so, mp, ...dayTotals(ser) };
}
function lazyResult(P, comps) {
  const R = { P, comps, C: buildCase(P, comps), extra: {} };
  const lazy = (k, f) => Object.defineProperty(R, k, { configurable: true, enumerable: true, get() { const v = f(); Object.defineProperty(R, k, { value: v, enumerable: true }); return v; } });
  lazy('n', () => dayOfYear(P.date)); lazy('y', () => yearOf(P.date));
  lazy('e', () => envClear(P, R.n, R.y)); lazy('ser', () => daySeries(R.C, R.e));
  lazy('mis', () => mission(R.C, R.ser, R.ser, true)); lazy('per', () => periodic(R.C, R.ser, true)); lazy('margin', () => missionMargin(R.C, R.ser));
  lazy('pc', () => powerCurve(R.C)); lazy('so', () => sora(P, R.C.m)); lazy('mp', () => missionPerf(R.C));
  lazy('tot', () => dayTotals(R.ser));
  for (const k of ['eSol', 'eCons', 'eNight', 'peak', 'cold']) lazy(k, () => R.tot[k]);
  return R;
}
// Teure Zusatzrechnungen je Ergebnis nur einmal
const extraOf = (R, k, f) => { R.extra = R.extra || {}; if (!(k in R.extra)) R.extra[k] = f(); return R.extra[k]; };
const sailNum = so => (so && so.sail ? ROMAN[so.sail] : 7);
// Reynoldszahl an der Flügelspitze im Reiseflug
const tipRe = C => C.P.v * C.pf.ct / C.nu;
/* Grundbedingung „Ruder reichen“ (Ansicht Ruder, controls.js), jeweils mit Reserve:
   Höhenruder in allen Fällen höchstens 80 % des Vollausschlags; Rollen Level 1 nach MIL-F-8785C Klasse I
   (60° in 1,7 s im Reiseflug, 30° in 1,3 s im Anflug); Querruderumkehr über 1,2·V_max; Seitenruder bei Seitenwind,
   Antriebsdrall und negativem Wendemoment höchstens 80 % des Vollausschlags. Verletzung als bezogener Abstand. */
function ctrlCheck(R) {
  return extraOf(R, 'ctrlChk', () => {
    const C = R.C, P = R.P, items = []; let v = 0;
    let cs; try { cs = controlSurfaces(C, flightDynamics(C), { lite: true }); } catch (e) { return { v: 1, items: [{ k: 'err', l: 'Ruderrechnung', txt: 'Ruderrechnung nicht möglich' }] }; }
    const eA = 0.8 * P.elevMax, eW = cs.elev.cases.reduce((x, c) => (Math.abs(c.deg) > Math.abs(x.deg) ? c : x), cs.elev.cases[0]);
    if (Math.abs(eW.deg) > eA) { v += (Math.abs(eW.deg) - eA) / Math.max(1, P.elevMax); items.push({ k: 'elev', l: 'Höhenruder', txt: `Höhenruder braucht ${fmtDe(Math.abs(eW.deg), 0)}° (${eW.name}), mit Reserve verfügbar ${fmtDe(eA, 0)}°` }); }
    const rl = (r, tReq, l) => { if (!(r.t <= tReq)) { v += fin(r.t) ? (r.t - tReq) / tReq : 1; items.push({ k: 'roll', l: 'Rollen', txt: `${l}: ${fin(r.t) ? fmtDe(r.t, 1) + ' s' : 'nicht erreicht'}, gefordert ${fmtDe(tReq, 1)} s (MIL-F-8785C, Level 1)` }); } };
    rl(cs.ail.rB, 1.7, 'Rollen auf 60° im Reiseflug'); rl(cs.ail.rC, 1.3, 'Rollen auf 30° im Anflug');
    const vR = 1.2 * P.vmax;
    if (cs.ail.VR < vR) { v += (vR - cs.ail.VR) / vR; items.push({ k: 'rev', l: 'Querruderumkehr', txt: `Querruderumkehr bei ${fmtDe(cs.ail.VR, 0)} m/s unter 1,2 × V_max = ${fmtDe(vR, 0)} m/s` }); }
    const rA = 0.8 * P.rudMax;
    if (cs.rud.maxDeg > rA) { v += (cs.rud.maxDeg - rA) / Math.max(1, P.rudMax); items.push({ k: 'rud', l: 'Seitenruder', txt: `Seitenruder braucht ${fmtDe(cs.rud.maxDeg, 0)}°, mit Reserve verfügbar ${fmtDe(rA, 0)}°` }); }
    return { v, items, cs };
  });
}
// Für die Prüfung „flatterfrei bis 1,2·V_D“ genügt die Suche bis knapp darüber, im selben Fahrtraster wie die
// volle Rechnung (24 Schritte bis max(3·V_max, 60 m/s)); liegt die volle Rechnung schon vor, gilt sie
function flutterCheckAe(R) {
  if (R.extra && R.extra.ae) return R.extra.ae;
  return extraOf(R, 'aeChk', () => {
    const vr = 1.2 * R.P.vmax, vFull = Math.max(3 * R.P.vmax, 60), vTop = 1.02 * vr;
    return vTop >= vFull ? extraOf(R, 'ae', () => aeroelastic(R.C, { nStep: 24 })) : aeroelastic(R.C, { nStep: Math.ceil(24 * vTop / vFull), vMax: vTop });
  });
}
// [Schlüssel, Bezeichnung, Einheit, Nachkommastellen, besser (+1 mehr, −1 weniger, 0 keins), Aufwand, Wert, Erläuterung]
const KENN = [
  ['mass', 'Abflugmasse', 'kg', 2, -1, 'case', R => R.C.m],
  ['mStruct', 'Strukturmasse', 'kg', 2, -1, 'case', R => R.C.mass.struct],
  ['payload', 'Nutzlast (Sensorik und Zusatz)', 'kg', 2, 1, 'case', R => (R.C.mass.byGroup ? R.C.mass.byGroup.sens || 0 : 0)],
  ['pCruise', 'Leistung Reiseflug', 'W', 1, -1, 'case', R => pConsC(R.C)],
  ['pProp', 'Antriebsleistung', 'W', 1, -1, 'case', R => R.C.pProp],
  ['ld', 'Gleitzahl', '', 1, 1, 'case', R => R.C.lvl.LD],
  ['wingLoad', 'Flächenbelastung', 'kg/m²', 2, 0, 'case', R => R.C.m / R.C.pf.S],
  ['ar', 'Streckung', '', 1, 0, 'case', R => R.C.pf.AR],
  ['vs', 'Mindestfahrt', 'm/s', 2, -1, 'case', R => R.C.vs],
  ['vRatio', 'Reise / Mindestfahrt', '', 2, 1, 'case', R => R.P.v / R.C.vs],
  ['sm', 'Stabilitätsmaß', '% MAC', 1, 0, 'case', R => R.C.bal.sm * 100],
  ['ballast', 'Trimmballast', 'g', 0, -1, 'case', R => R.C.bal.ballast * 1000],
  ['etaVmax', 'Leitwerkswirkung bei V_max', '%', 0, 1, 'case', R => { const t = R.C.struct && R.C.struct.tail, p = t && (t.boom || t.cone); return p ? 100 * Math.min(p.etaH, p.etaV) : NaN; }, 'kleinerer Wert von Höhen- und Seitenleitwerk, elastischer Träger bzw. Rumpfröhre'],
  ['cap', 'Akkuenergie (kälteste Stunde)', 'Wh', 0, 1, 'case', R => R.C.cap],
  ['solarA', 'Aktive Zellfläche', 'm²', 2, 1, 'case', R => R.C.solar.a + R.C.solar.ht.a],
  ['nSol', 'Solarzellen Flügel', '', 0, 1, 'case', R => R.C.solar.n],
  ['wire', 'Kabelmasse', 'kg', 2, -1, 'case', R => R.C.mass.wire],
  ['sail', 'SAIL', '', 0, -1, 'case', R => sailNum(R.so), 'I bis VI; 7 heißt über VI'],
  ['grc', 'Bodenrisikoklasse (final)', '', 0, -1, 'case', R => R.so.fgrc],
  ['ke', 'Kinetische Energie (SORA)', 'kJ', 1, -1, 'case', R => R.so.ke / 1000],
  ['rateIr', 'Flächenleistung Wärmebild', 'km²/h', 2, 1, 'case', R => R.mp.rateIr],
  ['windHold', 'Wind gehalten (Anteil der Zeit)', '%', 0, 1, 'case', R => R.mp.ws.pHold * 100],
  ['eSol', 'Solarertrag Auslegungstag', 'Wh', 0, 1, 'day', R => R.eSol],
  ['socMin', 'Ladezustand mindestens im Einsatz', '%', 0, 1, 'day', R => (R.mis ? R.mis.minE / Math.max(1e-9, R.mis.cap) * 100 : NaN)],
  ['endur', 'Ausdauer ab Start', 'h', 1, 1, 'day', R => (R.mis ? (R.mis.endur ?? 48) : NaN)],
  ['tExc', 'Excess Time', 'h', 2, 1, 'day', R => (fin(R.per.tExc) ? R.per.tExc : R.per.tExc === Infinity ? 24 : -24)],
  ['margin', 'Leistungsreserve', 'W', 1, 1, 'day', R => (R.margin.w == null ? NaN : R.margin.w)],
  ['vfWing', 'Flattern Flügel (eingespannt)', 'm/s', 0, 1, 'mid', R => { const A = extraOf(R, 'ae', () => aeroelastic(R.C, { nStep: 24 })); return A.flutter.vf || A.vMax || 2.64 * R.P.vmax; }],
  ['blur', 'Bewegungsunschärfe Wärmebild (3σ)', 'px', 2, -1, 'mid', R => 3 * extraOf(R, 'img', () => imageStability(R.C, {})).ir.blurE],
  ['roc', 'Steigen bei Reserve, Vollgas', 'm/s', 2, 1, 'mid', R => extraOf(R, 'batt', () => battReport(R.C)).climbRes.roc],
  ['vfMin', 'Flattersicherheit (alle Fälle)', '× 1,2·V_D', 2, 1, 'high', R => { const V = extraOf(R, 'vib', () => vibAnalysis(R.C)); return V.vfMin ? V.vfMin / V.vReq : 3; }, 'kleinste Flatter- oder Divergenzgeschwindigkeit aller Fälle durch 1,2·V_D; 3 heißt nichts gefunden']
].map(([key, l, u, d, dir, cost, get, note]) => ({ key, l, u, d, dir, cost, get, note }));
// Typische Größe je Kenngröße: Bezug der Verletzung, wenn eine Grenze bei oder nahe null liegt (z. B. Excess Time ≥ 0 h)
const KENN_SC = { mass: 1, mStruct: 0.5, payload: 0.2, pCruise: 10, pProp: 10, ld: 1, wingLoad: 0.5, ar: 1, vs: 1, vRatio: 0.1, sm: 2, ballast: 20, etaVmax: 2, cap: 50, solarA: 0.1, nSol: 4, wire: 0.1, sail: 1, grc: 1, ke: 1, rateIr: 0.5, windHold: 5, eSol: 100, socMin: 10, endur: 1, tExc: 1, margin: 10, vfWing: 5, blur: 0.2, roc: 0.3, vfMin: 0.1 };
KENN.forEach(k => { k.sc = KENN_SC[k.key] || 0; });
const KENN_BY = Object.fromEntries(KENN.map(k => [k.key, k]));
// Für die Entwurfssuche: Kenngröße ohne Plateau. Reicht die Solarleistung nie für den Verbrauch (kein Gleichgewicht),
// meldet die Excess Time pauschal −24 h; hier zählt dann zusätzlich, wie weit die beste Stunde vom Gleichgewicht
// entfernt ist (−24 h − 24 h · (1 − max P_Solar/P_Verbrauch)). So findet die Suche aus dem Plateau heraus.
function kennGraded(R, key, v) {
  if (key === 'tExc' && R && R.per && R.per.reason === 'nosolar' && R.ser) {
    const { ps, pc } = R.ser; let q = 0;
    for (let i = 0; i < ps.length; i++) if (pc[i] > 0) q = Math.max(q, ps[i] / pc[i]);
    return -24 - 24 * (1 - Math.min(1, q));
  }
  return v;
}
function kennValue(R, key) {
  const k = KENN_BY[key]; if (!k) return NaN;
  try { const v = k.get(R); return fin(v) ? v : NaN; } catch (e) { return NaN; }
}
// Grundbedingungen: Verletzung als dimensionsloser Abstand (0 = erfüllt)
const DESIGN_CHECKS = [
  { key: 'build', l: 'Baubar: Propeller frei, Leitwerk und Rumpf stimmig', cost: 'case', on: true, fixed: true, viol: R => (R.C.bau ? R.C.bau.viol : 0), items: R => (R.C.bau ? R.C.bau.crit.map(i => ({ k: i.k, l: i.l, txt: i.txt })) : []) },
  { key: 'mtom', l: 'Abflugmasse höchstens die zulässige', cost: 'case', on: true, viol: R => Math.max(0, (R.C.m - R.P.mtomLimit) / R.P.mtomLimit) },
  { key: 'stall', l: 'Reise mindestens 1,25 × Mindestfahrt', cost: 'case', on: true, viol: R => Math.max(0, (1.25 - R.P.v / R.C.vs) / 1.25) },
  { key: 'sm', l: 'Stabilitätsmaß mindestens 3 % MAC', cost: 'case', on: true, viol: R => Math.max(0, (0.03 - R.C.bal.sm) / 0.03) },
  { key: 'cells', l: 'Gewünschte Zellen passen auf den Flügel', cost: 'case', on: true, viol: R => {
    const so = R.C.solar; let v = 0;
    if (!so.fits) v += so.mode === 'count' ? Math.max(0.01, (so.want - so.n) / Math.max(1, so.want)) : Math.max(0.01, (so.a - so.max.a) / Math.max(1e-6, so.a));
    // eingegebene Fläche auf dem Höhenleitwerk größer als ganze Module dort belegen können (frei eingegebene Fläche)
    if (so.mode === 'area' && so.ht.want > so.ht.max + 1e-9) v += Math.max(0.01, (so.ht.want - so.ht.max) / so.ht.want);
    return v;
  } },
  { key: 'mission', l: 'Einsatz am Auslegungstag gelingt', cost: 'day', on: true, viol: R => (R.mis && R.mis.ok ? 0 : R.margin.w != null && R.margin.w < 0 ? Math.min(1, -R.margin.w / Math.max(1, pConsC(R.C))) : 1) },
  { key: 'flutter', l: 'Flügel flatterfrei bis 1,2 × V_D, keine Divergenz', cost: 'mid', on: true, viol: R => { const A = flutterCheckAe(R), vr = 1.2 * R.P.vmax; let v = 0; if (!A.okF && A.flutter.vf) v += Math.max(0.01, (vr - A.flutter.vf) / vr); if (!A.okD && fin(A.VD)) v += Math.max(0.01, (vr - A.VD) / vr); return v; } },
  { key: 'ctrl', l: 'Ruder reichen: Höhen-, Quer- und Seitenruder mit Reserve', cost: 'mid', on: true, viol: R => ctrlCheck(R).v, items: R => ctrlCheck(R).items },
  { key: 'tip', l: 'Flügelspitze nicht zu klein (Reynoldszahl)', cost: 'case', on: true, viol: R => { const re = tipRe(R.C), q = R.P.reTipMin ?? 60000; return q > 0 ? Math.max(0, (q - re) / q) : 0; }, items: R => { const re = tipRe(R.C), q = R.P.reTipMin ?? 60000; return q > 0 && re < q ? [{ k: 'tip', l: 'Reynoldszahl an der Spitze', txt: `Spitze ${fmtDe(R.C.pf.ct * 100, 1)} cm tief: Reynoldszahl ${fmtDe(re / 1000, 0)} Tsd. unter ${fmtDe(q / 1000, 0)} Tsd. – laminare Ablöseblasen, unsichere Polaren, schwer zu bauen` }] : []; } },
  { key: 'exc', l: 'Excess Time mindestens die geforderte', cost: 'day', on: false, viol: R => { const t = kennGraded(R, 'tExc', kennValue(R, 'tExc')); return fin(t) ? Math.max(0, (R.P.tExcReq - t) / Math.max(1, R.P.tExcReq)) : 1; } }
];
