/* ===================================================================
   Digital DATCOM im Rechner: Geometrie → Eingabedateien → Rechenläufe → Kennwerte → Vorrang vor den Formeln
   - Geometrie wahlweise aus dem Rechner (Eingaben) oder aus dem CATIA-Modell (STEP, step.js); fehlende Teile
     (z. B. Leitwerk) kommen aus dem Rechner. Jede Größe trägt ihre Quelle: c CATIA, r Rechner-Geometrie,
     i Eingabe, f Rechner-Formel, a Annahme, d Digital DATCOM, p Profilpolare des Rechners.
   - DATCOM rechnet das ganze Flugzeug (Rumpf, Flügel, Leitwerke, Abwind, Dämpfung) nur mit geradem Trapezflügel
     (AFFDL-TR-79-3032 Tab. 2, datcom.f M10O12). Der Flügel geht deshalb als flächen-, spannweiten- und MAC-gleiches
     Trapez ein (Lauf „voll“). DATCOMs eigene Methode für Knickflügel (TYPE 3) ist für stark gepfeilte Knickflügel gemacht
     (Beispiel 2: 75°/55°); für unsere gestreckten Flügel mit ungepfeiltem Innenflügel liefert sie NaN, bei 5–30° Pfeilung
     innen C_Lα ≈ 0,7/rad (Prüfung 06.12.2026) – sie wird deshalb nicht gerechnet (früher Lauf „knick“).
   - α-Tabelle je Entwurf (dcmAlphaTabelle): beginnt unter dem Nullauftriebswinkel des Flügels und hat höchstens 19 Werte,
     sonst werden C_lp, C_np und C_Yp falsch. C_Lq, C_mq, C_Lα̇, C_mα̇ rechnet DATCOM beim ersten α der Tabelle; dafür
     läuft nach „voll“ ein zweiter Durchgang „daempfung“, dessen Tabelle beim Reiseflug-α beginnt (dcmLaeufeNach).
   - C_nβ und C_Yβ des Rumpfes (Bild 5.2.3.1-8, Querschnitt bei x₀) gelten für übliche Rümpfe; Gondel mit dünnem
     Leitwerksträger als ein Körper liegt weit außerhalb. Der Rumpfanteil kommt deshalb aus dem Lauf „gondel“ (Flügel und
     Gondel ohne Träger).
   - Unter Re ≈ 2,7·10⁵ ist DATCOMs Profilmodul außerhalb seines Bereichs (Re wird festgehalten, Warnung in
     datcom.out); Profilauftriebsanstieg und c_a,max kommen deshalb aus den Polaren des Rechners (Quelle p), bei der
     Reynoldszahl der Flächen, die an DATCOM gehen (im CATIA-Weg der gemessenen). Zum Vergleich rechnen „voll_rein“
     (DATCOMs eigenes Profilmodul) und „antrieb“ (mit Propeller); sie gehen nicht in die Rechnung ein, ihren Unterschied
     zu „voll“ zeigt die Ansicht DATCOM unter dem Vergleich mit dem Rechner.
   - Widerstand und c_A,max: laut Handbuch nicht für Flugleistungen gedacht bzw. Reynoldsbereich ab 3·10⁶ –
     nur Vergleich, Vorrang wählbar. Seitenruder: keine DATCOM-Methode.
   - Jeder Lauf rechnet genau eine Machzahl (Prüfung 06.12.2026): mit mehreren Machzahlen in einem Fall hängen
     manche Ergebnisse davon ab, welche anderen Machzahlen dabeistehen (Bauteil-C_mq bis 7 %, Komplettflugzeug bei
     großem α bis 2 %). DATCOM bekommt mindestens Mach 0,02 (darunter kann die Profil-Iteration SLOPE hängen).
   =================================================================== */
const DCM_RAD = 180 / Math.PI;
// Quellen (Kürzel → Bezeichnung)
const DCM_QUELLEN = { c: 'CATIA', r: 'Rechner (Geometrie)', i: 'Eingabe', f: 'Rechner (Formel)', a: 'Annahme', d: 'Digital DATCOM', p: 'Rechner (Profilpolare)' };
// Nullauftriebswinkel des Profils (Grad) nach der Theorie dünner Profile aus der Skelettlinie der Koordinaten, die DATCOM
// bekommt (stückweise linear, genau integriert). Prüfung 07.12.2026 an den 34 Profilen der Datenbank: 0 bis 0,7° (Median 0,3°)
// tiefer als DATCOMs eigener Wert, stark gewölbte Profile (S1223, S1210, E423, FX 63-137, MH 114) 1,0 bis 2,2° tiefer – für
// den Beginn der α-Tabelle liegt der Fehler also auf der sicheren Seite.
function dcmNullauftrieb(pr) {
  let s = 0;
  for (let i = 0; i + 1 < pr.x.length; i++) {
    const x0 = pr.x[i], x1 = pr.x[i + 1]; if (!(x1 > x0)) continue;
    const k = ((pr.yo[i + 1] + pr.yu[i + 1]) - (pr.yo[i] + pr.yu[i])) / (2 * (x1 - x0)), t0 = Math.acos(1 - 2 * x0), t1 = Math.acos(1 - 2 * x1);
    s += k * ((Math.sin(t1) - Math.sin(t0)) - (t1 - t0));
  }
  return -s / Math.PI * DCM_RAD;
}
// Anstellwinkel der Rechenläufe (Rumpfachse, Grad) je Entwurf; Bedingungen aus datcom.f (SUBRYW, SUBHYW, TBFUNX; Prüfung 06.12.2026):
// - höchstens 19 Werte: SUBRYW und SUBHYW (C_lp, C_np, C_Yp von Flügel und Höhenleitwerk) fügen eine Nullauftriebsstelle in
//   die Tabelle ein und schreiben dabei bis Index NALPHA+1 in Felder mit 20 Plätzen (CLSUB, ALSCH2). Mit 20 Werten läuft das
//   über: C_lp mit falschem Vorzeichen oder Polstelle (Standardentwurf bei 10,6 m/s: +15,9 statt −0,6).
// - erster Winkel: Flügel sicher im Abtrieb. Nur wenn C_A,Flügel(α₁) ≤ 0 ≤ C_A,Flügel(α_N), nimmt DATCOM den Auftriebsanstieg
//   für C_lp (CLACLO) wirklich am Nullauftriebswinkel; sonst setzt es eine geschätzte Nullstelle vor die Tabelle.
//   α₁ ≤ α₀,Flügel − 3° mit α₀,Flügel = α₀,Profil − Einstellwinkel − 0,4·Verwindung (α₀,Profil: dcmNullauftrieb).
// - letzter Winkel: hinter dem Abriss, aber bevor DATCOMs Flügel-C_A danach wieder unter null fällt (sonst verlängert TBFUNX
//   die Nullstellensuche über die letzten Punkte und findet den Winkel dort). Abriss bei α₀,Flügel + c_a,max/c_lα + 1,5…3°:
//   α_N = α₀,Flügel + min(19°, c_a,max/c_lα + 5°), mit c_a,max und c_lα (je Grad) aus den Polaren wie in der DATCOM-Eingabe
//   (c_lα begrenzt wie in den Formeln, foilSlope); mindestens 2° (Reiseflug des Rechners bei 0°). Prüfung an den 34 Profilen der
//   Datenbank, Grundriss Rechteck-Trapez und Trapez (Schlussprüfung 2): Flügel allein am Tabellenende überall mit C_A 0,59…1,88;
//   bei S1223, S1210, E423 und HT 14 endet die Tabelle vor DATCOMs C_A,max (dann gilt für c_A,max die Formel). Früher fielen
//   S1223 und S1210 schon ab α₀ + 15° in den Abtrieb – das kam vom ungeklemmten c_lα der Polare (14,4 bzw. 12,0/rad, DK1).
// - um den Reiseflug (beim Rechner Rumpf in Flugrichtung, α = 0) Schritte von 1° zwischen −4° und 4°.
// - am Abriss Schritte von 1° (ganze Grad von α_A + 1° bis α_A + 4°, α_A = α₀,Flügel + c_a,max/c_lα): DATCOMs C_A,max des
//   Komplettflugzeugs liegt bei α_A + 2…3° (Prüfung 07.12.2026 an den 34 Profilen der Datenbank, Grundriss Rechteck-Trapez und
//   Trapez, Tabelle mit 0,5°: 62 von 68 Fällen; S1210 +4°, S1223 +5° am Tabellenende, E423 mit unbrauchbarer Polare). Mit Schritten
//   von 1,5–2° traf der größte Tabellenwert das Maximum nur grob: c_A,max bis 3 % kleiner als mit der früheren festen Tabelle
//   (1° von −4° bis 12°; Standardentwurf 1,396 statt 1,401, NACA 0012 1,104 statt 1,125; Gegenprüfung D1), mit 1° im Mittel gleich.
// - dazwischen und außen gleichmäßig, so fein, wie 19 Werte erlauben.
function dcmAlphaTabelle(G) {
  const w = G.fluegel, a0 = dcmNullauftrieb(w.profil) - (w.iw || 0) - 0.4 * (w.twist || 0);
  const sw = G.sektion && G.sektion.w, iR = G.flug.iReise, ca = sw && sw.clalpa ? sw.clalpa[iR] : NaN, cm = sw && sw.clmax ? sw.clmax[iR] : NaN;
  const pol = fin(ca) && ca > 0 && fin(cm) && cm > 0, dA = pol ? Math.min(19, cm / ca + 5) : 19;
  const lo = Math.min(-4, Math.floor(a0 - 3)), hi = Math.max(2, Math.ceil(a0 + dA)), dicht = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
  if (pol) for (let a = Math.ceil(a0 + cm / ca + 1); a <= a0 + cm / ca + 4; a++) dicht.push(a);
  // feste Stützstellen (ganze Grad): Anfang, Ende, 1°-Bereiche; die Lücken dazwischen gleichmäßig mit höchstens s Grad Abstand
  const fest = [...new Set([lo, ...dicht.filter(a => a > lo && a < hi), hi])].sort((a, b) => a - b);
  for (let s = 2; s < 100; s++) {
    const t = [...fest];
    for (let i = 1; i < fest.length; i++) { const a = fest[i - 1], b = fest[i], n = Math.ceil((b - a) / s); for (let k = 1; k < n; k++) t.push(Math.round(2 * (a + k * (b - a) / n)) / 2); }
    const u = [...new Set(t)].sort((a, b) => a - b);
    if (u.length <= 19) return u;
  }
  return fest;
}

// Profil für DATCOM: ≤ 50 gemeinsame x/c-Stellen, 0 / 0,001 / 0,002 / 0,003 an der Nase (Handbuch Anh. B),
// Hinterkante geschlossen (y = 0 bei x = 0 und 1; dicke Endleiste linear auf null gezogen)
function dcmProfil(f, n = 46, yAt) {
  // yAt(x, 'o'|'u'): eigene Ober-/Unterseite (gemessene Schnitte); sonst aus den Selig-Koordinaten der Datenbank
  const pts = foilDat(f), xs = [0, 0.001, 0.002, 0.003], yU = x => (yAt ? yAt(x, 'o') : datYu(pts, x)), yL = x => (yAt ? yAt(x, 'u') : datYl(pts, x));
  const t0 = Math.acos(1 - 2 * 0.006) / Math.PI, m = n - xs.length;
  for (let k = 0; k < m; k++) { const t = t0 + (1 - t0) * k / (m - 1); xs.push(0.5 * (1 - Math.cos(Math.PI * t))); }
  xs[xs.length - 1] = 1;
  const yu1 = yU(1), yl1 = yL(1), yu0 = yU(0), yl0 = yL(0), y0 = (yu0 + yl0) / 2;
  const yo = xs.map(x => yU(x) - y0 - x * (yu1 - y0)), yu = xs.map(x => yL(x) - y0 - x * (yl1 - y0));
  yo[0] = yu[0] = 0; yo[yo.length - 1] = yu[yu.length - 1] = 0;
  const dick = x => yU(x) - yL(x);
  let tc = 0, xtc = 0; for (let i = 0; i < xs.length; i++) { const t = yo[i] - yu[i]; if (t > tc) { tc = t; xtc = xs[i]; } }
  // Hinterkantenwinkel wie im Handbuch (Dicke in % der Tiefe bei 90/95/99 %)
  const t90 = dick(0.9) * 100, t95 = dick(0.95) * 100, t99 = dick(0.99) * 100;
  return { key: f && f.key, name: f && f.name, x: xs, yo, yu, tc, xtc, phete: 0.5 * (t90 - t99) / 9, phetep: 0.5 * (t95 - t99) / 4, dick };
}
// Gleichwertiges Trapez: gleiche Spannweite, Fläche und mittlere Flügeltiefe; t/4-Linie mit gleicher Pfeilung durch den
// t/4-Punkt der echten MAC (gleicher Neutralpunkt des Flügels). q = c̄·3h/(2S) liegt zwischen 0,75 (Rechteck) und 1 (Spitze).
function dcmTrapez(S, b, mac, xqMac, tanL) {
  const h = b / 2, q = clamp(mac * 3 * h / (2 * S), 0.7501, 0.9999);
  const lam = ((2 * q - 1) - Math.sqrt(Math.max(0, 4 * q - 3))) / (2 * (1 - q));
  const cr = S / (h * (1 + lam)), ct = lam * cr, yMac = b / 6 * (1 + 2 * lam) / (1 + lam);
  const xq0 = xqMac - yMac * tanL, tanLE = tanL + cr * (1 - lam) / (4 * h);
  return { cr, ct, lam, h, yMac, xLE0: xq0 - cr / 4, pfeilVK: Math.atan(tanLE) * DCM_RAD, tanLE };
}
// Rumpf als ≤ 20 Stationen: x, Fläche S, Umfang P, halbe Breite R, Ober- und Unterkante ZU, ZL
function dcmRumpfStationen(list) {
  const st = list.filter(s => Number.isFinite(s.x)).sort((a, b) => a.x - b.x);
  const out = []; for (const s of st) if (!out.length || s.x - out[out.length - 1].x > 1e-4) out.push(s);
  if (out.length > 20) throw new Error('DATCOM erlaubt höchstens 20 Rumpfstationen');
  return { x: out.map(s => s.x), S: out.map(s => s.S), P: out.map(s => s.P), R: out.map(s => s.R), ZU: out.map(s => s.zu), ZL: out.map(s => s.zl) };
}
const dcmKreis = (x, r, zm) => ({ x, S: Math.PI * r * r, P: 2 * Math.PI * r, R: r, zu: zm + r, zl: zm - r });

// Fluggeschwindigkeiten der Rechenläufe: Mindestfahrt + 10 %, Reise, Mitte, Höchstfahrt (Mach und Re je Meter).
// DATCOM bekommt mindestens Mach DCM_MACH_MIN: darunter kann seine Profil-Iteration (SLOPE, ohne Iterationsgrenze)
// endlos laufen oder NaN liefern (Prüfung 06.12.2026: Mach 0,001 hängt, 0,002–0,005 verfälscht, 0,01–0,2 stetig).
// Die Reynoldszahl bleibt die echte; zwischen Mach 0,02 und 0,1 ändern sich die Beiwerte um weniger als 1 %.
const DCM_MACH_MIN = 0.02;
function dcmFlug(C) {
  const P = C.P, a = Math.sqrt(1.4 * 287.05 * (C.tFly + 273.15)), vs = fin(C.vs) ? C.vs : 0.7 * P.v;
  if (!(P.v > 0) || !fin(a) || !(C.nu > 0)) throw new Error('Reisegeschwindigkeit oder Luftzustand ungültig – DATCOM kann nicht rechnen.');
  const vv = [...new Set([Math.max(1.1 * vs, 0.6 * P.v), P.v, 0.5 * (P.v + P.vmax), P.vmax].filter(v => fin(v) && v > 0).map(v => Math.round(v * 100) / 100))].sort((x, y) => x - y);
  const iReise = vv.indexOf(Math.round(P.v * 100) / 100);
  // α-Tabelle: je Entwurf aus der Flügelgeometrie (dcmAlphaTabelle in dcmLaeufe), nicht hier
  return { v: vv, mach: vv.map(v => Math.max(v / a, DCM_MACH_MIN)), machAngehoben: vv.some(v => v / a < DCM_MACH_MIN), re: vv.map(v => v / C.nu), iReise, a, rho: C.rho, nu: C.nu, hoehe: C.hFly, tC: C.tFly };
}

/* ---------- DATCOM-Geometrie aus dem Rechner ----------
   Alles in m und Grad, Achsen wie im Rechner (x nach hinten ab Rumpfnase, z nach oben) = DATCOM-Achsen.
   q: Quelle je Block; werte: Zeilen für die Anzeige [Gruppe, Größe, DATCOM-Name, Wert, Einheit, Quelle]. */
function dcmGeoRechner(C) {
  const P = C.P, pf = C.pf, g = C.bal.g, tg = C.tail, cf = C.cfg, np = C.np || C.bal.np, h = pf.b / 2;
  const iw = cadIncidence(C), fw = C.foil0 || C.foil, fl = dcmFlug(C);
  const le = cadWingPt(C, 0, 0, 0);                                        // Wurzel-Vorderkante, um t/4 gedreht wie in CATIA
  const rF = P.fusD / 2;
  const fluegel = {
    q: 'r', iw, xLE0: le[0], zLE0: le[2], S: pf.S, b: pf.b, mac: pf.mac, xMac: g.xmac, sse: h - rF,
    typ: pf.type === 'rect_taper' && pf.e > 0.01 && pf.e < 0.99 ? 'knick' : 'trapez',
    cr: pf.cr, ct: pf.ct, cb: pf.type === 'rect_taper' ? pf.chordAt(pf.e) : pf.ct, yKnick: pf.type === 'rect_taper' ? pf.e * h : 0,
    pfeilVKi: Math.atan(pf.tanL + (pf.type === 'taper' ? (pf.cr - pf.ct) / (4 * h) : 0)) * DCM_RAD,
    pfeilVKa: Math.atan(pf.tanL + (pf.type === 'rect_taper' ? (pf.cr - pf.ct) / (4 * (1 - pf.e) * h) : pf.type === 'taper' ? (pf.cr - pf.ct) / (4 * h) : 0)) * DCM_RAD,
    vi: pf.type === 'rect_taper' ? 0 : (P.dihedral || 0), va: P.dihedral || 0, sVa: pf.type === 'rect_taper' ? (1 - pf.e) * h : h,
    twist: -(P.washout || 0), tanL: pf.tanL,
    profil: dcmProfil(fw), ellip: pf.type === 'ellip'
  };
  fluegel.trapez = dcmTrapez(pf.S, pf.b, pf.mac, g.xmac + pf.mac / 4, pf.tanL);
  // t/4 der Wurzel in derselben Höhe wie beim gebauten Flügel (Flügelsitz: um dz angehoben, layout.js wingSeat)
  fluegel.trapez.zLE0 = g.zw + wingSeat(C).dz + 0.25 * fluegel.trapez.cr * Math.sin(iw * DEG);
  // Rumpf: Gondel bzw. Seglerrumpf aus der Kontur, Träger als Rohr bis zum Leitwerksfuß (eine Röhre, DATCOM kennt nur einen Körper)
  const fu = g.fus, st = [];
  if (fu.glider) {
    const xs = [0, 0.02, 0.06, 0.13, 0.25, 0.45, 0.7, 1].map(t => t * fu.n1).concat([fu.t0, ...[0.15, 0.35, 0.55, 0.75, 0.9, 1].map(t => fu.t0 + t * (fu.L - fu.t0))]);
    for (const x of xs) { const s = fusAt(fu, x), r = s.d / 2; st.push({ x, S: Math.PI * r * r, P: 2 * Math.PI * r, R: r, zu: s.top, zl: s.bot }); }
  } else {
    const xs = [0, 0.02, 0.08, 0.18, 0.35, 0.6, 1].map(t => t * fu.n1).concat([fu.t0, ...[0.33, 0.66, 1].map(t => fu.t0 + t * (fu.L - fu.t0))]);
    for (const x of xs) { const s = fusAt(fu, x), r = s.d / 2; st.push({ x, S: Math.PI * r * r, P: 2 * Math.PI * r, R: r, zu: s.top, zl: s.bot }); }
    if (cf.nBoom === 1 && g.xTail > fu.L + 0.05) {
      const rb = P.boomD / 2;
      for (const x of [fu.L + 0.03, 0.5 * (fu.L + g.xTail), g.xTail]) st.push(dcmKreis(x, rb, g.zBoomAt(x)));
    }
  }
  const rumpf = { q: 'r', ...dcmRumpfStationen(st), traeger: cf.nBoom === 1, zwilling: cf.fus === 'twin' };
  // Gondel mit hoch liegendem Träger: keine Wölbung angeben (ZU/ZL), sonst springt die Körpermittellinie am Gondelende auf die Trägerachse
  if (rumpf.traeger) { rumpf.ZU = null; rumpf.ZL = null; }
  // letzte Station der Gondel vor dem angehängten Träger (Lauf „gondel“, dcmGondelEnde); ohne Träger am Körper (Segler, Doppelträger)
  // −1, damit dort nie die Schätzung aus den Stationen greift; im CATIA-Weg (Rumpf aus der STEP-Datei) aus den Stationen geschätzt
  rumpf.iGondel = !fu.glider && cf.nBoom === 1 && g.xTail > fu.L + 0.05 ? rumpf.x.findIndex(x => Math.abs(x - fu.L) < 1e-6) : -1;
  // Leitwerke: Höhenleitwerk rechteckig; Seitenleitwerk als flächentreues Trapez des Rechners (tailGeom: Wurzel c_W, Spitze
  // 0,62·c_W, Vorderkante um 0,32·Höhe zurück) wie in CATIA gebaut (Fehlerliste F1)
  const ih = htIncidence(C).ihL;                                          // belastet, wie im Reiseflug (cad.js htIncidence)
  const hlw = { q: 'r', cr: tg.ch, ct: tg.ch, s: tg.bh / 2, se: tg.bh / 2 - (cf.tail === 'cross' && cf.nBoom === 1 ? P.boomD / 2 : 0), pfeilVK: 0, xLE0: g.xhLE, zLE0: g.zH, ih, profil: dcmProfil(C.tfoil), naca: dcmNaca(C.tfoil) };
  // n_S gleiche Seitenleitwerke (Doppelträger: 2) als eines mit der Gesamtfläche und derselben Streckung: Tiefen und Höhe je ·√n_S,
  // gleiche Vorderkantenpfeilung, Endleiste der Wurzel fest; Wurzel so tief gesetzt, dass die mittlere Tiefe (MAC, Druckpunkt) in
  // derselben Höhe liegt wie bei einer Flosse (sonst wachsen die Hebel für C_lβ und C_lr; DATCOM-C_lβ dann wie Flügel-Rumpf-Höhen-
  // leitwerk + 2 × Anteil einer Flosse). Mit doppelter Tiefe bei gleicher Höhe hätte es die halbe Streckung und zu wenig
  // Auftriebsanstieg (C_nβ 43 % zu klein, Schlussprüfung 06.12.2026)
  // zFuss, sFlosse: Fuß und Höhe einer echten Flosse (Lauf „seite“, Endscheibenwirkung des Höhenleitwerks; nicht der abgesenkte Ersatzfuß)
  const kS = Math.sqrt(tg.nFin), cR = kS * tg.cvR, lamS = tg.cvT / tg.cvR, zMacS = tg.bv * (1 + 2 * lamS) / (3 * (1 + lamS));
  const slw = { q: 'r', cr: cR, ct: kS * tg.cvT, s: kS * tg.bv, se: kS * tg.bv, pfeilVK: Math.atan(g.vSw) * DCM_RAD, xLE0: g.xvTE - cR, zLE0: g.zV0 + (1 - kS) * zMacS, zFuss: g.zV0, sFlosse: tg.bv, n: tg.nFin, profil: dcmProfil(C.tfoil), naca: dcmNaca(C.tfoil) };
  // Ruder (gleiche Begrenzungen wie controls.js)
  const Ee = clamp(P.elevCf, 0.1, 1), e0 = clamp(P.ailEta0, 0.1, 0.95), e1 = clamp(P.ailEta1, e0 + 0.02, 1), Ea = clamp(P.ailCf, 0.05, 0.6);
  const tH = hlw.profil.dick(1 - Ee) * tg.ch;
  // Höhenruder mit der Aussparung um Träger bzw. Seitenleitwerk wie in der Ruderrechnung (controls.js ctrlCuts; Doppelträger an den Trägern)
  const yA = Ee >= 0.999 ? 0 : ctrlCuts(C).yC;
  const hoehenruder = Ee >= 0.999 ? { pendel: true, q: 'i' } : { q: 'i', spanfi: cf.fus === 'twin' ? 0 : Math.max(yA, hlw.s - hlw.se), spanfo: cf.fus === 'twin' ? hlw.s - yA : hlw.s, chrdfi: Ee * tg.ch, chrdfo: Ee * tg.ch, E: Ee, tc: tH, cb: tH / 2, phete: hlw.profil.phete, phetep: hlw.profil.phetep, deltas: dcmRuderwinkel(P.elevMax) };
  const T = fluegel.trapez, cT = e => T.cr * (1 - (1 - T.lam) * e);
  const querruder = { q: 'i', e0, e1, E: Ea, spanfi: e0 * h, spanfo: e1 * h, chrdfi: Ea * cT(e0), chrdfo: Ea * cT(e1), phete: fluegel.profil.phete, deltas: dcmQuerruderwinkel(P.ailMax) };
  // Propeller (nur Zugpropeller in der Nase; DATCOM PROPWR gilt für Propeller vor dem Flügel)
  let propeller = null;
  if (cf.mot === 'nose' && C.lvl && typeof propGeometry === 'function') {
    const pg = propGeometry(P), q = 0.5 * C.rho * P.v * P.v;
    propeller = { q: 'r', x: g.xProp, z: g.zP, r: pg.R, blaetter: pg.B, beta75: pg.beta(0.75) * RAD, bw3: pg.c(0.3), bw6: pg.c(0.6), bw9: pg.c(0.9), ct: C.lvl.Dtot / (q * pf.S) };
  }
  // Profilwerte bei den Tiefen des Rechners: Flügel MAC, Höhenleitwerk (Rechteck) seine Tiefe, Seitenleitwerk eine echte Flosse (≈ MAC 0,81·c_W)
  const sektion = dcmSektion(C, fl, pf.mac, tg.ch, 0.81 * tg.cvR);
  return {
    v: 1, modus: 'rechner', flug: fl, ref: { S: pf.S, cbar: pf.mac, b: pf.b }, cg: { x: C.bal.xcg, z: C.bal.zcg, q: 'f' },
    fluegel, rumpf, hlw, slw, hoehenruder, querruder, propeller, sektion,
    hinweise: [
      ...(fluegel.typ === 'knick' ? ['Flügel mit Knick: das Komplettflugzeug rechnet DATCOM nur mit geradem Trapezflügel; der Flügel geht als flächen-, spannweiten- und MAC-gleiches Trapez ein (Lauf „voll“). DATCOMs eigene Methode für Knickflügel gilt nur für stark gepfeilte Flügel und liefert für diesen Grundriss keine brauchbaren Zahlen (NaN, mit Pfeilung des Innenflügels C_Lα ≈ 0,7/rad); sie wird nicht gerechnet.'] : []),
      ...(fluegel.ellip ? ['Elliptischer Flügel: DATCOM kennt nur Trapez- und Knickflügel; gerechnet wird das gleichwertige Trapez.'] : []),
      ...(pf.type === 'rect_taper' && P.washout ? ['Verwindung: im Rechner nur am Außenflügel, DATCOM verteilt sie linear über die ganze Halbspannweite.'] : []),
      ...(rumpf.traeger ? ['Rumpf und Träger als ein Körper (DATCOM kennt nur einen Rumpf); der Träger geht als Rohr bis zum Leitwerksfuß ein. Nur für C_nβ und C_Yβ des Rumpfes rechnet DATCOM die Gondel ohne Träger (Lauf „gondel“): mit dem langen, dünnen Träger lägen seine Rumpfmethoden weit außerhalb ihres Bereichs.'] : []),
      ...(rumpf.zwilling ? ['Doppelträger: DATCOM kennt keine Leitwerksträger neben dem Rumpf; gerechnet wird nur die Gondel.'] : []),
      ...(tg.nFin > 1 ? [`${tg.nFin === 2 ? 'Zwei' : tg.nFin} Seitenleitwerke: DATCOM rechnet ein Ersatz-Seitenleitwerk mit der Gesamtfläche und derselben Streckung (Tiefen und Höhe je ·√${tg.nFin}, Endleiste der Wurzel fest, mittlere Tiefe in derselben Höhe wie bei einer Flosse).`] : []),
      ...(fl.machAngehoben ? [`Machzahl für DATCOM auf mindestens ${String(DCM_MACH_MIN).replace('.', ',')} angehoben (darunter kann DATCOM hängen bleiben); die Reynoldszahl bleibt die echte, der Unterschied in den Beiwerten liegt unter 1 %.`] : []),
      'Flügel als Mitteldecker in den Längsbeiwerten (DATCOM-Annahme); die Lage geht nur in Seitenbeiwerte und Abwind ein.'
    ]
  };
}
// Profilwerte aus den Polaren des Rechners (je Machzahl der Läufe, fl = dcmFlug) bei der Reynoldszahl der Flächen, die an DATCOM gehen:
// cW, cH, cV mittlere Tiefen (MAC) von Flügel, Höhenleitwerk und einer echten Flosse. Rechner-Weg mit den Tiefen des Rechners, CATIA-Weg
// mit den gemessenen (früher auch dort die des Rechners: Das Ergebnis hing über die Reynoldszahl an Flügelmaßen, die der Fingerabdruck
// im CATIA-Modus nicht enthält; Schlussprüfung 2, N25). C.foil: mit ebenen Modulen das Facettenprofil. Auftriebsanstieg je Grad mit
// denselben Grenzen wie in den Formeln (foilSlope: Flügel 5,2…7,0, Leitwerke 5,0…6,8 je rad); ungeklemmt bekam DATCOM z. B. für S1223
// 14,4/rad: C_Lα ×1,8, Neutralpunkt 14 % MAC zu weit vorn, α-Tabelle zu kurz (Schlussprüfung 2, DK1). Die Grenze trifft auch
// verlässliche Polaren (AtlantikSolar, MH 139F: 7,97/rad bei Konfidenz 1,00 → 7,0; siehe core.js foilSlope). klemme: nur wenn die
// Grenzen die Steigung im Reiseflug ändern, je Fläche (w, h, v) die Steigung der Polare und die an DATCOM je rad mit der Konfidenz der
// Anpassung (Hinweis in der Ansicht DATCOM); sonst fehlt das Feld, die Geometrie bleibt wie bisher
function dcmSektion(C, fl, cW, cH, cV) {
  const sekt = (f, mode, c) => fl.v.map(v => foilMeta(f, mode, v * c / C.nu));
  const sw = sekt(C.foil, C.mode, cW), sh = sekt(C.tfoil, 'free', cH), sv = sekt(C.tfoil, 'free', cV);
  const sek = {
    q: 'p',
    w: { clalpa: sw.map(m => foilSlope(m, 'wing') * DEG), clmax: sw.map(m => m.clmax), cmo: sw[fl.iReise].cm, a0: sw[fl.iReise].a0 },
    h: { clalpa: sh.map(m => foilSlope(m, 'tail') * DEG), clmax: sh.map(m => m.clmax) },
    v: { clalpa: sv.map(m => foilSlope(m, 'tail') * DEG) }
  };
  const klemme = {};
  for (const [k, s, art] of [['w', sw, 'wing'], ['h', sh, 'tail'], ['v', sv, 'tail']]) {
    const m = s[fl.iReise], an = m ? foilSlope(m, art) : NaN;
    if (m && fin(m.slope) && fin(an) && an !== m.slope) klemme[k] = { polare: m.slope, an, konf: m.conf };
  }
  if (Object.keys(klemme).length) sek.klemme = klemme;
  return sek;
}
// NACA-Bezeichnung für die DATCOM-Steuerkarte (nur vierstellige Profile der Datenbank)
function dcmNaca(f) { const m = f && /^naca(\d{4})$/.exec(f.key || ''); return m ? m[1] : null; }
function dcmRuderwinkel(max) { const m = clamp(Math.round(max || 25), 10, 30), s = [0.25, 0.5, 0.75, 1].map(k => Math.round(k * m)); return [...s.map(v => -v).reverse(), 0, ...s]; }
function dcmQuerruderwinkel(max) { const m = clamp(Math.round(max || 20), 5, 30); return [0.2, 0.4, 0.6, 0.8, 1].map(k => Math.max(1, Math.round(k * m))); }

/* ---------- DATCOM-Geometrie aus dem CATIA-Modell (STEP) ----------
   Im Hintergrundprozess: dcmStepLesen (Datei zerlegen, Rollen der Teile vorschlagen) und dcmStepGeometrie (Flächen
   abtasten, Flügel, Leitwerke und Rumpf ausmessen, step.js). Das Ergebnis „ext“ ist kompakt und ohne Funktionen
   (geht per postMessage zurück). Auf der Seite baut dcmGeoStep daraus dieselbe Geometrie wie dcmGeoRechner. */
function dcmStepLesen(text, name, fortschritt) {
  const f = fortschritt || (() => {}), t0 = Date.now();
  const model = stpParse(text);
  f(0.3, 'Baugruppe, Einheiten und Teile …');
  const asm = stpAssembly(model);
  // Abmessungen der Teile aus einer groben Abtastung aller Körper (stpBodyBoxes; die Kantenecken allein ergäben bei Dreh- und
  // B-Spline-Flächen zu kleine, bei Teilbögen zu große Quader); dieselben Quader nutzt die Zuordnung nach Geometrie
  const boxen = stpBodyBoxes(model, asm, { onProgress: (d, n) => f(0.32 + 0.13 * d / Math.max(1, n), `Abmessungen der Teile (${d} von ${n} Flächen) …`) });
  const zu = stpClassify(asm, model, { boxes: boxen });
  const teile = asm.instances.map(inst => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let ca = false;                                                       // ein Körper nur mit dem Kantenquader (ungefähr)
    for (const b of inst.bodies) {
      const bb = boxen.get(b.key);
      if (!bb) { if (b.faceIds && b.faceIds.length) ca = true; continue; }
      if (!bb.genau) ca = true;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], bb.lo[k]); hi[k] = Math.max(hi[k], bb.hi[k]); }
    }
    return { key: inst.key, name: inst.name || inst.key, beschreibung: inst.description || '', bbox: fin(lo[0]) && fin(hi[0]) ? [...lo, ...hi] : null, bboxCa: ca,
      flaechen: inst.bodies.reduce((s, b) => s + (b.faceIds ? b.faceIds.length : 0), 0), koerper: inst.bodies.length, rolle: zu.instances[inst.key] || 'other', grund: (zu.reasons && zu.reasons[inst.key]) || '' };
  });
  // Kopf: nur Zeitstempel und Schema (FILE_NAME enthält auch Autor und Firma – die werden nicht übernommen)
  const fnm = model.header && model.header.name, sch = model.header && model.header.schema;
  const flach = v => (Array.isArray(v) ? v.reduce((a, x) => a.concat(flach(x)), []) : [v]);
  const datum = Array.isArray(fnm) && typeof fnm[1] === 'string' ? fnm[1].slice(0, 19) : '';
  const schema = sch ? String(flach(sch)[0] || '').split(/[\s{]/)[0] : '';
  // Meldungen der Baugruppe (dcmStepMeldungen): Vollständigkeit und Flächenzahl getrennt, fehlende Lagen gezählt
  const wa = asm.warnings || [], ohneLage = wa.filter(t => /keine Lage gefunden/.test(t)).length;
  return { modell: { model, asm, zu }, teile, info: { schema, datum, einheit: asm.unitName || '', ms: Date.now() - t0, entitaeten: model.count,
    vollstaendig: model.complete !== false, flaechen: asm.nFaces, ohneLage, nWarnungen: wa.length, warnungen: wa.filter(t => !/keine Lage gefunden/.test(t)).slice(0, 10) } };
}
// Tragfläche kompakt: Grundriss (Abschnitte zwischen den Knicken), Lage, Einstellwinkel, Profile an Wurzel, Knicken, Spitze;
// anzahl: Zahl gleicher Flächen im Modell (mehrere Seitenleitwerke, ausgemessen ist eines)
function dcmStepFlaeche(x) {
  if (!x || !x.halves || !x.halves.length || !fin(x.area) || !(x.area > 0)) return null;
  const h0 = x.halves[0], v = !!x.vertical;
  const panels = (h0.panels || []).map(p => ({ sIn: p.sIn, sOut: p.sOut, cIn: p.chordIn, cOut: p.chordOut, pfeilVK: p.sweepLE, pfeilT4: p.sweepC4, vform: fin(p.dihedral) ? p.dihedral : 0, iIn: p.incIn, iOut: p.incOut, flaeche: p.area }));
  const profile = (x.profiles || []).map(p => ({ s: p.sTarget, xc: Array.from(p.xc), o: Array.from(p.upper), u: Array.from(p.lower), tc: p.tc, xtc: p.xtc, woelbung: p.camber }));
  return { senkrecht: v, b: x.span, s: v ? x.span : x.span / 2, S: x.area, mac: x.mac, xMac: x.xLEmac, zMac: v ? x.sMac : x.zLEmac, sMac: x.sMac,
    cr: x.rootChord, ct: x.tipChord, xLE0: x.rootLE[0], zLE0: v ? h0.sRoot : x.rootLE[1], iw: x.rootInc, twist: x.twist, se: x.semiSpanExposed, sWurzel: h0.sRoot,
    knicke: (h0.breaks || []).slice(), panels, profile, haelften: x.halves.length, anzahl: x.count > 1 ? x.count : 1,
    asym: x.asymmetry ? { b: x.asymmetry.span, cr: x.asymmetry.rootChord, ct: x.asymmetry.tipChord } : null, teile: (x.parts || []).slice(0, 20), hinweise: (x.warnings || []).slice(0, 10) };
}
// Rumpfachse (z) aus Schnitten [{R, zu, zl}]: Mitte zwischen Ober- und Unterkante als Median über alle Schnitte mit mindestens
// 98 % der größten halben Breite R. Gewählt wird nach der Breite, nicht nach der Fläche: ein Buckel oben oder unten (z. B. der
// Trägeransatz auf der Gondel, eine Hutze) vergrößert die Fläche, aber nicht die Breite. Nach der Fläche gewählt, bestimmt schon
// ein etwas größerer Buckel allein die Achse (Schlussprüfung S5: v1-Gondel mit 15 % größerem Trägerbuckel 5,5 mm statt 0)
function dcmStepAchse(st) {
  const ok = (st || []).filter(s => fin(s.R) && s.R > 0 && fin(s.zu) && fin(s.zl)), rMax = ok.reduce((a, s) => Math.max(a, s.R), 0);
  return stpMedian(ok.filter(s => s.R >= 0.98 * rMax).map(s => (s.zu + s.zl) / 2));
}
// Rumpf kompakt: DATCOM-Stationen (höchstens 20) mit Fläche, Umfang, halber Breite, Ober- und Unterkante. achseZ: Rumpfachse
// aus allen dichten Schnitten (dcmStepAchse)
function dcmStepRumpf(r) {
  if (!r || !r.datcom || r.datcom.length < 3) return null;
  const achseZ = dcmStepAchse((r.stations || []).map(s => ({ R: s.halfWidth, zu: s.zTop, zl: s.zBottom })));
  return { L: r.length, x0: r.xNose, Smax: r.maxArea, xSmax: r.xMaxArea, breite: r.maxWidth, hoehe: r.maxHeight, benetzt: r.wetted, volumen: r.volume, fehler: r.datcomMaxError, fugen: (r.seams || []).slice(0, 10), achseZ,
    st: r.datcom.map(s => ({ x: s.x, S: s.area, P: s.perimeter, R: s.halfWidth, zu: s.zTop, zl: s.zBottom })) };
}
// Rollen aus der Tabelle: ein umgestelltes Teil gilt wie ein eindeutig benanntes (stpClassify) – alle Körper folgen der neuen
// Rolle, nur Anbauteile (Staurohr, Ruderhorn, Kufe …: STP_BODY_EXCLUDE im Körpernamen) bleiben draußen. So folgen auch
// Körper, die nur wegen des Teilnamens auf „Sonstiges“ standen (z. B. „…FLUEGEL_SOLAR“, „RUMPF_AKKU“), der Wahl.
// Unverändert vorgeschlagene Teile behalten die Zuordnung ihrer Körper.
function dcmStepZuordnung(m, rollen) {
  const zu = { ...m.zu, instances: { ...m.zu.instances }, bodies: { ...(m.zu.bodies || {}) } };
  m.asm.instances.forEach((inst, i) => {
    const r = rollen && rollen[i];
    if (!r || r === m.zu.instances[inst.key]) return;
    zu.instances[inst.key] = r;
    for (const b of inst.bodies) {
      if (r !== 'other' && stpMatchName(b.name, [['other', STP_BODY_EXCLUDE]])) zu.bodies[b.key] = 'other';
      else delete zu.bodies[b.key];
    }
  });
  return zu;
}
function dcmStepGeometrie(m, rollen, fortschritt) {
  const f = fortschritt || (() => {}), t0 = Date.now();
  const zu = dcmStepZuordnung(m, rollen);
  f(0.55, 'Flächen abtasten …');
  const samples = stpSample(m.model, m.asm, { assignment: zu, onProgress: (d, n) => f(0.55 + 0.33 * d / Math.max(1, n), `Flächen abtasten (${d} von ${n}) …`) });
  f(0.9, 'Flügel, Leitwerke und Rumpf ausmessen …');
  const aus = dcmStepAusmessen(samples, zu);
  // rollen: die Rollen, mit denen gemessen wurde (dcmStepPasst vergleicht sie mit der Tabelle)
  return { einheit: m.asm.unitName || '', ms: Date.now() - t0, punkte: samples.stats.points, flaechen: samples.stats.faces, fehlflaechen: samples.stats.failed,
    rollen: m.asm.instances.map((inst, i) => (rollen && rollen[i]) || m.zu.instances[inst.key] || 'other'), ...aus };
}
// Flügel, Leitwerke und Rumpf aus den abgetasteten Punkten. Rumpf an der Wurzel von Flügel und Höhenleitwerk nur um die
// Mittelebene (stpCentralPart: Träger eines Doppelträgers zählen dort nicht, wie im Rechner-Weg); das Seitenleitwerk sucht
// seinen Fuß auf Rumpf und Trägern. Fehler beim Ausmessen gehen als Text mit (fehler), seitlich weggelassene Rumpfteile als seiten.
function dcmStepAusmessen(samples, zu) {
  const F = stpGather(samples, zu, 'fuselage'), Fm = stpCentralPart(F), fehler = {};
  const fl = (k, Fk) => { try { return dcmStepFlaeche(stpLiftingSurface(samples, zu, k, { fuselage: Fk })); } catch (e) { fehler[k] = String((e && e.message) || e); return null; } };
  let rumpf = null; try { rumpf = dcmStepRumpf(stpFuselage(samples, zu, { datcomMax: 17 })); } catch (e) { fehler.fuselage = String((e && e.message) || e); }
  return { fluegel: fl('wing', Fm), hlw: fl('htail', Fm), slw: fl('vtail', F), rumpf, fehler, seiten: (Fm.side || []).slice(0, 6).map(s => ({ y: s.y, x0: s.x0, x1: s.x1 })) };
}
// Meldungen des STEP-Lesers für die Oberfläche: [{art: 'crit' | 'warn', text, abbruch}]. Eine unvollständige Datei und eine
// Datei ohne Flächen brechen das Ausmessen ab; fehlende Lagen in der Baugruppe, nicht auswertbare Flächen und Fehler beim
// Ausmessen werden gezeigt (sonst stünde nur „kein Flügel gefunden“ ohne Ursache da).
function dcmStepMeldungen(info, ext) {
  const L = [], w = (info && info.warnungen) || [];
  if (info && info.vollstaendig === false) L.push({ art: 'crit', abbruch: true, text: 'STEP-Datei unvollständig: das Dateiende („END-ISO-10303-21;“) fehlt, die Datei ist wohl abgeschnitten. Teile oder Lagen in der Baugruppe können fehlen – bitte die vollständige Datei laden.' });
  if (info && info.flaechen === 0) L.push({ art: 'crit', abbruch: true, text: 'Keine Flächen in der STEP-Datei gefunden (weder Volumen- noch Flächenmodelle über die Produktstruktur erreichbar).' });
  const nLage = info && fin(info.ohneLage) ? info.ohneLage : w.filter(t => /keine Lage gefunden/.test(t)).length;
  if (nLage) L.push({ art: 'warn', text: `${nLage} Teil(e) ohne Lage in der Baugruppe: sie stehen, wie in ihrer eigenen Datei gebaut, am Ursprung (Einheitsmatrix). Sind sie im Flugzeug verschoben, stimmt ihre Geometrie nicht.` });
  const rest = w.filter(t => !/keine Lage gefunden|Datei unvollständig|Keine Flächen gefunden/.test(t));
  for (const t of rest) L.push({ art: 'warn', text: 'STEP-Leser: ' + t });
  const mehr = info && fin(info.nWarnungen) ? info.nWarnungen - nLage - w.length : 0;
  if (mehr > 0) L.push({ art: 'warn', text: `STEP-Leser: ${mehr} weitere Meldung(en) zur Baugruppe.` });
  if (ext) {
    if (ext.fehlflaechen > 0) L.push({ art: 'warn', text: `${ext.fehlflaechen} Fläche(n) beim Abtasten nicht auswertbar – dort fehlen Punkte.` });
    const nm = { wing: 'Flügel', htail: 'Höhenleitwerk', vtail: 'Seitenleitwerk', fuselage: 'Rumpf' };
    for (const [k, t] of Object.entries(ext.fehler || {})) L.push({ art: 'crit', text: `${nm[k] || k} nicht ausgemessen (Fehler im STEP-Leser: ${String(t).slice(0, 160)}).` });
  }
  return L;
}
// Passt die ausgemessene Geometrie zu den Rollen in der Tabelle? (gleiche Teile, gleiche Rollen wie beim Ausmessen)
function dcmStepPasst(ext, teile) {
  const r = ext && ext.rollen;
  return !!(r && teile && r.length === teile.length && teile.every((t, i) => t.rolle === r[i]));
}
// Abschnitte zusammenfassen, die sich in Pfeilung, V-Form und Zuspitzung kaum unterscheiden (Messrauschen an einem Knick
// oder an verworfenen Schnitten), und eine kurze Endkappe (unter 6 % der Halbspannweite) dem Nachbarn zuschlagen
function dcmAbschnitteGlaetten(pn, halb) {
  const p = (pn || []).map(q => ({ ...q }));
  const neig = q => (q.cOut - q.cIn) / ((q.sOut - q.sIn) || 1e-9);
  const mix = (a, b, k) => ((a[k] || 0) * (a.flaeche || 0) + (b[k] || 0) * (b.flaeche || 0)) / (((a.flaeche || 0) + (b.flaeche || 0)) || 1);
  const zusammen = (a, b) => ({ sIn: a.sIn, sOut: b.sOut, cIn: a.cIn, cOut: b.cOut, pfeilVK: mix(a, b, 'pfeilVK'), pfeilT4: mix(a, b, 'pfeilT4'), vform: mix(a, b, 'vform'), iIn: a.iIn, iOut: b.iOut, flaeche: (a.flaeche || 0) + (b.flaeche || 0) });
  for (let weiter = true; weiter && p.length > 1;) {
    weiter = false;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i], b = p[i + 1], L = b.sOut - a.sIn;
      const gleich = Math.abs(a.pfeilVK - b.pfeilVK) < 0.75 && Math.abs(a.vform - b.vform) < 0.75 && Math.abs(neig(a) - neig(b)) * L < 0.03 * Math.max(a.cIn, b.cOut);
      const kappe = i + 2 === p.length && b.sOut - b.sIn < 0.06 * halb;
      if (gleich || kappe) { p.splice(i, 2, zusammen(a, b)); weiter = true; break; }
    }
  }
  return p;
}
// Leitwerk aus CATIA: Grundriss des Hauptabschnitts (größte Fläche) bis zur Wurzel, wenn innen ein Ausschnitt liegt (z. B. für
// Träger oder Seitenleitwerk: kleinere Tiefe, Einstellwinkel und Kanten dort verfälscht)
function dcmLeitwerkGrundriss(x) {
  const pp = dcmAbschnitteGlaetten(x.panels, x.s), m = pp.reduce((a, q) => ((q.flaeche || 0) > (a.flaeche || 0) ? q : a), pp[0]);
  if (!m) return { cr: x.cr, ct: x.ct, pfeilVK: 0, i: x.iw, ausschnitt: false };
  const cAt = s => m.cIn + (m.cOut - m.cIn) * (s - m.sIn) / ((m.sOut - m.sIn) || 1e-9);
  const c0 = cAt(x.sWurzel), aus = pp.length > 1 && pp[0] !== m && Math.abs(c0 - x.cr) > 0.08 * c0;
  const i = fin(m.iIn) && fin(m.iOut) ? (m.iIn + m.iOut) / 2 : x.iw;
  return { cr: aus ? c0 : x.cr, ct: x.ct, pfeilVK: m.pfeilVK, i: aus ? i : x.iw, ausschnitt: aus };
}
// Zahl für Hinweistexte im Rechenkern (deutsches Komma, echtes Minus; nf gehört zur Oberfläche); eine auf null gerundete
// kleine negative Zahl ohne Vorzeichen („0“ statt „−0“)
const dcmTxtZahl = (x, d) => { if (!fin(x)) return '–'; const s = x.toFixed(d); return (Number(s) === 0 ? s.replace(/^-/, '') : s).replace('.', ',').replace(/^-/, '−'); };
// DATCOM-Geometrie aus „ext“: Flügel, Rumpf und (wenn im Modell) Leitwerke aus CATIA; was fehlt, aus dem Rechner, an die
// Lage des CATIA-Flügels geschoben (gleicher Abstand zur MAC-Vorderkante in x, zur Wurzel-Vorderkante in z).
// Ursprung der DATCOM-Koordinaten: Rumpfnase (x) und Rumpfachse (z) des CATIA-Modells; die Achse ist die Mitte zwischen Ober-
// und Unterkante, als Median über die Schnitte mit mindestens 98 % der größten halben Breite (dcmStepAchse: aus den dichten
// Schnitten in dcmStepRumpf, sonst aus den DATCOM-Stationen).
function dcmGeoStep(ext, C) {
  const R = dcmGeoRechner(C), w = ext && ext.fluegel, g = C.bal.g;
  if (!w) throw new Error('In der STEP-Datei wurde kein Flügel erkannt – Rollen der Bauteile prüfen.');
  if (!(w.b > 0.3 && w.S > 0.02 && w.mac > 0.02 && w.mac < w.b)) throw new Error('Flügel aus der STEP-Datei unplausibel (Spannweite, Fläche oder Flügeltiefe).');
  const hin = [], dx = w.xMac - g.xmac, dz = w.zLE0 - R.fluegel.zLE0;
  // größte halbe Breite eines Körpers (Stationen xs, Rs) zwischen x0 und x1, nur wo er liegt (ohne Verlängerung über Nase und Ende
  // hinaus); 0, wenn er dort nicht liegt
  const breiteZwischen = (xs, Rs, x0, x1) => {
    const p = xs.map((x, i) => ({ x, y: Rs[i] })).filter(q => fin(q.x) && fin(q.y)).sort((a, b) => a.x - b.x);
    const a = p.length ? Math.max(x0, p[0].x) : NaN, b = p.length ? Math.min(x1, p[p.length - 1].x) : NaN;
    if (p.length < 2 || !(b >= a)) return 0;
    const bei = x => { for (let i = 1; i < p.length; i++) if (x <= p[i].x) { const d = p[i].x - p[i - 1].x; return d > 0 ? p[i - 1].y + (p[i].y - p[i - 1].y) * (x - p[i - 1].x) / d : Math.max(p[i - 1].y, p[i].y); } return p[p.length - 1].y; };
    return Math.max(bei(a), bei(b), ...p.filter(q => q.x > a && q.x < b).map(q => q.y));
  };
  // Rumpf aus der STEP-Datei nur, wenn er unter der Flügelwurzel liegt: unter mindestens der halben Wurzeltiefe, mit einer halben Breite
  // über 1 mm. Sonst ist es z. B. nur der Leitwerksträger (v3 mit den Rumpfteilen auf „nicht für DATCOM“: Rohr ab 7 mm hinter der
  // Hinterkante der Wurzel) oder nur die Nase. DATCOM nähme ihn als Rumpf, SSPNE gehörte zu keinem Körper am Flügel: C_nβ doppelt so
  // groß wie die Formel, Spirale Level 2 (Schlussprüfung 2, Gegenprüfung zu SC1). Dann wie ohne Rumpf in der STEP-Datei: Rumpf samt
  // Träger aus dem Rechner, SSPNE = b/2 − d_F/2 (unten), mit Hinweis
  const ruM = ext.rumpf && ext.rumpf.st && ext.rumpf.st.length >= 3 ? ext.rumpf : null;
  const cW = fin(w.cr) && w.cr > 0 ? w.cr : w.mac, ruX = ruM ? ruM.st.map(s => s.x).filter(fin) : [];
  const ruUnter = ruX.length ? Math.min(w.xLE0 + cW, Math.max(...ruX)) - Math.max(w.xLE0, Math.min(...ruX)) : -1;
  const ru = ruM && ruUnter >= 0.5 * cW && breiteZwischen(ruM.st.map(s => s.x), ruM.st.map(s => s.R), w.xLE0, w.xLE0 + cW) > 1e-3 ? ruM : null;
  let o = { x: dx, z: dz };
  if (ru) {
    const zA = fin(ru.achseZ) ? ru.achseZ : dcmStepAchse(ru.st);
    o = { x: ru.st[0].x, z: fin(zA) ? zA : dz };
  }
  const X = v => v - o.x, Z = v => v - o.z;
  // Flügel
  const pn = dcmAbschnitteGlaetten(w.panels, w.b / 2), brk = pn.slice(0, -1).map(p => p.sOut), knick = pn.length === 2;
  const sumA = pn.reduce((a, p) => a + (p.flaeche || 0), 0) || 1;
  // t/4-Pfeilung, flächengewichtet; unter 0,05° (2,4 mm Versatz an der Spitze von 2,75 m) ist sie Messrauschen eines geraden Flügels
  // (v3 −0,006°, v4 −0,001°; v1, v2 +0,0005°) und zählt als 0: DATCOM rechnet C_lr nur für Λ_t/4 ≥ 0 (datcom.f CLRDER, schon ab −0,001° NDM),
  // C_lr kam dann ohne Hinweis aus der Formel (Schlussprüfung 2, SC2/N18). Echte Vorwärtspfeilung bleibt (Hinweis in dcmAuswerten)
  const tanT4m = pn.length ? pn.reduce((a, p) => a + (p.flaeche || 0) * Math.tan(p.pfeilT4 * DEG), 0) / sumA : 0;
  const tanT4 = Math.abs(tanT4m) < Math.tan(0.05 * DEG) ? 0 : tanT4m;
  const vMittel = pn.length ? pn.reduce((a, p) => a + (p.flaeche || 0) * p.vform, 0) / sumA : 0;
  const prof = (w.profile || []).filter(p => p.xc && p.xc.length > 5).sort((a, b) => Math.abs(a.s - w.sMac) - Math.abs(b.s - w.sMac))[0];
  let profil = R.fluegel.profil;
  if (prof) { try { profil = dcmProfilAusPunkten(prof.xc, prof.o, prof.xc, prof.u); } catch (e) { profil = R.fluegel.profil; hin.push('Profil aus der STEP-Datei nicht auswertbar – Profil des Rechners verwendet.'); } }
  const fluegel = {
    q: 'c', iw: w.iw, xLE0: X(w.xLE0), zLE0: Z(w.zLE0), S: w.S, b: w.b, mac: w.mac, xMac: X(w.xMac), sse: fin(w.se) && w.se > 0 ? w.se : w.b / 2,
    typ: knick ? 'knick' : 'trapez', cr: w.cr, ct: w.ct, cb: knick ? pn[0].cOut : w.ct, yKnick: knick ? brk[0] : 0,
    pfeilVKi: pn.length ? pn[0].pfeilVK : 0, pfeilVKa: pn.length ? pn[pn.length - 1].pfeilVK : 0,
    vi: knick ? pn[0].vform : vMittel, va: knick ? pn[1].vform : vMittel, sVa: knick ? w.b / 2 - brk[0] : w.b / 2,
    twist: fin(w.twist) ? w.twist : 0, tanL: tanT4, profil, ellip: false
  };
  fluegel.trapez = dcmTrapez(w.S, w.b, w.mac, fluegel.xMac + w.mac / 4, tanT4);
  fluegel.trapez.zLE0 = fluegel.zLE0 + 0.25 * (fluegel.trapez.cr - w.cr) * Math.sin(w.iw * DEG);
  if ((w.knicke || []).length !== brk.length) hin.push(`Grundriss: ${(w.knicke || []).length} Knickstellen gemessen, nach dem Zusammenfassen fast gleicher Abschnitte ${brk.length} (bei ${brk.map(v => dcmTxtZahl(v * 1000, 0)).join(', ') || '–'} mm).`);
  if (brk.length > 1) hin.push(`Flügel mit ${brk.length} Knicken: DATCOM kennt höchstens einen; gerechnet wird das gleichwertige Trapez mit gemittelter V-Form (${dcmTxtZahl(vMittel, 2)}°).`);
  if (knick) hin.push(`Flügel mit Knick (bei y = ${dcmTxtZahl(brk[0] * 1000, 0)} mm): das Komplettflugzeug rechnet DATCOM nur mit geradem Trapezflügel; der Flügel geht als flächen-, spannweiten- und MAC-gleiches Trapez ein (Lauf „voll“).`);
  // Verwindung: DATCOM verteilt TWISTA linear über die ganze Halbspannweite; im Modell ist sie oft nur am Außenflügel
  if (pn.length > 1 && Math.abs(fluegel.twist) > 0.1) {
    const je = pn.map(p => p.iOut - p.iIn), r0 = fluegel.twist / (w.b / 2);
    if (pn.some((p, i) => Math.abs(je[i] / ((p.sOut - p.sIn) || 1e-9) - r0) > 0.5 * Math.abs(r0))) hin.push(`Verwindung: im CATIA-Modell nicht gleichmäßig über die Spannweite (je Abschnitt von innen nach außen ${je.map(v => dcmTxtZahl(v, 2) + '°').join(' / ')}); DATCOM verteilt die ganze Verwindung (${dcmTxtZahl(fluegel.twist, 2)}°) linear über die Halbspannweite.`);
  }
  if (prof && Math.abs(prof.tc - (C.foil0 || C.foil).t) > 0.01) hin.push(`Profildicke im CATIA-Modell ${dcmTxtZahl(prof.tc * 100, 1)} %, im Rechner ${dcmTxtZahl((C.foil0 || C.foil).t * 100, 1)} %: Auftriebsanstieg und c_a,max kommen aus den Polaren des Rechner-Profils.`);
  if (w.asym && (w.asym.b > 0.005 || w.asym.cr > 0.003)) hin.push(`Linke und rechte Flügelhälfte unterscheiden sich (Spannweite ${dcmTxtZahl(w.asym.b * 1000, 0)} mm, Wurzeltiefe ${dcmTxtZahl(w.asym.cr * 1000, 0)} mm); gerechnet wird der Mittelwert.`);
  if (w.haelften < 2) hin.push('Nur eine Flügelhälfte im Modell: die andere wird gespiegelt angenommen.');
  // Rumpf; seitlich getrennte Rumpfteile (z. B. die Träger eines Doppelträgers, stpCentralPart) gehen nicht als DATCOM-Rumpf ein
  const seitl = ext.seiten || [];
  let rumpf;
  if (ru) {
    const st = ru.st.map(s => ({ x: X(s.x), S: s.S, P: s.P, R: s.R, zu: fin(s.zu) ? Z(s.zu) : null, zl: fin(s.zl) ? Z(s.zl) : null }));
    // endet der CATIA-Rumpf deutlich vor dem Leitwerk und hat der Entwurf einen Leitwerksträger: Träger aus dem Rechner anhängen
    // (nicht, wenn das CATIA-Modell seitliche Träger hat)
    const xEnde = st[st.length - 1].x, xLw = Math.min((ext.hlw ? X(ext.hlw.xLE0) : R.hlw.xLE0 + dx - o.x), (ext.slw ? X(ext.slw.xLE0) : R.slw.xLE0 + dx - o.x));
    if (C.cfg.nBoom === 1 && xLw - xEnde > 0.2 && !seitl.length) {
      const xs = R.rumpf.x.map(v => v + dx - o.x), neu = [];
      xs.forEach((x, i) => { if (x > xEnde + 0.02 && R.rumpf.R[i] < 0.6 * Math.max(...st.map(q => q.R))) neu.push({ x, S: R.rumpf.S[i], P: R.rumpf.P[i], R: R.rumpf.R[i], zu: null, zl: null }); });
      // angehängt werden die letzten drei Stationen (der Träger); Durchmesser im Hinweis von dort, nicht vom Gondelende des Rechners
      if (neu.length) { const an = neu.slice(-3); st.push(...an); hin.push(`Rumpf: CATIA-Modell endet bei x = ${dcmTxtZahl((xEnde + o.x) * 1000, 0)} mm, vor dem Leitwerk – Leitwerksträger aus dem Rechner angehängt (Ø ${dcmTxtZahl(2 * an[an.length - 1].R * 1000, 0)} mm).`); }
    }
    rumpf = { q: 'c', ...dcmRumpfStationen(st), traeger: false, zwilling: false };
    if (ru.fugen && ru.fugen.length) hin.push(`Rumpf: ${ru.fugen.length} Schnitt(e) lagen in einer Fuge zwischen Schalenteilen (x = ${ru.fugen.map(x => dcmTxtZahl(x * 1000, 0)).join(', ')} mm) – dort über die Fuge hinweg gemessen.`);
    // Wölbung (ZU/ZL) nur, wenn die Körpermittellinie stetig verläuft (am Übergang Gondel → Träger springt sie)
    const zm = st.map(s => (s.zu != null && s.zl != null ? (s.zu + s.zl) / 2 : NaN));
    const stetig = zm.every(fin) && zm.every((v, i) => !i || Math.abs(v - zm[i - 1]) <= 0.5 * Math.max(st[i].R, st[i - 1].R, 0.005));
    if (!stetig) { rumpf.ZU = null; rumpf.ZL = null; hin.push('Rumpf: Mittellinie springt (z. B. am Übergang Gondel → Träger) – ohne Wölbung (ZU/ZL) an DATCOM.'); }
  } else {
    rumpf = { ...R.rumpf, x: R.rumpf.x.map(v => v + dx - o.x), ZU: R.rumpf.ZU && R.rumpf.ZU.map(v => v + dz - o.z), ZL: R.rumpf.ZL && R.rumpf.ZL.map(v => v + dz - o.z) };
    hin.push(ruM ? `Rumpf aus der STEP-Datei liegt nicht unter der Flügelwurzel (erkannter Körper x = ${dcmTxtZahl(Math.min(...ruX) * 1000, 0)} bis ${dcmTxtZahl(Math.max(...ruX) * 1000, 0)} mm, Wurzel x = ${dcmTxtZahl(w.xLE0 * 1000, 0)} bis ${dcmTxtZahl((w.xLE0 + cW) * 1000, 0)} mm; z. B. nur der Leitwerksträger, wenn die Rumpfteile auf „nicht für DATCOM“ stehen). Er geht nicht an DATCOM: Rumpf aus dem Rechner, an die Lage des CATIA-Flügels geschoben.`
      : 'Kein Rumpf in der STEP-Datei erkannt: Rumpf aus dem Rechner, an die Lage des CATIA-Flügels geschoben.');
  }
  // Freiliegende Halbspannweite passend zum Rumpf, der an DATCOM geht: DATCOM nimmt SSPN − SSPNE als halbe Rumpfbreite am Flügel; mit
  // SSPNE = SSPN wird C_Yβ von Flügel und Rumpf unendlich und jeder Lauf NaN (Schlussprüfung 2, SC1: 0 von 11 Läufen). Gemessen ist
  // s_e = b/2, wenn der Flügel keinen Rumpf berührt (kein Rumpf in der STEP-Datei, Rumpf auf „nicht für DATCOM“). Dann ohne CATIA-Rumpf
  // wie im Rechner-Weg b/2 − d_F/2, mit CATIA-Rumpf b/2 − dessen größte halbe Breite unter der Wurzeltiefe; ein kleineres gemessenes s_e bleibt
  {
    let rW = R.fluegel.b / 2 - R.fluegel.sse, wo = 'halber Rumpfdurchmesser des Rechners, wie im Rechner-Weg';
    if (ru) {
      // halbe Breite an Vorder- und Hinterkante der Wurzel (innerhalb des Rumpfes, nicht verlängert) und an den Stationen dazwischen;
      // Wurzeltiefe cW wie bei der Wahl des Rumpfes oben
      const pts = rumpf.x.map((x, i) => ({ x, y: rumpf.R[i] })), x0 = fluegel.xLE0, x1 = fluegel.xLE0 + cW, imRumpf = x => clamp(x, rumpf.x[0], rumpf.x[rumpf.x.length - 1]);
      const r = Math.max(dcmInterp(pts, imRumpf(x0)), dcmInterp(pts, imRumpf(x1)), ...pts.filter(p => p.x > x0 && p.x < x1).map(p => p.y));
      if (fin(r) && r > 1e-3) { rW = r; wo = 'größte halbe Breite des CATIA-Rumpfes unter der Flügelwurzel'; }
    }
    if ((!ru || fluegel.sse > w.b / 2 - 1e-3) && fin(rW) && rW > 0 && w.b / 2 - rW < fluegel.sse) {
      const s0 = fluegel.sse;
      fluegel.sse = w.b / 2 - rW;
      hin.push(`Flügel: freiliegende Halbspannweite ${s0 > w.b / 2 - 1e-3 ? 'gleich der halben Spannweite (kein Anschluss an den Rumpf gemessen)' : `gemessen ${dcmTxtZahl(s0 * 1000, 0)} mm, der Rumpf kommt aber aus dem Rechner`}. DATCOM nimmt SSPN − SSPNE als halbe Rumpfbreite am Flügel (bei SSPNE = SSPN wird C_Yβ unendlich): gerechnet mit SSPNE = ${dcmTxtZahl(fluegel.sse * 1000, 0)} mm (${wo}: ${dcmTxtZahl(rW * 1000, 0)} mm).`);
    }
  }
  if (seitl.length) hin.push(`Rumpf: Teile neben der Mittelebene (y ≈ ${seitl.map(s => dcmTxtZahl(s.y * 1000, 0)).join(', ')} mm, x = ${dcmTxtZahl(Math.min(...seitl.map(s => s.x0)) * 1000, 0)} bis ${dcmTxtZahl(Math.max(...seitl.map(s => s.x1)) * 1000, 0)} mm, z. B. Träger eines Doppelträgers) nicht als Rumpf: DATCOM kennt nur einen Rumpf; gerechnet wird der Körper um die Mittelebene, beim Doppelträger wie im Rechner-Weg nur die Gondel.`);
  // Leitwerke
  const hS = ext.hlw, vS = ext.slw, mitC = c => (c ? 'aus der STEP-Datei' : 'aus dem Rechner (an die Lage des CATIA-Flügels geschoben)');
  const hG = hS ? dcmLeitwerkGrundriss(hS) : null, vG = vS ? dcmLeitwerkGrundriss(vS) : null;
  const hlw = hS ? { q: 'c', cr: hG.cr, ct: hG.ct, s: hS.s, se: fin(hS.se) && hS.se > 0 ? Math.min(hS.se, hS.s) : hS.s, pfeilVK: hG.pfeilVK, xLE0: X(hS.xLE0), zLE0: Z(hS.zLE0), ih: hG.i, profil: R.hlw.profil, naca: R.hlw.naca }
    : { ...R.hlw, xLE0: R.hlw.xLE0 + dx - o.x, zLE0: R.hlw.zLE0 + dz - o.z };
  // mehrere Seitenleitwerke (z. B. an zwei Trägern; ausgemessen ist eines): DATCOM kennt nur eines – dieselbe Regel wie im
  // Rechner-Weg (dcmGeoRechner, Schlussprüfung D5): ein Ersatzleitwerk mit der Gesamtfläche und derselben Streckung (Tiefen und
  // Höhe je ·√n), gleicher Vorderkantenpfeilung und fester Endleiste der Wurzel; die Wurzel liegt um (√n − 1)·z_MAC tiefer, so
  // dass die mittlere Tiefe (MAC) in derselben Höhe liegt wie bei der gemessenen Flosse (sonst wüchsen die Hebel für C_lβ, C_lr)
  const nV = vS && vS.anzahl > 1 ? vS.anzahl : 1;
  // zFuss, sFlosse: Fuß und Höhe der gemessenen Flosse bzw. der echten Flosse des Rechners (Lauf „seite“, dcmLaeufe)
  let slw = vS ? { q: 'c', cr: vG.cr, ct: vG.ct, s: vS.s, se: vS.s, pfeilVK: vG.pfeilVK, xLE0: X(vS.xLE0), zLE0: Z(vS.zLE0), zFuss: Z(vS.zLE0), sFlosse: vS.s, n: 1, profil: R.slw.profil, naca: R.slw.naca }
    : { ...R.slw, xLE0: R.slw.xLE0 + dx - o.x, zLE0: R.slw.zLE0 + dz - o.z, zFuss: R.slw.zFuss + dz - o.z };
  if (nV > 1) {
    const kV = Math.sqrt(nV), lamV = vG.cr > 0 ? vG.ct / vG.cr : 1, zMacV = vS.s * (1 + 2 * lamV) / (3 * (1 + lamV));
    slw = { ...slw, cr: kV * vG.cr, ct: kV * vG.ct, s: kV * vS.s, se: kV * vS.s, xLE0: X(vS.xLE0) + vG.cr - kV * vG.cr, zLE0: Z(vS.zLE0) + (1 - kV) * zMacV, n: nV };
  }
  hin.push(`Höhenleitwerk ${mitC(hS)}, Seitenleitwerk ${mitC(vS)}; Leitwerksprofile wie im Rechner.`);
  if (nV > 1) hin.push(`${nV} Seitenleitwerke im CATIA-Modell (ausgemessen ist eines, ${dcmTxtZahl(vS.s * (vG.cr + vG.ct) / 2, 4)} m²): DATCOM kennt nur eines – gerechnet wird ein Ersatzleitwerk mit der Gesamtfläche (${dcmTxtZahl(slw.s * (slw.cr + slw.ct) / 2, 4)} m²) und derselben Streckung (Tiefen und Höhe je ·√${nV}, Endleiste der Wurzel fest, mittlere Tiefe in derselben Höhe wie bei einer Flosse; Wurzel ${dcmTxtZahl((Z(vS.zLE0) - slw.zLE0) * 1000, 0)} mm tiefer), wie im Rechner-Weg.`);
  if (hG && hG.ausschnitt) hin.push(`Höhenleitwerk: Ausschnitt an der Wurzel erkannt – Grundriss und Einstellwinkel aus dem Hauptabschnitt (Wurzeltiefe ${dcmTxtZahl(hG.cr * 1000, 0)} statt gemessen ${dcmTxtZahl(hS.cr * 1000, 0)} mm).`);
  if (vG && vG.ausschnitt) hin.push(`Seitenleitwerk: Ausschnitt an der Wurzel erkannt – Grundriss aus dem Hauptabschnitt (Wurzeltiefe ${dcmTxtZahl(vG.cr * 1000, 0)} statt gemessen ${dcmTxtZahl(vS.cr * 1000, 0)} mm).`);
  if (hS) hin.push(`Einstellwinkel des Höhenleitwerks wie gebaut (${dcmTxtZahl(hG.i, 2)}°; der Rechner trimmt mit ${dcmTxtZahl(R.hlw.ih, 2)}°).`);
  // Ruder auf die gemessenen Flächen. Höhenruder: Leitwerk aus dem Rechner → wie im Rechner-Weg; Leitwerk aus CATIA → dieselbe
  // Aussparung wie dort (y_A aus controls.js ctrlCuts: um Träger bzw. Seitenleitwerk, mindestens der Rumpf s − s_e;
  // Doppelträger von der Mitte bis y_A vor dem Träger)
  const H = R.hoehenruder;
  let hoehenruder = H;
  if (hS && !H.pendel) {
    const yA = ctrlCuts(C).yC, tw = C.cfg.fus === 'twin', fi = tw ? 0 : Math.max(yA, hlw.s - hlw.se), fo = tw ? hlw.s - yA : hlw.s;
    const cH = y => hlw.cr - (hlw.cr - hlw.ct) * y / (hlw.s || 1), kc = (hlw.cr + hlw.ct) / (2 * (C.tail.ch || 1));
    hoehenruder = { ...H, spanfi: fi, spanfo: fo, chrdfi: H.E * cH(fi), chrdfo: H.E * cH(fo), tc: H.tc * kc, cb: H.cb * kc };
  }
  const T = fluegel.trapez, cT = e => T.cr * (1 - (1 - T.lam) * e), Q = R.querruder, h = w.b / 2;
  const querruder = { ...Q, spanfi: Q.e0 * h, spanfo: Q.e1 * h, chrdfi: Q.E * cT(Q.e0), chrdfo: Q.E * cT(Q.e1), phete: profil.phete };
  // Propeller aus dem Rechner, an die Lage des CATIA-Flügels geschoben; Schubbeiwert C_T = T/(q·S_D) mit der Bezugsfläche
  // dieser Rechnung (SREF = Fläche des CATIA-Flügels), nicht der des Rechners
  const propeller = R.propeller ? { ...R.propeller, x: R.propeller.x + dx - o.x, z: R.propeller.z + dz - o.z, ct: R.propeller.ct * R.ref.S / w.S } : null;
  hin.push('Schwerpunkt: gleicher Abstand zur MAC-Vorderkante wie im Rechner (STEP-Dateien enthalten keine Massen).');
  hin.push(`Koordinaten für DATCOM: Ursprung an der ${ru ? 'Rumpfnase und Rumpfachse des CATIA-Modells' : 'Rumpfnase des Rechners'} (CATIA-Koordinaten verschoben um Δx = ${dcmTxtZahl(-o.x * 1000, 0)} mm, Δz = ${dcmTxtZahl(-o.z * 1000, 0)} mm).`);
  const stpH = [...(w.hinweise || []).map(t => 'Flügel: ' + t), ...((hS && hS.hinweise) || []).map(t => 'Höhenleitwerk: ' + t), ...((vS && vS.hinweise) || []).map(t => 'Seitenleitwerk: ' + t)];
  const kurz = t => t.replace(/: (rechts|links): /, ': ').replace(/bei s = (\d+) mm(?:, \d+ mm)*, (\d+) mm$/, 'zwischen s = $1 und $2 mm');
  for (const t of [...new Set(stpH.map(kurz))].slice(0, 6)) hin.push('STEP-Leser, ' + t);
  // Profilwerte bei der Reynoldszahl der gemessenen Flächen (MAC des CATIA-Flügels, des Höhenleitwerks und einer Flosse aus der STEP-Datei);
  // was aus dem Rechner kommt, mit dessen Tiefen (dcmSektion, N25)
  const mac = (x, c) => (x && fin(x.mac) && x.mac > 0 ? x.mac : c);
  const sektion = dcmSektion(C, R.flug, w.mac, hS ? mac(hS, (hlw.cr + hlw.ct) / 2) : C.tail.ch, vS ? mac(vS, (vG.cr + vG.ct) / 2) : 0.81 * C.tail.cvR);
  // Hinweise des Rechner-Wegs zu Teilen, die von dort kommen: Mitteldecker und Machzahl immer; Ersatz-Seitenleitwerk mehrerer Flossen,
  // wenn das Seitenleitwerk aus dem Rechner kommt; Rumpf und Träger als ein Körper bzw. Doppelträger, wenn der Rumpf aus dem Rechner kommt
  // (früher fehlten sie im CATIA-Weg, gerechnet wurde trotzdem so; Schlussprüfung 2, DK5/SC3/N7)
  const vomRechner = t => /Mitteldecker|Machzahl für DATCOM/.test(t) || (!vS && /Seitenleitwerke: DATCOM rechnet ein Ersatz-Seitenleitwerk/.test(t)) || (!ru && /^Rumpf und Träger als ein Körper|^Doppelträger:/.test(t));
  return {
    v: 1, modus: 'catia', flug: R.flug, ref: { S: w.S, cbar: w.mac, b: w.b }, cg: { x: X(w.xMac + (C.bal.xcg - g.xmac)), z: Z(C.bal.zcg + dz), q: 'f' },
    fluegel, rumpf, hlw, slw, hoehenruder, querruder, propeller, sektion, ursprung: o, versatz: { dx, dz },
    hinweise: [...hin, ...R.hinweise.filter(vomRechner)]
  };
}

/* ---------- Namelisten und Rechenläufe ---------- */
const dcmR4 = v => Math.round(v * 1e5) / 1e5;
// Flugzustand; Regeln aus der Prüfung vom 06.12.2026: NMACH = Zahl der MACH- und RNNUB-Werte (sonst Endlosschleife
// oder NaN), 1 ≤ NALPHA ≤ 19 (DATCOM erlaubt 20, aber SUBRYW/SUBHYW hängen für C_lp eine Stelle an und laufen dann in
// CLSUB(20)/ALSCH2(20) über, siehe dcmAlphaTabelle), Mach ≥ DCM_MACH_MIN
function dcmNlFlug(G, nur, alpha) {
  const f = G.flug, idx = nur == null ? f.v.map((_, i) => i) : [nur];
  const mach = idx.map(i => dcmR4(Math.max(f.mach[i], DCM_MACH_MIN))), re = idx.map(i => Math.round(f.re[i]));
  if (!idx.length || idx.length > 20 || !mach.every(fin) || !re.every(v => fin(v) && v > 0)) throw new Error('DATCOM-Eingabe: Machzahl oder Reynoldszahl ungültig');
  if (!(Array.isArray(alpha) && alpha.length >= 1 && alpha.length <= 19 && alpha.every(fin))) throw new Error('DATCOM-Eingabe: 1 bis 19 Anstellwinkel erlaubt');
  return ['FLTCON', [['NMACH', idx.length], ['MACH', mach], ['RNNUB', re], ['NALPHA', alpha.length], ['ALSCHD', alpha.map(dcmR4)]]];
}
function dcmNlSynths(G, mitLeitwerk, flTrapez) {
  const w = G.fluegel, wx = flTrapez ? w.trapez.xLE0 : w.xLE0, wz = flTrapez ? w.trapez.zLE0 : w.zLE0;
  const L = [['XCG', dcmR4(G.cg.x)], ['ZCG', dcmR4(G.cg.z)], ['XW', dcmR4(wx)], ['ZW', dcmR4(wz)], ['ALIW', dcmR4(w.iw)]];
  if (mitLeitwerk) L.push(['XH', dcmR4(G.hlw.xLE0)], ['ZH', dcmR4(G.hlw.zLE0)], ['ALIH', dcmR4(G.hlw.ih)], ['XV', dcmR4(G.slw.xLE0)], ['ZV', dcmR4(G.slw.zLE0)], ['VERTUP', true]);
  return ['SYNTHS', L];
}
function dcmNlRumpf(r) {
  const L = [['NX', r.x.length], ['X', r.x.map(dcmR4)], ['S', r.S.map(v => Math.round(v * 1e7) / 1e7)], ['P', r.P.map(dcmR4)], ['R', r.R.map(dcmR4)]];
  if (r.ZU && r.ZL) L.push(['ZU', r.ZU.map(dcmR4)], ['ZL', r.ZL.map(dcmR4)]);
  return ['BODY', L];
}
function dcmNlFluegel(G, trapez) {
  const w = G.fluegel;
  const dih = w.typ === 'knick' ? [['DHDADI', w.vi], ['DHDADO', w.va], ['SSPNDD', dcmR4(w.sVa)]] : [['DHDADI', w.vi]];
  if (trapez || w.typ !== 'knick') {
    const T = trapez ? w.trapez : { cr: w.cr, ct: w.ct, pfeilVK: w.pfeilVKa };
    return ['WGPLNF', [['CHRDR', dcmR4(T.cr)], ['CHRDTP', dcmR4(T.ct)], ['SSPN', dcmR4(w.b / 2)], ['SSPNE', dcmR4(w.sse)], ['SAVSI', dcmR4(T.pfeilVK)], ['CHSTAT', 0], ['TWISTA', dcmR4(w.twist)], ...dih, ['TYPE', 1]]];
  }
  return ['WGPLNF', [['CHRDR', dcmR4(w.cr)], ['CHRDBP', dcmR4(w.cb)], ['CHRDTP', dcmR4(w.ct)], ['SSPN', dcmR4(w.b / 2)], ['SSPNE', dcmR4(w.sse)], ['SSPNOP', dcmR4(w.b / 2 - w.yKnick)], ['SAVSI', dcmR4(w.pfeilVKi)], ['SAVSO', dcmR4(w.pfeilVKa)], ['CHSTAT', 0], ['TWISTA', dcmR4(w.twist)], ...dih, ['TYPE', 3]]];
}
// Profil als Koordinaten (TYPEIN 1); mit Profilwerten aus den Polaren (Auftriebsanstieg je Grad, c_a,max je Machzahl)
function dcmNlProfil(name, pr, sek, nur) {
  const L = [['TYPEIN', 1], ['NPTS', pr.x.length], ['XCORD', pr.x.map(v => Math.round(v * 1e6) / 1e6)], ['YUPPER', pr.yo.map(v => Math.round(v * 1e6) / 1e6)], ['YLOWER', pr.yu.map(v => Math.round(v * 1e6) / 1e6)]];
  if (sek) {
    const pick = a => (nur == null ? a : [a[nur]]);
    if (sek.clalpa) L.push(['CLALPA', pick(sek.clalpa).map(dcmR4)]);
    if (sek.clmax) L.push(['CLMAX', pick(sek.clmax).map(dcmR4)]);
  }
  return [name, L];
}
function dcmNlLeitwerk(G, art) {
  const t = art === 'h' ? G.hlw : G.slw, nm = art === 'h' ? 'HTPLNF' : 'VTPLNF';
  const L = [['CHRDR', dcmR4(t.cr)], ['CHRDTP', dcmR4(t.ct)], ['SSPN', dcmR4(t.s)], ['SSPNE', dcmR4(t.se)], ['SAVSI', dcmR4(t.pfeilVK)], ['CHSTAT', 0], ['TWISTA', 0]];
  if (art === 'h') L.push(['DHDADI', 0]);
  L.push(['TYPE', 1]);                                                    // TYPE immer angeben (datcom.f prüft sonst den Flügel-TYPE)
  return [nm, L];
}
// Ein Fall mit gewählten Bauteilen: opt { alpha (Tabelle), trapez, leitwerk, sektion, nur (Index der Machzahl), karten,
// zusatz: [namelist], rumpf (andere Stationen als G.rumpf, z. B. nur die Gondel) }
function dcmFall(G, titel, opt) {
  const nl = [dcmNlFlug(G, opt.nur, opt.alpha), ['OPTINS', [['SREF', dcmR4(G.ref.S)], ['CBARR', dcmR4(G.ref.cbar)], ['BLREF', dcmR4(G.ref.b)]]], dcmNlSynths(G, opt.leitwerk, opt.trapez), dcmNlRumpf(opt.rumpf || G.rumpf), dcmNlFluegel(G, opt.trapez)];
  const sk = opt.sektion ? G.sektion : null;
  nl.push(dcmNlProfil('WGSCHR', G.fluegel.profil, sk && sk.w, opt.nur));
  const karten = [];
  if (opt.leitwerk) {
    nl.push(dcmNlLeitwerk(G, 'v'), dcmNlLeitwerk(G, 'h'));
    // Leitwerksprofile: NACA-Karte (vierstellig) oder Koordinaten; Auftriebsanstieg aus den Polaren nur als Namelist-Ergänzung
    if (G.hlw.naca) karten.push('NACA-H-4-' + G.hlw.naca); else nl.push(dcmNlProfil('HTSCHR', G.hlw.profil, null));
    if (G.slw.naca) karten.push('NACA-V-4-' + G.slw.naca); else nl.push(dcmNlProfil('VTSCHR', G.slw.profil, null));
    if (sk) {
      const pick = a => (opt.nur == null ? a : [a[opt.nur]]);
      nl.push(['HTSCHR', [['CLALPA', pick(sk.h.clalpa).map(dcmR4)], ['CLMAX', pick(sk.h.clmax).map(dcmR4)]]]);
      nl.push(['VTSCHR', [['CLALPA', pick(sk.v.clalpa).map(dcmR4)]]]);
    }
  }
  for (const z of opt.zusatz || []) nl.push(z);
  return { kopfKarten: ['DIM M', 'PRINT EXTRAP'], namelists: nl, karten, steuerKarten: opt.karten || [], caseid: titel };
}
// Alle Rechenläufe, jeder ein eigenes Deck mit genau einer Machzahl (nur = Index der Geschwindigkeit): DATCOM verbietet
// SAVE-Ketten und DAMP mit Klappen/TRIM in einem Fall, und mit mehreren Machzahlen in einem Fall hängen manche
// Ergebnisse davon ab, welche anderen Machzahlen dabeistehen (Prüfung 06.12.2026). Der Lauf „daempfung“ gehört zum
// zweiten Durchgang (dcmLaeufeNach) und ist nur dabei, wenn die Geometrie seine α-Tabelle schon trägt (flug.alphaDaempfung).
function dcmLaeufe(G) {
  const iR = G.flug.iReise, L = [], alpha = dcmAlphaTabelle(G);
  const add = (key, titel, zweck, faelle, nur) => L.push({ key, titel, zweck, nur, deck: dcmDeck(faelle) });
  const vTxt = i => `${dcmTxtZahl(G.flug.v[i], 1)} m/s`;
  add('voll', 'Komplettflugzeug', `Reiseflug (${vTxt(iR)}): Längs- und Seitenbeiwerte, Abwind, Roll- und Gierdämpfung, Bauteilaufbau; Flügel als gleichwertiges Trapez, Profilwerte aus den Polaren; α-Tabelle von ${dcmTxtZahl(alpha[0], 1)}° (Flügel im Abtrieb) bis ${dcmTxtZahl(alpha[alpha.length - 1], 1)}°`, [dcmFall(G, 'WALDBRAND-UAV KOMPLETT', { alpha, trapez: true, leitwerk: true, sektion: true, nur: iR, karten: ['BUILD', 'DAMP', 'PART'] })], iR);
  G.flug.v.forEach((v, i) => {
    if (i !== iR) add('voll_v' + i, `Komplettflugzeug bei ${vTxt(i)}`, 'Polare (Auftrieb, Widerstand, Nickmoment über α) bei einer weiteren Geschwindigkeit – für die Diagramme und den wählbaren Widerstandsvorrang', [dcmFall(G, 'WALDBRAND-UAV KOMPLETT V' + (i + 1), { alpha, trapez: true, leitwerk: true, sektion: true, nur: i })], i);
  });
  // Vergleichsläufe „voll_rein“ und „antrieb“: gehen nicht in die Rechnung ein; ihren Unterschied zu „voll“ zeigt die Ansicht DATCOM
  add('voll_rein', 'Komplettflugzeug, DATCOM-Profilmodul', 'nur zum Vergleich, geht nicht in die Rechnung ein: wie „voll“, aber die Profilbeiwerte rechnet DATCOM selbst aus den Koordinaten (unter Re 2,7·10⁵ außerhalb seines Bereichs, DATCOM rechnet dann mit 2,7·10⁵); Unterschied zu „voll“ unter dem Vergleich mit dem Rechner', [dcmFall(G, 'WALDBRAND-UAV KOMPLETT PROFILMODUL', { alpha, trapez: true, leitwerk: true, sektion: false, nur: iR, karten: ['DAMP'] })], iR);
  // Gondel ohne Leitwerksträger: nur für C_nβ und C_Yβ des Rumpfes; der dünne Träger bringt dort kaum etwas, mit ihm läge
  // l_B²/S_BS weit außerhalb von Bild 5.2.3.1-8 (quadratisch verlängert, C_nβ bei langem Träger sogar negativ) und x₀ für C_Yβ
  // auf dem Träger (Rumpfanteil fast null)
  const iG = dcmGondelEnde(G.rumpf);
  if (iG >= 0) add('gondel', 'Flügel und Gondel ohne Leitwerksträger', `Seitenbeiwerte des Rumpfes (C_nβ nach DATCOM-Bild 5.2.3.1-8, C_Yβ) mit der Gondel bis x = ${dcmTxtZahl(G.rumpf.x[iG] * 1000, 0)} mm (ersetzt den Rumpfanteil von „voll“, wo der Träger mitgerechnet ist)`, [dcmFall(G, 'WALDBRAND-UAV FLUEGEL-GONDEL OHNE TRAEGER', { alpha, trapez: true, leitwerk: false, sektion: true, nur: iR, rumpf: dcmRumpfBis(G.rumpf, iG) })], iR);
  // Seitenleitwerk mit der Höhe des Höhenleitwerks über dem Flossenfuß (Endscheibenwirkung, dcmSeiteHoehe): nur Seitenbeiwerte daraus
  const sh = dcmSeiteHoehe(G);
  if (sh) add('seite', 'Seitenleitwerk mit Höhenleitwerk über dem Flossenfuß', `Seitenleitwerksanteil von C_Yβ, C_nβ, C_lβ, C_nr und C_lr: DATCOM misst die Höhe des Höhenleitwerks für dessen Endscheibenwirkung von der Rumpfachse aus (in „voll“ ${fin(sh.zVoll) ? `z_H/b_V = ${dcmTxtZahl(sh.zVoll, 2)}` : 'unter der Achse, ohne Endscheibenwirkung'}); hier vom Fuß der Flosse (z_H/b_V = ${dcmTxtZahl(sh.zEcht, 2)}). Abwind und Staudruck am Höhenleitwerk bleiben aus „voll“`, [dcmFall({ ...G, hlw: { ...G.hlw, zLE0: sh.zH, ih: 0 } }, 'WALDBRAND-UAV SEITENLEITWERK MIT HLW UEBER DEM FLOSSENFUSS', { alpha, trapez: true, leitwerk: true, sektion: true, nur: iR, karten: ['DAMP'] })], iR);
  if (G.hoehenruder && !G.hoehenruder.pendel) {
    const r = G.hoehenruder;
    add('hoehenruder', 'Höhenruder und Trimmung', 'Ruderwirkung, Gelenkmomente und Trimmausschlag im Reiseflug', [dcmFall(G, 'WALDBRAND-UAV HOEHENRUDER TRIMM', { alpha, trapez: true, leitwerk: true, sektion: true, nur: iR, karten: ['TRIM'], zusatz: [['SYMFLP', [['FTYPE', 1], ['NDELTA', r.deltas.length], ['DELTA', r.deltas], ['SPANFI', dcmR4(r.spanfi)], ['SPANFO', dcmR4(r.spanfo)], ['CHRDFI', dcmR4(r.chrdfi)], ['CHRDFO', dcmR4(r.chrdfo)], ['PHETE', dcmR4(r.phete)], ['PHETEP', dcmR4(r.phetep)], ['CB', dcmR4(r.cb)], ['TC', dcmR4(r.tc)], ['NTYPE', 1]]]] })], iR);
  }
  {
    const q = G.querruder;
    add('querruder', 'Querruder', 'Roll- und Giermoment je Ausschlag (Flügel-Rumpf ohne Leitwerk, wie im Handbuch empfohlen)', [dcmFall(G, 'WALDBRAND-UAV QUERRUDER', { alpha, trapez: true, leitwerk: false, sektion: true, nur: iR, zusatz: [['ASYFLP', [['STYPE', 4], ['NDELTA', q.deltas.length], ['DELTAL', q.deltas], ['DELTAR', q.deltas.map(v => -v)], ['SPANFI', dcmR4(q.spanfi)], ['SPANFO', dcmR4(q.spanfo)], ['CHRDFI', dcmR4(q.chrdfi)], ['CHRDFO', dcmR4(q.chrdfo)], ['PHETE', dcmR4(q.phete)]]]] })], iR);
  }
  if (G.propeller) {
    const p = G.propeller;
    add('antrieb', 'Propeller-Einfluss', 'nur zum Vergleich, geht nicht in die Rechnung ein: Längsbeiwerte mit Propeller im Reiseflug (Schub = Widerstand); den Propeller-Einfluss rechnet der Rechner selbst dazu (Normalkraft, Strahl). Unterschied zu „voll“ unter dem Vergleich mit dem Rechner', [dcmFall(G, 'WALDBRAND-UAV MIT PROPELLER', { alpha, trapez: true, leitwerk: true, sektion: true, nur: iR, zusatz: [['PROPWR', [['AIETLP', 0], ['NENGSP', 1], ['THSTCP', dcmR4(p.ct)], ['PHALOC', dcmR4(p.x)], ['PHVLOC', dcmR4(p.z)], ['PRPRAD', dcmR4(p.r)], ['BWAPR3', dcmR4(p.bw3)], ['BWAPR6', dcmR4(p.bw6)], ['BWAPR9', dcmR4(p.bw9)], ['NOPBPE', p.blaetter], ['BAPR75', dcmR4(p.beta75)], ['YP', 0], ['CROT', false]]]] })], iR);
  }
  const aD = G.flug.alphaDaempfung;
  if (Array.isArray(aD) && aD.length) add('daempfung', 'Nickdämpfung im Reiseflug', `C_Lq, C_mq, C_Lα̇, C_mα̇ beim Reiseflug-α von „voll“ (${dcmTxtZahl(aD[0], 2)}°): DATCOM rechnet sie beim ersten Winkel der Tabelle; zweiter Durchgang nach „voll“`, [dcmFall(G, 'WALDBRAND-UAV DAEMPFUNG REISEFLUG', { alpha: aD, trapez: true, leitwerk: true, sektion: true, nur: iR, karten: ['DAMP'] })], iR);
  return L;
}
// Zweiter Durchgang nach dem Lauf „voll“: DATCOM rechnet C_Lq und C_mq nur beim ersten α der Tabelle (Höhenleitwerk mit
// seinem Auftriebsanstieg dort, datcom.f DNPWBT: CLAH = HT(101)); C_Lα̇ und C_mα̇ enthalten denselben Wert. Der Lauf
// „daempfung“ beginnt deshalb beim Reiseflug-α, das erst „voll“ liefert (dcmReiseAlpha, Auftrieb des Reiseflugs im Bezug der
// DATCOM-Rechnung). Seine Tabelle wird in der Geometrie vermerkt (flug.alphaDaempfung), damit dcmLaeufe dasselbe Deck später
// wieder erzeugt (Eingabe herunterladen). outs: Läufe mit Ausgabe; C: Rechnerfall ohne DATCOM (Masse, Luftdichte, Fahrt).
function dcmLaeufeNach(geo, outs, C) {
  const voll = (outs || []).find(o => o.key === 'voll');
  if (!voll || !voll.out || !C) return [];
  const S = geo.ref && geo.ref.S > 0 ? geo.ref.S : C.pf.S, aR = dcmReiseAlpha(geo, voll.out, C.m * G / (0.5 * C.rho * C.P.v ** 2 * S));
  if (!fin(aR)) return [];
  const a1 = Math.round(aR * 100) / 100;
  geo.flug.alphaDaempfung = [a1, ...dcmAlphaTabelle(geo).filter(a => a > a1 + 0.5)].slice(0, 19);
  return dcmLaeufe(geo).filter(l => l.key === 'daempfung');
}
// Reiseflug im DATCOM-α: dort, wo DATCOM (Komplettflugzeug, Lauf „voll“) den Auftrieb des Reiseflugs erreicht; beim Rechner
// liegt der Rumpf dann in Flugrichtung (α = 0). Nur ein Schnitt innerhalb der α-Tabelle zählt: Liegt der Reise-Auftrieb über
// DATCOMs C_A,max (Entwurf nach DATCOM unter der Mindestfahrt), gäbe die Verlängerung über die ersten Punkte einen Winkel im
// abgerissenen Bereich (v = 7 m/s: −1,04°, C_Lα dort −10,7/rad) – dann NaN. out: Text von datcom.out oder schon zerlegt (dcmParse)
function dcmReiseAlpha(G, out, clReise) {
  if (!out || !fin(clReise)) return NaN;
  const e = typeof out === 'string' ? dcmParse(out) : out, M = G.flug.mach[G.flug.iReise];
  const s = e.seiten.find(x => x.art === 'statisch' && x.flug && Math.abs(x.flug.mach - M) < 6e-4 && x.konfiguration === DCM_KONF[0]);
  const p = s ? dcmSpalte(s, 'statisch', 'CL').filter(q => fin(q.x) && fin(q.y)).map(q => ({ x: q.x, y: q.y - clReise })) : [];
  return p.some((q, i) => i > 0 && q.y * p[i - 1].y <= 0) ? dcmNullstelle(p) : NaN;
}
// Ende der Gondel, wenn der Körper hinten in einen dünnen Leitwerksträger übergeht. Rechner: Station am Gondelende (iGondel,
// dcmGeoRechner; Rohr bis zum Leitwerksfuß angehängt). CATIA (Träger im Modell oder aus dem Rechner angehängt): die hinteren
// Stationen mit fast gleichem, kleinem Radius (bis 1,15 × Radius am Ende, dieser höchstens 35 % des größten) über mindestens
// ein Viertel der Körperlänge; eine Endkappe (höchstens zwei Stationen, Radius unter 75 % der vorigen; v1: 0 mm, v3: 6 mm
// nach 15 mm) zählt nicht mit. Ergebnis: Index der letzten Station der Gondel, sonst −1 (kein Träger).
function dcmGondelEnde(r) {
  const n = r && r.x ? r.x.length : 0; if (n < 4) return -1;
  if (Number.isInteger(r.iGondel)) return r.iGondel >= 2 && r.iGondel < n - 1 ? r.iGondel : -1;
  let e = n - 1; for (let k = 0; k < 2 && e > 2 && r.R[e] < 0.75 * r.R[e - 1]; k++) e--;
  const Rb = r.R[e], Rmax = Math.max(...r.R), L = r.x[n - 1] - r.x[0];
  if (!(Rb > 0) || Rb > 0.35 * Rmax) return -1;
  let j = e; while (j > 0 && r.R[j - 1] <= 1.15 * Rb + 5e-4) j--;
  return j >= 2 && r.x[e] - r.x[j] >= 0.25 * L ? j - 1 : -1;
}
// Körper nur bis Station i (Gondel ohne Träger)
function dcmRumpfBis(r, i) {
  const s = a => (Array.isArray(a) ? a.slice(0, i + 1) : a);
  return { ...r, x: s(r.x), S: s(r.S), P: s(r.P), R: s(r.R), ZU: s(r.ZU), ZL: s(r.ZL) };
}
// Endscheibenwirkung des Höhenleitwerks am Seitenleitwerk (datcom.f SUBLAT, Bild 5.3.1.1-22B mit z_H/b_V und x̄/c_V, dazu 22C):
// DATCOM nimmt die Höhe des Höhenleitwerks ZH von z = 0 aus, wo bei ihm der gedachte Fuß des Seitenleitwerks auf der Rumpfachse
// liegt, und misst dort auch die Flossentiefe c_V; ZV zieht es nur für den Hebel z_V ab. Unsere Flosse beginnt bei ZV auf dem hoch
// liegenden Träger: Beim Kreuzleitwerk (Höhenleitwerk am Flossenfuß) sah DATCOM z_H/b_V ≈ 0,5 statt 0 und rechnete den Seitenleitwerks-
// anteil von C_Yβ und C_nβ rund 17 % zu klein (Schlussprüfung 2, N5). ZH bestimmt in „voll“ aber auch Abwind und Staudruck am
// Höhenleitwerk; der Lauf „seite“ nimmt deshalb nur für die Seitenbeiwerte die Höhe über dem Fuß der echten Flosse (zFuss; bei n_S
// Flossen auf die Höhe des Ersatzleitwerks umgerechnet, damit z_H/b_V gleich bleibt). Ein Höhenleitwerk unter dem Flossenfuß zählt
// wie am Fuß (das Bild beginnt dort). Einstellwinkel des Höhenleitwerks 0: DATCOM zieht sonst einen Anteil davon von ZH ab und lässt
// bei ZH < 0 die Endscheibenwirkung ganz weg (Höhenleitwerk am Fuß mit positivem Einstellwinkel). Ergebnis null, wenn sich nichts
// ändert (Flossenfuß auf der Rumpfachse; T-Leitwerk: z_H/b_V ≥ 1 in beiden Fällen), sonst { zH (für „seite“), zVoll, zEcht }.
// DCM_SEITE_N: Beiwerte mit einem Seitenleitwerksanteil, die dcmAuswerten aus „seite“ übernimmt (C_Yp, C_lp, C_np gibt DATCOM ohne ihn aus)
const DCM_SEITE_N = ['CYb', 'Cnb', 'Clb', 'Cnr', 'Clr'];
function dcmSeiteHoehe(G) {
  const v = G && G.slw, h = G && G.hlw;
  if (!v || !h || !fin(h.zLE0) || !(v.s > 0)) return null;
  const zF = fin(v.zFuss) ? v.zFuss : v.zLE0, sF = fin(v.sFlosse) && v.sFlosse > 0 ? v.sFlosse : v.s;
  const zVoll = h.zLE0 >= 0 ? Math.min(1, h.zLE0 / v.s) : NaN, zEcht = Math.min(1, Math.max(0, h.zLE0 - zF) / sF);
  if (fin(zVoll) && Math.abs(zVoll - zEcht) < 0.01) return null;
  return { zH: zEcht * v.s, zVoll, zEcht };
}
// Schlankheit l_B²/S_BS eines Körpers wie in DATCOM (S_BS: Seitenfläche aus Ober- und Unterkante, sonst 2·R); Bild
// 5.2.3.1-8 (K_N für C_nβ des Rumpfes) reicht von 2,5 bis 20
function dcmSchlankheit(r) {
  const n = r.x.length, h = i => (r.ZU && r.ZL ? r.ZU[i] - r.ZL[i] : 2 * r.R[i]); let S = 0;
  for (let i = 1; i < n; i++) S += (r.x[i] - r.x[i - 1]) * (h(i) + h(i - 1)) / 2;
  return S > 0 ? (r.x[n - 1] - r.x[0]) ** 2 / S : NaN;
}

/* ---------- Ergebnisse auswerten ----------
   laeufe: [{key, titel, deck, out, ms, fehler}] → kompaktes Ergebnis für den Modellzustand (ohne Rohausgaben).
   v: 2 seit der Schlussprüfung vom 06.12.2026 (α-Tabelle je Entwurf, Läufe „gondel“ und „daempfung“, Ablesung beim
   Reiseflug-α); v: 3 seit der Schlussprüfung 2 vom 07.12.2026 (Profil-c_lα begrenzt wie in den Formeln, Lauf „seite“ für die
   Endscheibenwirkung des Höhenleitwerks, Prüfung des Höhenleitwerks allein in der α-Tabelle, Rückfall ohne „voll“ mit Korrekturen,
   Pfeilung der Rechnung in ref). Gespeicherte Ergebnisse früherer Fassungen gelten unverändert weiter; die Ansicht DATCOM empfiehlt,
   neu zu rechnen. */
const DCM_ERGEBNIS_V = 3;
function dcmAuswerten(G, laeufe, kontext) {
  const k = kontext || {}, res = { v: DCM_ERGEBNIS_V, modus: G.modus, at: k.at || '', laeufe: {}, kenn: {}, ruder: {}, polar: null, teil: null, ref: null };
  // Kennwerte und Polare je Geschwindigkeit, Index wie G.flug (null, wo ein Lauf fehlt); die Läufe „voll_vN“ ergänzen „voll“
  const nM = G.flug.mach.length, leer = () => Array.from({ length: nM }, () => null), pol = { mach: leer(), v: leer(), tab: leer() };
  const voll = laeufe.find(l => l.key === 'voll'), eVoll = voll && voll.out ? dcmParse(voll.out) : null, hin = [];
  // Reiseflug im DATCOM-α: dort, wo DATCOM den Auftrieb des Reiseflugs erreicht (beim Rechner liegt der Rumpf dann in Flugrichtung).
  // Erreicht DATCOM ihn nicht (Reise-Auftrieb über DATCOMs C_A,max), läge der Flügel bei α = 0 schon im Abriss (v = 7 m/s: C_Lα
  // −8,5/rad, x_N 0,09 m; Gegenprüfung D3): dann gehen C_Lα, C_mα, Neutralpunkt, Abwind und die Ableitungen aus „voll“ nicht in
  // den Vorrang (ueberAbriss, unten); Polare, c_A,max und Ruderwirkung bleiben wählbar
  // Nur eine Ausgabe mit Ergebnisseiten des Komplettflugzeugs bei Reise-Mach sagt etwas über den Abriss: ohne sie (z. B. Namelist-
  // Fehler) ist „voll“ gescheitert, der Hinweis „über dem Abriss“ wäre falsch (Schlussprüfung 2, DK3)
  let aReise = 0, ueberAbriss = false;
  const mR = G.flug.mach[G.flug.iReise], vollSeite = !!eVoll && eVoll.seiten.some(s => s.art === 'statisch' && s.flug && Math.abs(s.flug.mach - mR) < 6e-4 && s.konfiguration === DCM_KONF[0]);
  if (eVoll) {
    const a = dcmReiseAlpha(G, eVoll, k.clReise); if (fin(a)) aReise = a;
    else if (fin(k.clReise) && vollSeite) { ueberAbriss = true; hin.push(`Reiseflug: DATCOM erreicht den Auftrieb des Reiseflugs (C_A = ${dcmTxtZahl(k.clReise, 3)}) in seiner α-Tabelle nicht – der Entwurf liegt nach DATCOM über dem Abriss, bei α = 0 wäre DATCOMs Flügel schon abgerissen. C_Lα, C_mα, Neutralpunkt, Abwind sowie Stabilitäts- und Dämpfungsbeiwerte aus DATCOM werden deshalb nicht verwendet; es gelten die Formeln des Rechners.`); }
  }
  for (const l of laeufe) {
    const info = { titel: l.titel, zweck: l.zweck, ok: !l.fehler && !!l.out, ms: l.ms || 0, fehler: l.fehler || null, warnungen: [], abbrueche: [], eingabefehler: [], extrap: [], exit: l.exitCode || 0 };
    res.laeufe[l.key] = info;
    // Laufzeitfehler (z. B. Falle in der Fortran-Laufzeit): Ergebnisse bis dahin bleiben nutzbar, werden aber gemeldet
    if (l.exitCode) info.laufzeit = `DATCOM endete mit Status ${l.exitCode}${l.trap ? ` (${String(l.trap).slice(0, 80)})` : ''}${l.stderr ? ': ' + String(l.stderr).trim().split('\n').filter(z => !/^\s*Return to main program/.test(z)).slice(-2).join(' / ').slice(0, 200) : ''}`;
    if (!l.out) continue;
    const e = dcmParse(l.out);
    info.warnungen = e.warnungen.slice(0, 20); info.abbrueche = e.abbrueche.slice(0, 20); info.eingabefehler = e.eingabefehler.slice(0, 20);
    info.extrap = dcmExtrapolation(l.out).slice(0, 60);
    if (!e.seiten.some(s => s.art === 'statisch' || s.art === 'steuerflaeche')) { info.ok = false; info.fehler = info.fehler || 'keine Ergebnisseiten in datcom.out'; continue; }
    // NaN oder unendlich in den genutzten Tabellen (Hauptkonfiguration, Ruder; dcmNanStellen): Methode für diese Geometrie nicht
    // anwendbar – der Lauf gilt als gescheitert, seine Kennwerte werden nicht übernommen
    const nan = dcmNanStellen(e);
    if (nan.length) { info.ok = false; info.nan = nan.slice(0, 10); info.fehler = `DATCOM liefert NaN oder unendliche Werte (${nan.slice(0, 2).join('; ')}${nan.length > 2 ? ' …' : ''}) – Methode für diese Geometrie nicht anwendbar`; continue; }
    const kw = dcmKennwerte(e, { alphaReise: aReise });
    // Index der Geschwindigkeit: aus dem Lauf (eine Machzahl je Deck), bei älteren Decks mit mehreren über die Machzahl
    const iVon = M => (Number.isInteger(l.nur) && kw.je_mach.length <= 1 ? l.nur : G.flug.mach.findIndex(x => Math.abs(x - M) < 6e-4));
    const ziel = /^voll_v\d+$/.test(l.key) ? 'voll' : l.key, arr = res.kenn[ziel] || (res.kenn[ziel] = leer());
    for (const m of kw.je_mach) { const i = iVon(m.mach); if (i >= 0 && i < nM) arr[i] = dcmKompakt(m); }
    if (ziel === 'voll') {
      // Polare je Geschwindigkeit (Komplettflugzeug): α, CL, CD, CM für Diagramme und den wählbaren Widerstandsvorrang
      for (const s of e.seiten.filter(x => x.art === 'statisch' && x.flug && x.konfiguration === DCM_KONF[0])) {
        const t = s.tabellen.find(x => x.art === 'statisch'), i = iVon(s.flug.mach); if (!t || i < 0 || i >= nM) continue;
        pol.mach[i] = s.flug.mach; pol.v[i] = G.flug.v[i];
        pol.tab[i] = t.zeilen.map(r => [r.werte.ALPHA, r.werte.CL, r.werte.CD, r.werte.CM]);
      }
    }
    if (l.key === 'voll') {
      res.teil = { rumpf: kw.rumpf, flaechen: kw.flaechen };
      res.profile = kw.profile;
      // Bauteilaufbau (BUILD) bei Reise-Mach: CLα, Cmα, CD0 je Konfiguration
      const M = G.flug.mach[G.flug.iReise];
      res.aufbau = e.seiten.filter(x => x.art === 'statisch' && x.flug && Math.abs(x.flug.mach - M) < 6e-4).map(s => {
        const sp = n => dcmSpalte(s, 'statisch', n), je = s.ableitungJe === 'Radiant' ? 1 : DCM_GRAD;
        return { konf: s.konfiguration.replace(/ CONFIGURATION$/, ''), CLa: dcmInterp(sp('CLA'), aReise) * je, Cma: dcmInterp(sp('CMA'), aReise) * je, CD0: dcmInterp(sp('CL').map((p, i) => ({ x: p.y, y: sp('CD')[i].y })), 0), CYb: dcmErster(sp('CYB')) * je, Cnb: dcmErster(sp('CNB')) * je, Clb: dcmInterp(sp('CLB'), aReise) * je };
      });
    }
    for (const m of kw.je_mach) {
      if (m.hoehenruder) res.ruder.hoehenruder = m.hoehenruder;
      if (m.trimm) res.ruder.trimm = m.trimm;
      if (m.querruder) res.ruder.querruder = m.querruder;
    }
  }
  res.polar = pol.tab.some(Boolean) ? pol : null;
  // pfeilVK: Vorderkantenpfeilung des Flügels, wie ihn DATCOM rechnet (gleichwertiges Trapez), für die Prüfung beim Vorrang (dcmVorrangPruefen)
  res.ref = { xcg: G.cg.x, zcg: G.cg.z, S: G.ref.S, cbar: G.ref.cbar, b: G.ref.b, xMac: G.fluegel.xMac, xLE0: G.fluegel.xLE0, aReise, iReise: G.flug.iReise, mach: G.flug.mach, v: G.flug.v,
    pfeilVK: G.fluegel.trapez && fin(G.fluegel.trapez.pfeilVK) ? G.fluegel.trapez.pfeilVK : NaN };
  const iR = G.flug.iReise, kV = res.kenn.voll && res.laeufe.voll && res.laeufe.voll.ok ? res.kenn.voll[iR] : null, zTxt = (x, d) => dcmTxtZahl(x, d);
  if (kV && ueberAbriss) {
    // Reise-Auftrieb über DATCOMs C_A,max: was beim Reiseflug-α abgelesen würde, fehlt (Hinweis oben)
    for (const n of ['CLa', 'Cma', 'xN', 'stabilitaetsmass', 'dEpsDa', ...DCM_DERIV]) if (n in kV) { delete kV[n]; kV.fehlend = [...(kV.fehlend || []), n + ' (Reiseflug über DATCOMs Abriss)']; }
  } else if (kV) {
    // Längsbeiwerte beim Reiseflug-α abgelesen; weicht es deutlich vom Rechner (Rumpf in Flugrichtung, α = 0) ab, sagen wir es
    if (Math.abs(aReise) > 1) hin.push(`Reiseflug: DATCOM erreicht den Auftrieb des Reiseflugs bei α = ${zTxt(aReise, 2)}° (Rumpfachse), der Rechner bei 0°. C_Lα, C_mα, Neutralpunkt, Abwind und die Seiten- und Rollbeiwerte sind bei α = ${zTxt(aReise, 2)}° abgelesen.`);
    // C_lp, C_np, C_Yp: nur gültig, wenn der Flügel allein in der α-Tabelle genau einmal das Vorzeichen wechselt (dcmAlphaTabelle)
    const fw = dcmFluegelTabelle(eVoll, G.flug.mach[iR]);
    if (fw && !fw.ok) {
      for (const n of ['Clp', 'Cnp', 'CYp']) { delete kV[n]; kV.fehlend = [...(kV.fehlend || []), n + ' (α-Tabelle)']; }
      hin.push(`Rolldämpfung: Der Flügel allein hat in der α-Tabelle von „voll“ nicht genau einen Nullauftrieb (C_A = ${zTxt(fw.cl1, 3)} bei ${zTxt(fw.a1, 1)}°, ${zTxt(fw.clN, 3)} bei ${zTxt(fw.aN, 1)}°). DATCOMs C_lp, C_np und C_Yp wären dann falsch und werden nicht verwendet; sie kommen aus den Formeln des Rechners.`);
    }
    // Anteil des Höhenleitwerks an C_lp (datcom.f SUBHYW): DATCOM nimmt seinen Auftriebsanstieg wie beim Flügel am Nullauftrieb der
    // α-Tabelle; geht das Höhenleitwerk allein dort nicht genau einmal von Ab- zu Auftrieb (Bedingung C_A(α₁) ≤ 0 ≤ C_A(α_N)), setzt
    // es eine geschätzte Nullstelle vor oder hinter die Tabelle – bis zur Polstelle. Sonst ist der Anteil klein (Standardentwurf unter
    // 0,5 % von C_lp); C_np und C_Yp hängen nicht daran (Schlussprüfung 2, DK1)
    const fh = dcmFluegelTabelle(eVoll, G.flug.mach[iR], 'HORIZONTAL TAIL CONFIGURATION');
    if (fh && !fh.ok && 'Clp' in kV) {
      delete kV.Clp; kV.fehlend = [...(kV.fehlend || []), 'Clp (α-Tabelle Höhenleitwerk)'];
      hin.push(`Rolldämpfung: Das Höhenleitwerk allein hat in der α-Tabelle von „voll“ nicht genau einen Nullauftrieb (C_A = ${zTxt(fh.cl1, 3)} bei ${zTxt(fh.a1, 1)}°, ${zTxt(fh.clN, 3)} bei ${zTxt(fh.aN, 1)}°). DATCOM schätzt seinen Anteil an C_lp dann außerhalb der Tabelle; C_lp aus DATCOM wird deshalb nicht verwendet und kommt aus den Formeln des Rechners (C_np und C_Yp hängen nicht daran).`);
    }
    // Nickdämpfung aus dem zweiten Durchgang (Tabelle beginnt beim Reiseflug-α, dcmLaeufeNach)
    const kD = res.kenn.daempfung && res.laeufe.daempfung && res.laeufe.daempfung.ok ? res.kenn.daempfung[iR] : null;
    if (kD && ['CLq', 'Cmq', 'CLad', 'Cmad'].every(n => fin(kD[n]))) {
      kV.alphaDaempfung = G.flug.alphaDaempfung ? G.flug.alphaDaempfung[0] : aReise;
      for (const n of ['CLq', 'Cmq', 'CLad', 'Cmad']) kV[n] = kD[n];
    } else if (fin(kV.Cmq)) hin.push('Nickdämpfung: Der Lauf „daempfung“ (Tabelle ab dem Reiseflug-α) fehlt oder ist gescheitert; C_Lq, C_mq, C_Lα̇ und C_mα̇ gelten deshalb beim ersten Winkel der Tabelle von „voll“, nicht im Reiseflug.');
    // Endscheibenwirkung des Höhenleitwerks am Seitenleitwerk (Lauf „seite“, dcmSeiteHoehe): Die Läufe unterscheiden sich nur in der Höhe
    // und im Einstellwinkel des Höhenleitwerks; Flügel, Rumpf und Höhenleitwerk geben in beiden dieselben Seitenbeiwerte (Bauteilaufbau,
    // Standardentwurf gleich auf 10⁻⁴), der Unterschied ist der Seitenleitwerksanteil. Er kommt vor der Korrektur mit der Gondel dazu
    // (die betrifft nur den Rumpfanteil). Fehlt der Lauf, bleiben die Werte aus „voll“ mit Hinweis (wie bei früheren Ergebnissen)
    const sh = dcmSeiteHoehe(G);
    if (sh) {
      const kS = res.kenn.seite && res.laeufe.seite && res.laeufe.seite.ok ? res.kenn.seite[iR] : null, d = {};
      if (kS) for (const n of DCM_SEITE_N) if (fin(kS[n]) && fin(kV[n])) { d[n] = kS[n] - kV[n]; kV[n] = kS[n]; }
      if (Object.keys(d).length) {
        kV.seite = { ...d, zVoll: sh.zVoll, zEcht: sh.zEcht };
        hin.push(`Seitenleitwerk: Endscheibenwirkung des Höhenleitwerks mit seiner Höhe über dem Flossenfuß (Lauf „seite“, z_H/b_V = ${zTxt(sh.zEcht, 2)} statt ${fin(sh.zVoll) ? zTxt(sh.zVoll, 2) : 'ohne Endscheibenwirkung'} in „voll“, wo DATCOM die Höhe von der Rumpfachse misst): Seitenleitwerksanteil C_nβ ${d.Cnb >= 0 ? '+' : ''}${zTxt(d.Cnb, 4)}, C_Yβ ${d.CYb >= 0 ? '+' : ''}${zTxt(d.CYb, 4)} je rad.`);
      } else hin.push(`Seitenleitwerk: Der Lauf „seite“ fehlt oder ist gescheitert. C_Yβ, C_nβ, C_lβ, C_nr und C_lr kommen aus „voll“, wo DATCOM die Höhe des Höhenleitwerks von der Rumpfachse misst (z_H/b_V = ${fin(sh.zVoll) ? zTxt(sh.zVoll, 2) : '–'} statt ${zTxt(sh.zEcht, 2)}): Der Seitenleitwerksanteil ist dann beim Kreuzleitwerk rund 15–20 % zu klein.`);
    }
    // C_lr fehlt, C_nr nicht: DATCOM rechnet C_lr nur für Λ_t/4 ≥ 0 (datcom.f CLRDER), sonst NDM für Flügel und Seitenleitwerksanteil. Es gilt die
    // Formel – nicht still (Schlussprüfung 2, SC2/N18; Messrauschen der Pfeilung im CATIA-Weg zählt als 0, dcmGeoStep)
    if (!fin(kV.Clr) && fin(kV.Cnr)) {
      const tL = G.fluegel && fin(G.fluegel.tanL) ? G.fluegel.tanL : 0;
      hin.push(`C_lr: ${tL < 0 ? `DATCOM hat für einen Flügel mit Vorwärtspfeilung (t/4-Linie ${zTxt(Math.atan(tL) * DCM_RAD, 2)}°) keine Methode` : 'DATCOM gibt keinen Wert aus'} (NDM); für C_lr gilt deshalb die Formel des Rechners.`);
    }
    // Seitenbeiwerte des Rumpfes mit der Gondel ohne Träger (Lauf „gondel“) statt mit Gondel und Träger als einem Körper:
    // C_nβ (Bild 5.2.3.1-8, sonst quadratisch verlängert) und C_Yβ (DATCOM nimmt die Querschnittsfläche bei x₀, das mit dem
    // langen Körper auf dem dünnen Träger liegt – Rumpfanteil fast null statt ≈ −2·S_max/S); Flügel und Leitwerk bleiben aus
    // „voll“, dort sieht das Seitenleitwerk den Träger als Körper unter sich. C_lβ des Flügel-Rumpfs ändert sich nicht.
    const kG = res.kenn.gondel && res.laeufe.gondel && res.laeufe.gondel.ok ? res.kenn.gondel[iR] : null, wb = (res.aufbau || []).find(a => a.konf === 'WING-BODY');
    const iG = dcmGondelEnde(G.rumpf), r = iG >= 0 ? dcmRumpfBis(G.rumpf, iG) : G.rumpf, lS = dcmSchlankheit(r), lT = dcmSchlankheit(G.rumpf);
    if (iG >= 0) {
      if (kG && wb && [kG.Cnb, wb.Cnb, kV.Cnb, kG.CYb, wb.CYb, kV.CYb].every(fin)) {
        kV.Cnb_traeger = kV.Cnb; kV.Cnb = kV.Cnb - wb.Cnb + kG.Cnb;
        kV.CYb_traeger = kV.CYb; kV.CYb = kV.CYb - wb.CYb + kG.CYb;
        kV.CnbRumpf = { traeger: wb.Cnb, gondel: kG.Cnb, traegerY: wb.CYb, gondelY: kG.CYb };
        res.aufbau.push({ konf: 'WING-BODY GONDEL', CLa: kG.CLa, Cma: kG.Cma, CD0: kG.CD0, CYb: kG.CYb, Cnb: kG.Cnb, Clb: kG.Clb });
        hin.push(`Seitenbeiwerte: Rumpfanteil von C_nβ und C_Yβ mit der Gondel ohne Leitwerksträger (Flügel-Rumpf C_nβ ${zTxt(kG.Cnb, 4)} statt ${zTxt(wb.Cnb, 4)}, C_Yβ ${zTxt(kG.CYb, 4)} statt ${zTxt(wb.CYb, 4)} je rad); DATCOMs Rumpfmethoden gelten nicht für Gondel und Träger als einen Körper (l_B²/S_BS = ${zTxt(lT, 1)}${lT > 20 ? ', außerhalb von Bild 5.2.3.1-8, das bis 20 reicht' : ''}).`);
      } else {
        // Werte aus „voll“ bleiben zum Nachsehen (wie im Erfolgsfall); C_nr rechnet dcmUmBezug dann mit der Formel um (dcmAbleitungen)
        if (fin(kV.Cnb)) kV.Cnb_traeger = kV.Cnb;
        if (fin(kV.CYb)) kV.CYb_traeger = kV.CYb;
        for (const n of ['Cnb', 'CYb']) { delete kV[n]; kV.fehlend = [...(kV.fehlend || []), n + ' (Lauf „gondel“ fehlt)']; }
        hin.push(`Seitenbeiwerte: Der Lauf „gondel“ fehlt oder ist gescheitert; C_nβ und C_Yβ aus „voll“ (Gondel und Träger als ein Körper${fin(kV.Cnb_traeger) ? `: ${zTxt(kV.Cnb_traeger, 4)} und ${zTxt(kV.CYb_traeger, 4)} je rad` : ''}) wären außerhalb von DATCOMs Rumpfmethoden und werden nicht verwendet – sie kommen aus den Formeln des Rechners, auch für die Umrechnung von C_nr auf den Schwerpunkt.`);
      }
    }
    // Bild 5.2.3.1-8 (K_N) gilt für l_B²/S_BS von 2,5 bis 20; DATCOM verlängert sonst quadratisch
    const lKN = res.laeufe[iG >= 0 ? 'gondel' : 'voll'], ueber = lKN && (lKN.extrap || []).some(x => /^5\.2\.3\.1-8/.test(x.fig) && x.ueber), wer = iG >= 0 ? 'Der Rumpf (Gondel ohne Träger)' : 'Der Rumpf';
    if (fin(lS) && (lS > 20 || lS < 2.5)) hin.push(`Richtungsstabilität: ${wer} liegt außerhalb von DATCOM-Bild 5.2.3.1-8 für C_nβ des Rumpfes (l_B²/S_BS = ${zTxt(lS, 1)}, Bild von 2,5 bis 20); C_nβ des Rumpfes ist unsicher.`);
    else if (ueber) hin.push(`Richtungsstabilität: DATCOM verlängert Bild 5.2.3.1-8 für C_nβ des Rumpfes über seinen Bereich (l_B²/S_BS = ${zTxt(lS, 1)} liegt innen, eine andere Eingangsgröße wie die Schwerpunktlage außen); C_nβ des Rumpfes ist unsicher.`);
  }
  // Rückfall in dcmOverride (kv[iR] || kv[0], dcmKennIndex): Ohne Kennwerte aus „voll“ gelten die der ersten Geschwindigkeit (Lauf ohne
  // Bauteilaufbau und Dämpfung). Die Korrekturen oben gehen dort nicht: ohne Flügel-Rumpf-Seite kein Abzug für Gondel und Träger als
  // einen Körper (Lauf „gondel“), ohne „voll“ kein Bezug für den Lauf „seite“. C_nβ und C_Yβ kommen dann aus den Formeln (wie bei
  // fehlendem Lauf „gondel“), über dem Abriss auch die dort abgelesenen Längs- und Seitenbeiwerte (Schlussprüfung 2, DK3)
  const kF = !kV && iR > 0 && res.kenn.voll && !res.kenn.voll[iR] ? res.kenn.voll[0] : null;
  if (kF) {
    const iG = dcmGondelEnde(G.rumpf), sh = dcmSeiteHoehe(G), wegS = iG >= 0 || !!sh ? ['Cnb', 'CYb'].filter(n => n in kF) : [];
    for (const n of wegS) { if (iG >= 0 && fin(kF[n])) kF[n + '_traeger'] = kF[n]; delete kF[n]; kF.fehlend = [...(kF.fehlend || []), n + ' (Rückfall ohne Lauf „voll“)']; }
    if (ueberAbriss) for (const n of ['CLa', 'Cma', 'xN', 'stabilitaetsmass', 'dEpsDa', ...DCM_DERIV]) if (n in kF) { delete kF[n]; kF.fehlend = [...(kF.fehlend || []), n + ' (Reiseflug über DATCOMs Abriss)']; }
    kF.rueckfall = true;
    if (wegS.length) hin.push(`Seitenbeiwerte: Der Lauf „voll“ lieferte keine Kennwerte; verwendet werden die bei ${zTxt(G.flug.v[0], 1)} m/s (Lauf ohne Bauteilaufbau und Dämpfung). Dort fehlen ${[iG >= 0 ? 'der Abzug für Gondel und Träger als einen Körper (Lauf „gondel“)' : '', sh ? 'die Endscheibenwirkung des Höhenleitwerks über dem Flossenfuß (Lauf „seite“)' : ''].filter(Boolean).join(' und ')} – C_nβ und C_Yβ kommen deshalb aus den Formeln des Rechners.`);
  }
  res.hinweise = hin;
  return res;
}
// Stellen mit NaN oder unendlich („nan“, „-nan“, „inf“ aus der Fortran-Ausgabe) in den Tabellen, die die Auswertung nutzt:
// Hauptkonfiguration je Machzahl (wie dcmKennwerte; Beiwerte, Abwind, Dämpfung, ohne Druckpunkt XCP) und Ruderseiten. Bauteile
// der Karte BUILD und Teilergebnisse der Karte PART zählen nicht: T-Leitwerke haben dort z. B. C_Yβ = −INF für Rumpf und
// Höhenleitwerk bzw. NaN in IV-W(H), obwohl die genutzten Beiwerte endlich sind.
function dcmNanStellen(e) {
  const r = [], kaputt = k => typeof k === 'string' && /^[-+]?(nan|inf)/i.test(k), st = e.seiten.filter(s => s.art === 'statisch' && s.flug);
  const haupt = new Set([...new Set(st.map(s => s.flug.mach))].map(M => { const sm = st.filter(s => s.flug.mach === M); return DCM_KONF.find(k => sm.some(s => s.konfiguration === k)) || sm[0].konfiguration; }));
  for (const s of e.seiten) {
    if (!(s.art === 'steuerflaeche' || ((s.art === 'statisch' || s.art === 'dynamisch') && haupt.has(s.konfiguration)))) continue;
    for (const t of s.tabellen) for (const z of t.zeilen || []) {
      const sp = Object.entries(z.kennung || {}).filter(([n, k]) => n !== 'XCP' && kaputt(k)).map(([n]) => n);
      if (sp.length) { r.push(`${(s.konfiguration || s.titel).replace(/ CONFIGURATION$/, '')}: ${sp.join(', ')}`); break; }
    }
  }
  return [...new Set(r)];
}
// Flügel allein in der α-Tabelle von „voll“ (Karte BUILD): genau ein Vorzeichenwechsel des Auftriebs von − nach +
// (Voraussetzung für C_lp, C_np, C_Yp aus DATCOM, dcmAlphaTabelle); null ohne Flügel-allein-Seite. konf: andere Bauteilseite,
// z. B. das Höhenleitwerk allein (SUBHYW nimmt seinen Anteil an C_lp ebenso am Nullauftrieb seiner Tabelle)
function dcmFluegelTabelle(e, M, konf) {
  const s = e && e.seiten.find(x => x.art === 'statisch' && x.flug && Math.abs(x.flug.mach - M) < 6e-4 && x.konfiguration === (konf || 'WING ALONE CONFIGURATION'));
  if (!s) return null;
  const cl = dcmSpalte(s, 'statisch', 'CL').filter(p => fin(p.x) && fin(p.y)), i0 = cl.findIndex(p => p.y > 0);
  if (cl.length < 3) return null;
  return { ok: cl[0].y <= 0 && i0 > 0 && cl.slice(i0).every(p => p.y > 0), a1: cl[0].x, cl1: cl[0].y, aN: cl[cl.length - 1].x, clN: cl[cl.length - 1].y };
}
// Kennwerte kompakt (ohne Tabellen) für den Modellzustand
function dcmKompakt(m) {
  const o = {};
  for (const [a, b] of Object.entries(m)) if (typeof b === 'number' && fin(b)) o[a] = b;
  o.mach = m.mach; o.konf = m.konfiguration; o.fehlend = m.fehlend; o.hinweise = (m.hinweise || []).slice(0, 10);
  if (m.nurLeitwerk) o.nurLeitwerk = m.nurLeitwerk; if (m.dynHinweise) o.dynHinweise = m.dynHinweise.slice(0, 6);
  if (m.polare) o.polare = m.polare;
  return o;
}
// Zusammenfassung der Extrapolationen (Karte PRINT EXTRAP, Seiten „EXTRAPOLATION MESSAGE SUMMARY“): je Meldung die
// Bildnummer im USAF-DATCOM-Handbuch, das rufende Unterprogramm und ob eine unabhängige Größe außerhalb des Bildes
// lag („**“ in der Ausgabe). DATCOM wiederholt die Zusammenfassung je Machzahl: gleiche Meldungen nur einmal.
function dcmExtrapolation(out) {
  const r = [], idx = new Map();
  let an = false, cur = null;
  for (const z of String(out).replace(/\r/g, '').split('\n')) {
    if (/EXTRAPOLATION MESSAGE SUMMARY/.test(z)) { an = true; cur = null; continue; }
    if (!an) continue;
    if (/^1/.test(z)) { an = false; cur = null; continue; }
    if (/\*NOTE\*|DENOTES THE INDEPENDENT|PROGRAM EXECUTION SEQUENCE/.test(z)) { cur = null; continue; }
    const m = z.match(/^0\s*(?:\d+\s+)?(\d+(?:\.\d+)+-[0-9A-Z]+)\s/);
    if (m) { cur = { fig: m[1], sub: '', ueber: false }; continue; }
    if (!cur) continue;
    if (!cur.sub) {
      const s = z.match(/^\s+([A-Z][A-Z0-9]*)\s+([A-Z][A-Z0-9]*)\s/);
      if (s) { cur.sub = s[2]; const k = cur.fig + '|' + cur.sub; if (idx.has(k)) cur = idx.get(k); else { idx.set(k, cur); r.push(cur); } }
      continue;
    }
    if (/\*\*/.test(z)) cur.ueber = true;
  }
  return r;
}
// Bereich einer Bildnummer im USAF-DATCOM-Handbuch (Abschnitt 4: Anstellwinkel, 5: Schiebewinkel, 6: Klappen und Ruder,
// 7: Dämpfung; zweite Stelle: Flügel, Rumpf, Kombination …) – damit sichtbar wird, welche Beiwerte betroffen sind
const DCM_BEREICHE = { '4.1': 'Flügel, Längsbeiwerte', '4.2': 'Rumpf, Längsbeiwerte', '4.3': 'Flügel-Rumpf, Längsbeiwerte', '4.4': 'Abwind und Leitwerk, Längsbeiwerte', '4.5': 'Komplettflugzeug, Längsbeiwerte', '4.6': 'Propeller (Antriebseinfluss), Längsbeiwerte',
  '5.1': 'Flügel, Seitenbeiwerte', '5.2': 'Flügel-Rumpf, Seitenbeiwerte', '5.3': 'Seitenleitwerk, Seitenbeiwerte', '5.4': 'Komplettflugzeug, Seitenbeiwerte',
  '6.1': 'Klappen und Höhenruder', '6.2': 'Querruder', '7.1': 'Flügel, Dämpfung', '7.2': 'Rumpf, Dämpfung', '7.3': 'Flügel-Rumpf, Dämpfung', '7.4': 'Komplettflugzeug, Dämpfung' };
function dcmBereich(fig) { const m = /^(\d+)\.(\d+)/.exec(fig || ''); return m ? DCM_BEREICHE[m[1] + '.' + m[2]] || 'Abschnitt ' + m[1] + '.' + m[2] : 'sonstige'; }
// Text der Extrapolations-Zusammenfassung (nur zur Anzeige in der Sitzung, in der gerechnet wurde): erste Seite je Lauf
function dcmExtrapolationText(out) {
  const L = String(out).replace(/\r/g, '').split('\n'), i = L.findIndex(z => /EXTRAPOLATION MESSAGE SUMMARY/.test(z));
  if (i < 0) return '';
  const r = [];
  for (let j = i; j < L.length && r.length < 400; j++) { if (j > i && /^1/.test(L[j])) break; r.push(L[j].replace(/^[01 ]/, ' ').replace(/\s+$/, '')); }
  return r.join('\n');
}

/* ---------- Vorrang vor den Formeln ----------
   Aus dem gespeicherten Ergebnis (S.dc) ein Übersteuerungsobjekt für buildCase(P, comps, k, ov).
   use[schlüssel] = 'd' (DATCOM) oder 'f' (Formel). Gilt nur, solange die Eingaben, die in die DATCOM-Rechnung
   eingingen, unverändert sind (Fingerabdruck). */
// Gelenkmomente des Höhenruders (hinge): Vorgabe Formel wie Widerstand und c_A,max. DATCOMs SYMFLP-Gelenkmomente liegen bei unseren
// Reynoldszahlen außerhalb seines Bereichs (Standardentwurf: C_hα +0,04 statt −0,69 je rad, Servo 1,11 statt 2,37 kg·cm, also 47 %
// der Profiltheorie und unter dem gemessenen Bereich von 50–70 %); mit der Profiltheorie bleibt der Servo konservativ ausgelegt
// (Schlussprüfung 07.12.2026, Gegenprüfung D8)
const DCM_USE_STD = { np: 'd', cla: 'd', deda: 'd', deriv: 'd', elev: 'd', ail: 'd', hinge: 'f', drag: 'f', clmax: 'f' };
// Wahl je Gruppe: Vorgabe, darüber die gespeicherte Wahl. v: Fassung des DATCOM-Ergebnisses (res.v). Ergebnisse einer früheren
// Fassung (v < 2) ohne eigene Wahl der Gelenkmomente rechnen wie damals: Gelenkmomente wie die Höhenruderwirkung (elev), bis zur
// Schlussprüfung vom 06.12.2026 galten sie nur zusammen mit ihr. Die Ansicht Ruder warnt, wenn der Servo dann kleiner ausfällt als
// nach der Profiltheorie.
function dcmWahl(use, v) {
  const u = { ...DCM_USE_STD, ...(use || {}) };
  if (!(use && (use.hinge === 'd' || use.hinge === 'f'))) u.hinge = fin(v) && v >= 2 ? DCM_USE_STD.hinge : u.elev;
  return u;
}
// Eingaben, die eine DATCOM-Rechnung bestimmen (Modus Rechner: alles; Modus CATIA: Leitwerk, Flug, Profilpolaren, Ruder, Antrieb)
const DCM_FP_FLUG = ['v', 'vmax', 'alt', 'hAGL', 'tMax', 'tMin'];
const DCM_FP_LW = ['tailArm', 'vH', 'vV', 'arH', 'arV', 'zTail', 'tailType', 'tailAirfoil', 'elevCf', 'elevMax', 'boomD', 'fusType'];
const DCM_FP_FL = ['span', 'area', 'planform', 'taper', 'centerFrac', 'washout', 'dihedral', 'sweep', 'airfoil', 'transition', 'cellMount', 'fusL', 'fusD', 'coneD', 'xWingLE', 'ailEta0', 'ailEta1', 'ailCf', 'ailMax', 'motorPos', 'propD', 'propPitch', 'propBlades', 'propChord', 'propGeom'];
// Modulbelag bei ebenen Modulen: Dann ist C.foil das Facettenprofil (core.js buildCase, solar.js solarLayout), seine Polaren gehen als
// CLALPA/CLMAX in jedes Deck (dcmSektion). Früher fehlten diese Eingaben, ein Ergebnis blieb nach einer Änderung „aktiv“ (Schlussprüfung 2,
// V1: modType, cellX1 → C_Lα bis +0,8 %). Geprüft 07.12.2026: jede ändert das Facettenprofil in mindestens einer Einstellung; Biege- und
// Dehngrenze, Zelldicke, Zelldurchmesser und Module auf den Rudern nicht (die zählen für die Facetten nicht mit; 33 Fälle mit fester
// Zellzahl und Modulart). Mit „Fläche vorgeben“ (solarMode 'area') gibt es keine Facetten, dann zählt nur solarMode
const DCM_FP_MODULE = ['solarMode', 'nCellsWing', 'cellType', 'cellA', 'cellGap', 'modType', 'modCells', 'modMin', 'modRows', 'modEdge', 'modGap', 'cellX0', 'cellX1', 'facetDev', 'cellRootGap', 'cellTipGap', 'cellJointGap', 'splits', 'splitEta'];
// ohneModule: wie vor dem 07.12.2026, ohne den Modulbelag (dcmGilt für frühere Ergebnisse)
function dcmFingerabdruck(P, modus, ohneModule) {
  const keys = modus === 'catia' ? [...DCM_FP_FLUG, ...DCM_FP_LW, 'airfoil', 'transition', 'cellMount', 'ailEta0', 'ailEta1', 'ailCf', 'ailMax', 'motorPos', 'propD', 'propPitch', 'propBlades', 'propChord', 'propGeom'] : [...DCM_FP_FLUG, ...DCM_FP_LW, ...DCM_FP_FL];
  if (!ohneModule && P.cellMount === 'flat') keys.push(...(P.solarMode === 'area' ? ['solarMode'] : DCM_FP_MODULE));
  return keys.map(k => k + '=' + (typeof P[k] === 'number' ? Math.round(P[k] * 1e6) / 1e6 : String(P[k]))).join(';');
}
// Fingerabdruck eines früheren Ergebnisses mit ebenen Modulen (vor dem 07.12.2026, ohne Modulbelag): Es gilt weiter wie bisher, Änderungen
// am Modulbelag machen es nicht veraltet; die Ansicht DATCOM empfiehlt, neu zu rechnen
const dcmFpAltFlach = fp => /(^|;)cellMount=flat(;|$)/.test(fp || '') && !/(^|;)solarMode=/.test(fp || '');
// Ohne vollständigen Bezug (Schwerpunkt, MAC-Vorderkante, Flügeltiefe, Spannweite; datcom_stand.js dcmBezugOk) ist ein Ergebnis
// beschädigt und gilt nicht. Fehlen die Kennwerte des Reiseflugs, gelten wie bisher die der ersten Geschwindigkeit (Lauf ohne
// Dämpfung); welche, sagt dcmKennIndex (datcom_stand.js), und die Ansicht DATCOM weist darauf hin
function dcmOverride(dc) {
  if (!dc || !dc.res || !dc.on || !dcmBezugOk(dc.res.ref)) return null;
  const r = dc.res, kv = (r.kenn && r.kenn.voll) || [], iR = r.ref ? r.ref.iReise : 0, m = kv[iR] || kv[0];
  if (!m) return null;
  return { fp: dc.fp, modus: r.modus, use: dcmWahl(dc.use, r.v), ref: r.ref, k: m, ruder: r.ruder || {}, polar: r.polar, rev: dc.rev || 0 };
}
// Gilt das Ergebnis für die Eingaben P? Ein früheres Ergebnis ohne Modulbelag im Fingerabdruck (dcmFpAltFlach) wie bisher ohne ihn
function dcmGilt(ov, P) {
  if (!(ov && ov.fp)) return false;
  return ov.fp === dcmFingerabdruck(P, ov.modus) || (P.cellMount === 'flat' && ov.fp === dcmFingerabdruck(P, ov.modus, true));
}
// Bezugsgrößen: DATCOM-Beiwerte gelten für Fläche S, Flügeltiefe c̄ und Spannweite b der DATCOM-Rechnung (bei CATIA-
// Geometrie die des CATIA-Flügels). Für den Rechner auf dessen S, c̄, b umrechnen, so dass Kräfte und Momente gleich
// bleiben (C_L·S, C_m·S·c̄, C_n·S·b; Drehraten mit c̄/2V bzw. b/2V). Neutralpunkt und Schwerpunkt bleiben als Abstand
// zur MAC-Vorderkante (ref.xMac, ref.xcg). Mit der Geometrie des Rechners sind alle Faktoren 1.
function dcmAufBezug(ov, pf) {
  const r = ov && ov.ref; if (!r || !fin(r.S) || !fin(r.cbar) || !fin(r.b) || !pf) return ov;
  const fS = r.S / pf.S, fc = r.cbar / pf.mac, fb = r.b / pf.b;
  if (Math.abs(fS - 1) < 1e-9 && Math.abs(fc - 1) < 1e-9 && Math.abs(fb - 1) < 1e-9) return ov;
  const L = fS, M = fS * fc, N = fS * fb;
  const F = { CLa: L, CLa_reise: L, CLa_null: L, CL_reise: L, CLmax: L, CD0: L, CDmin: L, CD_reise: L, CD0_polare: L, CL_Dmin: L, CL_LDmax: L,
    Cma: M, Cma_reise: M, Cma_null: M, Cm0: M, CLq: L * fc, CLad: L * fc, Cmq: M * fc, Cmad: M * fc,
    CYb: L, Cnb: N, CYb_traeger: L, Cnb_traeger: N, Clb: N, Clb_null: N, CYp: L * fb, Clp: N * fb, Cnp: N * fb, Cnr: N * fb, Clr: N * fb };
  // nur endliche Werte umrechnen: ein fehlender Wert (null aus Speicher oder Datei) bliebe sonst als null·f = 0 stehen, z. B. C_mδ = 0
  // mit Ausschlägen von über 20 000° (Schlussprüfung 2, N9)
  const sk = (x, f) => (fin(x) ? x * f : NaN);
  const kenn = k => {
    if (!k) return k;
    const o = { ...k }; for (const n in F) if (fin(o[n])) o[n] *= F[n];
    // Polare C_D = c0 + c1·C_L + c2·C_L² im neuen Bezug: c0·fS, c1, c2/fS
    if (k.polare) o.polare = { ...k.polare, c0: sk(k.polare.c0, fS), c2: sk(k.polare.c2, 1 / fS), gueltigCL: (k.polare.gueltigCL || []).map(v => sk(v, fS)) };
    if (fin(o.K)) o.K = k.K / fS;
    return o;
  };
  const ru = ov.ruder || {}, ruder = { ...ru };
  if (ru.hoehenruder) ruder.hoehenruder = { ...ru.hoehenruder, CLd: sk(ru.hoehenruder.CLd, L), Cmd: sk(ru.hoehenruder.Cmd, M) };
  if (ru.querruder) ruder.querruder = { ...ru.querruder, Cl_je_Differenz: sk(ru.querruder.Cl_je_Differenz, N), Cn_je_Differenz: sk(ru.querruder.Cn_je_Differenz, N), tabelle: (ru.querruder.tabelle || []).map(p => ({ ...p, y: sk(p.y, N) })) };
  const polar = ov.polar ? { ...ov.polar, tab: ov.polar.tab.map(t => (t ? t.map(z => [z[0], sk(z[1], L), sk(z[2], L), sk(z[3], M)]) : t)) } : ov.polar;
  return { ...ov, k: kenn(ov.k), ruder, polar, ref: { ...r, S: pf.S, cbar: pf.mac, b: pf.b, datcom: { S: r.S, cbar: r.cbar, b: r.b } } };
}
const dcmNutzt = (C, key) => !!(C && C.ov && C.ov.use[key] === 'd');

// Neutralpunkt: DATCOM (starr, ohne Antrieb) als Lage zur MAC; dazu die Zuschläge des Rechners für nachgiebigen Träger
// und Propeller (Differenz Rechner mit/ohne, beide mit demselben Abwind). In der Trimmart „Flügel verschieben“ wandert
// der Neutralpunkt so mit. opt.formel: ohne Neutralpunkt-Vorrang; opt.formel === 'alles': auch ohne DATCOM-Abwind.
function dcmNeutralpunkt(C, g, np, opt) {
  const ov = C.ov; if (!ov || (opt && opt.formel)) return np;
  const k = ov.k, out = { ...np, src: {}, alt: {} };
  if (ov.use.np === 'd' && fin(k.xN) && fin(ov.ref.xMac)) {
    const npR = neutralPoint({ ...C, struct: null }, g, { off: true, formel: true });
    const h = (k.xN - ov.ref.xMac) / ov.ref.cbar, d = np.xnp - npR.xnp;
    out.alt.xnp = np.xnp; out.xnp = g.xmac + h * C.pf.mac + d; out.src.xnp = 'd'; out.xnpStarr = g.xmac + h * C.pf.mac;
    out.alt.CLa = np.CLa;
    if (ov.use.cla === 'd' && fin(k.CLa)) { out.CLa = k.CLa + (np.CLa - npR.CLa); out.src.CLa = 'd'; }
  } else if (ov.use.cla === 'd' && fin(k.CLa)) {
    const npR = neutralPoint({ ...C, struct: null }, g, { off: true, formel: true });
    out.alt.CLa = np.CLa; out.CLa = k.CLa + (np.CLa - npR.CLa); out.src.CLa = 'd';
  }
  if (fin(np.dedaF) && np.deda !== np.dedaF) { out.alt.deda = np.dedaF; out.src.deda = 'd'; }
  return out;
}
// Längsbeiwerte aus DATCOM (C_Lα, Neutralpunkt, dε/dα) und c_A,max gelten nur, wenn sie plausibel sind – wie die Dämpfungsbeiwerte
// (dcmDaempfungPruefen); Bezug ist die Formel starr und ohne Antrieb (wie DATCOM), der Neutralpunkt als Abstand zur MAC-Vorderkante.
// Ohne Prüfung gingen unsinnige Werte mit der Vorgabe „DATCOM“ in Trimmung und Flugdynamik (Pfeilung 30°: Schwerpunkt 117 mm nach
// vorn; Reiseflug nahe an DATCOMs Abriss: 35 mm nach hinten; Schlussprüfung 2, DK2). Grenzen, geprüft an 34 Profilen × 2 Grundrissen,
// den Vorlagen, Varianten des Standardentwurfs (Leitwerk, Hebel, Grundriss, Spannweite, Fahrt) und den CATIA-Modellen v1–v4:
// - Pfeilung: Streckung·tan|Λ_VK| ≤ 4 (Λ_VK Vorderkantenpfeilung des Flügels, wie ihn DATCOM rechnet). DATCOMs Auftriebskurve des
//   Flügels (Bild 4.1.3.3-55A, Kennzahl J mit dem Glied (A·tan Λ_VK)³) wechselt bei A·tan Λ_VK um 4,5 den Zweig (geprüft für
//   Streckung 13 bis 30: 4,4 bis 4,9): bei Streckung 20 ab Λ_VK ≈ 13° fällt C_Lα um 10 % und der Neutralpunkt springt um 3 % MAC, ab
//   ≈ 18° wird die Kurve unbrauchbar (C_Lα bei 25° ×4,3, dε/dα 0,63, C_A bis 4). Bei Vorpfeilung bleibt sie glatt, aber DATCOMs
//   Flügel-Neutralpunkt (gleichwertiges Trapez) wandert gegen das Wirbelgitter um rund 0,5 % MAC je Grad. Darüber gilt alles, was
//   DATCOM aus der Auftriebskurve des Flügels abliest, nicht: C_Lα, Neutralpunkt, dε/dα, Nickdämpfung, c_A,max, Polare und die
//   Rolldämpfung (C_lp, C_np, C_Yp nimmt DATCOM aus derselben Kurve; bei 30° war C_np das −62-Fache der Formel).
// - 0,75 ≤ C_Lα,DATCOM/C_Lα,Formel ≤ 1,35 (geprüft 0,98…1,21), |x_N,DATCOM − x_N,Formel| ≤ 5 % MAC (geprüft höchstens 4,9 %; mehr
//   wäre die Hälfte des üblichen Stabilitätsmaßes von 10 %), 0 ≤ dε/dα ≤ 0,6 (geprüft 0,18…0,33; auch bei Streckung 6 liegt
//   2·C_Lα/(π·A) unter 0,5). Fällt eine davon heraus, gilt die ganze Gruppe nicht: C_Lα, Neutralpunkt und dε/dα liest DATCOM aus
//   derselben Kurve, und C_Lα̇, C_mα̇ (mit DATCOMs dε/dα) passen dann nicht zur Formel – die Nickdämpfung bleibt mit ihnen bei der Formel.
// - c_A,max,DATCOM ≤ 1,2·c_a,max des Profils (geprüft 0,93…1,00; ein Flügel erreicht das Profil-c_a,max nicht, das Höhenleitwerk
//   trägt wenig bei). Ein kleinerer Wert ergibt eine höhere Mindestfahrt (sichere Seite) und bleibt.
const DCM_LAENGS = ['CLa', 'Cma', 'xN', 'stabilitaetsmass', 'dEpsDa', 'CLq', 'Cmq', 'CLad', 'Cmad'];
const DCM_PFEIL_GRENZE = 4;
// a: DATCOM im Bezug des Rechners { CLa, h (x_N − x_MAC)/c̄, dEpsDa, CLmax, pfeil (A·tan|Λ_VK|), pfeilVK, A };
// f: Formel starr und ohne Antrieb { CLa, h, clmax (Profil) }. Ergebnis wie dcmDaempfungPruefen: [{ n, gruppe, d, f, grund }]
function dcmLaengsPruefen(a, f) {
  const aus = [];
  if (fin(a.pfeil) && a.pfeil > DCM_PFEIL_GRENZE) {
    aus.push({ n: 'Pfeilung', gruppe: [...DCM_LAENGS, 'CLmax', 'polar', 'Clp', 'Cnp', 'CYp'], d: a.pfeil, f: DCM_PFEIL_GRENZE, grund: `Pfeilung zu groß für DATCOMs Auftriebskurve: Streckung·tan|Λ_VK| = ${dcmTxtZahl(a.A, 1)}·tan ${dcmTxtZahl(Math.abs(a.pfeilVK), 1)}° = ${dcmTxtZahl(a.pfeil, 2)}, Grenze ${DCM_PFEIL_GRENZE}` });
    return aus;
  }
  const r = fin(a.CLa) && fin(f.CLa) && f.CLa > 0 ? a.CLa / f.CLa : NaN;
  if (fin(r) && (r < 0.75 || r > 1.35)) aus.push({ n: 'CLa', gruppe: DCM_LAENGS, d: a.CLa, f: f.CLa, grund: `${dcmTxtZahl(r, 2)}-mal so groß wie die Formel (erlaubt 0,75 bis 1,35)` });
  if (fin(a.h) && fin(f.h) && Math.abs(a.h - f.h) > 0.05) aus.push({ n: 'xN', gruppe: DCM_LAENGS, d: a.h, f: f.h, grund: `${dcmTxtZahl(Math.abs(a.h - f.h) * 100, 1)} % MAC ${a.h > f.h ? 'hinter' : 'vor'} der Formel (erlaubt 5 %)` });
  if (fin(a.dEpsDa) && (a.dEpsDa < 0 || a.dEpsDa > 0.6)) aus.push({ n: 'dEpsDa', gruppe: DCM_LAENGS, d: a.dEpsDa, f: f.deda, grund: `außerhalb von 0 bis 0,6` });
  if (fin(a.CLmax) && fin(f.clmax) && f.clmax > 0 && a.CLmax > 1.2 * f.clmax) aus.push({ n: 'CLmax', gruppe: ['CLmax'], d: a.CLmax, f: f.clmax, grund: `über dem 1,2-fachen c_a,max des Profils (${dcmTxtZahl(f.clmax, 2)})` });
  return aus;
}
// DATCOM-Werte für dcmLaengsPruefen aus Kennwerten k und Bezug r im Bezug des Rechners (nach dcmAufBezug; Neutralpunkt als Abstand zur
// MAC-Vorderkante wie in dcmNeutralpunkt). Λ_VK aus r.pfeilVK (seit Fassung 3), bei früheren Ergebnissen aus dem Flügel des Rechners pf
function dcmLaengsWerte(k, r, pf) {
  const rD = r.datcom || r, lam = fin(r.pfeilVK) ? r.pfeilVK : dcmTrapez(pf.S, pf.b, pf.mac, 0, pf.tanL).pfeilVK, A = rD.b * rD.b / rD.S;
  return { CLa: k.CLa, h: fin(k.xN) && fin(r.xMac) ? (k.xN - r.xMac) / r.cbar : NaN, dEpsDa: k.dEpsDa, CLmax: k.CLmax, pfeil: A * Math.tan(Math.abs(lam) * DEG), pfeilVK: lam, A };
}
// Vorrang je Fall prüfen (buildCase, einmal mit der Ausgangslage g, damit die Wahl in der Trimmung nicht hin und her springt):
// unplausible Werte fehlen dann in ov.k (die Formeln gelten, Quellenmarke Formel), verworfen nennt sie mit Grund für die Ansicht DATCOM.
// Gilt für jedes Ergebnis, auch gespeicherte: Die DATCOM-Zahlen bleiben, wie sie sind; nur unplausible werden nicht verwendet
// (wie bei den Dämpfungsbeiwerten)
function dcmVorrangPruefen(C, g) {
  const ov = C.ov; if (!ov || !ov.k) return ov;
  const k = ov.k, pf = C.pf, npF = neutralPoint({ ...C, struct: null, pw: null }, g, { off: true, formel: 'alles' });
  const aus = dcmLaengsPruefen(dcmLaengsWerte(k, ov.ref, pf), { CLa: npF.CLa, h: (npF.xnp - g.xmac) / pf.mac, deda: npF.deda, clmax: C.clmaxRef });
  if (!aus.length) return ov;
  const weg = new Set(aus.flatMap(v => v.gruppe)), kk = { ...k };
  for (const n of weg) if (n in kk) { delete kk[n]; kk.fehlend = [...(kk.fehlend || []), n + ' (nicht plausibel)']; }
  return { ...ov, k: kk, polar: weg.has('polar') ? null : ov.polar, verworfen: aus };
}
// Verschiebung des Schwerpunkts gegenüber der DATCOM-Rechnung, relativ zur MAC-Vorderkante gemessen (CATIA- und
// Rechner-Koordinaten dürfen verschieden liegen); x nach hinten positiv
const dcmDxS = C => (C.bal.xcg - C.bal.g.xmac) - (C.ov.ref.xcg - C.ov.ref.xMac);
// Ableitungen auf einen anderen Bezugspunkt (Schwerpunkt) umrechnen: d = Δx/c̄, db = Δx/b (x nach hinten positiv).
// ersatz: C_nβ und C_Yβ für die Umrechnung von C_nr, wenn DATCOM sie nicht liefert (Lauf „gondel“ gescheitert) – sonst würde
// C_nr mit C_nβ = C_Yβ = 0 umgerechnet (Gegenprüfung D6); dazu C_Yr, das DATCOM nie ausgibt. Die Aufrufer geben die Formel starr
// und ohne Antrieb (wie DATCOM). C_nr: am alten Bezugspunkt gilt β_alt = β + 2·d_b·r̂ (β, r̂ am Schwerpunkt), um den Schwerpunkt
// C_n = C_n,alt + d_b·C_Y, also
// C_nr′ = C_nr + 2d_b·C_nβ + d_b·C_Yr + 2d_b²·C_Yβ (früher ohne d_b·C_Yr, den Term erster Ordnung: bei Δx = 5 cm halb so groß wie die
// Formel selbst, Schlussprüfung 2, DK4)
function dcmUmBezug(a, dx, cbar, b, ersatz) {
  const d = dx / cbar, db = dx / b, o = { ...a }, e = ersatz || {}, w = n => (fin(a[n]) ? a[n] : fin(e[n]) ? e[n] : 0);
  if (fin(a.Cma) && fin(a.CLa)) o.Cma = a.Cma + a.CLa * d;
  if (fin(a.CLq) && fin(a.CLa)) o.CLq = a.CLq - 2 * d * a.CLa;
  if (fin(a.Cmq)) o.Cmq = a.Cmq - 2 * d * (a.Cma || 0) + d * (a.CLq || 0) - 2 * d * d * (a.CLa || 0);
  if (fin(a.Cmad) && fin(a.CLad)) o.Cmad = a.Cmad + d * a.CLad;
  if (fin(a.Cnb) && fin(a.CYb)) o.Cnb = a.Cnb + db * a.CYb;
  if (fin(a.Cnr)) o.Cnr = a.Cnr + 2 * db * w('Cnb') + db * w('CYr') + 2 * db * db * w('CYb');
  if (fin(a.Clr) && fin(a.Clb)) o.Clr = a.Clr + 2 * db * a.Clb;
  if (fin(a.Cnp) && fin(a.CYp)) o.Cnp = a.Cnp + db * a.CYp;
  return o;
}
// Stabilitätsableitungen: DATCOM (starr und ohne Antrieb, am Bezugspunkt der Rechnung) auf den jetzigen Schwerpunkt, dazu die
// Zuschläge des Rechners wie beim Neutralpunkt: Formel (Flügelbiegung als V-Form, nachgiebiger Träger k_Flex und Strahl η an
// beiden Leitwerken, Propeller-Normalkraft) minus dieselbe Formel starr und ohne Antrieb, beide mit demselben Abwind und
// Schwerpunkt. Früher kamen nur Flügelbiegung (C_lβ) und Normalkraft (C_Yβ, C_nβ) dazu, k_Flex·η der Leitwerke fehlte
// (Schlussprüfung 06.12.2026). C_Yr bleibt Formel (gibt DATCOM nicht aus)
const DCM_DERIV = ['CLq', 'Cmq', 'CLad', 'Cmad', 'CYb', 'Clb', 'Cnb', 'CYp', 'Clp', 'Cnp', 'Cnr', 'Clr'];
// Dämpfungsableitungen aus DATCOM gelten nur, wenn sie plausibel sind: C_lp, C_mq und C_nr negativ und höchstens Faktor 3
// neben der Formel des Rechners, starr und ohne Antrieb wie DATCOM (Schlussprüfung 06.12.2026: C_lp mit falschem Vorzeichen
// oder Polstelle, wenn DATCOMs Nullauftriebs-Suche danebengeht, z. B. AtlantikSolar mit Abtrieb des Flügels nach dem Abriss).
// Sonst bleibt die ganze Gruppe bei der Formel: C_np und C_Yp hängen in DATCOM an derselben Rechnung wie C_lp, C_lr an C_nr;
// C_Lq, C_Lα̇ und C_mα̇ enthalten denselben Auftriebsanstieg des Höhenleitwerks wie C_mq (datcom.f DNPWBT).
const DCM_DAEMPFUNG = [['Clp', ['Clp', 'Cnp', 'CYp']], ['Cmq', ['Cmq', 'CLq', 'CLad', 'Cmad']], ['Cnr', ['Cnr', 'Clr']]];
function dcmDaempfungPruefen(u, d) {
  const aus = [];
  for (const [n, gruppe] of DCM_DAEMPFUNG) {
    const x = u[n], f = d[n], r = fin(f) && f < 0 ? x / f : NaN;
    if (!fin(x)) continue;
    if (x >= 0) aus.push({ n, gruppe, d: x, f, grund: 'nicht negativ (keine Dämpfung)' });
    else if (fin(r) && (r > 3 || r < 1 / 3)) aus.push({ n, gruppe, d: x, f, grund: `${r > 3 ? 'mehr als dreimal' : 'weniger als ein Drittel'} so groß wie die Formel` });
  }
  return aus;
}
function dcmAbleitungen(C, d, opt) {
  const ov = C.ov; if (!ov || (opt && opt.formel)) return d;
  const out = { ...d, src: { ...(d.src || {}) }, alt: { ...(d.alt || {}) } }, np = C.np;
  // C_Lα und C_mα = −C_Lα·σ hat derivatives schon aus dem Neutralpunkt (Gruppen cla und np, dcmNeutralpunkt), unabhängig von der
  // Gruppe deriv; „Formel des Rechners“ dazu: Formel ohne DATCOM-Neutralpunkt am selben Schwerpunkt (früher stand dort der
  // DATCOM-Wert, Schlussprüfung 06.12.2026)
  const sCLa = !!(np && np.src && np.src.CLa === 'd'), sXn = !!(np && np.src && np.src.xnp === 'd');
  if (sCLa || sXn) {
    const aCLa = sCLa && fin(np.alt && np.alt.CLa) ? np.alt.CLa : d.CLa, aXn = sXn && fin(np.alt && np.alt.xnp) ? np.alt.xnp : np.xnp;
    if (sCLa) { out.alt.CLa = aCLa; out.src.CLa = 'd'; }
    out.alt.Cma = -aCLa * (aXn - C.bal.xcg) / C.pf.mac; out.src.Cma = 'd';
  }
  if (ov.use.deriv !== 'd') return out;
  // Formel starr und ohne Antrieb (wie DATCOM): ohne Struktur (k_Flex = 1, keine Flügelbiegung) und ohne Antrieb (η = Nachlauf,
  // keine Normalkraft), mit demselben Abwind wie d (dcmNutzt deda) und demselben Schwerpunkt
  const npS = neutralPoint({ ...C, struct: null, pw: null }, C.bal.g, { off: true, formel: true });
  const dS = derivatives({ ...C, struct: null, pw: null, slip: null, np: npS }, { rigid: true, formel: true });
  const k = ov.k, a = {};
  for (const n of DCM_DERIV) if (fin(k[n])) a[n] = k[n];
  a.CLa = k.CLa; a.Cma = k.Cma;
  // fehlen C_nβ und C_Yβ aus DATCOM, rechnet C_nr mit der starren Formel um (die dann auch für C_nβ gilt); C_Yr immer aus ihr
  const u = dcmUmBezug(a, dcmDxS(C), ov.ref.cbar, ov.ref.b, { Cnb: dS.Cnb, CYb: dS.CYb, CYr: dS.CYr });
  // Plausibilität gegen die starre Formel (DATCOM rechnet starr). C_Lα̇ und C_mα̇ gibt DATCOM bei Trapezflügeln nur als Anteil des
  // Höhenleitwerks aus (Hinweis in datcom.out) – Quelle bleibt DATCOM
  const verworfen = dcmDaempfungPruefen(u, dS), weg = new Set(verworfen.flatMap(v => v.gruppe));
  for (const n of DCM_DERIV) if (fin(u[n]) && !weg.has(n)) { out.alt[n] = d[n]; out[n] = u[n] + (fin(d[n]) && fin(dS[n]) ? d[n] - dS[n] : 0); out.src[n] = 'd'; }
  if (verworfen.length) out.dcVerworfen = verworfen;
  return out;
}
// Höhenruder: Wirksamkeit aus SYMFLP (Bezug: Flugzeug, S und c̄), auf den jetzigen Schwerpunkt umgerechnet. Fehlt C_mδ oder C_Lδ
// (gespeichertes oder geladenes Ergebnis), ist nur die Wirksamkeit NaN – die Gelenkmomente haben eine eigene Wahl (hinge) und bleiben
// nutzbar (früher null: die gewählten DATCOM-Gelenkmomente wurden still übergangen, Schlussprüfung 2, N9)
function dcmHoehenruder(C) {
  const ov = C.ov, r = ov && ov.ruder && ov.ruder.hoehenruder; if (!r) return null;
  return { Cmd: fin(r.Cmd) && fin(r.CLd) ? r.Cmd + r.CLd * dcmDxS(C) / ov.ref.cbar : NaN, CLd: r.CLd, CHa: r.CHa, CHd: r.CHd };
}
// Querruder aus ASYFLP: Rollmoment je rad Ausschlag einer Seite (δ = (δl − δr)/2), Vorzeichen wie im Rechner (rechts Hinterkante unten +)
function dcmQuerruder(C) {
  const ov = C.ov, q = ov && ov.ruder && ov.ruder.querruder; if (!q || !fin(q.Cl_je_Differenz)) return null;
  const Cl = -2 * q.Cl_je_Differenz, Cn = fin(q.Cn_je_Differenz) ? -2 * q.Cn_je_Differenz : NaN;
  // nur vollständige Punkte (aus Speicher oder Datei kann ein Wert null sein; −null wäre 0, wie in dcmAufBezug, N9)
  const tab = (q.tabelle || []).filter(p => p && fin(p.x) && fin(p.y)).map(p => ({ dDeg: p.x / 2, Cl: -p.y }));
  return { ClDa: Cl, CnDa: Cn, tab };
}
// Widerstand aus der DATCOM-Polare (Komplettflugzeug) bei Gesamtauftrieb CLt und Fahrt V; zwischen den Machzahlen linear
function dcmWiderstand(C, V, CLt) {
  const p = C.ov && C.ov.polar; if (!p || !p.tab) return NaN;
  const cdAt = tab => { const pts = tab.filter(r => fin(r[1]) && fin(r[2])); const lin = pts.slice(0, pts.reduce((k, r, i) => (i && r[1] < pts[i - 1][1] ? k : i + 1), 0)); return dcmInterp(lin.map(r => ({ x: r[1], y: r[2] })), CLt); };
  const q = p.tab.map((tab, j) => ({ v: p.v[j], tab })).filter(x => fin(x.v) && x.tab && x.tab.length).sort((a, b) => a.v - b.v);
  if (!q.length) return NaN; if (q.length === 1) return cdAt(q[0].tab);
  let i = 0; while (i < q.length - 2 && V > q[i + 1].v) i++;
  const t = clamp((V - q[i].v) / ((q[i + 1].v - q[i].v) || 1), 0, 1);
  return cdAt(q[i].tab) * (1 - t) + cdAt(q[i + 1].tab) * t;
}
// Größter Auftriebsbeiwert des Komplettflugzeugs (nur wenn die α-Tabelle den Abriss enthält)
function dcmCLmax(C) { const k = C.ov && C.ov.k; return k && fin(k.CLmax) ? k.CLmax : NaN; }

// Formelwerte für den Vergleich wie DATCOM: starr (ohne Flügelbiegung und nachgiebigen Träger) und ohne Antrieb, um
// denselben Schwerpunkt; Ergebnis { np, d, sm }
function dcmFormelStarr(C) {
  const g = C.bal.g, np = neutralPoint({ ...C, struct: null, pw: null }, g, { off: true, formel: 'alles' }), sm = (np.xnp - C.bal.xcg) / C.pf.mac;
  const Cr = { ...C, struct: null, pw: null, slip: null, ov: null, np, bal: { ...C.bal, np, sm } };
  return { np, sm, d: derivatives(Cr, { rigid: true, formel: true }) };
}
// Vergleichskatalog Rechner ↔ DATCOM: Schlüssel, Bezeichnung, Einheit, Nachkommastellen, use-Gruppe, Rechner- und DATCOM-Wert
const DCM_VERGLEICH = [
  { k: 'CLa', l: 'Auftriebsanstieg C_Lα (Flugzeug)', u: '1/rad', d: 3, use: 'cla' },
  { k: 'xN', l: 'Neutralpunkt hinter der MAC-Vorderkante', u: '% MAC', d: 1, use: 'np' },
  { k: 'sm', l: 'Stabilitätsmaß', u: '% MAC', d: 1, use: 'np' },
  { k: 'deda', l: 'Abwindgradient dε/dα', u: '', d: 3, use: 'deda' },
  { k: 'Cmq', l: 'Nickdämpfung C_mq', u: '1/rad', d: 2, use: 'deriv' },
  { k: 'CLq', l: 'C_Lq', u: '1/rad', d: 2, use: 'deriv' },
  { k: 'Cmad', l: 'C_mα̇', u: '1/rad', d: 2, use: 'deriv' },
  { k: 'CYb', l: 'Seitenkraft C_Yβ', u: '1/rad', d: 3, use: 'deriv' },
  { k: 'Cnb', l: 'Richtungsstabilität C_nβ', u: '1/rad', d: 4, use: 'deriv' },
  { k: 'Clb', l: 'Rollstabilität (V-Form) C_lβ', u: '1/rad', d: 4, use: 'deriv' },
  { k: 'Clp', l: 'Rolldämpfung C_lp', u: '1/rad', d: 3, use: 'deriv' },
  { k: 'Cnp', l: 'C_np', u: '1/rad', d: 4, use: 'deriv' },
  { k: 'Cnr', l: 'Gierdämpfung C_nr', u: '1/rad', d: 4, use: 'deriv' },
  { k: 'Clr', l: 'C_lr', u: '1/rad', d: 4, use: 'deriv' },
  { k: 'Cmd', l: 'Höhenruderwirkung C_mδ', u: '1/rad', d: 3, use: 'elev' },
  { k: 'CHd', l: 'Gelenkmoment Höhenruder C_hδ (Servo)', u: '1/rad', d: 3, use: 'hinge' },
  { k: 'CHa', l: 'Gelenkmoment Höhenruder C_hα', u: '1/rad', d: 3, use: 'hinge' },
  { k: 'ClDa', l: 'Querruderwirkung C_lδ', u: '1/rad', d: 3, use: 'ail' },
  { k: 'CnDa', l: 'Negatives Wendemoment C_nδ', u: '1/rad', d: 4, use: 'ail' },
  { k: 'CD0', l: 'Nullwiderstand C_D0 (Flugzeug)', u: '', d: 4, use: 'drag' },
  { k: 'CDreise', l: 'Widerstand im Reiseflug C_D', u: '', d: 4, use: 'drag' },
  { k: 'CLmax', l: 'Größter Auftriebsbeiwert C_A,max', u: '', d: 2, use: 'clmax' }
];

/* ---------- Hintergrundprozess (Web Worker) ----------
   Startet aus dem Rechenkern-Text (#uav-model) mit „;dcmWorkerMain();“. Aufträge: init (WebAssembly-Modul übersetzen),
   step (STEP-Datei zerlegen, Bauteile vorschlagen), extrahieren (Flächen abtasten, Geometrie ausmessen), rechnen (ein Deck).
   Jeder DATCOM-Lauf bekommt eine frische Instanz (Fortran-COMMON-Blöcke behalten sonst ihren Zustand). */
// Grenzen je DATCOM-Lauf: weiche Frist (geprüft bei jedem Dateizugriff; die harte Frist setzt die Seite mit worker.terminate)
// und höchstens 32 MiB Ausgabe (normale Läufe schreiben unter 1 MB)
const DCM_LAUF_GRENZEN = { timeoutMs: 20000, maxBytes: 32 * 1024 * 1024 };
function dcmWorkerMain() {
  let modul = null, stp = null;
  self.onmessage = e => {
    const m = e.data, antwort = o => self.postMessage({ id: m.id, ...o });
    const fortschritt = (p, text) => self.postMessage({ type: 'progress', p, text });
    try {
      if (m.type === 'init') { modul = new WebAssembly.Module(m.wasm); antwort({ type: 'ok' }); }
      else if (m.type === 'rechnen') {
        if (!modul) throw new Error('DATCOM ist nicht geladen');
        const r = datcomRun(modul, m.deck, DCM_LAUF_GRENZEN);
        antwort({ type: 'ergebnis', out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap, stderr: String(r.stderr || '').slice(-2000) });
      } else if (m.type === 'step') {
        fortschritt(0.1, 'Zerlege die STEP-Datei …');
        const text = DatcomLauf.bytesZuText(new Uint8Array(m.buf)), r = dcmStepLesen(text, m.name, fortschritt);   // Bytes 1:1 (TextDecoder 'latin1' ist windows-1252)
        stp = r.modell; antwort({ type: 'teile', teile: r.teile, info: r.info });
      } else if (m.type === 'extrahieren') {
        if (!stp) throw new Error('Keine STEP-Datei geladen');
        antwort({ type: 'geometrie', ext: dcmStepGeometrie(stp, m.rollen, fortschritt) });
      } else throw new Error('unbekannter Auftrag ' + m.type);
    } catch (err) { antwort({ type: 'error', msg: String((err && err.message) || err) }); }
  };
}

// Profil aus gemessenen Punkten (CATIA-Schnitt, normiert auf die Sehne: x 0…1, Ober- und Unterseite als Funktionen)
// auf die DATCOM-Stellen bringen (gleich wie dcmProfil)
function dcmProfilAusPunkten(xo, yo, xu, yu, n = 46) {
  const lin = (X, Y, x) => { if (x <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / ((X[i] - X[i - 1]) || 1); return Y[Y.length - 1]; };
  const so = xo.map((x, i) => [x, yo[i]]).sort((a, b) => a[0] - b[0]), su = xu.map((x, i) => [x, yu[i]]).sort((a, b) => a[0] - b[0]);
  const Xo = so.map(p => p[0]), Yo = so.map(p => p[1]), Xu = su.map(p => p[0]), Yu = su.map(p => p[1]);
  const pts = [...so.slice().reverse(), ...su.slice(1)];
  return dcmProfil({ key: 'catia', name: 'CATIA-Schnitt', dat: { x: pts.map(p => p[0]), y: pts.map(p => p[1]) } }, n, (x, seite) => (seite === 'o' ? lin(Xo, Yo, x) : lin(Xu, Yu, x)));
}
