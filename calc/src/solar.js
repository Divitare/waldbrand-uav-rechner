/* ===================================================================
   Solarzellen auf Flügel und Höhenleitwerk: ganze quadratische Zellen in rechteckigen Modulen packen
   - Zellen: SunPower/Maxeon C60, 125 × 125 mm, pseudoquadratisch (Ecken vom
     160-mm-Ingot abgeschnitten), 165 µm dick, oder eine eigene quadratische
     Zelle (Kantenlänge, Ingot-Durchmesser, Dicke). Andere Formate gibt es
     nicht mehr: halbe und Viertelzellen sowie Rechteckzellen werden auf die
     ganze C60 umgestellt.
   - Biegung: jede Zelle folgt der gewölbten Oberseite. Zulässig sind
       Stich f ≤ β·l (f: größter Abstand der Kontur von der Sehne zwischen
       Zellanfang und -ende, l Zelllänge; Vorgabe β = 10 % je Zelle) und
       örtliche Randdehnung ε = κ·t/2 ≤ ε_zul (κ: größte örtliche Krümmung der
       Kontur über die Zelle, Kreis durch benachbarte Punkte der Splinetabelle;
       ε_zul = 0,10 % nach Rion u. a. 2009: 136 MPa Bemessungsspannung bei E = 130 GPa).
     Gleichwertiger Biegeradius ρ = l²/(8f); bei f = β·l ist ε = 4·β·t/l.
     Für jede örtliche Flügeltiefe c gibt das ein Zellband [x_vorn, x_hinten]
     auf der Profiloberseite (größter zusammenhängender Bereich zulässiger
     Zelllagen; Grenzen an Stich und Dehnung genau, nicht am Raster), je Profil
     verschieden. Weitere Grenzen: frühester Beginn und spätestes Ende (Eingabe),
     Ruderachsen. Der Modulrand (Laminat ohne Zelle) darf über das Zellband ragen,
     wo Biegung, Dehnung oder das späteste Zellende begrenzen, nie über eine Ruderachse.
   - Module: Die Zellen sitzen in rechteckigen, laminierten Modulen. Ein Modul
     ist N Zellen lang (in Spannweitenrichtung) und M Zellen tief, mit Rand e
     und Zellabstand g: Länge L_M = N·l + (N−1)·g + 2e, Tiefe D_M = M·l + (M−1)·g + 2e.
     Vorgabe wie AtlantikSolar (ETH): SunPower E60, 125 mm, Streifen eine Zelle
     tief über die Spannweite (Oettershagen u. a. 2017: zwei Zellreihen über die
     ganze Spannweite, Kalibriermodul 125 × 750 mm; Oettershagen u. a. 2016:
     Teilflächen mit 12 und 20 Zellen).
     Ein Modul ist gerade: Es liegt auf ganzer Länge im Zellband, darf dazu um
     höchstens 10° gegen die Querachse gedreht sein (Zuspitzung, Pfeilung; nur wenn so mehr
     Modulreihen passen), überquert keine Teilung, keinen Knick der Grundform und kein Ruder.
     Einzelzellen sind der Sonderfall N = M = 1, e = 0.
   - Belegung von der Wurzel nach außen: an jeder Stelle die Modullänge (bis
     N_max, ab N_min) mit den meisten Zellen je Meter Spannweite; dahinter so
     viele Modulreihen, wie in das über die Modullänge gemeinsame Zellband passen:
     m = ⌊(L_B + g_M)/(D_M + g_M)⌋, L_B Bogenlänge, g_M Modulabstand.
   - Zellen auf Rudern (wahlweise): eigene Module hinter der Drehachse, nie über sie hinweg.
   - Freiräume: Rumpf an der Wurzel, Flügelspitze, äußere Flügelteilung, Knick der
     Grundform (Zuspitzung, V-Form und Verwindung beginnen dort), wahlweise Querruder
     und Höhenruder (Zellen enden vor der Drehachse).
   - Modi: so viele Zellen wie passen, vorgegebene Anzahl, oder Fläche frei
     eingegeben (nur für Vergleichsrechnungen; gemeldet, wenn mehr Fläche
     eingegeben ist, als ganze Module belegen können).
   =================================================================== */
const CELL_TYPES = {
  e60: { name: 'SunPower E60, 125 × 125 mm pseudoquadratisch (Ø 160 mm), wie AtlantikSolar', s: 0.125, d: 0.160, t: 165e-6, vmp: 0.58 },
  c60: { name: 'SunPower C60, 125 × 125 mm pseudoquadratisch (Ø 160 mm)', s: 0.125, d: 0.160, t: 165e-6, vmp: 0.58 },
  custom: { name: 'Eigene quadratische Zelle' }
};
// Formate bis Version 8 (halbe und Viertelzellen, AZUR-Rechteckzellen): gerechnet als ganze C60
const CELL_OLD = { c60h: 'c60', c60q: 'c60', azur: 'c60' };
// Fläche einer pseudoquadratischen Zelle: Quadrat mit Seite s, Ecken vom Ingot-Kreis (Durchmesser d) abgeschnitten
function pseudoSquareArea(s, d) {
  const h = s / 2, R = d / 2;
  if (R >= h * Math.SQRT2) return s * s;
  if (R <= h) return Math.PI * R * R;
  const x0 = Math.sqrt(R * R - h * h), F = x => 0.5 * (x * Math.sqrt(Math.max(0, R * R - x * x)) + R * R * Math.asin(Math.min(1, x / R)));
  return 4 * (h * x0 + F(h) - F(x0));
}
const nf0 = x => String(Math.round(x * 10) / 10).replace('.', ',');
function cellSpec(P) {
  const key = CELL_TYPES[P.cellType] ? P.cellType : CELL_OLD[P.cellType] || 'c60';
  if (key === 'custom') {
    const s = clamp((P.cellA || 125) / 1000, 0.02, 0.3), d0 = Math.max(0, P.cellD || 0) / 1000, d = d0 > 0 ? clamp(d0, s, s * Math.SQRT2) : s * Math.SQRT2;
    const t = clamp((P.cellThk || 165) * 1e-6, 30e-6, 1e-3);
    return { key, name: `Eigene Zelle ${nf0(s * 1000)} × ${nf0(s * 1000)} mm${d < s * Math.SQRT2 - 1e-9 ? `, Ø ${nf0(d * 1000)} mm` : ''}`, s, d, a: s, b: s, A: pseudoSquareArea(s, d), t, vmp: clamp(P.cellVmp || 0.58, 0.1, 5) };
  }
  const k2 = key === 'e60' ? 'e60' : 'c60', c = CELL_TYPES[k2];
  return { key: k2, name: c.name, s: c.s, d: c.d, a: c.s, b: c.s, A: pseudoSquareArea(c.s, c.d), t: c.t, vmp: c.vmp, old: P.cellType !== k2 && !!CELL_OLD[P.cellType] };
}
// Modulformat: Einzelzellen, Streifen (eine Zelle tief, wie AtlantikSolar) oder eigenes Rechteck N × M
const MOD_TYPES = { strip: 'Streifen eine Zelle tief in Spannweitenrichtung (wie AtlantikSolar)', custom: 'Eigenes Rechteckmodul (Zellen lang × tief)', cell: 'Einzelzellen (jede Zelle für sich)' };
const MOD_ROT = 10; // größte Drehung eines Moduls gegen die Querachse (°)
function modSpec(P, spec, g) {
  const type = MOD_TYPES[P.modType] ? P.modType : 'cell';
  if (type === 'cell') return { type, nMax: 1, nMin: 1, rows: 1, e: 0, gm: g, rot: 0, L: n => spec.s, D: spec.s };
  const nMax = clamp(Math.round(P.modCells ?? 6), 1, 40), nMin = clamp(Math.round(P.modMin ?? 1), 1, nMax), rows = type === 'strip' ? 1 : clamp(Math.round(P.modRows ?? 1), 1, 4);
  const e = clamp((P.modEdge ?? 3) / 1000, 0, 0.03), gm = clamp((P.modGap ?? 5) / 1000, 0, 0.05);
  return { type, nMax, nMin, rows, e, gm, rot: MOD_ROT, L: n => n * spec.s + (n - 1) * g + 2 * e, D: rows * spec.s + (rows - 1) * g + 2 * e };
}

/* ---------- Profiloberseite als Bogenlängentabelle (Einheitstiefe) ----------
   Natürlicher kubischer Spline in Parameterform (x(t), y(t), t = Sehnenlänge zwischen den Konturpunkten): zweimal
   stetig differenzierbar, damit die Krümmung glatt bleibt; die Nase (senkrechte Tangente) macht keine Schwierigkeit.
   801 Stützstellen gleichmäßig im Parameter. */
function splineNat(t, v) {
  const n = t.length, h = [], al = new Array(n).fill(0), l = new Array(n).fill(1), mu = new Array(n).fill(0), z = new Array(n).fill(0), c = new Array(n).fill(0), b = [], d = [];
  for (let i = 0; i < n - 1; i++) h.push(Math.max(1e-12, t[i + 1] - t[i]));
  for (let i = 1; i < n - 1; i++) al[i] = 3 / h[i] * (v[i + 1] - v[i]) - 3 / h[i - 1] * (v[i] - v[i - 1]);
  for (let i = 1; i < n - 1; i++) { l[i] = 2 * (t[i + 1] - t[i - 1]) - h[i - 1] * mu[i - 1]; mu[i] = h[i] / l[i]; z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i]; }
  for (let j = n - 2; j >= 0; j--) { c[j] = z[j] - mu[j] * c[j + 1]; b[j] = (v[j + 1] - v[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3; d[j] = (c[j + 1] - c[j]) / (3 * h[j]); }
  return tt => {
    let lo = 0, hi = n - 1; if (tt <= t[0]) lo = 0; else if (tt >= t[n - 1]) lo = n - 2; else { while (hi - lo > 1) { const k = (lo + hi) >> 1; if (t[k] > tt) hi = k; else lo = k; } }
    const dt = tt - t[lo]; return v[lo] + b[lo] * dt + c[lo] * dt * dt + d[lo] * dt * dt * dt;
  };
}
const UP_N = 801, upCache = new Map();
function foilUpper(f) {
  const key = f && f.key ? f.key : '-';
  let U = upCache.get(key); if (U) return U;
  const sh = f && f.shape ? f.shape : { x: [0, 0.3, 1], yu: [0, 0.06, 0] }, tp = [0];
  for (let i = 1; i < sh.x.length; i++) tp.push(tp[i - 1] + Math.hypot(sh.x[i] - sh.x[i - 1], sh.yu[i] - sh.yu[i - 1]));
  const sx = splineNat(tp, sh.x), sy = splineNat(tp, sh.yu), T = tp[tp.length - 1];
  const X = new Float64Array(UP_N), Y = new Float64Array(UP_N), S = new Float64Array(UP_N);
  for (let i = 0; i < UP_N; i++) {
    const t = T * i / (UP_N - 1); X[i] = i === 0 ? sh.x[0] : i === UP_N - 1 ? sh.x[sh.x.length - 1] : Math.max(X[i - 1] + 1e-9, sx(t)); Y[i] = sy(t);
    if (i) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  }
  // örtliche Krümmung (Einheitstiefe) je Stützstelle: Kreis durch die Nachbarpunkte i − 2, i, i + 2 (Enden kopiert)
  const K = new Float64Array(UP_N);
  for (let i = 2; i < UP_N - 2; i++) { const ax = X[i] - X[i - 2], ay = Y[i] - Y[i - 2], bx = X[i + 2] - X[i], by = Y[i + 2] - Y[i], cx = X[i + 2] - X[i - 2], cy = Y[i + 2] - Y[i - 2]; K[i] = 2 * Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy) || 1); }
  K[0] = K[1] = K[2]; K[UP_N - 1] = K[UP_N - 2] = K[UP_N - 3];
  U = { key, X, Y, S, K, L: S[UP_N - 1] }; upCache.set(key, U);
  return U;
}
const upIdx = (A, v) => { let lo = 0, hi = A.length - 1; if (v <= A[0]) return 0; if (v >= A[hi]) return hi - 1; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (A[k] > v) hi = k; else lo = k; } return lo; };
// Bogenlänge an der Tiefe x und umgekehrt (Einheitstiefe)
function upS(U, x) { const i = upIdx(U.X, x), t = clamp((x - U.X[i]) / (U.X[i + 1] - U.X[i] || 1), 0, 1); return U.S[i] + (U.S[i + 1] - U.S[i]) * t; }
function upX(U, s) { const i = upIdx(U.S, s), t = clamp((s - U.S[i]) / (U.S[i + 1] - U.S[i] || 1), 0, 1); return U.X[i] + (U.X[i + 1] - U.X[i]) * t; }
function upPt(U, s) { const i = upIdx(U.S, s), t = clamp((s - U.S[i]) / (U.S[i + 1] - U.S[i] || 1), 0, 1); return [U.X[i] + (U.X[i + 1] - U.X[i]) * t, U.Y[i] + (U.Y[i + 1] - U.Y[i]) * t, i]; }
// Stich der Kontur zwischen den Bogenlängen sa und sb (größter Abstand von der Sehne)
function upSag(U, sa, sb) {
  const A = upPt(U, sa), B = upPt(U, sb), dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-12;
  let m = 0;
  for (let i = A[2] + 1; i <= B[2]; i++) { const d = Math.abs((U.X[i] - A[0]) * dy - (U.Y[i] - A[1]) * dx) / L; if (d > m) m = d; }
  return m;
}
/* Zulässige Zelllagen für eine Zelle der bezogenen Länge λ = l/c (Bogenlänge, Einheitstiefe).
   beta: zulässiger Stich je Zelllänge, q = ε_zul·l/t, also κ_zul = 2q/λ (bezogene Krümmung, örtlich: größter Wert der
   Tabelle U.K über die Zelle),
   xa, xb: frühester Beginn und spätestes Ende als Tiefenanteil.
   Ergebnis: größter zusammenhängender Bereich zulässiger Zellanfänge [s0, s1 − λ], dazu die Gründe
   für die Grenzen vorn und hinten ('bend' Stich, 'strain' Dehnung, 'limit' Eingabe). */
const bendCache = new Map();
function bendScan(U, lam, beta, q, xa, xb) {
  const key = `${U.key}|${lam.toFixed(3)}|${beta}|${q.toFixed(4)}|${xa.toFixed(3)}|${xb.toFixed(3)}`;
  if (bendCache.has(key)) return bendCache.get(key);
  const sA = upS(U, xa), sB = upS(U, xb), ds = lam / 25, kLim = 2 * q / lam;
  // Zelle ab s: größte örtliche Krümmung über ihre Bogenlänge (Tabelle U.K), Stich je Zelllänge; why 1 Stich, 2 Dehnung
  const kapOf = s => { let km = 0; const j1 = upIdx(U.S, s + lam) + 1; for (let j = upIdx(U.S, s); j <= j1; j++) if (U.K[j] > km) km = U.K[j]; return km; };
  const test = s => { const f = upSag(U, s, s + lam) / lam, k = kapOf(s); return { f, k, why: f > beta ? 1 : k > kLim ? 2 : 0 }; };
  let r = null;
  if (sB - sA >= lam) {
    // Zellanfänge im Raster ds, dazu als letzter Anfang sB − λ: das Band reicht bis an die Eingabegrenze
    const n0 = Math.floor((sB - sA - lam) / ds + 1e-9) + 1, n = n0 + (sA + (n0 - 1) * ds < sB - lam - 1e-9 ? 1 : 0), sAt = i => Math.min(sA + i * ds, sB - lam);
    const T = []; for (let i = 0; i < n; i++) T.push(test(sAt(i)));
    let best = null;
    for (let i = 0; i < n;) { if (T[i].why) { i++; continue; } let j = i; while (j + 1 < n && !T[j + 1].why) j++; if (!best || j - i > best[1] - best[0]) best = [i, j]; i = j + 1; }
    if (best) {
      const [i0, i1] = best, rs = k => (k < 0 || k >= n ? 'limit' : T[k].why === 1 ? 'bend' : T[k].why === 2 ? 'strain' : 'limit');
      // Grenzen an Stich und Dehnung zwischen zwei Rasterpunkten durch Halbieren genau bestimmen
      let s0 = sAt(i0), s1 = sAt(i1);
      if (i0 > 0) { let a = sAt(i0 - 1), b = s0; for (let it = 0; it < 30; it++) { const m = (a + b) / 2; if (test(m).why) a = m; else b = m; } s0 = b; }
      if (i1 < n - 1) { let a = s1, b = sAt(i1 + 1); for (let it = 0; it < 30; it++) { const m = (a + b) / 2; if (test(m).why) b = m; else a = m; } s1 = a; }
      let fMax = 0, kMax = 0; for (let i = i0; i <= i1; i++) { fMax = Math.max(fMax, T[i].f); kMax = Math.max(kMax, T[i].k); }
      const e0 = test(s0), e1 = test(s1); fMax = Math.max(fMax, e0.f, e1.f); kMax = Math.max(kMax, e0.k, e1.k);
      r = { s0, s1: s1 + lam, x0: upX(U, s0), x1: upX(U, s1 + lam), why0: rs(i0 - 1), why1: rs(i1 + 1), fMax, kMax };
    }
  }
  if (bendCache.size > 6000) bendCache.clear();
  bendCache.set(key, r);
  return r;
}
/* Ebene Module (Facetten): ein Modul der bezogenen Tiefe λ_D = D/c liegt als gerade Sehne auf der Oberseite, Vorder- und
   Hinterkante auf der Kontur. Zulässig, wo der Stich (größter Abstand der Kontur von dieser Sehne) höchstens δ_zul/c ist.
   Ergebnis wie bendScan: größter zusammenhängender Bereich, in dem jede Modullage zulässig ist ('dev' Abweichung). */
const flatCache = new Map();
function flatScan(U, lamD, dRel, xa, xb) {
  const key = `${U.key}|${lamD.toFixed(3)}|${dRel.toFixed(5)}|${xa.toFixed(3)}|${xb.toFixed(3)}`;
  if (flatCache.has(key)) return flatCache.get(key);
  const sA = upS(U, xa), sB = upS(U, xb), ds = lamD / 25, bad = s => !(upSag(U, s, s + lamD) <= dRel);
  let r = null;
  if (sB - sA >= lamD) {
    // Modulanfänge im Raster ds, dazu als letzter Anfang sB − λ_D (Band bis an die Eingabegrenze)
    const n0 = Math.floor((sB - sA - lamD) / ds + 1e-9) + 1, n = n0 + (sA + (n0 - 1) * ds < sB - lamD - 1e-9 ? 1 : 0), sAt = i => Math.min(sA + i * ds, sB - lamD), sag = new Float64Array(n);
    for (let i = 0; i < n; i++) { const s = sAt(i); sag[i] = upSag(U, s, s + lamD); }
    let best = null;
    for (let i = 0; i < n;) { if (!(sag[i] <= dRel)) { i++; continue; } let j = i; while (j + 1 < n && sag[j + 1] <= dRel) j++; if (!best || j - i > best[1] - best[0]) best = [i, j]; i = j + 1; }
    if (best) {
      const [i0, i1] = best; let fMax = 0; for (let i = i0; i <= i1; i++) fMax = Math.max(fMax, sag[i]);
      // Grenzen an der Abweichung zwischen zwei Rasterpunkten durch Halbieren genau bestimmen
      let s0 = sAt(i0), s1 = sAt(i1);
      if (i0 > 0) { let a = sAt(i0 - 1), b = s0; for (let it = 0; it < 30; it++) { const m = (a + b) / 2; if (bad(m)) a = m; else b = m; } s0 = b; }
      if (i1 < n - 1) { let a = s1, b = sAt(i1 + 1); for (let it = 0; it < 30; it++) { const m = (a + b) / 2; if (bad(m)) b = m; else a = m; } s1 = a; }
      fMax = Math.max(fMax, upSag(U, s0, s0 + lamD), upSag(U, s1, s1 + lamD));
      r = { s0, s1: s1 + lamD, x0: upX(U, s0), x1: upX(U, s1 + lamD), why0: i0 > 0 ? 'dev' : 'limit', why1: i1 < n - 1 ? 'dev' : 'limit', fMax };
    }
  }
  if (flatCache.size > 6000) flatCache.clear();
  flatCache.set(key, r);
  return r;
}
// Grenzen der Biegung (gebogen) bzw. der Abweichung (eben) aus den Parametern
function bendLimits(P, spec) {
  const beta = clamp((P.cellBend ?? 10) / 100, 0.005, 0.5), eps = clamp((P.cellStrain ?? 0.1) / 100, 1e-5, 0.02);
  const x0 = clamp((P.cellX0 ?? 0) / 100, 0, 0.9), x1 = clamp((P.cellX1 ?? 90) / 100, x0 + 0.05, 1);
  const flat = P.cellMount === 'flat' && P.solarMode !== 'area';
  return { beta, eps, q: eps * spec.s / spec.t, x0, x1, mount: flat ? 'flat' : 'bent', dev: clamp((P.facetDev ?? 1.5) / 100, 0.001, 0.05), D: spec.s, gm: 0, rows: 1 };
}
/* Zellband auf einem Profil der Tiefe c (m): Tiefenanteile vorn/hinten, Bogenlänge (m), Zellen in Flugrichtung.
   xEnd: zusätzliche hintere Grenze (Ruderachse) als Tiefenanteil. λ wird auf 0,01 aufgerundet (etwas vorsichtiger).
   Gebogen: Stich und Dehnung je Zelle. Eben: Abweichung je Modul (Tiefe lim.D, Fuge lim.gm, lim.rows Zellreihen). */
function cellBand(foil, c, spec, lim, g, xEnd, xStart) {
  const flat = lim.mount === 'flat', D = flat ? lim.D : spec.s;
  if (!(c > D * 1.0001)) return null;
  const U = foilUpper(foil), lam = Math.ceil(D / c * 100 - 1e-9) / 100;
  const xa = xStart != null ? Math.max(lim.x0, Math.round(xStart * 1000) / 1000) : lim.x0;
  if (xa >= lim.x1 - lam) return null;
  const b = flat ? flatScan(U, lam, lim.dev, xa, lim.x1) : bendScan(U, lam, lim.beta, lim.q, xa, lim.x1); if (!b) return null;
  let s1 = b.s1, why1 = b.why1;
  if (xEnd != null && xEnd < b.x1) { s1 = Math.min(s1, upS(U, xEnd)); why1 = 'ctrl'; }
  if (s1 - b.s0 < lam - 1e-9) return null;
  const L = (s1 - b.s0) * c;
  if (flat) {
    const n = Math.max(0, Math.floor((L + lim.gm + 1e-9) / (D + lim.gm))) * lim.rows;
    return { x0: b.x0, x1: upX(U, s1), s0: b.s0, s1, L, n, why0: b.why0, why1, fMax: b.fMax, dev: b.fMax * c, eps: 0, lam, flat: true };
  }
  const n = Math.max(0, Math.floor((L + g + 1e-9) / (spec.s + g)));
  return { x0: b.x0, x1: upX(U, s1), s0: b.s0, s1, L, n, why0: b.why0, why1, fMax: b.fMax, eps: b.kMax / c * spec.t / 2, lam };
}
/* Facetten ebener Module an einer Station (Tiefe c, Profil U): Lage der Modulreihen als Tiefenanteile, Neigung jeder
   Facette gegen die Sehne, Knicke (Grad: vorn Kontur → erste Facette, zwischen den Facetten, hinten letzte → Kontur;
   positiv = Oberseite knickt nach unten ab), größte Abweichung von der Kontur (m). sFront: Bogenlänge der Vorderkante
   des ersten Moduls (Einheitstiefe), m Modulreihen, lamD und lamG Modultiefe und Fuge bezogen auf c. */
function facetGeom(U, c, sFront, m, lamD, lamG) {
  const xs = [], ang = [], devs = [];
  const slopeAt = x => { const h = 0.004, a = clamp(x - h, 0, 1), b = clamp(x + h, 0, 1); return Math.atan((foilYu(U, b) - foilYu(U, a)) / (b - a)) * RAD; };
  for (let r = 0; r < m; r++) {
    const sa = sFront + r * (lamD + lamG), sb = sa + lamD; if (sb > U.L - 1e-6) break;
    const xa = upX(U, sa), xb = upX(U, sb); xs.push([xa, xb]);
    ang.push(Math.atan((foilYu(U, xb) - foilYu(U, xa)) / (xb - xa)) * RAD); devs.push(upSag(U, sa, sb) * c);
  }
  if (!xs.length) return null;
  const kinks = [slopeAt(xs[0][0]) - ang[0]];
  for (let r = 0; r + 1 < xs.length; r++) kinks.push(ang[r] - ang[r + 1]);
  kinks.push(ang[ang.length - 1] - slopeAt(xs[xs.length - 1][1]));
  return { c, xs, ang, kinks, dev: Math.max(...devs), devs, slopes: ang.map(a => Math.tan(a * DEG)) };
}

/* Module auf einer Flügelhälfte. geo: { h, yR, yT, bans [[y0, y1]], breaks (Stellen, an denen sich das Band
   sprunghaft ändert), band(y) → { xs, xe } (Beginn und Ende der belegbaren Zone in Flugrichtung, absolut; null wenn
   keine), arcLen(y, xa, xb) → Bogenlänge der Oberseite }. ms: Modulformat (modSpec).
   Ergebnis: Module { y0, y1, n (Zellen lang), m (Reihen), t (Drehung dx/dy), x0 (Vorderkante bei y0), k (Bogen/Tiefe) };
   ein gedrehtes Modul ist ein starres Rechteck, y1 − y0 = L·cos φ + (m·D + (m − 1)·g_M)·|sin φ| (Grundfläche aller Reihen),
   und daraus Zellspalten { y0, y1, w, l, n, x0, k, xs: Zellanfänge in Flugrichtung } für Zeichnung, Schatten, Massen. */
function packModules(geo, spec, ms, g) {
  const { yR, yT, bans, breaks } = geo, s = spec.s;
  // tFix: nur diese Drehung prüfen (Grundfläche eines gedrehten Moduls)
  const slot = (ya, yb, tFix) => {
    // Stützstellen: beide Enden und innen mindestens alle s/3 (bei einer Zelle wie bisher sechs Abschnitte)
    const pts = [ya, yb], nIn = Math.max(6, Math.ceil((yb - ya) / (s / 3))); for (let k = 1; k < nIn; k++) pts.push(ya + (yb - ya) * k / nIn);
    for (const y of breaks) if (y > ya && y < yb) pts.push(y - 1e-7, y + 1e-7);
    const B = [];
    for (const y of pts) { const b = geo.band(y); if (!b || !(b.xe > b.xs)) return null; B.push([y - ya, b.xs, b.xe]); }
    // Drehung: keine (Einzelzellen, Kanten in Flugrichtung) oder entlang Vorder-, Hinterkante bzw. Mitte des Bands
    const ts = [0];
    if (tFix !== undefined) ts[0] = tFix;
    else if (ms.rot > 0 && yb - ya > 1e-6) {
      const tm = Math.tan(ms.rot * DEG), first = B[0], last = B[1], dy = yb - ya;
      for (const t of [(last[1] - first[1]) / dy, (last[2] - first[2]) / dy, (last[1] + last[2] - first[1] - first[2]) / (2 * dy)]) ts.push(clamp(t, -tm, tm));
    }
    let best = null;
    for (const t of ts) {
      let lo = -Infinity, hi = Infinity;
      for (const [u, xs, xe] of B) { lo = Math.max(lo, xs - t * u); hi = Math.min(hi, xe - t * u); }
      if (!(hi > lo)) continue;
      let L = Infinity; for (const [u] of B) L = Math.min(L, geo.arcLen(ya + u, lo + t * u, hi + t * u));
      // Bogenlänge senkrecht zur Modulachse: bei Drehung um φ ist das Modul in Flugrichtung um 1/cos φ tiefer
      const cphi = 1 / Math.hypot(1, t), m = Math.max(0, Math.floor((L * cphi + ms.gm + 1e-9) / (ms.D + ms.gm)));
      // gedreht nur, wenn mehr Modulreihen passen; bei gleicher Zahl die kleinste Drehung (t = 0 wird zuerst geprüft). Die
      // Breite W entscheidet nicht: das Modul liegt immer vorn (lo), mehr Breite ist nur Luft dahinter
      if (m > 0 && (!best || m > best.m || (m === best.m && Math.abs(t) < Math.abs(best.t) - 1e-12))) best = { m, t, x0: lo, W: hi - lo, k: L / (hi - lo), cphi };
    }
    return best;
  };
  const mods = [];
  let y = Math.max(0, yR), guard = 0;
  while (y < yT - 1e-9 && guard++ < 5000) {
    const ban = bans.find(([b0, b1]) => y >= b0 - 1e-9 && y < b1 - 1e-9);
    if (ban) { y = ban[1]; continue; }
    const lim = Math.min(yT, bans.filter(([b0]) => b0 > y + 1e-9).reduce((q, [b0]) => Math.min(q, b0), Infinity));
    // Modullänge mit den meisten Zellen je Meter Spannweite (bei Gleichstand die längere)
    let pick = null;
    for (let n = ms.nMax; n >= ms.nMin; n--) {
      const L = ms.L(n); if (y + L > lim + 1e-9) continue;
      let r = slot(y, y + L), Lf = L; if (!r) continue;
      if (r.t !== 0) {
        // gedreht: starres Rechteck, in Spannweitenrichtung L·cos φ + (m·D + (m − 1)·g_M)·|sin φ| breit; das Band über die ganze
        // Breite mit derselben Drehung erneut prüfen, sonst weniger Reihen; ungedreht, wenn das gleich viele Reihen gibt
        const sp = Math.abs(r.t) * r.cphi, fp = mm => L * r.cphi + (mm * ms.D + (mm - 1) * ms.gm) * sp;
        let q = null;
        for (let mm = r.m; mm >= 1 && !q; mm--) { const lf = fp(mm); if (y + lf > lim + 1e-9) continue; const r2 = slot(y, y + lf, r.t); if (r2 && r2.m >= mm) q = { ...r2, m: mm, Lf: lf }; }
        const r0 = slot(y, y + L, 0);
        if (!q || (r0 && r0.m >= q.m)) { if (!r0) continue; r = r0; } else { r = q; Lf = q.Lf; }
      }
      const dens = n * r.m * ms.rows / (Lf + ms.gm);
      if (!pick || dens > pick.dens + 1e-9) pick = { n, L, Lf, dens, ...r };
    }
    if (!pick) {
      // hier passt nichts: bis zur nächsten Sperrzone springen, sonst in kleinen Schritten weiter (Querruderende, Biegung)
      if (lim < yT && y + ms.L(ms.nMin) > lim + 1e-9) { y = lim; continue; }
      y += 0.005; continue;
    }
    mods.push({ y0: y, y1: y + pick.Lf, n: pick.n, m: pick.m, rows: ms.rows, t: pick.t, x0: pick.x0, k: pick.k, L: pick.L, D: ms.D, e: ms.e, cphi: pick.cphi });
    y += pick.Lf + ms.gm;
  }
  // Zellspalten: je Zelle in Spannweitenrichtung eine Spalte, darin alle Zellen der Modulreihen hintereinander (gedrehte Module:
  // Zellen achsparallel und gestuft an der Vorderkante, Spalten ab y0; die Ecken der Module gibt modRowsOf als Rechteck)
  const cols = [];
  mods.forEach((md, im) => {
    for (let i = 0; i < md.n; i++) {
      const c0 = md.y0 + md.e + i * (s + g), u = c0 + s / 2 - md.y0, xf = md.x0 + md.t * u, xs = [];
      for (let r = 0; r < md.m; r++) for (let j = 0; j < md.rows; j++) xs.push(xf + (r * (md.D + ms.gm) + md.e + j * (s + g)) / (md.k * md.cphi));
      // a: Anteil jeder Zelle am Modullaminat (Einzelzellen (s + g)·(l + g), sonst L_M·D_M gleichmäßig auf die Zellen)
      cols.push({ y0: c0, y1: c0 + s, w: s, l: s / md.cphi, n: xs.length, x0: xs[0], k: md.k, xs, mod: im, a: ms.type === 'cell' ? (s + g) * (s / md.cphi + g) : md.L * ms.D / (md.n * ms.rows) });
    }
  });
  return { mods, cols };
}
// Anfang der i-ten Zelle einer Spalte in Flugrichtung (Spalten ohne Liste: gleichmäßig mit Zellabstand g)
const colCellX = (c, i, g) => (c.xs ? c.xs[i] : c.x0 + i * (c.l + g) / c.k);
/* Belegte Modulreihen eines Moduls (für CAD-Export und Zeichnung): je Reihe r die Zellen in Spannweitenrichtung (n), die
   belegten Zellen (cells), y-Bereich und vier Ecken [y, x] in der Draufsicht (x in Flugrichtung ab Wurzel-Vorderkante;
   vorn innen, vorn außen, hinten außen, hinten innen). Jede Reihe ist ein starres Rechteck: Achse a = (cos φ, sin φ),
   Tiefe d = (−sin φ, cos φ), tan φ = t; Ecke F_0 + α·a + (β/k)·d mit F_0 vorn innen auf der Vorderlinie x0 + t·(y − y0)
   (y0 + D_ges·sin φ/k bei t > 0, sonst y0), α = 0 … L, β = r·(D + g_M) … + D in Bogenlänge, in der Draufsicht durch den
   Bogenfaktor k verkürzt (wie in packModules: in Flugrichtung β/(k·cos φ)); so liegt das Rechteck in der Grundfläche des
   Moduls und im Zellband. Gedreht folgt es damit einem gepfeilten Band wie eine Bahn entlang der Erzeugenden der Fläche. Bei
   fester Zellzahl endet eine teilweise belegte Reihe hinter ihrer letzten belegten Zelle (Länge L(n) der belegten Zellen). */
function modRowsOf(md, so) {
  const s = so.spec.s, g = so.g, gm = so.ms.gm, cp = md.cphi || 1, sp = md.t * cp, k = md.k || 1, out = [];
  const F0 = md.y0 + (md.t > 0 ? (md.m * md.D + (md.m - 1) * gm) * sp / k : 0), at = (al, be) => { const ya = F0 + al * cp; return [ya - be * sp / k, md.x0 + md.t * (ya - md.y0) + be * cp / k]; };
  for (let r = 0; r < md.m; r++) {
    const n = md.rowSpan ? md.rowSpan[r] : md.n, cells = md.rowCells ? md.rowCells[r] : md.n * md.rows; if (!(n > 0)) continue;
    const L = n * s + (n - 1) * g + 2 * md.e, b0 = r * (md.D + gm), b1 = b0 + md.D, corners = [at(0, b0), at(L, b0), at(L, b1), at(0, b1)], ys = corners.map(p => p[0]);
    out.push({ r, n, cells, y0: Math.min(...ys), y1: Math.max(...ys), corners });
  }
  return out;
}
// Zellen zählen (höchstens limitHalf je Hälfte, von der Wurzel nach außen); aMod: belegte Modulfläche (Laminat, für die Masse)
function colsSummary(cols, spec, g, h, limitHalf, ms) {
  let left = limitHalf == null ? Infinity : Math.max(0, Math.floor(limitHalf));
  const used = [];
  for (const c of cols) { if (left <= 0) break; const n = Math.min(c.n, left); used.push({ ...c, n, xs: c.xs ? c.xs.slice(0, n) : undefined }); left -= n; }
  const n = used.reduce((q, c) => q + c.n, 0);
  // je Zelle ihr Anteil am Modul: Einzelzellen (l+g)², sonst Modulfläche L·D gleichmäßig auf seine Zellen verteilt
  const per = ms && ms.type !== 'cell' ? (L, nn) => L * ms.D / (nn * ms.rows) : () => (spec.s + g) * (spec.s + g);
  const aMod = used.reduce((q, c) => q + c.n * (c.a ?? (ms && ms.type !== 'cell' && ms.mods ? per(ms.mods[c.mod].L, ms.mods[c.mod].n) : (c.w + g) * (c.l + g))), 0);
  return { cols: used, n, a: n * spec.A, aMod, eta: used.length ? used[used.length - 1].y1 / h : 0 };
}
/* Solarmodule als Masse einer Flügelhälfte: je belegte Zelle ihr Anteil am Modullaminat (Fläche a wie in colsSummary) im
   Zellmittelpunkt, in Spannweitenrichtung gleichmäßig über die Zellbreite. Fläche frei eingegeben: nach der Tiefe von der
   Wurzel bis η = eta im mittleren Zellband (wie die Flächenverteilung in solarLayout), 20 Streifen. Je Stück: a (m², eine
   Hälfte), y0, y1, x (Mitte in Flugrichtung ab Wurzel-Vorderkante), xr (Tiefenanteil), d (Tiefe in Flugrichtung, m).
   Gemeinsam für Schwerpunkt und Trägheit (layout.js), Biegeentlastung (core.js), Aeroelastik (aeroel.js) und Transportstücke. */
const solPieceCache = new WeakMap();
function solarPieces(C) {
  const so = C.solar; if (!so) return [];
  const hit = solPieceCache.get(so); if (hit && hit.pf === C.pf) return hit.p;
  const pf = C.pf, h = pf.b / 2, out = [];
  if (so.mode !== 'area' && so.colsHalf.length) {
    for (const c of so.colsHalf) {
      const e = clamp((c.y0 + c.y1) / 2 / h, 0, 1), ch = pf.chordAt(e), xl = pf.xLE(e), dx = c.l / c.k;
      for (let i = 0; i < c.n; i++) { const x = colCellX(c, i, so.g) + dx / 2; out.push({ a: c.a, y0: c.y0, y1: c.y1, x, xr: (x - xl) / ch, d: dx }); }
    }
  } else if (so.aMod > 0) {
    const N = 20, e1 = clamp(so.eta, 0.01, 1), xm = (so.x0 + so.x1) / 2, tmp = []; let w = 0;
    for (let i = 0; i < N; i++) { const ea = i / N * e1, eb = (i + 1) / N * e1, em = (ea + eb) / 2, ch = pf.chordAt(em); tmp.push([ch * (eb - ea), ea * h, eb * h, em, ch]); w += ch * (eb - ea); }
    for (const [ww, y0, y1, em, ch] of tmp) out.push({ a: so.aMod / 2 * ww / w, y0, y1, x: pf.xLE(em) + xm * ch, xr: xm, d: (so.x1 - so.x0) * ch });
  }
  solPieceCache.set(so, { pf, p: out });
  return out;
}
// Solarmasse einer Hälfte zwischen ya und yb (kg; jede Zelle gleichmäßig über ihre Breite), dazu Schwerpunkt xr und
// gleichwertige Breite d = √(12·Varianz) in Tiefenrichtung, beide als Anteil der Tiefe c (ohne c: d = 0)
function solarStrip(C, ya, yb, c) {
  const sp = solarPieces(C), A = sp.reduce((q, p) => q + p.a, 0), k = A > 0 ? C.mass.solar / (2 * A) : 0;
  let m = 0, mx = 0, mxx = 0;
  for (const p of sp) {
    const f = Math.max(0, Math.min(yb, p.y1) - Math.max(ya, p.y0)) / Math.max(1e-12, p.y1 - p.y0); if (!(f > 0)) continue;
    const mm = k * p.a * f, dr = c ? p.d / c : 0; m += mm; mx += mm * p.xr; mxx += mm * (p.xr * p.xr + dr * dr / 12);
  }
  const xr = m > 0 ? mx / m : 0.5, v = m > 0 ? Math.max(0, mxx / m - xr * xr) : 0;
  return { m, xr, d: Math.sqrt(12 * v) };
}
function solarLayout(P, C) {
  const pf = C.pf, tg = C.tail, h = pf.b / 2, spec = cellSpec(P), g = clamp((P.cellGap ?? 2) / 1000, 0, 0.03), lim = bendLimits(P, spec), ms = modSpec(P, spec, g);
  lim.D = ms.D; lim.gm = ms.gm; lim.rows = ms.rows;
  const U = foilUpper(C.foil);
  // Flügel: Zellband je Station aus der Biegung; auf der Querruderspannweite endet es vor der Drehachse (kein Modul
  // überquert sie). Mit Freigabe tragen die Querruder eigene Module hinter der Achse.
  const onCtrl = !!P.cellsOnCtrl, rg = ctrlGeom(P), aE0 = rg.e0, aE1 = rg.e1, hinge = 1 - rg.E;
  const onAil = y => aE1 > aE0 && y >= aE0 * h - 1e-9 && y <= aE1 * h + 1e-9;
  const bandAt = y => { const e = clamp(y / h, 0, 1), c = pf.chordAt(e); return cellBand(C.foil, c, spec, lim, g, onAil(y) ? hinge - g / c : null); };
  const bandAil = y => { if (!onAil(y)) return null; const e = clamp(y / h, 0, 1), c = pf.chordAt(e); return cellBand(C.foil, c, spec, lim, g, null, hinge + g / c); };
  const bans = [];
  if (P.splits === 'outer' || P.splits === 'both') { const ys = clamp(P.splitEta, 0.05, 0.95) * h, w = Math.max(0, P.cellJointGap ?? 0.04) / 2; bans.push([ys - w, ys + w]); }
  // Knick der rect_taper-Grundform (Zuspitzung, V-Form, Verwindung beginnen bei η = e): kein Modul läuft darüber (Sperre so
  // breit wie die Modulfuge)
  if (pf.type === 'rect_taper' && pf.e > 0.005 && pf.e < 0.995 && (pf.lam < 1 - 1e-6 || Math.abs(P.dihedral || 0) > 1e-6 || Math.abs(pf.washout || 0) > 1e-6)) { const yk = pf.e * h, w = Math.max(ms.gm, 1e-3) / 2; bans.push([yk - w, yk + w]); }
  // Belegbare Zone je Station für die Module. Gebogen darf der Modulrand (Laminat ohne Zelle, Breite e) über das Zellband
  // ragen, wo Biegung oder Dehnung die Zellen begrenzen (vorn, hinten) oder die Eingabe „spätestes Zellende“ (hinten); nie über
  // eine Ruderachse und nicht bei Modulen auf den Rudern (ov false)
  const ovE = ms.type === 'cell' || lim.mount === 'flat' ? 0 : ms.e;
  const absBand = (f, ov) => y => { const b = f(y); if (!b) return null; const e = clamp(y / h, 0, 1), c = pf.chordAt(e), xl = pf.xLE(e), o = ov ? ovE : 0; return { xs: xl + b.x0 * c - (b.why0 === 'strain' || b.why0 === 'bend' ? o : 0), xe: xl + b.x1 * c + (b.why1 === 'strain' || b.why1 === 'bend' || b.why1 === 'limit' ? o : 0) }; };
  const arcW = (y, xa, xb) => { const e = clamp(y / h, 0, 1), c = pf.chordAt(e), xl = pf.xLE(e); return c * (upS(U, (xb - xl) / c) - upS(U, (xa - xl) / c)); };
  const yR = clamp(P.cellRootGap ?? 0.1, 0, h), yT = h - clamp(P.cellTipGap ?? 0.03, 0, h);
  const breaks = [aE0 * h, aE1 * h, (pf.type === 'rect_taper' ? pf.e : 0) * h].filter(y => y > 0 && y < h);
  const merge = (A, B) => ({ mods: A.mods.concat(B.mods.map(md => ({ ...md, ctrl: true }))), cols: A.cols.concat(B.cols.map(c => ({ ...c, mod: c.mod + A.mods.length }))).sort((x, y) => x.y0 - y.y0 || x.x0 - y.x0) });
  let packW = packModules({ h, yR, yT, bans, breaks, band: absBand(bandAt, true), arcLen: arcW }, spec, ms, g);
  if (onCtrl && aE1 > aE0) packW = merge(packW, packModules({ h, yR: Math.max(yR, aE0 * h), yT: Math.min(yT, aE1 * h), bans, breaks: [], band: absBand(bandAil, false), arcLen: arcW }, spec, ms, g));
  const msW = { ...ms, mods: packW.mods };
  const maxW = colsSummary(packW.cols, spec, g, h, null, msW);
  // Kennwerte des Zellbands an Wurzel, Knick und Spitze (für Anzeige und Profilvergleich)
  const stations = [[0, 'Wurzel'], ...(pf.type === 'rect_taper' && pf.e > 0.02 && pf.e < 0.98 ? [[pf.e, 'Knick']] : []), [0.5, 'halbe Spannweite'], [aE0 > 0.02 ? (aE0 + aE1) / 2 : 0.75, 'Querruder'], [1 - clamp(P.cellTipGap ?? 0.03, 0, h) / h, 'Spitze']];
  const bands = stations.sort((a, b) => a[0] - b[0]).filter((q, i, a) => !i || q[0] - a[i - 1][0] > 0.02).map(([e, l]) => ({ eta: e, l, c: pf.chordAt(e), b: bandAt(e * h) }));
  // Bandgrenzen über die Spannweite (für die Zeichnung): [η, x_vorn, x_hinten] als Tiefenanteile, null ohne Band
  const edge = []; for (let k = 0; k <= 60; k++) { const e = k / 60, b = bandAt(e * h); edge.push([e, b ? b.x0 : null, b ? b.x1 : null]); }
  // Höhenleitwerk (Rechteck): Zellband auf dem Leitwerksprofil vor dem Höhenruder (wahlweise eigene Module dahinter),
  // Mitte für Träger und Seitenleitwerk frei
  let maxH = { cols: [], n: 0, a: 0, aMod: 0, eta: 0 }, bandH = null, packH = { mods: [], cols: [] };
  if (tg && tg.bh > 0 && tg.ch > 0) {
    const hh = tg.bh / 2, hingeH = rg.allE ? 1 : 1 - rg.Ee, UH = foilUpper(C.tfoil);
    bandH = cellBand(C.tfoil, tg.ch, spec, lim, g, hingeH < lim.x1 ? hingeH - g / tg.ch : null);
    const bandE = onCtrl && hingeH < lim.x1 ? cellBand(C.tfoil, tg.ch, spec, lim, g, null, hingeH + g / tg.ch) : null;
    const twin = C.cfg && C.cfg.nBoom > 1;
    const geoH = b => ({
      h: hh, yR: twin ? 0 : 0.03, yT: hh - (twin ? 0.03 : 0.01), bans: [], breaks: [],
      band: () => (b ? { xs: b.x0 * tg.ch, xe: b.x1 * tg.ch } : null),
      arcLen: (y, xa, xb) => tg.ch * (upS(UH, xb / tg.ch) - upS(UH, xa / tg.ch))
    });
    packH = packModules(geoH(bandH), spec, ms, g);
    if (bandE) packH = merge(packH, packModules(geoH(bandE), spec, ms, g));
    maxH = colsSummary(packH.cols, spec, g, hh, null, { ...ms, mods: packH.mods });
  }
  const mode = ['fill', 'count', 'area'].includes(P.solarMode) ? P.solarMode : 'fill';
  // mittleres Zellband (nach Zellenzahl gewichtet) für Einstrahlung, Massenlage und Torsionskasten
  const meanBand = cols => {
    let w = 0, a = 0, b = 0;
    for (const c of cols) { if (!(c.n > 0)) continue; const ym = (c.y0 + c.y1) / 2, e = clamp(ym / h, 0, 1), ch = pf.chordAt(e), xl = pf.xLE(e); a += c.n * (colCellX(c, 0, g) - xl) / ch; b += c.n * (colCellX(c, c.n - 1, g) + c.l / c.k - xl) / ch; w += c.n; }
    return w > 0 ? [a / w, b / w] : null;
  };
  let wing, fits = true, want = null;
  if (mode === 'area') {
    // Fläche wie eingegeben, von der Wurzel nach außen auf dem Zellband (bei mittlerer Tiefe) verteilt. Passt sie nicht
    // als ganze Module auf den Flügel, gilt sie als zu groß (Grundbedingung „Zellen passen“)
    const bm = cellBand(C.foil, pf.mac, spec, lim, g, null), x0 = bm ? bm.x0 : lim.x0, x1 = bm ? bm.x1 : lim.x1;
    let aNeed = Math.max(0, P.solarArea) / 2, eta = 0; const dE = 0.002;
    while (aNeed > 0 && eta < 1) { aNeed -= pf.chordAt(eta) * (x1 - x0) * 1.02 * dE * h; eta += dE; }
    const a = Math.max(0, P.solarArea);
    wing = { cols: [], n: spec.A > 0 ? a / spec.A : 0, a, aMod: a, eta: Math.min(1, eta), band: [x0, x1] };
    fits = a <= 2 * maxW.a * 1.0001 + 1e-9;
  } else if (mode === 'count') {
    want = Math.max(0, Math.round(P.nCellsWing || 0));
    const q = colsSummary(packW.cols, spec, g, h, Math.ceil(want / 2), msW);
    wing = { ...q, n: 2 * q.n, a: 2 * q.a, aMod: 2 * q.aMod };
    fits = wing.n >= want;
  } else wing = { ...maxW, n: 2 * maxW.n, a: 2 * maxW.a, aMod: 2 * maxW.aMod };
  const mb = wing.band || meanBand(wing.cols) || meanBand(maxW.cols) || (bands[0].b ? [bands[0].b.x0, bands[0].b.x1] : [lim.x0, lim.x1]);
  // Module, die belegt sind (für Zeichnung und Zählung), mit der Zahl ihrer belegten Zellen
  // je Modulreihe r die belegten Zellen (rowCells) und Zellen in Spannweitenrichtung (rowSpan): bei fester Zellzahl ist das
  // letzte Modul nur teilweise belegt (die Zellen einer Spalte zählen Reihe für Reihe von vorn)
  const usedMods = (pack, cols) => {
    const u = new Map();
    for (const c of cols) {
      const md = pack.mods[c.mod], q = u.get(c.mod) || { n: 0, rc: new Array(md.m).fill(0), rs: new Array(md.m).fill(0) };
      q.n += c.n;
      for (let r = 0; r < md.m; r++) { const k = Math.min(md.rows, Math.max(0, c.n - r * md.rows)); q.rc[r] += k; if (k > 0) q.rs[r]++; }
      u.set(c.mod, q);
    }
    return pack.mods.map((md, i) => { const q = u.get(i); return { ...md, used: q ? q.n : 0, rowCells: q ? q.rc : [], rowSpan: q ? q.rs : [] }; }).filter(md => md.used > 0);
  };
  const modsHalf = mode === 'area' ? [] : usedMods(packW, wing.cols);
  // Höhenleitwerk: Anteil der Fläche wie eingegeben, höchstens so viel, wie ganze Module belegen können
  const htWant = clamp(P.htSolar / 100, 0, 0.95) * (tg ? tg.Sh : 0), htMax = 2 * maxH.a;
  const htA = mode === 'area' ? htWant : Math.min(htWant, htMax);
  const htCols = mode === 'area' ? maxH.cols : colsSummary(packH.cols, spec, g, 1, htA > 0 && spec.A > 0 ? Math.round(htA / spec.A / 2) : 0, { ...ms, mods: packH.mods }).cols;
  // Modulstatistik je Hälfte: Anzahl je Länge (Zellen) und Modulreihen
  const modStat = mods => { const by = {}; for (const md of mods) by[md.n] = (by[md.n] || 0) + md.m; return Object.entries(by).map(([n, k]) => ({ n: Number(n), k })).sort((a, b) => b.n - a.n); };
  // Ebene Module: Facetten bei der häufigsten Zahl von Modulreihen, Lage und Tiefe nach Zellen gemittelt, für Polaren
  // (facet.js) und Einstrahlung;
  // φ = Anteil der Flügelfläche, über dem Module liegen (Spannweitenbereiche der Module vor den Ruderachsen)
  let facet = null;
  if (lim.mount === 'flat' && modsHalf.length) {
    const grp = new Map();
    for (const md of modsHalf) {
      if (md.ctrl) continue;
      const ym = (md.y0 + md.y1) / 2, e = clamp(ym / h, 0, 1), c = pf.chordAt(e), xr = (md.x0 + md.t * (ym - md.y0) - pf.xLE(e)) / c, k = md.m;
      const q = grp.get(k) || { m: md.m, w: 0, xr: 0, c: 0 }; q.w += md.used; q.xr += md.used * xr; q.c += md.used * c; grp.set(k, q);
    }
    const best = [...grp.values()].sort((a, b) => b.w - a.w)[0];
    if (best && best.w > 0) {
      const c = best.c / best.w, fg = facetGeom(U, c, upS(U, best.xr / best.w), best.m, ms.D / c, ms.gm / c);
      const iv = modsHalf.filter(md => !md.ctrl).map(md => [md.y0, md.y1]).sort((a, b) => a[0] - b[0]), un = [];
      for (const [a, b] of iv) { if (un.length && a <= un[un.length - 1][1] + 1e-9) un[un.length - 1][1] = Math.max(un[un.length - 1][1], b); else un.push([a, b]); }
      let ac = 0; for (const [a, b] of un) { const K = Math.max(2, Math.ceil((b - a) / 0.01)); for (let i = 0; i < K; i++) ac += pf.chordAt(clamp((a + (i + 0.5) * (b - a) / K) / h, 0, 1)) * (b - a) / K; }
      if (fg) facet = { ...fg, xtr: fg.xs[0][0], phi: clamp(ac / (pf.S / 2), 0, 1), m: fg.xs.length, rows: ms.rows };
    }
  }
  return {
    mode, mount: lim.mount, facet, spec, g, lim, ms: { type: ms.type, nMax: ms.nMax, nMin: ms.nMin, rows: ms.rows, e: ms.e, gm: ms.gm, D: ms.D }, x0: mb[0], x1: mb[1], bands, edge, bandH, wing, colsHalf: mode === 'area' ? [] : wing.cols,
    modsHalf, modStat: modStat(modsHalf), nMods: 2 * modsHalf.reduce((q, md) => q + md.m, 0),
    ht: { a: htA, want: htWant, max: htMax, aMod: mode === 'area' ? htA : htA * (maxH.a > 0 ? maxH.aMod / maxH.a : 1), cols: htCols, mods: usedMods(packH, htCols), fits: htWant <= htMax + 1e-9 },
    max: { n: 2 * maxW.n, a: 2 * maxW.a, cols: maxW.cols }, want, fits, overMax: wing.a > 2 * maxW.a * 1.0001 + 1e-9,
    a: wing.a, aMod: wing.aMod, n: wing.n, eta: wing.eta, nHalf: Math.round(wing.n / 2), vHalf: Math.round(wing.n / 2) * spec.vmp
  };
}
