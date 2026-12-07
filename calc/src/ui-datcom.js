/* ---------- Digital DATCOM: CATIA-Modell (STEP) einlesen, DATCOM rechnen, vergleichen und übernehmen ----------
   Schwere Arbeit (STEP zerlegen, Flächen abtasten, DATCOM als WebAssembly) läuft in einem Hintergrundprozess
   (Web Worker aus dem Rechenkern-Text, wie die Entwurfssuche). Gespeichert wird nur das kompakte Ergebnis in S.dc
   (Datei-Angaben, Bauteilrollen, Geometrie, Kennwerte, Wahl der Quelle) – nie die STEP-Datei selbst. */
const DC = { w: null, url: null, wasm: null, busy: false, teile: null, info: null, ext: null, laeufe: null, msg: '', msgZu: null, wId: 0, wait: new Map(), noWorker: false, mod: null };
// Quellenmarke: kurze Bezeichnung mit Erklärung im Tooltip. Nur eigene Schlüssel: q kommt auch aus Datei oder Team, „constructor“
// oder „toString“ gäben sonst eine Marke aus dem Objekt-Prototyp (Schlussprüfung 2, N21)
const SRC_CLS = { c: 'src-c', r: 'src-r', i: 'src-i', f: 'src-f', a: 'src-a', d: 'src-d', p: 'src-p' };
function srcTag(k, alt) { if (!Object.prototype.hasOwnProperty.call(DCM_QUELLEN, k)) return ''; return `<span class="src ${SRC_CLS[k]}" title="${esc('Quelle: ' + DCM_QUELLEN[k] + (alt ? ' · ' + alt : ''))}">${esc(DCM_QUELLEN[k])}</span>`; }
// Quellenmarke für einen Wert, der aus DATCOM oder aus der Formel kommen kann (nur wenn DATCOM-Werte aktiv sind); hat der Rechner den
// DATCOM-Wert als unplausibel verworfen (dcmVorrangPruefen, dcmDaempfungPruefen), sagt es der Tooltip der Marke „Formel“
function srcOf(C, obj, key, d = 4) {
  if (!C || !C.ov) return '';
  const s = obj && obj.src && obj.src[key], alt = obj && obj.alt && obj.alt[key];
  if (s === 'd') return srcTag('d', fin(alt) ? 'Formel des Rechners: ' + nf(alt, d) : '');
  const n = { xnp: 'xN', deda: 'dEpsDa' }[key] || key, ver = [...(C.ov.verworfen || []), ...((obj && obj.dcVerworfen) || [])].some(v => v.gruppe.includes(n));
  return srcTag('f', ver ? 'DATCOM-Wert nicht plausibel und nicht verwendet (Einzelheiten in der Ansicht DATCOM)' : '');
}
// Übersteuerung für die Hauptrechnung (computeBase); null ohne gültiges, eingeschaltetes Ergebnis
function dcOv() { return S && S.dc ? dcmOverride(S.dc) : null; }
// Zustand des gespeicherten Ergebnisses: 'leer' | 'aus' | 'unbrauchbar' | 'veraltet' | 'aktiv' (datcom_stand.js dcmStatus),
// dazu 'fehler': passt, aber die Hauptrechnung scheiterte damit und lief ohne DATCOM (recompute, R.dcFehler)
function dcStatus() {
  const st = dcmStatus(S.dc, S.params);
  return st === 'aktiv' && R && R.dcFehler ? 'fehler' : st;
}
// Ergebnis aus Speicher, Datei oder Team prüfen (Aufbau, Typen, Laufnamen, Textlängen)
function sanitizeDc(raw) { return dcmSanitize(raw); }
// Übersteuerung für eine Studie, die die Eingaben keys verändert (null, wenn eine davon in die DATCOM-Rechnung eingeht; [] für
// denselben Entwurf wie die Hauptrechnung). Lief die Hauptrechnung ohne DATCOM, weil sie damit scheiterte (R.dcFehler), auch hier
function dcOvFuer(keys) { return R && R.dcFehler ? null : dcmVorrangFuer(dcOv(), keys); }
// Hinweis für Studien und Entwurfssuche, die ohne DATCOM-Vorrang rechnen, solange die Hauptrechnung (C) DATCOM nutzt
function dcOhne(C) { return C && C.ov ? ' Ohne DATCOM-Vorrang: Hier rechnen alle Varianten mit den Formeln des Rechners (auch die aktuelle Wahl), die Hauptrechnung nutzt Digital DATCOM.' : ''; }

/* ---------- Hintergrundprozess ---------- */
function dcWorker() {
  if (DC.w) return DC.w;
  if (!DC.url) DC.url = URL.createObjectURL(new Blob([$('#uav-model').textContent + '\n;dcmWorkerMain();\n'], { type: 'text/javascript' }));
  const w = new Worker(DC.url);
  w.onmessage = e => {
    const m = e.data;
    if (m.type === 'progress') { dcProg(m.p, m.text); return; }
    const cb = DC.wait.get(m.id); if (!cb) return;
    DC.wait.delete(m.id); clearTimeout(cb.t);
    if (m.type === 'error') cb.reject(new Error(m.msg)); else cb.resolve(m);
  };
  w.onerror = e => { e.preventDefault(); dcReset(e.message || 'Fehler im Hintergrundprozess'); };
  DC.w = w; return w;
}
// Hintergrundprozess beenden (Abbruch, Zeitüberschreitung): offene Aufträge mit Fehler beenden, Zustand des Prozesses verwerfen
function dcReset(msg) {
  for (const cb of DC.wait.values()) { clearTimeout(cb.t); cb.reject(new Error(msg)); }
  DC.wait.clear(); if (DC.w) { try { DC.w.terminate(); } catch (e) { /* ignorieren */ } } DC.w = null; DC.mod = null;
}
function dcCall(type, data, ms, transfer) {
  if (DC.noWorker) return dcLokal(type, data);
  return new Promise((resolve, reject) => {
    const id = ++DC.wId;
    let w; try { w = dcWorker(); } catch (e) { DC.noWorker = true; dcLokal(type, data).then(resolve, reject); return; }
    const t = setTimeout(() => dcReset(`Zeitüberschreitung (${Math.round(ms / 1000)} s) – Rechnung abgebrochen`), ms || 120000);
    DC.wait.set(id, { resolve, reject, t });
    w.postMessage({ type, id, ...data }, transfer || []);
  });
}
// Ohne Web Worker (z. B. gesperrte blob:-URLs): dieselben Funktionen auf der Seite, mit Pausen zum Zeichnen
async function dcLokal(type, data) {
  await new Promise(r => setTimeout(r, 20));
  if (type === 'init') { DC.mod = await WebAssembly.compile(data.wasm); return { type: 'ok' }; }
  // auf der Seite asynchron instanziieren (Chrome erlaubt synchrones Instanziieren großer Module nur im Worker)
  if (type === 'rechnen') { const r = await datcomRunAsync(DC.mod, data.deck, DCM_LAUF_GRENZEN); return { type: 'ergebnis', out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap, stderr: String(r.stderr || '').slice(-2000) }; }
  if (type === 'step') { const r = dcmStepLesen(DatcomLauf.bytesZuText(new Uint8Array(data.buf)), data.name); DC.stepLokal = r.modell; return { type: 'teile', teile: r.teile, info: r.info }; }
  if (type === 'extrahieren') return { type: 'geometrie', ext: dcmStepGeometrie(DC.stepLokal, data.rollen) };
  throw new Error('unbekannter Auftrag ' + type);
}
// DATCOM als WebAssembly: in der Einzelseite eingebettet (Base64, gzip), auf der Worker-Seite als eigene Datei
async function dcWasmBytes() {
  if (DC.wasm) return DC.wasm;
  const el = document.getElementById('d-datcom');
  let buf;
  if (el) {
    const o = JSON.parse(el.textContent), bin = atob(o.d), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    buf = o.gz ? await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : u.buffer;
  } else {
    const r = await fetch('datcom.wasm'); if (!r.ok) throw new Error('datcom.wasm nicht gefunden (HTTP ' + r.status + ')');
    buf = await r.arrayBuffer();
  }
  if (typeof WebAssembly === 'undefined' || !WebAssembly.validate(buf)) throw new Error('Dieser Browser kann DATCOM (WebAssembly) nicht ausführen. Alle Werte bleiben beim Rechner.');
  return (DC.wasm = buf);
}
// Meldung unter den Knöpfen (DC.msg). zuErgebnis: Sie beschreibt das gespeicherte Ergebnis (fertig gerechnet, gelöscht) und gilt nur,
// solange es und sein Zustand gleich bleiben (DC.msgZu: Zeitpunkt der Rechnung, an/aus, Status). Ändert es sich von außen (Teammitglied,
// Modelldatei, Vorlage, eigene Eingabe), zeigt die Ansicht sie nicht mehr – sonst stünde „… jetzt im Rechner aktiv“ neben „veraltet“
// (Schlussprüfung 2, N4). Andere Meldungen (Lesen, Ausmessen, Fehler) bleiben bis zur nächsten.
const dcMsgZustand = () => (S && S.dc ? `${S.dc.at || ''}|${S.dc.on !== false}|${dcmStatus(S.dc, S.params)}` : 'leer');
function dcProg(p, text, zuErgebnis) {
  const el = $('#dc-prog'); if (el) { el.hidden = !(p > 0 && p < 1); el.firstElementChild.style.width = Math.round(clamp(p, 0, 1) * 100) + '%'; }
  if (text != null) { DC.msg = text; DC.msgZu = zuErgebnis ? dcMsgZustand() : null; const m = $('#dc-msg'); if (m) m.textContent = text; }
}

/* ---------- STEP-Datei ---------- */
async function dcDatei(file) {
  if (!file || DC.busy) return;
  if (file.size > 200e6) { dcProg(0, 'Datei zu groß (über 200 MB).'); return; }
  // Teileliste der vorigen Datei sofort weg (ihre Zeilen passten sonst schon zu den Teilen der neuen Datei); die Datei selbst
  // bleibt nur als Verweis, um sie nach einem Neustart des Hintergrundprozesses noch einmal zu senden (dcStepNeu)
  DC.teile = null; DC.ext = null; DC.info = null; DC.datei = file; DC.stpIn = null;
  DC.busy = true; dcButtons(); dcRenderTeile(); dcProg(0.02, `Lese ${file.name} …`);
  try {
    const t0 = performance.now(), buf = await file.arrayBuffer();
    const r = await dcCall('step', { buf, name: file.name }, 240000, [buf]);
    DC.stpIn = DC.w;                                                      // dieser Hintergrundprozess hält jetzt das Modell
    DC.teile = r.teile; DC.info = { ...r.info, name: file.name, groesse: file.size };
    DC.ext = null;
    // unvollständige Datei oder ohne Flächen: nicht ausmessen (Meldung in der Dateizeile)
    const stop = dcmStepMeldungen(DC.info, null).find(x => x.abbruch);
    if (stop) { DC.teile = null; DC.info.ms = 0; dcProg(0, stop.text); }
    else {
      dcProg(0.5, `${r.teile.length} Bauteile erkannt. Messe die Geometrie aus …`);
      await dcAusmessen();
      DC.info.ms = performance.now() - t0;                                // Lesen und Ausmessen zusammen
    }
  } catch (e) { console.error(e); dcProg(0, 'Fehler beim Lesen: ' + e.message); }
  DC.busy = false; dcButtons(); renderView(true);
}
// STEP-Datei noch einmal an den Hintergrundprozess senden: nach einem Neustart (Zeitüberschreitung, Fehler) ist das zerlegte
// Modell dort weg. Die Datei wird neu gelesen; hat sie andere Teile als die Tabelle, gilt sie als neu geladen.
async function dcStepNeu() {
  const file = DC.datei;
  if (!file) throw new Error('Das CATIA-Modell ist nach dem Neustart des Hintergrundprozesses nicht mehr geladen – bitte die STEP-Datei neu laden.');
  dcProg(0.3, 'Hintergrundprozess wurde neu gestartet – lese die STEP-Datei noch einmal …');
  let buf;
  try { buf = await file.arrayBuffer(); } catch (e) { throw new Error('Die STEP-Datei lässt sich nicht mehr lesen – bitte neu laden.'); }
  const r = await dcCall('step', { buf, name: file.name }, 240000, [buf]);
  DC.stpIn = DC.w;
  if (!DC.teile || r.teile.length !== DC.teile.length || r.teile.some((t, i) => t.key !== DC.teile[i].key || t.name !== DC.teile[i].name)) {
    DC.teile = r.teile; DC.info = { ...r.info, name: file.name, groesse: file.size }; DC.ext = null;
    throw new Error('Die STEP-Datei hat sich seit dem Laden geändert – Teile neu eingelesen; Rollen prüfen, dann „Geometrie neu ausmessen“.');
  }
}
async function dcAusmessen() {
  if (!DC.teile) return;
  const rollen = DC.teile.map(t => t.rolle);
  if (DC.noWorker ? !DC.stepLokal : (!DC.w || DC.stpIn !== DC.w)) await dcStepNeu();
  const r = await dcCall('extrahieren', { rollen }, 240000);
  // Geometrie nur übernehmen, wenn sie zu den Rollen in der Tabelle passt (sonst wurde eine Rolle während des Ausmessens geändert)
  if (!dcmStepPasst(r.ext, DC.teile)) { DC.ext = null; dcProg(0, 'Rolle während des Ausmessens geändert – „Geometrie neu ausmessen“.'); return; }
  DC.ext = r.ext;
  const w = r.ext && r.ext.fluegel ? r.ext.fluegel : null;
  dcProg(1, w ? `Geometrie ausgemessen: Spannweite ${nf(w.b, 2)} m, Fläche ${nf(w.S, 3)} m². Jetzt „DATCOM mit CATIA-Geometrie“ rechnen.` : 'Geometrie ausgemessen, aber kein Flügel gefunden – Rollen der Bauteile prüfen.');
}

/* ---------- DATCOM rechnen ---------- */
async function dcRechnen(modus) {
  if (DC.busy) return;
  DC.busy = true; dcButtons();
  try {
    // Stand beim Start festhalten: Geometrie, Fingerabdruck, Datei und Rollen gehören zu diesen Eingaben, auch wenn sich während
    // der Rechnung eine Eingabe ändert (selbst getippt oder von einem Teammitglied) – dann gilt das Ergebnis danach als veraltet
    const S0 = S, P0 = { ...S.params }, dc0 = S.dc;
    const datei = modus === 'catia' && DC.info ? { name: DC.info.name, groesse: DC.info.groesse, schema: DC.info.schema || '', datum: DC.info.datum || '', einheit: DC.info.einheit || '' } : null;
    const rollen = modus === 'catia' && DC.teile ? DC.teile.map(t => ({ name: t.name, rolle: t.rolle })) : null;
    // Formeln ohne DATCOM: Geometrie, Schwerpunkt und Reiseflug des jetzigen Entwurfs
    const C0 = buildCase(P0, S.comps);
    let geo;
    if (modus === 'catia') { if (!DC.ext) throw new Error('Erst eine STEP-Datei laden.'); geo = dcmGeoStep(DC.ext, C0); }
    else geo = dcmGeoRechner(C0);
    const laeufe = dcmLaeufe(geo);
    dcProg(0.04, 'Lade DATCOM …');
    const wasm = await dcWasmBytes();
    await dcCall('init', { wasm: wasm.slice(0) }, 60000);
    const outs = [];
    for (let i = 0; i < laeufe.length; i++) {
      const l = laeufe[i];
      dcProg(0.08 + 0.9 * i / laeufe.length, `DATCOM rechnet: ${l.titel} (${i + 1} von ${laeufe.length}) …`);
      try { const r = await dcCall('rechnen', { deck: l.deck }, 30000); outs.push({ ...l, out: r.out, ms: r.ms, exitCode: r.exitCode, trap: r.trap, stderr: r.stderr }); }
      catch (e) { outs.push({ ...l, fehler: e.message }); if (!DC.w && !DC.noWorker) await dcCall('init', { wasm: wasm.slice(0) }, 60000); }
      // zweiter Durchgang, sobald „voll“ gerechnet ist: Nickdämpfung mit einer α-Tabelle ab dem Reiseflug-α (dcmLaeufeNach)
      if (l.key === 'voll') { try { laeufe.push(...dcmLaeufeNach(geo, outs, C0)); } catch (e) { console.error(e); } }
    }
    // Reiseflug im DATCOM-α: Auftrieb des Reiseflugs im Bezug der DATCOM-Rechnung (bei CATIA-Geometrie deren Fläche)
    const clReise = dcmClReise(C0, geo);
    const at = new Date().toISOString();
    const res = dcmAuswerten(geo, outs, { clReise, at });
    const okN = Object.values(res.laeufe).filter(l => l.ok).length;
    // Fingerabdruck der Eingaben beim Start; wurde der Stand inzwischen ersetzt oder kam ein anderes Ergebnis an, wird das neue
    // Ergebnis verworfen (gewollt, kein Fehler: die Meldung steht ohne „Fehler:“)
    const neu = dcmNeuesErgebnis(dc0, S.dc, { modus, P0, datei, rollen, geo, res, at, ersetzt: S !== S0 });
    if (!neu) throw Object.assign(new Error(S !== S0 ? 'Während der Rechnung wurde der Stand ersetzt (Vorlage, Modelldatei oder Teammodell): Das Ergebnis gehört zum Stand davor und wird verworfen – bei Bedarf neu rechnen.'
      : 'Während der Rechnung kam ein anderes DATCOM-Ergebnis an (Datei oder Teammitglied). Es bleibt stehen, dieses Ergebnis wird verworfen – bei Bedarf neu rechnen.'), { verworfen: true });
    S.dc = neu;
    DC.laeufe = outs; DC.laeufeAt = at;
    // Meldung nach dem Zustand: aktiv (fehlt nur der Reiseflug-Lauf, mit Hinweis), veraltet (Eingabe während der Rechnung
    // geändert) oder unbrauchbar (keine Kennwerte des Komplettflugzeugs)
    const st = dcmStatus(S.dc, S.params), iK = dcmKennIndex(S.dc);
    dcProg(1, `${okN} von ${outs.length} Rechenläufen fertig (${nf(outs.reduce((a, l) => a + (l.ms || 0), 0) / 1000, 1)} s). ` + (st === 'aktiv' ? 'Die Werte von Digital DATCOM sind jetzt im Rechner aktiv.'
      + (iK !== res.ref.iReise ? ` Der Lauf „voll“ (Reiseflug) lieferte aber keine Kennwerte: verwendet werden die Werte bei ${nf(res.ref.v[iK], 1)} m/s, ohne Dämpfungsbeiwerte.` : '')
      : st === 'veraltet' ? 'Eingaben haben sich während der Rechnung geändert: Das Ergebnis gilt für den Stand beim Start und wird nicht verwendet – bitte neu rechnen.'
        : 'Die Läufe des Komplettflugzeugs lieferten keine verwertbaren Kennwerte: Alle Werte bleiben bei den Formeln des Rechners.'), true);
    invalidateAll(); schedule(true);
  } catch (e) { if (!e.verworfen) console.error(e); dcProg(0, (e.verworfen ? '' : 'Fehler: ') + e.message); }
  DC.busy = false; dcButtons(); renderView(true);
}
function dcButtons() {
  const b = $('#dc-run'), r = $('#dc-run-r'); if (!b) return;
  b.disabled = DC.busy || !DC.ext; r.disabled = DC.busy;
  b.title = DC.ext ? '' : 'Erst eine STEP-Datei laden';
  const on = $('#dc-on'); if (on) { on.checked = !!(S.dc && S.dc.on); on.disabled = !(S.dc && S.dc.res); }
  // Rollen und „Geometrie neu ausmessen“ gesperrt, solange gelesen, ausgemessen oder gerechnet wird
  document.querySelectorAll('#tbl-dc-teile select').forEach(s => { s.disabled = DC.busy; });
  const ex = $('#dc-extract'); if (ex) ex.disabled = DC.busy;
}
function dcDownload(text, name) {
  const blob = new Blob([text], { type: 'text/plain' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/* ---------- Anzeige ---------- */
const DC_ROLLEN = [['wing', 'Flügel'], ['fuselage', 'Rumpf (Körper)'], ['htail', 'Höhenleitwerk'], ['vtail', 'Seitenleitwerk'], ['other', 'nicht für DATCOM']];
function dcDev(a, b) { return fin(a) && fin(b) && Math.abs(b) > 1e-12 ? a / b - 1 : NaN; }
// Abweichung als Differenz: Winkel in Grad (gut bis 0,25°, mittel bis 0,75°), Längen in mm (gut bis 5 mm, mittel bis 20 mm)
function dcAbsCell(d, unit) {
  if (!fin(d)) return '<td class="n muted">–</td>';
  const grad = unit === '°', a = Math.abs(d), k = grad ? (a <= 0.25 ? 'good' : a <= 0.75 ? 'warn' : 'crit') : (a <= 0.005 ? 'good' : a <= 0.02 ? 'warn' : 'crit');
  return `<td class="n ${k}">${grad ? nfs(d, 2) + '°' : nfs(d * 1000, 0) + ' mm'}</td>`;
}
function dcDevCell(d, gut = 0.1, mittel = 0.25) { return fin(d) ? `<td class="n ${Math.abs(d) <= gut ? 'good' : Math.abs(d) <= mittel ? 'warn' : 'crit'}">${nfs(d * 100, 0)} %</td>` : '<td class="n muted">–</td>'; }
RENDER.datcom = (R) => {
  const st = dcStatus(), d = S.dc, res = d && d.res;
  $('#dc-legende').innerHTML = Object.keys(DCM_QUELLEN).map(k => `<div style="margin:3px 0">${srcTag(k)} ${esc({ c: 'aus der STEP-Datei ausgemessen', r: 'aus den Eingaben berechnete Geometrie', i: 'direkte Eingabe', f: 'Formel des Rechners', a: 'Annahme (begründet im Text)', d: 'Ergebnis eines DATCOM-Laufs', p: 'Profilpolare des Rechners (NeuralFoil/XFoil) als DATCOM-Eingabe' }[k])}</div>`).join('');
  // Meldung zum Ergebnis nur, solange Ergebnis und Zustand dazu passen (dcProg); „aktiv“, aber die Hauptrechnung scheiterte damit: nicht
  $('#dc-msg').textContent = DC.busy || DC.msgZu == null || (DC.msgZu === dcMsgZustand() && st !== 'fehler') ? DC.msg : '';
  $('#dc-run-note').textContent = st === 'veraltet' ? 'Eingaben haben sich seit der DATCOM-Rechnung geändert: Ergebnis wird nicht verwendet, bitte neu rechnen.'
    : st === 'unbrauchbar' ? 'Das Ergebnis hat keine verwertbaren Kennwerte des Komplettflugzeugs: Es wird nicht verwendet, bitte neu rechnen.' : '';
  dcButtons();
  // Dateiangaben (stammt das gespeicherte DATCOM-Ergebnis aus einer anderen Datei, steht sie dabei); Meldungen des STEP-Lesers
  const fi = DC.info || (d && d.datei), dd = d && d.res && d.modus === 'catia' && d.datei;
  const andere = DC.info && dd && (dd.name !== DC.info.name || dd.groesse !== DC.info.groesse) ? ` · gespeichertes DATCOM-Ergebnis aus ${esc(dd.name || '–')}` : '';
  const stm = DC.info ? dcmStepMeldungen(DC.info, DC.ext) : [];
  $('#dc-datei').innerHTML = (fi ? `${esc(fi.name || '')}${fi.groesse ? ` · ${nf(fi.groesse / 1e6, 1)} MB` : ''}${fi.schema ? ` · ${esc(fi.schema)}` : ''}${fi.einheit ? ` · Längen in ${esc(fi.einheit)}` : ''}${fi.ms ? ` · gelesen und ausgemessen in ${nf(fi.ms / 1000, 1)} s` : ''}${andere}` : '') +
    (stm.length ? `<div class="flags" style="margin-top:6px">${stm.map(x => pill(x.art, x.text)).join('')}</div>` : '');
  // Kopf und Merker
  const flags = [];
  if (st === 'leer') flags.push(pill('info', 'Noch kein DATCOM-Ergebnis. STEP-Datei laden und rechnen, oder mit der Geometrie des Rechners rechnen.'));
  if (st === 'aktiv') flags.push(pill('good', `Digital DATCOM aktiv (${d.modus === 'catia' ? 'CATIA-Geometrie' : 'Geometrie des Rechners'}, gerechnet ${fmtDatum(d.at)})`));
  if (st === 'aus') flags.push(pill('info', 'DATCOM-Ergebnis vorhanden, aber ausgeschaltet: alle Werte kommen aus den Formeln des Rechners.'));
  if (st === 'veraltet') flags.push(pill('warn', 'DATCOM-Ergebnis veraltet: Eingaben, die in die Rechnung eingingen, haben sich geändert. Werte werden nicht verwendet.'));
  if (st === 'unbrauchbar') flags.push(pill('crit', 'DATCOM-Ergebnis ohne verwertbare Kennwerte des Komplettflugzeugs (Lauf „voll“ gescheitert oder Ergebnis unvollständig): alle Werte kommen aus den Formeln des Rechners. Bitte neu rechnen.'));
  if (st === 'fehler') flags.push(pill('crit', `Mit diesem DATCOM-Ergebnis scheiterte die Rechnung (${R.dcFehler}): alle Werte kommen aus den Formeln des Rechners. „DATCOM-Ergebnis löschen“ und neu rechnen.`));
  // Kennwerte des Reiseflugs fehlen: wie bisher die der ersten Geschwindigkeit, aber nicht still (dcmOverride, dcmKennIndex)
  const iK = st === 'aktiv' ? dcmKennIndex(d) : null;
  if (iK != null && res.ref && iK !== res.ref.iReise) flags.push(pill('warn', `Der Lauf „voll“ (Reiseflug) lieferte keine Kennwerte: verwendet werden die Werte bei ${nf(res.ref.v[iK], 1)} m/s, ohne Dämpfungsbeiwerte (die bleiben bei den Formeln). Bitte neu rechnen.`));
  // DATCOM-Werte, die die Hauptrechnung als unplausibel verwirft (dcmVorrangPruefen, dcmAbleitungen): nicht nur im Vergleich unten nennen
  if (st === 'aktiv' && R && R.C && R.C.ov) {
    const N = { Pfeilung: 'alles aus DATCOMs Auftriebskurve des Flügels (Pfeilung zu groß)', CLa: 'C_Lα, Neutralpunkt und Abwind', xN: 'C_Lα, Neutralpunkt und Abwind', dEpsDa: 'C_Lα, Neutralpunkt und Abwind', CLmax: 'c_A,max', Clp: 'Rolldämpfung', Cmq: 'Nickdämpfung', Cnr: 'Gierdämpfung' };
    const vs = [...(R.C.ov.verworfen || []), ...(R.C.ov.use.deriv === 'd' ? cached('dc:abl', () => derivatives(R.C)).dcVerworfen || [] : [])].map(v => N[v.n] || v.n);
    if (vs.length) flags.push(pill('warn', `DATCOM-Werte nicht plausibel und nicht verwendet, dort gelten die Formeln des Rechners: ${[...new Set(vs)].join('; ')} (Einzelheiten im Vergleich mit dem Rechner).`));
  }
  if (res) {
    const L = Object.entries(res.laeufe || {}), bad = L.filter(([, l]) => !l.ok);
    if (bad.length) flags.push(pill('crit', `${bad.length} von ${L.length} Läufen ohne Ergebnis: ${bad.map(([k]) => k).join(', ')}`));
    const ef = L.reduce((a, [, l]) => a + (l.eingabefehler || []).length, 0), lz = L.filter(([, l]) => l.exit);
    // Extrapolationen: verschiedene Handbuch-Bilder über alle Läufe, nach Bereichen (welche Beiwerte betroffen sind)
    const figs = new Set(); for (const [, l] of L) for (const e of l.extrap || []) if (e && e.fig) figs.add(e.fig);
    const ber = [...new Set([...figs].map(dcmBereich))];
    if (ef) flags.push(pill('crit', `DATCOM meldet ${ef} Eingabefehler (Einzelheiten unten)`));
    if (lz.length) flags.push(pill('crit', `${lz.length} Lauf/Läufe mit Laufzeitfehler: ${lz.map(([k]) => k).join(', ')} (Einzelheiten unten)`));
    if (figs.size) flags.push(pill('warn', `DATCOM lag bei ${figs.size} Diagrammen seines Handbuchs außerhalb des Tabellenbereichs und hat dort extrapoliert – betroffen: ${ber.join('; ')} (Einzelheiten unten)`));
    // DATCOMs Profilmodul unter seinem Reynoldsbereich: gerechnet wird es nur im Vergleichslauf „voll_rein“ (sonst gehen die Profilpolaren an DATCOM)
    const rey = L.filter(([, l]) => (l.warnungen || []).some(w => /REYNOLDS NUMBER TOO LOW/i.test(w))).map(([k]) => k);
    if (rey.length) flags.push(rey.every(k => k === 'voll_rein') ? pill('info', 'Vergleichslauf „voll_rein“: DATCOMs Profilmodul liegt unter Re 2,7·10⁵ außerhalb seines Bereichs (DATCOM rechnet dort mit 2,7·10⁵). Deshalb gehen die Profilwerte aus den Polaren des Rechners an DATCOM; der Lauf dient nur dem Vergleich.')
      : pill('warn', `Profilmodul: Reynoldszahl unter 2,7·10⁵ (außerhalb des DATCOM-Bereichs) in den Läufen ${rey.join(', ')}`));
    // Profil-c_lα an DATCOM begrenzt wie in den Formeln (datcom.js dcmSektion, klemme): auch bei verlässlicher Polare, z. B. AtlantikSolar
    // (MH 139F, 7,97/rad bei Konfidenz 1,00; Folge von DK1). Das Feld kann aus Datei oder Team kommen: nur geprüfte Zahlen zeigen
    const kl = d.geo && dcmObj(d.geo.sektion) && dcmObj(d.geo.sektion.klemme) ? d.geo.sektion.klemme : null;
    const klT = kl ? [['w', 'Flügel'], ['h', 'Höhenleitwerk'], ['v', 'Seitenleitwerk']].filter(([k]) => dcmObj(kl[k]) && fin(kl[k].polare) && fin(kl[k].an))
      .map(([k, n]) => `${n} ${nf(kl[k].polare, 2)} → ${nf(kl[k].an, 2)}/rad${fin(kl[k].konf) ? ` (Konfidenz der Polare ${nf(kl[k].konf, 2)})` : ''}`) : [];
    const lim = g => g.map(v => nf(v, 1)).join('…');
    if (klT.length) flags.push(pill('info', `Profilsteigung c_lα für DATCOM begrenzt wie in den Formeln (Flügel ${lim(FOIL_SLOPE_LIM.wing)}, Leitwerke ${lim(FOIL_SLOPE_LIM.tail)} je rad): ${klT.join('; ')}. Die Grenze gilt auch bei verlässlicher Polare; DATCOM rechnet dann mit der Grenze.`));
  }
  $('#dc-sub').textContent = 'USAF Stability and Control Digital DATCOM (AFFDL-TR-79-3032, PDAS-Fassung) als WebAssembly im Browser: rechnet aus der Geometrie Auftrieb, Momente, Stabilitäts- und Dämpfungsbeiwerte, Abwind und Ruderwirkung.';
  // Teile der Ansicht einzeln: ein beschädigter Teil des Ergebnisses verdeckt nicht den Rest
  for (const [fn, id, name] of [[dcRenderTeile, '#dc-p-teile', 'Bauteiltabelle'], [() => dcRenderGeo(R), '#dc-p-geo', 'Geometrie'], [() => dcRenderVergleich(R), '#dc-p-cmp', 'Vergleich mit dem Rechner'], [dcRenderLaeufe, '#dc-p-laeufe', 'Rechenläufe']]) {
    try { fn(); } catch (e) { console.error(e); $(id).hidden = true; flags.push(pill('crit', `${name}: Anzeige nicht möglich (${e.message}) – Ergebnis beschädigt? „DATCOM-Ergebnis löschen“ und neu rechnen.`)); }
  }
  $('#dc-flags').innerHTML = flags.join('');
};
function fmtDatum(iso) { if (!iso) return '–'; const t = new Date(iso); return isNaN(t) ? '–' : t.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function dcRenderTeile() {
  const p = $('#dc-p-teile'); p.hidden = !DC.teile;
  if (!DC.teile) return;
  const n = c => DC.teile.filter(t => t.rolle === c).length;
  $('#dc-teile-sub').textContent = `${DC.teile.length} Bauteile; Vorschlag nach Namen und Lage: ${n('wing')} Flügel, ${n('fuselage')} Rumpf, ${n('htail')} Höhenleitwerk, ${n('vtail')} Seitenleitwerk. Rolle bei Bedarf ändern, dann „Geometrie neu ausmessen“.`;
  // Abmessungen: Hüllquader der abgetasteten Flächen (stpBodyBoxes); „ca.“, wo ein Körper nicht abgetastet werden konnte
  $('#tbl-dc-teile').innerHTML = `<thead><tr><th>Bauteil</th><th>Beschreibung</th><th class="n">Länge × Breite × Höhe (m)</th><th class="n">Flächen</th><th>Rolle für DATCOM</th></tr></thead><tbody>` +
    DC.teile.map((t, i) => { const b = t.bbox || []; const dims = b.length === 6 ? `${t.bboxCa ? 'ca. ' : ''}${nf(b[3] - b[0], 3)} × ${nf(b[4] - b[1], 3)} × ${nf(b[5] - b[2], 3)}` : '–';
      return `<tr><td>${esc(t.name)}</td><td class="small">${esc((t.beschreibung || '').slice(0, 120))}</td><td class="n"${t.bboxCa ? ' title="ungefähr: aus den Kantenecken, ein Körper ließ sich nicht abtasten"' : ''}>${dims}</td><td class="n">${nf(t.flaechen || 0, 0)}</td><td><select data-dcp="${i}"${DC.busy ? ' disabled' : ''} aria-label="Rolle von ${esc(t.name)}">${DC_ROLLEN.map(([k, l]) => `<option value="${k}"${t.rolle === k ? ' selected' : ''}>${l}</option>`).join('')}</select></td></tr>`; }).join('') + '</tbody>';
}
// Geometrie-Tabelle: was an DATCOM geht, mit Quelle; im CATIA-Modus Vergleich mit dem Rechner
function dcRenderGeo(R) {
  const d = S.dc, geo = d && d.geo, p = $('#dc-p-geo');
  p.hidden = !geo; if (!geo) return;
  // Vergleich mit dem Rechner ohne DATCOM-Vorrang (so ging die Geometrie an DATCOM; mit Vorrang verschieben sich z. B.
  // Trimmung und, bei „Flügel verschieben“, die Flügellage)
  const C = dcFormelWerte(R).C0, pf = C.pf, tg = C.tail, g = C.bal.g, cat = geo.modus === 'catia';
  const w = geo.fluegel, h = geo.hlw, v = geo.slw, b = geo.rumpf;
  const rows = [];
  // abs: Abweichung als Differenz (Winkel in Grad, Lagen in mm) statt in Prozent
  const add = (grp, l, sym, val, unit, dg, q, calc, txt, abs) => rows.push({ grp, l, sym, val, unit, dg, q, calc, txt, abs });
  // Rumpf im Rechner wie an DATCOM übergeben: Gondel, bei einem Leitwerksträger bis zum Leitwerksfuß
  const mitTraeger = C.cfg.nBoom === 1 && !g.fus.glider && g.xTail > g.fus.L + 0.05, lR = mitTraeger ? g.xTail : g.fus.L;
  const npx = C.np || C.bal.np, ihR = npx && C.lvl && fin(npx.at) && fin(npx.aw) ? (C.lvl.CLh / npx.at + npx.deda * C.lvl.CL / npx.aw) * RAD : NaN;
  add('Flügel', 'Spannweite', 'BLREF', w.b, 'm', 3, w.q, pf.b);
  add('Flügel', 'Fläche', 'SREF', w.S, 'm²', 4, w.q, pf.S);
  add('Flügel', 'Mittlere Flügeltiefe (MAC)', 'CBARR', w.mac, 'm', 4, w.q, pf.mac);
  add('Flügel', 'Wurzeltiefe (echter Flügel)', 'CHRDR', w.cr, 'm', 4, w.q, pf.cr);
  add('Flügel', 'Spitzentiefe', 'CHRDTP', w.ct, 'm', 4, w.q, pf.ct);
  if (w.typ === 'knick') add('Flügel', 'Knick bei y', '', w.yKnick, 'm', 3, w.q, pf.type === 'rect_taper' ? pf.e * pf.b / 2 : NaN, null, true);
  add('Flügel', 'Gleichwertiges Trapez: Wurzel / Spitze', 'CHRDR/CHRDTP', w.trapez.cr, 'm', 4, 'a', NaN, `${nf(w.trapez.cr, 4)} / ${nf(w.trapez.ct, 4)}`);
  add('Flügel', 'V-Form innen / außen', 'DHDADI/DHDADO', w.va, '°', 2, w.q, C.P.dihedral, `${nf(w.vi, 2)} / ${nf(w.va, 2)}`, true);
  add('Flügel', 'Verwindung (Spitze gegen Wurzel)', 'TWISTA', w.twist, '°', 2, w.q, -(C.P.washout || 0), null, true);
  add('Flügel', 'Einstellwinkel der Wurzel', 'ALIW', w.iw, '°', 3, w.q, cadIncidence(C), null, true);
  add('Flügel', 'Vorderkante der Wurzel x', 'XW', w.xLE0, 'm', 4, w.q, g.xLE0, null, true);
  add('Flügel', 'Profildicke', 'TOVC', w.profil.tc, '', 4, w.q, (C.foil0 || C.foil).t);
  add('Rumpf', mitTraeger ? 'Länge mit Leitwerksträger' : 'Länge', 'X(NX)', b.x[b.x.length - 1] - b.x[0], 'm', 3, b.q, cat ? lR : NaN);
  add('Rumpf', 'Größte Querschnittsfläche', 'S', Math.max(...b.S), 'm²', 5, b.q, g.fus.Smax);
  add('Rumpf', 'Stationen', 'NX', b.x.length, '', 0, b.q, NaN);
  add('Höhenleitwerk', 'Fläche', '', 2 * h.s * (h.cr + h.ct) / 2, 'm²', 4, h.q, tg.Sh);
  add('Höhenleitwerk', 'Vorderkante x / Höhe z', 'XH/ZH', h.xLE0, 'm', 3, h.q, g.xhLE, `${nf(h.xLE0, 3)} / ${nf(h.zLE0, 3)}`, true);
  add('Höhenleitwerk', cat ? 'Einstellwinkel (Rechner: zum Trimmen nötig)' : 'Einstellwinkel (zum Trimmen nötig)', 'ALIH', h.ih, '°', 2, h.q, cat ? ihR : NaN, null, true);
  add('Seitenleitwerk', 'Fläche', '', v.s * (v.cr + v.ct) / 2, 'm²', 4, v.q, tg.Sv);
  add('Seitenleitwerk', 'Wurzel / Spitze', 'CHRDR/CHRDTP', v.cr, 'm', 3, v.q, NaN, `${nf(v.cr, 3)} / ${nf(v.ct, 3)}`);
  add('Schwerpunkt', 'Lage x / z (Momentenbezug)', 'XCG/ZCG', geo.cg.x, 'm', 4, geo.cg.q || 'f', NaN, `${nf(geo.cg.x, 4)} / ${nf(geo.cg.z, 4)}`);
  add('Flug', 'Fahrt (Reise)', 'MACH', geo.flug.v[geo.flug.iReise], 'm/s', 1, 'i', C.P.v);
  add('Flug', 'Machzahlen', 'MACH(1…)', NaN, '', 0, 'i', NaN, geo.flug.mach.map(m => nf(m, 4)).join(' · '));
  add('Flug', 'Reynoldszahl je Meter', 'RNNUB', NaN, '1/m', 0, 'i', NaN, geo.flug.re.map(r => nf(r / 1e6, 2) + ' Mio.').join(' · '));
  add('Profil', 'Auftriebsanstieg je Grad (Reise)', 'CLALPA', geo.sektion.w.clalpa[geo.flug.iReise], '1/°', 4, 'p', NaN);
  add('Profil', 'c_a,max (Reise)', 'CLMAX', geo.sektion.w.clmax[geo.flug.iReise], '', 3, 'p', NaN);
  let grp = '';
  $('#tbl-dc-geo').innerHTML = `<thead><tr><th>Größe</th><th>DATCOM</th><th class="n">an DATCOM</th><th>Quelle</th><th class="n">Rechner</th><th class="n">Abweichung</th></tr></thead><tbody>` +
    rows.map(r => { const head = r.grp !== grp ? `<tr><td colspan="6" class="small muted" style="padding-top:8px;font-weight:600">${esc(r.grp)}</td></tr>` : ''; grp = r.grp;
      const vtxt = typeof r.dg === 'number' && fin(r.val) && !r.txt ? nf(r.val, r.dg) + (r.unit ? ' ' + r.unit : '') : (r.txt || '–');
      const dev = !(cat || r.q === 'a') ? '<td class="n muted">–</td>' : r.abs ? dcAbsCell(r.val - r.calc, r.unit) : dcDevCell(dcDev(r.val, r.calc), 0.02, 0.06);
      return head + `<tr><td>${esc(r.l)}</td><td class="small mono">${esc(r.sym || '')}</td><td class="n">${vtxt}</td><td>${srcTag(r.q)}</td><td class="n">${fin(r.calc) ? nf(r.calc, r.dg) + (r.unit ? ' ' + r.unit : '') : '–'}</td>${dev}</tr>`; }).join('') + '</tbody>';
  $('#dc-geo-sub').textContent = cat ? 'Flügel und Rumpf aus dem CATIA-Modell ausgemessen; was dort fehlt (z. B. das Leitwerk), kommt aus dem Rechner. Die Abweichung zeigt, wie gut das Rechner-Modell zum CATIA-Modell passt.' : 'Alle Maße aus den Eingaben des Rechners (gleiche Geometrie wie im CAD-Export).';
  $('#dc-geo-notes').innerHTML = (geo.hinweise || []).map(t => `<li>${esc(t)}</li>`).join('');
}
// Vergleich Rechner (Formeln, ohne DATCOM) gegen DATCOM, beide um denselben Schwerpunkt; Auswahl der Quelle je Gruppe
function dcFormelWerte(R) {
  return cached('dc:formel', () => {
    const C0 = buildCase(S.params, S.comps), fd = flightDynamics(C0), cs = controlSurfaces(C0, fd, { lite: true }), st = dcmFormelStarr(C0);
    const pc = powerCurve(C0), q = 0.5 * C0.rho * C0.P.v ** 2;
    return { C0, d: st.d, cs, pc, np: C0.np, npOff: st.np, CDreise: C0.lvl.Dtot / (q * C0.pf.S), clReise: C0.m * G / (q * C0.pf.S) };
  }, 'dcf');
}
// Dämpfungsableitungen, die DATCOM unplausibel liefert: wie in der Hauptrechnung (dcmAbleitungen), wenn sie DATCOM nutzt;
// sonst mit den Werten des Vergleichs geprüft (DATCOM und Formel um denselben Schwerpunkt)
function dcVerworfen(R, u, fd) {
  if (R && R.C && R.C.ov && R.C.ov.use.deriv === 'd') return cached('dc:abl', () => derivatives(R.C)).dcVerworfen || [];
  return dcmDaempfungPruefen(u, fd);
}
// Längsbeiwerte und c_A,max, die DATCOM unplausibel liefert (dcmVorrangPruefen): wie in der Hauptrechnung, wenn dort DATCOM gilt;
// sonst mit den Werten des Vergleichs geprüft (k, ref nach dcmAufBezug; npR Formel starr ohne Antrieb, hR deren Neutralpunkt zur MAC)
function dcLaengsVerworfen(R, k, ref, C0, npR, hR) {
  if (R && R.C && R.C.ov) return R.C.ov.verworfen || [];
  return dcmLaengsPruefen(dcmLaengsWerte(k, ref, C0.pf), { CLa: npR.CLa, h: hR, deda: npR.deda, clmax: C0.clmaxRef });
}
function dcRenderVergleich(R) {
  const d = S.dc, res0 = d && d.res, p = $('#dc-p-cmp');
  const kv = res0 && res0.kenn && res0.kenn.voll, iR = res0 && res0.ref ? res0.ref.iReise : 0, k0 = kv && (kv[iR] || kv[0]);
  p.hidden = !k0; if (!k0) return;
  const F = dcFormelWerte(R), C0 = F.C0, cbar = C0.pf.mac, xcg = C0.bal.xcg, use = dcmWahl(d.use, res0.v);
  // DATCOM-Beiwerte auf die Bezugsgrößen des Rechners (bei CATIA-Geometrie: andere S, c̄, b) und den Schwerpunkt der
  // Formelrechnung umrechnen (fairer Vergleich); Schwerpunkt und Neutralpunkt als Abstand zur MAC-Vorderkante
  const B = dcmAufBezug({ k: k0, ref: res0.ref, ruder: res0.ruder || {}, polar: res0.polar }, C0.pf), k = B.k;
  const res = { ...res0, ref: B.ref, ruder: B.ruder, polar: B.polar };
  // ohne C_nβ, C_Yβ aus DATCOM (Lauf „gondel“ gescheitert) rechnet C_nr mit der Formel starr um, wie in der Hauptrechnung; C_Yr immer
  const dxS = (xcg - C0.bal.g.xmac) - (res.ref.xcg - res.ref.xMac), u = dcmUmBezug({ ...k }, dxS, res.ref.cbar, res.ref.b, { Cnb: F.d.Cnb, CYb: F.d.CYb, CYr: F.d.CYr });
  const hD = (k.xN - res.ref.xMac) / res.ref.cbar;
  const npR = F.npOff;
  const hR = (npR.xnp - C0.bal.g.xmac) / cbar;
  const eD = res.ruder && res.ruder.hoehenruder, qD = res.ruder && res.ruder.querruder;
  const calc = {
    CLa: npR.CLa, xN: hR * 100, sm: (npR.xnp - xcg) / cbar * 100, deda: npR.deda,
    Cmq: F.d.Cmq, CLq: F.d.CLq, Cmad: F.d.Cmad, CYb: F.d.CYb, Cnb: F.d.Cnb, Clb: F.d.Clb, Clp: F.d.Clp, Cnp: F.d.Cnp, Cnr: F.d.Cnr, Clr: F.d.Clr,
    // Höhenruder starr und ohne Strahl wie DATCOM (früher stand hier die Formel mit nachgiebigem Träger und Strahl)
    Cmd: F.cs.elev ? F.cs.elev.CmDeStarr : NaN, ClDa: F.cs.ail ? F.cs.ail.ClDa : NaN, CnDa: F.cs.ail ? F.cs.ail.CnDa : NaN,
    CHd: F.cs.elev && !F.cs.elev.all ? F.cs.elev.h.Cd : NaN, CHa: F.cs.elev && !F.cs.elev.all ? F.cs.elev.h.Ca : NaN,
    CD0: NaN, CDreise: F.CDreise, CLmax: C0.CLmaxW
  };
  const dq = qD && fin(qD.Cl_je_Differenz) ? { ClDa: -2 * qD.Cl_je_Differenz, CnDa: fin(qD.Cn_je_Differenz) ? -2 * qD.Cn_je_Differenz : NaN } : {};
  const dc = {
    CLa: k.CLa, xN: hD * 100, sm: (C0.bal.g.xmac + hD * cbar - xcg) / cbar * 100, deda: k.dEpsDa,
    Cmq: u.Cmq, CLq: u.CLq, Cmad: u.Cmad, CYb: u.CYb, Cnb: u.Cnb, Clb: u.Clb, Clp: u.Clp, Cnp: u.Cnp, Cnr: u.Cnr, Clr: u.Clr,
    Cmd: eD && fin(eD.Cmd) ? eD.Cmd + eD.CLd * dxS / res.ref.cbar : NaN, ClDa: dq.ClDa, CnDa: dq.CnDa, CHd: eD ? eD.CHd : NaN, CHa: eD ? eD.CHa : NaN,
    CD0: k.CD0, CDreise: dcmInterp((res.polar && res.polar.tab[iR] || []).filter(r => fin(r[1]) && fin(r[2])).map(r => ({ x: r[1], y: r[2] })), F.clReise), CLmax: k.CLmax
  };
  // Hinweise, wo DATCOM selbst nur Teilwerte ausgibt
  const nl = k.nurLeitwerk || {}, hin = {};
  if (nl.CLad || nl.Cmad) hin.Cmad = 'DATCOM gibt C_mα̇ bei Trapezflügeln nur als Anteil des Höhenleitwerks aus';
  if (nl.CLq || nl.Cmq) hin.Cmq = hin.CLq = 'nur Anteil des Höhenleitwerks (Grenze der Flügelmethode bei β·A)';
  hin.CD0 = 'Rechner: kein getrennter Nullwiderstand (Widerstand wird je Flugzustand getrimmt gerechnet)';
  hin.CDreise = 'DATCOM rechnet die Reibung voll turbulent; laut Handbuch nicht für Flugleistungen gedacht';
  hin.CLmax = 'DATCOM-Diagramm für c_a,max beginnt bei Re 3·10⁶ (unser Flügel: ≈ 2·10⁵)';
  hin.Cmd = 'beide starr und ohne Propellerstrahl; nachgiebigen Träger und Strahl rechnet der Rechner in beiden Fällen dazu';
  hin.CHd = 'Rechner: Profiltheorie dünner Profile (eher zu hoch, gemessen meist 50–70 % davon); DATCOM mit Korrekturen für Endleistenwinkel und Grenzschicht, bei unseren Reynoldszahlen außerhalb seines Bereichs. Bestimmt das Servomoment des Höhenruders (Ansicht Ruder), unabhängig von der Wahl für die Ruderwirkung; Vorgabe Rechner, damit der Servo konservativ ausgelegt bleibt';
  // Werte aus den Zusatzläufen „daempfung“ und „gondel“; Dämpfungsableitungen, die DATCOM unplausibel liefert (dcmAbleitungen)
  const zus = (n, t) => { hin[n] = hin[n] ? hin[n] + '; ' + t : t; };
  if (fin(k.alphaDaempfung)) for (const n of ['CLq', 'Cmq', 'Cmad']) zus(n, `beim Reiseflug-α ${nf(k.alphaDaempfung, 2)}° gerechnet (Lauf „daempfung“)`);
  if (k.seite) for (const n of ['CYb', 'Cnb', 'Clb', 'Cnr', 'Clr']) if (fin(k.seite[n])) zus(n, 'Seitenleitwerksanteil mit der Höhe des Höhenleitwerks über dem Flossenfuß (Lauf „seite“)');
  // C_lr fehlt (NDM), C_nr nicht: bei Vorwärtspfeilung hat DATCOM keine Methode (dcmAuswerten, Hinweis unten)
  if (!fin(k.Clr) && fin(k.Cnr)) zus('Clr', `DATCOM ohne Wert (NDM${d.geo && d.geo.fluegel && d.geo.fluegel.tanL < 0 ? ', keine Methode für Vorwärtspfeilung' : ''}) – im Rechner gilt die Formel`);
  if (k.CnbRumpf) for (const n of fin(k.CnbRumpf.gondelY) ? ['CYb', 'Cnb'] : ['Cnb']) zus(n, 'Rumpfanteil mit der Gondel ohne Leitwerksträger (Lauf „gondel“)');
  else if (!fin(k.Cnb) && fin(k.Cnb_traeger)) for (const [n, x] of [['Cnb', k.Cnb_traeger], ['CYb', k.CYb_traeger]]) if (fin(x)) zus(n, k.rueckfall ? `Lauf „voll“ ohne Kennwerte: Wert der ersten Geschwindigkeit mit Gondel und Träger als einem Körper ${nf(x, 4)}, nicht verwendet` : `Lauf „gondel“ fehlt: aus „voll“ mit Gondel und Träger als einem Körper ${nf(x, 4)}, nicht verwendet`);
  const ver = dcVerworfen(R, u, F.d), NAME = { Clp: 'C_lp', Cnp: 'C_np', CYp: 'C_Yp', Cmq: 'C_mq', CLq: 'C_Lq', CLad: 'C_Lα̇', Cmad: 'C_mα̇', Cnr: 'C_nr', Clr: 'C_lr' };
  for (const v of ver) for (const n of v.gruppe) zus(n, `nicht verwendet: ${NAME[v.n]} aus DATCOM ${v.grund} – im Rechner gilt die Formel`);
  // Längsbeiwerte, c_A,max und bei starker Pfeilung alles aus DATCOMs Auftriebskurve (dcmVorrangPruefen); Zeilen der Tabelle je Wert
  const verL = dcLaengsVerworfen(R, k, res.ref, C0, npR, hR), NAME_L = { CLa: 'C_Lα', xN: 'Neutralpunkt', dEpsDa: 'dε/dα', CLmax: 'c_A,max' };
  const ZEILE = { CLa: ['CLa'], xN: ['xN', 'sm'], dEpsDa: ['deda'], CLq: ['CLq'], Cmq: ['Cmq'], Cmad: ['Cmad'], CLmax: ['CLmax'], polar: ['CD0', 'CDreise'], Clp: ['Clp'], Cnp: ['Cnp'] };
  for (const v of verL) for (const n of new Set(v.gruppe.flatMap(g => ZEILE[g] || []))) zus(n, `nicht verwendet: ${v.n === 'Pfeilung' ? '' : NAME_L[v.n] + ' aus DATCOM '}${v.grund} – im Rechner gilt die Formel`);
  const sel = (g) => `<select data-dcu="${g}" aria-label="Quelle wählen"><option value="d"${use[g] === 'd' ? ' selected' : ''}>DATCOM</option><option value="f"${use[g] === 'f' ? ' selected' : ''}>Rechner</option></select>`;
  const seen = new Set();
  $('#tbl-dc-cmp').innerHTML = `<thead><tr><th>Größe</th><th class="n">Rechner (Formel)</th><th class="n">Digital DATCOM</th><th class="n">Abweichung</th><th>verwendet</th></tr></thead><tbody>` +
    DCM_VERGLEICH.map(e => {
      const a = calc[e.k], b = dc[e.k], first = !seen.has(e.use); seen.add(e.use);
      const fmt = x => (fin(x) ? nf(x, e.d) + (e.u ? ' ' + e.u : '') : '–');
      const cell = first ? `<td>${sel(e.use)}</td>` : '<td class="small muted">wie oben</td>';
      return `<tr><td>${esc(e.l)}${hin[e.k] ? `<br><span class="small muted">${esc(hin[e.k])}</span>` : ''}</td><td class="n">${fmt(a)}</td><td class="n">${fmt(b)}${fin(b) ? '' : `<br><span class="small muted">${k.fehlend && k.fehlend.length ? 'nicht berechnet' : ''}</span>`}</td>${dcDevCell(dcDev(b, a))}${cell}</tr>`;
    }).join('') + '</tbody>' +
    `<caption>Beide Seiten um denselben Schwerpunkt (x = ${nf(xcg * 1000, 0)} mm), starr und ohne Antrieb (DATCOM rechnet so)${res.ref.datcom ? `; DATCOM-Beiwerte von der CATIA-Bezugsfläche ${nf(res.ref.datcom.S, 3)} m² auf die des Rechners (${nf(res.ref.S, 3)} m²) umgerechnet` : ''}. Rechner-Werte ohne DATCOM-Vorrang. Ableitungen je Radiant, Neutralpunkt in % der mittleren Flügeltiefe. „verwendet“ gilt für die ganze Gruppe; Vorgabe: DATCOM, außer Widerstand, c_A,max und Gelenkmomenten des Höhenruders (außerhalb des DATCOM-Bereichs bei unseren Reynoldszahlen; so bleibt der Servo konservativ ausgelegt). Bei gespeicherten Ergebnissen einer früheren Fassung folgen die Gelenkmomente der Wahl für die Höhenruderwirkung, bis sie eigens gewählt werden.</caption>`;
  // Reise-Auftrieb über DATCOMs C_A,max (dcmAuswerten): kein Reiseflug-α, die dort abgelesenen Beiwerte fehlen
  const ueberAbriss = (k.fehlend || []).some(f => /über DATCOMs Abriss/.test(f));
  $('#dc-cmp-sub').textContent = `Komplettflugzeug bei ${nf(res.ref.v[iR], 1)} m/s (Mach ${nf(res.ref.mach[iR], 3)}), ${ueberAbriss ? 'Reiseflug nach DATCOM über dem Abriss (Auftrieb des Reiseflugs in der α-Tabelle nicht erreicht)' : `Reiseflug bei α = ${nf(res.ref.aReise, 2)}° Rumpfachse${fin(k.alphaAblesung) ? ' (C_Lα, C_mα und Neutralpunkt dort abgelesen)' : ''}`}.`;
  // Hinweise der Auswertung (Reiseflug-α, Rolldämpfung, Seitenbeiwerte), verworfene Längs- und Dämpfungsbeiwerte; gespeicherte
  // Ergebnisse früherer Fassungen (v 1, v 2) gelten unverändert weiter, nur mit Empfehlung, neu zu rechnen
  const frueher = [
    ...(!(res0.v >= 2) ? ['Gespeichertes DATCOM-Ergebnis einer früheren Fassung des Rechners: gerechnet mit 20 Anstellwinkeln ab −8° (C_lp, C_np und C_Yp können dann falsch sein), Nickdämpfung beim ersten Winkel der Tabelle, Neutralpunkt und C_Lα bei α = 0, C_nβ und C_Yβ mit Gondel und Träger als einem Körper. Die Werte gelten unverändert weiter (unplausible Längs- und Dämpfungsbeiwerte bleiben bei der Formel), auch die Gelenkmomente des Höhenruders folgen weiter der Wahl für die Höhenruderwirkung (Vorgabe DATCOM: Servo kleiner als nach der Profiltheorie, Warnung in der Ansicht Ruder); bitte DATCOM neu rechnen – neue Ergebnisse legen den Servo vorgegeben nach der Profiltheorie aus. Eingaben zum Herunterladen entstehen schon nach den neuen Regeln.'] : []),
    ...(!(res0.v >= DCM_ERGEBNIS_V) ? ['Gespeichertes DATCOM-Ergebnis von vor dem 07.12.2026: ohne den Lauf „seite“ – DATCOM maß die Höhe des Höhenleitwerks für seine Endscheibenwirkung von der Rumpfachse aus, beim Kreuzleitwerk ist der Seitenleitwerksanteil von C_Yβ und C_nβ deshalb rund 17 % zu klein –, und mit ungeklemmtem Auftriebsanstieg der Profile (wichtig nur bei stark gewölbten Profilen wie S1223, S1210, E423). Die Werte gelten unverändert weiter, unplausible bleiben bei der Formel; bitte DATCOM neu rechnen.'] : []),
    // ebene Module, Fingerabdruck ohne Modulbelag (dcmFpAltFlach): gilt wie bisher, Änderungen am Modulbelag machen es nicht veraltet
    ...(dcmFpAltFlach(d.fp) ? ['Gespeichertes DATCOM-Ergebnis mit ebenen Modulen von vor dem 07.12.2026: Es merkt sich den Modulbelag (Zellen, Module, ihre Lage auf dem Profil) nicht. Der bestimmt das Facettenprofil, dessen Polaren DATCOM bekommt; Änderungen daran machen dieses Ergebnis deshalb nicht veraltet. Es gilt unverändert weiter; bitte DATCOM neu rechnen – neue Ergebnisse gelten nur für den Modulbelag, mit dem sie gerechnet wurden.'] : [])
  ];
  // Vergleichsläufe „voll_rein“ (DATCOMs Profilmodul) und „antrieb“ (mit Propeller): Unterschied zu „voll“ beim Reiseflug-α. Sie gehen nicht in die
  // Rechnung ein; Verhältnisse und Abstände hängen nicht vom Bezug der Rechnung ab, deshalb hier ohne Umrechnung (Schlussprüfung 2, V2)
  const vgl = [];
  {
    const kR = kv && kv[iR], pc = (a, b) => (!(fin(a) && fin(b) && Math.abs(b) > 1e-12) ? '–' : Math.abs(a / b - 1) < 5e-4 ? 'gleich' : `${nfs((a / b - 1) * 100, 1)} %`);
    const dx = (a, b) => (!(fin(a) && fin(b)) ? '–' : Math.abs(a - b) < 5e-5 ? 'gleich' : `${nf(Math.abs(a - b) * 1000, 1)} mm ${a > b ? 'weiter hinten' : 'weiter vorn'}`);
    for (const [key, was] of [['voll_rein', 'mit DATCOMs eigenem Profilmodul statt der Profilpolaren des Rechners (unter Re 2,7·10⁵ außerhalb seines Bereichs)'], ['antrieb', 'mit Propeller, Schub = Widerstand im Reiseflug (den Propeller-Einfluss rechnet der Rechner selbst dazu)']]) {
      const m = kR && res0.kenn && Array.isArray(res0.kenn[key]) ? res0.kenn[key][iR] : null;
      if (m && [m.CLa, m.xN, kR.CLa, kR.xN].every(fin)) vgl.push(`Vergleichslauf „${key}“ ${was}, geht nicht in die Rechnung ein – gegen „voll“: C_Lα ${pc(m.CLa, kR.CLa)}, Neutralpunkt ${dx(m.xN, kR.xN)}, C_A beim Reiseflug-α ${pc(m.CL_reise, kR.CL_reise)}.`);
    }
  }
  const zahlL = v => (v.n === 'xN' ? `${nf(v.d * 100, 1)} % MAC gegen ${nf(v.f * 100, 1)} % nach der Formel` : v.n === 'CLa' ? `${nf(v.d, 3)} gegen ${nf(v.f, 3)} je rad nach der Formel` : v.n === 'dEpsDa' ? `${nf(v.d, 3)}, nach der Formel ${nf(v.f, 3)}` : `${nf(v.d, 3)}`);
  const notes = [...frueher, ...(Array.isArray(res0.hinweise) ? res0.hinweise.filter(t => typeof t === 'string').slice(0, 20) : []),
    ...verL.map(v => (v.n === 'Pfeilung' ? `${v.grund}: Bei Streckung·tan Λ_VK um 4,5 wechselt DATCOMs Auftriebskurve des Flügels den Zweig und wird danach unbrauchbar. C_Lα, Neutralpunkt, dε/dα, Nickdämpfung, c_A,max, Widerstandspolare und Rolldämpfung (C_lp, C_np, C_Yp) aus DATCOM werden deshalb nicht verwendet; sie kommen aus den Formeln des Rechners.`
      : `${NAME_L[v.n]} aus DATCOM ${v.grund} (${zahlL(v)}): ${v.n === 'CLmax' ? 'c_A,max kommt' : 'C_Lα, Neutralpunkt, dε/dα und die Nickdämpfung (C_mq, C_Lq, C_Lα̇, C_mα̇) kommen'} aus den Formeln des Rechners.`)),
    ...ver.map(v => `${NAME[v.n]} aus DATCOM ${v.grund} (${nfs(v.d, 3)} gegen ${nfs(v.f, 3)} je rad nach der Formel): ${v.gruppe.map(n => NAME[n] || n).join(', ')} kommen aus den Formeln des Rechners.`), ...vgl];
  $('#dc-cmp-notes').innerHTML = notes.map(t => `<li>${esc(t)}</li>`).join('');
  dcCharts(F, res, iR);
  // Bauteilaufbau (BUILD)
  const A = res.aufbau || [];
  $('#tbl-dc-aufbau').innerHTML = A.length ? `<thead><tr><th>Bauteile (DATCOM)</th><th class="n">C_Lα</th><th class="n">C_mα</th><th class="n">C_D0</th><th class="n">C_nβ</th><th class="n">C_lβ</th></tr></thead><tbody>` +
    A.map(a => `<tr><td class="small">${esc(dcKonfName(a.konf))}</td><td class="n">${nf(a.CLa, 3)}</td><td class="n">${nf(a.Cma, 3)}</td><td class="n">${nf(a.CD0, 4)}</td><td class="n">${nf(a.Cnb, 4)}</td><td class="n">${nf(a.Clb, 4)}</td></tr>`).join('') + '</tbody><caption>Bauteilaufbau (Karte BUILD) bei Reisefahrt, je Radiant, Momente um den Schwerpunkt der DATCOM-Rechnung.</caption>' : '';
}
const DC_KONF_DE = { 'DATCOM BODY ALONE': 'Rumpf allein', 'WING ALONE': 'Flügel allein', 'HORIZONTAL TAIL': 'Höhenleitwerk allein', 'VERTICAL TAIL': 'Seitenleitwerk allein', 'WING-BODY': 'Flügel + Rumpf', 'BODY-HORIZONTAL TAIL': 'Rumpf + Höhenleitwerk', 'BODY-VERTICAL TAIL': 'Rumpf + Seitenleitwerk', 'WING-BODY-HORIZONTAL TAIL': 'Flügel + Rumpf + Höhenleitwerk', 'WING-BODY-VERTICAL TAIL': 'Flügel + Rumpf + Seitenleitwerk', 'WING-BODY-VERTICAL TAIL-HORIZONTAL TAIL': 'Komplettflugzeug', 'WING-BODY GONDEL': 'Flügel + Gondel ohne Träger (für C_nβ des Rumpfes)' };
// Name der Konfiguration (konf kommt auch aus Datei oder Team: nur eigene Schlüssel, wie srcTag)
const dcKonfName = k => (Object.prototype.hasOwnProperty.call(DC_KONF_DE, k) ? DC_KONF_DE[k] : k);
function dcCharts(F, res, iR) {
  const tab = res.polar && res.polar.tab[iR]; if (!tab) return;
  const C0 = F.C0, aR = res.ref.aReise, clR = F.clReise, sm = (F.npOff.xnp - C0.bal.xcg) / C0.pf.mac;
  const pts = (i) => tab.filter(r => fin(r[i])).map(r => [r[0], r[i]]);
  const al = tab.map(r => r[0]), a0 = Math.min(...al), a1 = Math.max(...al);
  // Rechner linear um den Reiseflug: C_A = C_A,Reise + C_Lα·(α − α_Reise), C_m = −C_Lα·σ·(α − α_Reise)
  const lin = f => [[a0, f(a0)], [a1, f(a1)]];
  const clCalc = lin(a => clR + F.npOff.CLa * (a - aR) * DEG), cmCalc = lin(a => -F.npOff.CLa * sm * (a - aR) * DEG);
  const cl = pts(1), cm = pts(3);
  lineChart($('#ch-dc-cl'), { h: 230, title: 'Auftriebsbeiwert über dem Anstellwinkel (Rumpfachse)', x: { min: a0, max: a1, fmt: v => nf(v, 0) + '°', title: 'α (°)' }, y: { min: Math.min(...cl.map(p => p[1]), 0) - 0.1, max: Math.max(...cl.map(p => p[1])) + 0.1, fmt: v => nf(v, 1) },
    series: [{ name: 'Digital DATCOM', c: 2, pts: cl, dots: true, fmt: v => nf(v, 3) }, { name: 'Rechner (linear um den Reiseflug)', c: 1, pts: clCalc, dash: true, fmt: v => nf(v, 3) }], vlines: [{ x: aR, label: 'Reise' }] });
  lineChart($('#ch-dc-cm'), { h: 230, title: 'Nickmomentenbeiwert um den Schwerpunkt', x: { min: a0, max: a1, fmt: v => nf(v, 0) + '°', title: 'α (°)' }, y: { min: Math.min(...cm.map(p => p[1]), ...cmCalc.map(p => p[1])) - 0.02, max: Math.max(...cm.map(p => p[1]), ...cmCalc.map(p => p[1])) + 0.02, fmt: v => nf(v, 2) },
    series: [{ name: 'Digital DATCOM', c: 2, pts: cm, dots: true, fmt: v => nf(v, 4) }, { name: 'Rechner (Steigung aus dem Neutralpunkt)', c: 1, pts: cmCalc, dash: true, fmt: v => nf(v, 4) }], vlines: [{ x: aR, label: 'Reise' }], hlines: [{ y: 0 }] });
  // Polare: DATCOM ungetrimmt gegen Rechner getrimmt (Leistungskurve)
  const q = V => 0.5 * C0.rho * V * V, pc = (F.pc && F.pc.pts) || [];
  const calcPol = pc.filter(r => fin(r.V) && fin(r.Dtot) && !r.stall).map(r => [r.n ? r.n * C0.m * G / (q(r.V) * C0.pf.S) : C0.m * G / (q(r.V) * C0.pf.S), r.Dtot / (q(r.V) * C0.pf.S)]).sort((a, b) => a[0] - b[0]);
  const dPol = tab.filter(r => fin(r[1]) && fin(r[2]) && r[1] > -0.2).map(r => [r[1], r[2]]).sort((a, b) => a[0] - b[0]);
  const ymax = Math.max(...dPol.map(p => p[1]).filter(v => v < 0.2), ...calcPol.map(p => p[1])) * 1.1;
  lineChart($('#ch-dc-cd'), { h: 230, title: 'Widerstandspolare', x: { min: Math.min(0, ...dPol.map(p => p[0])), max: Math.max(...dPol.map(p => p[0]), ...calcPol.map(p => p[0])), fmt: v => nf(v, 1), title: 'C_A' }, y: { min: 0, max: ymax, fmt: v => nf(v, 3) },
    series: [{ name: 'Digital DATCOM (Flügel, Rumpf, Leitwerke)', c: 2, pts: dPol, dots: true, noTip: true }, { name: 'Rechner (getrimmt, mit Anbauteilen)', c: 1, pts: calcPol, noTip: true }] });
}
// Rohausgaben (datcom.out) der letzten eigenen Rechnung in dieser Sitzung – nur, wenn sie zum gespeicherten Ergebnis gehören
// (nach Datei, Teamänderung oder Löschen stammt S.dc aus einer anderen Rechnung). Die Laufnamen kommen aus dem gespeicherten
// Ergebnis (Datei, Team) und stehen in der Liste überall maskiert, auch in Attributen und Knopftexten.
function dcRohLaeufe() { return DC.laeufe && S.dc && S.dc.at && DC.laeufeAt === S.dc.at ? DC.laeufe : null; }
function dcRenderLaeufe() {
  const d = S.dc, res = d && d.res, p = $('#dc-p-laeufe');
  p.hidden = !res; if (!res) return;
  const L = Object.entries(res.laeufe);
  // Eingabe nur für Läufe, die dcmLaeufe aus der gespeicherten Geometrie noch erzeugt (ältere Ergebnisse enthalten z. B. den Lauf „knick“)
  let bekannt = new Set(); try { if (d.geo) bekannt = new Set(dcmLaeufe(d.geo).map(l => l.key)); } catch (e) { bekannt = new Set(); }
  $('#dc-laeufe-sub').textContent = `${L.length} Läufe, je ein eigenes Eingabe-Deck mit einer Geschwindigkeit (DATCOM verbietet Dämpfung zusammen mit Klappen oder Trimmung in einem Fall, und mit mehreren Machzahlen in einem Fall hängen manche Ergebnisse von den übrigen ab). Die α-Tabelle beginnt unter dem Nullauftriebswinkel des Flügels, endet hinter dem Abriss, solange der Flügel noch Auftrieb hat, und hat höchstens 19 Winkel, sonst rechnet DATCOM die Rolldämpfung falsch; „daempfung“ läuft danach mit einer Tabelle ab dem Reiseflug-α von „voll“, weil DATCOM die Nickdämpfung beim ersten Winkel rechnet; „gondel“ rechnet C_nβ und C_Yβ des Rumpfes ohne den Leitwerksträger; „seite“ rechnet den Seitenleitwerksanteil mit der Höhe des Höhenleitwerks über dem Flossenfuß (Endscheibenwirkung). „voll_rein“ (DATCOMs eigenes Profilmodul) und „antrieb“ (mit Propeller) rechnen nur zum Vergleich und gehen nicht in die Rechnung ein; ihren Unterschied zu „voll“ zeigt der Vergleich mit dem Rechner. Ein Lauf mit NaN oder unendlichen Werten in seinen Ergebnissen gilt als gescheitert. Eingabe und Ausgabe lassen sich herunterladen und mit dem DATCOM-Handbuch nachprüfen.`;
  $('#dc-laeufe').innerHTML = L.map(([key, l]) => {
    // Laufname ab hier maskiert: er steht auch in Attributen und Knopftexten (beim Laden sind ohnehin nur a–z, 0–9 und „_“ erlaubt)
    const live = (dcRohLaeufe() || []).find(x => x.key === key); key = esc(key);
    const items = [...(l.laufzeit ? [['crit', l.laufzeit]] : []), ...(l.eingabefehler || []).map(t => ['crit', 'Eingabefehler: ' + t]), ...(l.abbrueche || []).map(t => ['warn', t]), ...(l.warnungen || []).map(t => ['warn', t])];
    const ex = (l.extrap || []).filter(e => e && e.fig), exText = live && live.out ? dcmExtrapolationText(live.out) : '';
    return `<details class="more" style="margin-bottom:8px"><summary><b>${esc(l.titel)}</b> <span class="small muted">(${key})</span> ${l.ok ? pill(l.exit ? 'warn' : 'good', `fertig in ${nf((l.ms || 0) / 1000, 2)} s`) : pill('crit', l.fehler || 'kein Ergebnis')}</summary>
      <p class="note">${esc(l.zweck || '')}</p>
      ${items.length ? `<div class="flags" style="margin:6px 0">${items.slice(0, 12).map(([k, t]) => pill(k, t)).join('')}</div>` : ''}
      ${ex.length ? `<p class="small muted" style="margin:6px 0 2px">Extrapolationen – Bildnummern im USAF-DATCOM-Handbuch (rufendes Unterprogramm). Eine Eingangsgröße lag dort außerhalb des Diagramms; DATCOM hat den letzten Tabellenwert oder eine lineare bzw. quadratische Verlängerung benutzt:</p><ul class="small" style="margin:0 0 4px">${[...new Set(ex.map(e => dcmBereich(e.fig)))].map(b => `<li>${esc(b)}: <span class="mono">${ex.filter(e => dcmBereich(e.fig) === b).map(e => esc(`${e.fig} (${e.sub || '?'})`)).join(' · ')}</span></li>`).join('')}</ul>` : ''}
      ${exText ? `<details><summary class="small">Zusammenfassung aus datcom.out</summary><pre class="dc-out">${esc(exText)}</pre></details>` : ''}
      <div class="table-actions">${bekannt.has(key) ? `<button class="btn sm" type="button" data-dcin="${key}">Eingabe (${key}.inp)</button>` : d.geo ? '<span class="small muted">Lauf wird nicht mehr gerechnet, Eingabe nicht mehr erzeugbar</span>' : ''}${live && live.out ? `<button class="btn sm" type="button" data-dcout="${key}">Ausgabe (datcom.out)</button>` : '<span class="small muted">Ausgabe nur in der Sitzung, in der gerechnet wurde</span>'}</div></details>`;
  }).join('');
}

/* ---------- Bedienung ---------- */
(function dcInit() {
  const drop = $('#dc-drop'), file = $('#dc-file');
  if (!drop) return;
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) dcDatei(f); });
  file.addEventListener('change', () => { const f = file.files && file.files[0]; if (f) dcDatei(f); file.value = ''; });
  $('#dc-run').addEventListener('click', () => dcRechnen('catia'));
  $('#dc-run-r').addEventListener('click', () => dcRechnen('rechner'));
  $('#dc-extract').addEventListener('click', async () => { if (DC.busy) return; DC.busy = true; dcButtons(); try { await dcAusmessen(); } catch (e) { dcProg(0, 'Fehler: ' + e.message); } DC.busy = false; dcButtons(); renderView(true); });
  $('#dc-on').addEventListener('change', e => { if (!S.dc) return; S.dc = { ...S.dc, on: e.target.checked }; invalidateAll(); schedule(true); });
  $('#dc-clear').addEventListener('click', () => { if (!S.dc) return; S.dc = null; DC.laeufe = null; dcProg(0, 'DATCOM-Ergebnis gelöscht: alle Werte kommen wieder aus den Formeln.', true); invalidateAll(); schedule(true); });
  $('#tbl-dc-teile').addEventListener('change', e => {
    const i = e.target.dataset && e.target.dataset.dcp; if (i == null || !DC.teile || !DC.teile[+i]) return;
    if (DC.busy) { e.target.value = DC.teile[+i].rolle; return; }       // während des Lesens oder Ausmessens keine Änderung
    DC.teile[+i].rolle = e.target.value; DC.ext = null; dcProg(0, 'Rolle geändert – „Geometrie neu ausmessen“.'); dcButtons();
  });
  $('#tbl-dc-cmp').addEventListener('change', e => { const g = e.target.dataset && e.target.dataset.dcu; if (!g || !S.dc) return; S.dc = { ...S.dc, use: { ...(S.dc.use || {}), [g]: e.target.value } }; invalidateAll(); schedule(true); });
  $('#dc-laeufe').addEventListener('click', e => {
    const a = e.target.closest('button'); if (!a) return;
    if (a.dataset.dcin) {
      const geo = S.dc && S.dc.geo; if (!geo) { dcProg(0, 'Ohne gespeicherte Geometrie (älterer oder beschädigter Stand) lässt sich die Eingabe nicht erzeugen – bitte neu rechnen.'); return; }
      let l = null; try { l = dcmLaeufe(geo).find(x => x.key === a.dataset.dcin); } catch (err) { dcProg(0, 'Eingabe lässt sich aus der gespeicherten Geometrie nicht erzeugen: ' + err.message); return; }
      if (l) dcDownload(l.deck, `datcom_${l.key}.inp`);
    }
    if (a.dataset.dcout) { const roh = dcRohLaeufe(), l = roh && roh.find(x => x.key === a.dataset.dcout); if (l && l.out) dcDownload(l.out, `datcom_${l.key}.out`); }
  });
})();
