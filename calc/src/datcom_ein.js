/* ===================================================================
   Digital DATCOM: Eingabedatei (for005.dat) schreiben
   - 80 Spalten; Namelisten " $NAME ... $" (Spalte 1 leer), Werte mit Komma, jede Zahl mit Dezimalpunkt
     (DATCOM liest auch Anzahlen wie NX als REAL). Steuerkarten (DIM, DAMP, BUILD …) beginnen in Spalte 1.
   - Eine Zahl wird nie über zwei Zeilen geteilt; Fortsetzungszeilen beginnen mit Leerzeichen.
   =================================================================== */
const DCM_SPALTEN = 72;   // höchstens 80 erlaubt; 72 lässt Platz und entspricht den Beispielen im Handbuch

// Zahl als DATCOM-Text: immer mit Punkt, höchstens 7 gültige Stellen, Exponent nur für sehr kleine/große Werte
function dcmZahlText(v) {
  if (typeof v === 'boolean') return v ? '.TRUE.' : '.FALSE.';
  if (!Number.isFinite(v)) throw new Error('DATCOM-Eingabe: keine endliche Zahl (' + v + ')');
  if (v === 0) return '0.0';
  const a = Math.abs(v);
  let s;
  if (a >= 1e-3 && a < 1e7) {
    s = Number(v.toPrecision(7)).toString();
    if (/e/i.test(s)) s = v.toExponential(5).toUpperCase();
  } else s = v.toExponential(5).toUpperCase().replace('E+', 'E+');
  if (!/[.E]/.test(s)) s += '.0';
  else if (/E/.test(s) && !/\./.test(s.split('E')[0])) s = s.replace('E', '.0E');
  return s;
}

// Eine Nameliste: felder = [[NAME, Wert], ...]; Wert: Zahl, true/false oder Feld von Zahlen (→ NAME(1)=a,b,c)
function dcmNamelist(name, felder) {
  const teile = [];
  for (const [n, w] of felder) {
    if (w == null) continue;
    if (Array.isArray(w)) {
      if (!w.length) continue;
      const werte = w.map(dcmZahlText);
      teile.push({ kopf: n + '(1)=', werte });
    } else teile.push({ kopf: n + '=', werte: [dcmZahlText(w)] });
  }
  if (!teile.length) return [];
  const zeilen = [];
  let z = ' $' + name;
  const einzug = '   ';
  teile.forEach((t, ti) => {
    t.werte.forEach((w, wi) => {
      const letzt = ti === teile.length - 1 && wi === t.werte.length - 1;
      const stueck = (wi === 0 ? t.kopf : '') + w + (letzt ? '$' : ',');
      const trenn = wi === 0 ? ' ' : '';
      if ((z + trenn + stueck).length > DCM_SPALTEN) { zeilen.push(z); z = einzug + stueck; }
      else z += trenn + stueck;
    });
  });
  zeilen.push(z);
  return zeilen;
}

// Ganze Eingabe aus Fällen: fall = { kopfKarten: ['DIM M', ...], namelists: [[name, felder], ...], karten: ['NACA-W-4-0012', ...],
// steuerKarten: ['BUILD', 'DAMP', 'PART', 'TRIM'], caseid: 'TEXT', save: false }
function dcmDeck(faelle) {
  const L = [];
  faelle.forEach((f, i) => {
    for (const k of f.kopfKarten || []) L.push(k);
    for (const [name, felder] of f.namelists || []) L.push(...dcmNamelist(name, felder));
    for (const k of f.karten || []) L.push(k);
    for (const k of f.steuerKarten || []) L.push(k);
    if (f.caseid) L.push('CASEID ' + String(f.caseid).toUpperCase().replace(/[^ -~]/g, '?').slice(0, 72));
    if (f.save) L.push('SAVE');
    L.push('NEXT CASE');
    void i;
  });
  for (const z of L) if (z.length > 80) throw new Error('DATCOM-Eingabe: Zeile länger als 80 Zeichen: ' + z);
  // nur druckbares ASCII: Tabulator, BOM oder Umlaute führen in DATCOM zu „ILLEGAL CONTROL CARD“ bzw. Namelist-Fehlern
  for (const z of L) if (/[^\x20-\x7E]/.test(z)) throw new Error('DATCOM-Eingabe: nur druckbare ASCII-Zeichen erlaubt: ' + z);
  return L.join('\n') + '\n';
}

