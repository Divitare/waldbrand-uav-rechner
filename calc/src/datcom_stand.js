/* ---------- Digital DATCOM: gespeichertes Ergebnis (S.dc) prüfen, Zustand, Schlüssel, Vorrang in Studien ----------
   Reine Logik ohne Oberfläche (geprüft in calc/tests/check.cjs). S.dc kommt aus dem Browser-Speicher, aus einer
   Modelldatei oder von einem Teammitglied: Aufbau und Typen prüfen, Texte kürzen, Laufnamen nur aus Kleinbuchstaben,
   Ziffern und „_“ (sie stehen in der Ansicht DATCOM in Attributen, Knopftexten und Dateinamen). Ergebnisse, die der
   Rechner selbst erzeugt hat, gehen unverändert durch (gleiche Zahlen, gleiche Rechnung). */

// Laufnamen, wie sie dcmLaeufe vergibt (z. B. voll, voll_v0, voll_rein, hoehenruder, querruder, antrieb)
const DCM_LAUF_RE = /^[a-z0-9_]{1,40}$/;
const dcmObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const dcmTxt = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const dcmTxtListe = (a, n, m) => (Array.isArray(a) ? a.filter(t => typeof t === 'string').slice(0, n).map(t => t.slice(0, m)) : []);
// Geometrie, wie sie die Ansicht DATCOM zeigt und aus der die Eingabe-Decks entstehen; fehlt ein Teil, gilt sie als nicht vorhanden
function dcmGeoPruefen(g) {
  const o = dcmObj, liste = a => Array.isArray(a) && a.length > 0;
  return o(g) && o(g.fluegel) && o(g.fluegel.trapez) && o(g.fluegel.profil) && o(g.hlw) && o(g.slw) && o(g.cg) && o(g.ref)
    && o(g.rumpf) && liste(g.rumpf.x) && liste(g.rumpf.S) && o(g.flug) && liste(g.flug.v) && Array.isArray(g.flug.mach) && Array.isArray(g.flug.re)
    && Number.isInteger(g.flug.iReise) && g.flug.iReise >= 0 && g.flug.iReise < g.flug.v.length
    && o(g.sektion) && o(g.sektion.w) && Array.isArray(g.sektion.w.clalpa) && Array.isArray(g.sektion.w.clmax);
}
// Kennwerte eines Laufs (dcmKompakt): Zahlen bleiben, wie sie sind; nur Teile, auf die der Rechner zugreift, müssen passen
function dcmKennPruefen(m) {
  if (!dcmObj(m)) return null;
  const o = { ...m };
  if (!dcmObj(o.polare) || !Array.isArray(o.polare.gueltigCL)) delete o.polare;
  o.fehlend = dcmTxtListe(o.fehlend, 40, 200); o.hinweise = dcmTxtListe(o.hinweise, 10, 400);
  if (o.dynHinweise !== undefined) o.dynHinweise = dcmTxtListe(o.dynHinweise, 6, 400);
  if (o.nurLeitwerk !== undefined && !dcmObj(o.nurLeitwerk)) delete o.nurLeitwerk;
  return o;
}
// Ein Lauf (dcmAuswerten, Feld res.laeufe): Texte gekürzt, Listen als Listen von Texten
function dcmLaufPruefen(l) {
  const o = { ...l, titel: dcmTxt(l.titel, 200), zweck: dcmTxt(l.zweck, 600), ok: !!l.ok, ms: fin(l.ms) ? l.ms : 0, exit: fin(l.exit) ? l.exit : 0,
    fehler: typeof l.fehler === 'string' ? l.fehler.slice(0, 600) : null, warnungen: dcmTxtListe(l.warnungen, 20, 400), abbrueche: dcmTxtListe(l.abbrueche, 20, 400),
    eingabefehler: dcmTxtListe(l.eingabefehler, 20, 400),
    extrap: Array.isArray(l.extrap) ? l.extrap.filter(e => dcmObj(e) && typeof e.fig === 'string').slice(0, 60).map(e => ({ ...e, fig: e.fig.slice(0, 40), sub: dcmTxt(e.sub, 20), ueber: !!e.ueber })) : [] };
  if (typeof l.laufzeit === 'string') o.laufzeit = l.laufzeit.slice(0, 600); else delete o.laufzeit;
  return o;
}
// Bezug eines Ergebnisses (res.ref) vollständig: Schwerpunkt, MAC-Vorderkante, Flügeltiefe und Spannweite endlich, Flügeltiefe
// und Spannweite positiv. Ohne ihn gilt ein Ergebnis nicht (datcom.js dcmOverride) und wird beim Laden verworfen (dcmSanitize).
// Die Fläche gehört nicht dazu: ohne sie rechnet dcmAufBezug nicht um (wie mit der Geometrie des Rechners), es stürzt nichts ab.
function dcmBezugOk(ref) { return !!ref && typeof ref === 'object' && !Array.isArray(ref) && [ref.xcg, ref.xMac, ref.cbar, ref.b].every(fin) && ref.cbar > 0 && ref.b > 0; }
// Index der Geschwindigkeit, deren Kennwerte dcmOverride nimmt: die des Reiseflugs; fehlen sie, wie bisher die der ersten
// (Lauf ohne Dämpfung) – die Ansicht DATCOM weist dann darauf hin. Dieselbe Wahl wie in dcmOverride (kv[iR] || kv[0]).
function dcmKennIndex(dc) {
  const r = dc && dc.res, kv = (r && r.kenn && r.kenn.voll) || [], iR = r && r.ref ? r.ref.iReise : 0;
  return kv[iR] ? iR : 0;
}
// S.dc aus Speicher, Datei oder Team: null, wenn kein verwendbares Ergebnis darin steckt. Ohne Bezug (Schwerpunkt, MAC,
// Flügeltiefe, Spannweite) oder ohne Liste der Läufe ist es beschädigt – jede DATCOM-Rechnung des Rechners hat beides.
// Ein Ergebnis ohne Kennwerte (alle Läufe gescheitert) bleibt erhalten und gilt als „unbrauchbar“ (dcmStatus).
function dcmSanitize(raw) {
  if (!dcmObj(raw) || !dcmObj(raw.res)) return null;
  const r = raw.res, ref = r.ref;
  if (!dcmBezugOk(ref) || !dcmObj(r.laeufe)) return null;
  const modus = raw.modus === 'catia' ? 'catia' : 'rechner';
  const laeufe = {};
  for (const [k, l] of Object.entries(r.laeufe)) if (DCM_LAUF_RE.test(k) && dcmObj(l)) laeufe[k] = dcmLaufPruefen(l);
  const kenn = {};
  if (dcmObj(r.kenn)) for (const [k, a] of Object.entries(r.kenn)) if (DCM_LAUF_RE.test(k) && Array.isArray(a)) kenn[k] = a.slice(0, 50).map(dcmKennPruefen);
  const ruder = {};
  if (dcmObj(r.ruder)) for (const [k, v] of Object.entries(r.ruder)) if (dcmObj(v)) ruder[k] = { ...v };
  if (ruder.querruder) ruder.querruder.tabelle = Array.isArray(ruder.querruder.tabelle) ? ruder.querruder.tabelle.filter(dcmObj).slice(0, 40) : [];
  let polar = null;
  if (dcmObj(r.polar) && Array.isArray(r.polar.tab)) polar = { ...r.polar, mach: Array.isArray(r.polar.mach) ? r.polar.mach : [], v: Array.isArray(r.polar.v) ? r.polar.v : [], tab: r.polar.tab.slice(0, 50).map(t => (Array.isArray(t) ? t.filter(Array.isArray).slice(0, 200) : null)) };
  const iR = Number.isInteger(ref.iReise) && ref.iReise >= 0 ? ref.iReise : 0;
  const res = { ...r, modus, laeufe, kenn, ruder, polar, ref: { ...ref, iReise: iR, v: Array.isArray(ref.v) ? ref.v : [], mach: Array.isArray(ref.mach) ? ref.mach : [] } };
  if (r.aufbau !== undefined) res.aufbau = Array.isArray(r.aufbau) ? r.aufbau.filter(dcmObj).slice(0, 40) : [];
  const use = {}; for (const k of Object.keys(DCM_USE_STD)) if (dcmObj(raw.use) && (raw.use[k] === 'd' || raw.use[k] === 'f')) use[k] = raw.use[k];
  const d = raw.datei;
  const datei = dcmObj(d) ? { name: dcmTxt(d.name, 200), groesse: fin(d.groesse) && d.groesse >= 0 ? d.groesse : 0, schema: dcmTxt(d.schema, 80), datum: dcmTxt(d.datum, 40), einheit: dcmTxt(d.einheit, 20) } : null;
  const rollen = Array.isArray(raw.rollen) ? raw.rollen.filter(dcmObj).slice(0, 500).map(t => ({ name: dcmTxt(t.name, 200), rolle: /^[a-z_]{1,20}$/.test(t.rolle) ? t.rolle : 'other' })) : null;
  const geo = dcmGeoPruefen(raw.geo) ? { ...raw.geo, hinweise: dcmTxtListe(raw.geo.hinweise, 40, 600) } : null;
  return { v: 1, modus, datei, rollen, geo, res, use, on: !!raw.on, fp: dcmTxt(raw.fp, 4000), rev: fin(Number(raw.rev)) ? Number(raw.rev) : 0, at: dcmTxt(raw.at, 40) };
}

// Neues Ergebnis einer Rechnung (ui-datcom.js dcRechnen). Der Fingerabdruck kommt aus den Eingaben beim Start (P0): Ändert
// sich während der Rechnung eine Eingabe, gilt das Ergebnis danach als veraltet, statt fremden Eingaben zugeordnet zu werden.
// alt: S.dc beim Start, jetzt: S.dc am Ende. null (Ergebnis verwerfen), wenn inzwischen der ganze Stand ersetzt wurde
// (e.ersetzt: Vorlage, Modelldatei, Teammodell – das Ergebnis gehörte zum Stand davor) oder ein anderes Ergebnis ankam
// (Datei, Teammitglied): das bleibt stehen. Aus- und Einschalten oder die Wahl der Quelle ändern die Rechnung nicht (at gleich).
function dcmNeuesErgebnis(alt, jetzt, e) {
  if (e.ersetzt || (jetzt && (!alt || jetzt.at !== alt.at))) return null;
  return { v: 1, modus: e.modus, datei: e.datei || null, rollen: e.rollen || null, geo: JSON.parse(JSON.stringify(e.geo)), res: e.res,
    use: (jetzt && jetzt.use) || {}, on: true, fp: dcmFingerabdruck(e.P0, e.modus), rev: ((jetzt && jetzt.rev) || 0) + 1, at: e.at };
}

// Zustand des gespeicherten Ergebnisses: 'leer' (keins), 'aus' (ausgeschaltet), 'unbrauchbar' (ohne verwertbare Kennwerte des
// Komplettflugzeugs, z. B. alle Läufe „voll…“ gescheitert, oder ohne vollständigen Bezug), 'veraltet' (Eingaben, die in die
// Rechnung eingingen, haben sich seither geändert), 'aktiv' (die Werte haben Vorrang vor den Formeln)
function dcmStatus(dc, P) {
  if (!dc || !dc.res) return 'leer';
  if (!dc.on) return 'aus';
  const ov = dcmOverride(dc);
  if (!ov) return 'unbrauchbar';
  return dcmGilt(ov, P) ? 'aktiv' : 'veraltet';
}

// Schlüssel eines Ergebnisses für zwischengespeicherte Ansichten (ui-views.js keyOf): Rechnung (Zeitpunkt, Modus,
// Fingerabdruck, Prüfsumme von Ergebnis und Geometrie), Schalter und Wahl der Quelle. Die Laufnummer rev allein reicht nicht:
// Sie beginnt in jeder Sitzung und nach „Ergebnis löschen“ wieder bei 1, und eine Datei oder ein Teammodell kann ein anderes
// Ergebnis mit derselben Nummer bringen. Die Prüfsumme wird je Ergebnis-Objekt einmal gebildet.
const DCM_SUMME = new WeakMap();
// Prüfsumme eines Textes: zwei 32-Bit-Streuwerte (FNV-1a mit zwei Faktoren) und die Länge
function dcmPruefsumme(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
  return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36) + '.' + s.length.toString(36);
}
function dcmSchluessel(dc) {
  if (!dc) return 0;
  let h = '';
  if (dc.res && typeof dc.res === 'object') {
    h = DCM_SUMME.get(dc.res);
    if (h === undefined) { h = dcmPruefsumme(JSON.stringify(dc.res) + '|' + JSON.stringify(dc.geo || null)); DCM_SUMME.set(dc.res, h); }
  }
  return [dc.rev, dc.on, dc.use, dc.at, dc.modus, dc.fp, h];
}

// Eingaben, die in irgendeine DATCOM-Rechnung eingehen (Modus Rechner; der CATIA-Modus nimmt eine Teilmenge davon)
const DCM_FP_ALLE = [...new Set([...DCM_FP_FLUG, ...DCM_FP_LW, ...DCM_FP_FL])];
// Vorrang für eine Studie, die die Eingaben keys verändert: nur, wenn keine davon in eine DATCOM-Rechnung eingeht (dann passt
// der Fingerabdruck für alle Varianten, buildCase prüft ihn trotzdem). Sonst rechnen alle Varianten mit den Formeln – auch
// die aktuelle Wahl, damit alle Unterschiede auf demselben Rechenweg entstehen; im CATIA-Modus ebenso, obwohl dessen
// Fingerabdruck die Flügelmaße nicht enthält (das Ergebnis gehört zum Flügel aus CATIA, nicht zu einem geänderten).
// Ergebnisse mit ebenen Modulen (Modulbelag im Fingerabdruck, dcmFingerabdruck): auch der Modulbelag zählt dazu, z. B. rechnet die Studie
// Zellfläche (solarMode 'area': ohne Facetten) dann mit den Formeln; frühere Ergebnisse ohne ihn wie bisher (Schlussprüfung 2, V1).
// Ohne Liste der Größen: kein Vorrang.
function dcmVorrangFuer(ov, keys) {
  const rel = ov && /(^|;)solarMode=/.test(ov.fp || '') ? [...DCM_FP_ALLE, ...DCM_FP_MODULE] : DCM_FP_ALLE;
  return ov && Array.isArray(keys) && !keys.some(k => rel.includes(k)) ? ov : null;
}

// Auftriebsbeiwert des Reiseflugs im Bezug der DATCOM-Rechnung (Fläche S_D = geo.ref.S): Bei diesem C_L liest der Rechner
// DATCOMs Beiwerte ab (aReise in dcmAuswerten). Bei CATIA-Geometrie weicht S_D von der Fläche des Rechners ab; mit der
// Fläche des Rechners läge α um ≈ c_A·(1 − S/S_D)/C_Lα daneben.
function dcmClReise(C, geo) {
  const S = geo && geo.ref && fin(geo.ref.S) && geo.ref.S > 0 ? geo.ref.S : C.pf.S;
  return C.m * G / (0.5 * C.rho * C.P.v ** 2 * S);
}
