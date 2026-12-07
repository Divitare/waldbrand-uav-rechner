/* ===================================================================
   CAD-Export: Geometrie des Entwurfs als JSON, gedacht für CATIA V5 (Generative Shape Design, Python-Skripte)
   - Einheiten: Längen in mm (auf 0,1 mm), Winkel in Grad, Massen in g, Trägheitsmomente in kg·m².
   - Achsen wie im Rechner: x nach hinten ab der Rumpfnase, y nach rechts (rechter Flügel), z nach oben; Ursprung in
     der Rumpfnase auf der Rumpfachse. Nur die rechte Hälfte; das Flugzeug ist symmetrisch zur xz-Ebene (y = 0).
   - Profile normiert auf die Tiefe 1 (Nase (0, 0), Hinterkante (1, 0)), Selig-Reihenfolge: Hinterkante – Oberseite –
     Nase – Unterseite – Hinterkante. Ein Schnitt entsteht durch Skalieren mit der Tiefe, Drehen um den t/4-Punkt
     (Einstellwinkel plus Verwindung, positiv Nase hoch) und Verschieben; die Schnitte stehen senkrecht (xz-Ebene).
   - Solarmodule: je belegte Modulreihe die vier Ecken auf der Flügeloberseite (gebogen: Fläche folgt der Kontur; eben:
     ebene Fläche, Ecken auf der Kontur); gedrehte Module als Rechtecke (solar.js modRowsOf).
   =================================================================== */
// Version 2: Rudergeometrie wie gerechnet, Holm mit Profildicke am Holm, htail.layout conventional/T, Servos einzeln,
// Ixz und Eigenträgheit je Posten, Gruppe (wing/pod) und Hüllmaß je Posten, Zusatzdaten (zusatz); Landung mit Kufenhöhe, Federweg und
// Bodenfreiheit, Start (launch) mit Schienenhöhe, Lagerhöhe und Haken
const CAD_VERSION = 2;
const cadMm = v => Math.round(v * 10000) / 10;
const cadR = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const cadP = p => p.map(cadMm);
// Profilkoordinaten (Selig-Reihenfolge, normiert) aus der Datenbank; ohne Originalkoordinaten aus der Kontur (33 Punkte)
function foilDat(f) {
  const b = (f && f.base) || f;
  if (b && b.dat) return b.dat.x.map((x, i) => [x, b.dat.y[i]]);
  const s = b.shape;
  return [...s.x.map((x, i) => [x, s.yu[i]]).reverse(), ...s.x.slice(1).map((x, i) => [x, s.yl[i + 1]])];
}
// Oberseite eines Selig-Koordinatensatzes bei x (linear)
function datYu(pts, x) {
  let le = 0; for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[le][0]) le = i;
  for (let i = le; i > 0; i--) { const a = pts[i], b = pts[i - 1]; if (x >= a[0] - 1e-12 && x <= b[0] + 1e-12) return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1); }
  return x <= pts[le][0] ? pts[le][1] : pts[0][1];
}
function datYl(pts, x) {
  let le = 0; for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[le][0]) le = i;
  for (let i = le; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; if (x >= a[0] - 1e-12 && x <= b[0] + 1e-12) return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1); }
  return x <= pts[le][0] ? pts[le][1] : pts[pts.length - 1][1];
}
// Profil mit Facetten: Oberseite zwischen den Modulkanten als Sehne, Kanten als eigene Punkte
function facetDat(pts, facets) {
  if (!facets || !facets.length) return pts;
  let le = 0; for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[le][0]) le = i;
  const up = pts.slice(0, le + 1).reverse(), lo = pts.slice(le);
  const xs = Array.from(new Set([...up.map(p => p[0]), ...facets.flat()].map(v => cadR(v, 6)))).sort((a, b) => a - b);
  const yAt = x => { for (const [a, b] of facets) if (x >= a - 1e-9 && x <= b + 1e-9) { const ya = datYu(pts, a), yb = datYu(pts, b); return ya + (yb - ya) * (x - a) / ((b - a) || 1); } return datYu(pts, x); };
  return [...xs.map(x => [x, cadR(yAt(x), 6)]).reverse(), ...lo.slice(1)];
}
/* Punkt eines Flügelschnitts: Tiefenanteil xr, Höhe zr (beide auf die Tiefe bezogen) an der Halbspannweitenstelle y.
   Vorderkante bei g.xLE0 + pf.xLE(η), Sehne in Höhe zWingAt (V-Form), gedreht um den t/4-Punkt um iw + Verwindung(η), dann um
   den Flügelsitz verschoben (layout.js wingPt, wingSeat: Wurzel-Hinterkante bleibt auf der Gondeloberkante). */
function cadWingPt(C, y, xr, zr) { return wingPt(C, C.bal.g, y, xr, zr); }
// Einstellwinkel des Flügels gegen die Rumpfachse: Anstellwinkel der Wurzelsehne im Reiseflug (Rumpf dann in Flugrichtung)
const cadIncidence = C => wingIncidence(C);
// Einstellwinkel des Höhenleitwerks gegen die Rumpfachse für getrimmten Reiseflug bei Ruder in Nulllage (Rumpf in Flugrichtung), Grad:
// belastet i_H,L = c_A,H/a_H + dε/dα·c_A/a_F (so im Flug, auch für DATCOM); unbelastet (so bauen) i_H = i_H,L + L_H/n_T·∂θ/∂L: die
// Leitwerkslast L_H biegt den nachgiebigen Träger bzw. die Rumpfröhre und dreht das Leitwerk um −L_H·∂θ/∂L (Abtrieb: Nase hoch)
function htIncidence(C) {
  const np = C.np || (C.bal && C.bal.np), L = C.lvl, ihL = np && L ? (L.CLh / np.at + np.deda * L.CL / np.aw) * RAD : 0;
  const fx = C.struct && C.struct.tail && C.struct.tail.flex, dF = fx && L && fin(L.Lt) ? L.Lt / fx.nb * fx.H * RAD : 0;
  return { ih: ihL + dF, ihL, dF };
}
// Massenposten für den Export: Masse (g), Lage (mm), Gruppe und Eigenträgheit um den eigenen Schwerpunkt (kg·m²) aus den
// zweiten Momenten der Massenliste; Paare (y > 0) haben ihren Schwerpunkt auf y = 0. Einbauten mit Hüllquader (bau.js fitBoxes):
// box_mm [L, B, H], box_estimated = Würfel aus der Masse bzw. Akkublock geschätzt, outside = außen angebaut
function cadMassItem(it, bx) {
  const m = it.m, x = it.x, z = it.z, r6 = v => cadR(v, 6);
  return { key: it.key, name: it.name, cat: it.cat, grp: it.grp, m: Math.round(m * 10000) / 10, x: cadMm(x), y: cadMm(it.y), z: cadMm(z),
    inertia_own: [r6(it.Syy + it.Szz - m * z * z + it.Ixx0), r6(it.Sxx + it.Szz - m * (x * x + z * z) + it.Iyy0), r6(it.Sxx + it.Syy - m * x * x + it.Izz0), r6(it.Sxz - m * x * z + (it.Ixz0 || 0))],
    ...(bx ? { box_mm: [cadMm(bx.l), cadMm(bx.w), cadMm(bx.h)], box_estimated: bx.est, ...(bx.ext ? { outside: true } : {}) } : {}) };
}
/* Zusatzdaten (zusatz): was der Rechner weiß und die Geometrie nicht enthält – Eingaben, Flugzustand, Neutralpunkt, Propellerblatt
   und Freigänge, Landung, Start, Bauraumprüfung, Servos, bemessene Struktur, Lasten, Solarmodule und Verschaltung. Schlüssel wie
   die frühere Zusatzdatei (*.zusatz.json aus skripte/rechner_zusatz.cjs im CATIA-Arbeitsordner, nicht in diesem Repository);
   Längen in mm auf 0,01 mm, Einheit sonst im Feldnamen. Feste Strukturmasse: struktur und lasten null (nichts bemessen). */
function cadZusatz(C, opt = {}) {
  const P = C.P, g = C.bal.g, so = C.solar, st = C.struct, mm = v => Math.round(v * 1e5) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const pg = propGeometry(P), cl = C.bau.cl, pc = C.bau.pc, lc = launchCheck(C), ts = st ? st.tail : null, bo = ts && ts.boom;
  const blade = [pg.Rh / pg.R, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(x => ({ r: mm(x * pg.R), chord: mm(pg.c(x)), beta_deg: r3(pg.beta(x) * RAD) }));
  const servoComp = C.comps.find(c => c.id === 'servo' && c.on), servos = servoLayout(C, g);
  const zTailLow = C.cfg.fus === 'glider' ? g.zRoot - g.fus.dE : g.zRoot - P.boomD;
  const htCells = so.ht && so.ht.cols ? so.ht.cols.reduce((q, c) => q + c.n, 0) : 0;
  return {
    format: 'waldbrand-uav-cad-zusatz', version: 1, quelle: 'Rechner (cad.js · cadZusatz)', name: opt.name || '',
    hinweis: 'Aus dem Rechenkern; ersetzt die getrennte Zusatzdatei (*.zusatz.json, gleiche Schlüssel). Längen in mm, Winkel in Grad, Massen in g, Achsen wie die CAD-Datei.',
    eingaben: {
      clrRad: P.clrRad, clrAx: P.clrAx, landPitch_deg: P.landPitch, skidStroke: mm(P.skidStroke), skidH: P.landGear === 'skid' ? mm(-P.fusD / 2 - g.zLow) : null, landGear: P.landGear, vSink_m_s: P.vSink,
      launch: P.launch, launchRail: mm(P.launchRail), launchAngle_deg: P.launchAngle, ribSpacing: mm(P.ribSpacing), smTarget_pct: P.smTarget,
      cellRootGap: mm(P.cellRootGap), cellTipGap_anteil: P.cellTipGap, cellJointGap: mm(P.cellJointGap), cellX0_pct: P.cellX0, cellX1_pct: P.cellX1,
      cellBend_pct: P.cellBend, cellStrain_pct: P.cellStrain, nAilSeg: ctrlGeom(P).nSeg, splits: P.splits, splitEta: P.splitEta, zTail: mm(P.zTail),
      xSpar_pct: P.xSpar, sparH_pct: P.sparH, capMin_mm2: P.capMin, boomD: mm(P.boomD), etaTailMin_pct: P.etaTailMin, gustFracD_pct: P.gustFracD
    },
    flugzustand: { v_m_s: P.v, alpha_wurzel_deg: r3(C.lvl.alpha), cA: r3(C.lvl.CL), cA_H: r3(C.lvl.CLh), masse_g: Math.round(C.m * 1000) },
    neutralpunkt: { x: mm(C.bal.np.xnp), stabilitaetsmass_pct_mac: r3(C.bal.sm * 100), x_ac_fluegel: mm(C.bal.np.xacw), x_ac_hlw: mm(C.bal.np.xact) },
    propeller: {
      R: mm(pg.R), nabe_r: mm(pg.Rh), blaetter: pg.B, steigung: mm(P.propPitch), name: pg.name, drehachse_tiefe_anteil: 0.4,
      stationen: blade, halbe_bautiefe: mm(cl.e), abstand_radial: mm(cl.r), abstand_axial: mm(cl.a),
      sperrzylinder: { r: mm(C.bau.Rz), x0: mm(g.xProp - C.bau.hx), x1: mm(g.xProp + C.bau.hx) },
      // Klappblatt (ground.js foldedBlade): Gelenk auf r = gefaltet_r_rechner in der Blattebene, angelegte Spitze bei [x, r];
      // landung.gefaltet ist der tiefere von Gelenk und Spitze über Grund (früher nur der Gelenkpunkt)
      blattebene_x: mm(g.xProp), achse_z: mm(g.zP), spinner_skizze: { d: mm(SPINNER_SK.d), laenge: mm(SPINNER_SK.l) }, gefaltet_r_rechner: mm(SPIN_R),
      gefaltet_spitze_x_r: [mm(pc.fb.x), mm(pc.fb.r)], gefaltet_winkel_deg: r3(pc.fb.w * RAD), blattdicke_annahme: mm(BLADE_T),
      landung: { offen: mm(pc.open), gefaltet: mm(pc.folded), bedarf: pc.need, offen_eingefedert: mm(pc.openC), gefaltet_eingefedert: mm(pc.foldedC), gefaltet_gelenk: mm(groundLine(C, g, P.landPitch * DEG, false)(g.xProp, g.zP - SPIN_R)) }
    },
    landung: {
      bodenpunkt: (b => [mm(b[0]), 0, mm(b[1])])(groundPoint(C, g, P.landPitch * DEG)), nicklage_deg: P.landPitch, federweg: mm(P.landGear === 'skid' ? P.skidStroke : P.bellyStroke),
      kufe_bezier_xz: P.landGear === 'skid' ? skidSketch(g, P).map(p => p.map(mm)) : null, heckpunkt: [mm(g.xTail), 0, mm(zTailLow)],
      ...(C.bau.under ? { unterseite: { teil: C.bau.under.n, x: mm(C.bau.under.x0), unbelastet: mm(C.bau.under.h0), eingefedert: mm(C.bau.under.h1) } } : {})
    },
    start: lc.kind === 'catapult' ? { art: 'katapult', schiene: mm(P.launchRail), winkel_deg: P.launchAngle, anfangshoehe: mm(LAUNCH_H0), v0_m_s: r3(lc.Vreq), a_m_s2: r3(lc.a), nx_g: r3(lc.nx), energie_J: r3(lc.E), energie_mit_hub_J: r3(lc.Ecat), schub_gewicht: r3(lc.TW), lagerhoehe_min: mm(Math.max(0, C.bau.rail || 0)) } : { art: 'hand', v0_m_s: P.vHand, abwurfhoehe: mm(HAND_H0) },
    bauraum: { baubar: C.bau.ok, pruefungen: C.bau.items.map(i => ({ key: i.k, name: i.l, wert: i.val, grenze: i.need, ergebnis: i.sev })) },
    servos: servos.map(s => ({ art: s.kind, x: mm(s.x), y: mm(s.y), z: mm(s.z), m: servoComp ? r3(servoComp.m / servos.length) : null })),
    struktur: st ? {
      hinweis: 'Massenmodell: echte Maße sind nur Holmlage, Gurtabstand h, Gurtquerschnitt A (beide Gurte) und Gurtdicke t, Rippenabstand, Steckungslänge, Rohrwand.',
      holm: { x_c: P.xSpar / 100, auflage: st.capBed, gurtbreite: mm(st.capW),
        stationen: st.stations.y.map((y, k) => ({ y: mm(y), c: mm(st.stations.c[k]), h: mm(st.stations.h[k]), A_gurte_mm2: Math.round(st.stations.A[k] * 1e8) / 100, ...(st.stab ? { t_gurt: mm(st.stab[k].t), stabilitaet: st.stab[k].by } : {}) })) },
      steckungen: st.joints.map(j => ({ y: mm(j.y), laenge: mm(j.len), M_Nm: r3(j.M), m: r3(j.m * 1000) })),
      traeger: bo ? { d: mm(P.boomD), wand: mm(bo.tHave), wand_noetig: mm(bo.tReq), kg_je_m: r3(bo.lin), EI_Nm2: r3(bo.EI), bemessen: bo.lin > P.boomLin + 1e-9 ? bo.by : 'Eingabe' } : null,
      roehre: ts.cone ? { flaechengewicht_mittel: r3(ts.cone.wEff), steifigkeit_faktor: r3(ts.cone.kS) } : null,
      rippenabstand: mm(P.ribSpacing), teile_g_ohne_zuschlag: Object.fromEntries(Object.entries(st.parts).map(([k, v]) => [k, r3(v * 1000)])), zuschlag_pct: P.rugged,
      durchbiegung_spitze_1g: mm(st.dTip)
    } : null,
    lasten: st ? {
      hinweis: 'Aus dem Rechenkern (core.js structureMass, tail.js tailStructure, ground.js landingGear). Leitwerks- und Landelasten sind Grenzlasten; Bruchlast = Sicherheit × Grenzlast. Flügelschnittlasten sind schon Bruchlasten. Böe: dn, n_abriss und n gelten bei V_B, vmax bei V_max mit dem Anteil der Böe (CS-23.333(c)).',
      sicherheit: P.safety, n_grenz: r3(st.nLim), n_bruch: r3(st.nUlt), n_manoever: P.nLimit,
      boe: { dn: r3(st.gust.B.dn), n_abriss: r3(st.gust.B.nStall), n: r3(st.gust.B.n), v_m_s: P.vGust, u_m_s: P.gustU,
        vmax: { dn: r3(st.gust.D.dn), n_abriss: r3(st.gust.D.nStall), n: r3(st.gust.D.n), v_m_s: r3(st.gust.D.V), u_m_s: r3(st.gust.D.U) }, massgebend: st.gust.atVmax ? 'V_max' : 'V_B' },
      masse_kg: r3(C.m), v_max_m_s: P.vmax, v_reise_m_s: P.v, rho_reise: r3(C.rho), cm_fluegel: r3(C.lvl.cm),
      fluegel: { y: st.stations.y.map(mm), M_bruch_Nm: st.stations.M.map(r3), Q_bruch_N: st.stations.Q.map(r3), durchbiegung_spitze_1g: mm(st.dTip), durchbiegung_zulaessig: mm(st.dMax), sigma_zul_MPa: r3(st.sig / 1e6), E_gurt_MPa: r3(st.E / 1e6) },
      leitwerk: { VA_m_s: r3(ts.VA), qA_Pa: r3(ts.qA), LH_N: r3(ts.LH), LH_manoever_N: r3(ts.LHman), LH_boe_N: r3(ts.LHgust), LV_N: r3(ts.LV), LV_manoever_N: r3(ts.LVman), LV_boe_N: r3(ts.LVgust),
        rollmoment_einseitig_Nm: r3(ts.asym), n_landung: r3(ts.nLand), n_seitlich: r3(ts.nY), hebel_H: mm(ts.lH), hebel_V: mm(ts.lV), druckpunkt_SLW_hoehe: mm(0.42 * C.tail.bv) },
      traeger: bo ? { EI_Nm2: r3(bo.EI), GJ_Nm2: r3(bo.GJ), wand_noetig: mm(bo.tReq), wand: mm(bo.tHave), eta_H: r3(bo.etaH), eta_V: r3(bo.etaV), eta_min: r3(ts.etaMin),
        faelle: bo.cases.map(c => ({ name: c.name, M_bruch_Nm: r3(c.M), T_bruch_Nm: r3(c.T), wand_noetig: mm(c.w.t), massgebend: c.w.by })) } : null,
      landung: (l => ({ sinken_m_s: l.v, federweg: mm(l.d), wirkungsgrad: l.eta, arbeit_J: r3(l.E), n_kufe: r3(l.nGear), n_schwerpunkt: r3(l.nCG) }))(st.land)
    } : null,
    solar: {
      zelle: { kante: mm(so.spec.s), ingot_d: mm(so.spec.d), dicke_um: Math.round(so.spec.t * 1e6), flaeche_mm2: Math.round(so.spec.A * 1e6), fuge: mm(so.g) },
      modul: { rand: mm(so.ms.e), fuge: mm(so.ms.gm), tiefe: mm(so.ms.D), zellen_max: so.ms.nMax, reihen: so.ms.rows },
      grenzen: { stich_anteil: so.lim.beta, dehnung: so.lim.eps, band_x0: so.lim.x0, band_x1: so.lim.x1 },
      band_kanten: so.edge.map(e => [r3(e[0]), e[1] == null ? null : r3(e[1]), e[2] == null ? null : r3(e[2])]),
      module_halbfluegel: (so.modsHalf || []).map((m, i) => ({ nr: i + 1, y0: mm(m.y0), y1: mm(m.y1), laenge: mm(m.L), zellen: m.n, reihen_tiefe: m.m, x0_ab_wurzelnase: mm(m.x0), steigung_dx_dy: m.t, bogenfaktor_k: m.k, cos_phi: m.cphi, drehung_deg: r3(Math.acos(Math.min(1, m.cphi)) * RAD * Math.sign(m.t || 1)), ruder: !!m.ctrl })),
      verschaltung: P.stringLayout, bypass: P.bypass,
      straenge: so.mode === 'area' ? [] : [{ teil: 'rechte Flügelhälfte', zellen: so.nHalf, u_mpp_V: r3(so.vHalf) }, { teil: 'linke Flügelhälfte', zellen: so.nHalf, u_mpp_V: r3(so.vHalf) },
        ...(htCells > 0 ? [{ teil: 'Höhenleitwerk', zellen: 2 * htCells, u_mpp_V: r3(2 * htCells * so.spec.vmp) }] : [])]
    }
  };
}
function cadExport(C, opt = {}) {
  const P = C.P, pf = C.pf, g = C.bal.g, tg = C.tail, cf = C.cfg, so = C.solar, h = pf.b / 2, iw = cadIncidence(C);
  const f = C.foil0 || C.foil, wPts = foilDat(f), tPts = foilDat(C.tfoil), fc = so.facet;
  // Schnitte: Wurzel, Knick, Querruder, Teilung, Spitze (elliptisch: 13 Schnitte); dazu Anfang und Ende der V-Form
  const etas = new Set([0, 1]);
  if (pf.type === 'rect_taper' && pf.e > 0.005 && pf.e < 0.995) etas.add(cadR(pf.e, 5));
  if (pf.type === 'ellip') for (let k = 1; k < 12; k++) etas.add(cadR(Math.sin(Math.PI / 2 * k / 12), 5));
  // Rudergeometrie wie in der Ruderrechnung begrenzt (ctrlGeom): Querruder immer vorhanden
  const rg = ctrlGeom(P), a0 = rg.e0, a1 = rg.e1;
  if (a1 > a0) { etas.add(cadR(a0, 5)); etas.add(cadR(a1, 5)); }
  const splitE = P.splits === 'none' ? [] : P.splits === 'center' ? [0] : P.splits === 'outer' ? [clamp(P.splitEta, 0.05, 0.95)] : [0, clamp(P.splitEta, 0.05, 0.95)];
  splitE.forEach(e => etas.add(cadR(e, 5)));
  const labelOf = e => [e === 0 ? 'Wurzel' : '', e === 1 ? 'Spitze' : '', pf.type === 'rect_taper' && Math.abs(e - pf.e) < 1e-4 ? 'Knick' : '', Math.abs(e - a0) < 1e-4 && a1 > a0 ? 'Querruder innen' : '', Math.abs(e - a1) < 1e-4 && a1 > a0 && e < 1 ? 'Querruder außen' : '', splitE.some(s => s > 0 && Math.abs(s - e) < 1e-4) ? 'Teilung' : ''].filter(Boolean).join(', ');
  // Modulreihen (eben oder gebogen) an der Stelle y: Tiefenanteile vorn und hinten (Schnitt durch das Viereck jeder belegten
  // Modulreihe, solar.js modRowsOf)
  const rowsAt = (mods, y, cAt, xlAt) => {
    const out = [], c = cAt(y), xl = xlAt(y);
    for (const md of mods || []) for (const q of modRowsOf(md, so)) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 4; i++) {
        const [ya, xa] = q.corners[i], [yb, xb] = q.corners[(i + 1) % 4];
        if (Math.min(ya, yb) > y + 1e-6 || Math.max(ya, yb) < y - 1e-6) continue;
        const xs = Math.abs(yb - ya) < 1e-9 ? [xa, xb] : [xa + (xb - xa) * clamp((y - ya) / (yb - ya), 0, 1)];
        for (const x of xs) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
      }
      if (hi > lo) out.push([cadR((lo - xl) / c, 5), cadR((hi - xl) / c, 5)]);
    }
    return out.sort((p, q) => p[0] - q[0]);
  };
  const cW = y => pf.chordAt(clamp(y / h, 0, 1)), xlW = y => pf.xLE(clamp(y / h, 0, 1));
  const sections = [...etas].sort((a, b) => a - b).map(e => {
    const y = e * h, c = pf.chordAt(e), le = cadWingPt(C, y, 0, 0), te = cadWingPt(C, y, 1, 0), fr = so.mount === 'flat' ? rowsAt(so.modsHalf, y, cW, xlW) : [];
    return { eta: cadR(e, 4), label: labelOf(e), y: cadMm(y), chord: cadMm(c), le: cadP(le), te: cadP(te), twist_deg: cadR(iw + pf.twistAt(e), 3), ...(fr.length ? { facets: fr } : {}) };
  });
  // Solarmodule: vier Ecken je belegter Modulreihe auf der Oberseite (Reihenfolge vorn innen, vorn außen, hinten außen, hinten
  // innen). module_row zählt die Modulreihen in Flugrichtung (row wie bisher), cells_span Zellen in Spannweitenrichtung,
  // cells_deep in der Tiefe je Modul, cells davon belegt (feste Zellzahl: die Reihe endet hinter ihrer letzten belegten Zelle)
  const modRows = (mods, ptAt) => (mods || []).flatMap((md, i) => modRowsOf(md, so).map(q => ({
    module: i + 1, row: q.r + 1, module_row: q.r + 1, cells: q.cells, cells_span: q.n, cells_deep: md.rows, on_control: !!md.ctrl,
    y0: cadMm(q.y0), y1: cadMm(q.y1), corners: q.corners.map(([y, x]) => cadP(ptAt(y, x))) })));
  const wingSurf = (y, x) => { const c = cW(y), xr = (x - xlW(y)) / c; return cadWingPt(C, y, xr, datYu(wPts, xr)); };
  // Höhenleitwerk: Einstellwinkel unbelastet (so bauen, htIncidence); Modulecken und Schnitte auf dem so gedrehten Leitwerk (Drehung um t/4)
  const hi = htIncidence(C), ih = hi.ih;
  const htSurf = (y, x) => { const th = ih * DEG, dx = x - tg.ch / 4, dz = datYu(tPts, x / tg.ch) * tg.ch; return [g.xhLE + tg.ch / 4 + dx * Math.cos(th) + dz * Math.sin(th), y, g.zH - dx * Math.sin(th) + dz * Math.cos(th)]; };
  const htChord = (y, xr) => { const th = ih * DEG, dx = (xr - 0.25) * tg.ch; return [g.xhLE + tg.ch / 4 + dx * Math.cos(th), y, g.zH - dx * Math.sin(th)]; };
  // Zustand, für den die Einstellwinkel gelten (Reiseflug in Auslegungshöhe und -temperatur)
  const basis = C.lvl ? { v: P.v, rho: cadR(C.rho, 4), CL: cadR(C.lvl.CL, 4), h_m: Math.round(C.hFly), T_C: cadR(C.tFly, 1) } : null;
  const allMove = rg.allE, xHinge = 1 - rg.E, dbS = dboxGeom(f, clamp(P.xSpar / 100, 0.05, 0.6)), cut = ctrlCuts(C);
  const fu = g.fus, items = (C.bal.mi && C.bal.mi.items) || [], bxs = new Map(((C.bau && C.bau.boxes) || []).map(b => [b.key, b]));
  const out = {
    format: 'waldbrand-uav-cad', version: CAD_VERSION,
    units: { length: 'mm', angle: 'deg', mass: 'g', inertia: 'kg·m²' },
    axes: 'x nach hinten ab Rumpfnase, y nach rechts (rechter Flügel), z nach oben; Ursprung Rumpfnase auf der Rumpfachse. Nur rechte Hälfte, symmetrisch zu y = 0.',
    meta: { name: opt.name || '', created: opt.date || '', tool: 'Waldbrand-UAV Energiebudget', note: 'Schnitte senkrecht (xz-Ebene), Profil skaliert mit der Tiefe und um den t/4-Punkt gedreht (twist_deg, positiv Nase hoch), dann um den Flügelsitz (wing.seat) verschoben; le und te sind die Punkte nach Drehung und Verschiebung.' },
    airfoils: {
      wing: { key: f.key, name: f.name, t: cadR(f.t, 4), coords: wPts.map(p => [cadR(p[0], 5), cadR(p[1], 5)]) },
      tail: { key: C.tfoil.key, name: C.tfoil.name, t: cadR(C.tfoil.t, 4), coords: tPts.map(p => [cadR(p[0], 5), cadR(p[1], 5)]) }
    },
    wing: {
      span: cadMm(pf.b), area_mm2: Math.round(pf.S * 1e6), mac: cadMm(pf.mac), x_mac_le: cadMm(g.xmac), planform: pf.type, sweep_c4_deg: cadR(pf.sweep || 0, 2),
      incidence_deg: cadR(iw, 3), incidence_basis: basis, incidence_note: 'Anstellwinkel der Wurzelsehne im Reiseflug (Zustand incidence_basis: Fahrt v in m/s, Dichte rho in kg/m³, c_A, Höhe h_m über NN, Lufttemperatur T_C): der Rumpf liegt dann in Flugrichtung. Flügelsitz: alle Schnitte um t/4 gedreht, dann um seat verschoben, damit die Wurzel-Hinterkante (bei negativem Winkel die Vorderkante) auf der Gondeloberkante bleibt.',
      seat: (ws => ({ pivot: ws.pivot === 'te' ? 'Hinterkante der Wurzel' : 'Vorderkante der Wurzel', dx: cadMm(ws.dx), dz: cadMm(ws.dz) }))(wingSeat(C)),
      dihedral: { from_y: cadMm(g.yK), deg: cadR(P.dihedral || 0, 2) },
      sections,
      spar: { type: P.sparType, x_c: cadR(P.xSpar / 100, 3), height_of_thickness: cadR(P.sparH / 100, 3),
        height_note: 'height = Abstand der Gurtschwerpunkte (Hebelarm der Gurte) = height_of_thickness × Profildicke am Holm × Tiefe; depth = Profildicke am Holm (bei x_c)',
        stations: sections.map(s => ({ y: s.y, height: cadMm(P.sparH / 100 * dbS.h * s.chord / 1000), depth: cadMm(dbS.h * s.chord / 1000) })) },
      // Drehachse in Profilmitte bei hinge_x_c: hinge_line nur Anfang und Ende (Gerade, wie bisher), hinge_polyline durch Anfang,
      // Knick, Teilungen, Segmentgrenzen und Ende (Fehlerliste F4: die Gerade läge am Knick bis 10 mm neben der Ruderachse)
      ailerons: a1 > a0 ? (() => {
        const hz = (datYu(wPts, xHinge) + datYl(wPts, xHinge)) / 2, hp = e => cadP(cadWingPt(C, e * h, xHinge, hz)), segE = Array.from({ length: rg.nSeg + 1 }, (_, k) => a0 + (a1 - a0) * k / rg.nSeg);
        const brk = [...new Set([...segE, ...(pf.type === 'rect_taper' && pf.e > a0 && pf.e < a1 ? [pf.e] : []), ...splitE.filter(e => e > a0 && e < a1)].map(e => cadR(e, 5)))].sort((p, q) => p - q);
        return { eta0: cadR(a0, 4), eta1: cadR(a1, 4), segments: rg.nSeg, segment_eta: segE.map(e => cadR(e, 4)), hinge_x_c: cadR(xHinge, 3), hinge_line: [hp(a0), hp(a1)],
          hinge_polyline_eta: brk.map(e => cadR(e, 4)), hinge_polyline: brk.map(hp), hinge_note: 'Drehachse in Profilmitte bei hinge_x_c. hinge_line: nur Anfang und Ende; hinge_polyline: Linienzug durch Anfang, Knick, Teilungen, Segmentgrenzen und Ende (hinge_polyline_eta), dazwischen gerade.', max_deflection_deg: P.ailMax };
      })() : null,
      splits: splitE.map(e => ({ eta: cadR(e, 4), y: cadMm(e * h) }))
    },
    htail: {
      span: cadMm(tg.bh), chord: cadMm(tg.ch), area_mm2: Math.round(tg.Sh * 1e6), x_le: cadMm(g.xhLE), z: cadMm(g.zH), pivot_x_c: 0.25, layout: cf.tail === 'T' ? 'T' : 'conventional', layout_key: cf.tail,
      layout_note: 'conventional = Normalleitwerk, Höhenleitwerk am Fuß des Seitenleitwerks (Rechner-Schlüssel cross); T = Höhenleitwerk auf der Seitenleitwerksspitze',
      sections: [0, tg.bh / 2].map(y => ({ y: cadMm(y), le: cadP(htChord(y, 0)), te: cadP(htChord(y, 1)) })),
      incidence_deg: cadR(ih, 3), incidence_loaded_deg: cadR(hi.ihL, 3), incidence_basis: basis,
      incidence_note: 'x_le und z gelten vor der Drehung; gedreht um (x_le + c/4, z) (pivot_x_c), sections.le/te nach der Drehung. incidence_deg: unbelastet, so bauen. Im getrimmten Reiseflug bei Ruder in Nulllage (Rumpf in Flugrichtung, Zustand incidence_basis) biegt die Leitwerkslast den Träger; dann gilt incidence_loaded_deg = c_A,H/a_H + dε/dα·c_A/a_W.',
      elevator: { ...(allMove ? { all_moving: true, pivot_x_c: cadR(rg.pivot, 3) } : { all_moving: false, hinge_x_c: cadR(1 - rg.Ee, 3) }), max_deflection_deg: P.elevMax,
        cutout_halfwidth: cadMm(cut.cutE > 0 ? cut.yC : 0), cutout_at: cf.fus === 'twin' ? 'träger' : 'mitte',
        cutout_note: 'Höhenruder bleibt um Seitenleitwerk bzw. Träger frei: Aussparung ±cutout_halfwidth um y = 0 (mitte) bzw. um y = ±vtail.y an den Trägern (träger); Wirksamkeit und Servofläche im Rechner anteilig kleiner.' }
    },
    vtail: {
      count: tg.nFin, y: cadMm(g.yB), height: cadMm(tg.bv), root_chord: cadMm(tg.cvR), tip_chord: cadMm(tg.cvT), x_le_root: cadMm(g.xvLE), x_le_tip: cadMm(g.xvLE + g.vSw * tg.bv), z_root: cadMm(g.zV0), z_tip: cadMm(g.zV1), area_mm2: Math.round(tg.Svf * 1e6),
      rudder: { hinge_x_c: cadR(1 - rg.Er, 3), max_deflection_deg: P.rudMax, ...(cut.top ? { z_to: cadMm(cut.z1) } : { z_from: cadMm(cut.z0) }),
        z_note: 'Höhe über dem Fuß des Seitenleitwerks: das Seitenruder beginnt bei z_from (Normalleitwerk, Doppelträger) bzw. endet bei z_to (T-Leitwerk), frei von der Bahn der Höhenruder-Hinterkante bei Vollausschlag + 5 mm.' }
    },
    fuselage: {
      type: cf.fus, length: cadMm(fu.L), diameter: cadMm(fu.D), note: 'Drehkörper: je Station Kreis mit Mittelpunkt z und Durchmesser d. Stationen an der Nase verdichtet, Konturknicke n1 und t0 sind Stationen; die genaue Kontur steht in contour.',
      contour: { n1: cadMm(fu.n1), t0: cadMm(fu.t0), l_pod: cadMm(fu.L1), d_end: cadMm(fu.glider ? fu.dE : 0.25 * fu.D), ...(fu.glider ? { z_top_end: cadMm(g.zRoot) } : {}),
        law: 'Nase 0 … n1: Ellipse r = D/2·√(1 − (1 − x/n1)²), senkrechte Tangente bei x = 0; n1 … t0: Zylinder; t0 … L mit ξ = (x − t0)/(L − t0): ' + (fu.glider
          ? 'd = d_end + (D − d_end)·(1 − ξ)^1,6, Oberkante z = D/2 + (z_top_end − D/2)·ξ²·(3 − 2ξ), Unterkante = Oberkante − d (Schale vorn bis l_pod, dahinter Röhre)'
          : 'd = D·(1 − 0,75·ξ²), Achse auf z = 0') },
      stations: fu.st.map(s => ({ x: cadMm(s.x), z: cadMm(s.z), d: cadMm(s.d) })),
      // Leitwerksbock: Füllstück zwischen Trägeroberkante (Segler: Röhrenoberkante) und dem waagerechten Leitwerksfuß z_top
      tail_mount: g.tmount ? { x0: cadMm(g.tmount.x0), x1: cadMm(g.tmount.x1), z_top: cadMm(g.zRoot), y: cadMm(g.yB), count: g.tmount.n, width: cadMm(g.tmount.w), gap_front: cadMm(g.tmount.gapF),
        area_side_mm2: Math.round(g.tmount.A * 1e6), profile: g.tmount.prof.filter((p, i) => i % 3 === 0).map(p => p.map(cadMm)), note: 'Bauform offen (Block, schräger Flossenfuß oder anderer Trägeranstieg); profile: [x, z Unterkante = Trägeroberkante]. Masse im Rechner geschätzt wie eine Leitwerksschale.' } : null,
      boom: cf.nBoom ? { count: cf.nBoom, d: cadMm(P.boomD), y: cadMm(g.yB), start: [cadMm(g.boom0), cadMm(g.yB), cadMm(g.zB0)], end: [cadMm(g.boom1), cadMm(g.yB), cadMm(g.zB1)],
        // Rückenhutze zwischen Gondeloberkante und Rohrunterseite (Profil je x: [x, z unten (Gondel), z oben (Rohr)])
        fairing: g.fair ? { x0: cadMm(g.fair.x0), x1: cadMm(g.fair.x1), height_end: cadMm(g.fair.h1), area_side_mm2: Math.round(g.fair.A * 1e6), wetted_mm2: Math.round(g.fair.Swet * 1e6), width: cadMm(P.boomD),
          profile: g.fair.prof.filter((p, i) => i % 4 === 0).map(p => p.map(cadMm)), note: 'Verkleidung in Rohrbreite von x0 (Rohrunterseite verlässt die Gondeloberkante) bis zum Gondelende; profile: [x, z Gondeloberkante, z Rohrunterseite].' } : null } : null
    },
    propulsion: {
      position: cf.mot, prop_d: cadMm(2 * g.R), prop_plane_x: cadMm(g.xProp), hub_z: cadMm(g.zP), motor_x: cadMm(g.xMot),
      // Nabe und Blatt (prop.js propGeometry), Spinner und Motorspant der Nase (Skizze, Nase und Klappnabe noch nicht festgelegt)
      hub_r: cadMm(propGeometry(P).Rh), blade_len: cadMm(g.R - propGeometry(P).Rh),
      ...(cf.mot === 'nose' ? (sp => ({ spinner: { d: cadMm(sp.d), x_tip: cadMm(sp.xTip), x_base: cadMm(sp.xBase) }, firewall_x: cadMm(sp.xBase),
        nose_note: 'Spinner von x_tip bis x_base (dort hat die Nase den Durchmesser d), Motorspant bei firewall_x; motor_x ist der Massenpunkt von Motor, Regler und Propeller im Rechner.' }))(spinnerOf(g, P)) : {}),
      nacelle: g.nac ? { x0: cadMm(g.nac.x0), x1: cadMm(g.nac.x1), d: cadMm(g.nac.d), z: cadMm(g.nac.z) } : null,
      pylon: g.pyl ? { x0: cadMm(g.pyl.x0), x1: cadMm(g.pyl.x1), z0: cadMm(g.pyl.z0), z1: cadMm(g.pyl.z1) } : null
    },
    // Landung: Bodenpunkt (Kufe: unbelastete Sohle; Rumpfboden: tiefster Punkt der Unterseite in der Landelage), Kufenhöhe und
    // Federweg, Freigang des tiefsten Punkts von Unterseite, Trägeranfang und Heck (bau.js); Katapult: Mindest-Lagerhöhe über der
    // Schiene (Propellerkreis mit c_r frei), Haken am Ort des Massenpostens Landung
    landing: (gp => ({ type: P.landGear === 'skid' ? 'skid' : 'belly', x: cadMm(gp[0]), z: cadMm(gp[1]),
      ...(P.landGear === 'skid' ? { height: cadMm(-P.fusD / 2 - g.zLow), stroke: cadMm(P.skidStroke) } : { stroke: cadMm(P.bellyStroke) }), pitch_deg: P.landPitch,
      ...(C.bau.under ? { clearance: { unloaded: cadMm(C.bau.under.h0), compressed: cadMm(C.bau.under.h1), at_x: cadMm(C.bau.under.x0), part: C.bau.under.n } } : {}),
      note: 'x, z: Bodenpunkt bei pitch_deg (Kufe: unbelastete Sohle, height unter der Rumpfunterkante; Bauchlandung: tiefster Punkt der Unterseite). clearance: tiefster Punkt von Gondel- bzw. Rumpfunterseite (nur Kufe), Trägeranfang und Heck über Grund, unbelastet und voll eingefedert (stroke); verlangt ≥ 20 und ≥ 0.' }))(groundPoint(C, g, P.landPitch * DEG)),
    launch: P.launch === 'catapult' ? { type: 'catapult', rail: cadMm(P.launchRail), angle_deg: P.launchAngle, rail_start_height: cadMm(LAUNCH_H0), cradle_min: cadMm(Math.max(0, C.bau.rail || 0)),
      hook_mass_g: Math.round(HOOK_M * 1000), hook: (lp => [cadMm(lp[0]), 0, cadMm(lp[1])])(landItemAt(g, P)),
      note: 'Schienenanfang rail_start_height über Grund; cradle_min: Kufe bzw. Rumpfboden mindestens so hoch über der Schienenoberkante, damit der Propellerkreis mit dem radialen Mindestabstand frei bleibt (0: frei), sonst Motor erst nach der Schiene starten. Haken: Masse und Lage wie im Rechner (Lage im Massenposten Landung, bei Kufe unter t/4 der Flügelwurzel, wandert mit dem Flügel; Zuglinie offen).' }
      : { type: 'hand', release_height: cadMm(HAND_H0), release_angle_deg: HAND_GAM0 },
    solar: so.mode === 'area' ? { mount: 'area', note: 'Zellfläche frei eingegeben: keine Module zum Exportieren.' } : {
      mount: so.mount, cell: { name: so.spec.name, size: cadMm(so.spec.s), ingot_d: cadMm(so.spec.d), thickness_um: Math.round(so.spec.t * 1e6), gap: cadMm(so.g) },
      module: { type: so.ms.type, rows: so.ms.rows, cells_deep: so.ms.rows, edge: cadMm(so.ms.e), gap: cadMm(so.ms.gm), depth: cadMm(so.ms.D), depth_note: 'abgewickelte Modultiefe (Bogenlänge) inkl. Rand; rows = cells_deep = Zellen in der Tiefe je Modul' },
      cells_wing: so.n, cells_ht: so.ht && so.ht.cols ? so.ht.cols.reduce((q, c) => q + c.n, 0) * 2 : 0,
      ...(fc ? { facet: { deviation_max: cadMm(fc.dev), kinks_deg: fc.kinks.map(k => cadR(k, 2)), transition_x_c: cadR(fc.xtr, 3), area_share: cadR(fc.phi, 3) } } : {}),
      wing_modules: modRows(so.modsHalf, wingSurf),
      ht_modules: modRows(so.ht ? so.ht.mods : [], htSurf),
      note: (so.mount === 'flat' ? 'Eben: jede Modulreihe ist ein ebenes Modul; seine Ecken liegen auf der Profilkontur. Auf verjüngten oder verwundenen Flügelteilen liegen die vier Ecken darum nicht genau in einer Ebene (innerhalb der zulässigen Abweichung): Ebene ausgleichend durch die Ecken legen.' : 'Gebogen: jede Modulreihe folgt der Flügeloberseite zwischen ihren Ecken.') +
        ' Je Eintrag eine belegte Modulreihe: module_row zählt in Flugrichtung, cells_span Zellen in Spannweitenrichtung × cells_deep in der Tiefe, cells davon belegt. Gedrehte Module (gepfeiltes Zellband) sind Rechtecke; ein Modul belegt in Spannweitenrichtung L_M·cos φ + (m·D_M + (m − 1)·g_M)·|sin φ|.'
    },
    mass: {
      total: Math.round(C.m * 1000), cg: [cadMm(C.bal.xcg), 0, cadMm(C.bal.zcg)],
      inertia: C.bal.mi ? { Ixx: cadR(C.bal.mi.Ixx, 4), Iyy: cadR(C.bal.mi.Iyy, 4), Izz: cadR(C.bal.mi.Izz, 4), Ixz: cadR(C.bal.mi.Ixz, 4), about: 'Schwerpunkt',
        note: 'Achsen parallel zu x, y, z des Exports; Ixz = Σm·(x − x_S)·(z − z_S) (Deviationsprodukt, Vorzeichen wie Etkin; CATIA zeigt in der Trägheitsmatrix −Ixz)' } : null,
      items_note: 'y > 0: Masse je zur Hälfte bei +y und −y (beide Flügelhälften bzw. Träger); Lage (x, y, z) mit y = mittleres |y|. grp: wing = wandert mit Flügel und Leitwerk (auch die Kufe unter t/4 der Flügelwurzel und Komponenten am Flügel), pod = bleibt in der Gondel. ' +
        'inertia_own = [Ixx, Iyy, Izz, Ixz] in kg·m² um den Schwerpunkt des Postens (Paare: auf y = 0); Σ(inertia_own + Steiner zum Gesamtschwerpunkt) = inertia. ' +
        'box_mm = Hüllquader L × B × H der Einbauten (box_estimated: aus der Masse bei 1 g/cm³ bzw. als 21700-Akkublock geschätzt; outside: außen angebaut).',
      items: items.map(it => cadMassItem(it, bxs.get(it.key)))
    },
    zusatz: cadZusatz(C, opt)
  };
  return out;
}
