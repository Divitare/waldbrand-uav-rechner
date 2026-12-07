/* ===================================================================
   Bauraum und Freigang: ist der Entwurf so überhaupt baubar?
   - Propellerkreis gegen alles Feststehende (14 CFR 23.925(d)): gesperrt
     ist ein Zylinder um die Propellerachse mit Radius R + c_r und halber
     Länge e + c_a (e: halbe Bautiefe der Blätter). Jedes Teil liefert je
     Längsstelle x seinen kleinsten Abstand d(x) zur Propellerachse:
     Rumpf (Kreisquerschnitte der Kontur), Träger (Rohre), Flügel (Profil-
     schnitte beider Hälften mit V-Form), Seitenleitwerk (gepfeilte Vorder-
     und Hinterkante), Höhenleitwerk (Profil), Pylon. Motorgondel und Spinner
     gehören zum Antrieb und zählen nicht.
       axialer Abstand  a = min |x − x_P| − e   über alle x mit d(x) < R + c_r
       radialer Abstand r = min d(x) − R         über alle x mit |x − x_P| ≤ e + c_a
     Ein Teil verletzt den Freigang, wenn a < c_a (gleichbedeutend r < c_r).
   - Boden bei der Landung (23.925(a), (b) für Druckpropeller): Rumpf um den
     Landewinkel aufgerichtet, Boden an der Kufensohle bzw. am tiefsten Punkt
     des Rumpfbodens (ground.js groundLine); Propeller offen und als angelegtes
     Klappblatt, unbelastet und voll eingefedert. Katapult: Lagerhöhe über der
     Schiene, damit der Propellerkreis frei bleibt (Hinweis).
   - Unterseite und Heck: Gondel- bzw. Rumpfunterseite (mit Kufe), Trägeranfang
     und Heck unbelastet mindestens 2 cm über Grund, voll eingefedert nicht
     darunter (vgl. 23.925(a)(2)); Leitwerk hinter der Gondel
     (Gondel mit Rohr bzw. Doppelträger); Heckkegel des Seglerrumpfs nicht
     steiler als 15° (Ablösung ab etwa 14°, Tran et al. 2019); Flügel sitzt
     auf dem Rumpf, die gebaute Flügelwurzel (Einstellwinkel, Flügelsitz)
     schneidet weder Gondel noch Träger; Höhenleitwerk hinter dem Flügel.
   - Masse und Schwerpunkt endlich (sonst nicht baubar). Warnungen: Einbauten
     in der Gondel bzw. im Seglerrumpf, Komponenten am Flügel außerhalb der
     örtlichen Flügeltiefe oder in der Höhe neben der Flügelsehne.
   Jede Verletzung geht als bezogener Abstand in die Grundbedingung
   „baubar“ der Entwurfsvorschläge ein.
   =================================================================== */
const CONE_MAX = 15, TAIL_GAP = 0.05;
// Zahl mit Dezimalkomma für Meldungen aus dem Rechenkern (ohne Oberflächenfunktionen, läuft auch im Worker)
const fmtDe = (x, d = 1) => (fin(x) ? (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d).replace('-', '−').replace('.', ',') : '–');
// Ober- und Unterseite eines Profils bei x/c = xi (lineare Interpolation der Kontur)
function foilYs(sh, xi) {
  const X = sh.x; if (xi <= 0) return [sh.yu[0], sh.yl[0]]; if (xi >= 1) return [sh.yu[X.length - 1], sh.yl[X.length - 1]];
  let lo = 0, hi = X.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (X[m] > xi) hi = m; else lo = m; }
  const t = (xi - X[lo]) / ((X[hi] - X[lo]) || 1);
  return [sh.yu[lo] + (sh.yu[hi] - sh.yu[lo]) * t, sh.yl[lo] + (sh.yl[hi] - sh.yl[lo]) * t];
}
const FLAT_SH = { x: [0, 1], yu: [0.05, 0], yl: [-0.05, 0] };
// Teile als Querschnitte: kleinster Abstand der Teilkontur von der Propellerachse (y = 0, z = z_P) an der Stelle x
function bauParts(C, g) {
  const P = C.P, pf = C.pf, tg = C.tail, cf = C.cfg, fu = g.fus, zP = g.zP, h = pf.b / 2, parts = [];
  const wsh = (C.foil && C.foil.shape) || FLAT_SH, tsh = (C.tfoil && C.tfoil.shape) || FLAT_SH;
  parts.push({ k: 'fus', n: cf.fus === 'glider' ? 'Rumpf' : 'Gondel', x0: 0, x1: fu.L, d: x => { const s = fusAt(fu, x); return Math.max(0, Math.abs(zP - s.z) - s.d / 2); } });
  if (cf.nBoom) parts.push({ k: 'boom', n: cf.nBoom > 1 ? 'Leitwerksträger' : 'Rohrträger', x0: g.boom0, x1: g.boom1, d: x => Math.max(0, Math.hypot(g.yB, zP - g.zBoomAt(x)) - P.boomD / 2) });
  // Flügel: 41 Schnitte je Hälfte, Profil mit örtlicher Tiefe auf der V-Form, wie gebaut um t/4 gedreht (Einstellwinkel und
  // Verwindung, kleine Winkel: Höhe der Sehne −(x/c − ¼)·c·sin θ) und um den Flügelsitz verschoben
  const ys = [], ws = wingSeat(C); let wx0 = Infinity, wx1 = -Infinity;
  for (let k = 0; k <= 40; k++) { const y = h * k / 40, e = y / h, xl = g.xLE0 + pf.xLE(e) + ws.dx, c = pf.chordAt(e), th = (ws.iw + pf.twistAt(e)) * DEG; ys.push({ y, xl, c, z: zWingAt(g, y) + ws.dz, s: Math.sin(th) }); wx0 = Math.min(wx0, xl); wx1 = Math.max(wx1, xl + c); }
  parts.push({
    k: 'wing', n: 'Flügel', x0: wx0, x1: wx1, d: x => {
      let m = Infinity;
      for (const s of ys) {
        if (x < s.xl || x > s.xl + s.c || s.y >= m) continue;
        const xi = (x - s.xl) / s.c, [yu, yl] = foilYs(wsh, xi), zc = s.z - (xi - 0.25) * s.c * s.s, dz = Math.max(0, zc + yl * s.c - zP, zP - (zc + yu * s.c));
        m = Math.min(m, Math.hypot(s.y, dz));
      }
      return m;
    }
  });
  // Seitenleitwerk(e): Vorderkante x_LE(z) = x_vLE + k_LE·(z − z_V0), Hinterkante entsprechend
  const kLE = g.vSw, bv = tg.bv, kTE = (g.vSw * bv + tg.cvT - tg.cvR) / bv, tF = 0.5 * (C.tfoil ? C.tfoil.t : 0.1) * tg.cvR, yF = tg.nFin > 1 ? g.yB : 0;
  parts.push({
    k: 'fin', n: tg.nFin > 1 ? 'Seitenleitwerke' : 'Seitenleitwerk', x0: g.xvLE, x1: Math.max(g.xvTE, g.xvLE + kLE * bv + tg.cvT), d: x => {
      let zLo = g.zV0, zHi = Math.min(g.zV1, g.zV0 + (x - g.xvLE) / kLE);
      if (kTE > 1e-9) zLo = Math.max(zLo, g.zV0 + (x - g.xvTE) / kTE);
      else if (kTE < -1e-9) zHi = Math.min(zHi, g.zV0 + (x - g.xvTE) / kTE);
      else if (x > g.xvTE) return Infinity;
      if (zHi < zLo) return Infinity;
      return Math.hypot(Math.max(0, yF - tF), Math.max(0, zLo - zP, zP - zHi));
    }
  });
  parts.push({
    k: 'ht', n: 'Höhenleitwerk', x0: g.xhLE, x1: g.xhTE, d: x => {
      const xi = (x - g.xhLE) / tg.ch; if (xi < 0 || xi > 1) return Infinity;
      const [yu, yl] = foilYs(tsh, xi); return Math.max(0, g.zH + yl * tg.ch - zP, zP - (g.zH + yu * tg.ch));
    }
  });
  if (g.pyl) parts.push({ k: 'pylon', n: 'Pylon', x0: g.pyl.x0, x1: g.pyl.x1, d: x => Math.max(0, zP - g.pyl.z1) });
  return parts;
}
// Abstände jedes Teils zum gesperrten Zylinder; pen: Eindringtiefe (kürzester Weg hinaus, axial oder radial)
function propZone(C, g) {
  const cl = g.cl, R = cl.R, Rz = R + cl.r, hx = cl.e + cl.a, xP = g.xProp, W = 0.6, tol = 5e-4, out = [];
  for (const p of bauParts(C, g)) {
    const a = Math.max(p.x0, xP - W), b = Math.min(p.x1, xP + W); if (!(b >= a)) continue;
    // Stützstellen: 1 mm nahe der Blattebene, 5 mm weiter weg, dazu beide Teilenden
    const xs = [a, b]; for (let x = a; x < b; x += Math.abs(x - xP) < 0.1 ? 0.001 : 0.005) xs.push(x);
    let ax = Infinity, rad = Infinity, pen = 0, xHit = null;
    for (const x of xs) {
      const d = p.d(x); if (!(d < Infinity)) continue;
      const u = Math.abs(x - xP);
      if (d < Rz) ax = Math.min(ax, u - cl.e);
      if (u <= hx) rad = Math.min(rad, d - R);
      const q = Math.min(hx - u, Rz - d); if (q > pen) { pen = q; xHit = x; }
    }
    if (ax < Infinity || rad < Infinity) out.push({ k: p.k, n: p.n, ax, rad, pen, ok: pen <= tol, xHit });
  }
  return out;
}
// Vollständige Prüfung am fertigen Entwurf (Schwerpunkt und Lagen aus C.bal)
function bauraum(C, g) {
  g = g || C.bal.g;
  const P = C.P, cf = C.cfg, tg = C.tail, pf = C.pf, cl = g.cl, fu = g.fus, items = [];
  let viol = 0;
  const cm = v => fmtDe(v * 100, 1) + ' cm';
  const add = (k, l, sev, val, need, txt, v) => { items.push({ k, l, sev, val, need, txt }); if (sev === 'crit') viol += Math.max(0.01, v); };
  // 0) Masse und Schwerpunkt endlich: mit NaN gingen alle Vergleiche unten als „eingehalten“ durch (Fehlerliste G1)
  if (![C.m, C.bal && C.bal.xcg, C.bal && C.bal.zcg].every(fin)) add('calc', 'Rechnung', 'crit', '–', 'endliche Zahl', 'Masse oder Schwerpunkt nicht berechenbar (keine endliche Zahl): Eingaben prüfen', 1);
  // 1) Propellerkreis gegen Struktur
  const zone = propZone(C, g);
  for (const z of zone) {
    const inDisk = z.rad < Infinity, l = `Propeller – ${z.n}`;
    if (!z.ok) {
      const txt = inDisk && z.rad < 0 ? `Propellerkreis schneidet ${z.n} (${cm(-z.rad)} im Kreis)` : inDisk ? `Blattspitzen nur ${cm(z.rad)} von ${z.n} (mindestens ${cm(cl.r)})` : `Nur ${cm(Math.max(0, z.ax))} zwischen Blättern und ${z.n} (mindestens ${cm(cl.a)})`;
      add('prop-' + z.k, l, 'crit', inDisk ? `${cm(z.rad)} radial` : `${cm(z.ax)} axial`, inDisk ? `≥ ${cm(cl.r)}` : `≥ ${cm(cl.a)}`, txt, z.pen / 0.05);
    } else if (z.ax < Infinity) add('prop-' + z.k, l, 'good', `${cm(z.ax)} axial`, `≥ ${cm(cl.a)}`, `${z.n} ${cm(z.ax)} von den Blättern (${cm(z.ax + cl.e)} von der Blattebene)`);
    else add('prop-' + z.k, l, 'good', `${cm(z.rad)} radial`, `≥ ${cm(cl.r)}`, `Blattspitzen ${cm(z.rad)} von ${z.n}`);
  }
  // 2) Propeller und Boden bei der Landung (ground.js propClearance): offen, sonst Klappblatt; voll eingefedert streift das
  // angelegte Blatt den Boden: Warnung
  const skid = P.landGear === 'skid', comp = skid ? 'eingefedert' : 'eingedrückt', pc = propClearance(C), thT = fmtDe(pc.th, 0);
  if (pc.need === 'strike') add('ground', 'Propeller – Boden (Landung)', 'crit', cm(pc.folded), '> 1 cm gefaltet', `Auch der gefaltete Propeller berührt bei ${thT}° Landewinkel den Boden`, (0.01 - pc.folded) / 0.05 + 0.1);
  else if (pc.need === 'fold') add('ground', 'Propeller – Boden (Landung)', 'info', pc.open >= 0 ? `${cm(pc.open)} frei` : `${cm(-pc.open)} darunter`, `≥ 3 cm · ≥ 0 ${comp}`, (pc.open >= 0.03 ? `Propeller ${cm(pc.open)} über Grund bei ${thT}°, voll ${comp} ${cm(-pc.openC)} darunter` : pc.open >= 0 ? `Propeller nur ${cm(pc.open)} über Grund bei ${thT}°` : `Propellerkreis reicht ${cm(-pc.open)} unter die Bodenlinie bei ${thT}°`) + `: Klapppropeller, Motor vor dem Aufsetzen stoppen (angelegtes Blatt ${cm(pc.folded)} über Grund)`);
  if (pc.need === 'fold' && pc.foldedC < 0) add('ground-c', 'Klappblatt – Boden (eingefedert)', 'warn', `${cm(-pc.foldedC)} darunter`, '≥ 0', `Voll ${comp} streift das angelegte Blatt den Boden (${cm(-pc.foldedC)} bei ${thT}°): ${skid ? 'höhere Kufe, ' : ''}Landelage flacher oder kürzere Blätter`);
  if (pc.need === 'free') add('ground', 'Propeller – Boden (Landung)', 'good', `${cm(pc.open)} frei`, `≥ 3 cm · ≥ 0 ${comp}`, `Propeller bei der Landung frei (${cm(pc.open)} über Grund bei ${thT}°, voll ${comp} ${cm(pc.openC)})`);
  // 2b) Katapult: die Schiene läuft während des Hubs unter der Blattebene durch. Damit der Propellerkreis mit c_r frei von
  // Schiene und Schlitten bleibt, liegt das Flugzeug (Kufe bzw. Rumpfboden) mindestens h_L = z_K − (z_P − R) + c_r über der
  // Schienenoberkante. Nur Hinweis: Schlitten und Lagerung sind noch nicht festgelegt
  let rail = null;
  if (P.launch === 'catapult') {
    rail = g.zLow - (g.zP - g.R) + cl.r; const dn = rail - cl.r, [s4, s3] = skid ? ['die Kufe', 'der Kufe'] : ['den Rumpfboden', 'dem Rumpfboden'];
    add('rail', 'Propeller – Katapultschiene', 'info', rail > 0 ? cm(rail) : '–', rail > 0 ? 'Lagerhöhe' : '', rail > 0 ? (dn > 0 ? `Propellerkreis reicht ${cm(dn)} unter ${s4}` : `Propellerkreis nur ${cm(-dn)} über ${s3}`) + `: Flugzeug mindestens ${cm(rail)} über der Schienenoberkante lagern oder den Motor erst nach dem Verlassen der Schiene starten` : `Propellerkreis mehr als ${cm(cl.r)} über ${s3}: Schiene und Schlitten frei`);
  }
  // 3) Unterseite und Heck bei der Landung: tiefster Punkt von Heck (Leitwerksfuß), Trägeranfang und mit Kufe der Gondel- bzw.
  // Rumpfunterseite (beim Rumpfboden trägt sie selbst) unbelastet ≥ 2 cm, voll eingefedert ≥ 0 über Grund (vgl. 23.925(a)(2)).
  // Fehlt Höhe, hilft eine um Fehlbetrag/cos θ höhere Kufe (alle Punkte heben sich gleich)
  const th = P.landPitch * DEG, glider = cf.fus === 'glider', thL = fmtDe(P.landPitch, 0), lows = [[g.xTail, glider ? g.zRoot - fu.dE : g.zRoot - P.boomD, 'Heck', 'das Heck']];
  if (cf.nBoom) lows.push([g.boom0, g.zB0 - P.boomD / 2, 'Trägeranfang', 'der Trägeranfang']);
  if (skid) for (const p of fu.st) lows.push([p.x, p.bot, glider ? 'Rumpfunterseite' : 'Gondelunterseite', glider ? 'die Rumpfunterseite' : 'die Gondelunterseite']);
  const lowest = h => lows.reduce((m, p) => { const v = h(p[0], p[1]); return v < m.h - 1e-9 ? { h: v, x: p[0], n: p[2], a: p[3] } : m; }, { h: Infinity, x: 0, n: '', a: '' });
  const u0 = lowest(groundLine(C, g, th, false)), u1 = lowest(groundLine(C, g, th, true)), lack = Math.max(0.02 - u0.h, -u1.h), hNeed = (-P.fusD / 2 - g.zLow) + Math.max(0, lack) / Math.cos(th);
  const at = u => (u.n === 'Heck' ? 'Heck' : `${u.n} bei x = ${fmtDe(u.x, 2)} m`), art = u => (u.n === 'Heck' ? 'das Heck' : `${u.a} bei x = ${fmtDe(u.x, 2)} m`);
  const fix = u => (skid ? `Kufe mindestens ${cm(hNeed)} hoch, ` : '') + { Heck: 'Leitwerksfuß höher oder kürzerer Hebelarm', Trägeranfang: 'Landelage flacher', Gondelunterseite: 'Landelage flacher oder kürzere Gondel', Rumpfunterseite: 'Landelage flacher' }[u.n];
  const stroke = Math.max(0, skid ? P.skidStroke : P.bellyStroke);
  let tTxt;
  if (lack <= 0) tTxt = `${u0.n === 'Heck' ? 'Heck' : `Tiefster Punkt (${at(u0)})`} ${cm(u0.h)} über Grund bei ${thL}° Landewinkel, voll ${comp} ${cm(u1.h)}`;
  else if (u0.h < 0.02 && u0.n === 'Heck') tTxt = `Heck setzt bei ${thL}° Landewinkel zuerst auf (${cm(u0.h)}): Leitwerksfuß höher oder kürzerer Hebelarm${skid ? `, oder Kufe mindestens ${cm(hNeed)} hoch` : ''}`;
  else if (u0.h < 0.02) tTxt = u0.h >= 0 ? `${at(u0)} nur ${cm(u0.h)} über Grund bei ${thL}° Landewinkel: ${fix(u0)}` : `${art(u0).replace(/^./, s => s.toUpperCase())} setzt bei ${thL}° Landewinkel zuerst auf (${cm(-u0.h)} unter Grund): ${fix(u0)}`;
  else tTxt = `Voll ${comp} (${cm(stroke)}) setzt ${art(u1)} bei ${thL}° Landewinkel auf (${cm(-u1.h)} unter Grund): ${fix(u1)}`;
  add('tailground', 'Unterseite und Heck – Boden (Landung)', lack <= 0 ? 'good' : 'crit', `${cm(u0.h)} · ${cm(u1.h)}`, `≥ 2 cm · ≥ 0 ${comp}`, tTxt, lack / 0.1);
  const under = { h0: u0.h, h1: u1.h, x0: u0.x, x1: u1.x, n: u0.n, need: lack > 0 && skid ? hNeed : null };
  // 4) Leitwerk hinter der Gondel (Rohr- bzw. Doppelträger)
  if (cf.fus !== 'glider') {
    const gap = Math.min(g.xhLE, g.xvLE) - P.fusL;
    add('tailpod', 'Leitwerk – Gondelende', gap >= TAIL_GAP ? 'good' : 'crit', cm(gap), `≥ ${cm(TAIL_GAP)}`, gap >= TAIL_GAP ? `Leitwerk beginnt ${cm(gap)} hinter der Gondel` : `Leitwerk sitzt über der Gondel (${cm(gap)}): Hebelarm zu kurz für ${fmtDe(P.fusL, 2)} m Gondellänge`, (TAIL_GAP - gap) / 0.1);
  } else {
    // 5) Heckkegel: mittlere Neigung von Ober- und Unterkante zwischen Kegelbeginn und Rumpfende
    const lc = Math.max(1e-3, fu.L - fu.t0), r = P.fusD / 2, aBot = Math.atan((g.zRoot - fu.dE + r) / lc) * RAD, aTop = Math.atan((r - g.zRoot) / lc) * RAD, a = Math.max(aBot, aTop);
    add('cone', 'Heckkegel des Rumpfs', a <= CONE_MAX ? 'good' : 'crit', fmtDe(a, 1) + '°', `≤ ${CONE_MAX}°`, a <= CONE_MAX ? `Heckkegel ${fmtDe(a, 1)}° geneigt (${fmtDe(lc, 2)} m lang)` : `Heckkegel ${fmtDe(a, 1)}° steil: die Strömung löst ab (ab etwa 14°). Längerer Hebelarm, Leitwerksfuß tiefer oder kürzere Gondel`, (a - CONE_MAX) / CONE_MAX);
  }
  // 6) Flügel sitzt auf dem Rumpf: mindestens 60 % der Wurzeltiefe über Rumpf bzw. Gondel (hinter der halben Nasenlänge)
  const xr0 = 0.5 * fu.n1, xr1 = cf.fus === 'glider' ? fu.L : P.fusL, ov = Math.min(xr1, g.xLE0 + pf.cr) - Math.max(xr0, g.xLE0);
  add('wingpod', 'Flügel auf dem Rumpf', ov >= 0.6 * pf.cr ? 'good' : 'crit', fmtDe(Math.max(0, ov) / pf.cr * 100, 0) + ' %', '≥ 60 % der Wurzeltiefe', ov >= 0.6 * pf.cr ? `Flügelwurzel liegt zu ${fmtDe(Math.min(1, ov / pf.cr) * 100, 0)} % auf dem Rumpf` : 'Flügelwurzel liegt nicht auf dem Rumpf: Flügellage bzw. Verschiebeweg der Trimmung prüfen', (0.6 * pf.cr - ov) / pf.cr);
  // 6b) Flügelwurzel wie gebaut (Einstellwinkel, Flügelsitz) gegen Gondel bzw. Rumpf und Träger in der Höhe: die Gondel (beim Seglerrumpf
  // der Rumpf) tritt nicht durch die Oberseite, das Rohr nicht durch die Unterseite (Doppelträger: Schnitt über dem Träger)
  {
    const sh = (C.foil0 || C.foil).shape || FLAT_SH, yW = cf.fus === 'twin' ? g.yB : 0, ws = wingSeat(C);
    let pF = -Infinity, pB = -Infinity;
    for (let i = 0; i <= 200; i++) {
      const xi = i / 200, [yu, yl] = foilYs(sh, xi), up = wingPt(C, g, yW, xi, yu, ws), lo = wingPt(C, g, yW, xi, yl, ws);
      if (yW === 0 && up[0] >= 0 && up[0] <= fu.L) pF = Math.max(pF, fusAt(fu, up[0]).top - up[2]);
      if (cf.nBoom && lo[0] >= g.boom0 && lo[0] <= g.boom1) pB = Math.max(pB, g.zBoomAt(lo[0]) + P.boomD / 2 - lo[2]);
    }
    const pen = Math.max(pF, pB, 0), okW = pen <= 0.001, wTxt = ` (Einstellwinkel ${fmtDe(ws.iw, 1)}°)`;
    const nF = cf.fus === 'glider' ? 'Rumpf' : 'Gondel', nFT = nF + (cf.nBoom ? ' und Träger' : '');
    add('wingfus', `Flügelwurzel – ${nFT}`, okW ? 'good' : 'crit', cm(pen), '≤ 0,1 cm', okW ? `Flügelwurzel frei von ${nFT}` + wTxt : (pF >= pB ? `${nF} tritt ${cm(pF)} durch die Flügeloberseite` : `Träger sticht ${cm(pB)} in die Flügelunterseite`) + wTxt, pen / 0.02);
  }
  // 7) Höhenleitwerk hinter der Flügelendleiste (über die Leitwerksspannweite)
  let teW = -Infinity; for (let k = 0; k <= 6; k++) { const e = clamp(tg.bh / 2 * k / 6 / (pf.b / 2), 0, 1); teW = Math.max(teW, g.xLE0 + pf.xLE(e) + pf.chordAt(e)); }
  const gH = g.xhLE - teW;
  add('htwing', 'Höhenleitwerk – Flügel', gH >= TAIL_GAP ? 'good' : 'crit', cm(gH), `≥ ${cm(TAIL_GAP)}`, gH >= TAIL_GAP ? `Höhenleitwerk ${cm(gH)} hinter der Flügelendleiste` : 'Höhenleitwerk überlappt den Flügel', (TAIL_GAP - gH) / 0.2);
  // 7a) Aussparungen der Leitwerksruder (controls.js ctrlCuts): Höhenruder frei von Träger und Seitenleitwerk, Seitenruder frei von der
  // Bahn der Höhenruder-Hinterkante
  const rg = ctrlGeom(P), ct = ctrlCuts(C), hTxt = `Seitenruder ${ct.top ? 'endet ' + cm(ct.hC) + ' unter der Spitze' : 'beginnt ' + cm(ct.hC) + ' über dem Fuß'} (Höhenruder-Hinterkante bei ${fmtDe(P.elevMax, 0)}°)`;
  add('ctrlcut', 'Aussparungen der Leitwerksruder', 'info', ct.cutE > 0 ? `±${cm(ct.yC)}` : '–', '', (ct.cutE > 0 ? `Höhenruder ±${cm(ct.yC)} um ${ct.top ? 'die Flossenspitze' : cf.nBoom > 1 ? 'die Träger' : cf.nBoom ? 'Träger und Seitenleitwerk' : 'das Seitenleitwerk'} ausgespart` : 'Pendelhöhenruder über der Flossenspitze ohne Aussparung') + `; ${hTxt}`);
  // 7b) Querrudersegment über dem Knick des Grundrisses (Drehachse geknickt, Ruder nicht gerade): nur Warnung
  if (pf.type === 'rect_taper' && pf.e > rg.e0 + 0.005 && pf.e < rg.e1 - 0.005 && !Array.from({ length: rg.nSeg + 1 }, (_, k) => rg.e0 + (rg.e1 - rg.e0) * k / rg.nSeg).some(e => Math.abs(e - pf.e) <= 0.005)) {
    const eK = fmtDe(pf.e, 2);
    add('ailkink', 'Querruder über dem Knick', 'warn', `η ${eK}`, 'Segmentgrenze am Knick', `Querrudersegment über dem Knick bei η ${eK}: Segmentgrenze auf den Knick legen oder Querruder ab η ${eK}`);
  }
  // Angaben zur Lage des Antriebs
  if (cf.mot === 'fin') add('nac', 'Motorgondel vor der Seitenleitwerksspitze', g.finExt >= NAC_MAX - 1e-6 ? 'warn' : 'info', cm(g.finExt), `≤ ${cm(NAC_MAX)}`, `Motorgondel ragt ${cm(g.finExt)} vor die Seitenleitwerksspitze, damit die Blätter vor Vorderkante und Höhenleitwerk drehen`);
  if (g.tmount) add('tmount', 'Leitwerksbock', 'info', `${cm(g.tmount.gapF)} vorn`, '', `Leitwerksfuß waagerecht ${cm(g.tmount.gapF)} über ${cf.nBoom ? 'der Trägeroberkante' : 'der Röhre'} an der Vorderkante, ${cm(g.tmount.gapV)} an der Seitenleitwerks-Endleiste: Leitwerksbock nötig (Masse geschätzt, Bauform offen)`);
  if (g.fair) add('fair', 'Rückenhutze Gondel – Träger', 'info', `${cm(g.fair.h1)} hoch`, '', `Rohrunterseite verlässt die Gondel bei x = ${fmtDe(g.fair.x0 * 100, 1)} cm: Verkleidung bis zum Gondelende, hinten ${cm(g.fair.h1)} hoch, ${fmtDe(g.fair.Swet * 1e4, 0)} cm² benetzt (Masse und Widerstand gerechnet)`);
  if (g.pylon > 0) add('pyl', 'Pylon', 'info', cm(g.pylon), '', `Pylon ${cm(g.pylon)} hoch: Propellerkreis ${cm(cl.r)} + 1,5 cm über Rumpf bzw. Rohr`);
  if (cf.fus === 'twin' && cf.mot === 'pusher') add('twin', 'Abstand der Träger', 'info', cm(2 * g.yB), '', `Träger ${cm(g.yB)} neben der Propellerachse`);
  // 8) Einbau in der Gondel (beim Seglerrumpf im Rumpf): Hüllquader der Einbauten gegen die Rumpfkontur (3 mm Wand) und gegeneinander.
  // Nur Warnungen: geschätzte Würfel und die runde Kontur sind grob, „baubar“ bleibt davon unberührt
  const boxes = fitBoxes(C, g), inPod = boxes.filter(b => b.chk), mmT = v => fmtDe(v * 1000, 0) + ' mm', gl = cf.fus === 'glider';
  for (const b of inPod) if (b.margin < 0) add('fit-' + b.key, `Einbau: ${b.name}`, 'warn', `${mmT(-b.margin)} hinaus`, '≥ 0 (3 mm Wand)', `${b.name} ragt ${mmT(-b.margin)} ${gl ? 'aus dem Rumpf' : 'aus der Gondel'}${b.est ? ' (Hülle als Würfel aus der Masse geschätzt)' : ''}`);
  const ovl = [];
  for (let i = 0; i < inPod.length; i++) for (let j = i + 1; j < inPod.length; j++) { const V = boxOverlap(inPod[i], inPod[j]); if (V > 0) ovl.push([inPod[i], inPod[j], V]); }
  if (ovl.length) { ovl.sort((p, q) => q[2] - p[2]); add('fit-overlap', 'Einbauten überlappen', 'warn', `${ovl.length} Paare`, 'keine', `Hüllquader überlappen, am meisten ${ovl.slice(0, 3).map(o => `${o[0].name} / ${o[1].name} ${fmtDe(o[2] * 1e6, 0)} cm³`).join('; ')}`); }
  if (inPod.length) { const V = inPod.reduce((s, b) => s + b.l * b.w * b.h, 0), nE = inPod.filter(b => b.est).length; add('fit-vol', gl ? 'Einbauten im Rumpf' : 'Einbauten in der Gondel', 'info', fmtDe(V / Math.max(1e-9, fu.Vol) * 100, 0) + ' %', '', `Hüllquader zusammen ${fmtDe(V * 1000, 1)} l von ${fmtDe(fu.Vol * 1000, 1)} l Rumpfvolumen${nE ? ` (${nE} Hüllen aus der Masse geschätzt: Hüllmaß in der Komponentenliste eintragen)` : ''}`); }
  // 8b) Komponenten am Flügel (|y| > 0,3 m, z. B. Fahrtmesser, Lichter): Längslage in der örtlichen Flügeltiefe und Höhe an der Flügelsehne
  // (vib.js wingCompOff). Sie wandern bei der Trimmung über den Flügel mit, nicht aber, wenn die Flügelvorderkante x_VK verschoben wird oder
  // sich V-Form, Grundriss oder Knicklage ändern. Nur Warnung (die Entwurfssuche zeigt sie im Vorschlag, ui-opt.js)
  for (const o of wingCompOff(C, g)) {
    add('wingcomp-' + o.id, `Am Flügel: ${o.name}`, 'warn', o.beyond ? `y ${fmtDe(Math.abs(o.y), 2)} m` : o.offZ ? `z ${fmtDe(o.z, 2)} m` : `x ${fmtDe(o.x, 2)} m`,
      o.beyond ? `|y| ≤ ${fmtDe(pf.b / 2, 2)} m` : o.offZ ? `${fmtDe(o.zW - o.tolZ, 2)} … ${fmtDe(o.zW + o.tolZ, 2)} m` : `${fmtDe(o.xLE, 2)} … ${fmtDe(o.xTE, 2)} m`,
      (o.beyond ? `${o.name}: außerhalb der Spannweite (y = ${fmtDe(o.y, 2)} m)`
        : o.offZ ? `${o.name}: ${cm(Math.abs(o.z - o.zW))} ${o.z < o.zW ? 'unter' : 'über'} der Flügelsehne (z = ${fmtDe(o.z, 2)} m, die Sehne liegt dort bei ${fmtDe(o.zW, 2)} m)`
        : `${o.name}: ${o.x < o.xLE ? cm(o.xLE - o.x) + ' vor der Flügelvorderkante' : cm(o.x - o.xTE) + ' hinter der Flügelendleiste'} (x = ${fmtDe(o.x, 2)} m, der Flügel reicht dort von ${fmtDe(o.xLE, 2)} bis ${fmtDe(o.xTE, 2)} m)`) + '. Lage in der Komponentenliste anpassen');
  }
  const crit = items.filter(i => i.sev === 'crit');
  return { ok: crit.length === 0, viol, items, crit, zone, pc, under, rail, cl, hx: cl.e + cl.a, Rz: cl.R + cl.r, boxes };
}
// Hüllquader der Einbauten (Länge l in x, Breite w in y, Höhe h in z; m): Komponente mit Hüllmaß box [L, B, H] in mm, sonst
// Würfel aus der Masse bei 1 g/cm³ (geschätzt); Akku mit battL/battW/battH, sonst 6S6P-Block aus 21700-Zellen (235 × 72 × 92 mm)
// mit ∛(m/3 kg) skaliert. chk: liegt in der Gondel bzw. im Rumpf (|y| ≤ 0,3 m, auf der Rumpflänge, nicht außen angebaut, keine Servos).
// Die zusätzliche Nutzlast (payloadExtra) ist nur eine gedachte Masse im Schwerpunkt der Sensorik ohne eigene Hülle: nicht prüfen
const BOX_WALL = 0.003, BOX_RHO = 1000, BATT_BOX = [0.235, 0.072, 0.092];
function compBox(c) {
  if (Array.isArray(c.box) && c.box.length === 3 && c.box.every(v => fin(v) && v > 0)) return { l: c.box[0] / 1000, w: c.box[1] / 1000, h: c.box[2] / 1000, est: false };
  const a = Math.cbrt(Math.max(0, c.m) / 1000 / BOX_RHO); return { l: a, w: a, h: a, est: true };
}
function battBox(P, m) {
  if ([P.battL, P.battW, P.battH].every(v => fin(v) && v > 0)) return { l: P.battL / 1000, w: P.battW / 1000, h: P.battH / 1000, est: false };
  const k = Math.cbrt(Math.max(0, m) / 3); return { l: BATT_BOX[0] * k, w: BATT_BOX[1] * k, h: BATT_BOX[2] * k, est: true };
}
function fitBoxes(C, g) {
  const P = C.P, fu = g.fus, out = [];
  for (const c of C.comps) if (c.on && c.m > 0 && c.id !== 'servo' && c.id !== 'payloadExtra') {
    const x = c.x ?? 0.5, y = c.y || 0;
    out.push({ key: 'comp:' + c.id, name: c.name, x, y, z: c.z || 0, ...compBox(c), ext: !!c.ext, chk: !c.ext && Math.abs(y) <= 0.3 && x >= 0 && x <= fu.L });
  }
  if (C.mass.batt > 0) out.push({ key: 'batt', name: 'Akku', x: C.bal ? C.bal.xBatt : P.xBatt, y: 0, z: P.zBatt || 0, ...battBox(P, C.mass.batt), ext: false, chk: !P.battInWing });
  // kleinster Abstand der Querschnittsecken zur Innenkontur an Anfang, Mitte und Ende des Quaders
  for (const b of out) { let m = Infinity; for (const xx of [b.x - b.l / 2, b.x, b.x + b.l / 2]) { const s = fusAt(fu, xx); m = Math.min(m, s.d / 2 - BOX_WALL - Math.hypot(Math.abs(b.y) + b.w / 2, Math.abs(b.z - s.z) + b.h / 2)); } b.margin = m; }
  return out;
}
// Überdeckungsvolumen zweier achsparalleler Quader (m³)
const boxOverlap = (a, b) => [['x', 'l'], ['y', 'w'], ['z', 'h']].reduce((V, [p, d]) => V * Math.max(0, Math.min(a[p] + a[d] / 2, b[p] + b[d] / 2) - Math.max(a[p] - a[d] / 2, b[p] - b[d] / 2)), 1);
