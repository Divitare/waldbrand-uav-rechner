/* ===================================================================
   Ruder: Querruder, Höhenruder, Seitenruder
   - Ruderwirksamkeit (Profiltheorie dünner Profile, Glauert): τ = 1 − (θ_h − sin θ_h)/π,
     θ_h = arccos(2E − 1), E = Rudertiefe/Profiltiefe; Abminderung η_δ für große
     Ausschläge nach DATCOM 6.1.1.1 (zusammengefasst bei Olson, NASA/TM-2015-218489).
   - Querruder aus dem Wirbelgitter (antimetrische Lösung über die Ruderspannweite),
     Rollmoment und induziertes Giermoment in der Trefftz-Ebene (negatives Wendemoment).
   - Rollleistung: Einfreiheitsgrad-Rollbewegung mit Rolldämpfung (Etkin & Reid 1996),
     Forderung MIL-F-8785C Klasse I: Kat. B 60° in 1,7 s, Kat. C 30° in 1,3 s (Level 1).
   - Querruder am elastischen Flügel: stationäres Rollen mit Biege-Torsions-Balken,
     Wirksamkeit und Umkehrgeschwindigkeit (Wright & Cooper 2015, Kap. 8).
   - Höhenruder: Trimmung aus dem Momentengleichgewicht (mit Schubmoment, Strahl,
     nachgiebigem Träger), Ausschlag je g (Etkin & Reid), Schwerpunkttoleranz.
   - Seitenruder: stationärer Schiebeflug bei Seitenwind (Nelson 1998), Drall- und
     Momententrimmung des Antriebs.
   - Gelenkmomente nach der Profiltheorie (Glauert 1927; Abschätzung nach oben); die Beiwerte des Höhenruders aus SYMFLP nur,
     wenn „Gelenkmoment Höhenruder“ auf DATCOM steht (Vorgabe Formel, damit der Servo konservativ bleibt; ältere DATCOM-Ergebnisse
     ohne eigene Wahl: wie die Höhenruderwirkung, datcom.js dcmWahl). Ruderwirkung mit DATCOM-Vorrang: Höhenruder aus SYMFLP,
     Querruder aus ASYFLP.
   =================================================================== */
function flapTau(E) { if (E >= 0.999) return 1; const th = Math.acos(clamp(2 * E - 1, -1, 1)); return 1 - (th - Math.sin(th)) / Math.PI; }
function flapEta(dDeg, allMoving) { if (allMoving) return 1; const d = Math.abs(dDeg); return d <= 12 ? 0.85 : d >= 30 ? 0.55 : 0.85 - 0.3 * (d - 12) / 18; }
// Rudergeometrie aus den Eingaben, überall gleich begrenzt (Ruderrechnung, Servos, Kabel, Zellbelegung, Schwingungen,
// Zeichnungen, CAD): Querruder η₀ … η₁ mit Tiefe E und nSeg Segmenten je Seite, Höhenruder Ee (1 = Pendelruder mit
// Drehachse bei pivot), Seitenruder Er
function ctrlGeom(P) {
  const e0 = clamp(P.ailEta0 ?? 0.5, 0.1, 0.95), e1 = clamp(P.ailEta1 ?? 0.95, e0 + 0.02, 1), Ee = clamp(P.elevCf ?? 0.35, 0.1, 1);
  return { e0, e1, E: clamp(P.ailCf ?? 0.25, 0.05, 0.6), nSeg: clamp(Math.round(P.nAilSeg || 1), 1, 8), Ee, allE: Ee >= 0.999, pivot: clamp((P.elevPivot ?? 23) / 100, 0.1, 0.6), Er: clamp(P.rudCf ?? 0.4, 0.1, 0.9) };
}
// Aussparungen der Leitwerksruder (Fehlerliste L2): das Höhenruder bleibt um Träger bzw. Seitenleitwerk frei (halbe Breite y_A:
// Trägerradius bzw. halbe Dicke der Flossenwurzel, T-Leitwerk: der Flossenspitze, + 3 mm; Doppelträger: an den Trägern; Pendelruder
// am T-Leitwerk ohne Aussparung), das Seitenruder um die Bahn der Höhenruder-Hinterkante bei Vollausschlag + 5 mm (Normalleitwerk und
// Doppelträger unten ab z₀, T-Leitwerk oben bis z₁). Wirksamkeit anteilig zur Ruderspannweite: k_H = 1 − 2·y_A/b_H, k_S = 1 − h_A/b_S
function ctrlCuts(C) {
  const P = C.P, tg = C.tail, cf = C.cfg, rg = ctrlGeom(P), T = cf.tail === 'T', tF = 0.5 * (C.tfoil ? C.tfoil.t : 0.1) * (T ? tg.cvT : tg.cvR);
  const yC = (T ? tF : Math.max(cf.nBoom ? P.boomD / 2 : 0, tF)) + 0.003, cutE = T && rg.allE ? 0 : 2 * yC;
  const ce = rg.allE ? (1 - rg.pivot) * tg.ch : rg.Ee * tg.ch, hC = Math.min(0.5 * tg.bv, ce * Math.sin((P.elevMax || 0) * DEG) + 0.005);
  return { yC, cutE, hC, kE: clamp(1 - cutE / tg.bh, 0.5, 1), kR: 1 - hC / tg.bv, z0: T ? 0 : hC, z1: T ? tg.bv - hC : tg.bv, top: T };
}
// ∫c_f dy, ∫c_f² dy und ∫c_f³ dy eines Ruders mit fester relativer Tiefe E zwischen η_a und η_b (Simpson je geradem Abschnitt, Knick
// als Stützstelle: exakt für gerade Kanten, auch c_f³, elliptisch 16 Teilstücke); Gelenkmoment H = q·C_h·∫c_f² dy,
// wirksame Rudertiefe c_f = ∫c_f² dy / ∫c_f dy; Drehträgheit des Ruders um seine Achse ∝ ∫c_f³ dy (vib.js, Ruderdrehfrequenz)
function flapStrip(pf, E, ea, eb) {
  const h = pf.b / 2, cuts = [ea, eb], K = pf.type === 'ellip' ? 16 : 1;
  if (pf.type === 'rect_taper' && pf.e > ea && pf.e < eb) cuts.splice(1, 0, pf.e);
  let S = 0, I2 = 0, I3 = 0;
  for (let i = 0; i + 1 < cuts.length; i++) for (let k = 0; k < K; k++) {
    const u = cuts[i] + (cuts[i + 1] - cuts[i]) * k / K, v = cuts[i] + (cuts[i + 1] - cuts[i]) * (k + 1) / K, dy = (v - u) * h, c = [u, (u + v) / 2, v].map(e => E * pf.chordAt(e));
    S += dy * (c[0] + 4 * c[1] + c[2]) / 6; I2 += dy * (c[0] * c[0] + 4 * c[1] * c[1] + c[2] * c[2]) / 6; I3 += dy * (c[0] ** 3 + 4 * c[1] ** 3 + c[2] ** 3) / 6;
  }
  return { S, I2, I3, cf: S > 0 ? I2 / S : 0 };
}
// Seitenruder mit fester relativer Tiefe E auf dem flächentreuen Trapez des Seitenleitwerks (Tiefe linear über die Höhe) zwischen
// z_a und z_b über dem Fuß: ∫c_f dz, ∫c_f² dz und ∫c_f³ dz exakt; über die ganze Höhe c_f = E·MAC
function finStrip(tg, E, za, zb) {
  const c = z => E * tg.cvR * (1 - (1 - VT_TAPER) * z / tg.bv), a = c(za), b = c(zb), dz = Math.max(0, zb - za);
  const S = dz * (a + b) / 2, I2 = dz * (a * a + a * b + b * b) / 3, I3 = dz * (a + b) * (a * a + b * b) / 4;
  return { S, I2, I3, cf: S > 0 ? I2 / S : 0 };
}
// Gelenkmomentbeiwerte (je rad, bezogen auf q·c_R² je Meter Spannweite), Auftrieb und Moment um c/4 je rad Ruderausschlag
// Gelenkmomentbeiwerte hängen nur von E ab: einmal je Rudertiefe rechnen (die Reihe hat 4000 Glieder)
const hingeCache = new Map();
function hingeCoef(E) {
  const kE = Math.round(E * 1e6) / 1e6; let hc = hingeCache.get(kE); if (hc) return hc;
  hc = hingeCoef0(kE); if (hingeCache.size > 2000) hingeCache.clear(); hingeCache.set(kE, hc); return hc;
}
function hingeCoef0(E) {
  if (E >= 0.999) return { Ca: -Math.PI / 2, Cd: -Math.PI / 2, CLd: 2 * Math.PI, Cmd: 0, th: 0 };
  const th = Math.acos(clamp(2 * E - 1, -1, 1)), ch = Math.cos(th), E2 = E * E;
  const F = t => ch * (t + Math.sin(t)) - (Math.sin(t) + t / 2 + Math.sin(2 * t) / 4);   // ∫(1 + cosθ)(cosθh − cosθ)dθ
  const Ia = F(Math.PI) - F(th);
  const ss = (a, b, t) => (a === b ? 0.5 * (t - Math.sin(2 * a * t) / (2 * a)) : 0.5 * (Math.sin((a - b) * t) / (a - b) - Math.sin((a + b) * t) / (a + b)));
  let sum = 0;
  for (let n = 1; n <= 4000; n++) {
    const J = ch * (ss(n, 1, Math.PI) - ss(n, 1, th)) - 0.5 * (ss(n, 2, Math.PI) - ss(n, 2, th));
    sum += 2 * Math.sin(n * th) / (n * Math.PI) * J;
  }
  return { Ca: -Ia / E2, Cd: -((Math.PI - th) / Math.PI * Ia + sum) / E2, CLd: 2 * (Math.PI - th + Math.sin(th)), Cmd: -0.5 * Math.sin(th) * (1 - ch), th };
}
// Querruder aus dem Wirbelgitter: Rollmoment und Giermoment je rad wirksamer Winkeländerung über e0…e1 (rechts +, links −)
function aileronVLM(C, e0, e1) {
  const ll = C.ll, pan = ll.pan, S = C.pf.S, b = C.pf.b, h = b / 2, N = pan.length;
  const rhs = pan.map(p => { const a = p.yA / h, bb = p.yB / h, ov = Math.min(e1, bb) - Math.max(e0, a); return ov > 0 ? -ov / (bb - a) : 0; });
  const dG = luSolve(ll.la, rhs);
  let Cl = 0; for (let i = 0; i < N; i++) Cl += dG[i] * pan[i].ym * pan[i].dy; Cl *= -4 / (S * b);
  // Trefftz-Ebene: antimetrischer Abwind, induziertes Giermoment mit der symmetrischen Grundlast bei c_A Reiseflug
  const am = ((C.lvl ? C.lvl.CL : 0.6) - ll.CLb) / ll.CLa, G0 = ll.Ga.map((g, i) => am * g + ll.Gb[i]);
  const w0 = ll.T.map(r => r.reduce((s, t, j) => s + t * G0[j], 0)), dw = new Array(N).fill(0);
  for (let i = 0; i < N; i++) { const y = pan[i].ym; let s = 0; for (let j = 0; j < N; j++) { const Q = pan[j]; s += (1 / (2 * Math.PI)) * (1 / (y - Q.yB) - 1 / (y - Q.yA) - 1 / (y + Q.yA) + 1 / (y + Q.yB)) * dG[j]; } dw[i] = s; }
  let Cn = 0; for (let i = 0; i < N; i++) Cn += (G0[i] * dw[i] + dG[i] * w0[i]) * pan[i].ym * pan[i].dy; Cn *= -2 / (S * b) * ll.kc;
  return { Cl, Cn };
}
// Querruder am elastischen Flügel: stationäres Rollen, Wirksamkeit (p/δ elastisch zu starr) bei Staudruck q
function aileronElastic(bm, V, q, e0, e1, tau, cmd) {
  const n = bm.n, h = bm.strips.length ? bm.L * bm.cosL : 1, Fd = new Array(n).fill(0), Fp = new Array(n).fill(0), ru = new Array(n).fill(0);
  let rp = 0, rd = 0;
  for (const s of bm.strips) {
    const ca = bm.a2d * bm.cosL ** 2 * s.cn * s.ds, inA = s.y >= e0 * h && s.y <= e1 * h;
    if (inA) { s.idx.forEach((i, a) => { if (i >= 0) Fd[i] += ca * tau * s.nw[a]; }); s.it.forEach((i, a) => { if (i >= 0) Fd[i] += (ca * tau * s.en + s.cn * s.cn * cmd * s.ds) * s.nt[a]; }); rd += ca * tau * s.y; }
    s.idx.forEach((i, a) => { if (i >= 0) { Fp[i] += ca * s.y / V * s.nw[a]; ru[i] += -ca * bm.tanL * s.np[a] * s.y; } });
    s.it.forEach((i, a) => { if (i >= 0) { Fp[i] += ca * s.en * s.y / V * s.nt[a]; ru[i] += ca * s.nt[a] * s.y; } });
    rp += ca * s.y * s.y / V;
  }
  // [K − qKa, −q·Fp; ru, rp]·[u; p] = [q·Fd; −rd] (δ = 1)
  const N1 = n + 1, A = zeros(N1, N1), rhs = new Array(N1).fill(0);
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] = bm.K[i][j] - q * bm.Ka[i][j]; A[i][n] = -q * Fp[i]; rhs[i] = q * Fd[i]; }
  for (let j = 0; j < n; j++) A[n][j] = ru[j]; A[n][n] = rp; rhs[n] = -rd;
  const x = luSolve(luDecomp(A), rhs), pE = x[n], pR = -rd / rp;
  return pE / pR;
}
function aileronReversal(bm, V, rho, e0, e1, tau, cmd, qMax) {
  const f = q => aileronElastic(bm, V, q, e0, e1, tau, cmd);
  let lo = 0, hi = qMax; if (f(hi) > 0) return Infinity;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return Math.sqrt(2 * hi / rho);
}
// Höhenruderausschlag für Flugzustand (Fahrt V, Lastvielfaches n, Schub T, Schwerpunktverschiebung dx, Nickrate qr)
function elevatorFor(C, ct, V, n, T, dx, qr) {
  const P = C.P, pf = C.pf, tg = C.tail, bal = C.bal, np = C.np, rho = C.rho, q = 0.5 * rho * V * V, W = C.m * G, S = pf.S;
  const meta = foilMeta(C.foil, C.mode, V * pf.mac / C.nu), cmac = meta.cm + (C.ll.Cmb || 0);
  let CL = n * W / (q * S), Lt = 0;
  for (let k = 0; k < 3; k++) { const dM = thrustMoment(C, T, V, rho, CL); Lt = (n * W * (bal.xcg + dx - np.xacw) + q * S * pf.mac * cmac + dM) / (np.xact - np.xacw); CL = (n * W - Lt) / (q * S); }
  const qH = q * (P.etaTail / 100) * (C.slip && T > 0 ? 1 + C.slip.fH * (slipQr(C, T, V, rho, C.slip.kxH) - 1) : 1), CLh = Lt / (qH * tg.Sh);
  const fx = C.struct && C.struct.tail && C.struct.tail.flex, nb = fx ? fx.nb : 1, flexH = fx ? fx.H : 0;
  const rhsA = (CLh - ct.CLh0) / np.at - (1 - np.deda) * (CL - ct.CL0) / np.aw - (qr || 0) * tg.lt / V + (Lt - ct.Lt0) / nb * flexH;
  let d = rhsA / ct.tauE;
  for (let k = 0; k < 4; k++) d = rhsA / (ct.tauE0 * flapEta(d * RAD, ct.allE));
  return { d, CLh, Lt, CL, V, n, T };
}
// opt.lite: nur, was die Grundbedingung „Ruder reichen“ braucht (ohne Ausschlagskurven und Servomomente), für die Entwurfssuche
function controlSurfaces(C, fd, opt = {}) {
  const P = C.P, pf = C.pf, tg = C.tail, bal = C.bal, np = C.np, d = fd.d, rho = C.rho, S = pf.S, b = pf.b, cb = pf.mac, m = C.m, W = m * G, mi = bal.mi;
  const Vs = C.vs, Va = Math.max(1.3 * Vs, 4), Vc = P.v, out = {};
  // Querruder
  const rg = ctrlGeom(P), e0 = rg.e0, e1 = rg.e1, Ea = rg.E, hA = hingeCoef(Ea), tauA0 = flapTau(Ea);
  const av = aileronVLM(C, e0, e1), dAm = P.ailMax * DEG;
  let ClDa = av.Cl * tauA0 * flapEta(5), CnDa = av.Cn * tauA0 * flapEta(5);         // je rad, klein ausgeschlagen
  let ClMax = av.Cl * tauA0 * flapEta(P.ailMax) * dAm;                               // bei Vollausschlag
  // Vorrang Digital DATCOM (ASYFLP, Flügel-Rumpf): Rollmoment je Ausschlag und negatives Wendemoment; Vollausschlag aus der DATCOM-Tabelle
  const srcA = {}, altA = {}, qD = dcmNutzt(C, 'ail') ? dcmQuerruder(C) : null;
  if (qD && fin(qD.ClDa)) {
    altA.ClDa = ClDa; altA.ClMax = ClMax; ClDa = qD.ClDa; srcA.ClDa = 'd';
    const cm = qD.tab.length ? dcmInterp(qD.tab.map(p => ({ x: p.dDeg, y: p.Cl })), P.ailMax) : NaN;
    ClMax = fin(cm) ? cm : ClDa * flapEta(P.ailMax) / flapEta(5) * dAm; srcA.ClMax = 'd';
    if (fin(qD.CnDa)) { altA.CnDa = CnDa; CnDa = qD.CnDa; srcA.CnDa = 'd'; }
  }
  // elastische Wirksamkeit und Umkehr mit dem Balkenmodell
  let A = null, etaAil = 1, VR = Infinity;
  try { A = aeroelastic(C, { noFlutter: true, nEl: 12 }); const bm = A.bm, qM = 0.5 * rho * P.vmax ** 2; etaAil = aileronElastic(bm, P.vmax, qM, e0, e1, tauA0 * 0.85, hA.Cmd * 0.85); VR = aileronReversal(bm, P.vmax, rho, e0, e1, tauA0 * 0.85, hA.Cmd * 0.85, 0.5 * rho * (6 * Math.max(P.vmax, 10)) ** 2); } catch (e) { /* ohne Strukturmodell */ }
  const etaAt = V => { if (!A) return 1; try { return aileronElastic(A.bm, V, 0.5 * rho * V * V, e0, e1, tauA0 * 0.85, hA.Cmd * 0.85); } catch (e) { return 1; } };
  // Rollen: Rolldämpfung des ganzen Flugzeugs, Rollträgheit, Zeit bis Querlage
  const roll = (V, phiDeg) => {
    const q = 0.5 * rho * V * V, Lp = q * S * b * b / (2 * V) * d.Clp, La = q * S * b * Math.abs(ClMax) * etaAt(V), tau = -mi.Ixx / Lp, pss = -La / Lp;
    const phi = t => pss * (t - tau * (1 - Math.exp(-t / tau))), tgt = phiDeg * DEG; let lo = 0, hi = 30; if (phi(hi) < tgt) return { t: Infinity, pss, tau };
    for (let i = 0; i < 50; i++) { const mm = (lo + hi) / 2; if (phi(mm) < tgt) lo = mm; else hi = mm; }
    return { t: hi, pss, tau, pb2V: pss * b / (2 * V), curve: Array.from({ length: 41 }, (_, i) => { const t = i / 40 * Math.max(3, hi * 1.5); return [t, phi(t) * RAD]; }) };
  };
  const rB = roll(Vc, 60), rC = roll(Va, 30);
  // Zellen über dem Querruder: nur bei frei eingegebener Fläche oder wenn Zellen auf Rudern erlaubt sind
  const cellOverAil = C.solar.a > 0 && (C.solar.mode === 'area' || P.cellsOnCtrl) && (C.solarEta || 0) > e0 && (C.solar.mode === 'area' ? C.solar.x1 : clamp((P.cellX1 ?? 90) / 100, 0, 1)) > 1 - Ea + 1e-6;
  out.ail = { src: srcA, alt: altA, cellOverAil, e0, e1, E: Ea, tau0: tauA0, ClDa, CnDa, adverse: CnDa / Math.abs(ClDa), ClMax, etaVmax: etaAil, VR, rB, rC, h: hA, segs: rg.nSeg,
    lvlB: rB.t <= 1.7 ? 1 : rB.t <= 2.5 ? 2 : rB.t <= 3.4 ? 3 : 4, lvlC: rC.t <= 1.3 ? 1 : rC.t <= 1.8 ? 2 : rC.t <= 2.6 ? 3 : 4, Va, Vc };
  // Höhenruder: Bezug Reiseflug ohne Ausschlag (Einstellwinkel des Höhenleitwerks so gewählt); Wirksamkeit ohne die Aussparung
  const cut = ctrlCuts(C), Ee = rg.Ee, allE = rg.allE, tauE0 = flapTau(Ee) * cut.kE, ref = C.lvl, hPiv = rg.pivot;
  let hE = hingeCoef(Ee);                                                // mit DATCOM-Vorrang: Gelenkmomentbeiwerte aus SYMFLP (unten)
  const ct = { CLh0: ref.CLh, CL0: ref.CL, Lt0: ref.Lt, tauE0, tauE: tauE0 * flapEta(5, allE), allE };
  // Vorrang Digital DATCOM (SYMFLP am Höhenleitwerk): Ruderwirkung als Faktor auf τ, damit Trimmkurven und Lastfälle sie übernehmen.
  // DATCOM rechnet starr und ohne Strahl: Faktor gegen die Formel starr und ohne Strahl (η = Nachlauf etaTail, k_Flex = 1, wie der
  // starre Neutralpunkt); nachgiebigen Träger und Strahl rechnet elevatorFor selbst dazu. Im Reiseflug wirkt so C_mδ,DATCOM·k_Flex·η_H/η
  // (früher gegen die Formel mit k_Flex und Strahl: wirksam blieb DATCOM starr, Schlussprüfung 06.12.2026).
  // Gelenkmomentbeiwerte (je rad, bezogen auf Rudertiefe × Ruderfläche wie im Rechner): eigene Wahl (hinge), unabhängig von elev
  const lt0 = np.xact - bal.xcg, cmEl = -np.at * np.etaT * (np.kFlex || 1) * tg.Sh * lt0 / (S * cb) * ct.tauE, cmStarr = -np.at * (P.etaTail / 100) * tg.Sh * lt0 / (S * cb) * ct.tauE;
  const srcE = {}, altE = {}, eD = !allE && (dcmNutzt(C, 'elev') || dcmNutzt(C, 'hinge')) ? dcmHoehenruder(C) : null;
  if (eD && dcmNutzt(C, 'elev') && fin(eD.Cmd) && fin(cmStarr) && Math.abs(cmStarr) > 1e-9) { const s = eD.Cmd / cmStarr; altE.CmDe = cmEl; altE.tauE = ct.tauE; ct.tauE0 *= s; ct.tauE *= s; srcE.CmDe = 'd'; srcE.tauE = 'd'; }
  if (eD && dcmNutzt(C, 'hinge') && fin(eD.CHa) && fin(eD.CHd)) { altE.h = hE; hE = { ...hE, Ca: eD.CHa, Cd: eD.CHd }; srcE.h = 'd'; }
  const cg = climbGlide(C, opt.lite ? 12 : 30), Vmin = 1.1 * Vs, dx = P.cgTol / 100, nL = Math.max(P.nLimit, 2.5), VA = Math.min(P.vmax, Vs * Math.sqrt(nL));
  const curves = { off: [], on: [], full: [] }, NV = 24;
  for (let i = 0; i <= (opt.lite ? -1 : NV); i++) {
    const V = Vmin + (P.vmax - Vmin) * i / NV, Tm = propMaxThrust(C, V, rho).T;
    curves.off.push([V, elevatorFor(C, ct, V, 1, 0, 0).d * RAD]); curves.on.push([V, elevatorFor(C, ct, V, 1, aero(C, V, 1, rho, C.nu).Dtot, 0).d * RAD]);
    if (V <= cg.bestC.V * 1.4) curves.full.push([V, elevatorFor(C, ct, V, 1, Tm, 0).d * RAD]);
  }
  const cases = [
    ['Abfangen kurz über Mindestfahrt, Schwerpunkt vorn', elevatorFor(C, ct, Vmin, 1, 0, -dx)],
    ['Vollgas-Steigflug, Schwerpunkt vorn', elevatorFor(C, ct, cg.bestC.V, 1, cg.bestC.Tmax, -dx)],
    ['Start mit Vollgas bei 1,2 × Mindestfahrt', elevatorFor(C, ct, 1.2 * Vs, 1, propMaxThrust(C, 1.2 * Vs, rho).T, -dx)],
    [`Kurve mit ${P.nCtrl.toFixed(1).replace('.', ',')} g (${(Math.acos(1 / Math.max(1, P.nCtrl)) * RAD).toFixed(0)}° Querlage), Schwerpunkt vorn`, elevatorFor(C, ct, Vc, P.nCtrl, aero(C, Vc, P.nCtrl, rho, C.nu).Dtot, -dx, G / Vc * (P.nCtrl - 1 / P.nCtrl))],
    ['Höchstgeschwindigkeit, Motor aus, Schwerpunkt hinten', elevatorFor(C, ct, P.vmax, 1, 0, dx)],
    ['Höchstgeschwindigkeit mit Motor, Schwerpunkt hinten', elevatorFor(C, ct, P.vmax, 1, aero(C, P.vmax, 1, rho, C.nu).Dtot, dx)]
  ].map(([name, r]) => ({ name, ...r, deg: r.d * RAD, ok: Math.abs(r.d * RAD) <= 0.8 * P.elevMax }));
  // Ausschlag je g (Etkin & Reid): dδ/dn = −C_W·(Cm_α/C_Lα + ρ S c̄ Cm_q/(4m))/Cm_δ
  const qc = 0.5 * rho * Vc * Vc, kF = np.kFlex || 1, CmDe = -np.at * np.etaT * kF * tg.Sh * (np.xact - bal.xcg) / (S * cb) * ct.tauE, CW = W / (qc * S);
  const dPerG = -CW * (-bal.sm + rho * S * cb * d.Cmq / (4 * m)) / CmDe;
  const ClhMax = (foilMeta(C.tfoil, 'free', Vc * tg.ch / C.nu).clmax || 0.9) + (allE ? 0 : 0.25);
  // CmDeStarr: Formel starr und ohne Strahl (Vergleich mit DATCOM)
  out.elev = { src: srcE, alt: altE, E: Ee, all: allE, pivot: hPiv, tau0: tauE0, cut, CmDe, CmDeStarr: cmStarr, CLhDe: np.at * ct.tauE, dPerG: dPerG * RAD, curves, cases, h: hE, ClhMax, VA, maxDeg: Math.max(...cases.map(c => Math.abs(c.deg))) };
  // Seitenruder (ohne die Aussparung für das Höhenruder)
  const Er = rg.Er, tauR0 = flapTau(Er) * cut.kR, hR = hingeCoef(Er), tauR = tauR0 * flapEta(5, Er >= 0.999);
  const etaV = C.pw ? C.pw.etaV : 1, CYDr = d.av * etaV * d.kFlexV * tauR * tg.Sv / S, CnDr = -CYDr * d.lvv / b, ClDr = CYDr * d.zv / b;
  // Stationärer Schiebeflug bei Seitenwind im Anflug (Querlage φ, Quer- und Seitenruder), Nelson 1998
  const beta = Math.atan(Math.max(P.vCross, 0.2 * Vs) / Va), CWa = W / (0.5 * rho * Va * Va * S);
  const M3 = [[0, CYDr, CWa], [ClDa, ClDr, 0], [CnDa, CnDr, 0]], r3 = [-d.CYb * beta, -d.Clb * beta, -d.Cnb * beta], x3 = luSolve(luDecomp(M3), r3);
  // Antriebstrimmung (Drall, Drehmoment) bei Vollgas, Flügel waagerecht, kein Schiebewinkel
  let pwTrim = { da: 0, dr: 0 };
  try {
    const pf2 = powerEffects(C, cg.bestC.Tmax, cg.bestC.V, rho, (aero(C, cg.bestC.V, 1, rho, C.nu, cg.bestC.Tmax).CL - C.lvl0.CL) / np.CLa, aero(C, cg.bestC.V, 1, rho, C.nu, cg.bestC.Tmax).CL);
    const M2 = [[ClDa, ClDr], [CnDa, CnDr]], r2 = [-(pf2.ClQ + pf2.ClSw + pf2.ClSwH), -pf2.CnSw], x2 = luSolve(luDecomp(M2), r2);
    pwTrim = { da: x2[0], dr: x2[1], swV: pf2.swV, CnSw: pf2.CnSw, ClQ: pf2.ClQ };
  } catch (e) { /* ohne Antriebsmodell */ }
  // Negatives Wendemoment beim Vollausschlag der Querruder: Seitenruder zum Ausgleich
  const drAdverse = -CnDa * dAm / CnDr;
  out.rud = { E: Er, tau0: tauR0, cut, CYDr, CnDr, ClDr, beta, cross: { da: x3[0], dr: x3[1], phi: Math.asin(clamp(x3[2], -1, 1)) }, pwTrim, drAdverse, h: hR,
    maxDeg: Math.max(Math.abs(x3[1]), Math.abs(pwTrim.dr), Math.abs(drAdverse)) * RAD };
  // Gelenk- und Servomomente: Vollausschlag bei V_A, ein Drittel bei V_max; Sicherheitsfaktor 1,5
  if (opt.lite) { out.servo = []; return out; }
  const qA = 0.5 * rho * VA * VA, qM = 0.5 * rho * P.vmax ** 2, h = b / 2;
  // Querruder je Segment mit der örtlichen Tiefe: Sf·cf = ∫c_f² dy über das Segment (größtes Segment maßgebend)
  const nS = out.ail.segs, aSeg = Array.from({ length: nS }, (_, k) => { const ea = e0 + (e1 - e0) * k / nS, eb = e0 + (e1 - e0) * (k + 1) / nS; return { ea, eb, ...flapStrip(pf, Ea, ea, eb) }; });
  const Hm = (hh, Sf, cf, dMax, aLoc) => Math.max(qA * Sf * cf * Math.abs(hh.Ca * aLoc + hh.Cd * dMax), qM * Sf * cf * Math.abs(hh.Ca * aLoc + hh.Cd * dMax / 3));
  const aW = C.lvl.CL / np.aw;
  // Seitenruder auf dem gebauten Trapez (Wurzel c_W, Spitze 0,62·c_W): Sf·cf = ∫c_f² dz über die Ruderhöhe ohne die Aussparung
  const rS = finStrip(tg, Er, cut.z0, cut.z1);
  // src: Quelle der Gelenkmomentbeiwerte (d: Digital DATCOM, nur Höhenruder; f: Profiltheorie), Halt: Gelenkmoment mit der Formel
  const sE = Ee * tg.Sh * cut.kE, cE = Ee * tg.ch;
  const servo = [
    ...aSeg.map((s, k) => ({ name: nS > 1 ? `Querruder Segment ${k + 1} von ${nS} (${Math.round(s.ea * 100)}–${Math.round(s.eb * 100)} % b/2, je Seite)` : 'Querruder (je Seite)', Sf: s.S, cf: s.cf, H: Hm(hA, s.S, s.cf, P.ailMax * DEG, aW), src: 'f' })),
    // Pendelruder: Auftrieb am Neutralpunkt (c/4) mit dem Hebel zur Drehachse, mindestens 2 % der Tiefe (Lage des Neutralpunkts unsicher)
    allE ? { name: `Pendelhöhenruder (Drehachse bei ${Math.round(hPiv * 100)} % der Tiefe)`, Sf: tg.Sh * cut.kE, cf: tg.ch, H: Math.max(qA, qM / 3) * tg.Sh * cut.kE * tg.ch * Math.max(Math.abs(0.25 - hPiv), 0.02) * ClhMax, src: 'f' }
      : { name: 'Höhenruder', Sf: sE, cf: cE, H: Hm(hE, sE, cE, P.elevMax * DEG, 6 * DEG), src: srcE.h === 'd' ? 'd' : 'f', ...(srcE.h === 'd' ? { Halt: Hm(altE.h, sE, cE, P.elevMax * DEG, 6 * DEG) } : {}) },
    { name: tg.nFin > 1 ? 'Seitenruder (je Seitenleitwerk)' : 'Seitenruder', Sf: rS.S, cf: rS.cf, H: Hm(hR, rS.S, rS.cf, P.rudMax * DEG, Math.max(beta, 8 * DEG)), src: 'f' }
  ].map(s => ({ ...s, req: 1.5 * s.H, kgcm: 1.5 * s.H / G * 100, ...(fin(s.Halt) ? { kgcmAlt: 1.5 * s.Halt / G * 100 } : {}) }));
  out.servo = servo;
  return out;
}
