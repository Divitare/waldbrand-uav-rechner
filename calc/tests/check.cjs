// Schnelle Prüfung vor jedem Deploy: Rechenkerne gegen Referenzwerte und fertige Seiten.
// Schlägt eine Prüfung fehl, endet der Lauf mit Fehlercode und Cloudflare veröffentlicht nichts.
// Aufruf: node calc/tests/check.cjs
const fs = require('fs'), path = require('path');
process.env.EXTRA_NAMES = 'golandCheck, navionCheck, apcCheck, APC_MEAS';
const U = require('./load.cjs').load();
let bad = 0;
const chk = (name, val, ref, tol) => {
  const ok = Number.isFinite(val) && Math.abs(val / ref - 1) <= tol;
  if (!ok) bad++;
  console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name.padEnd(42)} ${Number(val).toPrecision(4).padStart(9)}  Referenz ${ref} ±${Math.round(tol * 100)} %`);
};
const t0 = Date.now();
// AtlantikSolar (ETH-Werkzeug, Oettershagen et al. 2017)
{
  const R = U.REFS.atlantik, P = { ...U.DEFAULT_PARAMS, ...R.params }, C = U.buildCase(P, R.comps);
  const ser = U.daySeries(C, U.envClear(P, U.dayOfYear(P.date), U.yearOf(P.date))), per = U.periodic(C, ser);
  chk('AtlantikSolar Abflugmasse (kg)', C.m, 6.92, 0.03);
  chk('AtlantikSolar Leistung Reiseflug (W)', C.lvl.pel, 35.8, 0.05);
  chk('AtlantikSolar Excess Time (h)', per.tExc, 7.0, 0.08);
}
// Goland-Flügel
{ const g = U.golandCheck(); chk('Goland Flattergeschwindigkeit (m/s)', g.VF, 137.2, 0.02); chk('Goland Divergenz (m/s)', g.VD, 252.8, 0.02); }
// Typischer Profilschnitt (Hodges & Pierce), ohne und mit steifer Klappe (Theodorsen-Ruderterme)
{ const t = U.sectionCheck(); chk('Profilschnitt U_F/(b·ω_θ)', t.vf, 2.17, 0.02); chk('Profilschnitt mit steifer Klappe', t.vfFlap, Number(t.vf.toFixed(4)), 0.005); }
// Navion (Nelson)
{ const n = U.navionCheck(); chk('Navion Anstellwinkelschwingung Realteil', n.lon.sp.re, -2.51, 0.03); chk('Navion Taumelschwingung Imaginärteil', n.lat.dr.im, 2.33, 0.03); chk('Navion Rollbewegung', n.lat.roll.re, -8.43, 0.02); }
// APC 10x7E (McCrink & Gregory), Arbeitsbereich
{ const a = U.apcCheck('qprop'), at = J => a.reduce((p, r) => Math.abs(r.J - J) < Math.abs(p.J - J) ? r : p); chk('APC 10x7E Schubbeiwert bei J = 0,4', at(0.4).CT, 0.0928, 0.1); chk('APC 10x7E Wirkungsgrad bei J = 0,5', at(0.5).eta, 0.716, 0.05); }
// Propeller nahe am Stand (Fehlerliste L20): Gleichgewicht in Geschwindigkeitsform ohne Begrenzung der Induktion, Abriss-
// verzögerung nach Snel. APC 10x7E bei 9200 U/min gegen die Messung bei J = 0,063 (früher C_T −23 %, C_Q −41 %). Kennlinie bis
// J = 0; Gütegrad FM = C_T^1,5/(√(π/2)·C_P) des P1-Propellers 23,5 × 15,4″ zwischen 0,5 und 0,8 (früher 0,97, fast verlustfrei).
// Stand mit T-Motor MN501-S (Kv 240, 0,085 Ω, 0,9 A, 25 A) an 6S bei ρ 1,2 wie das Prototyp-Skript antrieb_pruefen.cjs (nicht in diesem Repository): früher 4174 U/min
{
  const g = U.propGeometry({ propGeom: 'apc10x7', propFoil: 'qprop' }), n = 9200 / 60, a = U.bemt(g, 0.0628 * n * 0.254, n, 1.225, 1.46e-5), s = U.bemt(g, 0, n, 1.225, 1.46e-5);
  chk('APC 10x7E nahe am Stand: C_T bei J = 0,063 (Messung)', a.CT, 0.1201, 0.05);
  chk('APC 10x7E nahe am Stand: C_Q bei J = 0,062 (Messung)', a.CP / (2 * Math.PI), 0.00878, 0.06);
  const P1 = { ...U.DEFAULT_PARAMS, propD: 0.598, propPitch: 0.391, motKv: 240, motR: 0.085, motI0: 0.9, motImax: 25, tMax: 55, tMin: 25 }, C = U.buildCase(P1, U.DEFAULT_COMPS.map(c => ({ ...c }))), p0 = U.propTable(C).pts[0];
  chk('Propellerkennlinie mit J = 0, Stand (V = 0) endlich', p0.J === 0 && Number.isFinite(s.T) && Number.isFinite(s.Q) && s.T > 0 ? 1 : 0, 1, 0);
  chk('P1-Propeller im Stand: Gütegrad (0,5 … 0,8)', p0.CT ** 1.5 / (Math.sqrt(Math.PI / 2) * p0.CP), 0.65, 0.2308);
  chk('P1 im Stand mit MN501-S, 25 A, ρ 1,2 (U/min)', U.propMaxThrust(C, 0, 1.2).rpm, 2958, 0.03);
}
// Kaufteile (Fehlerliste L16): Klapppropeller aus der Liste, Motorwerte wie Datenblätter. Wie das Prototyp-Skript antrieb_pruefen.cjs (nicht in diesem Repository)
// (P1 bei 13 m/s, Schub 2,66 N, ρ 1,2, Kennfeld bei 55/25 °C): MN501-S mit GM 22 × 14″ 65,3 W und 2023 U/min, der frühere Idealmotor
// (Kv 140, 0,1 Ω, 0,3 A) mit 24 × 17,7″ 56,0 W. Vorgabe nach der Teamentscheidung vom 02.12.2026: MN501-S an 23,5 × 15,4″, Antriebs-
// modell weiter die Wirkungsgradkette; sie liegt über 5 % neben Kennfeld und Motor (Warnung). Kennfeld mit zu kleinem Höchststrom:
// Reiseflug nicht erreichbar, die Wirkungsgradkette springt ein und das wird gemeldet (propFb)
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), b = U.propBuyable({ propD: 0.6, propPitch: 0.45 });
  chk('Klapppropeller 24 × 17,7″ nicht gelistet, nächster GM 22 × 14″', !b.ok && b.name === 'GM 22 × 14″' && U.propBuyable({ propD: 0.5588, propPitch: 0.3556 }).ok && U.propBuyable({ propD: 0.598, propPitch: 0.391 }).ok ? 1 : 0, 1, 0);
  const op = ex => U.propOperate(U.buildCase({ ...U.DEFAULT_PARAMS, tMax: 55, tMin: 25, motKv: 240, motR: 0.085, motI0: 0.9, motImax: 25, ...ex }, comps), 2.66, 13, 1.2), m = op({ propD: 0.5588, propPitch: 0.3556 });
  chk('P1 mit MN501-S und GM 22 × 14″, 13 m/s: Akku (W)', m.Pbat, 65.3, 0.02);
  chk('P1 mit MN501-S und GM 22 × 14″, 13 m/s (U/min)', m.rpm, 2023, 0.01);
  chk('P1 mit früherem Idealmotor, 24 × 17,7″: Akku (W)', op({ propD: 0.6, propPitch: 0.45, motKv: 140, motR: 0.1, motI0: 0.3, motImax: 30 }).Pbat, 56.0, 0.02);
  const C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), d = U.propChainDev(C);
  chk('Vorgabe: Motor wie Datenblatt, Propeller kaufbar, Kette', C.P.propModel === 'model' && !U.motorIdeal(C.P) && U.propBuyable(C.P).ok && U.motorIdeal({ motKv: 140, motR: 0.1, motI0: 0.3 }) ? 1 : 0, 1, 0);
  chk('Vorgabe: Kette über 5 % neben Kennfeld und Motor (Warnung)', d && d.dev > 0.05 ? 1 : 0, 1, 0);
  chk('Kennfeld, Höchststrom 3 A: Reiseflug nicht erreichbar, gemeldet', U.buildCase({ ...U.DEFAULT_PARAMS, propModel: 'bemt', motImax: 3 }, comps).lvl.propFb && !U.buildCase({ ...U.DEFAULT_PARAMS, propModel: 'bemt' }, comps).lvl.propFb ? 1 : 0, 1, 0);
}
// Standardentwurf rechnet durch und ist trimmbar
{
  const C = U.buildCase({ ...U.DEFAULT_PARAMS }, U.DEFAULT_COMPS.map(c => ({ ...c }))), A = U.aeroelastic(C), fd = U.flightDynamics(C);
  chk('Standardentwurf Stabilitätsmaß (% MAC)', C.bal.sm * 100, U.DEFAULT_PARAMS.smTarget, 0.05);
  // Freies Flugzeug: Starrkörperformen und Anstellwinkelschwingung gegen die Flugdynamik (Gegenprobe zweier Modelle)
  const fm = U.freeModes(C), bf = U.bodyFreedom(C, fm, { nStep: 6 });
  const nR = fm.sym.filter(m => m.rigid).length * 10 + fm.anti.filter(m => m.rigid).length;
  chk('Freies Flugzeug Starrkörperformen (sym·10 + anti)', nR, 21, 0);
  chk('Anstellwinkelschwingung ω frei / Flugdynamik', bf.spRigid.wn / fd.lon.sp.wn, 1, 0.03);
  chk('Anstellwinkelschwingung ζ frei / Flugdynamik', bf.spRigid.zeta / fd.lon.sp.zeta, 1, 0.03);
  if (!(Number.isFinite(C.m) && Number.isFinite(C.lvl.pel) && A.modes.length && fd.crit.length)) { bad++; console.log('FEHLER Standardentwurf liefert keine vollständigen Ergebnisse'); }
}
// Rudergeometrie überall gleich begrenzt (ctrlGeom): Ruderrechnung, CAD-Export und Servolagen sehen dieselben Ruder
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS, ailEta0: 0.05, ailEta1: 0.4, ailCf: 0.7, elevCf: 0.05, rudCf: 0.95, elevPivot: 80 }, comps);
  const cs = U.controlSurfaces(C, U.flightDynamics(C), { lite: true }), o = U.cadExport(C, {}), sv = U.servoLayout(C, C.bal.g).find(s => s.kind === 'ail' && s.y > 0), ai = o.wing.ailerons;
  chk('Ruder außerhalb der Grenzen: Rechnung, CAD, Servos gleich', cs.ail.e0 === 0.1 && cs.ail.e1 === 0.4 && cs.ail.E === 0.6 && ai.eta0 === 0.1 && ai.eta1 === 0.4 && ai.hinge_x_c === 0.4 &&
    o.htail.elevator.hinge_x_c === 0.9 && o.vtail.rudder.hinge_x_c === 0.1 && Math.abs(sv.y / (C.pf.b / 2) - 0.175) < 1e-9 ? 1 : 0, 1, 0);
  const a2 = U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS, ailEta0: 0.6, ailEta1: 0.55 }, comps), {}).wing.ailerons;
  chk('Querruder η₁ < η₀: exportiert wie gerechnet (0,60–0,62)', a2 && a2.eta0 === 0.6 && a2.eta1 === 0.62 ? 1 : 0, 1, 0);
  // Gelenkmoment je Querrudersegment mit der örtlichen Tiefe: ∫c_f² dy (Simpson exakt für gerade Kanten, Knick bei 55 % als Stützstelle).
  // Von Hand: c_r = 1,5/(5,5·(0,55 + 0,45·0,75)) = 0,307298 m, c_f = 0,25·c; innen 0,1375·c_f,r² + 0,48125·(a² + ab + b²)/3
  const P = { ...U.DEFAULT_PARAMS }, pf = U.planform(P), rg = U.ctrlGeom(P), em = (rg.e0 + rg.e1) / 2;
  chk('Querruder innen (50–72,5 % b/2): ∫c_f² dy (mm³)', U.flapStrip(pf, rg.E, rg.e0, em).I2 * 1e9, 3135380, 1e-4);
  chk('Querruder außen (72,5–95 % b/2): ∫c_f² dy (mm³)', U.flapStrip(pf, rg.E, em, rg.e1).I2 * 1e9, 1710406, 1e-4);
  const pe = U.planform({ ...P, planform: 'ellip' }); let I2 = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const e = rg.e0 + (em - rg.e0) * (i + 0.5) / N, c = rg.E * pe.chordAt(e); I2 += c * c * (em - rg.e0) * pe.b / 2 / N; }
  chk('Querruder elliptisch: ∫c_f² dy gegen numerisch', U.flapStrip(pe, rg.E, rg.e0, em).I2, I2, 1e-6);
  const C0 = U.buildCase({ ...P }, comps), sq = U.controlSurfaces(C0, U.flightDynamics(C0)).servo.filter(s => s.name.startsWith('Querruder'));
  chk('Servotabelle: je Segment eine Zeile mit ∫c_f² dy', sq.length === 2 && Math.abs(sq[0].Sf * sq[0].cf * 1e9 / 3135380 - 1) < 1e-4 && Math.abs(sq[1].Sf * sq[1].cf * 1e9 / 1710406 - 1) < 1e-4 ? 1 : 0, 1, 0);
}
// Leitwerksträger: Rohr mit exakten Querschnittswerten (Außenradius), so steif, dass das Leitwerk bei V_max mit η_min wirkt
{
  const lin = 1550 * Math.PI * (0.015 ** 2 - 0.014 ** 2), tb = U.tubeOf(0.015, lin, 1550);
  chk('Rohr 30 × 28 mm aus der Längenmasse: Wand (mm)', tb.t * 1000, 1, 1e-9);
  chk('Rohr 30 × 28 mm: I = π/4·(r_a⁴ − r_i⁴) (mm⁴)', tb.I * 1e12, Math.PI / 4 * (15 ** 4 - 14 ** 4), 1e-9);
  chk('Rohr 30 × 28 mm: EI gewickelt, 70 GPa (N·m²)', U.boomModes(null, 1.6, 0.03, lin, 'cfk_roll', 0.3, 0.01).EI, 671.2, 1e-3);
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), b = U.buildCase({ ...U.DEFAULT_PARAMS }, comps).struct.tail.boom, b0 = U.buildCase({ ...U.DEFAULT_PARAMS, etaTailMin: 0 }, comps).struct.tail.boom;
  chk('Träger auf Steifigkeit bemessen: η_H bei V_max', b.etaH, 0.80, 0.002);
  chk('Träger: verlangtes EI = q·S·a·l²/2·η/(1 − η) (N·m²)', b.EIreq, 699.1, 0.002);
  chk('Träger: Längenmasse aus der Steifigkeit (g/m)', b.lin * 1000, 147.5, 0.002);
  chk('Ohne Steifigkeitsbemessung: eingestelltes Rohr, EI (N·m²)', b0.EI, 438.5, 0.002);
  const bt = U.buildCase({ ...U.DEFAULT_PARAMS, boomD: 0.015 }, comps);
  chk('Zu dünnes Rohr: höchstens Vollstab, als zu weich gemeldet', !bt.struct.tail.boom.stiffOk && Number.isFinite(bt.m) ? 1 : 0, 1, 0);
  const cg = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'glider', coneD: 0.02, wCone: 0.1, etaTailMin: 95 }, comps).struct.tail.cone;
  chk('Seglerröhre auf Steifigkeit verstärkt: η_H bei V_max', cg.kS > 1 ? cg.etaH : 0, 0.95, 1e-6);
}
// Holm: Gurtabstand aus der Profildicke am Holm, Nasenbeplankung mit dem Umfang der Torsionsnase (wie GJ nach Bredt)
{
  const d = U.dboxGeom(U.foilByKey('sd7032'), 0.28), comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps);
  chk('SD 7032 bei 28 %: Umfang der Nase (× c)', d.s, 0.5877, 1e-3);
  chk('SD 7032 bei 28 %: Dicke am Holm (× c)', d.h, 0.09953, 1e-3);
  chk('Nasenbeplankung = w·s_Nase·S (kg)', C.struct.parts.le, U.DEFAULT_PARAMS.wLE * d.s * U.DEFAULT_PARAMS.area, 0.002);
  chk('Holm bei 40 %: Gurtabstand Wurzel (mm)', U.buildCase({ ...U.DEFAULT_PARAMS, xSpar: 40 }, comps).struct.hRoot * 1000, 24.75, 0.002);
  const s0 = U.cadExport(C, {}).wing.spar.stations[0];
  chk('CAD: Holm an der Wurzel, Gurtabstand und Profildicke (mm)', s0.height === 26 && s0.depth === 30.6 ? 1 : 0, 1, 0);
}
// Böe bei V_B und mit halber Böe bei V_max (CS-23.333(c)); Fall der Konstruktion v3 (Grundriss wie Standardentwurf, 8,74 kg, c_l,max 1,46)
{
  const P = { ...U.DEFAULT_PARAMS }, pf = U.planform(P), g = U.gustLoad(P, pf, 8.7385, { clmax: 1.46 }, 1.225);
  chk('Böe bei V_B: Zuwachs Δn', g.B.dn, 7.769, 1e-3);
  chk('Böe bei V_B: durch den Abriss begrenzt (n)', g.B.n, 5.0715, 1e-3);
  chk('Halbe Böe bei V_max: Δn = Δn_B·(V_max/V_B)·½', g.D.dn, g.B.dn * 25 / 18 * 0.5, 1e-9);
  chk('Halbe Böe bei V_max maßgebend (n)', g.atVmax ? g.n : 0, 6.3952, 1e-3);
  const g0 = U.gustLoad({ ...P, gustFracD: 0 }, pf, 8.7385, { clmax: 1.46 }, 1.225);
  chk('Ohne Böe bei V_max: wie bisher (n = n_B, V·U bei V_B)', g0.n === g0.B.n && g0.VU === 18 * 15.24 ? 1 : 0, 1, 0);
}
// Druckgurt: Knittern auf Schaum (Hoff & Mautner), Plattenbeulen im Kasten mit Bettung; Werte wie das Prototyp-Skript holm_p1.cjs (nicht in diesem Repository)
{
  const m115 = { E: 115, E2: 8, G: 4 }, xps = U.CAP_CORE.xps, comps = U.DEFAULT_COMPS.map(c => ({ ...c }));
  chk('Kastengurt 1,4 × 25 mm, h 26 mm, XPS: σ_kr (MPa)', U.capCrit('box', 1.4, 25, 26, m115, xps), 381, 0.003);
  chk('Kastengurt 0,28 × 25 mm, h 20,6 mm: σ_kr (MPa)', U.capCrit('box', 0.28, 25, 20.6, m115, xps), 147, 0.003);
  chk('Gurt nur auf XPS: Knittern bei E₁ 115 GPa (MPa)', U.capCrit('foam', 1, 25, 26, m115, xps), 132, 0.003);
  const Sw = U.buildCase({ ...U.DEFAULT_PARAMS }, comps).struct, Sb = U.buildCase({ ...U.DEFAULT_PARAMS, capBed: 'box', capW: 25 }, comps).struct;
  chk('Gurt auf dem Steg (Vorgabe): Stabilität begrenzt nicht', Sw.stabF, 1, 0);
  chk('Kastenholm 25 mm auf XPS: überall σ ≤ σ_kr, Gurte schwerer', Sb.stab.every(s => s.sig <= s.scr * (1 + 1e-6)) && Sb.stabF > 1 && Sb.parts.spar > Sw.parts.spar ? 1 : 0, 1, 0);
}
// Solarzellen: Fläche der pseudoquadratischen C60-Zelle (Datenblatt 125 mm, Ø 160 mm) und Packung von Hand nachgezählt
{
  chk('C60-Zelle Fläche (cm²)', U.pseudoSquareArea(0.125, 0.160) * 1e4, 153.3, 0.002);
  // Zellband 0,3 m tief (eben), Halbspannweite 1 m, frei von 0,1 bis 0,97 m, Zellen 125 mm, 2 mm Fuge.
  // Einzelzellen: ⌊(0,87 + 0,002)/0,127⌋ = 6 Spalten zu ⌊0,302/0,127⌋ = 2 Zellen = 12.
  // Streifen bis 6 Zellen, Rand 2 mm, Fuge 3 mm: L = 6·0,125 + 5·0,002 + 0,004 = 0,764 m, Tiefe D = 0,129 m,
  // 2 Reihen (⌊0,303/0,132⌋); dahinter bleiben 0,103 m < L(1) = 0,129 m: 12 Zellen in 2 Modulen.
  const spec = { s: 0.125, A: 0.125 * 0.125 }, flat = (fs, fe) => ({ h: 1, yR: 0.1, yT: 0.97, bans: [], breaks: [], band: y => ({ xs: fs(y), xe: fe(y) }), arcLen: (y, a, b) => b - a });
  const msOf = P => U.modSpec(P, spec, 0.002), cnt = pk => pk.cols.reduce((q, c) => q + c.n, 0);
  const pc = U.packModules(flat(() => 0, () => 0.3), spec, msOf({ modType: 'cell' }), 0.002), ps = U.packModules(flat(() => 0, () => 0.3), spec, msOf({ modType: 'strip', modCells: 6, modEdge: 2, modGap: 3 }), 0.002);
  chk('Packung von Hand: Einzelzellen je Hälfte', cnt(pc), 12, 0);
  chk('Packung von Hand: Streifenmodule (Zellen, Module)', cnt(ps) * 10 + ps.mods.reduce((q, m) => q + m.m, 0), 122, 0);
  // Gepfeiltes Band (Vorder- und Hinterkante mit dx/dy = 0,1, also 5,7°): Streifen drehen sich mit (2 Reihen);
  // bei dx/dy = 0,25 (14°, mehr als 10° Drehung) passt über 0,764 m Länge nur eine Reihe
  const sw = t => U.packModules(flat(y => t * y, y => 0.3 + t * y), spec, msOf({ modType: 'strip', modCells: 6, modMin: 6, modEdge: 2, modGap: 3 }), 0.002);
  chk('Streifen folgen 5,7° Pfeilung (Reihen)', sw(0.1).mods[0].m, 2, 0);
  chk('Streifen bei 14° Pfeilung höchstens 10° gedreht (Reihen)', sw(0.25).mods[0].m, 1, 0);
  // Gedrehtes Modul als starres Rechteck (Fehlerliste L8): in Spannweitenrichtung L·cos φ + (m·D + (m − 1)·g_M)·|sin φ| breit, das Band
  // über diese ganze Breite geprüft. 5,7°, 2 Reihen: 0,764·cos 5,71° + 0,261·sin 5,71° = 786,18 mm (früher 764 mm als Parallelogramm);
  // 10°, 1 Reihe: 0,764·cos 10° + 0,129·sin 10° = 774,79 mm. Jede Reihe ein Rechteck 764 × 129 mm innerhalb dieser Breite
  const s1 = sw(0.1).mods[0], s2 = sw(0.25).mods[0], rr = U.modRowsOf(s1, { spec, g: 0.002, ms: { gm: 0.003 } }), dv = (a, b) => [b[0] - a[0], b[1] - a[1]];
  chk('Gedrehtes Modul 5,7°, 2 Reihen: Breite in Spannweite (mm)', (s1.y1 - s1.y0) * 1000, 786.18, 1e-5);
  chk('Gedrehtes Modul 10°, 1 Reihe: Breite in Spannweite (mm)', (s2.y1 - s2.y0) * 1000, 774.79, 1e-5);
  chk('Gedrehtes Modul: Reihen Rechtecke 764 × 129 mm in seiner Breite', rr.length === 2 && rr.every(q => { const [A, B, , D] = q.corners, u = dv(A, B), v = dv(A, D);
    return Math.abs(Math.hypot(...u) - 0.764) < 1e-9 && Math.abs(Math.hypot(...v) - 0.129) < 1e-9 && Math.abs(u[0] * v[0] + u[1] * v[1]) < 1e-12 && q.y0 >= s1.y0 - 1e-12 && q.y1 <= s1.y1 + 1e-12; }) ? 1 : 0, 1, 0);
  // Gleichwertige Lagen (Fehlerliste F6): Band nach außen beidseitig enger (dx/dy ±0,03); jede Drehung zwischen den Steigungen der
  // Kanten gibt gleich viele Reihen, also bleibt das Modul ungedreht (früher −1,7° aus Rundungsrauschen): [4 × 2][2 × 1] = 10 Zellen
  const nar = U.packModules(flat(y => 0.03 * y, y => 0.3 - 0.03 * y), spec, msOf({ modType: 'strip', modCells: 6, modMin: 1, modEdge: 2, modGap: 3 }), 0.002);
  chk('Gleichwertige Lagen: ungedreht (Zellen)', nar.mods.every(m => m.t === 0) ? cnt(nar) : 0, 10, 0);
  const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c }));
  const Cc = U.buildCase({ ...P, solarMode: 'count', nCellsWing: 40 }, comps);
  chk('Feste Zellzahl wird eingehalten', Cc.solar.n, 40, 0);
  // Belegung des Standardentwurfs (Fehlerliste F3, F6): am Knick y = e·b/2 = 1512,5 mm beginnen Zuspitzung, V-Form und Verwindung,
  // dort liegt eine Sperre so breit wie die Modulfuge [1511, 1514]; kein Modul läuft darüber, keines ist gedreht, 54 Zellen.
  // Je Hälfte (mm, Zellen lang × Modulreihen): 100–864 6×2, 867–1250 3×2, 1253–1509 2×1, 1514–2278 6×1, 2281–2410 1×1
  const Ck = U.buildCase({ ...P }, comps), yK = Ck.pf.e * Ck.pf.b / 2, mk = Ck.solar.modsHalf;
  chk('Standardentwurf: kein Modul über dem Knick, keines gedreht', !mk.some(md => md.y0 < yK - 1e-9 && md.y1 > yK + 1e-9) && mk.every(md => md.t === 0) ? 1 : 0, 1, 0);
  chk('Standardentwurf: Module je Hälfte', mk.map(m => `${Math.round(m.y0 * 1000)}-${Math.round(m.y1 * 1000)}:${m.n}x${m.m}`).join(' ') === '100-864:6x2 867-1250:3x2 1253-1509:2x1 1514-2278:6x1 2281-2410:1x1' ? 1 : 0, 1, 0);
  chk('Standardentwurf: Zellen', Ck.solar.n, 54, 0);
  // Solarmasse nach der Belegung (Fehlerliste F8): eine Verteilung für Schwerpunkt, Trägheit, Biegeentlastung, Aeroelastik und
  // Transportstücke. Von Hand: Modul 1 (2 Reihen zu 6 Zellen, y 0,100–0,864 m) wiegt 2·0,764·0,129·0,59 = 0,116296 kg je Hälfte;
  // Schwerpunkt |y| der Solarmasse 1,0607 m (früher 1,139 m: nach der Tiefe von der Wurzel bis zur letzten Zelle verteilt)
  const sI = Ck.bal.mi.items.find(i => i.key === 'solar'), h2 = Ck.pf.b / 2;
  let sm = 0, smy = 0; for (let i = 0; i < 2000; i++) { const a = i * h2 / 2000, b = a + h2 / 2000, m = U.solarStrip(Ck, a, b).m; sm += m; smy += m * (a + b) / 2; }
  chk('Solarmasse Modul 1 je Hälfte (kg)', U.solarStrip(Ck, 0.1, 0.864).m, 0.116296, 1e-5);
  chk('Solarmasse über die Halbspannweite = halbe Modulmasse', U.solarStrip(Ck, 0, h2).m, Ck.mass.solar / 2, 1e-9);
  chk('Solarmasse: Schwerpunkt |y| Massenliste = Streifen (m)', sI.y, smy / sm, 1e-5);
  chk('Solarmasse: Schwerpunkt |y| der Belegung (m)', sI.y, 1.0607, 5e-4);
  // Biegung: Oberseite als Kreisbogen mit Radius ρ = 2 (Einheitstiefe). Eine Zelle der Länge λ = 0,5 hat den Stich
  // f = ρ(1 − cos(λ/2ρ)), also f/λ = 3,12 %, und überall die Krümmung 1/ρ.
  const rho = 2, xs = [], yu = []; for (let i = 0; i <= 32; i++) { const x = i / 32; xs.push(x); yu.push(Math.sqrt(rho * rho - (x - 0.5) ** 2) - Math.sqrt(rho * rho - 0.25)); }
  const U0 = U.foilUpper({ key: 'kreisbogen-test', shape: { x: xs, yu, yl: yu.map(() => 0) } }), fRef = rho * (1 - Math.cos(0.5 / (2 * rho))) / 0.5;
  chk('Biegung: Stich je Zelllänge auf dem Kreisbogen', U.upSag(U0, 0.2, 0.7) / 0.5, fRef, 0.01);
  // zwischen 10 und 90 % der Tiefe (an den Enden des Splines ist die Krümmung nicht die des Kreises)
  const sIn = U.upS(U0, 0.9) - U.upS(U0, 0.1), bendOk = (beta, q) => { const b = U.bendScan(U0, 0.5, beta, q, 0.1, 0.9); return b ? (b.s1 - b.s0) / sIn : 0; };
  chk('Biegung: Stich knapp über der Grenze, keine Zelle', bendOk(fRef * 0.97, 100) === 0 ? 1 : 0, 1, 0);
  chk('Biegung: Stich knapp unter der Grenze, ganzes Band', bendOk(fRef * 1.03, 100), 1, 0.04);
  // Dehnung: κ = 1/ρ; zulässig κ_zul = 2q/λ, also Grenze bei q = λ/(2ρ) = 0,125
  chk('Dehnung knapp über der Grenze, keine Zelle', bendOk(1, 0.125 * 0.95) === 0 ? 1 : 0, 1, 0);
  chk('Dehnung knapp unter der Grenze, ganzes Band', bendOk(1, 0.125 * 1.05), 1, 0.04);
  // Ohne Grenzen reicht das Band genau von 10 bis 90 % (letzter Zellanfang sB − λ; früher am Raster nur 99,3 %, Fehlerliste H13)
  chk('Band genau bis an die Eingabegrenzen (Anteil)', bendOk(1, 100), 1, 1e-9);
  // Örtliche Dehnung (Fehlerliste L7): Oberseite y = −2x², Krümmung κ = 4/(1 + 16x²)^1,5 nimmt nach hinten ab; mit κ_zul = 1 (q = λ/2)
  // beginnt das Band, wo κ = κ_zul: x* = √((4^⅔ − 1)/16) = 0,3082. Das frühere Fenster l/12 mittelte und begann bei λ = 0,5 bei 0,2992
  const xp = [], yp = []; for (let i = 0; i <= 100; i++) { xp.push(i / 100); yp.push(-2 * (i / 100) ** 2); }
  const Up = U.foilUpper({ key: 'parabel-test', shape: { x: xp, yu: yp, yl: yp.map(() => 0) } });
  chk('Dehnung örtlich: Band beginnt bei κ = κ_zul (x/c)', U.bendScan(Up, 0.5, 1, 0.25, 0, 1).x0, Math.sqrt((Math.pow(4, 2 / 3) - 1) / 16), 0.005);
  const Ca = U.buildCase({ ...P, solarMode: 'area', solarArea: 0.9 }, comps);
  chk('Freie Zellfläche bleibt wie eingegeben (m²)', Ca.solar.a, 0.9, 1e-9);
  // Ebene Module auf dem Kreisbogen: Sehne der Länge λ hat den Stich δ = ρ(1 − cos(λ/2ρ)) (Einheitstiefe)
  const dRef = rho * (1 - Math.cos(0.5 / (2 * rho))), flatOk = d => { const b = U.flatScan(U0, 0.5, d, 0.1, 0.9); return b ? (b.s1 - b.s0) / sIn : 0; };
  chk('Eben: Abweichung knapp über der Grenze, kein Modul', flatOk(dRef * 0.97) === 0 ? 1 : 0, 1, 0);
  chk('Eben: Abweichung knapp unter der Grenze, ganzes Band', flatOk(dRef * 1.03), 1, 0.04);
  // Facetten auf dem Kreisbogen: Knick an jeder Kante = halber Sehnenwinkel λ/(2ρ)
  const fg = U.facetGeom(U0, 1, U.upS(U0, 0.25), 1, 0.5, 0);
  chk('Eben: Knick an der Modulkante auf dem Kreisbogen (°)', fg.kinks[0], 0.5 / (2 * rho) * 180 / Math.PI, 0.03);
}
// NeuralFoil im Browser (facet.js) gegen NeuralFoil in Python (nf_port.py, Netz xlarge): MH 139F aus den 33 Punkten
// der Datenbank, Kulfan-Anpassung und Beiwerte bei Re 200 000, α = 0, 4, 8°, Umschlag frei und bei x/c 0,3
{
  const f = U.foilByKey('mh139f'), s = f.shape, kp = U.kulfanFit([...s.x].reverse().concat(s.x.slice(1)), [...s.yu].reverse().concat(s.yl.slice(1)));
  chk('Kulfan-Anpassung MH 139F: Nasengewicht', kp.le, 0.463347, 1e-4);
  chk('Kulfan-Anpassung MH 139F: 3. Gewicht oben', kp.u[2], 0.358608, 1e-4);
  const r1 = U.nfAero(kp, 2e5, 1, [0, 4, 8]), r3 = U.nfAero(kp, 2e5, 0.3, [0, 4, 8]);
  chk('NeuralFoil xlarge: c_l bei α = 4°', r1.CL[1], 0.91427, 2e-4);
  chk('NeuralFoil xlarge: c_d bei α = 4°', r1.CD[1], 0.011785, 1e-3);
  chk('NeuralFoil xlarge: c_m bei α = 8°', r1.CM[2], -0.08652, 1e-3);
  chk('NeuralFoil xlarge: c_d bei α = 4°, Umschlag 30 %', r3.CD[1], 0.01341, 1e-3);
  // Facettenprofil: ohne belegte Fläche das Originalprofil; mit Modul ab 15 % mehr Widerstand bei Re 300 000 (Umschlag)
  chk('Facettenprofil ohne Fläche ist das Profil selbst', U.facetFoil(f, { xs: [[0.15, 0.57]], xtr: 0.15, phi: 0 }) === f ? 1 : 0, 1, 0);
  const F = U.facetFoil(f, { xs: [[0.15, 0.57]], xtr: 0.15, phi: 1 });
  chk('Facettenprofil: mehr Widerstand bei c_l 0,8, Re 300 000', U.profileCd(F, 'facet', 3e5, 0.8) > U.profileCd(f, 'free', 3e5, 0.8) * 1.1 ? 1 : 0, 1, 0);
  chk('Facettenprofil: c_l,max nicht höher', U.foilMeta(F, 'facet', 3e5).clmax <= U.foilMeta(f, 'free', 3e5).clmax + 1e-9 ? 1 : 0, 1, 0);
}
// Einbau der Module und CAD-Export am Standardentwurf
{
  const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c }));
  const ms = U.mountStudy(P, comps), by = Object.fromEntries(ms.map(r => [r.k, r]));
  chk('Einbau: eben mit Facetten und mehr Profilwiderstand', by.flat.C.solar.facet && by.flat.C.lvl.cdp > by.bent.C.lvl.cdp ? 1 : 0, 1, 0);
  chk('Einbau: Umschlag an der Kante kostet Leistung', by.trip.C.pProp > by.bent.C.pProp ? 1 : 0, 1, 0);
  for (const mount of ['bent', 'flat']) {
    const C = U.buildCase({ ...P, cellMount: mount }, comps), o = U.cadExport(C, { name: 'Prüfung' }), S = o.wing.sections;
    let A = 0; for (let i = 0; i + 1 < S.length; i++) A += (S[i].chord + S[i + 1].chord) / 2 * (S[i + 1].y - S[i].y);
    chk(`CAD ${mount}: Flügelfläche aus den Schnitten (mm²)`, 2 * A, o.wing.area_mm2, 0.002);
    const md = o.solar.wing_modules[0], sec = S.find(s => s.y >= md.y0) || S[0];
    chk(`CAD ${mount}: Module und Massen exportiert`, o.solar.wing_modules.length > 0 && md.corners.length === 4 && o.mass.items.length > 10 && Math.abs(o.mass.total - C.m * 1000) < 1 ? 1 : 0, 1, 0);
    chk(`CAD ${mount}: Schnitt Vorder- bis Hinterkante = Tiefe`, Math.hypot(sec.te[0] - sec.le[0], sec.te[2] - sec.le[2]), sec.chord, 0.002);
  }
  // Fehlerliste H13, L7: Zellband mit genauen Grenzen. Hinten bis an die Eingabe cellX1 = 90 % (früher am Raster 88,9 %), vorn wo
  // die örtliche Krümmung die Dehnung 0,10 % erreicht (ρ ≥ 82,5 mm): an der Wurzel bei 6,16 % (früher 4,59 % mit dem Fenster l/12,
  // örtlich bis 0,113 %). Der Modulrand darf dafür vorn und hinten um e über das Zellband ragen; so bleiben 54 Zellen. Größte örtliche
  // Dehnung über alle belegten Zellen 0,1006 % (die Zellen sitzen mit dem mittleren Bogenfaktor des Moduls, Fehlerliste N9).
  // Export je belegte Modulreihe: cells_span × cells_deep Zellen, cells belegt; eigenes Modul 6 × 2. Feste Zellzahl 44: exportiert
  // 44 Zellen (früher 48, volle Module); die letzte Reihe endet hinter ihrer letzten Zelle: 2 Zellen, 2·125 + 2 + 2·2 = 256 mm
  const C = U.buildCase({ ...P }, comps), sum = o => 2 * o.wing_modules.reduce((q, m) => q + m.cells, 0), ok = o => o.wing_modules.every(m => m.cells === m.cells_span * m.cells_deep);
  const so = C.solar, b0 = so.bands[0].b, Uw = U.foilUpper(C.foil), hw = C.pf.b / 2; let eMax = 0;
  for (const c of so.colsHalf) {
    const e = (c.y0 + c.y1) / 2 / hw, ch = C.pf.chordAt(e), xl = C.pf.xLE(e);
    for (let i = 0; i < c.n; i++) { const sa = U.upS(Uw, (U.colCellX(c, i, so.g) - xl) / ch); let km = 0; for (let j = U.upIdx(Uw.S, sa); j <= U.upIdx(Uw.S, sa + so.spec.s / ch) + 1; j++) km = Math.max(km, Uw.K[j]); eMax = Math.max(eMax, km / ch * so.spec.t / 2); }
  }
  chk('Zellband Wurzel: vorn an der Dehnung (% der Tiefe)', b0.why0 === 'strain' ? b0.x0 * 100 : 0, 6.16, 0.01);
  chk('Zellband Wurzel: hinten an der Eingabegrenze (x/c)', b0.why1 === 'limit' ? b0.x1 : 0, 0.9, 1e-9);
  chk('Größte örtliche Dehnung über alle Zellen (%)', eMax * 100, 0.1, 0.01);
  const oc = U.cadExport(U.buildCase({ ...P, modType: 'custom', modRows: 2 }, comps), {}).solar, w0 = oc.wing_modules[0];
  chk('CAD: eigenes Modul 6 × 2 Zellen, Schlüssel eindeutig', ok(oc) && w0.cells_span === 6 && w0.cells_deep === 2 && w0.module_row === 1 && oc.module.cells_deep === 2 && sum(oc) === oc.cells_wing ? 1 : 0, 1, 0);
  const on = U.cadExport(U.buildCase({ ...P, solarMode: 'count', nCellsWing: 44 }, comps), {}).solar, wl = on.wing_modules[on.wing_modules.length - 1];
  chk('CAD bei fester Zellzahl 44: exportierte Zellen', on.cells_wing === 44 && ok(on) ? sum(on) : 0, 44, 0);
  chk('CAD bei fester Zellzahl: letzte Reihe gekürzt (mm)', wl.cells_span === 2 ? wl.y1 - wl.y0 : 0, 256, 1e-9);
  // Gedrehte Module im CAD (Fehlerliste L8): bei 5° Pfeilung drehen die inneren Module um 5°; jede Reihe ist ein Rechteck (in der
  // Draufsicht rechtwinklig, Vorderkante so lang wie das Modul, 764 bzw. 383 mm), liegt in der Breite ihres Moduls, und die Module
  // halten die Modulfuge ein
  const C5 = U.buildCase({ ...P, sweep: 5 }, comps), m5 = C5.solar.modsHalf, r5 = U.cadExport(C5, {}).solar.wing_modules.filter(w => Math.abs(m5[w.module - 1].t) > 0.08);
  const sq = q => { const [A, B, , D] = q.corners, u = [B[0] - A[0], B[1] - A[1]], v = [D[0] - A[0], D[1] - A[1]]; return Math.abs(u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v); };
  chk('CAD Pfeilung 5°: gedrehte Reihen rechteckig, ohne Überlappung', r5.length === 4 && r5.every(w => Math.abs(Math.hypot(...[0, 1, 2].map(i => w.corners[1][i] - w.corners[0][i])) - (w.cells_span * 127 + 2)) < 0.5) &&
    m5.every(md => U.modRowsOf(md, C5.solar).every(q => sq(q) < 1e-12 && q.y0 >= md.y0 - 1e-12 && q.y1 <= md.y1 + 1e-12)) && m5.every((md, i) => !i || md.y0 >= m5[i - 1].y1 + C5.solar.ms.gm - 1e-9) ? 1 : 0, 1, 0);
}
// Massen: Servos einzeln an den Rudern, Eigenträgheit je Posten im CAD-Export (Σ mit Steiner = Gesamttensor mit I_xz),
// schräger Träger mit Deviationsprodukt, Normalleitwerk im Export als conventional
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), mi = C.bal.mi, o = U.cadExport(C, {});
  // Servolagen wie in der Massenschleife: Querruderservos im gebauten Flügel mit dem Einstellwinkel des ersten Reiseflug-Durchgangs (lvl0)
  const sv = U.servoLayout({ ...C, lvl: null }, C.bal.g), mm = 0.18 / sv.length, it = mi.items.filter(i => i.key.startsWith('comp:servo')), a1 = it.find(i => i.key === 'comp:servo:ail1');
  const dS = ['xx', 'yy', 'zz', 'xz'].map(k => Math.abs(it.reduce((s, i) => s + i['S' + k], 0) - sv.reduce((s, q) => s + mm * q[k[0]] * q[k[1]], 0))).reduce((a, b) => Math.max(a, b), 0);
  chk('Servos einzeln: 4 Posten, 180 g, Momente wie die Servolagen', it.length === 4 && Math.abs(it.reduce((s, i) => s + i.m, 0) - 0.18) < 1e-12 && dS < 1e-12 ? 1 : 0, 1, 0);
  chk('Querruderservo innen bei x (mm)', a1.x * 1000, 682.63, 1e-4);
  const e = o.mass.items; let M = 0, Mx = 0, Mz = 0; for (const q of e) { M += q.m; Mx += q.m * q.x; Mz += q.m * q.z; }
  const xc = Mx / M / 1000, zc = Mz / M / 1000, I = [0, 0, 0, 0];
  for (const q of e) { const m = q.m / 1000, dx = q.x / 1000 - xc, dz = q.z / 1000 - zc; I[0] += q.inertia_own[0] + m * dz * dz; I[1] += q.inertia_own[1] + m * (dx * dx + dz * dz); I[2] += q.inertia_own[2] + m * dx * dx; I[3] += q.inertia_own[3] + m * dx * dz; }
  chk('CAD: I_xx aus Eigenträgheit + Steiner (kg·m²)', I[0], mi.Ixx, 0.001); chk('CAD: I_yy aus Eigenträgheit + Steiner (kg·m²)', I[1], mi.Iyy, 0.001);
  chk('CAD: I_zz aus Eigenträgheit + Steiner (kg·m²)', I[2], mi.Izz, 0.001); chk('CAD: I_xz aus Eigenträgheit + Steiner (kg·m²)', I[3], mi.Ixz, 0.001);
  chk('CAD: Trägheit mit I_xz um den Schwerpunkt, Posten mit Gruppe', o.mass.inertia.Ixz === U.cadR(mi.Ixz, 4) && o.mass.inertia.about === 'Schwerpunkt' && e.every(q => q.grp === 'wing' || q.grp === 'pod') ? 1 : 0, 1, 0);
  const b = mi.items.find(i => i.key === 'boom'), g = C.bal.g, Lb = g.lBoom, ux = (g.boom1 - g.boom0) / Lb, uz = (g.zB1 - g.zB0) / Lb;
  chk('Schräger Träger: Deviationsprodukt m·l²/12·u_x·u_z (kg·m²)', b.Ixz0, b.m * Lb * Lb / 12 * ux * uz, 1e-12);
  chk('CAD: Normalleitwerk conventional (Schlüssel cross), T-Leitwerk T', o.htail.layout === 'conventional' && o.htail.layout_key === 'cross' && U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS, tailType: 'T' }, comps), {}).htail.layout === 'T' ? 1 : 0, 1, 0);
  // Zusatzdaten im Export (früher skripte/rechner_zusatz.cjs im CATIA-Arbeitsordner, nicht in diesem Repository): Servos, Neutralpunkt, Propeller, Holmstationen, Bauraum mit Werten, Stränge.
  // Propeller der Vorgabe 23,5 × 15,4″ (Fehlerliste L16, Teamentscheidung 02.12.): R 299 mm, Nabe 0,08·R = 23,92 mm
  const z = o.zusatz, s0 = z.servos[0], cw = z.solar.straenge.reduce((q, s) => q + s.zellen, 0);
  chk('CAD Version 2 mit Zusatz: Servos, Neutralpunkt, Propeller, Holm', o.version === 2 && z.servos.length === 6 && Math.abs(s0.x - 682.63) < 0.01 && Math.abs(s0.y - 1684.38) < 0.01 &&
    Math.abs(z.neutralpunkt.x - C.np.xnp * 1000) < 0.01 && z.propeller.R === 299 && z.propeller.nabe_r === 23.92 && z.propeller.blaetter === 2 && z.struktur.holm.stationen.length === 40 ? 1 : 0, 1, 0);
  chk('CAD-Zusatz: Bauraum mit Werten, Zellen der Stränge = Zellen Flügel', z.bauraum.pruefungen.length > 0 && z.bauraum.pruefungen.every(p => p.wert !== undefined && p.ergebnis) && cw === o.solar.cells_wing ? 1 : 0, 1, 0);
  const zf = U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS, structMode: 'fix' }, comps), {}).zusatz;
  chk('CAD-Zusatz bei fester Strukturmasse: ohne Struktur und Lasten', zf.struktur === null && zf.lasten === null && zf.servos.length === 6 ? 1 : 0, 1, 0);
  // Feste Strukturmasse: Vorgabe wie bisher (Rumpf und Träger 25 % bei 0,55 × Gondellänge); mit Trägeranteil Träger in seiner
  // Mitte und Rumpf im Flächenschwerpunkt der Gondelschale (Prototyp P1: 66,7/6,7/6,5 % von 3,45 kg)
  const Pf = { ...U.DEFAULT_PARAMS, structMode: 'fix', mZelle: 3.45 }, f0 = U.buildCase(Pf, comps).bal.mi.items, u0 = f0.find(i => i.key === 'fus');
  chk('Feste Strukturmasse, Vorgabe: Rumpf und Träger wie bisher', Math.abs(u0.m - 0.25 * 3.45) < 1e-12 && Math.abs(u0.x - 0.55 * Pf.fusL) < 1e-12 && !f0.some(i => i.key === 'boom') ? 1 : 0, 1, 0);
  const C1 = U.buildCase({ ...Pf, fixWing: 66.7, fixTail: 6.7, fixBoom: 6.5 }, comps), g1 = C1.bal.g, b1 = C1.bal.mi.items.find(i => i.key === 'boom'), u1 = C1.bal.mi.items.find(i => i.key === 'fus');
  chk('Feste Strukturmasse mit Träger: Träger in seiner Mitte (mm)', b1 ? b1.x * 1000 : 0, (g1.boom0 + g1.boom1) / 2 * 1000, 1e-9);
  chk('Feste Strukturmasse mit Träger: Trägermasse 6,5 % (g)', b1 ? b1.m * 1000 : 0, 224.25, 1e-9);
  chk('Feste Strukturmasse mit Träger: Rumpf in der Gondelschale (m)', u1.x, g1.fus.pod.Sx / g1.fus.pod.S, 1e-9);
}
// Seitenleitwerk flächentreu (Fehlerliste F1): Trapez mit der Fläche S_S, Wurzel 2·c_m/1,62, Spitze 0,62·Wurzel, Wurzel-Endleiste
// 1 cm hinter der Höhenleitwerks-Endleiste; Neutralpunkt t/4 der MAC in ihrer Höhe; Seitenruder mit ∫c_f² dz des Trapezes (F5)
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), g = C.bal.g, tg = C.tail, V = U.cadExport(C, {}).vtail, fd = U.flightDynamics(C);
  chk('Seitenleitwerk im CAD: Trapezfläche = S_S (mm²)', (V.root_chord + V.tip_chord) / 2 * V.height * V.count, V.area_mm2, 1e-3);
  chk('Seitenleitwerk im CAD: Wurzeltiefe (mm)', V.root_chord, 340.0, 3e-4);
  chk('Seitenleitwerk im CAD: Spitzentiefe (mm)', V.tip_chord, 210.8, 5e-4);
  chk('Seitenleitwerk: Wurzel-Endleiste 1 cm hinter dem HLW (mm)', V.x_le_root + V.root_chord, (g.xhTE + 0.01) * 1000, 5e-5);
  chk('Doppelträger: Wurzeltiefe je Seitenleitwerk (mm)', U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin' }, comps), {}).vtail.root_chord, 240.4, 3e-4);
  chk('Trägerlänge nur aus der Lage (toter Wert tail.lBoom entfernt, H9)', tg.lBoom === undefined && g.lBoom > 1.5 ? 1 : 0, 1, 0);
  const lam = 0.62, zM = tg.bv / 3 * (1 + 2 * lam) / (1 + lam), mac = 2 / 3 * tg.cvR * (1 + lam + lam * lam) / (1 + lam);
  chk('Seitenleitwerk: Neutralpunkt hinter der Vorderkante (mm)', (g.xacV - g.xvLE) * 1000, (0.32 * zM + 0.25 * mac) * 1000, 1e-9);
  chk('Seitenleitwerk: Hebelarm l_S = x_N,S − x_S (m)', fd.d.lvv, 1.5896, 5e-3);
  // Seitenruder auf dem Trapez über seine Höhe z₀ … b_S (unten frei für das Höhenruder, L2): Sf·cf = E²·(b_S − z₀)·(c₀² + c₀·c_Sp + c_Sp²)/3
  const cs = U.controlSurfaces(C, fd), r = cs.servo.find(s => s.name.startsWith('Seitenruder')), Er = U.ctrlGeom(C.P).Er, cut = U.ctrlCuts(C), c0 = tg.cvR * (1 - 0.38 * cut.z0 / tg.bv);
  chk('Seitenruder: Sf·cf = E²·Δz·(c₀² + c₀·c_Sp + c_Sp²)/3', r.Sf * r.cf, Er * Er * (tg.bv - cut.z0) * (c0 * c0 + c0 * tg.cvT + tg.cvT ** 2) / 3, 1e-9);
  // Aussparungen der Leitwerksruder (Fehlerliste L2): Höhenruder ±(Flossenwurzel/2 + 3 mm) = ±20,0 mm (mit der flächentreuen Flosse),
  // Seitenruder ab 0,35·c_H·sin 25° + 5 mm = 27,1 mm über dem Fuß; Wirksamkeit anteilig, Höhenruder braucht mehr Ausschlag
  chk('Höhenruder ausgespart: halbe Breite y_A (mm)', cut.yC * 1000, 19.98, 1e-3);
  chk('Seitenruder unten frei: h_A (mm)', cut.hC * 1000, 27.11, 1e-3);
  chk('Höhenruder Wirksamkeit k_H = 1 − 2·y_A/b_H', cut.kE, 0.9465, 2e-4);
  chk('Seitenruder Wirksamkeit k_S = 1 − h_A/b_S', cut.kR, 0.9385, 2e-4);
  chk('Höhenruder: größter Ausschlag mit Aussparung (°)', cs.elev.maxDeg, 15.71, 5e-3);
  chk('Seitenruder: größter Ausschlag mit Aussparung (°)', cs.rud.maxDeg, 12.24, 5e-3);
  const CT = U.buildCase({ ...U.DEFAULT_PARAMS, tailType: 'T', elevCf: 1 }, comps), cT = U.ctrlCuts(CT), V2 = U.cadExport(C, {});
  chk('Pendelruder am T-Leitwerk ohne Aussparung, Seitenruder oben frei', cT.kE === 1 && cT.top && cT.z0 === 0 && Math.abs(cT.z1 + cT.hC - CT.tail.bv) < 1e-12 ? 1 : 0, 1, 0);
  chk('CAD: Aussparung Höhenruder 20,0 mm, Seitenruder ab 27,1 mm', V2.htail.elevator.cutout_halfwidth === 20 && V2.vtail.rudder.z_from === 27.1 ? 1 : 0, 1, 0);
}
// Flügelsitz (Fehlerliste F2): Schnitte um t/4 gedreht, Flügel so verschoben, dass die Wurzel-Hinterkante auf der Gondeloberkante
// bleibt (negativer Einstellwinkel: Vorderkante); Rohr läuft unter der Endleiste durch; Bauraum prüft die gebaute Wurzel
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), g = C.bal.g, pf = C.pf, o = U.cadExport(C, {}), s0 = o.wing.sections[0], iw = U.wingIncidence(C);
  chk('Flügelsitz: Wurzel-Hinterkante auf der Gondel (x, z in mm)', Math.abs(s0.te[0] - (g.xLE0 + pf.cr) * 1000) <= 0.05 && Math.abs(s0.te[2] - g.zw * 1000) <= 0.05 ? 1 : 0, 1, 0);
  chk('Flügelsitz: Vorderkante z = z_F + c_W·sin i_F (mm)', s0.le[2], (g.zw + pf.cr * Math.sin(iw * Math.PI / 180)) * 1000, 6e-4);
  chk('Träger unter der Flügel-Endleiste: Anfang z (mm)', g.zB0 * 1000, 62.12, 2e-4);
  const it = C.bau.items.find(i => i.k === 'wingfus'), Cn = U.buildCase({ ...U.DEFAULT_PARAMS, v: 25 }, comps), sn = U.cadExport(Cn, {}).wing.sections[0];
  chk('Bauraum: gebaute Flügelwurzel frei von Gondel und Träger', it && it.sev === 'good' && Cn.bau.items.find(i => i.k === 'wingfus').sev === 'good' ? 1 : 0, 1, 0);
  chk('Negativer Einstellwinkel: Wurzel-Vorderkante auf der Gondel (mm)', U.wingIncidence(Cn) < 0 && Math.abs(sn.le[0] - Cn.bal.g.xLE0 * 1000) <= 0.05 ? sn.le[2] : 0, Cn.bal.g.zw * 1000, 6e-4);
  let nOk = 0;
  for (const fusType of ['pod', 'glider', 'twin']) for (const tailType of ['cross', 'T']) for (const motorPos of ['nose', 'pusher', 'fin']) { const b = U.buildCase({ ...U.DEFAULT_PARAMS, fusType, tailType, motorPos }, comps).bau; if (b.ok && b.items.find(i => i.k === 'wingfus').sev === 'good') nOk++; }
  chk('Alle 18 Anordnungen baubar, Flügelwurzel frei', nOk, 18, 0);
  // Querruderachse als Linienzug über Knick und Segmentgrenzen (Fehlerliste F4), Warnung für ein Segment über dem Knick
  const A = o.wing.ailerons, rg = U.ctrlGeom(C.P), h = pf.b / 2, wP = U.foilDat(C.foil0 || C.foil), xh = 1 - rg.E, zm = (U.datYu(wP, xh) + U.datYl(wP, xh)) / 2;
  let dMax = 0; const pl = A.hinge_polyline, pe = A.hinge_polyline_eta;
  for (let i = 0; i <= 50; i++) {
    const e = rg.e0 + (rg.e1 - rg.e0) * i / 50, tp = U.cadWingPt(C, e * h, xh, zm).map(v => v * 1000); let j = 0; while (j < pe.length - 2 && e > pe[j + 1]) j++;
    const t = (tp[1] - pl[j][1]) / (pl[j + 1][1] - pl[j][1]); dMax = Math.max(dMax, Math.hypot(...pl[j].map((v, k) => v + (pl[j + 1][k] - v) * t - tp[k])));
  }
  chk('Querruderachse: Linienzug bei η 0,5/0,55/0,725/0,95, Gerade bleibt', pe.join() === '0.5,0.55,0.725,0.95' && A.hinge_line.length === 2 ? 1 : 0, 1, 0);
  chk('Querruderachse: Linienzug höchstens 0,5 mm neben der Achse', dMax < 0.5 ? 1 : 0, 1, 0);
  const wk = C.bau.items.find(i => i.k === 'ailkink'), b55 = U.buildCase({ ...U.DEFAULT_PARAMS, ailEta0: 0.55 }, comps).bau;
  chk('Querrudersegment über dem Knick: Warnung, ab η 0,55 keine', wk && wk.sev === 'warn' && !b55.items.some(i => i.k === 'ailkink') ? 1 : 0, 1, 0);
}
// Einstellwinkel im CAD-Export (Fehlerliste H5–H7): Höhenleitwerk unbelastet gebaut (Trägerbiegung unter L_H im Reiseflug), belastet für
// DATCOM; Schnitte nach der Drehung um t/4; Zustand des Reiseflugs (Dichte, c_A) mit ausgegeben
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), o = U.cadExport(C, {}), H = o.htail, s0 = H.sections[0], fx = C.struct.tail.flex, RAD = 180 / Math.PI;
  chk('Höhenleitwerk: unbelastet − belastet = L_H/n·∂θ/∂L (°)', H.incidence_deg - H.incidence_loaded_deg, C.lvl.Lt / fx.nb * fx.H * RAD, 0.03);
  chk('DATCOM rechnet mit dem belasteten Einstellwinkel (°)', U.dcmGeoRechner(C).hlw.ih, H.incidence_loaded_deg, 2e-3);
  const dx = s0.te[0] - s0.le[0], dz = s0.te[2] - s0.le[2];
  chk('Höhenleitwerk-Schnitt: Sehne nach der Drehung (mm)', Math.hypot(dx, dz), H.chord, 1e-3);
  chk('Höhenleitwerk-Schnitt: Neigung = −tan i_H, t/4 auf (x_le + c/4, z)', Math.abs(dz / dx + Math.tan(H.incidence_deg / RAD)) < 2e-3 && Math.abs(s0.le[0] + 0.25 * dx - (H.x_le + H.chord / 4)) < 0.1 && Math.abs(s0.le[2] + 0.25 * dz - H.z) < 0.1 && H.pivot_x_c === 0.25 ? 1 : 0, 1, 0);
  const b = o.wing.incidence_basis, a = U.flightPower(C, b.v, 1, C.rho, C.nu).alpha;
  chk('Einstellwinkel gilt im Zustand incidence_basis (ρ, α)', b.rho === U.cadR(C.rho, 4) && H.incidence_basis.rho === b.rho && Math.abs(a - o.wing.incidence_deg) <= 1e-3 ? 1 : 0, 1, 0);
}
// Rumpfkontur (Fehlerliste H4): Knicke n1, t0 (Segler: Gondelende L1) sind Stationen, Nase dicht an der Spitze; gegen die Ellipse
// r = D/2·√(1 − (1 − x/n1)²) und den Zylinder höchstens 1,5 mm (an der Spitze), ab 10 mm unter 0,2 mm
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), fu = C.bal.g.fus, r = fu.D / 2, P = C.P;
  let e0 = 0, e10 = 0;
  for (let i = 0; i <= 20000; i++) { const x = fu.t0 * i / 20000, rt = x <= fu.n1 ? r * Math.sqrt(Math.max(0, 1 - (1 - x / fu.n1) ** 2)) : r, e = Math.abs(rt - U.fusAt(fu, x).d / 2); e0 = Math.max(e0, e); if (x > 0.01) e10 = Math.max(e10, e); }
  chk('Rumpfkontur: Knicke n1 und t0 sind Stationen, d(n1) = D', fu.st.some(s => s.x === fu.n1) && fu.st.some(s => s.x === fu.t0) && Math.abs(U.fusAt(fu, fu.n1).d - P.fusD) < 1e-12 ? 1 : 0, 1, 0);
  chk('Rumpfkontur: neben der Ellipse < 1,5 mm, ab x = 10 mm < 0,2 mm', e0 < 1.5e-3 && e10 < 0.2e-3 ? 1 : 0, 1, 0);
  const fg = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'glider' }, comps).bal.g.fus, o = U.cadExport(C, {}).fuselage.contour;
  chk('Seglerrumpf: Gondelende ist Station (Schale vorn und Röhre getrennt)', fg.st.some(s => s.x === fg.L1) && o.n1 === U.cadMm(fu.n1) && o.t0 === U.cadMm(fu.t0) ? 1 : 0, 1, 0);
}
// Massenposten und Leitungen (Fehlerliste H15–H17): Steckungen mit eindeutigem Schlüssel, Leitungen zu Höhen- und Seitenruder enden
// an den Servos, die Motorleitung zum Leitwerksmotor läuft durch die Flosse; Fahrtmesser nicht mehr am Ort des Motors
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), it = U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS, splits: 'both' }, comps), {}).mass.items;
  chk('Massenposten: Schlüssel eindeutig (zwei Steckungen)', new Set(it.map(i => i.key)).size === it.length && it.filter(i => i.key.startsWith('joint:')).length === 2 ? 1 : 0, 1, 0);
  let dMax = 0, nRun = 0;
  for (const over of [{}, { fusType: 'twin' }, { tailType: 'T' }, { fusType: 'glider' }]) {
    const C = U.buildCase({ ...U.DEFAULT_PARAMS, ...over }, comps), sv = U.servoLayout(C, C.bal.g).filter(s => s.kind !== 'ail');
    for (const r of C.harness.runs.filter(q => q.key === 'wservo' && q.segs[q.segs.length - 1].b[0] > C.bal.g.xTail - 0.5)) { const e = r.segs[r.segs.length - 1].b; nRun++; dMax = Math.max(dMax, Math.min(...sv.map(s => Math.hypot(e[0] - s.x, e[1] - s.y, e[2] - s.z)))); }
  }
  chk('Servoleitungen zum Leitwerk enden an den Servos (9 Leitungen)', nRun === 9 && dMax < 1e-9 ? 1 : 0, 1, 0);
  chk('Leitwerksmotor: Antriebsleitung durch die Flosse (m)', U.buildCase({ ...U.DEFAULT_PARAMS, motorPos: 'fin' }, comps).harness.motor.L, 2.7195, 5e-3);
  const mi = U.buildCase({ ...U.DEFAULT_PARAMS }, comps).bal.mi.items, pt = mi.find(i => i.key === 'comp:pitot'), mo = mi.find(i => i.key === 'motor');
  chk('Fahrtmesser am Flügel, nicht am Ort des Motors', pt && Math.hypot(pt.x - mo.x, pt.y - mo.y, pt.z - mo.z) > 0.3 && pt.y >= 0.5 ? 1 : 0, 1, 0);
}
// Rückenhutze (Fehlerliste L17 a): das Rohr hebt sich hinten von der Gondel ab; Verkleidung von x0 bis zum Gondelende mit Masse
// (Flächengewicht der Gondel) und Widerstand; Rohranfang, der halb in der Gondel liegt, nur halb benetzt
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), fr = C.bal.g.fair, it = C.bal.mi.items.find(i => i.key === 'fair'), P = C.P;
  chk('Rückenhutze: Anfang x0 (mm)', fr.x0 * 1000, 1056.6, 5e-4);
  chk('Rückenhutze: Höhe am Gondelende (mm)', fr.h1 * 1000, 76.14, 3e-3);
  chk('Rückenhutze: Seitenfläche (mm²)', fr.A * 1e6, 8183, 6e-3);
  chk('Rückenhutze: benetzt 2·A + d·L (m²)', fr.Swet, 2 * fr.A + P.boomD * (P.fusL - fr.x0), 1e-9);
  chk('Rückenhutze: Masse = w_Rumpf·Zuschlag·S_benetzt (g)', it ? it.m * 1000 : 0, P.wFus * (1 + P.rugged / 100) * fr.Swet * 1000, 1e-9);
  chk('Rückenhutze nur bei Gondel mit Rohrträger', !U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'glider' }, comps).bal.g.fair && !U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin' }, comps).bal.g.fair ? 1 : 0, 1, 0);
}
// Leitwerksbock (Fehlerliste L1): Spalt zwischen ansteigendem Träger und waagerechtem Leitwerksfuß, Seitenfläche, geschätzte Masse
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), tm = C.bal.g.tmount, it = C.bal.mi.items.find(i => i.key === 'tmount'), P = C.P;
  chk('Leitwerksbock: Spalt an der Seitenleitwerks-Vorderkante (mm)', tm.gapF * 1000, 32.78, 3e-3);
  chk('Leitwerksbock: Spalt an der Endleiste der Wurzel (mm)', tm.gapV * 1000, 0.94, 0.03);
  chk('Leitwerksbock: Seitenfläche (mm²)', tm.A * 1e6, 5735, 4e-3);
  chk('Leitwerksbock: Masse = w_Leitwerk·Zuschlag·(2·A + d·L) (g)', it ? it.m * 1000 : 0, P.wTail * (1 + P.rugged / 100) * (2 * tm.A + P.boomD * (tm.x1 - tm.x0)) * 1000, 1e-9);
  const tw = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin' }, comps).bal.g.tmount, gl = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'glider' }, comps).bal.g.tmount;
  chk('Leitwerksbock: Doppelträger je Träger, Segler auf der Röhre', tw && tw.n === 2 && gl && gl.n === 1 && gl.gapF > 0.01 ? 1 : 0, 1, 0);
}
// Nase und Antrieb im Export (Fehlerliste L6, ohne Nasenring): Spinner Ø 70 mm bis zur Station mit Nasendurchmesser 70 mm
// (x = n1·(1 − √(1 − (d/D)²)) = 35,5 mm), Nabe 0,08·R = 23,9 mm, Blattlänge R − r_Nabe = 275,1 mm (Propeller Ø 598 mm)
{
  const o = U.cadExport(U.buildCase({ ...U.DEFAULT_PARAMS }, U.DEFAULT_COMPS.map(c => ({ ...c }))), {}).propulsion;
  chk('Spinner: Grundplatte bei x (mm)', o.spinner.x_base, 35.5, 0.015);
  chk('Nabe 23,9 mm, Blatt 275,1 mm, Spinner Ø 70 mm vor der Blattebene', o.hub_r === 23.9 && o.blade_len === 275.1 && o.spinner.d === 70 && o.spinner.x_tip < o.prop_plane_x && o.firewall_x === o.spinner.x_base ? 1 : 0, 1, 0);
}
// Boden (Fehlerliste L3–L5, H1, H10, H11): Unterseite, Trägeranfang und Heck in der Landelage unbelastet ≥ 2 cm, voll eingefedert
// ≥ 0 über Grund; Kufenhöhe als Eingabe (alte Stände 5 cm); Klappblatt als Tangente an die Nase; Lagerhöhe über der Katapultschiene;
// Katapultlast mit Hangabtrieb; Abstand zu den Blättern und zur Blattebene
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), DEG = Math.PI / 180, th = 5 * DEG, C5 = U.buildCase({ ...U.DEFAULT_PARAMS, skidH: 0.05 }, comps), u5 = C5.bau.under;
  const C8 = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), g = C8.bal.g, fu = g.fus, u8 = C8.bau.under;
  // Heckkegel der Gondel von Hand: Unterkante −D/2·(1 − 0,75·ξ²), tiefster Punkt dort, wo sie mit tan θ fällt: ξ* = tan θ·(L − t0)/(0,75·D)
  const xi = Math.tan(th) * (fu.L - fu.t0) / (0.75 * fu.D), xs = fu.t0 + xi * (fu.L - fu.t0), Hh = (-fu.D / 2 * (1 - 0.75 * xi * xi) - C5.bal.g.zLow) * Math.cos(th) + (g.xSkid - xs) * Math.sin(th);
  chk('Landung, Kufe 5 cm: Heckkegel von Hand (x* = 1032,6 mm) (mm)', Hh * 1000, 14.30, 0.001);
  chk('Landung, Kufe 5 cm: Gondelunterseite unbelastet (mm)', u5.h0 * 1000, 14.30, 0.005);
  chk('Landung, Kufe 5 cm: voll eingefedert (mm)', u5.h1 * 1000, -25.55, 0.005);
  chk('Landung, Kufe 5 cm: nötig 50 + 25,55/cos 5° (mm)', u5.need * 1000, 75.64, 0.002);
  const t5 = C5.bau.items.find(i => i.k === 'tailground');
  chk('Landung, Kufe 5 cm: nicht baubar, Gondelunterseite genannt', !C5.bau.ok && t5.sev === 'crit' && /^Gondelunterseite bei x = 1,04 m/.test(t5.txt) ? 1 : 0, 1, 0);
  chk('Landung, Kufe 8 cm (Vorgabe): unbelastet (mm)', u8.h0 * 1000, 44.18, 0.005);
  chk('Landung, Kufe 8 cm (Vorgabe): voll eingefedert (mm)', u8.h1 * 1000, 4.33, 0.02);
  chk('Landung, Kufe 8 cm: baubar; Kufe niedriger als Federweg: nicht', C8.bau.ok && C8.bau.items.find(i => i.k === 'tailground').sev === 'good' && U.buildCase({ ...U.DEFAULT_PARAMS, skidH: 0.03 }, comps).bau.crit.some(i => i.k === 'tailground') ? 1 : 0, 1, 0);
  chk('Alte Stände ohne Kufenhöhe: 5 cm', U.paramsOld({ landGear: 'skid' }).skidH === 0.05 && U.paramsOld({ landGear: 'skid', skidH: 0.1 }).skidH === undefined && U.paramsOld({}).skidH === undefined ? 1 : 0, 1, 0);
  const tt = U.buildCase({ ...U.DEFAULT_PARAMS, zTail: -0.05, landPitch: 10 }, comps).bau.items.find(i => i.k === 'tailground'), th2 = U.buildCase({ ...U.DEFAULT_PARAMS, landPitch: 10.2, skidH: 0.2 }, comps).bau.items.find(i => i.k === 'tailground');
  chk('Heck setzt zuerst auf (Wortlaut wie bisher); Kufe 20 cm hebt das Heck', tt.sev === 'crit' && /^Heck setzt bei 10° Landewinkel zuerst auf/.test(tt.txt) && th2.sev === 'good' ? 1 : 0, 1, 0);
  const sk = U.skidSketch(g, C8.P);
  chk('Kufenskizze endet waagerecht im Bodenpunkt der Prüfung', sk[2][0] === g.xSkid && sk[2][1] === g.zLow && sk[1][1] === g.zLow && sk[0][0] < sk[1][0] ? 1 : 0, 1, 0);
  // Klappblatt: Gelenk r_G = 35 mm in der Blattebene, Blatt R − r_G, Tangente an die elliptische Nase plus halbe Blattdicke 3 mm (von Hand)
  const pc = C8.bau.pc, n1 = fu.n1, rG = 0.035, Lb = g.R - rG; let w = 0;
  for (let x = 1e-4; x <= n1; x += 1e-4) { const a = Math.atan2(fu.D / 2 * Math.sqrt(1 - (1 - x / n1) ** 2) + 0.003 - rG, x - g.xProp); if ((x - g.xProp) / Math.cos(a) <= Lb) w = Math.max(w, a); }
  chk('Klappblatt: Anlegewinkel an der Nase (°)', pc.fb.w / DEG, 10.64, 0.002);
  chk('Klappblatt: Anlegewinkel gegen Tangente an die Ellipse', pc.fb.w, w, 0.002);
  chk('Klappblatt, Kufe 8 cm: angelegt über Grund (mm)', pc.folded * 1000, 106.23, 0.002);
  chk('Klappblatt, Kufe 8 cm: voll eingefedert (mm)', pc.foldedC * 1000, 66.38, 0.002);
  chk('Klappblatt, Kufe 5 cm: angelegt über Grund (mm)', C5.bau.pc.folded * 1000, 76.34, 0.002);
  const Ct = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin', motorPos: 'pusher', skidH: 0.05 }, comps), gt = Ct.bal.g, Ht = (gt.zP - rG - gt.zLow) * Math.cos(th) + (gt.xSkid - (gt.xProp + gt.R - rG)) * Math.sin(th);
  chk('Druckpropeller, Doppelträger, Kufe 5 cm: Blattspitze hinten (mm)', Ct.bau.pc.folded * 1000, Ht * 1000, 1e-6);
  const Cb = U.buildCase({ ...U.DEFAULT_PARAMS, landGear: 'belly', landPitch: 0 }, comps), RA = U.REFS.atlantik, Ca = U.buildCase({ ...U.DEFAULT_PARAMS, ...RA.params }, RA.comps);
  chk('Bodenberührung gefaltet: Doppelträger 0,7 mm, Bauchlandung 0°', Ct.bau.pc.need === 'strike' && Ht < 0.01 && Cb.bau.pc.need === 'strike' && Cb.bau.pc.folded < 0 ? 1 : 0, 1, 0);
  chk('AtlantikSolar: Klappblatt über Grund (mm), baubar', Ca.bau.ok ? Ca.bau.pc.folded * 1000 : 0, 25.2, 0.005);
  // Katapultschiene: Lagerhöhe z_K − (z_P − R) + c_r = −160 + 299 + 25,4 mm; Druck- und Leitwerksmotor frei, Handstart ohne Prüfung
  chk('Katapultschiene: Lagerhöhe, Kufe 8 cm (mm)', C8.bau.rail * 1000, 164.4, 1e-9);
  chk('Katapultschiene: Lagerhöhe, Kufe 5 cm (mm)', C5.bau.rail * 1000, 194.4, 1e-9);
  const rFree = ['pusher', 'fin'].every(m => { const b = U.buildCase({ ...U.DEFAULT_PARAMS, motorPos: m }, comps).bau; return b.rail <= 0 && / frei$/.test(b.items.find(i => i.k === 'rail').txt); });
  chk('Katapultschiene: Druck-/Leitwerksmotor frei, Handstart ohne', rFree && !U.buildCase({ ...U.DEFAULT_PARAMS, launch: 'hand' }, comps).bau.items.some(i => i.k === 'rail') ? 1 : 0, 1, 0);
  const o = U.cadExport(C8, {}), L = o.landing, K = o.launch;
  chk('CAD: Landung mit Kufenhöhe und Freigang, Katapult mit Haken', L.height === 80 && L.z === -160 && L.stroke === 40 && L.clearance.unloaded === U.cadMm(u8.h0) && L.clearance.compressed === U.cadMm(u8.h1) &&
    K.cradle_min === 164.4 && K.rail_start_height === 1200 && K.hook[0] === L.x && K.hook[2] === -140 && K.hook_mass_g === 30 && Math.abs(o.zusatz.landung.kufe_bezier_xz[2][0] - g.xSkid * 1000) < 0.01 ? 1 : 0, 1, 0);
  // Katapult (H10): n_x = a/g + sin γ_S (Last längs der Schiene), bei 55 °C
  const lc = U.launchCheck(U.buildCase({ ...U.DEFAULT_PARAMS, tMax: 55, tMin: 25 }, comps));
  chk('Katapult: n_x − a/g = sin γ_S', lc.nx - lc.a / U.G, Math.sin(10 * DEG), 1e-9);
  chk('Katapult bei 55 °C: n_x (g)', lc.nx, 2.490, 0.002);
  chk('Formelkatalog: Katapult mit Hangabtrieb', U.FORMULAS.find(f => f.id === 'launch').f.includes('n_x = a/g + sin γ_S') ? 1 : 0, 1, 0);
  // Abstand zu den Blättern (axial) und zur Blattebene (axial + e, H11): Nase 30 mm hinter der Blattebene (Blätter 22 × 14″ des Teams: 1,5 cm)
  const zf = C8.bau.zone.find(z => z.k === 'fus'), pf = C8.bau.items.find(i => i.k === 'prop-fus');
  chk('Gondel – Blattebene = axial + e (mm)', (zf.ax + C8.bau.cl.e) * 1000, 30, 1e-9);
  chk('Text: 1,5 cm von den Blättern, 3,0 cm von der Blattebene', /^Gondel 1,5 cm von den Blättern \(3,0 cm von der Blattebene\)$/.test(pf.txt) ? 1 : 0, 1, 0);
}
// Solarleitungen (Fehlerliste F7): je Flügelhälfte ein Strang, alle 27 Zellen in Reihe. Strom = Zellstrom im MPP bei 1000 W/m²:
// 153,33 cm²·0,237/0,58 V = 6,265 A; Leiterlänge y_E + 2·L_Wurzel = 2,408 + 2·0,1576 = 2,723 m (letzte Zelle seit der Knicksperre,
// Fehlerliste F3, 7 mm weiter außen); Spannungsfall 1,5 % von 27·0,58 V: A = 2,723·6,265/(58·0,015·15,66) = 1,252 mm² → 16 AWG
// (1,31 mm²), 78,8 g. Früher 3,95 A gegen 1,15·U_Akku: 0,5 mm², 33,3 g
{
  const C = U.buildCase({ ...U.DEFAULT_PARAMS }, U.DEFAULT_COMPS.map(c => ({ ...c }))), w = C.harness.runs.find(r => r.key === 'wsol' && r.I);
  chk('Solarleitung: Strangstrom = Zellstrom im MPP (A)', w.I, 6.265, 0.002);
  chk('Solarleitung: Querschnitt nach Spannungsfall (mm²)', w.size.by === 'Spannungsfall' ? w.size.a : 0, 1.31, 0);
  chk('Solarleitungen Flügel: Masse (g)', C.harness.byKey.wsol * 1000, 78.8, 0.01);
}
// Bordleistung am Akku (Fehlerliste H19): Grundlast der Geräte, Spannungswandler 90 %, Leerlauf des Motorreglers 1 W. Von Hand:
// immer 13,1 W/0,9 + 1 W = 15,556 W; Einsatzfenster (1,2 + 0,35 + 0,4 + 3,8 + (6,1 − 3,8)·0,5) W/0,9 = 7,667 W; Tag 2,5 W/0,9 = 2,778 W;
// zusammen 26,00 W. Ohne Wandler und Reglerleerlauf 22,50 W; Stand bis Version 8 (Rechner 7 W × 50 % ohne Grundlast) 21,05 W
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C = U.buildCase({ ...U.DEFAULT_PARAMS }, comps), sum = C => C.comp.always + C.comp.mission + C.comp.day;
  chk('Bordleistung immer am Akku (W)', C.comp.always, 15.556, 1e-4);
  chk('Bordleistung im Einsatzfenster am Akku (W)', C.comp.mission, 7.667, 1e-4);
  chk('Bordleistung bei Tag am Akku (W)', C.comp.day, 2.778, 2e-4);
  chk('Bordleistung gesamt am Akku (W)', sum(C), 26.0, 1e-3);
  chk('Bordleistung ohne Wandler und Reglerleerlauf (W)', sum(U.buildCase({ ...U.DEFAULT_PARAMS, etaBus: 100, pEscIdle: 0 }, comps)), 22.5, 1e-9);
  const old = comps.map(c => (c.id === 'cpu' ? { id: c.id, name: c.name, group: c.group, m: c.m, p: 7, d: 50, on: true, sched: c.sched, cda: 0, x: c.x, y: 0, z: 0 } : c));
  chk('Bordleistung wie bis Version 8 (W)', sum(U.buildCase({ ...U.DEFAULT_PARAMS, etaBus: 100, pEscIdle: 0 }, old)), 21.05, 1e-9);
  // Akkuspannung im Reiseflug und Steigen: Bordleistung mit den Lasten „nur bei Tag“ wie in der Übersicht (pConsC)
  chk('Akku im Reiseflug: Leistung wie Übersicht (W)', U.battReport(C).pCruise, U.pConsC(C), 1e-12);
}
// Akku wahlweise aus Zellen (Fehlerliste L15): 6S6P aus 21700-Zellen 5,0 Ah, 70 g, Halter/BMS/Verbinder 480 g: 36·70 g + 480 g =
// 3,000 kg, 36·5 Ah·3,6 V = 648 Wh, Ladung 6·5 = 30 Ah. Molicel M65A (6,5 Ah, 74,5 g, Rest 218 g): 2,900 kg, 842,4 Wh = 290,5 Wh/kg,
// 39 Ah. Ohne Zellangabe (Vorgabe battNP 0) wie bisher 3 kg × 230 Wh/kg bei k_T 0,995: 686,8 Wh
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), P = { ...U.DEFAULT_PARAMS, battTempCoef: 0, battNP: 6 };
  const C1 = U.buildCase({ ...P, battCellAh: 5, battCellG: 70, battPackG: 480 }, comps), C2 = U.buildCase({ ...P, battCellAh: 6.5, battCellG: 74.5, battPackG: 218 }, comps);
  chk('Akku aus 6S6P 21700: Masse (kg)', C1.mass.batt, 3.0, 1e-9);
  chk('Akku aus 6S6P 21700: Energie (Wh)', C1.cap, 648, 1e-9);
  chk('Akku aus 6S6P 21700: Ladung (Ah)', U.battPack(C1).Q, 30, 1e-9);
  chk('Akku aus 6S6P M65A: Masse (kg)', C2.mass.batt, 2.9, 1e-9);
  chk('Akku aus 6S6P M65A: Energie (Wh)', C2.cap, 842.4, 1e-9);
  chk('Akku aus 6S6P M65A: Energiedichte (Wh/kg), Ladung (Ah)', Math.abs(C2.P.battSpec / 290.4828 - 1) < 1e-6 && Math.abs(U.battPack(C2).Q - 39) < 1e-9 ? 1 : 0, 1, 0);
  chk('Akku ohne Zellangabe wie bisher (Wh)', U.buildCase({ ...U.DEFAULT_PARAMS }, comps).cap, 686.8, 1e-3);
}
// Einbau in der Gondel (nur Warnungen): Hüllquader aus der Komponentenliste, sonst Würfel aus der Masse bei 1 g/cm³; Akku als
// 6S6P-21700-Block 235 × 72 × 92 mm; 3 mm Wand. Standardentwurf: die Kameras in der Nase ragen hinaus, „baubar“ bleibt
{
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), b = U.buildCase({ ...U.DEFAULT_PARAMS }, comps).bau, ir = b.boxes.find(x => x.key === 'comp:ir');
  chk('Einbau: nur die Kameras ragen aus der Gondel, baubar bleibt', b.items.filter(i => i.k.startsWith('fit-comp')).map(i => i.k).sort().join() === 'fit-comp:ir,fit-comp:rgb' && b.ok ? 1 : 0, 1, 0);
  chk('Einbau: Wärmebildkamera als 80-g-Würfel, Überstand (mm)', -ir.margin * 1000, 22.28, 0.002);
  chk('Einbau: Akkublock, Rand zur Gondelwand (mm)', b.boxes.find(x => x.key === 'batt').margin * 1000, 18.59, 0.002);
  const b2 = U.buildCase({ ...U.DEFAULT_PARAMS }, comps.map(c => c.id === 'ir' ? { ...c, ext: true } : c.id === 'rgb' ? { ...c, box: [30, 20, 20] } : c)).bau;
  chk('Einbau: außen angebaut nicht geprüft, Hüllmaß statt Würfel', !b2.items.some(i => i.k === 'fit-comp:ir') && b2.boxes.find(x => x.key === 'comp:rgb').est === false ? 1 : 0, 1, 0);
}
// Schatten: Schnitt Vieleck mit Zellrechteck; senkrechtes Rechteck (0,3 m tief, 0,4 m hoch) bei 45° Sonne von der Seite
// wirft einen Schatten von 0,3 × 0,4 m auf die Ebene seines Fußes
{
  chk('Schatten: halbe Überdeckung einer Zelle (m²)', U.clipRect([[0.05, -1], [1, -1], [1, 1], [0.05, 1]], 0, 0.1, 0, 0.1), 0.005, 1e-9);
  const fin = { poly: [[0, 0, 0], [0, 0, 0.4], [0.3, 0, 0.4], [0.3, 0, 0]] }, h = 45 * Math.PI / 180, s = [0, Math.cos(h), Math.sin(h)];
  chk('Schatten: senkrechtes Rechteck bei 45° (m²)', U.polyArea(U.shadowOn(fin, s, 0)), 0.12, 1e-6);
  // Seitenleitwerk über Höhenleitwerkszellen (Pendelhöhenruder, 16,7 cm tief: eine Modulreihe passt): Verlust nimmt
  // mit der Sonnenhöhe ab und ist ohne Bypassdioden größer
  const comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C1 = U.buildCase({ ...U.DEFAULT_PARAMS, htSolar: 80, elevCf: 1, arH: 4 }, comps), C2 = U.buildCase({ ...U.DEFAULT_PARAMS, htSolar: 80, elevCf: 1, arH: 4, bypass: 'none' }, comps), C3 = U.buildCase({ ...U.DEFAULT_PARAMS, htSolar: 80, elevCf: 1, arH: 4, tailType: 'T' }, comps);
  chk('Schatten Höhenleitwerk: ohne Bypassdioden mehr Verlust', C2.shade.H[30] > 1.5 * C1.shade.H[30] && C1.shade.H[30] > 0.05 ? 1 : 0, 1, 0);
  chk('Schatten Höhenleitwerk: T-Leitwerk schattenfrei', C3.shade.H[30] < 1e-6 ? 1 : 0, 1, 0);
}
// Wirbelflattern: Normalkraft aus den Ableitungen gegen die Normalkraft des Propellermodells, Rückwärtswirbel bei
// weicher, gleich steifer Lagerung, höhere Flattergeschwindigkeit bei steiferer Lagerung
{
  const P = { ...U.DEFAULT_PARAMS }, g = U.propGeometry(P), rho = 1.225, nu = 1.5e-5, n = 2900 / 60, d = U.whirlDerivs(g, 15, n, rho, nu);
  chk('Wirbelflattern: ½·V·I_Bt / Normalkraft-Ableitung', 0.5 * 15 * d.IBt / U.propNormalDeriv(g, 15, n, rho, nu), 1, 0.02);
  const vf = f => { const a = 0.3, I = 0.6 * a * a + 0.002, k = 1 / Math.sqrt(I), M = { modes: [{ omega: 2 * Math.PI * f, psi: 0, v: 0, th: k, u: a * k }, { omega: 2 * Math.PI * f, psi: k, v: a * k, th: 0, u: 0 }] };
    for (let V = 3; V <= 150; V += 1) { const A = U.whirlMatrix(M, U.whirlDerivs(g, V, n, rho, nu), V, 0, 2 * Math.PI * n, 1.8e-3, 1, 0.015), z = U.eigReal(A).filter(z => z.im > 1e-6).find(z => z.re > 0); if (z) return { V, kind: U.whirlSense(A, z, M, 1) }; } return { V: Infinity }; };
  const a5 = vf(5), a10 = vf(10);
  chk('Wirbelflattern weich gelagert: rückwärts umlaufend', a5.kind === 'rückwärts' ? 1 : 0, 1, 0);
  chk('Wirbelflattern: steifere Lagerung, später instabil', a10.V > 1.3 * a5.V ? 1 : 0, 1, 0);
}
// Gepfeilter Flügel: Wurzel über Zwangsbedingungen an den Flugzeugachsen, Gegenprobe zur Flugdynamik (Wirbelgitter)
{
  const C = U.buildCase({ ...U.DEFAULT_PARAMS, sweep: 10 }, U.DEFAULT_COMPS.map(c => ({ ...c }))), fd = U.flightDynamics(C), bf = U.bodyFreedom(C, U.freeModes(C), { nStep: 4 });
  chk('Pfeilung 10°: ω frei / Flugdynamik', bf.spRigid.wn / fd.lon.sp.wn, 1, 0.05);
  chk('Pfeilung 10°: ζ frei / Flugdynamik', bf.spRigid.zeta / fd.lon.sp.zeta, 1, 0.05);
}
// Entwurfsvorschläge: freie Größen aus Gruppen und Anforderungen, Ver- und Entschlüsseln, Vergleich nach Deb
{
  const P = { ...U.DEFAULT_PARAMS };
  const req = { 'p:span': { fix: false, min: 5, max: 6, allow: null }, 'p:airfoil': { fix: true, val: P.airfoil }, 'p:matCap': { fix: false, min: null, max: null, allow: ['cfk_ud', 'gfk_ud'] } };
  const { vars, info } = U.optVarSet(P, req, ['wing', 'struct'], ['dihedral'], 'payload'), by = Object.fromEntries(vars.map(v => [v.k, v]));
  const okSet = by.span && by.span.lo === 5 && by.span.hi === 6 && !by.airfoil && info.find(i => i.k === 'airfoil').why === 'fix' && !by.dihedral && by.matCap.opts.join() === 'cfk_ud,gfk_ud' && by.payloadExtra && !by.v && by.taper && !by.propD;
  if (!okSet) bad++; console.log(`${okSet ? 'ok    ' : 'FEHLER'} Freie Größen: Bereich, festgehalten, abgewählt, erlaubte Werte, Gruppen, Nutzlast`);
  chk('Raster beim Entschlüsseln (Spannweite 0,05 m)', U.optDecodeVal(by.span, 0.4321), 5.45, 1e-12);
  chk('Auswahl ver- und entschlüsseln', by.matCap.opts.indexOf(U.optDecodeVal(by.matCap, U.optEncodeVal(by.matCap, 'gfk_ud'))), 1, 0);
  chk('Verletzung relativ zur Grenze', U.consViol(9, { min: null, max: 8 }), 0.125, 1e-12);
  const order = [{ viol: 0.2, f: 1 }, { viol: 0, f: 5 }, { viol: 0, f: 3 }, { viol: 0.1, f: 9 }].sort((a, b) => (U.optBetter(a, b) ? (U.optBetter(b, a) ? 0 : -1) : 1)).map(x => x.f).join();
  if (order !== '3,5,9,1') bad++; console.log(`${order === '3,5,9,1' ? 'ok    ' : 'FEHLER'} Vergleich nach Deb: zulässig vor unzulässig, dann Ziel bzw. Verletzung`);
}
// Schlussprüfung Gruppe G: Geometrie, Antrieb, Massen, Export (G1, G3–G6, A1, A2, A4–A8)
{
  const t = (name, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}`); }, comps = () => U.DEFAULT_COMPS.map(c => ({ ...c })), P0 = U.DEFAULT_PARAMS;
  // G1: Seglerrumpf, letzte Rumpfstation genau bei L (vorher 1 ulp dahinter: (1 − ξ)^1,6 = NaN, ganzes Modell NaN, trotzdem „baubar“)
  const Cg = U.buildCase({ ...P0, fusType: 'glider', tailArm: 1.89 }, comps());
  chk('Seglerrumpf, Hebelarm 1,89 m: Abflugmasse (kg)', Cg.m, 7.9645, 0.01);
  t('Seglerrumpf, Hebelarm 1,89/1,91/1,94 m: Masse endlich, letzte Station genau bei L', [1.89, 1.91, 1.94].every(a => { const C = U.buildCase({ ...P0, fusType: 'glider', tailArm: a }, comps()), f = C.g0.fus; return Number.isFinite(C.m) && f.st[f.st.length - 1].x === f.L; }));
  const Cd = U.buildCase({ ...P0 }, comps()), bN = U.bauraum({ ...Cd, m: NaN }, Cd.bal.g);
  t('Bauraum: Masse NaN ist nicht baubar', !bN.ok && bN.crit.some(i => i.k === 'calc') && Cd.bau.ok);
  // G3: Drall am Seitenleitwerk mit den Hebelarmen der Seitenstabilität (Neutralpunkt des Seitenleitwerks in der Höhe der MAC)
  { const C = U.buildCase({ ...P0, motorPos: 'pusher' }, comps()), cg = U.climbGlide(C), V = cg.bestC.V, T = cg.bestC.Tmax, CL = U.aero(C, V, 1, C.rho, C.nu, T).CL, pw = U.powerEffects(C, T, V, C.rho, (CL - C.lvl0.CL) / C.np.CLa, CL), d = U.flightDynamics(C).d;
    chk('Drall am Seitenleitwerk: C_l/C_n = z_S/l_S der Seitenstabilität', pw.ClSw / pw.CnSw, d.zv / d.lvv, 1e-9); }
  // G4, A8: Ruderflattern ohne die Aussparungen der Leitwerksruder; Drehträgheit am Servo mit ∫c_f³ (Querruder je Segment, Seitenruder auf dem Trapez)
  { const V = U.vibAnalysis(Cd), P = Cd.P, tg = Cd.tail, pf = Cd.pf, cut = U.ctrlCuts(Cd), rg = U.ctrlGeom(P), xr = Math.min(0.8, Math.max(0.1, P.ctrlXcg / 100)), kI = P.wCtrl * (xr * xr + 0.07);
    chk('Ruderflattern: Seitenruder von z₀ bis z₁ (m)', V.fin.span, cut.z1 - cut.z0, 1e-9);
    chk('Ruderflattern: Höhenruder ohne die Aussparung b_H − 2·y_A (m)', V.ht.span, tg.bh - 2 * cut.yC, 1e-9);
    chk('Seitenruder am Servo: I = w_R·(x_R² + 0,07)·∫c_f³ dz', V.fin.fNom.I, kI * U.finStrip(tg, rg.Er, cut.z0, cut.z1).I3, 1e-9);
    const em = (rg.e0 + rg.e1) / 2, dy = (em - rg.e0) * pf.b / 2, fMid = U.ctrlFreq(P, U.ctrlProps(P, pf.chordAt(em) * rg.E, 0), dy, 0).f;
    chk('Querruder am Servo: I des inneren Segments mit ∫c_f³ dy', V.ail.fNom.I, kI * U.flapStrip(pf, rg.E, rg.e0, em).I3, 1e-9);
    chk('Querruder: inneres Segment 0,81 × Frequenz mit der mittleren Tiefe', V.ail.fNom.f / fMid, 0.808, 0.01);
    let num = 0; for (let i = 0; i < 4000; i++) { const e = rg.e0 + (rg.e1 - rg.e0) * (i + 0.5) / 4000; num += (rg.E * pf.chordAt(e)) ** 3 * (rg.e1 - rg.e0) / 4000 * pf.b / 2; }
    chk('flapStrip: ∫c_f³ dy über den Knick wie numerisch', U.flapStrip(pf, rg.E, rg.e0, rg.e1).I3, num, 1e-6);
    const Ct = U.buildCase({ ...P0, fusType: 'twin' }, comps()), ct = U.ctrlCuts(Ct), ht = U.tailCase(Ct, 'ht', 1, Ct.P.vmax, 60, 1);
    t('Ruderflattern Doppelträger: Höhenruder von der Mitte bis y_A vor dem Träger', ht.r0 === 0 && Math.abs(ht.r1 - (Ct.tail.bh / 2 - ct.yC)) < 1e-12); }
  // G5: Seglerrumpf hat weder Gondel noch Träger
  { const w = U.buildCase({ ...P0, fusType: 'glider' }, comps()).bau.items.find(i => i.k === 'wingfus'), w2 = U.buildCase({ ...P0, fusType: 'glider', fusL: 0.9, fusD: 0.22, zTail: 0.3, tailType: 'T' }, comps()).bau.items.find(i => i.k === 'wingfus');
    t('Seglerrumpf: Flügelwurzel gegen „Rumpf“, ohne Gondel und Träger', w.l === 'Flügelwurzel – Rumpf' && !/Gondel|Träger/.test(w.txt + w2.txt) && /^Rumpf tritt/.test(w2.txt)); }
  // G6: Formelanker der Bauraum-Hinweise (ui-views4.js fidBau): Ruderaussparung, Leitwerksbock, Rückenhutze, Motorgondel, Rechnung
  { const m = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui-views4.js'), 'utf8').match(/const fidBau = (it => .*);$/m), fid = m ? new Function(`return ${m[1]}`)() : null;
    const its = [{}, { fusType: 'twin', motorPos: 'pusher' }, { fusType: 'glider', tailType: 'T', motorPos: 'fin' }, { motorPos: 'pusher' }].flatMap(ex => U.buildCase({ ...P0, ...ex }, comps()).bau.items);
    const want = { ctrlcut: 'ctrl-elev', tmount: 'drag-tail', fair: 'drag-fus', nac: 'bau-place', calc: 'mass-loop', 'wingcomp-pitot': 'mass-cg' };
    t('Bauraum-Hinweise führen zur passenden Formel', !!fid && [...its, { k: 'calc' }, { k: 'wingcomp-pitot' }].every(i => U.FORMULA_BY_ID[fid(i)] && (!want[i.k] || fid(i) === want[i.k])) && ['ctrlcut', 'tmount', 'fair', 'nac'].every(k => its.some(i => i.k === k))); }
  // A1: Sky-Sailor mit seinen 216 Zellen (23,7 cm²) in der grünen Ampel der Validierung (±6 %); Antrieb beider Referenzen festgeschrieben
  { const R = U.REFS.skysailor; chk('Sky-Sailor Abflugmasse (kg), Ampel grün', U.buildCase({ ...P0, ...R.params }, R.comps).m, 2.5, 0.06);
    const D2 = { ...P0, propPitch: 0.45, motKv: 140, motR: 0.1, motI0: 0.3, motImax: 30, nCells: 12, propBlades: 3, propChord: 0.9, gearRatio: 2 };
    t('Referenzen unabhängig von den Antriebsvorgaben (Masse, Startschub)', ['atlantik', 'skysailor'].every(k => { const r = U.REFS[k], a = U.buildCase({ ...P0, ...r.params }, r.comps), b = U.buildCase({ ...D2, ...r.params }, r.comps); return a.m === b.m && U.launchCheck(a).TW === U.launchCheck(b).TW; })); }
  // A2: Fahrtmesser und Lichter am Flügel wandern bei der Trimmung über den Flügel mit (Masse, Leitung, Schwingung, Export); Warnung,
  // wenn die Flügelvorderkante verschoben ist und sie nicht mehr in der Flügeltiefe liegen
  { const C = U.buildCase({ ...P0, trimMode: 'wing', xBatt: 0.3 }, comps()), s = C.bal.s, E = U.cadExport(C, { name: 'x', date: 'd' });
    const ok = ['pitot', 'lights'].every(id => { const c = C.comps.find(q => q.id === id), it = C.bal.mi.items.find(i => i.key === 'comp:' + id), wp = C.layout.wingPoints.find(p => p.key === id);
      const ends = C.harness.runs.filter(r => r.key === 'wlight' && r.segs.some(q => Math.abs(Math.abs(q.b[1]) - Math.min(C.pf.b / 2, Math.abs(c.y))) < 1e-9)).map(r => r.segs[r.segs.length - 1].b[0]);
      return it.grp === 'wing' && Math.abs(it.x - (c.x + s)) < 1e-12 && Math.abs(wp.x - it.x) < 1e-12 && ends.length === 2 && ends.every(x => Math.abs(x - it.x) < 1e-12) && E.mass.items.find(q => q.key === 'comp:' + id).grp === 'wing'; });
    t('Komponenten am Flügel wandern mit dem Flügel (s ≈ −11 cm)', ok && s < -0.1 && !C.bau.items.some(i => i.k.startsWith('wingcomp')));
    const w = U.buildCase({ ...P0, xWingLE: 0.62 }, comps()).bau.items.filter(i => i.k.startsWith('wingcomp') && i.sev === 'warn').map(i => i.k).join();
    t('Flügelvorderkante verschoben: Warnung für Fahrtmesser und Lichter', w === 'wingcomp-pitot,wingcomp-lights' && !Cd.bau.items.some(i => i.k.startsWith('wingcomp'))); }
  // A4: Solarleitung des Höhenleitwerks mit der Länge ihres Wegs bemessen (Doppelträger: vorher 0,88 % statt höchstens 0,8 %)
  { const C = U.buildCase({ ...P0, fusType: 'twin', htSolar: 40, elevCf: 1, arH: 4, wireDropSol: 0.8 }, comps()), r = C.harness.runs.find(q => q.key === 'wsolht');
    t('Solarleitung Höhenleitwerk: Spannungsfall über den Weg höchstens wie vorgegeben', !!r && U.CU.rhoE * 2 * r.L * r.I / (r.size.a * 1e-6) / r.U <= 0.008); }
  // A5: eine Regel für alte Stände in sanitize() und tools/cad_export.cjs (paramsOld mit Version)
  t('Alte Stände: bis Version 8 ohne Wandler und Reglerleerlauf, bis 7 Fläche frei', U.paramsOld({ landGear: 'skid' }, 8).etaBus === 100 && U.paramsOld({}, 8).pEscIdle === 0 && U.paramsOld({ etaBus: 90, pEscIdle: 1 }, 8).etaBus === undefined
    && U.paramsOld({}, 9).etaBus === undefined && U.paramsOld({}, 7).solarMode === 'area' && U.paramsOld({}, 8).solarMode === undefined && U.paramsOld({ solarMode: 'fill' }).solarMode === undefined);
  t('cad_export.cjs nutzt paramsOld mit der Version des Stands', /U\.docInputs\(doc\)/.test(fs.readFileSync(path.join(__dirname, '..', 'tools', 'cad_export.cjs'), 'utf8')) && /paramsOld\(p, doc && doc\.v\)/.test(U.docInputs.toString()));
  // A6, A5: sanitize() der Oberfläche (ui-base.js mit Stummeln für die Seite): gespeicherter Standard aus Version 8 rechnet weiter wie damals,
  // trägt aber nicht mehr die Vorlage; Teamräume (Version 8 mit allen Eingaben) behalten sie
  { const vm = require('vm'), SRC = path.join(__dirname, '..', 'src'), mods = [...JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'modules.json'), 'utf8')).model, 'ui-base.js'];
    const nop = () => null, ctx = { console, TextDecoder, TextEncoder, WebAssembly, setTimeout, clearTimeout, document: { addEventListener: nop, querySelector: nop, querySelectorAll: () => [], getElementById: nop }, window: { addEventListener: nop }, location: { hash: '' }, localStorage: { getItem: nop, setItem: nop } };
    vm.createContext(ctx); vm.runInContext(mods.map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n;\n') + '\n;if (typeof sanitizeDc === "undefined") var sanitizeDc = () => null;\nthis.__s = sanitize; this.__af = setAirfoils;', ctx);
    ctx.__af(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'airfoils.json'), 'utf8')));
    const p8 = { ...P0 }; delete p8.etaBus; delete p8.pEscIdle;
    const s8 = ctx.__s({ v: 8, params: p8, comps: U.DEFAULT_COMPS, preset: 'design' }), sT = ctx.__s({ v: 8, params: { ...P0 }, comps: U.DEFAULT_COMPS, preset: 'design' });
    t('Gespeicherter Stand Version 8: η_Bus 100 %, 0 W, Vorlage geleert (Hinweis), Teamraum behält sie', s8.params.etaBus === 100 && s8.params.pEscIdle === 0 && s8.preset === '' && s8.altPreset === 'design' && sT.preset === 'design' && sT.params.etaBus === P0.etaBus); }
  // A7: Abrissverzögerung nach Snel höchstens bis zur geraden Auftriebskurve (an der Blattwurzel ist 3·(c/r)² > 1): APC nahe am Stand
  { const g = U.propGeometry({ propGeom: 'apc10x7', propFoil: 'qprop' }), n = 9200 / 60, a = U.bemt(g, 0.0628 * n * 0.254, n, 1.225, 1.46e-5);
    chk('APC 10x7E nahe am Stand, Snel begrenzt: C_T (vorher 0,1219)', a.CT, 0.1205, 0.003); }
}
// Digital DATCOM: Leser der Druckausgabe an den Sollausgaben der Beispielfälle (AFFDL-TR-79-3032)
{
  const FX = path.join(__dirname, 'fixtures', 'datcom'), rd = n => fs.readFileSync(path.join(FX, n), 'utf8');
  const t = (name, cond) => chk('DATCOM-Ausgabe: ' + name, cond ? 1 : 0, 1, 0);
  const e3 = U.dcmParse(rd('ex3.out'));
  const s3 = e3.seiten.find(s => s.art === 'statisch' && s.konfiguration === 'WING-BODY-HORIZONTAL TAIL CONFIGURATION' && s.flug.mach === 0.6);
  const r4 = s3 && s3.tabellen.find(x => x.art === 'statisch').zeilen.find(r => r.werte.ALPHA === 4);
  t('Tabelle Flügel-Rumpf-Höhenleitwerk bei α = 4°', r4 && r4.werte.CD === 0.026 && r4.werte.CL === 0.27 && r4.werte.CM === -0.0535 && r4.werte.CLA === 6.801e-2 && r4.werte.CLB === -1.189e-3 && r4.kennung.CYB === U.DCM_LEER);
  const dw = s3 && s3.tabellen.find(x => x.art === 'abwind');
  t('Abwind und Staudruck am Leitwerk', dw && dw.zeilen.length === 9 && dw.zeilen[3].werte.DEPSDA === 0.572 && dw.zeilen[1].werte.QQINF === 0.909);
  const vt = e3.seiten.find(s => s.art === 'statisch' && s.konfiguration === 'VERTICAL TAIL CONFIGURATION' && s.flug.mach === 0.6), rv = vt && vt.tabellen[0].zeilen[0];
  t('NDM und Überlauf bleiben Kennung (nicht 0)', rv && rv.kennung.CA === U.DCM_NDM && rv.werte.CA === null && rv.kennung.XCP === U.DCM_UEBERLAUF && rv.werte.CYB === -1.44e-2);
  t('Flugzustand und Bezugsgrößen', s3 && s3.flug.reynolds === 4.26e6 && s3.flug.sref === 2.25 && s3.flug.cbar === 0.822 && s3.flug.xcg === 2.6);
  const e5 = U.dcmParse(rd('ex5.out')), dy = e5.seiten.find(s => s.art === 'dynamisch'), d0 = dy && dy.tabellen[0].zeilen[0];
  t('Dämpfungsableitungen (DAMP)', d0 && d0.werte.CLQ === 4.84e-2 && d0.werte.CMQ === -1.968e-2 && d0.kennung.CLAD === U.DCM_NDM && d0.werte.CLP === -5.15e-3 && dy.ableitungJe === 'Grad');
  const kl = e5.seiten.find(s => s.art === 'steuerflaeche').tabellen.find(x => x.art === 'klappe');
  t('Klappe: Zuwächse und Gelenkmomente', kl && kl.zeilen[2].werte.DCL === 0.002 && kl.zeilen[0].werte.CHA === -3.847e-3 && kl.zeilen[1].kennung.CHA === U.DCM_LEER);
  const tr = U.dcmParse(rd('ex7.out')).seiten.find(s => s.art === 'steuerflaeche' && /TRIM/.test(s.konfiguration)), tt = tr && tr.tabellen.find(x => x.art === 'trimm');
  t('Trimmung mit Höhenruder (TRIM)', tt && tt.zeilen.length === 4 && tt.zeilen[2].werte.DELTAT === -5.9 && tr.hinweise.some(h => /LACK OF CONTROL MOMENT/.test(h)));
  const qr = U.dcmParse(rd('ex6.out')).seiten.find(s => s.art === 'steuerflaeche' && s.tabellen.some(x => x.art === 'rollen'));
  t('Querruder: Roll- und Giermoment', qr && qr.tabellen.find(x => x.art === 'rollen').zeilen[1].werte.CLROLL === 6.1357e-3 && qr.tabellen.find(x => x.art === 'giermoment').zeilen[0].cn[0] === 6.236e-5);
  const k3 = U.dcmKennwerte(e3, { alphaReise: 0 }).je_mach[0];
  chk('DATCOM-Kennwerte: C_Lα Komplettflugzeug (je rad)', k3.CLa, 6.695e-2 * 180 / Math.PI, 1e-9);
  chk('DATCOM-Kennwerte: Stabilitätsmaß aus C_mα/C_Lα', k3.stabilitaetsmass, 1.168e-2 / 6.695e-2, 1e-9);
}
// Digital DATCOM: Vorrang vor den Formeln (Übersteuerung mit einem künstlichen Ergebnis, ohne WebAssembly)
{
  const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C0 = U.buildCase(P, comps), fd0 = U.flightDynamics(C0);
  const g0 = C0.bal.g, mac = C0.pf.mac, npR = U.neutralPoint({ ...C0, struct: null }, g0, { off: true });
  // „DATCOM“: Neutralpunkt 2 % MAC weiter hinten als die starre Formel, C_mq um 10 % stärker, C_nβ 0,06 (Bezug: Schwerpunkt der Formelrechnung)
  const xN = npR.xnp + 0.02 * mac, k = { CLa: npR.CLa * 1.05, xN, Cma: -npR.CLa * 1.05 * (xN - C0.bal.xcg) / mac, Cmq: fd0.d.Cmq * 1.1, CLq: fd0.d.CLq, Cnb: 0.06, CYb: fd0.d.CYb, Clb: fd0.d.Clb, dEpsDa: 0.2 };
  const dc = { on: true, fp: U.dcmFingerabdruck(P, 'rechner'), use: {}, res: { modus: 'rechner', kenn: { voll: [k] }, ref: { iReise: 0, xcg: C0.bal.xcg, xMac: g0.xmac, cbar: mac, b: C0.pf.b }, ruder: {} } };
  const ov = U.dcmOverride(dc), C = U.buildCase(P, comps, undefined, ov), fd = U.flightDynamics(C);
  chk('DATCOM-Vorrang: Übersteuerung angenommen (Fingerabdruck passt)', C.ov ? 1 : 0, 1, 0);
  chk('DATCOM-Vorrang: Neutralpunkt (Lage zur MAC + Zuschläge Rechner)', (C.np.xnp - C.bal.g.xmac) / mac, (xN - g0.xmac) / mac + (C0.np.xnp - npR.xnp) / mac, 5e-3);
  chk('DATCOM-Vorrang: Quelle Neutralpunkt und C_mq markiert', C.np.src.xnp === 'd' && fd.d.src.Cmq === 'd' && fd.d.src.CYr === undefined ? 1 : 0, 1, 0);
  chk('DATCOM-Vorrang: Schwerpunkt neu getrimmt (Stabilitätsmaß bleibt Ziel)', C.bal.sm * 100, P.smTarget, 1e-3);
  // Zuschläge wie beim Neutralpunkt (Formel elastisch − Formel starr ohne Antrieb): Propeller-Normalkraft und k_FlexV·η_V am
  // Seitenleitwerk (Schlussprüfung D4; früher nur die Normalkraft)
  chk('DATCOM-Vorrang: C_nβ auf den neuen Schwerpunkt umgerechnet + Zuschläge (Propeller, Träger, Strahl)', fd.d.Cnb, 0.06 + ((C.bal.xcg - C.bal.g.xmac) - (C0.bal.xcg - g0.xmac)) / C0.pf.b * k.CYb + fd.d.CnbP + fd.d.CnbV * (1 - 1 / ((C.pw ? C.pw.etaV : 1) * fd.d.kFlexV)), 1e-6);
  chk('DATCOM-Vorrang: geänderte Spannweite → nicht verwendet', U.buildCase({ ...P, span: P.span + 0.1 }, comps, undefined, ov).ov ? 0 : 1, 1, 0);
  chk('DATCOM-Vorrang: Wahl „Rechner“ für den Neutralpunkt', U.buildCase(P, comps, undefined, U.dcmOverride({ ...dc, use: { np: 'f', cla: 'f', deda: 'f', deriv: 'f' } })).np.xnp, C0.np.xnp, 1e-9);
}
// Schlussprüfung 2 Gruppe G: Komponenten am Flügel auch in der Höhe gegen die Flügelsehne, Warnungen im Entwurfsvorschlag (GA1), Kufe
// wandert mit dem Flügel (GA2), Seglerrumpf in der Einbauprüfung (GA3), neue Exportfelder in der Übergabe (GA4), alte Modelldatei im
// CAD-Export ohne Browser wie beim Laden im Rechner (N28), Herkunft von datcom.wasm und Verweise auf Skripte außerhalb des Repositorys
// (V3, V6), keine lokalen Pfade mit Benutzernamen (V7)
{
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} ${name}${!cond && info ? ' – ' + info : ''}`); };
  const P0 = U.DEFAULT_PARAMS, comps = () => U.DEFAULT_COMPS.map(c => ({ ...c })), rdC = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const wc = C => C.bau.items.filter(i => i.k.startsWith('wingcomp')).map(i => i.k);
  const C0 = U.buildCase({ ...P0 }, comps()), C8 = U.buildCase({ ...P0, dihedral: 8 }, comps());
  // GA1: V-Form 8°: die Lichter (z = 0,15 m) hängen 10,5 cm unter der Flügelsehne (vorher ohne Hinweis); nur Warnung, Masse und Schwerpunkt bleiben
  { const w8 = C8.bau.items.find(i => i.k === 'wingcomp-lights');
    t('GA1 V-Form 8°: Lichter 10,5 cm unter der Flügelsehne (Warnung, baubar bleibt)', !!w8 && w8.sev === 'warn' && /^Positions- und Blitzlichter: 10,5 cm unter der Flügelsehne/.test(w8.txt) && C8.bau.ok && wc(C8).join() === 'wingcomp-lights' && wc(C0).length === 0, w8 && w8.txt);
    const ok18 = ['pod', 'twin', 'glider'].every(fusType => ['nose', 'pusher', 'fin'].every(motorPos => ['cross', 'T'].every(tailType => wc(U.buildCase({ ...P0, fusType, motorPos, tailType }, comps())).length === 0)));
    t('GA1 Standard, 18 Grundanordnungen und beide Vorlagen ohne Warnung zu Komponenten am Flügel', ok18 && Object.values(U.REFS).every(r => wc(U.buildCase({ ...P0, ...r.params }, r.comps.map(c => ({ ...c })))).length === 0));
    // Grenze: halbe Profildicke + 3 cm um die Flügelsehne an der Stelle (x, y) der Komponente, darüber und darunter
    const g = C0.bal.g, pf = C0.pf, h = pf.b / 2, L = C0.comps.find(c => c.id === 'lights'), y = Math.min(h, L.y), xLE = g.xLE0 - g.s + pf.xLE(y / h), ch = pf.chordAt(y / h);
    const zW = U.wingPt(C0, g, y, (L.x - xLE) / ch, 0)[2], tol = 0.5 * (C0.foil0 || C0.foil).t * ch + 0.03;
    const off = dz => U.wingCompOff(U.buildCase({ ...P0 }, comps().map(c => (c.id === 'lights' ? { ...c, z: zW + dz } : c))));
    const one = (o, up) => o.length === 1 && o[0].offZ && !o[0].offX && !o[0].beyond && (o[0].z > o[0].zW) === up;
    t('GA1 Grenze der Höhe: halbe Profildicke + 3 cm über und unter der Sehne (± 2 mm)', off(tol - 0.002).length === 0 && off(0.002 - tol).length === 0 && one(off(tol + 0.002), true) && one(off(-tol - 0.002), false));
    // Entwurfssuche: die Vorschlagskarte zeigt Warnungen, die der jetzige Entwurf nicht hat (ui-opt.js optWarnNeu)
    const m = rdC('src/ui-opt.js').match(/^const optWarnNeu = (.*);$/m), f = m ? new Function(`return ${m[1]}`)() : null;
    t('GA1 Entwurfssuche: Vorschlag zeigt neue Warnungen (V-Form 8°: Lichter), sonst keine', !!f && f(C8, C0).map(i => i.k).join() === 'wingcomp-lights' && f(C0, C0).length === 0 && f(C8, C8).length === 0 && f(C0, C8).length === 0); }
  // GA2: die Kufe sitzt unter t/4 der Flügelwurzel und wandert mit dem Flügel (Gruppe wing, auch im Export); der Rumpfboden bleibt (pod)
  { const a = U.buildCase({ ...P0, trimMode: 'wing', xBatt: 0.3 }, comps()), b = U.buildCase({ ...P0, trimMode: 'wing', xBatt: 0.45 }, comps());
    const la = a.bal.mi.items.find(i => i.key === 'land'), lb = b.bal.mi.items.find(i => i.key === 'land'), lr = U.buildCase({ ...P0, landGear: 'belly' }, comps()).bal.mi.items.find(i => i.key === 'land');
    t('GA2 Kufe in Gruppe wing, wandert um s mit (Δx = Δs ≈ 8,3 cm), im Export wing; Rumpfboden pod', la.grp === 'wing' && lb.grp === 'wing' && Math.abs((lb.x - la.x) - (b.bal.s - a.bal.s)) < 1e-9 && b.bal.s - a.bal.s > 0.08 && U.cadExport(a, { name: 'x', date: 'd' }).mass.items.find(i => i.key === 'land').grp === 'wing' && lr.grp === 'pod');
    chk('GA2 Trimmung über den Flügel: Stabilitätsmaß wie verlangt (%)', a.bal.sm * 100, P0.smTarget, 1e-5);
    // Vorschau beim Ziehen des Flügels in der Seitenansicht (ui-views3.js wingMove, Massen der Gruppe wing): vorher 2,1 mm neben der Rechnung
    const m = rdC('src/ui-views3.js').match(/^\s*const wingMove = (.*);$/m), wm = m ? new Function(`return ${m[1]}`)() : null;
    const Cn = U.buildCase({ ...P0, trimMode: 'none' }, comps()), mi = Cn.bal.mi, dx = 0.1, C1 = U.buildCase({ ...P0, trimMode: 'none', xWingLE: P0.xWingLE + dx }, comps());
    chk('GA2 Seitenansicht: Vorschau x_S beim Ziehen des Flügels um 10 cm (m)', (mi.M * mi.xcg + (wm ? mi.items.filter(i => wm(i.grp, i.key)).reduce((s, i) => s + i.m, 0) : 0) * dx) / mi.M, C1.bal.xcg, 5e-4); }
  // GA3: Seglerrumpf: die Einbauprüfung spricht vom Rumpf, die Gondel wie bisher
  { const fit = ex => U.buildCase({ ...P0, ...ex }, comps()).bau.items.filter(i => i.k.startsWith('fit')), gl = fit({ fusType: 'glider', motorPos: 'fin' }), pod = fit({});
    t('GA3 Seglerrumpf: „ragt … aus dem Rumpf“, „Einbauten im Rumpf“; Gondel unverändert', gl.some(i => /ragt \d+ mm aus dem Rumpf/.test(i.txt)) && gl.some(i => i.k === 'fit-vol' && i.l === 'Einbauten im Rumpf') && !gl.some(i => /Gondel/.test(i.l + ' ' + i.txt))
      && pod.some(i => /ragt \d+ mm aus der Gondel/.test(i.txt)) && pod.some(i => i.k === 'fit-vol' && i.l === 'Einbauten in der Gondel')); }
  // GA4: die in dieser Runde neuen Felder des CAD-Exports stehen in der Übergabe (und gibt es im Export)
  { const keys = (o, out) => { if (Array.isArray(o)) o.forEach(e => keys(e, out)); else if (o && typeof o === 'object') for (const k of Object.keys(o)) { out.add(k); keys(o[k], out); } return out; }, ks = new Set();
    for (const ex of [{}, { fusType: 'glider' }, { fusType: 'twin', motorPos: 'pusher' }]) keys(U.cadExport(U.buildCase({ ...P0, ...ex }, comps().map(c => (c.id === 'gimbal' ? { ...c, on: true } : c))), { name: 'x', date: 'd' }), ks);
    const doc = rdC('../docs/catia/UEBERGABE.md'), want = ['incidence_basis', 'cutout_at', 'l_pod', 'd_end', 'law', 'z_top_end', 'pivot', 'outside', 'height_end', 'gap_front', 'z_top', 'unloaded', 'compressed'];
    t('GA4 UEBERGABE.md nennt die neuen Exportfelder', want.every(k => ks.has(k) && doc.includes('`' + k + '`')), want.filter(k => !ks.has(k) || !doc.includes('`' + k + '`')).join(', ')); }
  // N28: alte Modelldatei (Version 6: Motor 'tail', zwei Träger, Fahrwerksmasse; Zahl als Text, ungültige Zahl, unbekanntes Profil, Komponenten
  // ohne Lage bzw. ohne „an“) über tools/cad_export.cjs: dieselben Eingaben wie sanitize() im Rechner (ui-base.js mit Stummeln für die Seite)
  { const vm = require('vm'), os = require('os'), { execFileSync } = require('child_process'), SRC = path.join(__dirname, '..', 'src'), nop = () => null;
    const ctx = { console, TextDecoder, TextEncoder, WebAssembly, setTimeout, clearTimeout, document: { addEventListener: nop, querySelector: nop, querySelectorAll: () => [], getElementById: nop }, window: { addEventListener: nop }, location: { hash: '' }, localStorage: { getItem: nop, setItem: nop } };
    vm.createContext(ctx); vm.runInContext([...JSON.parse(rdC('tools/modules.json')).model, 'ui-base.js'].map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n;\n') + '\n;if (typeof sanitizeDc === "undefined") var sanitizeDc = () => null;\nthis.__s = sanitize; this.__af = setAirfoils;', ctx);
    ctx.__af(JSON.parse(rdC('data/airfoils.json')));
    const p = { ...P0 }; for (const k of ['fusType', 'landGear', 'skidH', 'etaBus', 'pEscIdle', 'solarMode']) delete p[k];
    Object.assign(p, { motorPos: 'tail', nBooms: 2, mGear: 0.12, span: '5.2', vmax: 'x', battInWing: 0, density: 50, airfoil: 'unbekannt' });
    const cs = comps().map(c => { const o = { ...c }; if (o.id === 'pitot') { delete o.x; delete o.y; delete o.z; } if (o.id === 'rgb') o.m = '70'; if (o.id === 'ir') delete o.on; return o; });
    const doc = { v: 6, params: p, comps: cs }, s = JSON.parse(JSON.stringify(ctx.__s(doc))), inp = typeof U.docInputs === 'function' ? U.docInputs(doc) : {};
    t('N28 alte Datei im Rechner: Doppelträger mit Leitwerksmotor, Kufe 5 cm, Zahlen und Profil bereinigt, Fahrtmesser in der Nase', s.params.fusType === 'twin' && s.params.motorPos === 'fin' && s.params.landGear === 'skid' && s.params.skidH === 0.05 && s.params.span === 5.2 && s.params.vmax === P0.vmax
      && s.params.battInWing === false && s.params.density === '50' && s.params.airfoil === P0.airfoil && s.comps.find(c => c.id === 'pitot').x === 0.05 && s.comps.find(c => c.id === 'rgb').m === 70 && s.comps.find(c => c.id === 'ir').on === true
      && JSON.stringify(inp.params) === JSON.stringify(s.params) && JSON.stringify(inp.comps) === JSON.stringify(s.comps));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uav-cad-')), fIn = path.join(dir, 'alt.uav.json'), fOut = path.join(dir, 'alt.cad.json');
    let cli = null, err = '';
    try { fs.writeFileSync(fIn, JSON.stringify({ format: 'waldbrand-uav-modell', name: 'alt', doc })); execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'cad_export.cjs'), fIn, fOut], { stdio: 'pipe' }); cli = JSON.parse(fs.readFileSync(fOut, 'utf8')); }
    catch (e) { err = e.message; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    const ref = JSON.parse(JSON.stringify(U.cadExport(U.buildCase(s.params, s.comps), { name: 'alt', date: 'x' }))); delete ref.meta; if (cli) delete cli.meta;
    t('N28 alte Datei über cad_export.cjs: CAD-JSON wie im Rechner (vorher Gondel, Zugmotor, 8 cm Kufe, Masse NaN)', !!cli && JSON.stringify(cli) === JSON.stringify(ref) && cli.fuselage.type === 'twin' && cli.landing.height === 50,
      err || (cli && `${cli.fuselage.type} ${cli.propulsion.position} ${cli.mass.total} g, Rechner ${ref.mass.total} g`)); }
  // V3, V6: Herkunft von datcom.wasm für Außenstehende (Prüfsumme der mitgelieferten Datei, alle Beispielfälle, Bauwerkzeuge nicht im
  // Repository, rdfmt.c-Änderung wörtlich); Kopien aus dem Projektordner und Verweise auf Skripte dort sind gekennzeichnet
  { const lic = rdC('data/LICENSE-DATCOM.txt'), sha = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'data', 'datcom.wasm'))).digest('hex');
    const nEx = fs.readdirSync(path.join(__dirname, 'fixtures', 'datcom')).filter(f => /^ex\d+\.inp$/.test(f)).length;
    t('V3/V6 LICENSE-DATCOM.txt: sha256 von datcom.wasm, alle Beispielfälle, Bauwerkzeuge nicht im Repository, rdfmt.c-Änderung', lic.includes('sha256 ' + sha) && lic.includes(`alle ${nEx} Beispielfälle (1 bis ${nEx})`) && !/2 bis 8/.test(lic)
      && lic.includes('Die Bauwerkzeuge liegen nicht im Repository') && lic.includes('\n+\t\t\tx = sp > s ? -__builtin_inf() : __builtin_inf();\n'), sha);
    const marked = z => /nicht (in diesem|im) Repository|nicht im Rechner-Repository|nicht veröffentlicht|außerhalb dieses Repositorys/.test(z);
    const refs = [...['src/ground.js', 'src/cad.js', 'tools/build.mjs'].flatMap(f => rdC(f).split('\n')), U.FORMULA_BY_ID['bau-zone'].v].filter(z => /werkzeuge\/|skripte\/|klappblatt_p1|bauen\.cjs/.test(z));
    t('V6 Verweise auf Skripte im Projektordner gekennzeichnet, Kopfzeilen von step.js und datcom_wasi.js', refs.length >= 3 && refs.every(marked) && /außerhalb dieses Repositorys/.test(rdC('tools/build.mjs'))
      && ['src/step.js', 'src/datcom_wasi.js'].every(f => /nicht im Rechner-Repository[\s\S]*LICENSE-DATCOM\.txt/.test(rdC(f).split('\n').slice(0, 6).join('\n')))); }
  // V7: keine lokalen Pfade mit Benutzernamen in den Dateien des (öffentlichen) Repositorys; Platzhalter wie %USERPROFILE% sind erlaubt
  { const root = path.join(__dirname, '..', '..'), skip = new Set(['node_modules', '.git', '.wrangler', 'dist', 'public', 'ext', 'out', '__pycache__']), hits = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (skip.has(e.name) || e.name.startsWith('_model')) continue; if (e.isDirectory()) walk(p);
      else if (/\.(c?js|mjs|md|jsonc?|ya?ml|html|css|txt|sql|py|inp|out)$/.test(e.name) || e.name === '.gitignore') for (const m of fs.readFileSync(p, 'latin1').matchAll(/[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}(?![%<$])[^\\/\s'"`]+|(?<![\w.:/-])\/(?:home|Users)\/(?![<$])[A-Za-z][\w.-]*\//g)) hits.push(`${path.relative(root, p)}: ${m[0]}`); } };
    walk(root);
    t('V7 keine lokalen Pfade mit Benutzernamen im Repository', hits.length === 0, hits.slice(0, 3).join('; ')); }
}
// Schlussprüfung Gruppe O: gespeichertes DATCOM-Ergebnis (Prüfung beim Laden aus Speicher, Datei und Team, Zustand, Schlüssel
// der zwischengespeicherten Ansichten, Fingerabdruck beim Start der Rechnung), Vorrang in Studien, Reiseflug-c_A und Schubbeiwert
// im Bezug der DATCOM-Rechnung, Ansicht DATCOM, Teamverlauf und Rückgängig (Befunde Z1–Z7 und D12–D14 der Schlussprüfung vom 06.12.2026)
{
  const W = path.join(__dirname, '..', 'data', 'datcom.wasm');
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} ${name}${!cond && info ? ' – ' + info : ''}`); };
  if (!fs.existsSync(W)) t('Gespeichertes DATCOM-Ergebnis: calc/data/datcom.wasm vorhanden', false);
  else {
    const mod = new WebAssembly.Module(fs.readFileSync(W)), at = '2026-12-06T18:00:00.000Z';
    const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C0 = U.buildCase(P, comps), geo = U.dcmGeoRechner(C0);
    const lauf = l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap }; };
    const outs = U.dcmLaeufe(geo).map(lauf), res = U.dcmAuswerten(geo, outs, { clReise: U.dcmClReise(C0, geo), at });
    // wie dcRechnen (Fingerabdruck der Eingaben beim Start), danach wie aus Speicher, Datei oder Team (JSON)
    const neu = (alt, jetzt, P0 = P, ersetzt = false) => U.dcmNeuesErgebnis(alt, jetzt, { modus: 'rechner', P0, geo, res, at, ersetzt });
    const dc = JSON.parse(JSON.stringify(neu(null, null))), kopie = f => { const d = JSON.parse(JSON.stringify(dc)); f(d); return d; };
    // Z1: Fingerabdruck beim Start; ein Ergebnis, das während der Rechnung kam (Datei, Team), bleibt; Stand ersetzt → verwerfen
    t('Neues DATCOM-Ergebnis mit dem Fingerabdruck beim Start: Spannweite während der Rechnung geändert → veraltet', U.dcmStatus(neu(null, null), { ...P, span: P.span + 0.4 }) === 'veraltet' && U.dcmStatus(neu(null, null), P) === 'aktiv');
    const fremd = { ...dc, modus: 'catia', at: '2026-12-06T19:00:00.000Z' }, mitWahl = { ...dc, rev: 3, use: { np: 'f' } }, n2 = neu(mitWahl, mitWahl), n3 = neu(dc, null);
    t('Während der Rechnung angekommenes Ergebnis bleibt; gleiches Ergebnis: Laufnummer + 1 und Wahl der Quelle bleiben; gelöscht: neu ab 1', neu(dc, fremd) === null && neu(null, fremd) === null && n2.rev === 4 && n2.use.np === 'f' && n3.rev === 1);
    t('Stand während der Rechnung ersetzt (Vorlage, Modelldatei, Teammodell): Ergebnis verworfen, auch bei gleichem oder ohne Ergebnis', neu(dc, dc, P, true) === null && neu(null, null, P, true) === null && !!neu(dc, dc, P, false));
    const uiDc = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui-datcom.js'), 'utf8');
    t('Ansicht DATCOM: dcRechnen nimmt den Fingerabdruck der Eingaben beim Start und verwirft das Ergebnis, wenn der Stand ersetzt wurde', !/fp:\s*dcmFingerabdruck\(S\.params/.test(uiDc) && /const S0 = S, P0 = \{ \.\.\.S\.params \}/.test(uiDc) && /dcmNeuesErgebnis\(\w+, S\.dc, \{[^}]*\bP0\b[^}]*\bersetzt: S !== S0 \}/.test(uiDc));
    // Z3, Z6, D13: Prüfung beim Laden. Eigene Ergebnisse gehen Zeichen für Zeichen unverändert durch
    t('Prüfung beim Laden: DATCOM-Ergebnis des Rechners bleibt Zeichen für Zeichen gleich', JSON.stringify(U.dcmSanitize(dc)) === JSON.stringify(dc));
    const KEY = '"><img src=x onerror=alert(1)>', s3 = U.dcmSanitize(kopie(d => { d.res.laeufe[KEY] = { ...d.res.laeufe.voll }; d.res.kenn['x y'] = []; }));
    t('Prüfung beim Laden: Laufnamen nur aus a–z, 0–9 und „_“ (präparierter Name fällt weg, die übrigen bleiben)', !!s3 && !(KEY in s3.res.laeufe) && Object.keys(s3.res.laeufe).length === outs.length && !('x y' in s3.res.kenn));
    const kaputt = {
      res_leer: d => { d.res = {}; }, laeufe_zahl: d => { d.res.laeufe = 5; }, ohne_ref: d => { delete d.res.ref; }, ref_ohne_xMac: d => { delete d.res.ref.xMac; }, ref_ohne_S: d => { d.res.ref.S = 'x'; },
      ohne_geo: d => { delete d.geo; }, geo_kaputt: d => { d.geo.rumpf = { x: 5 }; }, listen_kaputt: d => { delete d.res.laeufe.voll.eingabefehler; d.res.laeufe.voll.warnungen = 'x'; d.res.laeufe.voll.extrap = [null, 5]; },
      kenn_kaputt: d => { d.res.kenn.voll = [5, 'a', { CLa: 'x', polare: { gueltigCL: 3 } }]; d.res.ref.iReise = 'eins'; },
      polar_kaputt: d => { d.res.polar.tab = [null, [null, 5], 7]; d.res.polar.v = 3; d.use = { drag: 'd', clmax: 'd' }; }, ruder_kaputt: d => { d.res.ruder.querruder.tabelle = [null, 7]; d.res.ruder.hoehenruder = 5; }, aufbau_kaputt: d => { d.res.aufbau = [null, 3]; }
    };
    const fehler = [];
    for (const [n, f] of Object.entries(kaputt)) {
      try { const s = U.dcmSanitize(kopie(f)), C = U.buildCase(P, comps, undefined, U.dcmOverride(s)), fd = U.flightDynamics(C); U.controlSurfaces(C, fd, { lite: true }); if (s && !['eingabefehler', 'warnungen', 'abbrueche', 'extrap'].every(k => Array.isArray(s.res.laeufe.voll[k]))) fehler.push(n + ': Listen'); }
      catch (e) { fehler.push(n + ': ' + e.message); }
    }
    t(`Beschädigtes DATCOM-Ergebnis (${Object.keys(kaputt).length} Fälle): Hauptrechnung, Flugdynamik und Ruder rechnen ohne Fehler`, !fehler.length, fehler.join('; '));
    t('Prüfung beim Laden: ohne Liste der Läufe oder ohne vollständigen Bezug kein Ergebnis, ohne passende Geometrie keine Geometrie', ['res_leer', 'laeufe_zahl', 'ohne_ref', 'ref_ohne_xMac'].every(n => U.dcmSanitize(kopie(kaputt[n])) === null) && U.dcmSanitize(kopie(kaputt.geo_kaputt)).geo === null);
    let d13 = ''; const ohneRef = kopie(kaputt.ohne_ref);
    try { U.buildCase(P, comps, undefined, U.dcmOverride(ohneRef)); } catch (e) { d13 = e.message; }
    t('DATCOM-Ergebnis ohne Bezug gilt nicht (auch ohne Prüfung beim Laden, kein Absturz in buildCase)', U.dcmOverride(ohneRef) === null && !d13, d13);
    // D14: Zustand; fehlen die Kennwerte des Reiseflugs, gelten wie bisher die der ersten Geschwindigkeit, aber gekennzeichnet
    const st = (d, Q = P) => U.dcmStatus(d, Q), leer = kopie(d => { d.res.kenn.voll = d.res.kenn.voll.map(() => null); });
    t('Zustand des DATCOM-Ergebnisses: leer, aus, unbrauchbar (Lauf „voll“ ohne Kennwerte), veraltet, aktiv', st(null) === 'leer' && st({ ...dc, on: false }) === 'aus' && st(leer) === 'unbrauchbar' && st(dc, { ...P, span: P.span + 0.4 }) === 'veraltet' && st(dc) === 'aktiv');
    const ers = kopie(d => { d.res.kenn.voll[d.res.ref.iReise] = null; }), oErs = U.dcmOverride(ers), oDc = U.dcmOverride(dc);
    t('Kennwerte des Reiseflugs fehlen: Werte der ersten Geschwindigkeit wie bisher, aber gekennzeichnet (dcmKennIndex, dieselbe Wahl wie dcmOverride)', !!oErs && U.dcmKennIndex(ers) === 0 && oErs.k === ers.res.kenn.voll[0] && dc.res.ref.iReise > 0 && U.dcmKennIndex(dc) === dc.res.ref.iReise && oDc.k === dc.res.kenn.voll[dc.res.ref.iReise]);
    // Z2: Schlüssel der zwischengespeicherten Ansichten
    const key = d => JSON.stringify(U.dcmSchluessel(d)), k1 = key(dc);
    t('Schlüssel der Ansichten: anderes Ergebnis mit gleicher Laufnummer, Schalter und Quelle → anderer Schlüssel; gleiche Kopie → gleicher', k1 !== key(kopie(d => { d.res.kenn.voll[d.res.ref.iReise].Cnb *= 1.05; })) && k1 === key(JSON.parse(JSON.stringify(dc))) && k1 !== key({ ...dc, on: false }) && k1 !== key({ ...dc, at: '2026-12-06T18:00:01.000Z' }) && U.dcmSchluessel(null) === 0);
    const rdS = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), vw = rdS('ui-views.js');
    t('Zwischenspeicher der Ansichten: keyOf nimmt diesen Schlüssel (dcmSchluessel), nicht nur Laufnummer, Schalter und Quelle', /const keyOf = [^\n]*\bdcmSchluessel\(S\.dc\)/.test(vw) && !/S\.dc\.rev, S\.dc\.on, S\.dc\.use\]/.test(vw));
    // D12: Reise-c_A im Bezug der DATCOM-Rechnung; DATCOM-Bezugsfläche ×1,1 (wie ein größerer CATIA-Flügel) verschiebt α_Reise nicht
    const clR = C0.m * U.G / (0.5 * C0.rho * P.v ** 2 * C0.pf.S), g11 = JSON.parse(JSON.stringify(geo)); g11.ref.S *= 1.1;
    chk('c_A Reiseflug im DATCOM-Bezug (Geometrie des Rechners)', U.dcmClReise(C0, geo), clR, 1e-12);
    chk('c_A Reiseflug im DATCOM-Bezug (S_D = 1,1·S)', U.dcmClReise(C0, g11) * 1.1, clR, 1e-12);
    const aR = (g, cl) => U.dcmAuswerten(g, [lauf(U.dcmLaeufe(g).find(l => l.key === 'voll'))], { clReise: cl, at }).ref.aReise, a11 = aR(g11, U.dcmClReise(C0, g11)), aAlt = aR(g11, clR);
    t(`Reiseflug-α bei 10 % größerer DATCOM-Bezugsfläche gleich (${res.ref.aReise.toFixed(3)}° → ${a11.toFixed(3)}°, mit der Fläche des Rechners ${aAlt.toFixed(3)}°)`, Math.abs(a11 - res.ref.aReise) < 0.02 && Math.abs(aAlt - res.ref.aReise) > 0.3);
    t('Ansicht DATCOM: dcRechnen sucht den Reiseflug mit dem c_A im Bezug der DATCOM-Rechnung (dcmClReise)', /const clReise = dcmClReise\(C0, geo\);/.test(uiDc) && !/clReise = C0\.m \* G \/ \(0\.5 \* C0\.rho \* C0\.P\.v \*\* 2 \* C0\.pf\.S\)/.test(uiDc));
    // D12, gleiche Ursache: auch der Schubbeiwert des Laufs „antrieb“ (PROPWR THSTCP) im Bezug der DATCOM-Rechnung. Künstlicher
    // CATIA-Flügel wie der des Rechners (gerades Trapez), aber mit 10 % mehr Fläche; Rumpf und Leitwerk aus dem Rechner
    const pf = C0.pf, hb = pf.b / 2, iw = U.cadIncidence(C0), qR = 0.5 * C0.rho * P.v ** 2;
    const extS = f => ({ fluegel: { senkrecht: false, b: pf.b, s: hb, S: f * pf.S, mac: pf.mac, xMac: C0.bal.g.xmac, zMac: 0, sMac: 0, cr: pf.cr, ct: pf.ct, xLE0: geo.fluegel.xLE0, zLE0: geo.fluegel.zLE0, iw, twist: 0, se: geo.fluegel.sse,
      sWurzel: 0, knicke: [], haelften: 2, asym: null, profile: [], hinweise: [], panels: [{ sIn: 0, sOut: hb, cIn: pf.cr, cOut: pf.ct, pfeilVK: 0, pfeilT4: 0, vform: 0, iIn: iw, iOut: iw, flaeche: f * pf.S / 2 }] }, hlw: null, slw: null, rumpf: null });
    const thst = g => { const l = U.dcmLaeufe(g).find(x => x.key === 'antrieb'), m = l && /THSTCP=([-+\d.E]+)/.exec(l.deck); return m ? Number(m[1]) : NaN; }, gS = U.dcmGeoStep(extS(1.1), C0);
    chk('Lauf „antrieb“, Rechner-Geometrie: THSTCP = D/(q·S)', thst(geo), U.dcmR4(C0.lvl.Dtot / (qR * pf.S)), 1e-9);
    chk('Lauf „antrieb“, CATIA-Flügel mit S_D = 1,1·S: THSTCP = D/(q·S_D)', thst(gS), U.dcmR4(C0.lvl.Dtot / (qR * gS.ref.S)), 1e-9);
    const fBez = (U.FORMULA_BY_ID['dc-bezug'] || {}).v || '';
    t('Formelkatalog (dc-bezug): Reiseflug-c_A und Schubbeiwert im Bezug der DATCOM-Rechnung beschrieben', fBez.includes('C_A,D = m·g/(q·S_D)') && fBez.includes('C_T = T/(q·S_D)'));
    // Z4: Studien rechnen nur mit DATCOM-Vorrang, wenn sie keine Eingabe der DATCOM-Rechnung ändern (auch im CATIA-Modus)
    const ov = U.dcmOverride(dc), V = k => !!U.dcmVorrangFuer(ov, k);
    t('Studien mit DATCOM-Vorrang: Leitwerkszellen, Werkstoffe, Akku, Zellfläche; ohne: Rumpf/Motor, Pfeilung, Spannweite, Profil, Einbau, Fahrt, Höhe', V(['htSolar']) && V(['matSkin', 'matCap']) && V(['mBatt']) && V(['battNP']) && V(['solarMode', 'solarArea']) && !V(['fusType', 'motorPos']) && !V(['motorPos']) && !V(['sweep']) && !V(['span', 'area', 'solarArea']) && !V(['airfoil', 'transition']) && !V(['cellMount']) && !V(['v']) && !V(['hAGL']) && !V(undefined));
    const Cd = U.buildCase(P, comps, undefined, ov), Cf = U.buildCase(P, comps), sw = U.sweep(P, comps, [P.mBatt], Q => Q, U.dcmVorrangFuer(ov, ['mBatt']))[0];
    chk('Parameterstudie Akkumasse mit DATCOM: aktueller Punkt = Hauptrechnung (W)', sw.pProp, Cd.pProp, 1e-12);
    t('Studie mit Vorrang rechnet mit DATCOM, die Formeln weichen davon ab (sonst prüfte die Zeile darüber nichts)', !!sw.C.ov && Math.abs(Cd.pProp - Cf.pProp) > 1e-3);
    // Verdrahtung in der Oberfläche (Quelltext): Studien mit Vorrang geben ihn an die Rechnung weiter; die Konfigurationsmatrix bildet
    // die Unterschiede gegen das Feld der aktuellen Wahl aus derselben Liste (ein Rechenweg)
    const v2 = rdS('ui-views2.js'), v3 = rdS('ui-views3.js'), v4 = rdS('ui-views4.js');
    const draht = { 'Parameterstudien': /const ov = dcOvFuer\(keys\), res = cached\('study-' \+ UI\.studyTab, \(\) => sweep\(P, S\.comps, vals, sw\.map, ov\)\)/.test(v2),
      'Zellen auf dem Höhenleitwerk': /htStudy\(P, S\.comps, dcOvFuer\(\['htSolar'\]\)\)/.test(v3) && /function htStudy\(P, comps, ov\) \{[\s\S]{0,500}?buildCase\(P2, comps, undefined, ov\)/.test(v3),
      'Werkstoffe': /skinStudy\(P, S\.comps, dcOvFuer\(\['matSkin', 'matCap'\]\)\)/.test(v3) && (v3.match(/buildCase\(\{ \.\.\.P, mat(?:Skin|Cap): k \}, comps, undefined, ov\)/g) || []).length === 2,
      'Energie „flach“ und Jahressimulation': /buildCase\(Q, S\.comps, undefined, dcOvFuer\(\['solarGeom', 'camberEta', 'laminateLoss'\]\)\)/.test(v2) && /buildCase\(P, S\.comps, undefined, dcOvFuer\(\[\]\)\), it = yearSimIter/.test(v2),
      'Konfigurationsmatrix': /dm = C\.m - ref\.m, dp = C\.pProp - ref\.pProp/.test(v4) };
    t('Oberfläche: Studien mit DATCOM-Vorrang geben ihn weiter, die Konfigurationsmatrix rechnet auf einem Weg (Quelltext)', Object.values(draht).every(Boolean), Object.keys(draht).filter(k => !draht[k]).join(', '));
    t('Hauptrechnung: scheitert sie mit DATCOM-Vorrang, rechnet sie einmal nur mit den Formeln und merkt sich den Fehler (Quelltext recompute)', /catch \(err\) \{[\s\S]{0,400}?if \(dcOv\(\)\) \{ try \{ R = baseResult\(S\.params, S\.comps, null\); R\.dcFehler = /.test(rdS('ui-base.js')));
    t('Ansicht DATCOM: gewolltes Verwerfen eines Ergebnisses (Stand ersetzt, anderes Ergebnis angekommen) ohne „Fehler:“ gemeldet', /\{ verworfen: true \}\);/.test(uiDc) && /dcProg\(0, \(e\.verworfen \? '' : 'Fehler: '\) \+ e\.message\)/.test(uiDc));
    // Ansicht DATCOM und Teamverlauf mit einfachen Attrappen der Seite: Rechenkern, ui-datcom.js und team.js in einem Kontext.
    // Ein Abbruch hier (z. B. eine Seitenfunktion, die die Attrappe nicht kennt) zählt als Fehler, hält aber die übrigen Prüfungen nicht auf
    try {
      const vm = require('vm'), SRCD = path.join(__dirname, '..', 'src'), els = new Map(), mem = new Map();
      const $ = s => { if (s === '#dc-drop') return null; if (!els.has(s)) els.set(s, { innerHTML: '', textContent: '', hidden: false, disabled: false, checked: false, title: '', style: {}, firstElementChild: { style: {} }, addEventListener() {} }); return els.get(s); };
      const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const nf = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '–');
      const ctx = vm.createContext({ $, esc, nf, nfs: nf, pill: (k, s) => `<span class="pill ${k}">${esc(s)}</span>`, cached: (n, f) => { if (!mem.has(n)) mem.set(n, f()); return mem.get(n); }, lineChart() {},
        RENDER: {}, S: null, R: null, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }, console: { error() {}, log() {} } });
      const MODEL = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'modules.json'), 'utf8')).model;
      vm.runInContext(MODEL.map(f => fs.readFileSync(path.join(SRCD, f), 'utf8')).join('\n;\n') + '\n;\n' + fs.readFileSync(path.join(SRCD, 'ui-datcom.js'), 'utf8') + '\n' + fs.readFileSync(path.join(SRCD, 'team.js'), 'utf8') +
        `\nsetAirfoils(${fs.readFileSync(path.join(__dirname, '..', 'data', 'airfoils.json'), 'utf8')});\nthis.__t = { DC, dcRenderLaeufe, histVal, buildCase, dcStatus, dcOvFuer: typeof dcOvFuer === 'function' ? dcOvFuer : null };`, ctx);
      const T = ctx.__t, html = () => $('#dc-laeufe').innerHTML, nAus = () => (html().match(/Ausgabe \(datcom\.out\)/g) || []).length;
      ctx.R = { C: T.buildCase(P, comps) };
      ctx.S = { params: P, comps, dc: kopie(d => { d.res.laeufe[KEY] = { ...d.res.laeufe.voll }; }) };     // ohne Prüfung beim Laden
      T.dcRenderLaeufe();
      t('Ansicht DATCOM: Laufnamen auch in Attributen und Knopftexten maskiert (kein eingeschleustes HTML)', !/<img/i.test(html()) && html().includes('&lt;img'));
      ctx.S.dc = dc; T.DC.laeufe = outs; T.DC.laeufeAt = dc.at; T.dcRenderLaeufe(); const nEigen = nAus();
      ctx.S.dc = { ...dc, at: '2026-12-06T19:00:00.000Z' }; T.dcRenderLaeufe(); const nFremd = nAus();
      t(`Ansicht DATCOM: Rohausgaben nur zum Ergebnis der eigenen Rechnung (${nEigen} Knöpfe), nach Datei oder Teamänderung keine (${nFremd})`, nEigen === outs.length && nFremd === 0);
      const wirft = [];
      for (const [n, f] of Object.entries({ gut: () => {}, ...kaputt, leer: d => { d.res.kenn.voll = d.res.kenn.voll.map(() => null); } })) {
        ctx.S = { params: P, comps, dc: U.dcmSanitize(kopie(f)) };
        try { ctx.RENDER.datcom(ctx.R); if (/Anzeige nicht möglich/.test($('#dc-flags').innerHTML)) wirft.push(n + ': Teil der Ansicht fehlt'); } catch (e) { wirft.push(n + ': ' + e.message); }
      }
      t('Ansicht DATCOM mit beschädigten Ständen ohne Abbruch (alle Teile gezeichnet)', !wirft.length, wirft.join('; '));
      // Z6: wirft ein Teil der Ansicht (hier die Geometrie: ohne Flügel, ohne Prüfung beim Laden), wird er gemeldet und ausgeblendet,
      // die übrigen Teile werden trotzdem gezeichnet
      ctx.S = { params: P, comps, dc: { ...dc, geo: { ...dc.geo, fluegel: null } } }; ctx.R = { C: Cd }; $('#dc-laeufe').innerHTML = ''; $('#tbl-dc-cmp').innerHTML = '';
      let teil = ''; try { ctx.RENDER.datcom(ctx.R); } catch (e) { teil = e.message; }
      t('Ansicht DATCOM: ein beschädigter Teil (Geometrie) wird gemeldet und ausgeblendet, die übrigen Teile werden gezeichnet', !teil && /Geometrie: Anzeige nicht möglich/.test($('#dc-flags').innerHTML) && $('#dc-p-geo').hidden === true && html().length > 0 && $('#tbl-dc-cmp').innerHTML.length > 0, teil);
      // Z4/Z6: Studien rechnen mit DATCOM nur wie die Hauptrechnung – lief sie ohne DATCOM, weil sie damit scheiterte, auch die Studien
      let fall = '', okFall = false;
      try {
        ctx.S = { params: P, comps, dc }; ctx.R = { C: Cd };
        const vorher = [!!T.dcOvFuer(['htSolar']), !!T.dcOvFuer([]), !!T.dcOvFuer(['span']), T.dcStatus()];
        ctx.R = { C: Cf, dcFehler: 'Testfehler' }; ctx.RENDER.datcom(ctx.R);
        okFall = vorher.join() === 'true,true,false,aktiv' && !T.dcOvFuer(['htSolar']) && !T.dcOvFuer([]) && T.dcStatus() === 'fehler' && /scheiterte die Rechnung \(Testfehler\)/.test($('#dc-flags').innerHTML); fall = vorher.join();
      } catch (e) { fall = e.message; }
      t('Studien mit DATCOM nur wie die Hauptrechnung; scheiterte sie damit, rechnen auch die Studien mit den Formeln und die Ansicht DATCOM meldet es', okFall, fall);
      t('Teamverlauf: DATCOM-Ergebnis als Kurzfassung (Geometrie, Datei, Zeitpunkt, aus); ältere Einträge „DATCOM-Ergebnis“ statt „Datei“', T.histVal('dc', { _big: true, n: 44901 }) === 'DATCOM-Ergebnis' && /^CATIA-Geometrie \(v4\.stp\), gerechnet .+, ausgeschaltet$/.test(T.histVal('dc', { _big: true, n: 46000, modus: 'catia', on: false, at, datei: 'v4.stp' })) && T.histVal('wx', { _big: true, n: 90000 }) === 'Datei');
      const hQ = u => T.histVal('dc', { _big: true, n: 46000, modus: 'rechner', on: true, at, use: u }), mitQ = hQ({ np: 'f', cla: 'd', drag: 'd' }), ohneQ = hQ({ np: 'd' });
      t('Teamverlauf: eigene Wahl der Quelle sichtbar (nur, wo sie von der Vorgabe abweicht), sonst wie bisher', /, gerechnet .+, Quelle: Neutralpunkt Rechner, Widerstand DATCOM$/.test(mitQ) && !/Quelle/.test(ohneQ) && mitQ !== ohneQ, mitQ + ' | ' + ohneQ);
    } catch (e) { t('Ansicht DATCOM und Teamverlauf in der Attrappe der Seite ohne Abbruch', false, e.message); }
    // Z7: Team-Protokoll (worker/index.js bigEntry) mit Kurzfassung des DATCOM-Ergebnisses
    const wsrc = fs.readFileSync(path.join(__dirname, '..', '..', 'worker', 'index.js'), 'utf8'), i0 = wsrc.indexOf('function bigEntry(');
    const bigEntry = i0 < 0 ? null : new Function(/const clean = [^\n]+/.exec(wsrc)[0] + '\n' + wsrc.slice(i0, wsrc.indexOf('\n}\n', i0) + 2) + '\nreturn bigEntry;')();
    const kurz = bigEntry && JSON.parse(bigEntry('dc', JSON.stringify({ ...dc, on: false, use: { np: 'f', x: '<b>' } })));
    t('Team-Protokoll: DATCOM-Ergebnis als Kurzfassung (Geometrie, an/aus, Zeitpunkt, Wahl der Quelle), Wetterdatei nur mit Länge', !!kurz && kurz._big && kurz.modus === 'rechner' && kurz.on === false && kurz.at === at && kurz.use.np === 'f' && !('x' in kurz.use) && kurz.n > 3000 && JSON.stringify(kurz).length < 400 && bigEntry('wx', 'x'.repeat(5000)) === JSON.stringify({ _big: true, n: 5000 }));
    // Z7: Rückgängig (ModelRoom.dcBack mit einer Attrappe der Datenbank): dieselbe Rechnung zurück auf an/aus und Wahl der Quelle aus
    // der Kurzfassung; nach einer neuen Rechnung, ohne Ergebnis oder bei alten Einträgen (nur Länge) nicht – dann eigene Meldung je Pfad
    const j0 = wsrc.indexOf('  dcBack(prev) {'), dcBack = j0 < 0 ? null : new Function('return ({\n' + wsrc.slice(j0, wsrc.indexOf('\n  }\n', j0) + 4) + '\n}).dcBack;')();
    const raum = cur => ({ sql: { exec: () => ({ toArray: () => (cur ? [{ val: JSON.stringify(cur) }] : []) }) } }), kurzVorher = bigEntry && bigEntry('dc', JSON.stringify({ ...dc, on: false, use: { np: 'f' } }));
    const zur = dcBack && dcBack.call(raum({ ...dc, use: {} }), kurzVorher);
    t('Team-Rückgängig: DATCOM-Ergebnis derselben Rechnung zurück auf an/aus und Wahl der Quelle; neue Rechnung, kein Ergebnis oder alter Eintrag: eigene Meldung', !!zur && zur.on === false && zur.use.np === 'f' && JSON.stringify(zur.res) === JSON.stringify(dc.res)
      && dcBack.call(raum({ ...dc, at: '2026-12-06T19:00:00.000Z' }), kurzVorher) === undefined && dcBack.call(raum(null), kurzVorher) === undefined && dcBack.call(raum(dc), JSON.stringify({ _big: true, n: 50000 })) === undefined
      && /r\.path === 'dc' \? this\.dcBack\(r\.prev\)/.test(wsrc) && /msg: UNDO_BIG\[path\]/.test(wsrc) && /\n  dc: 'Das DATCOM-Ergebnis /.test(wsrc));
  }
}
// Digital DATCOM als WebAssembly (calc/data/datcom.wasm, Laufzeit datcom_wasi.js): Beispielfälle gegen die Sollausgabe,
// dann der Standardentwurf mit allen Läufen bis in die Hauptrechnung
{
  const W = path.join(__dirname, '..', 'data', 'datcom.wasm');
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} DATCOM-Lauf: ${name}${!cond && info ? ' – ' + info : ''}`); };
  if (!fs.existsSync(W)) t('calc/data/datcom.wasm vorhanden', false);
  else {
    const mod = new WebAssembly.Module(fs.readFileSync(W)), FX = path.join(__dirname, 'fixtures', 'datcom'), rd = n => fs.readFileSync(path.join(FX, n), 'latin1');
    // Vergleich mit der Sollausgabe: gleiche Zeilen bis auf Zahlen; Zahlen bis 3 Einheiten der letzten gedruckten Stelle
    // oder 0,1 % (Rundungsrauschen um 0 wie 1E-11 zählt als 0). Hinweistexte, die manche Fassungen in die Datei schreiben, fallen weg.
    const TEXT = /^ ?(Digital Datcom|THIS SOFTWARE AND ANY|IS RELEASED "AS IS"|WARRANTY OF ANY KIND|INCLUDING, WITHOUT LIMITATION|MERCHANTABILITY OR FITNESS|IN NO EVENT WILL THE U\.S\.|DAMAGES, INCLUDING LOST|INCIDENTAL OR CONSEQUENTIAL|USE, OR INABILITY TO USE|ACCOMPANYING DOCUMENTATION, EVEN|OF THE POSSIBILITY OF SUCH|Preparing to start the big loop|At 1000|Return to main program from)/;
    const zeilen = s => { const z = s.replace(/\r\n?/g, '\n').split('\n').map(x => x.replace(/\s+$/, '')).filter(x => !TEXT.test(x)); while (z.length && !z[z.length - 1]) z.pop(); return z; };
    const ZAHL = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[EeDd][-+]?\d+)?/g, zahl = s => parseFloat(s.replace(/[Dd]/, 'E'));
    const abweichung = (ist, soll) => {
      const A = zeilen(ist), B = zeilen(soll);
      if (A.length !== B.length) return `${A.length} Zeilen statt ${B.length}`;
      for (let i = 0; i < B.length; i++) {
        if (A[i] === B[i]) continue;
        if (A[i].replace(ZAHL, '#').replace(/\s+/g, ' ') !== B[i].replace(ZAHL, '#').replace(/\s+/g, ' ')) return `Zeile ${i + 1} anders: „${B[i].trim().slice(0, 60)}“`;
        const za = A[i].match(ZAHL), zb = B[i].match(ZAHL);
        for (let j = 0; j < zb.length; j++) {
          const a = zahl(za[j]), b = zahl(zb[j]), m = zb[j].match(/^[-+]?\d*\.?(\d*)(?:[EeDd]([-+]?\d+))?$/);
          const einheit = Math.pow(10, (m && m[2] ? +m[2] : 0) - (m && m[1] ? m[1].length : 0));
          if (Math.abs(a - b) > Math.max(3 * einheit, 1e-3 * Math.abs(b)) && Math.max(Math.abs(a), Math.abs(b)) > 1e-9) return `Zeile ${i + 1}: ${za[j]} statt ${zb[j]}`;
        }
      }
      return '';
    };
    // alle Beispielfälle der Fixtures (Schlussprüfung Z9: früher fest 2 bis 8, ex1/9/10/11 lagen ohne Sollausgabe ungenutzt dort)
    for (const n of fs.readdirSync(FX).map(f => /^ex(\d+)\.inp$/.exec(f)).filter(Boolean).map(m => +m[1]).sort((a, b) => a - b)) {
      const r = fs.existsSync(path.join(FX, `ex${n}.out`)) ? U.datcomRun(mod, rd(`ex${n}.inp`), { timeoutMs: 60000 }) : null;
      const e = !r ? 'Sollausgabe fehlt' : r.exitCode ? `Status ${r.exitCode} ${r.trap || ''}` : abweichung(r.out, rd(`ex${n}.out`));
      t(`Beispiel ${n} (AFFDL-TR-79-3032) wie die Sollausgabe`, !e, e);
    }
    // Standardentwurf: Decks aus der Rechner-Geometrie, alle Läufe enden normal, Kennwerte vollständig und plausibel
    const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C0 = U.buildCase(P, comps);
    const geo = U.dcmGeoRechner(C0), outs = U.dcmLaeufe(geo).map(l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap }; });
    // zweiter Durchgang wie in der Oberfläche: Nickdämpfung mit einer α-Tabelle ab dem Reiseflug-α von „voll“
    outs.push(...U.dcmLaeufeNach(geo, outs, C0).map(l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap }; }));
    const nicht = outs.filter(o => o.exitCode !== 0 || !o.out).map(o => `${o.key} (${o.exitCode} ${o.trap || ''})`);
    t(`Standardentwurf: ${outs.length} Läufe enden normal (auch mit PRINT EXTRAP)`, !nicht.length, nicht.join(', '));
    const res = U.dcmAuswerten(geo, outs, { clReise: C0.m * U.G / (0.5 * C0.rho * P.v ** 2 * C0.pf.S), at: '' });
    const k = res.kenn.voll && res.kenn.voll[res.ref.iReise], hr = res.ruder.hoehenruder, qr = res.ruder.querruder;
    const fehlt = ['CLa', 'xN', 'Cma', 'Cmq', 'CLq', 'Cmad', 'CYb', 'Cnb', 'Clb', 'Clp', 'Cnr', 'Clr', 'dEpsDa'].filter(n => !(k && Number.isFinite(k[n])));
    t('Standardentwurf: Kennwerte und Ruderwirkung vollständig', !fehlt.length && hr && Number.isFinite(hr.Cmd) && Number.isFinite(hr.CHd) && qr && Number.isFinite(qr.Cl_je_Differenz), fehlt.join(', '));
    t('Standardentwurf: alle Läufe ausgewertet, ohne Eingabefehler', Object.values(res.laeufe).every(l => l.ok && !l.exit && !l.eingabefehler.length));
    t('Standardentwurf: Extrapolationen gelesen (Bildnummer, Unterprogramm)', res.laeufe.voll.extrap.length > 0 && res.laeufe.voll.extrap.every(e => /^\d+(\.\d+)+-\w+$/.test(e.fig) && e.sub));
    // Regeln aus der DATCOM-Prüfung vom 06.12.2026: eine Machzahl je Deck (sonst hängen Ergebnisse von den übrigen
    // Machzahlen ab), Machzahl ≥ 0,02 (darunter kann SLOPE endlos laufen), Abbruch an datcom.out erkennen, nur ASCII
    t('DATCOM: jedes Deck mit genau einer Machzahl', outs.every(o => (o.deck.match(/NMACH=/g) || []).length === 1 && /NMACH=1\.0,/.test(o.deck) && Number.isInteger(o.nur)), outs.filter(o => !/NMACH=1\.0,/.test(o.deck)).map(o => o.key).join(', '));
    const nV = geo.flug.v.length;
    t('DATCOM: Kennwerte und Polare für jede Geschwindigkeit an ihrer Stelle', nV >= 2 && res.kenn.voll.length === nV && res.kenn.voll.every((m, i) => m && Math.abs(m.mach - geo.flug.mach[i]) < 6e-4) && res.polar && res.polar.tab.every(x => x && x.length === U.dcmAlphaTabelle(geo).length) && res.polar.v.every((v, i) => v === geo.flug.v[i]) && res.kenn.voll_rein[res.ref.iReise]);
    const flLangsam = U.dcmFlug({ P: { v: 5, vmax: 9 }, vs: 4, tFly: 15, nu: 1.46e-5, rho: 1.225, hFly: 0 });
    t('DATCOM: Machzahl mindestens 0,02, Reynoldszahl bleibt echt', flLangsam.machAngehoben && flLangsam.mach.every(m => m >= 0.02) && flLangsam.re.every((r, i) => Math.abs(r - flLangsam.v[i] / 1.46e-5) < 1e-6 * r) && !geo.flug.machAngehoben);
    {
      const bad = outs[0].deck.replace('MACH(1)=', 'MACHH(1)='), rb = U.datcomRun(mod, bad, { timeoutMs: 60000 });
      const rbA = U.dcmAuswerten(geo, [{ ...outs[0], out: rb.out, exitCode: rb.exitCode }], { clReise: 0.5, at: '' }).laeufe.voll;
      t('DATCOM: Namelist-Fehler → Lauf ohne Ergebnis, Abbruch gemeldet (Exit-Code bleibt 0)', rb.exitCode === 0 && !rbA.ok && rbA.abbrueche.some(z => /TERMINATING/.test(z)), JSON.stringify(rbA.abbrueche));
      let asciiAb = false; try { U.dcmDeck([{ kopfKarten: ['DIM M'], namelists: [], karten: [], steuerKarten: ['BUILD\t'], caseid: 'X' }]); } catch (e) { asciiAb = /ASCII/.test(e.message); }
      t('DATCOM-Eingabe: Tabulator und andere Nicht-ASCII-Zeichen werden abgelehnt', asciiAb);
    }
    if (k) {
      const st = U.dcmFormelStarr(C0), mac = C0.pf.mac;
      chk('DATCOM Standardentwurf: C_Lα / Formel (starr)', k.CLa / st.np.CLa, 1, 0.15);
      chk('DATCOM Standardentwurf: Neutralpunkt − Formel (% MAC) + 100', 100 + (k.xN - st.np.xnp) / mac * 100, 100, 0.03);
      t('Standardentwurf: Vorzeichen C_mq < 0, C_nβ > 0, C_lβ < 0, C_lp < 0, 0 < dε/dα < 0,6', k.Cmq < 0 && k.Cnb > 0 && k.Clb < 0 && k.Clp < 0 && k.dEpsDa > 0 && k.dEpsDa < 0.6);
      // Vorrang: DATCOM-Werte gehen in die Hauptrechnung ein und sind markiert
      const ov = U.dcmOverride({ v: 1, modus: 'rechner', geo, res, use: {}, on: true, fp: U.dcmFingerabdruck(P, 'rechner'), rev: 1, at: '' });
      const C = U.buildCase(P, comps, undefined, ov), fd = U.flightDynamics(C), cs = U.controlSurfaces(C, fd, { lite: true });
      t('Standardentwurf: DATCOM-Werte verwendet und als Quelle markiert', !!C.ov && C.np.src.xnp === 'd' && fd.d.src.Cmq === 'd' && cs.elev.src.CmDe === 'd' && cs.ail.src.ClDa === 'd');
      t('Standardentwurf mit DATCOM: Leistung, Trimmung und Eigenformen endlich', Number.isFinite(C.lvl.pel) && Number.isFinite(C.bal.xcg) && fd.crit.length > 0 && Number.isFinite(fd.lon.sp.wn));
      // CATIA-Weg ohne eigene CAD-Daten: künstliches Messergebnis („ext“ wie aus dcmStepGeometrie) mit der Geometrie des
      // Standardentwurfs, in andere Koordinaten verschoben (+100 mm in x, +50 mm in z), dazu ein falscher Knick im Rechteckteil
      // und eine kurze Endkappe; Rumpf nur die Gondel, Leitwerk fehlt. Erwartet: ein Knick, Träger und Leitwerk aus dem
      // Rechner, dieselben DATCOM-Kennwerte wie mit der Geometrie des Rechners.
      const pf = C0.pf, g = C0.bal.g, R = geo, hb = pf.b / 2, yk = pf.e * hb, iw = U.cadIncidence(C0), dX = 0.1, dZ = 0.05;
      const pan = (sIn, sOut, cIn, cOut, vk, v) => ({ sIn, sOut, cIn, cOut, pfeilVK: vk, pfeilT4: vk, vform: v, iIn: iw, iOut: iw, flaeche: (cIn + cOut) / 2 * (sOut - sIn) });
      const cA = s => pf.cr - (pf.cr - pf.ct) * (s - yk) / (hb - yk), vkA = R.fluegel.pfeilVKa;
      const nP = R.rumpf.x.filter(x => x <= g.fus.L + 1e-9).length;
      const ext = {
        fluegel: { senkrecht: false, b: pf.b, s: hb, S: pf.S, mac: pf.mac, xMac: g.xmac + dX, zMac: 0, sMac: 0, cr: pf.cr, ct: pf.ct, xLE0: R.fluegel.xLE0 + dX, zLE0: R.fluegel.zLE0 + dZ, iw, twist: R.fluegel.twist,
          se: R.fluegel.sse, sWurzel: 0, knicke: [0.4 * yk, yk, hb - 0.05], haelften: 2, asym: null, profile: [], hinweise: [],
          panels: [pan(0, 0.4 * yk, pf.cr, pf.cr, 0, 0), pan(0.4 * yk, yk, pf.cr, pf.cr, 0, 0.2), pan(yk, hb - 0.05, pf.cr, cA(hb - 0.05), vkA, R.fluegel.va), pan(hb - 0.05, hb, cA(hb - 0.05), pf.ct, vkA, R.fluegel.va)] },
        hlw: null, slw: null,
        rumpf: { L: g.fus.L, x0: dX, st: R.rumpf.x.slice(0, nP).map((x, i) => ({ x: x + dX, S: R.rumpf.S[i], P: R.rumpf.P[i], R: R.rumpf.R[i], zu: dZ + R.rumpf.R[i], zl: dZ - R.rumpf.R[i] })) }
      };
      const gC = U.dcmGeoStep(ext, C0), oC = U.dcmLaeufe(gC).map(l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode }; });
      oC.push(...U.dcmLaeufeNach(gC, oC, C0).map(l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode }; }));
      t('CATIA-Weg: falscher Knick und Endkappe zusammengefasst (ein Knick an der richtigen Stelle)', gC.fluegel.typ === 'knick' && Math.abs(gC.fluegel.yKnick - yk) < 1e-9 && Math.abs(gC.fluegel.va - R.fluegel.va) < 0.2);
      t('CATIA-Weg: Ursprung an der Rumpfnase, Schwerpunkt im gleichen Abstand zur MAC wie im Rechner', Math.abs(gC.rumpf.x[0]) < 1e-12 && Math.abs((gC.cg.x - gC.fluegel.xMac) - (C0.bal.xcg - g.xmac)) < 1e-9 && Math.abs(gC.fluegel.xLE0 - R.fluegel.xLE0) < 1e-9);
      t('CATIA-Weg: Leitwerksträger und Leitwerk aus dem Rechner angehängt', gC.rumpf.x.length <= 20 && Math.abs(gC.rumpf.x[gC.rumpf.x.length - 1] - R.rumpf.x[R.rumpf.x.length - 1]) < 1e-9 && gC.hlw.q === 'r' && Math.abs(gC.hlw.xLE0 - R.hlw.xLE0) < 1e-9);
      const rC = U.dcmAuswerten(gC, oC, { clReise: C0.m * U.G / (0.5 * C0.rho * P.v ** 2 * C0.pf.S), at: '' }), kC = rC.kenn.voll && rC.kenn.voll[rC.ref.iReise];
      t('CATIA-Weg: alle Läufe enden normal', oC.every(o => o.exitCode === 0) && Object.values(rC.laeufe).every(l => l.ok));
      // ohne Kennwerte des Reiseflugs entfielen die drei Vergleiche unten still (Schlussprüfung 2, V8)
      t('CATIA-Weg: Kennwerte des Reiseflugs vorhanden', !!kC);
      if (kC) {
        chk('CATIA-Weg: C_Lα wie mit Rechner-Geometrie', kC.CLa / k.CLa, 1, 0.01);
        chk('CATIA-Weg: Neutralpunkt zur MAC wie mit Rechner-Geometrie (% MAC + 100)', 100 + ((kC.xN - rC.ref.xMac) - (k.xN - res.ref.xMac)) / mac * 100, 100, 0.005);
        chk('CATIA-Weg: C_mq wie mit Rechner-Geometrie', kC.Cmq / k.Cmq, 1, 0.02);
      }
    }
  }
}
// Schlussprüfung Gruppe K: DATCOM-Kern und Vorrang – α-Tabelle und Rolldämpfung (D1), Nickdämpfung im Reiseflug (D2),
// Neutralpunkt beim Reiseflug-α (D3), C_nβ und C_Yβ des Rumpfes mit der Gondel ohne Träger (D6), NaN in datcom.out (D7); echte Läufe
// wie in der Oberfläche (zweiter Durchgang nach „voll“), Standardentwurf, 10,6 m/s, Leitwerkshebel 3 m, Referenzflugzeuge.
// Teil 2: Zuschläge elastisch − starr bei Höhenruder und Ableitungen (D4), zwei Seitenleitwerke mit gleicher Streckung (D5),
// Gelenkmomente mit eigener Wahl und Quelle (D8), Formelwert bei C_Lα und C_mα (D10), Quellen für Widerstand und c_A,max (D15),
// Leser an allen 11 Beispielfällen (Z9; die WebAssembly-Fassung rechnet alle Fixtures im Block „Digital DATCOM als WebAssembly“).
// Teil 3 (Mängel der Gegenprüfung): Servo konservativ mit Gelenkmomenten nach der Formel als Vorgabe (D8), c_A,max mit 1°-Schritten
// am Abriss (Rückschritt aus D1), C_nr ohne Lauf „gondel“ (Rückschritt aus D6), Knopf „Eingabe“ alter Läufe (Rückschritt aus D7),
// Reiseflug über DATCOMs Abriss ohne Vorrang (Empfehlung zu D3), Gondelende im Rechner-Weg ohne Schätzung
{
  const W = path.join(__dirname, '..', 'data', 'datcom.wasm');
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} DATCOM-Kern: ${name}${!cond && info ? ' – ' + info : ''}`); };
  if (!fs.existsSync(W)) t('calc/data/datcom.wasm vorhanden', false);
  else {
    const mod = new WebAssembly.Module(fs.readFileSync(W));
    const lauf = l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap }; };
    const rechne = (P, comps, geoVon) => {
      const C0 = U.buildCase(P, comps.map(c => ({ ...c }))), geo = geoVon ? geoVon(C0) : U.dcmGeoRechner(C0), outs = U.dcmLaeufe(geo).map(lauf);
      outs.push(...U.dcmLaeufeNach(geo, outs, C0).map(lauf));
      const res = U.dcmAuswerten(geo, outs, { clReise: C0.m * U.G / (0.5 * C0.rho * P.v ** 2 * geo.ref.S), at: '' });
      const ov = U.dcmOverride({ v: 1, modus: geo.modus, geo, res, use: {}, on: true, fp: U.dcmFingerabdruck(P, geo.modus), rev: 1, at: '' });
      const C = U.buildCase(P, comps.map(c => ({ ...c })), undefined, ov);
      return { P, C0, geo, outs, res, ov, k: res.kenn.voll && res.kenn.voll[res.ref.iReise], C, fd: U.flightDynamics(C), st: U.dcmFormelStarr(C0) };
    };
    const D = U.DEFAULT_COMPS, std = rechne({ ...U.DEFAULT_PARAMS }, D), v106 = rechne({ ...U.DEFAULT_PARAMS, v: 10.6 }, D), ta3 = rechne({ ...U.DEFAULT_PARAMS, tailArm: 3 }, D);
    const refs = Object.values(U.REFS).map(R => ({ name: R.name.split(' (')[0], ...rechne({ ...U.DEFAULT_PARAMS, ...R.params }, R.comps) }));
    const alle = [std, v106, ta3, ...refs];
    // D1: höchstens 19 Winkel (SUBRYW/SUBHYW schreiben sonst über CLSUB(20) hinaus), Flügel allein beim ersten Winkel im Abtrieb
    // und danach durchgehend im Auftrieb; C_lp negativ und nahe der Formel (früher bei 10,6 m/s +15,9, Sky-Sailor +2,65,
    // AtlantikSolar +0,49), mit Vorrang aus DATCOM verwendet
    t('alle Decks mit höchstens 19 Anstellwinkeln', alle.every(r => r.outs.every(o => Number((/NALPHA=([\d.]+)/.exec(o.deck) || [])[1]) <= 19)));
    for (const [name, r] of [['Standardentwurf bei 10,6 m/s', v106], ...refs.map(x => [x.name, x])]) {
      const fw = U.dcmFluegelTabelle(U.dcmParse(r.outs.find(o => o.key === 'voll').out), r.geo.flug.mach[r.geo.flug.iReise]);
      t(`${name}: Flügel in der α-Tabelle von „voll“ genau einmal von Ab- zu Auftrieb`, fw && fw.ok, fw && `${fw.cl1} bei ${fw.a1}°, ${fw.clN} bei ${fw.aN}°`);
      chk(`DATCOM-Kern: ${name}: C_lp DATCOM / Formel (starr)`, r.k.Clp / r.st.d.Clp, 1, 0.5);
      t(`${name}: C_lp mit Vorrang aus DATCOM und negativ`, r.fd.d.src.Clp === 'd' && r.fd.d.Clp < 0, `C_lp ${r.fd.d.Clp}`);
    }
    {
      // Plausibilitätsprüfung: ein DATCOM-C_lp mit falschem Vorzeichen geht nicht in die Hauptrechnung (C_np und C_Yp aus derselben
      // DATCOM-Rechnung ebenso nicht), die übrigen DATCOM-Ableitungen bleiben
      const ov = { ...v106.ov, k: { ...v106.ov.k, Clp: 15.93 } }, fd = U.flightDynamics(U.buildCase(v106.P, D.map(c => ({ ...c })), undefined, ov));
      t('C_lp > 0 aus DATCOM verworfen: C_lp, C_np, C_Yp aus der Formel, C_mq weiter aus DATCOM', fd.d.Clp < 0 && !['Clp', 'Cnp', 'CYp'].some(n => fd.d.src[n] === 'd') && fd.d.src.Cmq === 'd' && (fd.d.dcVerworfen || []).some(v => v.n === 'Clp'));
      const ov2 = { ...v106.ov, k: { ...v106.ov.k, Cmq: 5 } }, fd2 = U.flightDynamics(U.buildCase(v106.P, D.map(c => ({ ...c })), undefined, ov2));
      t('C_mq > 0 aus DATCOM verworfen: C_mq, C_Lq, C_Lα̇, C_mα̇ aus der Formel, C_lp weiter aus DATCOM', fd2.d.Cmq < 0 && !['Cmq', 'CLq', 'CLad', 'Cmad'].some(n => fd2.d.src[n] === 'd') && fd2.d.src.Clp === 'd');
    }
    {
      // Ende der α-Tabelle: stark gewölbtes Profil S1223 (Abriss bei α₀ + 12°, DATCOMs Flügel schon ab α₀ + 15° im Abtrieb) – der
      // Flügel hat auch am Tabellenende Auftrieb (mit α_N = α₀ + 19° endete die Tabelle im Abtrieb, C_lp aus DATCOM wäre falsch)
      const C0 = U.buildCase({ ...U.DEFAULT_PARAMS, airfoil: 's1223' }, D.map(c => ({ ...c }))), G = U.dcmGeoRechner(C0), v = lauf(U.dcmLaeufe(G).find(l => l.key === 'voll'));
      const fw = U.dcmFluegelTabelle(U.dcmParse(v.out), G.flug.mach[G.flug.iReise]);
      t('Profil S1223: Flügel in der α-Tabelle von „voll“ genau einmal von Ab- zu Auftrieb (auch hinter dem Abriss)', fw && fw.ok, fw && `${fw.cl1} bei ${fw.a1}°, ${fw.clN} bei ${fw.aN}°`);
      // Reise-Auftrieb über DATCOMs C_A,max (Entwurf nach DATCOM unter der Mindestfahrt; hier künstlich die zehnfache Masse): kein
      // Reiseflug-α aus einer Verlängerung in den abgerissenen Bereich (v = 7 m/s: −1,04°, C_Lα −10,7/rad), sondern Ablesung bei α = 0
      // mit Hinweis und ohne zweiten Durchgang
      const vo = std.outs.find(o => o.key === 'voll'), cl10 = 10 * std.C0.m * U.G / (0.5 * std.C0.rho * std.P.v ** 2 * std.geo.ref.S), r10 = U.dcmAuswerten(std.geo, [vo], { clReise: cl10, at: '' });
      t('Reise-Auftrieb über DATCOMs C_A,max: kein Reiseflug-α aus einer Verlängerung, Hinweis, kein zweiter Durchgang', !Number.isFinite(U.dcmReiseAlpha(std.geo, vo.out, cl10)) && r10.ref.aReise === 0 && r10.hinweise.some(h => /erreicht den Auftrieb des Reiseflugs .* nicht/.test(h)) && !U.dcmLaeufeNach(JSON.parse(JSON.stringify(std.geo)), std.outs, { ...std.C0, m: 10 * std.C0.m }).length);
      // gespeicherte Geometrie einer früheren Fassung (flug.alpha mit 20 Winkeln, ohne iGondel): Eingaben lassen sich weiter erzeugen
      const Ga = JSON.parse(JSON.stringify(std.geo)); Ga.flug.alpha = [-8, -6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14]; delete Ga.flug.alphaDaempfung; delete Ga.rumpf.iGondel;
      let La = []; try { La = U.dcmLaeufe(Ga); } catch (e) { La = []; }
      t('Geometrie einer früheren Fassung: Eingaben erzeugbar (höchstens 19 Winkel, Lauf „gondel“ über die Stationen)', La.length > 5 && La.every(l => Number(/NALPHA=([\d.]+)/.exec(l.deck)[1]) <= 19) && La.some(l => l.key === 'gondel'));
    }
    // D2: C_Lq, C_mq, C_Lα̇, C_mα̇ aus dem Lauf „daempfung“, dessen Tabelle beim Reiseflug-α beginnt; Standardentwurf C_mq ≈ −20,5
    // (Gegenprüfung mit Tabelle ab dem Reiseflug-α −20,52; beim ersten Winkel −8° waren es −21,85)
    {
      const kD = std.res.kenn.daempfung && std.res.kenn.daempfung[std.res.ref.iReise];
      t('Standardentwurf: Nickdämpfung aus „daempfung“, erster Winkel = Reiseflug-α', std.res.laeufe.daempfung && std.res.laeufe.daempfung.ok && Math.abs(std.geo.flug.alphaDaempfung[0] - std.res.ref.aReise) < 0.006 && kD && ['CLq', 'Cmq', 'CLad', 'Cmad'].every(n => std.k[n] === kD[n]));
      chk('DATCOM-Kern: Standardentwurf: C_mq beim Reiseflug-α (1/rad)', std.k.Cmq, -20.52, 0.03);
      t('Eingabe des zweiten Durchgangs aus der gespeicherten Geometrie wieder erzeugbar', U.dcmLaeufe(JSON.parse(JSON.stringify(std.geo))).find(l => l.key === 'daempfung').deck === std.outs.find(o => o.key === 'daempfung').deck);
    }
    // D3: Neutralpunkt, C_Lα und C_mα beim Reiseflug-α; AtlantikSolar (α_Reise −2,5°): x_N wie aus dC_m/dC_A der Polare dort
    // (früher bei α = 0 abgelesen: 4,9 % MAC daneben), Hinweis, weil |α_Reise| > 1°
    {
      const a = refs[0], s = U.dcmParse(a.outs.find(o => o.key === 'voll').out).seiten.find(x => x.art === 'statisch' && x.konfiguration === U.DCM_KONF[0]);
      const cl = U.dcmSpalte(s, 'statisch', 'CL'), cm = U.dcmSpalte(s, 'statisch', 'CM'), i = cl.findIndex(p => p.x > a.res.ref.aReise);
      const xFd = s.flug.xcg - (cm[i].y - cm[i - 1].y) / (cl[i].y - cl[i - 1].y) * s.flug.cbar;
      chk(`DATCOM-Kern: ${a.name}: x_N beim Reiseflug-α − aus dC_m/dC_A (% MAC + 100)`, 100 + (a.k.xN - xFd) / s.flug.cbar * 100, 100, 0.015);
      t(`${a.name}: Hinweis auf α_Reise = ${a.res.ref.aReise.toFixed(2).replace('.', ',')}° (|α| > 1°), Standardentwurf ohne`, Math.abs(a.res.ref.aReise) > 1 && a.res.hinweise.some(h => /^Reiseflug/.test(h)) && !std.res.hinweise.some(h => /^Reiseflug/.test(h)));
    }
    // D6: C_nβ und C_Yβ des Rumpfes mit der Gondel ohne Leitwerksträger (Lauf „gondel“, Bild 5.2.3.1-8 im Bereich); Leitwerkshebel 3 m
    // mit Vorrang richtungsstabil (früher −0,019), C_nβ fast unabhängig vom Hebel (früher 0,0365 bei 1,7 m, −0,0170 bei 3 m). Bezug seit
    // Schlussprüfung 2 (N5) das Verhältnis der Formel (0,968; kleinere Flosse: kleinerer Seitenwindfaktor) statt 1: Das Verhältnis ≈ 1
    // kam zum Teil von DATCOMs Endscheiben-Fehler (z_H/b_V 0,69 bei 3 m, 0,52 bei 1,7 m); mit dem Lauf „seite“ 0,936
    {
      const iG = U.dcmGondelEnde(std.geo.rumpf), g = std.res.laeufe.gondel;
      t('Standardentwurf: Lauf „gondel“ mit der Gondel bis zum Trägeransatz, dort Bild 5.2.3.1-8 im Bereich (l_B²/S_BS ≤ 20)', iG >= 0 && Math.abs(std.geo.rumpf.x[iG] - std.C0.bal.g.fus.L) < 1e-9 && g && g.ok && !g.extrap.some(x => /^5\.2\.3\.1-8/.test(x.fig) && x.ueber) && U.dcmSchlankheit(U.dcmRumpfBis(std.geo.rumpf, iG)) <= 20 && U.dcmSchlankheit(std.geo.rumpf) > 20);
      t('Leitwerkshebel 3 m: C_nβ mit Vorrang aus DATCOM und positiv', ta3.fd.d.src.Cnb === 'd' && ta3.fd.d.Cnb > 0, `C_nβ ${ta3.fd.d.Cnb}`);
      chk('DATCOM-Kern: C_nβ (DATCOM) bei 3 m / bei 1,7 m Leitwerkshebel, Bezug: dasselbe Verhältnis der Formel', ta3.k.Cnb / std.k.Cnb, ta3.st.d.Cnb / std.st.d.Cnb, 0.05);
      t('Seglerrumpf und Doppelträger ohne Lauf „gondel“ (kein dünner Träger am Körper)', ['glider', 'twin'].every(f => !U.dcmLaeufe(U.dcmGeoRechner(U.buildCase({ ...U.DEFAULT_PARAMS, fusType: f }, D.map(c => ({ ...c }))))).some(l => l.key === 'gondel')));
      // CATIA-Weg: Rumpf mit Träger im Modell (Stationen wie v1: Gondel, Träger Ø 30 mm, geschlossene Endkappe)
      const r1 = { x: [0, 0.1, 0.34, 0.94, 1.1, 1.285, 1.306, 2.39, 2.41], R: [0.001, 0.056, 0.08, 0.08, 0.067, 0.025, 0.015, 0.015, 0] };
      t('CATIA-Weg: Gondelende aus den Stationen (Träger im Modell, Endkappe)', U.dcmGondelEnde(r1) === 5);
      // CATIA-Weg wie v3: Endkappe des Trägers mit 6 mm Radius (früher kein Träger erkannt, C_nβ mit Gondel und Träger als ein Körper)
      const r3 = { x: [0, 0.081, 0.141, 0.182, 0.263, 0.343, 0.505, 0.525, 0.808, 0.828, 0.99, 1.07, 1.192, 1.293, 1.313, 2.404, 2.424], R: [39, 48, 62, 68, 77, 80, 80, 80, 80, 80, 79, 73, 53, 26, 15, 15, 6].map(v => v / 1000) };
      t('CATIA-Weg: Gondelende auch mit Endkappe von 6 mm Radius (Stationen wie v3)', U.dcmGondelEnde(r3) === 13);
      // Rechner: Gondelende aus der Geometrie, auch wenn das Gondelheck so dünn ist wie der Träger (Ø 30 mm an Ø 120 mm)
      const Ck = U.buildCase({ ...U.DEFAULT_PARAMS, fusD: 0.12, boomD: 0.03 }, D.map(c => ({ ...c }))), Gk = U.dcmGeoRechner(Ck), ik = U.dcmGondelEnde(Gk.rumpf);
      t('Rechner: Gondel bis zu ihrem Ende, auch mit Heck so dünn wie der Träger (Ø 120 mm, Träger Ø 30 mm)', ik >= 0 && Math.abs(Gk.rumpf.x[ik] - Ck.bal.g.fus.L) < 1e-9);
      // C_Yβ: Rumpfanteil ebenfalls von der Gondel (mit Gondel und Träger als einem Körper lag x₀ auf dem Träger: Rumpfanteil
      // −0,002 statt ≈ −2·K_i·S_max/S); Hinweis nennt „außerhalb von Bild 5.2.3.1-8“ nur, wenn l_B²/S_BS mit Träger über 20 liegt
      const A = std.res.aufbau, wb = A.find(a => a.konf === 'WING-BODY'), wa = A.find(a => a.konf === 'WING ALONE'), sb = -2 * Math.PI * std.P.fusD ** 2 / 4 / std.C0.pf.S;
      chk('DATCOM-Kern: Standardentwurf: Rumpfanteil von C_Yβ (Gondel) / (−2·S_max/S)', (std.k.CYb - std.k.CYb_traeger + wb.CYb - wa.CYb) / sb, 1.18, 0.25);
      const C12 = U.buildCase({ ...U.DEFAULT_PARAMS, tailArm: 1.2 }, D.map(c => ({ ...c }))), G12 = U.dcmGeoRechner(C12), o12 = U.dcmLaeufe(G12).filter(l => l.key === 'voll' || l.key === 'gondel').map(lauf);
      const h12 = U.dcmAuswerten(G12, o12, { clReise: C12.m * U.G / (0.5 * C12.rho * C12.P.v ** 2 * G12.ref.S), at: '' }).hinweise.filter(h => /^Seitenbeiwerte/.test(h));
      t('Leitwerkshebel 1,2 m (l_B²/S_BS mit Träger unter 20): Hinweis zu den Seitenbeiwerten ohne „außerhalb“', U.dcmSchlankheit(G12.rumpf) < 20 && h12.length === 1 && !/außerhalb/.test(h12[0]), h12.join(' | '));
    }
    // D7: NaN oder unendlich in den genutzten Tabellen (Hauptkonfiguration, Ruder) macht einen Lauf ungültig; DATCOMs
    // Knickflügel-Methode (TYPE 3) liefert für unseren Grundriss nur NaN und wird nicht mehr gerechnet
    {
      const nanOk = alle.flatMap(r => r.outs.filter(o => r.res.laeufe[o.key].ok && U.dcmNanStellen(U.dcmParse(o.out)).length).map(o => o.key));
      t('kein „fertiger“ Lauf mit NaN in seinen Ergebnistabellen, kein Lauf „knick“', !nanOk.length && !alle.some(r => r.outs.some(o => o.key === 'knick')), nanOk.join(', '));
      const G = std.geo, kn = lauf({ key: 'knick', titel: 'Knickflügel', zweck: '', nur: G.flug.iReise, deck: U.dcmDeck([U.dcmFall(G, 'KNICK', { alpha: U.dcmAlphaTabelle(G), trapez: false, leitwerk: false, sektion: true, nur: G.flug.iReise, karten: ['PART'] })]) });
      const lk = U.dcmAuswerten(G, [kn], { clReise: 0.5, at: '' }).laeufe.knick;
      t('Knickflügel-Methode (TYPE 3, Innenflügel ungepfeilt): NaN erkannt, Lauf nicht „fertig“', /TYPE=3/.test(kn.deck) && !lk.ok && /NaN/.test(lk.fehler || ''), lk.fehler);
      // nur genutzte Tabellen zählen: T-Leitwerk mit C_Yβ = −INF bei Rumpf + Höhenleitwerk (Karte BUILD) und NaN in IV-W(H) (Karte PART)
      const CT = U.buildCase({ ...U.DEFAULT_PARAMS, tailType: 'T' }, D.map(c => ({ ...c }))), GT = U.dcmGeoRechner(CT), oT = lauf(U.dcmLaeufe(GT).find(l => l.key === 'voll'));
      const rT = U.dcmAuswerten(GT, [oT], { clReise: CT.m * U.G / (0.5 * CT.rho * CT.P.v ** 2 * GT.ref.S), at: '' });
      t('T-Leitwerk: −INF und NaN nur in Bauteilen und Teilergebnissen, Lauf „voll“ bleibt fertig', /-INF/.test(oT.out) && /-NAN/i.test(oT.out) && rT.laeufe.voll.ok && Number.isFinite(rT.kenn.voll[GT.flug.iReise].CLa), rT.laeufe.voll.fehler);
    }
    // Oberfläche: der Hintergrundprozess rechnet den zweiten Durchgang wie hier (dcRechnen ruft dcmLaeufeNach, sobald „voll“ fertig ist)
    {
      const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui-datcom.js'), 'utf8'), f = ui.slice(ui.indexOf('async function dcRechnen'), ui.indexOf('function dcButtons'));
      t('Oberfläche: DATCOM-Rechnung mit zweitem Durchgang (dcmLaeufeNach nach „voll“), Ergebnis mit neuer Fassungsnummer', /l\.key === 'voll'[^\n]*dcmLaeufeNach\(geo, outs, C0\)/.test(f) && std.res.v === U.DCM_ERGEBNIS_V && U.DCM_ERGEBNIS_V >= 2);
    }
    const quelle = n => fs.readFileSync(path.join(__dirname, '..', 'src', n), 'utf8');
    // resV: Fassung des Ergebnisses (res.v) vorgeben, z. B. 1 für ein gespeichertes Ergebnis einer früheren Fassung
    const mitWahl = (r, use, resV) => { const ov = U.dcmOverride({ v: 1, modus: r.geo.modus, geo: r.geo, res: resV == null ? r.res : { ...r.res, v: resV }, use, on: true, fp: U.dcmFingerabdruck(r.P, r.geo.modus), rev: 1, at: '' }); return U.buildCase(r.P, D.map(c => ({ ...c })), undefined, ov); };
    // D4: DATCOM rechnet starr und ohne Antrieb; Zuschläge wie beim Neutralpunkt (Formel elastisch − Formel starr ohne Antrieb).
    // Höhenruder wirkt mit C_mδ,DATCOM·k_Flex·η_H/η (früher DATCOM starr, 1,8 % zu stark); Nickdämpfung mit dem Leitwerksanteil
    // ·(1 − η/(η_H·k_Flex)) (früher ohne); Vergleichstabelle mit der Formel starr und ohne Strahl (früher elastisch mit Strahl)
    {
      const C = std.C, np = C.np, P = std.P, eD = U.dcmHoehenruder(C), cs = U.controlSurfaces(C, std.fd, { lite: true });
      chk('DATCOM-Kern: Standardentwurf: C_mδ mit Vorrang / (C_mδ,DATCOM·k_Flex·η_H/η)', cs.elev.CmDe / (eD.Cmd * np.kFlex * np.etaT / (P.etaTail / 100)), 1, 0.002);
      const C0 = std.C0, cs0 = U.controlSurfaces(C0, U.flightDynamics(C0), { lite: true });
      const starr = -C0.np.at * (P.etaTail / 100) * C0.tail.Sh * (C0.np.xact - C0.bal.xcg) / (C0.pf.S * C0.pf.mac) * U.flapTau(U.ctrlGeom(P).Ee) * U.ctrlCuts(C0).kE * U.flapEta(5, false);
      chk('DATCOM-Kern: Formel-C_mδ starr und ohne Strahl (Vergleich mit DATCOM)', cs0.elev.CmDeStarr, starr, 1e-9);
      t('Vergleichstabelle: C_mδ der Formel starr und ohne Strahl, wie die Unterschrift sagt', /Cmd: F\.cs\.elev \? F\.cs\.elev\.CmDeStarr/.test(quelle('ui-datcom.js')));
      const dF = U.derivatives(C, { formel: true }), u = U.dcmUmBezug({ ...C.ov.k }, U.dcmDxS(C), C.ov.ref.cbar, C.ov.ref.b);
      chk('DATCOM-Kern: Standardentwurf: C_mq = DATCOM + Leitwerksanteil·(1 − η/(η_H·k_Flex))', std.fd.d.Cmq, u.Cmq + (dF.Cmq - dF.CmqW) * (1 - (P.etaTail / 100) / (np.etaT * np.kFlex)), 1e-6);
    }
    // D5: zwei Seitenleitwerke als eines mit der Gesamtfläche und derselben Streckung (früher doppelte Tiefe, halbe Streckung: C_nβ
    // des Seitenleitwerks 42 % zu klein), Wurzel so tief, dass die MAC in der Höhe einer Flosse liegt (sonst C_lβ des Seitenleitwerks
    // 19 % zu groß); Bezug: DATCOM mit einer echten Flosse, ihr Anteil doppelt
    {
      const Ct = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin' }, D.map(c => ({ ...c }))), Gt = U.dcmGeoRechner(Ct), tg = Ct.tail, v = Gt.slw, g = Ct.bal.g;
      const lam = v.ct / v.cr, zMac = v.zLE0 + v.s * (1 + 2 * lam) / (3 * (1 + lam));
      t('Doppelträger: Ersatz-Seitenleitwerk mit Gesamtfläche, Streckung einer Flosse, Endleiste und MAC-Höhe wie die Flossen, Hinweis',
        tg.nFin === 2 && Math.abs(v.s * (v.cr + v.ct) / 2 / tg.Sv - 1) < 1e-9 && Math.abs((v.s / ((v.cr + v.ct) / 2)) / (tg.bv / ((tg.cvR + tg.cvT) / 2)) - 1) < 1e-9 &&
        Math.abs(v.xLE0 + v.cr - g.xvTE) < 1e-9 && Math.abs(zMac - (g.zV0 + tg.zMacV)) < 1e-9 && Gt.hinweise.some(h => /derselben Streckung/.test(h)));
      const aufbau = G => {
        const o = lauf(U.dcmLaeufe(G).find(l => l.key === 'voll')), e = U.dcmParse(o.out), M = G.flug.mach[G.flug.iReise];
        const s = k => e.seiten.find(x => x.art === 'statisch' && x.flug && Math.abs(x.flug.mach - M) < 6e-4 && x.konfiguration === k + ' CONFIGURATION');
        const je = k => (s(k).ableitungJe === 'Radiant' ? 1 : 180 / Math.PI), Cnb = k => U.dcmErster(U.dcmSpalte(s(k), 'statisch', 'CNB')) * je(k), Clb = k => U.dcmInterp(U.dcmSpalte(s(k), 'statisch', 'CLB'), 0) * je(k);
        return { Cnb: Cnb('VERTICAL TAIL'), Clb: Clb('VERTICAL TAIL'), CnbG: Cnb(U.DCM_KONF[0].replace(/ CONFIGURATION$/, '')), CnbWBH: Cnb('WING-BODY-HORIZONTAL TAIL') };
      };
      const G1 = JSON.parse(JSON.stringify(Gt)); for (const n of ['fluegel', 'hlw', 'slw']) G1[n].profil = Gt[n].profil;
      G1.slw = { ...G1.slw, cr: tg.cvR, ct: tg.cvT, s: tg.bv, se: tg.bv, xLE0: g.xvTE - tg.cvR, zLE0: g.zV0, n: 1 };
      const a2 = aufbau(Gt), a1 = aufbau(G1);
      chk('DATCOM-Kern: Doppelträger: C_nβ Seitenleitwerk allein (Ersatz) / 2 × eine Flosse', a2.Cnb / (2 * a1.Cnb), 1, 0.05);
      chk('DATCOM-Kern: Doppelträger: C_lβ Seitenleitwerk allein (Ersatz) / 2 × eine Flosse', a2.Clb / (2 * a1.Clb), 1, 0.05);
      chk('DATCOM-Kern: Doppelträger: C_nβ gesamt / (ohne Seitenleitwerk + 2 × Anteil einer Flosse)', a2.CnbG / (a1.CnbWBH + 2 * (a1.CnbG - a1.CnbWBH)), 1, 0.05);
    }
    // D8: Gelenkmomente des Höhenruders mit eigener Wahl (hinge) im Vergleich und Quellenmarke am Servo; eigene Wahl gilt auch mit
    // „Rechner“ für elev. Vorgabe Formel, damit der Servo konservativ bleibt (Gegenprüfung: DATCOM gab 1,11 statt 2,37 kg·cm, 47 % der
    // Profiltheorie); gespeicherte Ergebnisse einer früheren Fassung (v 1) ohne eigene Wahl rechnen wie bisher (Gelenkmomente wie die
    // Höhenruderwirkung), mit Warnung in der Ansicht Ruder
    {
      const servo = (use, v) => { const C = mitWahl(std, use, v); return { use: C.ov.use, s: U.controlSurfaces(C, U.flightDynamics(C)).servo.find(x => x.name === 'Höhenruder') }; };
      const f0 = U.controlSurfaces(std.C0, U.flightDynamics(std.C0)).servo.find(x => x.name === 'Höhenruder');
      const a = servo({}), d = servo({ hinge: 'd' }), b = servo({ elev: 'f' }), c = servo({ elev: 'f', hinge: 'd' }), a1 = servo({}, 1), b1 = servo({ elev: 'f' }, 1);
      t('Gelenkmomente: eigene Wahl im Vergleich DATCOM ↔ Rechner (C_hδ, C_hα)', U.DCM_VERGLEICH.filter(e => e.use === 'hinge').map(e => e.k).join() === 'CHd,CHa' && 'hinge' in U.DCM_USE_STD);
      t('Gelenkmomente: eigene Wahl unabhängig von der Höhenruderwirkung, Servo mit Quelle',
        d.use.hinge === 'd' && d.s.src === 'd' && c.use.hinge === 'd' && c.s.src === 'd' && Math.abs(c.s.kgcm / d.s.kgcm - 1) < 1e-9 && b.use.hinge === 'f' && b.s.src === 'f', `${d.s.src} ${c.s.src} ${b.s.src}`);
      chk('DATCOM-Kern: Höhenruder-Servo mit DATCOM-Gelenkmomenten: Formelwert (kg·cm) dabei', d.s.kgcmAlt, f0.kgcm, 0.02);
      t('Gelenkmomente: Vorgabe Formel – ohne eigene Wahl Höhenruder-Servo nach der Profiltheorie', U.DCM_USE_STD.hinge === 'f' && a.use.hinge === 'f' && a.s.src === 'f' && U.dcmWahl({}, 2).hinge === 'f' && U.dcmWahl({ hinge: 'd' }, 2).hinge === 'd', `${a.use.hinge} ${a.s.src}`);
      chk('DATCOM-Kern: Höhenruder-Servo mit DATCOM-Vorrang ohne eigene Wahl / nach der Profiltheorie (konservativ)', a.s.kgcm / f0.kgcm, 1, 0.01);
      t('Gelenkmomente: Ergebnis einer früheren Fassung (v 1) ohne eigene Wahl wie die Höhenruderwirkung, Warnung in der Ansicht Ruder',
        a1.use.hinge === 'd' && a1.s.src === 'd' && a1.s.kgcm < a1.s.kgcmAlt && b1.use.hinge === 'f' && b1.s.src === 'f' && U.dcmWahl({}).hinge === 'd' &&
        /cs\.servo\.find\(s => s\.src === 'd' && fin\(s\.kgcmAlt\) && s\.kgcm < s\.kgcmAlt\)/.test(quelle('ui-views4.js')) && /nicht konservativ ausgelegt/.test(quelle('ui-views4.js')), `${a1.use.hinge} ${a1.s.src} ${b1.use.hinge}`);
      const v4 = quelle('ui-views4.js');
      t('Ansicht Ruder: Servo-Kennzahl, Gelenkmomente und Querruder-Unterschrift mit Quelle (nicht fest Profiltheorie bzw. Wirbelgitter)', !/'mit Faktor 1,5 auf das Gelenkmoment \(Profiltheorie, eher zu hoch\)'/.test(v4) && /svSrc\(s\)/.test(v4) && /a\.src\.ClDa === 'd' \? 'Digital DATCOM, ASYFLP'/.test(v4) && !/\(Wirbelgitter, Trefftz-Ebene\)\.<\/caption>/.test(v4));
    }
    // D10: Tooltip „Formel des Rechners“ bei C_Lα und C_mα zeigt die Formel am selben Schwerpunkt (früher den DATCOM-Wert), auch
    // wenn die übrigen Ableitungen bei der Formel bleiben
    {
      const d = std.fd.d, C = std.C;
      t('C_Lα und C_mα mit Vorrang: Formelwert ist die Formel (Neutralpunkt ohne DATCOM, gleicher Schwerpunkt)', d.src.CLa === 'd' && d.src.Cma === 'd' && Math.abs(d.alt.CLa - C.np.alt.CLa) < 1e-12 && Math.abs(d.alt.CLa / d.CLa - 1) > 0.05 && Math.abs(d.alt.Cma + C.np.alt.CLa * (C.np.alt.xnp - C.bal.xcg) / C.pf.mac) < 1e-12, `${d.alt.CLa} ${d.CLa}`);
      const sF = U.derivatives(mitWahl(std, { deriv: 'f' })).src || {};
      t('C_Lα und C_mα aus DATCOM auch mit „Rechner“ für die übrigen Ableitungen markiert', sF.CLa === 'd' && sF.Cma === 'd' && sF.Cmq === undefined);
    }
    // D15: Widerstand und c_A,max aus DATCOM (wählbar): Mindestfahrt mit Quelle und Formelwert, Widerstandsbalken benannt und markiert
    {
      const C = mitWahl(std, { drag: 'd', clmax: 'd' });
      t('c_A,max aus DATCOM: Mindestfahrt mit Quelle und Formelwert, ohne Wahl keine Quelle DATCOM', C.vsSrc === 'd' && C.vsAlt && Math.abs(C.vsAlt.CLmax / std.C0.CLmaxW - 1) < 0.02 && std.C.vsSrc === null && Number.isFinite(C.lvl.D.datcom), JSON.stringify(C.vsAlt));
      const v1 = quelle('ui-views.js');
      t('Ansicht Flugzeug: Balken „Flügel, Rumpf, Träger, Leitwerk (Digital DATCOM)“ mit Marke, c_W,p und c_W,i als nicht verwendet, Mindestfahrt mit Quelle', /datcom: 'Flügel, Rumpf, Träger, Leitwerk \(Digital DATCOM\)'/.test(v1) && /r\.tag \? ' ' \+ r\.tag/.test(quelle('ui-charts.js')) && /nicht verwendet: Widerstand aus DATCOM/.test(v1) && /C\.vsSrc === 'd'/.test(v1));
    }
    // Z9: Leser an allen 11 Sollausgaben der Beispielfälle (früher nur Beispiel 3, 5, 6, 7; ex1/9/10/11 ohne Sollausgabe)
    {
      const FX = path.join(__dirname, 'fixtures', 'datcom'), zer = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => {
        try { const e = U.dcmParse(fs.readFileSync(path.join(FX, `ex${n}.out`), 'latin1')); return { n, ende: e.seiten.some(s => s.art === 'ende'), stat: e.seiten.some(s => s.art === 'statisch') }; } catch (err) { return { n, err: err.code || err.message }; }
      });
      const schlecht = zer.filter(z => z.err || !z.ende || (z.n <= 9 && !z.stat)).map(z => `ex${z.n}${z.err ? ' ' + z.err : ''}`);
      t('Leser: alle 11 Sollausgaben zerlegt (Laufende erkannt, Beispiele 1 bis 9 mit Ergebnistabellen)', !schlecht.length, schlecht.join(', '));
    }
    // Teil 3, Rückschritt aus D1: c_A,max aus DATCOM ist der größte Tabellenwert; DATCOMs Maximum liegt meist bei α_A + 2…3°
    // (α_A = α₀,Flügel + c_a,max/c_lα). Mit Schritten von 1,5–2° dort war es zu klein (Standardentwurf 1,396, NACA 0012 1,104), mit
    // 1° wie mit der früheren festen Tabelle (1° von −4° bis 12°): 1,401 bzw. 1,125
    {
      const G = std.geo, w = G.fluegel, sw = G.sektion.w, iR = G.flug.iReise, aA = U.dcmNullauftrieb(w.profil) - w.iw - 0.4 * w.twist + sw.clmax[iR] / sw.clalpa[iR], tab = U.dcmAlphaTabelle(G);
      const ganz = []; for (let x = Math.ceil(aA + 1); x <= aA + 4; x++) ganz.push(x);
      t('α-Tabelle am Abriss in Schritten von 1° (ganze Grad von α_A + 1° bis α_A + 4°), höchstens 19 Werte', ganz.length >= 3 && ganz.every(x => tab.includes(x)) && tab.length <= 19, `α_A ${aA.toFixed(2)}: ${tab.join(' ')}`);
      chk('DATCOM-Kern: Standardentwurf: c_A,max aus DATCOM (frühere feste Tabelle 1,401)', std.k.CLmax, 1.401, 0.0015);
      const Cn = U.buildCase({ ...U.DEFAULT_PARAMS, airfoil: 'naca0012' }, D.map(c => ({ ...c }))), Gn = U.dcmGeoRechner(Cn), on = lauf(U.dcmLaeufe(Gn).find(l => l.key === 'voll'));
      const kn = U.dcmAuswerten(Gn, [on], { clReise: Cn.m * U.G / (0.5 * Cn.rho * Cn.P.v ** 2 * Gn.ref.S), at: '' }).kenn.voll[Gn.flug.iReise];
      chk('DATCOM-Kern: NACA 0012: c_A,max aus DATCOM (frühere feste Tabelle 1,125)', kn.CLmax, 1.125, 0.003);
    }
    // Teil 3, Rückschritt aus D6: fehlt der Lauf „gondel“, bleiben C_nβ und C_Yβ aus „voll“ zum Nachsehen, und C_nr rechnet mit der
    // Formel (starr, ohne Antrieb) auf den Schwerpunkt um – früher mit C_nβ = C_Yβ = 0
    {
      const u0 = U.dcmUmBezug({ Cnr: -0.03 }, 0.1, 0.3, 5, { Cnb: 0.05, CYb: -0.2 });
      chk('DATCOM-Kern: C_nr ohne DATCOM-C_nβ und -C_Yβ mit Ersatzwerten umgerechnet', u0.Cnr, -0.03 + 2 * 0.02 * 0.05 + 2 * 0.02 * 0.02 * -0.2, 1e-12);
      const rG = U.dcmAuswerten(std.geo, std.outs.filter(o => o.key !== 'gondel'), { clReise: std.C0.m * U.G / (0.5 * std.C0.rho * std.P.v ** 2 * std.geo.ref.S), at: '' }), kG = rG.kenn.voll[rG.ref.iReise];
      t('Lauf „gondel“ fehlt: C_nβ und C_Yβ aus „voll“ gesichert und nicht verwendet, Hinweis mit den Werten', !Number.isFinite(kG.Cnb) && !Number.isFinite(kG.CYb) && kG.Cnb_traeger === std.k.Cnb_traeger && kG.CYb_traeger === std.k.CYb_traeger && rG.hinweise.some(h => /„gondel“ fehlt.*je rad.*Umrechnung von C_nr/.test(h)));
      // Hauptrechnung: Schwerpunkt der DATCOM-Rechnung 5 cm weiter hinten – C_nr ändert sich um 2·Δd_b·C_nβ + Δd_b·C_Yr + 2·Δ(d_b²)·C_Yβ
      // der Formel (seit Schlussprüfung 2, DK4, mit dem Term d_b·C_Yr; vorher fehlte er im Code und in dieser Prüfung)
      const mitG = dx => U.buildCase(std.P, D.map(c => ({ ...c })), undefined, U.dcmOverride({ v: 1, modus: 'rechner', geo: std.geo, res: { ...rG, ref: { ...rG.ref, xcg: rG.ref.xcg + dx } }, use: {}, on: true, fp: U.dcmFingerabdruck(std.P, 'rechner'), rev: 1, at: '' }));
      const Cg0 = mitG(0), Cg5 = mitG(0.05), st5 = U.dcmFormelStarr(Cg5).d, db0 = U.dcmDxS(Cg0) / Cg0.pf.b, db5 = U.dcmDxS(Cg5) / Cg5.pf.b;
      chk('DATCOM-Kern: ohne „gondel“, Schwerpunkt 5 cm versetzt: ΔC_nr / (2·Δd_b·C_nβ + Δd_b·C_Yr + 2·Δ(d_b²)·C_Yβ der Formel)', (U.flightDynamics(Cg5).d.Cnr - U.flightDynamics(Cg0).d.Cnr) / (2 * (db5 - db0) * st5.Cnb + (db5 - db0) * st5.CYr + 2 * (db5 * db5 - db0 * db0) * st5.CYb), 1, 0.01);
    }
    // Teil 3, Rückschritt aus D7: ältere Ergebnisse enthalten den Lauf „knick“, den dcmLaeufe nicht mehr erzeugt – Knopf „Eingabe“ nur für
    // Läufe, die aus der gespeicherten Geometrie noch entstehen (früher tat der Knopf stillschweigend nichts)
    {
      const ui = quelle('ui-datcom.js'), f = ui.slice(ui.indexOf('function dcRenderLaeufe'), ui.indexOf('/* ---------- Bedienung'));
      t('Läufe: Knopf „Eingabe“ nur für Läufe, die dcmLaeufe aus der Geometrie erzeugt, sonst ein Hinweis', /bekannt = new Set\(dcmLaeufe\(d\.geo\)\.map\(l => l\.key\)\)/.test(f) && /bekannt\.has\(key\) \? `<button[^`]*data-dcin/.test(f) && /Lauf wird nicht mehr gerechnet/.test(f) && !U.dcmLaeufe(std.geo).some(l => l.key === 'knick'));
    }
    // Teil 3, Empfehlung zu D3: liegt der Reise-Auftrieb über DATCOMs C_A,max, wäre DATCOMs Flügel bei α = 0 schon abgerissen (v = 7 m/s:
    // C_Lα −8,5/rad, x_N 0,09 m) – C_Lα, C_mα, Neutralpunkt, Abwind und Ableitungen aus „voll“ gehen dann nicht in den Vorrang
    {
      const vo = std.outs.find(o => o.key === 'voll'), r10 = U.dcmAuswerten(std.geo, [vo], { clReise: 10 * std.C0.m * U.G / (0.5 * std.C0.rho * std.P.v ** 2 * std.geo.ref.S), at: '' }), k10 = r10.kenn.voll[r10.ref.iReise];
      const C10 = U.buildCase(std.P, D.map(c => ({ ...c })), undefined, U.dcmOverride({ v: 1, modus: 'rechner', geo: std.geo, res: r10, use: {}, on: true, fp: U.dcmFingerabdruck(std.P, 'rechner'), rev: 1, at: '' })), fd10 = U.flightDynamics(C10);
      t('Reise-Auftrieb über DATCOMs C_A,max: C_Lα, Neutralpunkt, Abwind und Ableitungen aus den Formeln, c_A,max bleibt', ['CLa', 'Cma', 'xN', 'dEpsDa', 'Cmq', 'Clp', 'Cnb', 'Cnr'].every(n => !Number.isFinite(k10[n])) && Number.isFinite(k10.CLmax) && !!C10.ov && !C10.np.src.xnp && !C10.np.src.CLa && !C10.np.src.deda && !Object.values(fd10.d.src || {}).includes('d') && r10.hinweise.some(h => /nicht verwendet; es gelten die Formeln/.test(h)));
    }
    // Rechner-Weg: Segler und Doppelträger mit iGondel = −1, damit nie die Schätzung aus den Stationen greift (Gegenprüfung D6)
    t('Rechner: Segler und Doppelträger ohne Gondelende (iGondel −1), Gondel mit Träger mit Gondelende', ['glider', 'twin'].every(f => U.dcmGeoRechner(U.buildCase({ ...U.DEFAULT_PARAMS, fusType: f }, D.map(c => ({ ...c })))).rumpf.iGondel === -1) && std.geo.rumpf.iGondel > 0);
  }
}
// DATCOM mit CATIA-Geometrie: Beiwerte auf die Bezugsgrößen des Rechners umrechnen (gleiche Kräfte und Momente)
{
  const pf = { S: 1.5, mac: 0.28, b: 5.5 }, fS = 1.1, fc = 1.05, fb = 1.02;
  const ov = { k: { CLa: 6, Cmq: -20, Clp: -0.5, Cnb: 0.04, xN: 0.7, polare: { c0: 0.02, c1: 0, c2: 0.02, gueltigCL: [0.1, 1.2] } }, ref: { S: 1.5 * fS, cbar: 0.28 * fc, b: 5.5 * fb, xMac: 0.5, xcg: 0.6 },
    ruder: { hoehenruder: { CLd: 0.1, Cmd: -0.7, CHa: 0.04, CHd: -0.5 } }, polar: { tab: [[[0, 0.5, 0.03, 0.01]]] } };
  const a = U.dcmAufBezug(ov, pf);
  chk('DATCOM-Bezug: C_Lα mit S_CATIA/S', a.k.CLa, 6 * fS, 1e-9);
  chk('DATCOM-Bezug: C_mq mit S·c̄²', a.k.Cmq, -20 * fS * fc * fc, 1e-9);
  chk('DATCOM-Bezug: C_lp mit S·b², C_nβ mit S·b', a.k.Clp / a.k.Cnb, (-0.5 * fS * fb * fb) / (0.04 * fS * fb), 1e-9);
  chk('DATCOM-Bezug: C_mδ mit S·c̄, Gelenkmoment gleich', a.ruder.hoehenruder.Cmd / a.ruder.hoehenruder.CHa, -0.7 * fS * fc / 0.04, 1e-9);
  chk('DATCOM-Bezug: Polare gleicher Widerstand bei gleichem Auftrieb', a.k.polare.c0 + a.k.polare.c2 * (0.5 * fS) ** 2, fS * (0.02 + 0.02 * 0.25), 1e-9);
  chk('DATCOM-Bezug: Tabelle C_L, C_D, C_m', a.polar.tab[0][0][3] / a.polar.tab[0][0][1], 0.01 * fS * fc / (0.5 * fS), 1e-9);
  chk('DATCOM-Bezug: gleiche Bezugsgrößen → unverändert', U.dcmAufBezug({ ...ov, ref: { ...ov.ref, S: 1.5, cbar: 0.28, b: 5.5 } }, pf).k === ov.k ? 1 : 0, 1, 0);
}
// Schlussprüfung Gruppe C: CATIA-Import (STEP) bis DATCOM – Rollenwechsel (S1), Höhenruder-Aussparung (S2/D9), mehrere
// Seitenleitwerke (S3), Teile neben der Mittelebene (S4), Rumpfachse (S5), Meldungen des STEP-Lesers (S6), Rollen beim
// Ausmessen (S7), Abmessungen der Teile (S8), Hinweistexte (S9/D11, S10). Ohne CAD-Dateien des Nutzers: künstliche
// Messergebnisse („ext“ wie aus dcmStepGeometrie), Punktwolken und eine kleine STEP-Datei (Halbkugel); die Prüfung an den
// CATIA-Modellen v1–v4 macht step_pruefen.cjs im Projektordner (werkzeuge/datcom/, nicht in diesem Repository; die Modelle sind
// nicht öffentlich).
{
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} CATIA-Weg: ${name}${!cond && info ? ' – ' + info : ''}`); };
  const P = { ...U.DEFAULT_PARAMS }, comps = U.DEFAULT_COMPS.map(c => ({ ...c })), C0 = U.buildCase(P, comps), R = U.dcmGeoRechner(C0);
  const pf = C0.pf, g = C0.bal.g, tg = C0.tail, hb = pf.b / 2, iw = U.cadIncidence(C0), nP = R.rumpf.x.filter(x => x <= g.fus.L + 1e-9).length;
  // künstliches Messergebnis mit der Geometrie des Standardentwurfs (Trapez innen und außen, Leitwerk nach Bedarf)
  const pan = (sIn, sOut, cIn, cOut, iIn, iOut) => ({ sIn, sOut, cIn, cOut, pfeilVK: 0, pfeilT4: 0, vform: 0, iIn, iOut, flaeche: (cIn + cOut) / 2 * (sOut - sIn) });
  const fluegel = (panels, twist) => ({ senkrecht: false, b: pf.b, s: hb, S: pf.S, mac: pf.mac, xMac: g.xmac, zMac: 0, sMac: 0, cr: pf.cr, ct: pf.ct, xLE0: R.fluegel.xLE0, zLE0: R.fluegel.zLE0,
    iw, twist, se: R.fluegel.sse, sWurzel: 0, knicke: panels.slice(0, -1).map(p => p.sOut), haelften: 2, asym: null, profile: [], hinweise: [], panels });
  const yk = pf.e * hb, fl1 = fluegel([pan(0, yk, pf.cr, pf.cr, iw, iw), pan(yk, hb, pf.cr, pf.ct, iw, iw - 1.5)], -1.5);
  const rumpf = n => ({ st: R.rumpf.x.slice(0, n).map((x, i) => ({ x, S: R.rumpf.S[i], P: R.rumpf.P[i], R: R.rumpf.R[i], zu: R.rumpf.R[i], zl: -R.rumpf.R[i] })) });
  const s = tg.bh / 2, hlwC = { s, se: s, cr: tg.ch, ct: tg.ch, xLE0: g.xhLE, zLE0: g.zH, iw: R.hlw.ih, sWurzel: 0, hinweise: [], panels: [pan(0, s, tg.ch, tg.ch, R.hlw.ih, R.hlw.ih)] };
  // S1: ein Teil, das nur wegen seines Namens auf „Sonstiges“ steht, folgt der gewählten Rolle mit allen Körpern; Anbauteile
  // bleiben draußen; unverändert vorgeschlagene Teile behalten die Klassen ihrer Körper
  {
    const B = (key, name) => ({ key, name, faceIds: [1] });
    const asm = { instances: [{ key: 'i0', name: 'X_10_FLUEGEL_SOLAR', bodies: [B('b0', 'Haut'), B('b1', 'Staurohr')] }, { key: 'i1', name: 'X_30_RUMPF_AKKU', bodies: [B('b2', 'Schale')] },
      { key: 'i2', name: 'X_20_HOEHENLEITWERK', bodies: [B('b3', 'Flosse'), B('b4', 'Ruderhorn')] }, { key: 'i3', name: 'Baugruppe_7', bodies: [B('b5', 'Seitenflosse'), B('b6', 'Servo')] },
      { key: 'i4', name: 'X_11_FLUEGEL', bodies: [B('b7', 'Schale'), B('b8', 'Pitot')] }, { key: 'i5', name: 'X_31_RUMPF', bodies: [B('b9', 'Schale'), B('b10', 'Kufe')] }] };
    const m = { asm, zu: U.stpClassify(asm, null) }, vor = asm.instances.map(i => m.zu.instances[i.key]);
    const kl = (zu, i, b) => U.stpClassOf(zu, asm.instances[i], b);
    const z1 = U.dcmStepZuordnung(m, ['wing', 'fuselage', 'htail', 'htail', 'wing', 'fuselage']), z0 = U.dcmStepZuordnung(m, vor), z2 = U.dcmStepZuordnung(m, vor.map(() => 'other'));
    t('S1 Vorschlag nach Namen: „…FLUEGEL_SOLAR“ und „…RUMPF_AKKU“ auf Sonstiges', vor.join() === 'other,other,htail,vtail,wing,fuselage', vor.join());
    t('S1 auf Flügel bzw. Rumpf gestellt: alle Körper folgen, das Staurohr bleibt draußen', kl(z1, 0, 'b0') === 'wing' && kl(z1, 0, 'b1') === 'other' && kl(z1, 1, 'b2') === 'fuselage');
    t('S1 Teil ohne eindeutigen Namen umgestellt: das ganze Teil folgt', kl(z1, 3, 'b5') === 'htail' && kl(z1, 3, 'b6') === 'htail');
    t('S1 unverändert vorgeschlagen: Körperklassen bleiben (Ruderhorn, Servo draußen)', kl(z0, 2, 'b3') === 'htail' && kl(z0, 2, 'b4') === 'other' && kl(z0, 3, 'b5') === 'vtail' && kl(z0, 3, 'b6') === 'other' && kl(z0, 0, 'b0') === 'other');
    t('S1 alles auf Sonstiges', asm.instances.every((inst, i) => inst.bodies.every(b => kl(z2, i, b.key) === 'other')));
    // jede vorgeschlagene Rolle (Flügel, Rumpf, Höhen-, Seitenleitwerk, Sonstiges) einzeln auf jede andere, dazu mehrere Teile
    // zugleich: ein umgestelltes Teil folgt mit allen Körpern, nur die Anbauteile (Staurohr, Ruderhorn, Pitot, Kufe) bleiben
    // draußen; die übrigen Teile behalten ihre Körperklassen
    const ROL = ['wing', 'fuselage', 'htail', 'vtail', 'other'], anbau = /^(Staurohr|Ruderhorn|Pitot|Kufe)$/;
    const faelle = [];
    vor.forEach((v, i) => { for (const r of ROL) if (r !== v) faelle.push(vor.map((q, k) => (k === i ? r : q))); });
    for (let k = 0; k < 5; k++) faelle.push(vor.map((q, i) => ROL[(i + k) % 5]));
    let nK = 0, falsch = 0;
    for (const rr of faelle) {
      const z = U.dcmStepZuordnung(m, rr);
      asm.instances.forEach((inst, i) => inst.bodies.forEach(b => {
        const soll = rr[i] === vor[i] ? kl(m.zu, i, b.key) : (rr[i] !== 'other' && anbau.test(b.name) ? 'other' : rr[i]);
        nK++; if (kl(z, i, b.key) !== soll) falsch++;
      }));
    }
    t(`S1 jede vorgeschlagene Rolle auf jede andere, auch mehrere zugleich (${faelle.length} Wechsel, ${nK} Körper)`, falsch === 0, `${falsch} Körper falsch`);
  }
  // S2/D9: Höhenruder im CATIA-Weg mit derselben Aussparung y_A wie im Rechner-Weg (Leitwerk aus dem Rechner: identisch;
  // Leitwerk aus CATIA: SPANFI = max(y_A, s − s_e); Doppelträger: SPANFI 0, SPANFO = s − y_A)
  {
    const gl = (a, b) => ['spanfi', 'spanfo', 'chrdfi', 'chrdfo', 'tc', 'cb'].every(k => Math.abs(a[k] - b[k]) < 1e-12);
    const gR = U.dcmGeoStep({ fluegel: fl1, rumpf: rumpf(R.rumpf.x.length), hlw: null, slw: null }, C0), gC = U.dcmGeoStep({ fluegel: fl1, rumpf: rumpf(R.rumpf.x.length), hlw: hlwC, slw: null }, C0);
    const yA = U.ctrlCuts(C0).yC;
    t('S2 Leitwerk aus dem Rechner: Höhenruder wie im Rechner-Weg', gl(gR.hoehenruder, R.hoehenruder), JSON.stringify([gR.hoehenruder.spanfi, R.hoehenruder.spanfi]));
    chk('CATIA-Weg: S2 Leitwerk aus CATIA, SPANFI = y_A (m)', gC.hoehenruder.spanfi, yA, 1e-9);
    t('S2 Leitwerk aus CATIA: wie im Rechner-Weg (gleiches Leitwerk)', gl(gC.hoehenruder, R.hoehenruder));
    const Ct = U.buildCase({ ...P, fusType: 'twin', motorPos: 'nose' }, comps), Rt = U.dcmGeoRechner(Ct), gT = U.dcmGeoStep({ fluegel: fl1, rumpf: rumpf(nP), hlw: hlwC, slw: null }, Ct);
    t('S2 Doppelträger: SPANFI 0, SPANFO = s − y_A wie im Rechner-Weg', gT.hoehenruder.spanfi === 0 && Math.abs(gT.hoehenruder.spanfo - (s - U.ctrlCuts(Ct).yC)) < 1e-12 && Math.abs(gT.hoehenruder.spanfo - Rt.hoehenruder.spanfo) < 1e-12, `${gT.hoehenruder.spanfo} / ${Rt.hoehenruder.spanfo}`);
  }
  // S3: zwei Seitenleitwerke im Modell (ausgemessen eines): Ersatzleitwerk mit Gesamtfläche und gleicher Streckung, Endleiste der
  // Wurzel fest, mittlere Tiefe (MAC) in derselben Höhe – dieselbe Regel wie im Rechner-Weg beim Doppelträger (D5)
  {
    const v1 = { s: 0.4, se: 0.4, cr: 0.3, ct: 0.2, xLE0: 2.0, zLE0: 0.1, iw: 0, sWurzel: 0.1, hinweise: [], panels: [{ ...pan(0.1, 0.5, 0.3, 0.2, 0, 0), pfeilVK: 20 }] };
    t('S3 dcmStepFlaeche gibt die Zahl der Seitenleitwerke weiter', U.dcmStepFlaeche({ vertical: true, halves: [{ sRoot: 0.1, panels: [], breaks: [] }], area: 0.1, span: 0.4, mac: 0.25, xLEmac: 2, sMac: 0.3, rootChord: 0.3, tipChord: 0.2, rootLE: [2, 0], rootInc: 0, twist: 0, semiSpanExposed: 0.4, count: 2 }).anzahl === 2);
    const e = { fluegel: fl1, rumpf: rumpf(R.rumpf.x.length), hlw: null }, g1 = U.dcmGeoStep({ ...e, slw: { ...v1, anzahl: 1 } }, C0), g2 = U.dcmGeoStep({ ...e, slw: { ...v1, anzahl: 2 } }, C0);
    const A = q => q.s * (q.cr + q.ct) / 2, zMac = q => q.zLE0 + q.s * (1 + 2 * q.ct / q.cr) / (3 * (1 + q.ct / q.cr));
    chk('CATIA-Weg: S3 Fläche des Ersatzleitwerks / 2 Seitenleitwerke', A(g2.slw) / (2 * A(g1.slw)), 1, 1e-12);
    chk('CATIA-Weg: S3 Streckung des Ersatzleitwerks / eines', (g2.slw.s ** 2 / A(g2.slw)) / (g1.slw.s ** 2 / A(g1.slw)), 1, 1e-12);
    t('S3 Wurzel-Endleiste und Pfeilung bleiben, Zahl und Hinweis', Math.abs((g2.slw.xLE0 + g2.slw.cr) - (g1.slw.xLE0 + g1.slw.cr)) < 1e-12 && g2.slw.pfeilVK === g1.slw.pfeilVK && g2.slw.n === 2 && g2.hinweise.some(h => /2 Seitenleitwerke im CATIA-Modell/.test(h)));
    chk('CATIA-Weg: S3 Höhe der MAC: Ersatzleitwerk − eine Flosse (mm + 100)', 100 + 1000 * (zMac(g2.slw) - zMac(g1.slw)), 100, 1e-12);
    // dasselbe Doppelträger-Leitwerk über beide Wege: eine Flosse wie im Rechner (tailGeom), im CATIA-Modell zweimal
    const Ct = U.buildCase({ ...P, fusType: 'twin', motorPos: 'nose' }, comps), Rt = U.dcmGeoRechner(Ct), tt = Ct.tail, gt = Ct.bal.g;
    const vt = { s: tt.bv, se: tt.bv, cr: tt.cvR, ct: tt.cvT, xLE0: gt.xvTE - tt.cvR, zLE0: gt.zV0, iw: 0, sWurzel: 0, hinweise: [], panels: [{ ...pan(0, tt.bv, tt.cvR, tt.cvT, 0, 0), pfeilVK: Rt.slw.pfeilVK }], anzahl: 2 };
    const gV = U.dcmGeoStep({ fluegel: fl1, rumpf: { ...rumpf(R.rumpf.x.length), achseZ: 0 }, hlw: null, slw: vt }, Ct), ks = ['cr', 'ct', 's', 'se', 'pfeilVK', 'xLE0', 'zLE0', 'n'];
    t('S3 Doppelträger: Ersatzleitwerk im CATIA-Weg gleich dem Rechner-Weg (Tiefen, Höhe, Pfeilung, Lage)', tt.nFin === 2 && ks.every(k => Math.abs(gV.slw[k] - Rt.slw[k]) < 1e-12), ks.map(k => `${k} ${gV.slw[k]} / ${Rt.slw[k]}`).join(', '));
  }
  // S4: zwei Träger neben der Mittelebene (y = ±0,5 m) als „Rumpf“: gerechnet wird nur die Gondel (Punktwolken mit Normalen)
  {
    const pts = [], nrm = [], ring = (x0, x1, yc, r, nU) => { for (let x = x0; x <= x1 + 1e-9; x += 0.005) for (let k = 0; k < nU; k++) { const a = 2 * Math.PI * (k + 0.5 * ((x / 0.005) % 2)) / nU; pts.push(x, yc + r * Math.cos(a), r * Math.sin(a)); nrm.push(0, Math.cos(a), Math.sin(a)); } };
    ring(0, 1.3, 0, 0.08, 64); const nG = pts.length / 3; ring(0.8, 2.4, 0.5, 0.015, 24); ring(0.8, 2.4, -0.5, 0.015, 24);
    const n = pts.length / 3, inst = (k, a, b) => ({ key: 'i' + k, name: 'T' + k, xyz: Float32Array.from(pts.slice(3 * a, 3 * b)), nrm: Float32Array.from(nrm.slice(3 * a, 3 * b)), kind: new Uint8Array(b - a), n: b - a, bodies: [{ key: 'b' + k, name: 'B' + k, cls: 'fuselage', start: 0, end: b - a }] });
    const smp = { instances: [inst(0, 0, nG), inst(1, nG, n)] }, asg = { instances: { i0: 'fuselage', i1: 'fuselage' }, bodies: {} };
    const G = U.stpGather(smp, asg, 'fuselage'), Gm = U.stpCentralPart(G), G0 = U.stpGather({ instances: [smp.instances[0]] }, asg, 'fuselage');
    t('S4 stpCentralPart: zwei seitliche Teile bei y ≈ ±500 mm erkannt, Gondel bleibt ganz', Gm.side && Gm.side.length === 2 && Math.abs(Gm.side[0].y + 0.5) < 0.003 && Math.abs(Gm.side[1].y - 0.5) < 0.003 && Gm.n === nG, JSON.stringify(Gm.side));
    t('S4 stpCentralPart: ohne seitliche Teile unverändert', U.stpCentralPart(G0) === G0);
    const fu = U.stpFuselage(smp, asg, {}), fuAlt = U.stpFuselage(smp, asg, { keepSides: true });
    chk('CATIA-Weg: S4 Rumpfbreite = Gondel (m)', fu.maxWidth, 0.16, 0.005);
    chk('CATIA-Weg: S4 Rumpflänge = Gondel (m)', fu.length, 1.3, 0.005);
    t('S4 bisher (alle Punkte) über 1 m breit', fuAlt.maxWidth > 1);
    const gS = U.dcmGeoStep({ fluegel: fl1, rumpf: { ...rumpf(nP - 1), achseZ: 0 }, hlw: null, slw: null, seiten: Gm.side.map(q => ({ y: q.y, x0: q.x0, x1: q.x1 })) }, C0);
    t('S4 Hinweis, kein Träger aus dem Rechner angehängt', gS.hinweise.some(h => /Teile neben der Mittelebene/.test(h)) && !gS.hinweise.some(h => /angehängt/.test(h)));
  }
  // S5: Rumpfachse als Median der Mitten über die Schnitte mit mindestens 98 % der größten halben Breite – nicht die eine
  // dickste Stelle und nicht nach der Fläche: der Trägerbuckel oben auf der Gondel vergrößert die Fläche, aber nicht die Breite
  {
    const k = (x, S, R, zu, zl) => ({ x, S, P: 0.5, R, zu, zl });
    const st = [k(0, 0.001, 0.018, 0.018, -0.018), k(0.3, 0.0201, 0.08, 0.08, -0.08), k(0.5, 0.0201, 0.08, 0.08, -0.08), k(0.8, 0.0201, 0.08, 0.08, -0.08), k(0.944, 0.02047, 0.08, 0.0954, -0.08), k(1.3, 0.001, 0.018, 0.018, -0.018)];
    chk('CATIA-Weg: S5 Rumpfachse mit Trägerbuckel (mm + 100)', 100 + 1000 * U.dcmGeoStep({ fluegel: fl1, rumpf: { st }, hlw: null, slw: null }, C0).ursprung.z, 100, 1e-12);
    chk('CATIA-Weg: S5 Rumpfachse aus dcmStepRumpf (achseZ)', U.dcmGeoStep({ fluegel: fl1, rumpf: { st, achseZ: 0.002 }, hlw: null, slw: null }, C0).ursprung.z, 0.002, 1e-12);
    const r = { datcom: [0, 1, 2].map(i => ({ x: i, area: 0.02, perimeter: 0.5, halfWidth: 0.08, zTop: 0.08, zBottom: -0.08 })), maxArea: 0.02047, stations: st.map(q => ({ area: q.S, halfWidth: q.R, zTop: q.zu, zBottom: q.zl })) };
    chk('CATIA-Weg: S5 dcmStepRumpf achseZ (mm + 100)', 100 + 1000 * U.dcmStepRumpf(r).achseZ, 100, 1e-12);
    // Buckel mit mehr als 2 % Zusatzfläche (S = 0,0207 bei x = 0,944): nach der Fläche gewählt bliebe nur er (Achse 7,7 mm)
    const stB = st.map(q => (q.x === 0.944 ? { ...q, S: 0.0207 } : q));
    chk('CATIA-Weg: S5 Rumpfachse mit 3 % größerem Trägerbuckel (mm + 100)', 100 + 1000 * U.dcmGeoStep({ fluegel: fl1, rumpf: { st: stB }, hlw: null, slw: null }, C0).ursprung.z, 100, 1e-12);
    // dichte Schnitte wie aus stpFuselage: Gondel (alle 20 mm) und Trägeransatz wie bei v1 (Mitte 2,2 … 11,5 mm über der Achse),
    // Zusatzfläche des Buckels 1,6-fach bzw. Gondel klein (0,0128 m² wie v4): nach der Fläche gewählt 5,9 mm
    const dicht = (Sg, f) => {
      const rg = Math.sqrt(Sg / Math.PI), sv = [];
      for (let x = 0.341; x < 0.81; x += 0.0202) sv.push({ x, area: Sg, halfWidth: rg, zTop: rg, zBottom: -rg });
      for (const [x, q, z] of [[0.824, 0.9855, 2.2], [0.844, 0.9876, 3.1], [0.864, 0.9901, 4.0], [0.884, 0.9926, 5.0], [0.904, 0.9953, 5.9], [0.924, 0.998, 6.8], [0.944, 1, 7.7], [0.964, 0.9952, 8.8], [0.984, 0.9816, 10.1], [1.004, 0.9593, 11.5]])
        sv.push({ x, area: Sg + Math.max(0, q * 0.02047 - 0.020106) * f, halfWidth: rg, zTop: rg + 0.002 * z, zBottom: -rg });
      return { datcom: sv.slice(0, 3).map(s => ({ ...s, perimeter: 0.5 })), maxArea: Math.max(...sv.map(s => s.area)), stations: sv };
    };
    chk('CATIA-Weg: S5 achseZ, Gondel 0,0201 m², Trägerbuckel 1,6-fach (mm + 100)', 100 + 1000 * U.dcmStepRumpf(dicht(0.020106, 1.6)).achseZ, 100, 1e-12);
    chk('CATIA-Weg: S5 achseZ, Gondel 0,0128 m², Trägerbuckel wie v1 (mm + 100)', 100 + 1000 * U.dcmStepRumpf(dicht(0.0128, 1)).achseZ, 100, 1e-12);
  }
  // S6: Meldungen des STEP-Lesers (unvollständige Datei bricht ab, fehlende Lagen, Fehlflächen, Fehler beim Ausmessen)
  {
    const M1 = U.dcmStepMeldungen({ vollstaendig: false, flaechen: 10, ohneLage: 7, nWarnungen: 8, warnungen: ['Datei unvollständig: „END-ISO-10303-21;“ fehlt (abgeschnitten?) – Teile oder Baugruppe können fehlen'] }, null);
    t('S6 unvollständige Datei: Abbruch, fehlende Lagen gezählt, nichts doppelt', M1.length === 2 && M1[0].art === 'crit' && M1[0].abbruch && /7 Teil/.test(M1[1].text) && M1[1].art === 'warn', JSON.stringify(M1));
    const M2 = U.dcmStepMeldungen({ vollstaendig: true, flaechen: 500, ohneLage: 0, nWarnungen: 0, warnungen: [] }, { fehlflaechen: 3, fehler: { wing: 'Test' } });
    t('S6 Fehlflächen und Fehler beim Ausmessen werden gemeldet', M2.length === 2 && /3 Fläche/.test(M2[0].text) && M2[1].art === 'crit' && /Flügel nicht ausgemessen.*Test/.test(M2[1].text) && !M2.some(x => x.abbruch), JSON.stringify(M2));
    t('S6 ohne Auffälligkeiten keine Meldung', U.dcmStepMeldungen({ vollstaendig: true, flaechen: 500, ohneLage: 0, nWarnungen: 0, warnungen: [] }, { fehlflaechen: 0, fehler: {} }).length === 0);
  }
  // S7: die ausgemessene Geometrie gilt nur für die Rollen, mit denen gemessen wurde
  t('S7 Geometrie passt nur zu denselben Rollen', U.dcmStepPasst({ rollen: ['wing', 'other'] }, [{ rolle: 'wing' }, { rolle: 'other' }]) && !U.dcmStepPasst({ rollen: ['wing', 'other'] }, [{ rolle: 'wing' }, { rolle: 'htail' }]) &&
    !U.dcmStepPasst({ rollen: ['wing'] }, [{ rolle: 'wing' }, { rolle: 'other' }]) && !U.dcmStepPasst(null, [{ rolle: 'wing' }]) && !U.dcmStepPasst({}, []));
  // S8: Abmessungen der Teile aus der Abtastung – Halbkugel R 50 mm, deren Rand nur der Äquatorkreis ist (Kantenquader: Höhe 0)
  {
    const z = ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('kugel.stp','2026-12-06T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));", "ENDSEC;", "DATA;",
      "#1=APPLICATION_CONTEXT('');", "#2=MECHANICAL_CONTEXT('',#1,'mechanical');", "#3=DESIGN_CONTEXT('',#1,'design');", "#4=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));",
      "#5=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));", "#6=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#4,#5))REPRESENTATION_CONTEXT('',''));",
      "#7=CARTESIAN_POINT('',(0.,0.,0.));", "#8=DIRECTION('',(0.,0.,1.));", "#9=DIRECTION('',(1.,0.,0.));", "#10=AXIS2_PLACEMENT_3D('',#7,#8,#9);",
      "#11=SPHERICAL_SURFACE('',#10,50.);", "#12=VERTEX_POINT('',#13);", "#13=CARTESIAN_POINT('',(50.,0.,0.));", "#14=CIRCLE('',#10,50.);", "#15=EDGE_CURVE('',#12,#12,#14,.T.);",
      "#16=ADVANCED_FACE('',(#17),#11,.T.);", "#17=FACE_OUTER_BOUND('',#18,.T.);", "#18=EDGE_LOOP('',(#19));", "#19=ORIENTED_EDGE('',*,*,#15,.T.);",
      "#20=PRODUCT('KUGEL','KUGEL','',(#2));", "#21=PRODUCT_DEFINITION_FORMATION('','',#20);", "#22=PRODUCT_DEFINITION('','',#21,#3);", "#23=PRODUCT_DEFINITION_SHAPE('','',#22);",
      "#24=SHAPE_REPRESENTATION('',(#10),#6);", "#25=SHAPE_DEFINITION_REPRESENTATION(#23,#24);", "#26=MANIFOLD_SURFACE_SHAPE_REPRESENTATION('',(#27,#10),#6);",
      "#27=SHELL_BASED_SURFACE_MODEL('',(#28));", "#28=OPEN_SHELL('',(#16));", "#29=SHAPE_REPRESENTATION_RELATIONSHIP('','',#24,#26);", "ENDSEC;", "END-ISO-10303-21;"];
    const r = U.dcmStepLesen(z.join('\n'), 'kugel.stp'), b = r.teile[0].bbox;
    chk('CATIA-Weg: S8 Halbkugel R 50: Höhe in der Teiletabelle (mm)', 1000 * (b[5] - b[2]), 50, 0.005);
    chk('CATIA-Weg: S8 Halbkugel R 50: Breite in der Teiletabelle (mm)', 1000 * (b[4] - b[1]), 100, 0.005);
    t('S8 genau (nicht aus den Kantenecken), vollständige Datei', r.teile[0].bboxCa === false && r.info.vollstaendig === true && !U.dcmStepMeldungen(r.info, null).length);
    const rk = U.dcmStepLesen(z.slice(0, -1).join('\n'), 'kugel_abgeschnitten.stp');
    t('S6 abgeschnittene STEP-Datei: Abbruch gemeldet', rk.info.vollstaendig === false && U.dcmStepMeldungen(rk.info, null).some(x => x.abbruch));
  }
  // S9/D11: Hinweistexte – Durchmesser des angehängten Trägers von den angehängten Stationen, gerundete Null ohne Vorzeichen
  {
    t('S9 dcmTxtZahl: −0,275 → „0“, −0,0004 → „0,000“, −1,5 → „−1,5“', U.dcmTxtZahl(-0.275, 0) === '0' && U.dcmTxtZahl(-0.0004, 3) === '0,000' && U.dcmTxtZahl(-1.5, 1) === '−1,5' && U.dcmTxtZahl(NaN, 1) === '–');
    const gA = U.dcmGeoStep({ fluegel: fl1, rumpf: rumpf(nP - 1), hlw: null, slw: null }, C0), h = gA.hinweise.find(x => /angehängt/.test(x)) || '';
    t(`S9 angehängter Leitwerksträger mit Ø ${U.dcmTxtZahl(P.boomD * 1000, 0)} mm (CATIA-Rumpf endet vor dem Rechner-Rumpf)`, h.includes(`Ø ${U.dcmTxtZahl(P.boomD * 1000, 0)} mm`), h);
  }
  // S10: Knick und ungleich verteilte Verwindung werden auch im CATIA-Weg genannt
  {
    const gK = U.dcmGeoStep({ fluegel: fl1, rumpf: rumpf(R.rumpf.x.length), hlw: null, slw: null }, C0);
    const gL = U.dcmGeoStep({ fluegel: fluegel([pan(0, hb, pf.cr, pf.ct, iw, iw - 1.5)], -1.5), rumpf: rumpf(R.rumpf.x.length), hlw: null, slw: null }, C0);
    t('S10 Knickflügel: Hinweis auf das gleichwertige Trapez und auf die Verwindung nur außen', gK.hinweise.some(x => /^Flügel mit Knick/.test(x)) && gK.hinweise.some(x => /^Verwindung: im CATIA-Modell nicht gleichmäßig/.test(x)));
    t('S10 Trapezflügel mit linearer Verwindung: keine solchen Hinweise', !gL.hinweise.some(x => /^Flügel mit Knick|^Verwindung/.test(x)));
  }
}
// Schlussprüfung 2 Gruppe A: DATCOM-Kern – Profil-c_lα mit den Grenzen der Formeln, Höhenleitwerk allein in der α-Tabelle (DK1),
// Plausibilität von C_Lα, Neutralpunkt, dε/dα und c_A,max mit Pfeilungsgrenze (DK2), Rückfall auf die erste Geschwindigkeit (DK3),
// d_b·C_Yr in der Umrechnung von C_nr (DK4), Endscheibenwirkung des Höhenleitwerks über dem Flossenfuß (Lauf „seite“, N5),
// Höhenruder ohne C_mδ und Umrechnung fehlender Werte (N9); echte Läufe wie in der Oberfläche (dcRechnen). Teil A2: CATIA-Weg ohne
// Rumpfanschluss (SC1), Messrauschen der t/4-Pfeilung und C_lr (SC2/N18), Hinweise zu Teilen aus dem Rechner (DK5/SC3/N7), Profilwerte
// bei den gemessenen Tiefen (N25), Modulbelag im Fingerabdruck (V1), Vergleichsläufe (V2), Formelkatalog (N1/N24/V4), Kopfkommentar (V5),
// Quellenmarke (N21), Meldung der Ansicht (N4), Teamverlauf (N2, N3)
{
  const W = path.join(__dirname, '..', 'data', 'datcom.wasm');
  const t = (name, cond, info) => { if (!cond) bad++; console.log(`${cond ? 'ok    ' : 'FEHLER'} DATCOM-Kern 2: ${name}${!cond && info ? ' – ' + info : ''}`); };
  if (!fs.existsSync(W)) t('calc/data/datcom.wasm vorhanden', false);
  else {
    const mod = new WebAssembly.Module(fs.readFileSync(W)), D = U.DEFAULT_COMPS, DEG = Math.PI / 180, mm = x => (x * 1000).toFixed(1) + ' mm';
    const quelle = n => fs.readFileSync(path.join(__dirname, '..', 'src', n), 'utf8');
    const lauf = l => { const r = U.datcomRun(mod, l.deck, { timeoutMs: 60000 }); return { ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap }; };
    // wie dcRechnen: zweiter Durchgang nach „voll“, Reiseflug-C_A im Bezug der Rechnung, neues Ergebnis, Vorrang in der Hauptrechnung
    const rechne = (ex, opt = {}) => {
      const P = { ...U.DEFAULT_PARAMS, ...ex }, comps = () => (opt.comps || D).map(c => ({ ...c })), C0 = U.buildCase(P, comps()), geo = U.dcmGeoRechner(C0);
      if (opt.geoMod) opt.geoMod(geo);
      const L = U.dcmLaeufe(geo), outs = [];
      for (let i = 0; i < L.length; i++) { const l = L[i]; outs.push(lauf(opt.deckMod ? { ...l, deck: opt.deckMod(l.deck, l.key) } : l)); if (l.key === 'voll') L.push(...U.dcmLaeufeNach(geo, outs, C0)); }
      const res = U.dcmAuswerten(geo, outs, { clReise: U.dcmClReise(C0, geo), at: 'x' });
      const dc = U.dcmNeuesErgebnis(null, null, { modus: 'rechner', P0: P, datei: null, rollen: null, geo, res, at: 'x' });
      const C = U.buildCase(P, comps(), undefined, U.dcmOverride(dc));
      return { P, comps, C0, geo, outs, res, dc, C, fd: U.flightDynamics(C), k: res.kenn.voll && res.kenn.voll[res.ref.iReise], st: U.dcmFormelStarr(C0) };
    };
    const mit = (r, ov) => U.buildCase(r.P, r.comps(), undefined, ov);
    const dxN = r => (r.k.xN - r.res.ref.xMac) / r.res.ref.cbar - (r.st.np.xnp - r.C0.bal.g.xmac) / r.C0.pf.mac;
    const ver = r => ((r.C.ov && r.C.ov.verworfen) || []).map(v => v.n), ohneD = r => !['xnp', 'CLa', 'deda'].some(n => r.C.np.src[n] === 'd');
    const std = rechne({});
    // DK1: Profil-c_lα an DATCOM mit den Grenzen der Formeln (foilSlope: Flügel 5,2…7,0, Leitwerke 5,0…6,8 je rad). Früher ungeklemmt:
    // S1223 14,4/rad (C_Lα ×1,79, Neutralpunkt 14 % MAC vor der Formel, Schwerpunkt mit Vorrang 41 mm weiter vorn, α-Tabelle bis 2°,
    // Höhenleitwerk allein dort nur im Abtrieb), S1210 12,0/rad, E423 3,2/rad (Neutralpunkt 6,8 % MAC hinter der Formel)
    {
      const prof = Object.fromEntries(['s1223', 's1210', 'e423'].map(a => [a, rechne({ airfoil: a })]));
      const inG = (a, lo, hi) => a.every(x => x / DEG >= lo - 1e-9 && x / DEG <= hi + 1e-9);
      t('S1223, S1210, E423: c_lα an DATCOM in den Grenzen der Formeln (Flügel 5,2…7,0, Leitwerke 5,0…6,8 je rad)', Object.values(prof).every(r => inG(r.geo.sektion.w.clalpa, 5.2, 7) && inG(r.geo.sektion.h.clalpa, 5, 6.8) && inG(r.geo.sektion.v.clalpa, 5, 6.8)),
        Object.entries(prof).map(([a, r]) => `${a} ${(r.geo.sektion.w.clalpa[r.geo.flug.iReise] / DEG).toFixed(2)}`).join(', '));
      t('S1223 und E423: C_Lα,DATCOM/C_Lα,Formel unter 1,35, Neutralpunkt höchstens 5 % MAC neben der Formel, Längsbeiwerte aus DATCOM', ['s1223', 'e423'].every(a => prof[a].k.CLa / prof[a].st.np.CLa < 1.35 && Math.abs(dxN(prof[a])) < 0.05 && prof[a].C.np.src.xnp === 'd'),
        ['s1223', 'e423'].map(a => `${a} ${(prof[a].k.CLa / prof[a].st.np.CLa).toFixed(3)} / ${(dxN(prof[a]) * 100).toFixed(1)} %`).join(', '));
      t('S1210 (Polare mit Konfidenz 0,06): Neutralpunkt mehr als 5 % MAC vor der Formel – C_Lα, Neutralpunkt, Abwind aus der Formel (DK2)', ver(prof.s1210).includes('xN') && ohneD(prof.s1210) && Math.abs(prof.s1210.C.bal.xcg - prof.s1210.C0.bal.xcg) < 5e-4, `${(dxN(prof.s1210) * 100).toFixed(1)} %, Δx_S ${mm(prof.s1210.C.bal.xcg - prof.s1210.C0.bal.xcg)}`);
      const r = prof.s1223, M = r.geo.flug.mach[r.geo.flug.iReise], e = U.dcmParse(r.outs.find(o => o.key === 'voll').out);
      const sH = e.seiten.find(x => x.art === 'statisch' && x.flug && Math.abs(x.flug.mach - M) < 6e-4 && x.konfiguration === 'HORIZONTAL TAIL CONFIGURATION'), cH = U.dcmSpalte(sH, 'statisch', 'CL');
      t('S1223: Höhenleitwerk allein in der α-Tabelle von „voll“ von Ab- zu Auftrieb (SUBHYW: C_A(α₁) ≤ 0 ≤ C_A(α_N))', cH[0].y <= 0 && cH[cH.length - 1].y >= 0, `${cH[0].y} … ${cH[cH.length - 1].y}`);
      // Höhenleitwerk allein ohne Nullauftrieb in der Tabelle (künstlich: Einstellwinkel −14°): sein Anteil an C_lp wäre geschätzt
      const rH = rechne({}, { geoMod: G => { G.hlw.ih = -14; } });
      t('Höhenleitwerk allein ohne Nullauftrieb in der α-Tabelle: C_lp aus der Formel mit Hinweis, C_np und C_Yp weiter aus DATCOM', !Number.isFinite(rH.k.Clp) && rH.res.hinweise.some(h => /Höhenleitwerk allein hat in der α-Tabelle/.test(h)) && rH.fd.d.src.Clp !== 'd' && rH.fd.d.src.Cnp === 'd' && rH.fd.d.src.CYp === 'd', `C_lp ${rH.k.Clp}`);
      t('Grenzen für c_lα an einer Stelle (foilSlope): keine eigenen Zahlen mehr in core.js, aeroel.js, vib.js, layout.js, datcom.js', !['core.js', 'aeroel.js', 'vib.js', 'layout.js', 'datcom.js'].some(f => /slope,\s*5\.[02],\s*[67]\.[08]\)|slope \* DEG/.test(quelle(f))) && U.FOIL_SLOPE_LIM.wing.join() === '5.2,7' && U.FOIL_SLOPE_LIM.tail.join() === '5,6.8');
      // Folge von DK1 (Gegenprüfung, Regression 2): die Grenze trifft auch verlässliche Polaren – AtlantikSolar (MH 139F) geht im Reiseflug mit
      // 7,0 statt 7,97/rad bei Konfidenz 1,00 an DATCOM. Die Geometrie vermerkt das (sektion.klemme, Hinweis in der Ansicht DATCOM), nur wo
      // begrenzt wurde: der Standardentwurf (SD7032, 6,21/rad) bleibt ohne das Feld, seine Geometrie wie bisher
      const At = U.REFS.atlantik, Ga = U.dcmGeoRechner(U.buildCase({ ...U.DEFAULT_PARAMS, ...At.params }, At.comps.map(c => ({ ...c })))), ka = Ga.sektion.klemme;
      t('Folge von DK1: AtlantikSolar (MH 139F, Konfidenz 1,00) im Reiseflug mit 7,0 statt 7,97/rad an DATCOM, vermerkt in sektion.klemme; Standardentwurf ohne, S1223 mit; Formelkatalog dc-deck nennt die Folge',
        !!ka && !!ka.w && Math.abs(ka.w.polare - 7.965) < 0.005 && ka.w.an === 7 && ka.w.konf > 0.99 && Math.abs(Ga.sektion.w.clalpa[Ga.flug.iReise] / DEG - 7) < 1e-12 && !ka.h && !ka.v
          && !('klemme' in std.geo.sektion) && prof.s1223.geo.sektion.klemme.w.polare > 14 && /Die Vorlage AtlantikSolar \(MH 139F, 7,97\/rad bei Konfidenz 1,00\) geht mit 7,0\/rad an DATCOM/.test(U.FORMULA_BY_ID['dc-deck'].v),
        JSON.stringify(ka));
    }
    // DK2: C_Lα, Neutralpunkt, dε/dα und c_A,max aus DATCOM nur, wenn plausibel (gegen die Formel starr und ohne Antrieb), dazu die
    // Pfeilungsgrenze Streckung·tan|Λ_VK| ≤ 4. Früher mit Vorrang: Pfeilung 25° Schwerpunkt 28 mm, 30° 117 mm zu weit vorn; 9 m/s
    // (Reiseflug nahe an DATCOMs Abriss) 35 mm zu weit hinten
    {
      const p25 = rechne({ sweep: 25 }), p13 = rechne({ sweep: 13 }), p10 = rechne({ sweep: 10 }), v9 = rechne({ v: 9 });
      t('Pfeilung 25° (C_Lα ×4,3, c_A,max 4,1): Längsbeiwerte, Nick- und Rolldämpfung, c_A,max und Polare aus der Formel, Schwerpunkt wie ohne DATCOM',
        ver(p25).includes('Pfeilung') && ohneD(p25) && !['Cmq', 'CLq', 'Cmad', 'Clp', 'Cnp', 'CYp'].some(n => p25.fd.d.src[n] === 'd') && p25.fd.d.src.Cnb === 'd' && !Number.isFinite(U.dcmCLmax(p25.C)) && p25.C.ov.polar === null && Math.abs(p25.C.bal.xcg - p25.C0.bal.xcg) < 5e-4,
        `${ver(p25).join()} Δx_S ${mm(p25.C.bal.xcg - p25.C0.bal.xcg)}`);
      t('Pfeilungsgrenze: 13° (Streckung·tan Λ_VK 4,97, DATCOMs Auftriebskurve im anderen Zweig) ohne, 10° (3,85) mit DATCOM-Längsbeiwerten', ver(p13).includes('Pfeilung') && ohneD(p13) && !ver(p10).length && p10.C.np.src.xnp === 'd', `${ver(p13).join()} | ${ver(p10).join()}`);
      t('9 m/s (v/v_s 1,06; Neutralpunkt beim Reiseflug-α 12,8 % MAC hinter der Formel): C_Lα, Neutralpunkt, Abwind und Nickdämpfung aus der Formel, C_lp weiter aus DATCOM',
        ver(v9).includes('xN') && ohneD(v9) && v9.fd.d.src.Cmq !== 'd' && v9.fd.d.src.Clp === 'd' && Math.abs(v9.C.bal.xcg - v9.C0.bal.xcg) < 5e-4, `${ver(v9).join()} Δx_S ${mm(v9.C.bal.xcg - v9.C0.bal.xcg)}`);
      const refs = Object.values(U.REFS).map(R => rechne(R.params, { comps: R.comps }));
      t('Standardentwurf und Vorlagen: nichts verworfen, Längsbeiwerte aus DATCOM', [std, ...refs].every(r => !ver(r).length && r.C.np.src.xnp === 'd' && r.C.np.src.CLa === 'd'));
      // einzelne Bedingungen mit künstlich veränderten Werten (Ergebnis des Standardentwurfs)
      const ovS = U.dcmOverride(std.dc), mitK = (k, use) => mit(std, { ...ovS, use: { ...ovS.use, ...(use || {}) }, k: { ...ovS.k, ...k } });
      const cC = mitK({}, { clmax: 'd' }), cX = mitK({ CLmax: 1.25 * std.C0.clmaxRef }, { clmax: 'd' }), cE = mitK({ dEpsDa: 0.7 }), cL = mitK({ CLa: 1.4 * std.st.np.CLa });
      t('c_A,max aus DATCOM über 1,2·c_a,max des Profils: Mindestfahrt nach der Formel; 1,401 wird verwendet', cC.vsSrc === 'd' && cX.vsSrc !== 'd' && cX.ov.verworfen.some(v => v.n === 'CLmax'));
      t('dε/dα aus DATCOM 0,7 (über 0,6): Abwind, C_Lα und Neutralpunkt aus der Formel', cE.np.deda === cE.np.dedaF && !cE.np.src.deda && !cE.np.src.xnp && cE.ov.verworfen.some(v => v.n === 'dEpsDa'), `dε/dα ${cE.np.deda}`);
      t('C_Lα aus DATCOM 1,4-mal die Formel: C_Lα, Neutralpunkt und Abwind aus der Formel', !cL.np.src.CLa && !cL.np.src.xnp && cL.ov.verworfen.some(v => v.n === 'CLa'));
      const ui = quelle('ui-datcom.js');
      t('Ansicht DATCOM: verworfene Längsbeiwerte im Vergleich, als Merker oben und am Tooltip der Quellenmarke', /dcLaengsVerworfen\(R, k, res\.ref, C0, npR, hR\)/.test(ui) && /DATCOM-Werte nicht plausibel und nicht verwendet/.test(ui) && /DATCOM-Wert nicht plausibel und nicht verwendet/.test(ui));
    }
    // DK3: „voll“ gescheitert (Namelist-Fehler), Rückfall auf die erste Geschwindigkeit: C_nβ und C_Yβ von dort sind ohne die Korrekturen
    // („gondel“, „seite“) – sie kommen aus der Formel; kein falscher Hinweis „über dem Abriss“. Leitwerkshebel 3 m: früher C_nβ −0,0186
    // aus DATCOM (Gondel und Träger als ein Körper), Taumelschwingung Level 4
    {
      const rf = rechne({ tailArm: 3 }, { deckMod: (d, key) => (key === 'voll' ? d.replace('MACH(1)=', 'MACHH(1)=') : d) }), dr = rf.fd.crit.find(c => c.k === 'dr');
      t('„voll“ gescheitert: Werte der ersten Geschwindigkeit, C_nβ und C_Yβ aus der Formel (positiv), Taumelschwingung Level 1, Hinweis statt „über dem Abriss“',
        U.dcmKennIndex(rf.dc) === 0 && rf.fd.d.src.Cnb !== 'd' && rf.fd.d.src.CYb !== 'd' && rf.fd.d.Cnb > 0 && dr && dr.level === 1 && !rf.res.hinweise.some(h => /über dem Abriss/.test(h)) && rf.res.hinweise.some(h => /„voll“ lieferte keine Kennwerte/.test(h)),
        `C_nβ ${rf.fd.d.Cnb} (${rf.fd.d.src.Cnb}), Taumel L${dr && dr.level}`);
    }
    // DK4: C_nr auf einen anderen Schwerpunkt mit d_b·C_Yr. Gegenprobe an der Formel des Rechners selbst (starr): ihre Ableitungen um
    // 5 cm nach hinten umgerechnet geben ΔC_nr wie die Formel am neuen Schwerpunkt (ohne d_b·C_Yr die Hälfte)
    {
      const C0 = std.C0, d0 = U.dcmFormelStarr(C0).d, d5 = U.dcmFormelStarr({ ...C0, bal: { ...C0.bal, xcg: C0.bal.xcg + 0.05 } }).d;
      const u = U.dcmUmBezug({ Cnr: d0.Cnr, Cnb: d0.Cnb, CYb: d0.CYb }, 0.05, C0.pf.mac, C0.pf.b, { CYr: d0.CYr });
      chk('DATCOM-Kern 2: C_nr um 5 cm umgerechnet: ΔC_nr / ΔC_nr der Formel am neuen Schwerpunkt', (u.Cnr - d0.Cnr) / (d5.Cnr - d0.Cnr), 1, 0.05);
    }
    // N5: Endscheibenwirkung des Höhenleitwerks mit seiner Höhe über dem Flossenfuß (Lauf „seite“). DATCOM misst ZH von der Rumpfachse:
    // Kreuzleitwerk z_H/b_V = 0,52 statt 0, Seitenleitwerksanteil von C_nβ 0,0368 statt 0,0443 (Bilddaten: A_V,eff/A_V 0,91 statt 1,18)
    {
      const vt = r => r.res.aufbau.find(a => a.konf === 'VERTICAL TAIL').Cnb + (r.k.seite ? r.k.seite.Cnb : 0), iR = std.geo.flug.iReise;
      const ta3 = rechne({ tailArm: 3 }), tT = rechne({ tailType: 'T' }), sd = std.outs.find(o => o.key === 'seite');
      chk('DATCOM-Kern 2: Standardentwurf: Seitenleitwerksanteil von C_nβ (mit Lauf „seite“)', vt(std), 0.0443, 0.01);
      chk('DATCOM-Kern 2: Leitwerkshebel 3 m: Seitenleitwerksanteil von C_nβ (mit Lauf „seite“)', vt(ta3), 0.0417, 0.01);
      t('Lauf „seite“: Deck wie „voll“ mit Höhenleitwerk am Flossenfuß (ZH = 0) ohne Einstellwinkel, nur DAMP; z_H/b_V 0,52 → 0', !!sd && /ZH=0\.0,/.test(sd.deck) && /ALIH=0\.0,/.test(sd.deck) && /\nDAMP\n/.test(sd.deck) && !/BUILD/.test(sd.deck) && Math.abs(std.k.seite.zVoll - 0.522) < 0.005 && std.k.seite.zEcht === 0);
      t('T-Leitwerk (z_H/b_V ≥ 1 in beiden Fällen): kein Lauf „seite“, Werte aus „voll“', !tT.outs.some(o => o.key === 'seite') && !tT.k.seite && U.dcmSeiteHoehe(tT.geo) === null);
      t('Läufe „seite“ und „gondel“ zusammen: Seitenleitwerksanteil aus „seite“, Rumpfanteil aus „gondel“', !!std.k.CnbRumpf && Math.abs(std.k.Cnb - (std.k.Cnb_traeger - std.k.CnbRumpf.traeger + std.k.CnbRumpf.gondel)) < 1e-12 && Math.abs(std.k.Cnb_traeger - std.k.seite.Cnb - std.res.aufbau.find(a => a.konf === U.DCM_KONF[0].replace(/ CONFIGURATION$/, '')).Cnb) < 1e-12);
      const rS = U.dcmAuswerten(std.geo, std.outs.filter(o => o.key !== 'seite'), { clReise: U.dcmClReise(std.C0, std.geo), at: '' });
      t('Lauf „seite“ fehlt: Werte aus „voll“ mit Hinweis', !rS.kenn.voll[iR].seite && rS.hinweise.some(h => /Lauf „seite“ fehlt/.test(h)));
      const Ct = U.buildCase({ ...U.DEFAULT_PARAMS, fusType: 'twin' }, D.map(c => ({ ...c }))), Gt = U.dcmGeoRechner(Ct), st = U.dcmSeiteHoehe(Gt);
      t('Doppelträger: Fuß und Höhe der echten Flosse (nicht des Ersatzleitwerks), Lauf „seite“ mit z_H/b_V = 0', Gt.slw.zFuss === Ct.bal.g.zV0 && Gt.slw.sFlosse === Ct.tail.bv && Gt.slw.zLE0 < Gt.slw.zFuss && !!st && st.zEcht === 0 && st.zH === 0);
      // CATIA-Weg mit Leitwerk aus dem Rechner: Flossenfuß mit verschoben wie die Flosse
      const g = std.C0.bal.g, pf = std.C0.pf, R = std.geo, nP = R.rumpf.x.filter(x => x <= g.fus.L + 1e-9).length, dX = 0.1, dZ = 0.05;
      const ext = { fluegel: { senkrecht: false, b: pf.b, s: pf.b / 2, S: pf.S, mac: pf.mac, xMac: g.xmac + dX, zMac: 0, sMac: 0, cr: pf.cr, ct: pf.ct, xLE0: R.fluegel.xLE0 + dX, zLE0: R.fluegel.zLE0 + dZ, iw: R.fluegel.iw, twist: R.fluegel.twist, se: R.fluegel.sse, sWurzel: 0, knicke: [], haelften: 2, asym: null, profile: [], hinweise: [], panels: [] },
        hlw: null, slw: null, rumpf: { st: R.rumpf.x.slice(0, nP).map((x, i) => ({ x: x + dX, S: R.rumpf.S[i], P: R.rumpf.P[i], R: R.rumpf.R[i], zu: dZ + R.rumpf.R[i], zl: dZ - R.rumpf.R[i] })) } };
      const gC = U.dcmGeoStep(ext, std.C0), sC = U.dcmSeiteHoehe(gC);
      t('CATIA-Weg (Leitwerk aus dem Rechner): Flossenfuß verschoben wie die Flosse, Lauf „seite“ mit z_H/b_V = 0', Math.abs((gC.slw.zFuss - gC.slw.zLE0) - (R.slw.zFuss - R.slw.zLE0)) < 1e-12 && !!sC && Math.abs(sC.zEcht) < 1e-9 && U.dcmLaeufe(gC).some(l => l.key === 'seite'));
    }
    // N9: Höhenruder ohne C_mδ (gespeichertes oder geladenes Ergebnis): Ruderwirkung nach der Formel, gewählte DATCOM-Gelenkmomente bleiben
    // (früher still Formel: Servo 2,37 statt 1,11 kg·cm); die Umrechnung auf andere Bezugsgrößen lässt fehlende Werte fehlen (früher 0)
    {
      const res = JSON.parse(JSON.stringify(std.res)); res.ruder.hoehenruder.Cmd = null;
      const servo = C => { const cs = U.controlSurfaces(C, U.flightDynamics(C)); return { cs, s: cs.servo.find(x => /^Höhenruder/.test(x.name)) }; };
      const a = servo(mit(std, U.dcmOverride({ ...std.dc, res, use: { hinge: 'd' } }))), b = servo(mit(std, U.dcmOverride({ ...std.dc, use: { hinge: 'd' } })));
      t('C_mδ fehlt, Gelenkmomente „DATCOM“ gewählt: Servo mit DATCOMs Gelenkmomenten wie mit C_mδ, Ruderwirkung nach der Formel', a.s.src === 'd' && Math.abs(a.s.kgcm / b.s.kgcm - 1) < 1e-9 && a.cs.elev.src.CmDe !== 'd' && a.cs.elev.src.h === 'd' && b.cs.elev.src.CmDe === 'd', `${a.s.kgcm} ${a.s.src} / ${b.s.kgcm}`);
      const z = U.dcmAufBezug({ k: { CLa: 6 }, ref: { S: 1.6, cbar: 0.3, b: 5.6, xMac: 0.5, xcg: 0.6 }, ruder: { hoehenruder: { CLd: 0.1, Cmd: null }, querruder: { Cl_je_Differenz: null, Cn_je_Differenz: 0.001, tabelle: [{ x: 10, y: null }] } }, polar: { tab: [[[0, null, 0.03, 0.01]]] } }, { S: 1.5, mac: 0.28, b: 5.5 });
      t('Umrechnung auf die Bezugsgrößen des Rechners: fehlende Werte bleiben fehlend (C_mδ, C_lδ, Querrudertabelle, Polare), vorhandene umgerechnet',
        [z.ruder.hoehenruder.Cmd, z.ruder.querruder.Cl_je_Differenz, z.ruder.querruder.tabelle[0].y, z.polar.tab[0][0][1]].every(Number.isNaN) && Math.abs(z.ruder.querruder.Cn_je_Differenz - 0.001 * 1.6 * 5.6 / (1.5 * 5.5)) < 1e-12 && Math.abs(z.ruder.hoehenruder.CLd - 0.1 * 1.6 / 1.5) < 1e-12);
      const qT = U.dcmQuerruder({ ov: { ruder: { querruder: { Cl_je_Differenz: 0.01, Cn_je_Differenz: 0.001, tabelle: [{ x: 10, y: null }, { x: 20, y: 0.02 }] } } } });
      t('Querrudertabelle mit fehlendem Wert: nur vollständige Punkte (früher −null = 0 als Stützstelle)', qT.tab.length === 1 && qT.tab[0].dDeg === 10 && qT.tab[0].Cl === -0.02);
    }
    t('Ergebnisfassung 3; Ansicht DATCOM empfiehlt bei früheren Ergebnissen (ohne Lauf „seite“), neu zu rechnen', U.DCM_ERGEBNIS_V === 3 && std.res.v === 3 && /Ergebnis von vor dem 07\.12\.2026: ohne den Lauf „seite“/.test(quelle('ui-datcom.js')));
    // Teil A2: CATIA-Weg ohne Rumpfanschluss (SC1), Messrauschen der t/4-Pfeilung und fehlendes C_lr (SC2/N18), Hinweise zu Teilen aus dem
    // Rechner (DK5/SC3/N7), Profilwerte bei den gemessenen Tiefen (N25), Modulbelag im Fingerabdruck (V1), Vergleichsläufe (V2), Formelkatalog
    // (N1/N24/V4), Kopfkommentar (V5); in der Attrappe der Seite: Quellenmarke (N21), Meldung der Ansicht (N4), Teamverlauf (N2, N3)
    {
      const C0 = std.C0, pf = C0.pf, g = C0.bal.g, tg = C0.tail, R = std.geo, hb = pf.b / 2, nP = R.rumpf.x.filter(x => x <= g.fus.L + 1e-9).length, dX = 0.1, dZ = 0.05;
      // künstliches Messergebnis wie bei N5, Flügel als ein Abschnitt mit wählbarer freiliegender Halbspannweite und t/4-Pfeilung
      const flg = (se, pT4) => ({ senkrecht: false, b: pf.b, s: hb, S: pf.S, mac: pf.mac, xMac: g.xmac + dX, zMac: 0, sMac: 0, cr: pf.cr, ct: pf.ct, xLE0: R.fluegel.xLE0 + dX, zLE0: R.fluegel.zLE0 + dZ, iw: R.fluegel.iw, twist: R.fluegel.twist, se, sWurzel: 0, knicke: [], haelften: 2, asym: null, profile: [], hinweise: [],
        panels: [{ sIn: 0, sOut: hb, cIn: pf.cr, cOut: pf.ct, pfeilVK: R.fluegel.pfeilVKa, pfeilT4: pT4, vform: R.fluegel.va, iIn: R.fluegel.iw, iOut: R.fluegel.iw, flaeche: pf.S / 2 }] });
      const rumpfC = { st: R.rumpf.x.slice(0, nP).map((x, i) => ({ x: x + dX, S: R.rumpf.S[i], P: R.rumpf.P[i], R: R.rumpf.R[i], zu: dZ + R.rumpf.R[i], zl: dZ - R.rumpf.R[i] })) };
      // wie dcRechnen mit CATIA-Geometrie
      const rechneC = ext => {
        const geo = U.dcmGeoStep(ext, C0), L = U.dcmLaeufe(geo), outs = [];
        for (let i = 0; i < L.length; i++) { outs.push(lauf(L[i])); if (L[i].key === 'voll') L.push(...U.dcmLaeufeNach(geo, outs, C0)); }
        const res = U.dcmAuswerten(geo, outs, { clReise: U.dcmClReise(C0, geo), at: 'x' }), dc = U.dcmNeuesErgebnis(null, null, { modus: 'catia', P0: std.P, datei: null, rollen: null, geo, res, at: 'x' });
        return { geo, res, dc, k: res.kenn.voll && res.kenn.voll[res.ref.iReise] };
      };
      // jede Prüfung für sich: eine Ausnahme (z. B. mit dem Code von vorher) zählt als FEHLER und hält die übrigen nicht auf
      const tt = (name, f, info) => { let ok = false, inf = ''; try { ok = !!f(); if (!ok && info) inf = String(info()); } catch (e) { inf = 'Ausnahme: ' + e.message; } t(name, ok, inf); };
      // SC1: STEP-Datei ohne Rumpf, Flügel ohne Rumpfanschluss (s_e = b/2): früher SSPNE = SSPN, NaN in C_Yβ von Flügel und Rumpf, 0 von 11 Läufen
      // SC2/N18: gemessene t/4-Pfeilung −0,006° (v3): früher NDM für C_lr, still nach der Formel
      const c1 = rechneC({ fluegel: flg(hb, -0.006), hlw: null, slw: null, rumpf: null }), nOk = Object.values(c1.res.laeufe).filter(l => l.ok).length, nL = Object.keys(c1.res.laeufe).length;
      tt(`SC1 CATIA-Weg ohne Rumpf in der STEP-Datei (s_e = b/2): SSPNE = b/2 − d_F/2 wie im Rechner-Weg mit Hinweis, ${nOk} von ${nL} Läufen, Ergebnis aktiv`,
        () => Math.abs(c1.geo.fluegel.sse - R.fluegel.sse) < 1e-12 && nOk === nL && nL >= 10 && U.dcmStatus(c1.dc, std.P) === 'aktiv' && c1.geo.hinweise.some(h => /^Flügel: freiliegende Halbspannweite gleich der halben Spannweite/.test(h)),
        () => `SSPNE ${c1.geo.fluegel.sse}, ${Object.entries(c1.res.laeufe).filter(([, l]) => !l.ok).map(([n, l]) => n + ': ' + l.fehler).slice(0, 2).join('; ')}`);
      const gR = U.dcmGeoStep({ fluegel: flg(hb, 0), hlw: null, slw: null, rumpf: rumpfC }, C0), gM = U.dcmGeoStep({ fluegel: flg(hb - 0.03, 0), hlw: null, slw: null, rumpf: rumpfC }, C0);
      tt('SC1 CATIA-Rumpf, aber kein Rumpfanschluss gemessen: SSPNE = b/2 − größte halbe Breite unter der Wurzeltiefe (Gondel 80 mm); gemessenes s_e bleibt',
        () => Math.abs(gR.fluegel.sse - (hb - std.P.fusD / 2)) < 1e-9 && Math.abs(gM.fluegel.sse - (hb - 0.03)) < 1e-12, () => `${gR.fluegel.sse} / ${gM.fluegel.sse}`);
      // SC1, Gegenprüfung: CATIA-Rumpf nur aus dem Leitwerksträger (v3 mit den Rumpfteilen auf „nicht für DATCOM“: 5 Stationen, R 15 mm, ab 7 mm
      // hinter der Hinterkante der Wurzel), Flügel ohne Rumpfanschluss (s_e = b/2). Früher ging der Träger allein als Rumpf an DATCOM, SSPNE gehörte
      // zu keinem Körper am Flügel: hier C_nβ 1,8-mal die Formel (Vorderende offen: SSPNE = b/2 − 15 mm; geschlossen wie v3: SSPNE aus dem Rechner,
      // v3 0,1016 statt 0,0526), Spirale Level 2. Jetzt wie ohne Rumpf in der STEP-Datei: Rumpf samt Träger aus dem Rechner, SSPNE = b/2 − d_F/2,
      // Hinweis; ebenso ein Körper nur vor der Wurzel (Nase). Die Gondel aus CATIA unter der Wurzel zählt weiter
      const rb = std.P.boomD / 2, xT0 = R.fluegel.xLE0 + pf.cr + 0.007, xT1 = g.xTail;
      const traeger = r0 => ({ st: [0, 0.25, 0.5, 0.75, 1].map((f, i) => { const x = xT0 + f * (xT1 - xT0), z = g.zBoomAt(x), r = i ? rb : r0; return { x: x + dX, S: Math.PI * r * r, P: 2 * Math.PI * r, R: r, zu: z + r + dZ, zl: z - r + dZ }; }) });
      const nase = { st: rumpfC.st.filter(s => s.x < R.fluegel.xLE0 + dX - 0.02) }, ohneHin = G => JSON.stringify({ ...G, hinweise: null }), geoMit = ru => U.dcmGeoStep({ fluegel: flg(hb, 0), hlw: null, slw: null, rumpf: ru }, C0);
      const cT = rechneC({ fluegel: flg(hb, 0), hlw: null, slw: null, rumpf: traeger(0) }), g0 = geoMit(null), fCnb = std.st.d.Cnb;
      tt(`SC1 CATIA-Rumpf nur aus dem Leitwerksträger hinter der Flügelhinterkante (s_e = b/2): Rumpf samt Träger aus dem Rechner, SSPNE = b/2 − d_F/2, Hinweis, C_nβ DATCOM ${U.dcmTxtZahl(cT.k ? cT.k.Cnb : NaN, 4)} = ${U.dcmTxtZahl(cT.k ? cT.k.Cnb / fCnb : NaN, 2)}·Formel (höchstens 1,3); Geometrie wie ohne CATIA-Rumpf, auch mit offenem Trägerende und nur mit der Nase; CATIA-Gondel zählt weiter`,
        () => cT.geo.rumpf.q === 'r' && cT.geo.rumpf.traeger === true && Math.abs(cT.geo.fluegel.sse - (hb - std.P.fusD / 2)) < 1e-12 && cT.geo.hinweise.some(h => /^Rumpf aus der STEP-Datei liegt nicht unter der Flügelwurzel \(erkannter Körper x = /.test(h))
          && Object.values(cT.res.laeufe).every(l => l.ok) && U.dcmStatus(cT.dc, std.P) === 'aktiv' && cT.k.Cnb > 0 && cT.k.Cnb <= 1.3 * fCnb
          && nase.st.length >= 3 && [traeger(0), traeger(rb), nase].every(ru => ohneHin(geoMit(ru)) === ohneHin(g0)) && gR.rumpf.q === 'c' && gR.rumpf.x.length > nase.st.length,
        () => `q ${cT.geo.rumpf.q}, SSPNE ${cT.geo.fluegel.sse}, C_nβ ${cT.k && cT.k.Cnb} / ${fCnb}, Nase ${nase.st.length} Stationen, ${[traeger(0), traeger(rb), nase].map(ru => ohneHin(geoMit(ru)) === ohneHin(g0)).join()}`);
      const gV = U.dcmGeoStep({ fluegel: flg(R.fluegel.sse, -1), hlw: null, slw: null, rumpf: rumpfC }, C0), fw = rechne({ sweep: -2 });
      tt('SC2/N18 CATIA-Weg: t/4-Pfeilung −0,006° (Messrauschen) zählt als 0, C_lr aus DATCOM ohne Hinweis; echte Vorwärtspfeilung (−1°) bleibt',
        () => c1.geo.fluegel.tanL === 0 && Number.isFinite(c1.k.Clr) && !c1.res.hinweise.some(h => /^C_lr:/.test(h)) && gV.fluegel.tanL < -0.017, () => `tan Λ ${c1.geo.fluegel.tanL}, C_lr ${c1.k && c1.k.Clr}`);
      tt('SC2/N18 Vorwärtspfeilung −2° (Rechner-Weg): DATCOM ohne C_lr (NDM), Formel mit Hinweis statt still; Standardentwurf ohne diesen Hinweis',
        () => !Number.isFinite(fw.k.Clr) && Number.isFinite(fw.k.Cnr) && fw.res.hinweise.some(h => /^C_lr: DATCOM hat für einen Flügel mit Vorwärtspfeilung \(t\/4-Linie −2,00°\)/.test(h)) && fw.fd.d.src.Clr !== 'd' && fw.fd.d.src.Cnr === 'd' && !std.res.hinweise.some(h => /^C_lr:/.test(h)));
      // DK5/SC3/N7: Hinweise des Rechner-Wegs zu Teilen, die von dort kommen
      const Ct = U.buildCase({ ...std.P, fusType: 'twin' }, D.map(c => ({ ...c }))), hw = (ext, C) => U.dcmGeoStep({ fluegel: flg(R.fluegel.sse, 0), hlw: null, slw: null, rumpf: rumpfC, ...ext }, C).hinweise;
      const hat = (h, re) => h.some(x => re.test(x)), ERS = /Seitenleitwerke: DATCOM rechnet ein Ersatz-Seitenleitwerk/, KOE = /^Rumpf und Träger als ein Körper/, DT = /^Doppelträger:/;
      const slwC = { s: 0.4, se: 0.4, cr: 0.3, ct: 0.2, mac: 0.25, xLE0: 2.1, zLE0: 0.15, iw: 0, sWurzel: 0.1, hinweise: [], anzahl: 1, panels: [{ sIn: 0.1, sOut: 0.5, cIn: 0.3, cOut: 0.2, pfeilVK: 20, pfeilT4: 15, vform: 0, iIn: 0, iOut: 0, flaeche: 0.1 }] };
      tt('DK5/SC3/N7 CATIA-Weg: Ersatz-Seitenleitwerk (Doppelträger, Leitwerk aus dem Rechner) und Rumpf aus dem Rechner (Träger als ein Körper bzw. Doppelträger) mit Hinweis wie im Rechner-Weg; aus der STEP-Datei ohne', () => {
        const h1 = hw({}, Ct), h2 = hw({ slw: slwC }, Ct), h3 = hw({ rumpf: null }, C0), h4 = hw({ rumpf: null }, Ct), h5 = hw({}, C0);
        return hat(h1, ERS) && !hat(h2, ERS) && hat(h3, KOE) && hat(h4, DT) && !hat(h1, DT) && !hat(h5, KOE) && !hat(h5, DT) && U.dcmGeoStep({ fluegel: flg(R.fluegel.sse, 0), hlw: null, slw: null, rumpf: rumpfC }, Ct).slw.n === 2;
      });
      // N25: Profilwerte bei der Reynoldszahl der gemessenen Tiefen (Flügel 1,2·MAC, Höhenleitwerk 0,8·Tiefe, Flosse 0,25 m), mit den Grenzen der Formeln
      const hlwC = { s: tg.bh / 2, se: tg.bh / 2, cr: tg.ch, ct: tg.ch, mac: 0.8 * tg.ch, xLE0: g.xhLE + dX, zLE0: g.zH + dZ, iw: R.hlw.ih, sWurzel: 0, hinweise: [], panels: [{ sIn: 0, sOut: tg.bh / 2, cIn: tg.ch, cOut: tg.ch, pfeilVK: 0, pfeilT4: 0, vform: 0, iIn: R.hlw.ih, iOut: R.hlw.ih, flaeche: tg.Sh / 2 }] };
      const gN = U.dcmGeoStep({ fluegel: { ...flg(R.fluegel.sse, 0), mac: 1.2 * pf.mac }, hlw: hlwC, slw: slwC, rumpf: rumpfC }, C0), iR = gN.flug.iReise, v = gN.flug.v[iR];
      const soll = (f, mode, c, art) => U.foilSlope(U.foilMeta(f, mode, v * c / C0.nu), art) * DEG, sk = gN.sektion, s0 = R.sektion;
      tt('N25 CATIA-Weg: c_lα und c_l,max von Flügel, Höhenleitwerk und Flosse bei der Reynoldszahl der gemessenen MAC (früher die des Rechners)',
        () => Math.abs(sk.w.clalpa[iR] - soll(C0.foil, C0.mode, 1.2 * pf.mac, 'wing')) < 1e-12 && Math.abs(sk.h.clalpa[iR] - soll(C0.tfoil, 'free', 0.8 * tg.ch, 'tail')) < 1e-12 && Math.abs(sk.v.clalpa[iR] - soll(C0.tfoil, 'free', 0.25, 'tail')) < 1e-12
          && Math.abs(sk.w.clmax[iR] - U.foilMeta(C0.foil, C0.mode, v * 1.2 * pf.mac / C0.nu).clmax) < 1e-12 && Math.abs(sk.w.clalpa[iR] / s0.w.clalpa[iR] - 1) > 1e-3 && sk.q === 'p'
          && JSON.stringify(U.dcmGeoStep({ fluegel: flg(R.fluegel.sse, 0), hlw: null, slw: null, rumpf: rumpfC }, C0).sektion) === JSON.stringify(R.sektion), () => `${sk.w.clalpa[iR] / DEG} / ${s0.w.clalpa[iR] / DEG}`);
      // V1: bei ebenen Modulen der Modulbelag im Fingerabdruck (das Facettenprofil geht als CLALPA/CLMAX in jedes Deck); frühere Ergebnisse wie bisher
      const Pf = { ...std.P, cellMount: 'flat' }, fp = Q => U.dcmFingerabdruck(Q, 'rechner'), ovB = U.dcmOverride(std.dc), ovF = { ...ovB, fp: fp(Pf) }, ovA = { ...ovB, fp: U.dcmFingerabdruck(Pf, 'rechner', true) };
      const facette = Q => { const G = U.dcmGeoRechner(U.buildCase(Q, D.map(c => ({ ...c })))); return G.sektion.w.clalpa[G.flug.iReise]; };
      tt('V1 ebene Module: Modulbelag im Fingerabdruck (Modulart, Zellband, Zweiteilung: veraltet; Akku, Biegegrenze, gebogene Module: wie bisher); Studie Zellfläche dann ohne DATCOM-Vorrang',
        () => facette({ ...Pf, cellX1: 99 }) !== facette(Pf) && ['modType', 'cellX1', 'splits'].every(n => !U.dcmGilt(ovF, { ...Pf, [n]: { modType: 'cell', cellX1: 99, splits: 'outer' }[n] })) && U.dcmGilt(ovF, Pf) && U.dcmGilt(ovF, { ...Pf, mBatt: Pf.mBatt + 1, cellBend: 20 })
          && fp(std.P) === U.dcmFingerabdruck(std.P, 'rechner', true) && fp({ ...Pf, solarMode: 'area', cellX1: 99 }) === fp({ ...Pf, solarMode: 'area' }) && U.dcmFingerabdruck(Pf, 'catia') !== U.dcmFingerabdruck({ ...Pf, modType: 'cell' }, 'catia')
          && U.dcmVorrangFuer(ovF, ['solarMode', 'solarArea']) === null && U.dcmVorrangFuer(ovB, ['solarMode', 'solarArea']) === ovB && U.dcmVorrangFuer(ovF, ['mBatt']) === ovF);
      tt('V1 früheres Ergebnis mit ebenen Modulen (Fingerabdruck ohne Modulbelag): gilt wie bisher, auch nach Änderung am Modulbelag; erkannt für den Hinweis in der Ansicht DATCOM',
        () => U.dcmGilt(ovA, Pf) && U.dcmGilt(ovA, { ...Pf, modType: 'cell' }) && U.dcmVorrangFuer(ovA, ['solarMode', 'solarArea']) === ovA && U.dcmFpAltFlach(ovA.fp) && !U.dcmFpAltFlach(ovF.fp) && !U.dcmFpAltFlach(ovB.fp));
      // V2: Vergleichsläufe gehen nicht in die Rechnung ein; Meldung des Profilmoduls (ohne „WARNING“) gelesen; ungenutzter Wert „rein“ entfernt
      tt('V2 Vergleichsläufe: Meldung „REYNOLDS NUMBER TOO LOW“ des Profilmoduls nur bei „voll_rein“ gelesen; Vorrang ohne den ungenutzten Wert „rein“; Zweck „nur zum Vergleich“',
        () => std.res.laeufe.voll_rein.warnungen.some(w => /REYNOLDS NUMBER TOO LOW/.test(w)) && Object.entries(std.res.laeufe).every(([n, l]) => n === 'voll_rein' || !l.warnungen.some(w => /REYNOLDS/.test(w))) && !('rein' in ovB) && !/void rein/.test(quelle('ui-datcom.js'))
          && ['voll_rein', 'antrieb'].every(n => /^nur zum Vergleich, geht nicht in die Rechnung ein/.test(std.res.laeufe[n].zweck)));
      // N1/N24/V4, V5: Texte im Formelkatalog und im Kopf von datcom.js wie der Code
      tt('N1/N24/V4 Formelkatalog dc-deck wie der Code: α₁ = min(−4°, ⌊α₀,F − 3°⌋) (NACA 0012, i_W 0: −4°), OPTINS der DATCOM-Rechnung, C_T = T/(q·S_D), SPANFI = max(y_A, s − s_e)', () => {
        const deck = U.FORMULAS.find(f => f.id === 'dc-deck').f, G0 = { ...R, fluegel: { ...R.fluegel, profil: U.dcmProfil(U.foilByKey('naca0012')), iw: 0, twist: 0 } };
        return U.dcmAlphaTabelle(G0)[0] === -4 && deck.includes('α₁ = min(−4°, ⌊α₀,F − 3°⌋)') && !deck.includes('des Rechners;  SYNTHS') && deck.includes('C_T = T/(q·S_D)') && deck.includes('SPANFI = max(y_A, s − s_e), SPANFO = s; Doppelträger SPANFI = 0, SPANFO = s − y_A');
      });
      tt('V5 Kopf von datcom.js: sieben Quellenmarken wie DCM_QUELLEN, Profilwerte als Quelle p', () => /d Digital DATCOM, p Profilpolare des Rechners\./.test(quelle('datcom.js')) && !/Polaren des Rechners \(Eingabe\)/.test(quelle('datcom.js')) && Object.keys(U.DCM_QUELLEN).length === 7);
      // Attrappe der Seite wie im Block „Digital DATCOM als WebAssembly“: Rechenkern, boxText (ui-views2.js), ui-datcom.js und team.js in einem Kontext
      let T = null, ctx = null; const els = new Map(), mem = new Map();
      const $ = s => { if (s === '#dc-drop') return null; if (!els.has(s)) els.set(s, { innerHTML: '', textContent: '', hidden: false, disabled: false, checked: false, title: '', style: {}, firstElementChild: { style: {} }, addEventListener() {} }); return els.get(s); };
      try {
        const vm = require('vm'), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const nf = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '–'), nfs = (x, d = 1) => (Number.isFinite(x) ? (x < 0 ? '−' : '+') + nf(Math.abs(x), d) : '–');
        ctx = vm.createContext({ $, esc, nf, nfs, pill: (k, s) => `<span class="pill ${k}">${esc(s)}</span>`, cached: (n, f) => { if (!mem.has(n)) mem.set(n, f()); return mem.get(n); }, lineChart() {},
          RENDER: {}, S: null, R: null, document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }, console: { error() {}, log() {} } });
        const MODEL = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'modules.json'), 'utf8')).model;
        vm.runInContext(MODEL.map(quelle).join('\n;\n') + '\n;\n' + /^const boxText = .*$/m.exec(quelle('ui-views2.js'))[0] + '\n' + quelle('ui-datcom.js') + '\n' + quelle('team.js') +
          `\nsetAirfoils(${fs.readFileSync(path.join(__dirname, '..', 'data', 'airfoils.json'), 'utf8')});\nthis.__t = { DC, dcProg, srcTag, dcKonfName, histVal, buildCase, dcmOverride, dcmFingerabdruck };`, ctx);
        T = ctx.__t;
      } catch (e) { t('Attrappe der Seite (Teil A2) aufgebaut', false, e.message); }
      if (T) {
        const P = std.P, comps = std.comps(), msg = () => $('#dc-msg').textContent, zeige = S => { ctx.S = S; ctx.RENDER.datcom(ctx.R); return msg(); };
        ctx.R = { C: T.buildCase(P, comps, undefined, T.dcmOverride(std.dc)) };
        tt('N21 Quellenmarke nur für eigene Schlüssel („constructor“, „__proto__“, „toString“ aus Datei oder Team: keine Marke), Konfigurationsname ebenso',
          () => ['constructor', '__proto__', 'toString', 'hasOwnProperty'].every(k => T.srcTag(k) === '') && /Digital DATCOM/.test(T.srcTag('d')) && T.dcKonfName('constructor') === 'constructor' && T.dcKonfName('WING ALONE') === 'Flügel allein');
        // N4: Meldung „… fertig, jetzt aktiv“ nur, solange Ergebnis und Zustand dazu passen
        const m = [];
        tt('N4 Meldung der Ansicht DATCOM an das Ergebnis gebunden: nach Eingabe (veraltet), Ausschalten oder Löschen von außen leer, wieder passend wieder da; andere Meldungen bleiben', () => {
          ctx.S = { params: P, comps, dc: std.dc }; T.dcProg(1, 'Rechnung fertig', true);
          m.push(zeige({ params: P, comps, dc: std.dc }), zeige({ params: { ...P, span: P.span + 0.2 }, comps, dc: std.dc }), zeige({ params: P, comps, dc: std.dc }), zeige({ params: P, comps, dc: { ...std.dc, on: false } }), zeige({ params: P, comps, dc: null }));
          T.dcProg(0.5, 'Lese die STEP-Datei'); m.push(zeige({ params: P, comps, dc: null }));
          return m.join('|') === 'Rechnung fertig||Rechnung fertig|||Lese die STEP-Datei';
        }, () => m.join('|'));
        // V2 (Unterschied der Vergleichsläufe zu „voll“ unter dem Vergleich, Hinweis des Profilmoduls) und V1 (früheres Ergebnis mit ebenen Modulen)
        let notes = '', flags = '', notesA = '';
        tt('V2 Ansicht DATCOM: Unterschied der Vergleichsläufe zu „voll“ (Profilmodul: C_Lα −11 %, Neutralpunkt hinten; Propeller: C_A +1 %), Profilmodul unter Re 2,7·10⁵ als Hinweis zum Vergleichslauf', () => {
          zeige({ params: P, comps, dc: std.dc }); notes = $('#dc-cmp-notes').innerHTML; flags = $('#dc-flags').innerHTML;
          return /Vergleichslauf „voll_rein“[^<]*C_Lα −1[01],\d %, Neutralpunkt \d,\d mm weiter hinten/.test(notes) && /Vergleichslauf „antrieb“[^<]*C_A beim Reiseflug-α \+1,\d %/.test(notes) && /pill info">Vergleichslauf „voll_rein“: DATCOMs Profilmodul liegt unter Re 2,7·10⁵/.test(flags);
        }, () => notes.slice(-400));
        tt('V1 Ansicht DATCOM: früheres Ergebnis mit ebenen Modulen mit Hinweis, neu zu rechnen; neues ohne', () => {
          zeige({ params: Pf, comps, dc: { ...std.dc, fp: T.dcmFingerabdruck(Pf, 'rechner', true) } }); notesA = $('#dc-cmp-notes').innerHTML;
          return /mit ebenen Modulen von vor dem 07\.12\.2026/.test(notesA) && !/mit ebenen Modulen von vor/.test(notes);
        });
        tt('SC2/N18 Ansicht DATCOM: fehlendes C_lr (Vorwärtspfeilung −2°) mit Grund in der Zeile und Hinweis unter dem Vergleich, nicht nur „nicht berechnet“', () => {
          zeige({ params: fw.P, comps, dc: fw.dc });
          return /<td>C_lr<br><span class="small muted">DATCOM ohne Wert \(NDM, keine Methode für Vorwärtspfeilung\) – im Rechner gilt die Formel/.test($('#tbl-dc-cmp').innerHTML) && /C_lr: DATCOM hat für einen Flügel mit Vorwärtspfeilung/.test($('#dc-cmp-notes').innerHTML) && !/<td>C_lr<br>/.test(notes);
        });
        // Folge von DK1: begrenzte Profilsteigung als Hinweis; das Feld kann aus Datei oder Team kommen – unsinnige Werte werden nicht gezeigt
        let klF = '';
        tt('Folge von DK1 Ansicht DATCOM: begrenzte Profilsteigung als Hinweis (Flügel 7,97 → 7,00/rad, Konfidenz 1,00); ohne Feld kein Hinweis, unsinnige Werte aus Datei oder Team nicht', () => {
          const mitK = kl => ({ ...std.dc, geo: { ...std.dc.geo, sektion: { ...std.dc.geo.sektion, klemme: kl } } }), fl = dc => { zeige({ params: P, comps, dc }); return $('#dc-flags').innerHTML; };
          klF = fl(mitK({ w: { polare: 7.965046, an: 7, konf: 1 } }));
          const ohne = fl(std.dc), kaputt = fl(mitK({ w: { polare: '<b>x</b>', an: 7 }, h: 'x', v: null }));
          return /pill info">Profilsteigung c_lα für DATCOM begrenzt wie in den Formeln \(Flügel 5,2…7,0, Leitwerke 5,0…6,8 je rad\): Flügel 7,97 → 7,00\/rad \(Konfidenz der Polare 1,00\)\./.test(klF) && !/Profilsteigung c_lα/.test(ohne) && !/Profilsteigung c_lα/.test(kaputt) && !/<b>x/.test(kaputt);
        }, () => klF.slice(0, 600));
        // N2: Wahl der Gelenkmomente je Fassung des Ergebnisses (Kurzfassung im Protokoll mit rv); N3: Werte der Komponentenfelder lesbar
        const hv = (use, r) => T.histVal('dc', { _big: true, n: 46000, modus: 'rechner', on: true, at: std.dc.at, use, ...(r ? { rv: r } : {}) });
        tt('N2 Teamverlauf: Gelenkmomente auf „Rechner“ bei einem Ergebnis der Fassung 1 sichtbar (Vorgabe dort wie die Höhenruderwirkung), bei Fassung 3 Vorgabe; Eintrag ohne Fassung: jede eigene Wahl; Kurzfassung mit Fassung', () => {
          const wsrc = fs.readFileSync(path.join(__dirname, '..', '..', 'worker', 'index.js'), 'utf8'), i0 = wsrc.indexOf('function bigEntry(');
          const bigEntry = new Function(/const clean = [^\n]+/.exec(wsrc)[0] + '\n' + wsrc.slice(i0, wsrc.indexOf('\n}\n', i0) + 2) + '\nreturn bigEntry;')();
          const rv = r => JSON.parse(bigEntry('dc', JSON.stringify({ ...std.dc, res: { ...std.dc.res, v: r } }))).rv;
          return / Quelle: Gelenkmomente Rechner$/.test(hv({ hinge: 'f' }, 1)) && !/Quelle/.test(hv({ hinge: 'd' }, 1)) && !/Quelle/.test(hv({ hinge: 'f' }, 3)) && / Quelle: Gelenkmomente DATCOM$/.test(hv({ hinge: 'd' }, 3)) && / Quelle: Gelenkmomente Rechner$/.test(hv({ hinge: 'f' }))
            && !/Gelenkmomente/.test(hv({ elev: 'f', hinge: 'f' }, 1)) && rv(3) === 3 && rv(1) === 1 && rv(undefined) === 1;
        }, () => hv({ hinge: 'f' }, 1));
        tt('N3 Teamverlauf: Hüllmaß „120 × 80 × 40 mm“ (nicht „120,80,40“), außen angebaut ja/nein, Zeitplan und Gruppe mit Namen',
          () => T.histVal('c/gps/box', [120, 80, 40]) === '120 × 80 × 40 mm' && T.histVal('c/gps/ext', true) === 'ja' && T.histVal('c/gps/ext', false) === 'nein' && T.histVal('c/gps/sched', 'always') === 'immer' && T.histVal('c/gps/group', 'own') === 'Eigene' && T.histVal('c/gps/box', null) === '–' && T.histVal('c/gps/m', 120) === '120 g',
          () => ['box', 'ext', 'sched'].map(f => T.histVal('c/gps/' + f, { box: [120, 80, 40], ext: true, sched: 'always' }[f])).join(' | '));
      }
    }
  }
}
// Fertige Seiten vorhanden, alle eingebetteten Skripte syntaktisch in Ordnung (sonst bliebe die Seite leer)
for (const f of ['dist/uav-budget.html', 'public/index.html']) {
  const p = path.join(__dirname, '..', '..', f), html = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  let ok = /<title>Waldbrand-UAV/.test(html), err = '';
  for (const m of html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)) {
    if (!m[1].trim()) continue;
    try { new (require('vm').Script)(m[1]); } catch (e) { ok = false; err = ` – ${e.message}`; break; }
  }
  if (!ok) bad++; console.log(`${ok ? 'ok    ' : 'FEHLER'} Seite ${f}${err}`);
}
console.log(`\n${bad ? bad + ' Prüfung(en) fehlgeschlagen' : 'Alle Prüfungen bestanden'} (${Date.now() - t0} ms)`);
process.exit(bad ? 1 : 0);
