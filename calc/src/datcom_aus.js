/* ===================================================================
   Digital DATCOM: Auswertung der Druckausgabe (datcom.out)
   - Seiten (Vorschub "1" in Spalte 1) und Tabellen nach festen Spalten aus den FORMAT-Anweisungen von datcom.f
     (OUTPT1, INTERM, SWRITE); Zahlen rechtsbündig, Zuordnung über die rechte Kante. "NDM" (keine DATCOM-Methode),
     "NA" (nicht anwendbar), leere Felder und Überläufe (******) bleiben als Kennung erhalten, nie als 0.
   - Geprüft an den 11 Beispielfällen aus AFFDL-TR-79-3032 (calc/tests/check.cjs: alle Sollausgaben zerlegt, Tabellenwerte an den
     Beispielen 3, 5, 6 und 7; die WebAssembly-Fassung rechnet alle 11 wie die Sollausgabe).
   - dcmKennwerte: Kennwerte je Machzahl (je Radiant) für den Vergleich mit dem Rechner.
   =================================================================== */
// Kennungen für nicht berechnete Felder
const DCM_LEER = 'leer';
const DCM_NDM = 'NDM';
const DCM_NA = 'NA';
const DCM_UEBERLAUF = 'Überlauf';

// Tabellenarten: Spaltennamen und rechte Kanten (Spalte, 1-basiert, Ende des Feldes)
const DCM_TAB = {
  statisch: { kopf: /^0 ALPHA\s+CD\s+CL\s+CM\s+CN\s+CA\s+XCP/, namen: ['ALPHA', 'CD', 'CL', 'CM', 'CN', 'CA', 'XCP', 'CLA', 'CMA', 'CYB', 'CNB', 'CLB'], enden: [7, 16, 25, 35, 43, 52, 61, 74, 87, 100, 113, 126] },
  dynamisch: { kopf: /^0\s+ALPHA\s+CLQ\s+CMQ\s+CLAD\s+CMAD/, namen: ['ALPHA', 'CLQ', 'CMQ', 'CLAD', 'CMAD', 'CLP', 'CYP', 'CNP', 'CNR', 'CLR'], enden: [9, 22, 35, 49, 62, 75, 88, 101, 114, 127] },
  abwind: { kopf: /ALPHA\s+Q\/QINF\s+EPSLON\s+D\(EPSLON\)/, namen: ['ALPHA', 'QQINF', 'EPSLON', 'DEPSDA'], enden: [41, 52, 63, 76] },
  klappe: { kopf: /^0\s+DELTA\s+D\(CL\)\s+D\(CM\)\s+D\(CL MAX\)\s+D\(CD MIN\)/, namen: ['DELTA', 'DCL', 'DCM', 'DCLMAX', 'DCDMIN', 'CLAD', 'CHA', 'CHD'], enden: [11, 21, 32, 42, 55, 80, 92, 104] },
  trimm: { kopf: /^0\s+ALPHA\s+CL\s+CD\s+CM\s+DELTAT/, namen: ['ALPHA', 'CL', 'CD', 'CM', 'DELTAT', 'DCL', 'DCLMAX', 'DCDI', 'DCDMIN', 'CHA', 'CHD'], enden: [10, 19, 29, 39, 47, 56, 67, 81, 91, 104, 117] },
  rollen: { kopf: /^0\s+DELTAL\s+DELTAR\s+\(CL\)ROLL/, namen: ['DELTAL', 'DELTAR', 'CLROLL'], enden: [50, 66, 88] },
};

// Zahl aus einem DATCOM-Feld; Fortran-E-Format ohne „E“ (z. B. „1.0-30“) kommt in den Tabellen nicht vor
function dcmZahl(s) {
  const t = s.trim();
  if (!t) return { v: null, k: DCM_LEER };
  if (t === 'NDM') return { v: null, k: DCM_NDM };
  if (t === 'NA') return { v: null, k: DCM_NA };
  if (/^\*+$/.test(t)) return { v: null, k: DCM_UEBERLAUF };
  const v = Number(t);
  return Number.isFinite(v) ? { v, k: null } : { v: null, k: t };
}

// Zeile in Felder: jedes Zeichenfolge-Stück gehört zu der Spalte mit der kleinsten rechten Kante ≥ seinem Ende.
// Ohne feste Kanten (enden = null) werden die Kanten aus den Zahlen aller Zeilen der Tabelle bestimmt.
function dcmZeile(z, enden, n) {
  const felder = new Array(n).fill(''), stuecke = [...z.matchAll(/\S+/g)];
  for (const m of stuecke) {
    const ende = m.index + m[0].length;
    let i = enden.findIndex(e => e >= ende);
    if (i < 0) i = enden.length - 1;
    felder[i] = felder[i] ? felder[i] + ' ' + m[0] : m[0];
  }
  return felder;
}
function dcmKantenAusZeilen(zeilen, n) {
  // rechte Kanten der reinen Zahlen sammeln, häufigste n Kanten in aufsteigender Folge
  const h = new Map();
  for (const z of zeilen) for (const m of z.matchAll(/\S+/g)) if (/^[-+]?\d*\.?\d+(E[-+]?\d+)?$/i.test(m[0])) { const e = m.index + m[0].length; h.set(e, (h.get(e) || 0) + 1); }
  // benachbarte Kanten (±1, z. B. „-0.0405“ gegen „0.1176“ bei F-Formaten nicht nötig, aber sicher) zusammenfassen
  const k = [...h.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]).sort((a, b) => a - b);
  return k.length === n ? k : null;
}

function dcmTabelle(zeilen, art) {
  const t = DCM_TAB[art], n = t.namen.length;
  const daten = zeilen.filter(z => /^\s+[-+]?\.?\d/.test(z));
  const enden = t.enden || dcmKantenAusZeilen(daten, n);
  if (!enden) return { art, zeilen: [], fehler: 'Spalten nicht erkannt' };
  const rows = daten.map(z => {
    const f = dcmZeile(z, enden, n), r = { werte: {}, kennung: {} };
    t.namen.forEach((name, i) => { const x = dcmZahl(f[i]); r.werte[name] = x.v; if (x.k) r.kennung[name] = x.k; });
    return r;
  });
  return { art, spalten: t.namen, zeilen: rows };
}

// Flugzustand und Bezugsgrößen aus der Zeile unter dem Seitenkopf
function dcmFlugzustand(z) {
  // Felder: MACH, HÖHE, GESCHWINDIGKEIT, DRUCK, TEMPERATUR, REYNOLDS, BEZUGSFLÄCHE, LÄNGS, QUER, MOMENTENBEZUG x, z
  const f = dcmZeile(' ' + z.slice(1), [7, 18, 29, 42, 54, 69, 87, 98, 108, 118, 128], 11).map(s => dcmZahl(s).v);   // Spalte 1 ist das Vorschubzeichen
  return { mach: f[0], hoehe: f[1], v: f[2], druck: f[3], temperatur: f[4], reynolds: f[5], sref: f[6], cbar: f[7], blref: f[8], xcg: f[9], zcg: f[10] };
}

// Seite: Kopfzeilen bis zur Flugzustandstabelle, dann Tabellen und Hinweise
function dcmSeite(zeilen) {
  const s = { titel: '', konfiguration: '', fall: '', art: 'sonst', flug: null, einheitLaenge: null, ableitungJe: null, tabellen: [], hinweise: [], werte: {}, roh: zeilen };
  const kopf = [];
  let i = 1;
  for (; i < zeilen.length && i < 8; i++) {
    const z = zeilen[i];
    if (/FLIGHT CONDITIONS/.test(z)) break;
    if (z.trim()) kopf.push(z.trim());
  }
  s.titel = kopf[0] || '';
  // Art der Seite
  const T = s.titel;
  if (/CHARACTERISTICS AT ANGLE OF ATTACK AND IN SIDESLIP/.test(T)) s.art = 'statisch';
  else if (/^DYNAMIC DERIVATIVES/.test(T)) s.art = 'dynamisch';
  else if (/CHARACTERISTICS OF HIGH LIFT AND CONTROL DEVICES/.test(T)) s.art = 'steuerflaeche';
  else if (/CONFIGURATION AUXILIARY AND PARTIAL OUTPUT/.test(T)) s.art = 'teilergebnis';
  else if (/SECTION DEFINITION/.test(T)) s.art = 'profil';
  else if (/SPECIAL CONTROL METHODS/.test(T)) s.art = 'sondersteuerung';
  else if (/CONERR - INPUT ERROR CHECKING/.test(zeilen[0])) s.art = 'eingabepruefung';
  else if (/THE FOLLOWING IS A LIST OF ALL INPUT CARDS/.test(zeilen[0])) s.art = 'eingabeliste';
  else if (/END OF JOB/.test(zeilen[0])) s.art = 'ende';
  if (s.art === 'profil') s.konfiguration = T.replace(/ SECTION DEFINITION/, '');
  else { s.konfiguration = kopf[1] || ''; s.fall = kopf[2] || ''; }
  // Flugzustand: erste Zeile mit „0“ nach der Einheitenzeile
  for (let j = i; j < Math.min(zeilen.length, i + 8); j++) {
    const z = zeilen[j];
    const m = /^\s+(FT|IN| M|CM)\s+(FT|IN| M|CM)\/SEC/.exec(z);
    if (m) s.einheitLaenge = m[1].trim();
    if (/^0 ?\s*\d?\.\d{3}\s/.test(z) && s.einheitLaenge) { s.flug = dcmFlugzustand(z); i = j + 1; break; }
  }
  // Tabellen und Hinweise
  for (let j = i; j < zeilen.length; j++) {
    const z = zeilen[j];
    if (/DERIVATIVE \(PER DEGREE\)|DERIVATIVES \(PER DEGREE\)/.test(z)) s.ableitungJe = 'Grad';
    if (/DERIVATIVE \(PER RADIAN\)|DERIVATIVES \(PER RADIAN\)/.test(z)) s.ableitungJe = 'Radiant';
    const art = Object.keys(DCM_TAB).find(k => DCM_TAB[k].kopf.test(z));
    if (art) {
      const block = [];
      let k = j + 1;
      for (; k < zeilen.length; k++) {
        const y = zeilen[k];
        if (/^\s*$/.test(y) || /^0\s*$/.test(y)) { if (block.length) { const nx = zeilen[k + 1] || ''; if (!/^\s+[-+]?\.?\d/.test(nx)) break; } continue; }
        if (!/^\s+[-+]?\.?\d/.test(y)) break;
        block.push(y);
      }
      s.tabellen.push(dcmTabelle(block, art));
      j = k - 1;
      continue;
    }
    if (/\*\*\*|NOTE|WARNING/.test(z) && !/NDM PRINTED|NA PRINTED/.test(z)) s.hinweise.push(z.replace(/^[0+ ]/, '').trim());
  }
  // Querruder: Giermoment über Anstellwinkel und Ausschlagdifferenz
  if (s.art === 'steuerflaeche') {
    const k = zeilen.findIndex(z => /^0\(DELTAL-DELTAR\)=/.test(z));
    if (k >= 0) {
      const deltas = zeilen[k].replace(/^0\(DELTAL-DELTAR\)=/, '').trim().split(/\s+/).map(Number);
      const rows = [];
      for (let j = k + 1; j < zeilen.length; j++) {
        const z = zeilen[j];
        if (/^\s+[-+]?\.?\d/.test(z)) { const v = z.trim().split(/\s+/).map(Number); rows.push({ alpha: v[0], cn: v.slice(1) }); }
        else if (rows.length && /^0\s*$/.test(z)) break;
      }
      s.tabellen.push({ art: 'giermoment', deltas, zeilen: rows });
    }
    // induzierter Widerstand je Ausschlag (SYMFLP)
    const d = zeilen.findIndex(z => /^0\s+DELTA =/.test(z));
    if (d >= 0) {
      const deltas = zeilen[d].replace(/^0\s+DELTA =/, '').trim().split(/\s+/).map(Number), rows = [];
      for (let j = d + 1; j < zeilen.length; j++) {
        const z = zeilen[j];
        if (/^\s+[-+]?\.?\d/.test(z)) { const v = z.trim().split(/\s+/).map(Number); rows.push({ alpha: v[0], dcdi: v.slice(1) }); }
        else if (rows.length && !/^0\s*$/.test(z)) break;
      }
      s.tabellen.push({ art: 'induzierter_widerstand', deltas, zeilen: rows });
    }
  }
  // Profilseite: „NAME = Wert Einheit“
  if (s.art === 'profil') {
    for (const z of zeilen) {
      const m = /^[0 ]\s*(.+?)\s+=\s+([-+]?\d*\.\d+(?:E[-+]?\d+)?)/.exec(z);
      if (m) s.werte[m[1].trim()] = Number(m[2]);
      const m2 = /MACH=\s*([\d.]+)\s+LIFT-CURVE-SLOPE =\s+([-+\d.E]+)\s*\/DEG\.\s+XAC =\s+([-+\d.E]+)/.exec(z);
      if (m2) (s.werte.machAuftrieb = s.werte.machAuftrieb || []).push({ mach: Number(m2[1]), clalpha_grad: Number(m2[2]), xac: Number(m2[3]) });
    }
  }
  // Teilergebnisse: Rumpf- und Flächeneigenschaften
  if (s.art === 'teilergebnis') dcmTeilergebnis(s, zeilen);
  return s;
}

function dcmTeilergebnis(s, zeilen) {
  const zahl = t => { const v = Number(t); return Number.isFinite(v) ? v : null; };
  for (let j = 0; j < zeilen.length; j++) {
    const z = zeilen[j];
    if (/WETTED AREA\s+XCG\s+ZCG\s+BASE AREA/.test(z)) {
      const v = (zeilen[j + 1] || '').trim().split(/\s+/);
      s.werte.rumpf = { benetzt: zahl(v[0]), xcg: zahl(v[1]), zcg: zahl(v[2]), bodenflaeche: zahl(v[3]), cd0: zahl(v[4]), cdBoden: zahl(v[5]), cdReibung: zahl(v[6]), cdDruck: zahl(v[7]) };
    }
    const mx = /XCG RELATIVE TO THEORETICAL LEADING EDGE MAC=\s*([-+\d.E]+)/.exec(z);
    if (mx) s.werte.xcgBezMAC = Number(mx[1]);
    // Flächenblöcke: „0      WING“ / „HORIZONTAL TAIL“ / „VERTICAL TAIL“, darunter TOTAL THEORITICAL / TOTAL EXPOSED mit „+“-Zeile
    const mf = /^0\s+(WING|HORIZONTAL TAIL|VERTICAL TAIL|VENTRAL FIN)\s*$/.exec(z);
    if (mf) {
      const name = mf[1], eintrag = {};
      for (let k = j + 1; k < Math.min(zeilen.length, j + 12); k++) {
        const y = zeilen[k];
        const mt = /^\s+(TOTAL THEORITICAL|TOTAL THEORETICAL|TOTAL EXPOSED|INBOARD PANEL|OUTBOARD PANEL|EXPOSED INBOARD PANEL|EXPOSED OUTBOARD PANEL)/.exec(y);
        if (mt && /^\+/.test(zeilen[k + 1] || '')) {
          const v = zeilen[k + 1].slice(1).trim().split(/\s+/).map(zahl);
          eintrag[mt[1].replace('THEORITICAL', 'THEORETICAL')] = { flaeche: v[0], zuspitzung: v[1], streckung: v[2], pfeilungViertel: v[3], mac: v[4], xMac: v[5], yMac: v[6], cd0: v[7] ?? null, cf: v[8] ?? null };
          k++;
        } else if (/^0\s+(WING|HORIZONTAL TAIL|VERTICAL TAIL)/.test(y) || /^1/.test(y)) break;
      }
      (s.werte.flaechen = s.werte.flaechen || {})[name] = eintrag;
    }
    // Rumpf-Flügel-Einfluss (Zeile mit CLA-B(W)= …)
    if (/CLA-B\(W\)=/.test(z)) {
      for (const m of z.matchAll(/([A-Z/().-]+)=\s*([-+\d.E]+)/g)) (s.werte.einfluss = s.werte.einfluss || {})[m[1]] = Number(m[2]);
    }
  }
}

// Eingabeprüfung (CONERR): Fehlercodes und gemeldete Karten
function dcmEingabepruefung(zeilen) {
  const fehler = [];
  let karten = false;
  for (const z of zeilen) {
    if (/INPUT DATA CARDS/.test(z)) { karten = true; continue; }
    if (!karten) continue;
    // Fehlerzeilen stehen unter der fehlerhaften Karte, z. B. „0 *** A ***“ oder mit Markierung
    if (/\*\*\*.*(ERROR|[A-F]\b)/.test(z) || /ERROR/.test(z)) fehler.push(z.replace(/^[0 ]/, '').trim());
  }
  return fehler;
}

// Ganze Ausgabe: Seiten trennen (Vorschub „1“ in Spalte 1), Fälle zuordnen, Hinweise sammeln
function dcmParse(text) {
  const L = String(text).replace(/\r/g, '').split('\n');
  const seiten = [];
  let akt = [];
  for (const z of L) {
    if (/^1/.test(z) && akt.length) { seiten.push(akt); akt = []; }
    akt.push(z);
  }
  if (akt.length) seiten.push(akt);
  const erg = { seiten: [], warnungen: [], eingabefehler: [], abbrueche: [], einheitLaenge: null };
  for (const zs of seiten) {
    const s = dcmSeite(zs);
    if (s.art === 'eingabepruefung') erg.eingabefehler.push(...dcmEingabepruefung(zs));
    for (const z of zs) {
      // Warnungen; dazu die Meldung des Profilmoduls unter seinem Reynoldsbereich (ohne „WARNING“ im Text; Lauf „voll_rein“)
      if (/\*\*\* WARNING \*\*\*|\*\*WARNING\*\*|WARNING -|REYNOLDS NUMBER TOO LOW/.test(z)) erg.warnungen.push(z.replace(/^[0 +]/, '').trim());
      if (/INPUT DIMENSIONS ARE IN (\w+)/.test(z)) erg.einheitLaenge = /INPUT DIMENSIONS ARE IN (\w+)/.exec(z)[1];
      if (/TERMINAT(ED|ING)|FATAL|ILLEGAL|ABORT|ERROR IN|UNKNOWN NAMELIST/i.test(z) && !/ERROR CODES|ERROR CHECKING|SYNTAX ERROR$/.test(z)) erg.abbrueche.push(z.replace(/^[0 +]/, '').trim());
    }
    erg.seiten.push(s);
  }
  erg.warnungen = [...new Set(erg.warnungen)];
  erg.abbrueche = [...new Set(erg.abbrueche)];
  return erg;
}

// Hilfen für die Auswertung: Seiten einer Art und Konfiguration, Spalte über Alpha
function dcmSeiten(erg, art, konfiguration, fall) {
  return erg.seiten.filter(s => s.art === art && (!konfiguration || s.konfiguration === konfiguration) && (!fall || s.fall === fall));
}
function dcmSpalte(seite, art, name) {
  const t = seite.tabellen.find(x => x.art === art);
  if (!t) return [];
  const alphaName = t.spalten && t.spalten[0];
  return t.zeilen.map(r => ({ x: r.werte[alphaName], y: r.werte[name], kennung: r.kennung[name] || null }));
}

// ---------- Kennwerte für den Rechner ----------
// Lineare Interpolation y(x) in einer nach x sortierten Punktliste (nur endliche Werte)
function dcmInterp(pts, x) {
  const p = pts.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a, b) => a.x - b.x);
  if (!p.length) return NaN;
  if (p.length === 1) return p[0].y;
  if (x <= p[0].x) return p[0].y + (p[1].y - p[0].y) * (x - p[0].x) / (p[1].x - p[0].x);
  for (let i = 1; i < p.length; i++) if (x <= p[i].x) return p[i - 1].y + (p[i].y - p[i - 1].y) * (x - p[i - 1].x) / (p[i].x - p[i - 1].x);
  const n = p.length; return p[n - 2].y + (p[n - 1].y - p[n - 2].y) * (x - p[n - 2].x) / (p[n - 1].x - p[n - 2].x);
}
// Nullstelle von y(x) (erste Vorzeichenwechsel-Stelle, sonst lineare Verlängerung)
function dcmNullstelle(pts) {
  const p = pts.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a, b) => a.x - b.x);
  for (let i = 1; i < p.length; i++) if (p[i - 1].y === 0) return p[i - 1].x; else if (p[i - 1].y * p[i].y <= 0) return p[i - 1].x - p[i - 1].y * (p[i].x - p[i - 1].x) / (p[i].y - p[i - 1].y);
  if (p.length >= 2) return p[0].x - p[0].y * (p[1].x - p[0].x) / (p[1].y - p[0].y);
  return NaN;
}
// erster endlicher Wert einer Spalte. DATCOM druckt CYB, CNB, CLQ und CMQ nur in der ersten Zeile; CLQ und CMQ rechnet es
// beim ersten α der Tabelle (Höhenleitwerk mit seinem Auftriebsanstieg dort). CLAD und CMAD stehen in jeder Zeile, enthalten
// aber denselben Auftriebsanstieg beim ersten α – im Reiseflug gelten sie deshalb nur aus einem Lauf, dessen Tabelle dort
// beginnt (datcom.js, Lauf „daempfung“)
function dcmErster(pts) { const q = pts.find(p => Number.isFinite(p.y)); return q ? q.y : NaN; }

const DCM_GRAD = 180 / Math.PI;
// Reihenfolge: vollständigste Konfiguration zuerst
const DCM_KONF = ['WING-BODY-VERTICAL TAIL-HORIZONTAL TAIL CONFIGURATION', 'WING-BODY-HORIZONTAL TAIL CONFIGURATION', 'WING-BODY-VERTICAL TAIL CONFIGURATION', 'WING-BODY CONFIGURATION', 'WING ALONE CONFIGURATION'];

// Kennwerte je Machzahl. opt.alphaReise (Grad): Anstellwinkel, bei dem α-abhängige Ableitungen abgelesen werden.
// Alle Ableitungen werden auf „je Radiant“ umgerechnet (DATCOM druckt ohne „DERIV RAD“ je Grad).
function dcmKennwerte(erg, opt) {
  opt = opt || {};
  const aR = Number.isFinite(opt.alphaReise) ? opt.alphaReise : 2;
  const statisch = erg.seiten.filter(s => s.art === 'statisch' && s.flug);
  const machs = [...new Set(statisch.map(s => s.flug.mach))];
  const out = [];
  for (const M of machs) {
    const seitenM = statisch.filter(s => s.flug.mach === M);
    const konf = DCM_KONF.find(k => seitenM.some(s => s.konfiguration === k)) || (seitenM[0] && seitenM[0].konfiguration);
    const s = seitenM.find(x => x.konfiguration === konf);
    if (!s) continue;
    const je = s.ableitungJe === 'Radiant' ? 1 : DCM_GRAD;   // Umrechnung auf je Radiant
    const sp = n => dcmSpalte(s, 'statisch', n);
    const CL = sp('CL'), CD = sp('CD'), CM = sp('CM');
    const k = { mach: M, konfiguration: konf, flug: s.flug, quelle: { fall: s.fall }, hinweise: [...s.hinweise], fehlend: [] };
    const merke = (name, v, zusatz) => { k[name] = v; if (!Number.isFinite(v)) k.fehlend.push(name + (zusatz ? ' (' + zusatz + ')' : '')); };
    // Auftrieb: Anstieg beim Reiseflug-α (wie C_lβ, C_lp, dε/dα); bei α = 0 nur zum Vergleich
    merke('CLa', dcmInterp(sp('CLA'), aR) * je);
    k.CLa_null = dcmInterp(sp('CLA'), 0) * je;
    k.CLa_reise = k.CLa;
    k.alphaAblesung = aR;
    merke('alpha0_grad', dcmNullstelle(CL));
    merke('CL_reise', dcmInterp(CL, aR));
    const clmax = CL.filter(p => Number.isFinite(p.y)).reduce((a, p) => (p.y > a.y ? p : a), { x: NaN, y: -Infinity });
    // nur ein echtes Maximum zählt (danach fällt CL wieder); sonst reicht die α-Tabelle nicht bis zum Abriss
    const iMax = CL.findIndex(p => p === clmax), danach = CL.slice(iMax + 1).some(p => Number.isFinite(p.y) && p.y < clmax.y);
    merke('CLmax', danach ? clmax.y : NaN, danach ? '' : 'Abriss außerhalb der α-Tabelle');
    k.alphaCLmax_grad = danach ? clmax.x : NaN;
    // Widerstand: Nullwiderstand bei CL = 0, kleinster Wert, Polarenansatz CD = CD0 + K·(CL − CL_Dmin)² im linearen Bereich
    const polar = CL.map((p, i) => ({ cl: p.y, cd: CD[i] && CD[i].y, a: p.x })).filter(q => Number.isFinite(q.cl) && Number.isFinite(q.cd));
    merke('CD0', dcmInterp(polar.map(q => ({ x: q.cl, y: q.cd })), 0));
    merke('CDmin', polar.length ? Math.min(...polar.map(q => q.cd)) : NaN);
    merke('CD_reise', dcmInterp(CD, aR));
    {
      const lin = polar.filter(q => q.a >= -4 && q.a <= Math.max(aR + 4, 8) && (!Number.isFinite(k.CLmax) || q.cl <= 0.85 * k.CLmax));
      // Kleinste Quadrate für cd = c0 + c1·cl + c2·cl²
      if (lin.length >= 3) {
        let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
        for (const q of lin) { const v = [1, q.cl, q.cl * q.cl]; for (let i = 0; i < 3; i++) { b[i] += v[i] * q.cd; for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j]; } }
        const c = dcmLoese3(S, b);
        if (c && c[2] > 0) { k.polare = { c0: c[0], c1: c[1], c2: c[2], gueltigCL: [Math.min(...lin.map(q => q.cl)), Math.max(...lin.map(q => q.cl))] }; k.K = c[2]; k.CL_Dmin = -c[1] / (2 * c[2]); k.CD0_polare = c[0] - c[1] * c[1] / (4 * c[2]); }
      }
      const ld = polar.filter(q => q.cl > 0).map(q => ({ ld: q.cl / q.cd, cl: q.cl, a: q.a }));
      const best = ld.reduce((a, q) => (q.ld > a.ld ? q : a), { ld: -Infinity, cl: NaN });
      if (!Number.isFinite(best.ld)) best.ld = NaN;
      k.LDmax = best.ld; k.CL_LDmax = best.cl;
    }
    // Längsmoment und Neutralpunkt beim Reiseflug-α (Momentenbezug ist XCG/ZCG der Eingabe); bei α = 0 nur zum Vergleich
    merke('Cma', dcmInterp(sp('CMA'), aR) * je);
    k.Cma_null = dcmInterp(sp('CMA'), 0) * je;
    k.Cma_reise = k.Cma;
    merke('Cm0', dcmInterp(CL.map((p, i) => ({ x: p.y, y: CM[i] && CM[i].y })), 0));
    merke('alphaTrimm_grad', dcmNullstelle(CM));
    const cbar = s.flug.cbar, xcg = s.flug.xcg;
    k.stabilitaetsmass = -k.Cma / k.CLa;                     // (x_N − x_S)/c̄
    k.xN = Number.isFinite(xcg) && Number.isFinite(cbar) ? xcg + k.stabilitaetsmass * cbar : NaN;   // in Eingabe-Längeneinheit
    // Seitenbewegung (CYB, CNB nur beim ersten α gedruckt; CLB über α)
    merke('CYb', dcmErster(sp('CYB')) * je);
    merke('Cnb', dcmErster(sp('CNB')) * je);
    merke('Clb', dcmInterp(sp('CLB'), aR) * je);
    merke('Clb_null', dcmInterp(sp('CLB'), 0) * je);
    // Abwind am Höhenleitwerk
    const dw = s.tabellen.find(t => t.art === 'abwind') || (seitenM.find(x => x.konfiguration === 'WING-BODY-HORIZONTAL TAIL CONFIGURATION') || { tabellen: [] }).tabellen.find(t => t.art === 'abwind');
    if (dw) {
      const pts = n => dw.zeilen.map(r => ({ x: r.werte.ALPHA, y: r.werte[n] }));
      merke('dEpsDa', dcmInterp(pts('DEPSDA'), aR));
      merke('dEpsDa_null', dcmInterp(pts('DEPSDA'), 0));
      merke('qH_qinf', dcmInterp(pts('QQINF'), aR));
      merke('eps_reise_grad', dcmInterp(pts('EPSLON'), aR));
    } else k.fehlend.push('Abwind (keine Höhenleitwerk-Konfiguration)');
    // Dämpfungsableitungen (DAMP)
    const d = erg.seiten.find(x => x.art === 'dynamisch' && x.flug && x.flug.mach === M && x.konfiguration === konf);
    if (d) {
      const jd = d.ableitungJe === 'Radiant' ? 1 : DCM_GRAD;
      const dsp = n => dcmSpalte(d, 'dynamisch', n);
      merke('CLq', dcmErster(dsp('CLQ')) * jd); merke('Cmq', dcmErster(dsp('CMQ')) * jd);
      merke('CLad', dcmErster(dsp('CLAD')) * jd, dsp('CLAD')[0] && dsp('CLAD')[0].kennung); merke('Cmad', dcmErster(dsp('CMAD')) * jd, dsp('CMAD')[0] && dsp('CMAD')[0].kennung);
      for (const [n, c] of [['Clp', 'CLP'], ['CYp', 'CYP'], ['Cnp', 'CNP'], ['Cnr', 'CNR'], ['Clr', 'CLR']]) merke(n, dcmInterp(dsp(c), aR) * jd);
      // DATCOM-Hinweise, dass Werte nur Leitwerksanteile sind
      k.dynHinweise = d.hinweise.slice();
      k.nurLeitwerk = {
        CLq: d.hinweise.some(h => /CLQ, CMQ, CLAD AND CMAD ARE ONLY THE HORIZONTAL TAIL/.test(h)) || d.roh.some(z => /CLQ, CMQ, CLAD AND CMAD ARE ONLY/.test(z)),
        CLad: d.roh.some(z => /CLAD AND CMAD ARE\s*ONLY THE HORIZONTAL TAIL|CLAD AND CMAD AREONLY/.test(z)) || d.roh.some(z => /CLQ, CMQ, CLAD AND CMAD ARE ONLY/.test(z)),
        Clp: d.roh.some(z => /CLP CALCULATIONS ARE ONLY THE VERTICAL TAIL/.test(z)),
      };
      k.nurLeitwerk.Cmq = k.nurLeitwerk.CLq; k.nurLeitwerk.Cmad = k.nurLeitwerk.CLad;
    } else k.fehlend.push('Dämpfungsableitungen (DAMP nicht gerechnet)');
    out.push(k);
  }
  // Höhenruder (SYMFLP auf dem Höhenleitwerk) und Trimmung
  const ruder = erg.seiten.filter(s => s.art === 'steuerflaeche' && s.flug);
  for (const s of ruder) {
    const k = out.find(x => x.mach === s.flug.mach) || null;
    if (!k) continue;
    const kl = s.tabellen.find(t => t.art === 'klappe');
    if (kl) {
      const pts = n => kl.zeilen.map(r => ({ x: r.werte.DELTA, y: r.werte[n] }));
      // Steigung bei δ = 0 aus den beiden nächsten Ausschlägen beiderseits (zentral), sonst einseitig
      const steig = n => { const p = pts(n).filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a, b) => a.x - b.x); const neg = p.filter(q => q.x < 0).pop(), pos = p.find(q => q.x > 0), nul = p.find(q => q.x === 0) || { x: 0, y: 0 }; if (neg && pos) return (pos.y - neg.y) / (pos.x - neg.x); if (pos) return (pos.y - nul.y) / pos.x; return NaN; };
      const auf = /TAIL/.test(s.konfiguration) ? 'hoehenruder' : 'klappe';
      k[auf] = { konfiguration: s.konfiguration, CLd: steig('DCL') * DCM_GRAD, Cmd: steig('DCM') * DCM_GRAD, CHa: dcmErster(pts('CHA')) * DCM_GRAD, CHd: dcmErster(pts('CHD')) * DCM_GRAD, tabelle: kl.zeilen.map(r => r.werte), hinweise: s.hinweise };
    }
    const tr = s.tabellen.find(t => t.art === 'trimm');
    if (tr) k.trimm = { zeilen: tr.zeilen.map(r => r.werte), abgebrochen: s.hinweise.some(h => /TERMINATED/.test(h)), hinweise: s.hinweise };
    const ro = s.tabellen.find(t => t.art === 'rollen'), gi = s.tabellen.find(t => t.art === 'giermoment');
    if (ro) {
      // Rollmoment über die Ausschlagdifferenz δl − δr (Grad); kleinste Differenzen für die Steigung
      const p = ro.zeilen.map(r => ({ x: r.werte.DELTAL - r.werte.DELTAR, y: r.werte.CLROLL })).filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a, b) => a.x - b.x);
      k.querruder = { Cl_je_Differenz: p.length ? p[0].y / p[0].x * DCM_GRAD : NaN, tabelle: p };
      if (gi) {
        const aR2 = Number.isFinite(opt.alphaReise) ? opt.alphaReise : 2;
        const cn = gi.deltas.map((dd, j) => ({ x: dd, y: dcmInterp(gi.zeilen.map(r => ({ x: r.alpha, y: r.cn[j] })), aR2) }));
        k.querruder.Cn_je_Differenz = cn.length ? cn[0].y / cn[0].x * DCM_GRAD : NaN;
        k.querruder.giermoment = cn;
      }
    }
  }
  // Teilergebnisse (PART): Rumpf, Flächen, Einfluss Rumpf/Flügel – erste Machzahl
  const teil = erg.seiten.filter(s => s.art === 'teilergebnis');
  const rumpf = teil.find(s => s.werte.rumpf), fl = teil.filter(s => s.werte.flaechen);
  const profil = erg.seiten.filter(s => s.art === 'profil').map(s => ({ flaeche: s.konfiguration, werte: s.werte }));
  return { je_mach: out, rumpf: rumpf ? rumpf.werte.rumpf : null, flaechen: fl.length ? Object.assign({}, ...fl.map(s => s.werte.flaechen)) : null, profile: profil, warnungen: erg.warnungen, eingabefehler: erg.eingabefehler, abbrueche: erg.abbrueche };
}
function dcmLoese3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-15) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j < 4; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((r, i) => r[3] / r[i]);
}

