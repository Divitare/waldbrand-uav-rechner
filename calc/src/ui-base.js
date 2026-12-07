/* ===================================================================
   Oberfläche Teil 1: Formatierung, Parameterbeschreibung, Zustand,
   Formulare, Ansichten-Wechsel, Neuberechnung
   =================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = {};
function nf(x, d = 1) {
  if (!fin(x)) return x === Infinity ? '∞' : x === -Infinity ? '−∞' : '–';
  const f = NF[d] || (NF[d] = new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  return f.format(x).replace('-', '−');
}
const nfs = (x, d = 1) => (fin(x) && x > 0 ? '+' : '') + nf(x, d);
function fmtT(h) { if (!fin(h)) return '–'; let t = ((h % 24) + 24) % 24, H = Math.floor(t), M = Math.round((t - H) * 60); if (M === 60) { H = (H + 1) % 24; M = 0; } return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0'); }
function fmtDur(h) { if (!fin(h)) return h === Infinity ? '∞' : '–'; const s = h < 0 ? '−' : '', a = Math.abs(h), H = Math.floor(a), M = Math.round((a - H) * 60); return s + (M === 60 ? H + 1 + ' h' : H + ' h ' + String(M).padStart(2, '0') + ' min'); }
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
function fmtDoy(n, y) { const d = new Date(Date.UTC(y || 2026, 0, n)); return d.getUTCDate() + '. ' + MONTHS[d.getUTCMonth()]; }
function pill(kind, text) { const ic = { good: '✓', warn: '!', crit: '×', info: 'i' }[kind] || 'i'; return `<span class="pill ${kind}"><span class="ic" aria-hidden="true">${ic}</span>${esc(text)}</span>`; }
// Hinweis zum Aufklappen: Formel aus dem Katalog, Stellgrößen mit Sprung zum Eingabefeld, auf Wunsch Einfluss der Stellgrößen
function pillF(kind, text, fid, metric) {
  if (typeof FORMULA_BY_ID === 'undefined' || !FORMULA_BY_ID[fid]) return pill(kind, text);
  const ic = { good: '✓', warn: '!', crit: '×', info: 'i' }[kind] || 'i';
  return `<details class="pillx ${kind}" data-f="${fid}"${metric ? ` data-m="${metric}"` : ''}><summary class="pill ${kind}"><span class="ic" aria-hidden="true">${ic}</span>${esc(text)}<span class="pmore" aria-hidden="true"></span></summary><div class="pillx-body"></div></details>`;
}
const pct = x => nf(x * 100, 0) + ' %';

/* ---------- Daten aus der Seite ---------- */
const DATA = {};
function readData(id) { const el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; }

/* ---------- Parameterbeschreibung: [Schlüssel, Bezeichnung, Einheit, Schritt, min, max, Auswahl, Hilfe] ---------- */
const SEL = {
  planform: [['rect', 'Rechteck'], ['taper', 'Trapez'], ['rect_taper', 'Rechteck innen, Trapez außen'], ['ellip', 'Elliptisch (Referenz)']],
  transition: [['free', 'frei (glatte Oberfläche)'], ['trip', 'Umschlag an der Zellkante (x/c 10 %)']],
  turbLevel: [['light', 'leicht (W₂₀ = 15 kn)'], ['moderate', 'mittel (W₂₀ = 30 kn)'], ['severe', 'stark (W₂₀ = 45 kn)'], ['wind', 'aus dem mittleren Wind am Einsatzort']],
  fusFlow: [['turb', 'turbulent (vorsichtig)'], ['mixed', 'teilweise laminar']],
  powerModel: [['physik', 'Physik (Polaren, Traglinie)'], ['mess', 'Messpunkt (ETH-Skalierung)'], ['fit', 'Ausgleichskurve eigener Flugdaten']],
  propModel: [['model', 'Impulstheorie + Wirkungsgradkette'], ['bemt', 'Propeller-Kennfeld (Blattelemente) + Motormodell'], ['eta', 'fester Gesamtwirkungsgrad']],
  propGeom: [['design', 'eigener Propeller (APC-Blattform skaliert)'], ['apc10x7', 'APC 10x7E (Messvergleich)']],
  motorPos: [['nose', 'Zugpropeller in der Nase'], ['pusher', 'Druckpropeller hinter dem Flügel (Pylon bzw. Gondelende)'], ['fin', 'Zugpropeller oben am Seitenleitwerk']],
  fusType: [['pod', 'Gondel mit Rohrträger'], ['glider', 'Segelflugzeugrumpf (Schale bis zum Leitwerk)'], ['twin', 'Gondel mit zwei Leitwerksträgern']],
  // 'cross' ist der alte interne Schlüssel des Normalleitwerks (kein Kreuzleitwerk); der CAD-Export schreibt conventional
  tailType: [['cross', 'Normalleitwerk (Höhenleitwerk am Fuß)'], ['T', 'T-Leitwerk (Höhenleitwerk oben)']],
  landGear: [['skid', 'Kufe unter dem Rumpf (GFK-Blattfeder)'], ['belly', 'Bauchlandung auf verstärktem Rumpfboden']],
  launch: [['catapult', 'Katapult (Gummi oder Druckluft)'], ['hand', 'Handstart']],
  wireModel: [['model', 'aus Leitungswegen berechnen'], ['fix', 'feste (gemessene) Masse']],
  trimMode: [['battery', 'Akku verschieben'], ['wing', 'Flügel samt Leitwerk verschieben'], ['ballast', 'Ballast'], ['none', 'keine (Lagen wie eingegeben)']],
  splits: [['center', 'in der Mitte (am Rumpf)'], ['outer', 'außen (Mittelstück + 2 Außenflügel)'], ['both', 'Mitte und außen (4 Teile)'], ['none', 'ungeteilt']],
  structMode: [['model', 'Bauweisen-Modell'], ['fix', 'feste Masse']],
  sparType: [['caps', 'Gurte mit Steg'], ['tube', 'Rohrholm']],
  capBed: [['web', 'auf Steg oder Holz gleicher Breite (I-Holm)'], ['box', 'zwischen zwei Stegen über Schaum (Kastenholm)'], ['foam', 'nur auf Schaum']],
  capCore: Object.entries(CAP_CORE).map(([k, c]) => [k, c.name]),
  solarGeom: [['profil', 'aus Profilkontur (Wölbung, Einfallswinkel)'], ['flach', 'waagerecht mit Pauschalfaktor (ETH)']],
  stringLayout: [['span', 'Strings in Spannweitenrichtung'], ['chord', 'Strings in Tiefenrichtung']],
  bypass: [['cell', 'Bypassdiode je Zelle'], ['none', 'ohne Bypassdioden (Grenzfall)']],
  cellMount: [['bent', 'gebogen, folgen der Profiloberseite'], ['flat', 'eben (Facetten): jedes Modul gerade, Oberseite mit Knicken']],
  solarMode: [['fill', 'Ganze Zellen, so viele wie passen'], ['count', 'Ganze Zellen, feste Anzahl'], ['area', 'Zellfläche frei eingeben (nur für Vergleichsrechnungen)']],
  cellType: Object.entries(CELL_TYPES).map(([k, t]) => [k, t.name]),
  modType: Object.entries(MOD_TYPES).map(([k, t]) => [k, t]),
  cellOrient: [['auto', 'Beste je Spalte'], ['span', 'Lange Kante in Spannweitenrichtung'], ['chord', 'Lange Kante in Flugrichtung']],
  tz: [['auto', 'MEZ/MESZ automatisch'], ['0', 'UTC'], ['1', 'UTC+1'], ['2', 'UTC+2'], ['3', 'UTC+3'], ['-3', 'UTC−3'], ['-5', 'UTC−5'], ['-7', 'UTC−7'], ['-8', 'UTC−8']],
  weather: [['clear', 'Klarer Himmel (Modell)'], ['piemont', 'Piemont, PVGIS-TMY (echt)'], ['amsterdam', 'Amsterdam, IWEC (echt)'], ['upload', 'Eigene Datei (PVGIS, EPW)'], ['gen', 'Wettergenerator (Monatswerte)']],
  arcStrat: [[0, 'keine'], [-1, 'eine Klasse (Nachweis geringer Verkehrsdichte)']]
};
const PM = {};
[
  // Flügel
  ['span', 'Spannweite', 'm', 0.05, 1, 15], ['area', 'Flügelfläche', 'm²', 0.01, 0.2, 6], ['planform', 'Grundriss', '', 0, 0, 0, 'planform'],
  ['taper', 'Zuspitzung (Spitze/Wurzel)', '', 0.05, 0.2, 1], ['centerFrac', 'Anteil Rechteck-Mittelteil', '', 0.05, 0, 0.95],
  ['washout', 'Schränkung an der Spitze', '°', 0.5, -3, 6, null, 'Nase der Flügelspitze nach unten: verhindert Abriss an der Spitze, kostet bei kleinem Auftrieb etwas Wirkungsgrad.'],
  ['dihedral', 'V-Form der Außenflügel', '°', 0.5, 0, 12, null, 'Wirkt auf die Seitenstabilität (Spirale, Taumelschwingung) und die Einstrahlung. Die Biegung im Flug kommt als elastische V-Form hinzu.'],
  ['sweep', 'Pfeilung der t/4-Linie', '°', 1, -25, 30, null, 'Positiv nach hinten, negativ nach vorn. Verschiebt den Neutralpunkt, ändert Auftriebsanstieg, Abrissverlauf und Seitenstabilität. Vorwärtspfeilung kann bei elastischen Flügeln zur Divergenz führen (Ansicht Struktur).'],
  ['airfoil', 'Profil', '', 0, 0, 0, 'airfoil'], ['transition', 'Grenzschicht Flügel', '', 0, 0, 0, 'transition', 'Zellkanten und Laminatstufen können die laminare Lauflänge begrenzen. „Umschlag“ erzwingt ihn bei 10 % der Tiefe.'],
  // Leitwerk
  ['tailAirfoil', 'Leitwerksprofil', '', 0, 0, 0, 'tailAirfoil'], ['tailArm', 'Leitwerkshebelarm', 'm', 0.05, 0.3, 4],
  ['vH', 'Höhenleitwerksvolumen', '', 0.01, 0.2, 1, null, 'Segler und Solarflugzeuge: 0,35–0,5.'], ['vV', 'Seitenleitwerksvolumen', '', 0.002, 0.01, 0.06, null, 'Segler: 0,015–0,03.'],
  ['arH', 'Streckung Höhenleitwerk', '', 0.5, 2, 10], ['arV', 'Streckung Seitenleitwerk', '', 0.1, 0.8, 4],
  ['fusL', 'Rumpfgondel Länge', 'm', 0.05, 0.2, 3], ['fusD', 'Rumpfgondel Durchmesser', 'm', 0.01, 0.04, 0.5], ['boomD', 'Leitwerksträger Durchmesser', 'm', 0.002, 0.008, 0.08],
  ['zTail', 'Leitwerksfuß über Flügelebene', 'm', 0.01, -0.5, 1, null, 'Höhe von Trägerende bzw. Rumpfröhre am Leitwerk. Beim Normalleitwerk sitzt dort das Höhenleitwerk, beim T-Leitwerk eine Seitenleitwerkshöhe darüber. Bestimmt den Abwind am Höhenleitwerk (DATCOM).'],
  ['clrRad', 'Freigang Blattspitze – Struktur', 'mm', 0.5, 0, 200, null, '14 CFR 23.925(d)(1): mindestens 1 Zoll (25,4 mm) zwischen den Blattspitzen und jedem feststehenden Teil, mehr, wenn Schwingungen es verlangen. Bestimmt Pylonhöhe, Trägerabstand und die Bauraumprüfung.'],
  ['clrAx', 'Freigang Blätter – feste Teile (längs)', 'mm', 0.5, 0, 200, null, '14 CFR 23.925(d)(2): mindestens ½ Zoll (12,7 mm) in Längsrichtung zwischen den Blättern und feststehenden Teilen. Die Blätter selbst reichen je nach Tiefe und Einstellwinkel 1–2 cm vor und hinter die Blattebene; das rechnet das Modell dazu.'],
  ['etaTail', 'Staudruckverhältnis am Leitwerk', '%', 1, 60, 110, null, 'Rumpf- und Flügelnachlauf senken den Staudruck. Freies Leitwerk 90–95 %, im Propellerstrahl über 100 %.'],
  ['fusFlow', 'Grenzschicht Rumpf', '', 0, 0, 0, 'fusFlow'], ['kInt', 'Interferenz und Spalte', '%', 1, 0, 50, null, 'Zuschlag auf Rumpf, Leitwerk und Anbauten für Übergänge, Spalte, Antennen.'],
  ['kDrag', 'Widerstandsreserve gesamt', '%', 1, 0, 50],
  // Flug
  ['v', 'Reisegeschwindigkeit (wahre Fahrt)', 'm/s', 0.5, 4, 40], ['vmax', 'Höchstgeschwindigkeit (SORA)', 'm/s', 1, 5, 80], ['mtomLimit', 'Zulässige Abflugmasse', 'kg', 0.5, 1, 40],
  ['turnFrac', 'Anteil Kurvenflug', '%', 5, 0, 100, null, 'Kreisen über einem Brand und Wendekurven der Suchmuster kosten Leistung und neigen die Zellen.'], ['bank', 'Querneigung im Kurvenflug', '°', 1, 0, 45],
  ['hAGL', 'Flughöhe über Grund', 'm', 10, 0, 3000], ['alt', 'Geländehöhe über NN', 'm', 10, -100, 4000],
  ['turbDay', 'Mehrverbrauch Böen/Thermik tagsüber', '%', 1, 0, 40, null, 'ETH-Ansatz aus dem 81-h-Flug: Dreieck über den Tag mit diesem Mittelwert.'], ['zuschlag', 'Zuschlag Antriebsleistung', '%', 1, 0, 100],
  ['powerModel', 'Leistungsmodell', '', 0, 0, 0, 'powerModel'], ['pMeas', 'Gemessene Antriebsleistung', 'W', 0.5, 1, 2000], ['mMeas', 'Masse bei der Messung', 'kg', 0.1, 0.5, 50], ['rhoMeas', 'Luftdichte bei der Messung', 'kg/m³', 0.01, 0.5, 1.4],
  // Längsaufteilung und Trimmung
  ['motorPos', 'Motoranordnung', '', 0, 0, 0, 'motorPos'], ['fusType', 'Rumpfform', '', 0, 0, 0, 'fusType'], ['tailType', 'Leitwerksform', '', 0, 0, 0, 'tailType'],
  ['coneD', 'Rumpfröhre am Leitwerk Durchmesser', 'm', 0.005, 0.015, 0.3], ['wCone', 'Rumpfröhre Mindest-Flächengewicht', 'kg/m²', 0.01, 0.1, 3, null, 'Schale aus CFK-Gewebe mit Harz. Wird auf Festigkeit und Beulen nachgerechnet und bei Bedarf verstärkt.'],
  ['zBatt', 'Akku Höhe über Rumpfachse', 'm', 0.01, -0.3, 0.3],
  ['battL', 'Akku Länge (Hüllmaß)', 'mm', 1, 0, 1000, null, 'Nur für die Einbauprüfung in der Gondel. 0 bei Länge, Breite oder Höhe: Block aus 6S6P-21700-Zellen (235 × 72 × 92 mm), mit der Akkumasse skaliert.'],
  ['battW', 'Akku Breite (Hüllmaß)', 'mm', 1, 0, 500], ['battH', 'Akku Höhe (Hüllmaß)', 'mm', 1, 0, 500],
  ['trimMode', 'Schwerpunkt einstellen über', '', 0, 0, 0, 'trimMode'], ['smTarget', 'Ziel-Stabilitätsmaß', '% MAC', 1, 2, 30, null, 'Abstand Schwerpunkt vor Neutralpunkt. Segler und Solarflugzeuge: 8–15 %. Weniger spart Trimmwiderstand, mehr macht ruhiger.'],
  ['payloadExtra', 'Zusätzliche Nutzlast', 'kg', 0.05, 0, 20, null, 'Reserve für weitere Sensorik. Sitzt im Schwerpunkt der eingeschalteten Sensorik und braucht keinen Strom. Die Entwurfsvorschläge können sie maximieren.'],
  ['xWingLE', 'Flügelvorderkante an der Wurzel', 'm ab Bug', 0.01, 0, 3], ['xBatt', 'Akku-Schwerpunkt', 'm ab Bug', 0.01, 0, 3],
  ['wireModel', 'Verkabelung', '', 0, 0, 0, 'wireModel'], ['mWireFix', 'Kabel und Stecker gesamt', 'kg', 0.01, 0, 3],
  ['wireExtra', 'Zuschlag Kabelbaum', '%', 1, 0, 100, null, 'Kabelbinder, Schutzschlauch, Halter, Lötstellen. Leitungen und Stecker selbst sind einzeln gerechnet.'],
  ['wireDropSol', 'Spannungsfall Solarleitungen', '%', 0.1, 0.3, 5, null, 'Bei Spitzenleistung. Kleiner heißt dickere, schwerere Leitungen und weniger Verlust.'],
  ['nAilSeg', 'Querruder-Segmente je Seite', '', 1, 1, 4, null, 'Je Segment ein Servo. Lange Flügel teilen die Querruder, damit sie sich nicht verwinden.'],
  ['reTipMin', 'Reynoldszahl an der Spitze mindestens', '', 1000, 0, 500000, null, 'Grundbedingung der Entwurfssuche. Unter etwa 50 000–70 000 bilden sich an glatten Profilen laminare Ablöseblasen ohne Wiederanlegen, Auftrieb und Widerstand werden unberechenbar (Lissaman 1983); dazu sind sehr kleine Spitzen schwer zu bauen. 0 schaltet die Grenze aus.'],
  ['ailEta0', 'Querruder von', '× b/2', 0.01, 0.1, 0.9], ['ailEta1', 'Querruder bis', '× b/2', 0.01, 0.2, 1],
  ['ailCf', 'Querruder Tiefe', '× c', 0.01, 0.05, 0.6, null, 'Anteil der Flügeltiefe hinter der Drehachse. Üblich 20–30 %.'], ['ailMax', 'Querruder Vollausschlag', '°', 1, 5, 40],
  ['elevCf', 'Höhenruder Tiefe', '× c', 0.01, 0.1, 1, null, '1 heißt Pendelhöhenruder (ganze Fläche beweglich). Üblich 30–45 %.'], ['elevMax', 'Höhenruder Vollausschlag', '°', 1, 5, 40],
  ['elevPivot', 'Drehachse Pendelruder', '% Tiefe', 1, 10, 50, null, 'Nur beim Pendelhöhenruder: Drehachse in Prozent der Tiefe ab der Nasenleiste. Vor dem Neutralpunkt (25 %) bleibt die Fläche von selbst stabil; üblich 20–24 %.'],
  ['rudCf', 'Seitenruder Tiefe', '× c', 0.01, 0.1, 0.9, null, 'Höchstens 90 %; ein Pendelseitenruder ist nicht vorgesehen.'], ['rudMax', 'Seitenruder Vollausschlag', '°', 1, 5, 40],
  ['vCross', 'Seitenwind bei der Landung', 'm/s', 0.5, 0, 15, null, 'Mindestens 0,2 × Mindestfahrt (CS-23.233). Ohne Fahrwerk wird meist gegen den Wind gelandet.'],
  ['cgTol', 'Schwerpunkttoleranz', '± cm', 0.5, 0, 10, null, 'Streuung durch Beladung und Einbau. Das Höhenruder muss beide Grenzlagen trimmen können.'],
  ['nCtrl', 'Lastvielfaches für die Ruderauslegung', 'g', 0.1, 1.1, 4, null, 'Steilste Kurve, die das Höhenruder noch halten soll (1,5 g = 48° Querlage). Das Bruch-Lastvielfache gilt nur für die Struktur.'],
  ['wCtrl', 'Flächengewicht der Ruder', 'kg/m²', 0.05, 0.05, 5, null, 'Ruder samt Beplankung, Scharnier und Ruderhorn. Leichte Schaum- oder Balsaruder 0,3–0,6 kg/m².'],
  ['ctrlXcg', 'Ruderschwerpunkt hinter der Drehachse', '% Rudertiefe', 1, 10, 80, null, 'Gleichmäßig dicke Platte 50 %, keilförmiges Ruder 33 %. Messen: Ruder auf einer Schneide in der Drehachse auswiegen.'],
  ['ctrlBal', 'Massenausgleich eingebaut', '%', 5, 0, 150, null, 'Anteil des statischen Ruder-Moments, den Gewichte vor der Drehachse ausgleichen. 100 % heißt statisch ausgewogen.'],
  ['kServo', 'Steifigkeit Servo und Gestänge', 'N·m/rad', 1, 0.5, 500, null, 'Drehsteifigkeit an der Ruderachse je Servo. Bestimmt die Ruderdrehfrequenz. Spielfreie Anlenkung, kurzes Gestänge: 10–50 N·m/rad.'],
  ['gvtAil', 'Gemessen: Querruder-Drehfrequenz', 'Hz', 0.5, 0, 500, null, '0 heißt nicht gemessen, dann aus der Steifigkeit gerechnet. Messung: Servo eingeschaltet, Ruder anschlagen, Beschleunigungsaufnehmer an der Endleiste. Mehrere Segmente: am Segment mit der tiefsten Frequenz messen (meist das innere); die übrigen werden im selben Verhältnis geeicht.'],
  ['gvtElev', 'Gemessen: Höhenruder-Drehfrequenz', 'Hz', 0.5, 0, 500], ['gvtRud', 'Gemessen: Seitenruder-Drehfrequenz', 'Hz', 0.5, 0, 500],
  ['gvtB1', 'Gemessen: 1. symmetrische Flügelbiegung', 'Hz', 0.05, 0, 100, null, 'Standschwingversuch am weich aufgehängten Flugzeug (Aufhängung deutlich unter der Messfrequenz). Eicht die Biegesteifigkeit des Flügels.'],
  ['gvtT1', 'Gemessen: 1. Flügeltorsion', 'Hz', 0.1, 0, 300, null, 'Eicht die Torsionssteifigkeit des Flügels.'],
  ['gvtFin', 'Gemessen: Seitenleitwerk quer', 'Hz', 0.1, 0, 300, null, 'Erste Querschwingung von Seitenleitwerk und Träger bzw. Rumpfröhre. Eicht deren Steifigkeit.'],
  ['gvtHT', 'Gemessen: Höhenleitwerk auf und ab', 'Hz', 0.1, 0, 300, null, 'Erste symmetrische Schwingung des Höhenleitwerks auf dem Träger.'],
  ['landGear', 'Landung', '', 0, 0, 0, 'landGear'], ['vSink', 'Sinkgeschwindigkeit beim Aufsetzen', 'm/s', 0.1, 0.3, 4, null, 'Auslegungswert für den Landestoß. Ruhige Wiesenlandung 0,8–1,2 m/s, harte Landung 1,5–2 m/s.'],
  ['skidStroke', 'Federweg der Kufe', 'm', 0.005, 0.005, 0.2],
  ['skidH', 'Höhe der Kufe unter dem Rumpf', 'm', 0.005, 0.01, 0.3, null, 'Abstand der unbelasteten Kufensohle von der Rumpfunterkante; muss den Federweg aufnehmen. Die Bauraumprüfung verlangt in der Landelage unbelastet 2 cm und voll eingefedert Abstand von Gondel und Heck zum Boden. Höhere Kufe: Widerstandsfläche anpassen.'],
  ['bellyStroke', 'Eindrückweg Rumpfboden', 'm', 0.002, 0.003, 0.1, null, 'Schaumstoff-Bauchpolster: wenige Zentimeter. Wenig Weg heißt hohe Stoßlast auf Akku und Einbauten.'],
  ['skidCdA', 'Kufe Widerstandsfläche', 'cm²', 0.5, 0, 50], ['wBelly', 'Verstärkung Rumpfboden', 'kg/m²', 0.05, 0, 3],
  ['landPitch', 'Lage beim Aufsetzen (Nase hoch)', '°', 1, -5, 20],
  ['launch', 'Start', '', 0, 0, 0, 'launch'], ['launchRail', 'Schienenlänge Katapult', 'm', 0.1, 0.5, 10, null, 'Schienenanfang 1,2 m über Grund; das Flugzeug verlässt die Schiene um Länge × Sinus der Neigung höher. Längere Schiene heißt kleinere Startbeschleunigung.'], ['launchAngle', 'Neigung der Startschiene', '°', 1, 0, 30],
  ['vHand', 'Abwurfgeschwindigkeit Handstart', 'm/s', 0.5, 2, 15, null, 'Laufender Werfer mit Wurf: 6–9 m/s. Schwere Flugzeuge lassen sich kaum schneller werfen.'],
  ['vLaunchK', 'Startgeschwindigkeit / Mindestfahrt', '', 0.05, 1, 1.6], ['nLaunchMax', 'Zulässige Startbeschleunigung', 'g', 0.5, 2, 30, null, 'Grenze der Einbauten (Kameras, Akkuhalter). Kleinere Werte brauchen eine längere Schiene.'],
  ['htSolar', 'Zellen auf dem Höhenleitwerk', '% HLW', 5, 0, 95, null, 'Anteil der Höhenleitwerksfläche mit Zellen. Waagerecht, mit Schatten des Seitenleitwerks über alle Kurse gemittelt.'],
  // Antrieb
  ['propModel', 'Antriebsmodell', '', 0, 0, 0, 'propModel'], ['etaTotal', 'Gesamtwirkungsgrad', '%', 1, 10, 95],
  ['propD', 'Propellerdurchmesser', 'm', 0.02, 0.1, 2.5], ['nProp', 'Anzahl Propeller', '', 1, 1, 4], ['etaProfile', 'Propeller-Profilwirkungsgrad', '%', 1, 50, 98, null, 'Anteil nach Abzug der Strahlverluste (Impulstheorie): Profil- und Drallverluste. Gute Langsamflugpropeller 85–90 %.'],
  ['etaMotor', 'Motorwirkungsgrad', '%', 1, 50, 98], ['etaEsc', 'Reglerwirkungsgrad', '%', 1, 70, 99.5], ['etaGear', 'Getriebewirkungsgrad', '%', 1, 70, 100], ['mAntrieb', 'Masse Antrieb (Motor, Regler, Propeller)', 'kg', 0.01, 0, 5],
  ['propGeom', 'Propeller', '', 0, 0, 0, 'propGeom'], ['propPitch', 'Steigung', 'm', 0.01, 0.05, 2, null, 'Geometrische Steigung bei 75 % Radius. Solar-UAV: Steigung/Durchmesser 0,6–0,8.'],
  ['propChord', 'Blatttiefe relativ zu APC', '', 0.05, 0.3, 1.6, null, 'Skaliert die Tiefenverteilung des APC 10x7E. Klapppropeller sind schlanker (0,6–0,8).'], ['propBlades', 'Blattzahl', '', 1, 2, 6],
  ['propFoil', 'Blattprofil', '', 0, 0, 0, 'propFoil', 'Generisch nach QPROP trifft dünne, gewölbte Propellerprofile am besten (Validierung). Tragflügelprofile aus der Datenbank sind für Propeller meist zu optimistisch im Widerstand und zu schwach gewölbt.'],
  ['motKv', 'Motor-Drehzahlkonstante Kv', 'U/min/V', 5, 20, 3000], ['motR', 'Wicklungswiderstand', 'Ω', 0.005, 0.005, 2], ['motI0', 'Leerlaufstrom', 'A', 0.05, 0, 10], ['motImax', 'Maximalstrom', 'A', 1, 1, 200],
  ['nCells', 'Zellen in Reihe', 's', 1, 1, 14], ['cellV', 'Zellspannung (Mittel)', 'V', 0.05, 2.5, 4.2, null, 'Li-Ion 3,6 V, LiPo 3,7 V. Begrenzt Höchstdrehzahl und Steigleistung.'], ['gearRatio', 'Getriebeuntersetzung', '', 0.1, 1, 10],
  // Struktur
  ['structMode', 'Strukturmasse', '', 0, 0, 0, 'structMode'], ['mZelle', 'Feste Strukturmasse', 'kg', 0.1, 0.2, 30],
  ['fixWing', 'Anteil Flügel an der festen Strukturmasse', '%', 1, 0, 100, null, 'Sitzt bei 40 % der Wurzeltiefe und 42 % der Halbspannweite. Gewogene Teile eintragen; zusammen mit Leitwerk und Träger höchstens 100 %, der Rest ist der Rumpf.'],
  ['fixTail', 'Anteil Leitwerk an der festen Strukturmasse', '%', 1, 0, 100, null, 'Sitzt bei 40 % der Tiefe des Höhenleitwerks.'],
  ['fixBoom', 'Anteil Leitwerksträger bzw. Rumpfröhre', '%', 1, 0, 100, null, 'Träger in seiner Mitte bzw. Rumpfröhre als Schale; der Rumpf sitzt dann im Schwerpunkt der Gondelschale. 0: wie bisher Rumpf und Träger zusammen bei 55 % der Gondellänge.'],
  ['rugged', 'Zuschlag Robustheit (Feldbetrieb)', '%', 5, 0, 200, null, 'AtlantikSolar-Bauweise ist ein Rekordflugzeug. Für Feldeinsätze, Landungen auf Wiesen und häufigen Transport 15–50 % ansetzen.'],
  ['nLimit', 'Manöver-Lastvielfaches', 'g', 0.1, 2, 9], ['safety', 'Sicherheitsfaktor', '', 0.05, 1.2, 2.5], ['vGust', 'Böen-Auslegungsgeschwindigkeit', 'm/s', 0.5, 5, 60], ['gustU', 'Böengeschwindigkeit', 'm/s', 0.5, 3, 25],
  ['gustFracD', 'Böe bei V_max (Anteil der Böengeschwindigkeit)', '%', 5, 0, 100, null, 'CS-23.333(c): bei V_D die halbe Böe (7,62 statt 15,24 m/s). Das größere Lastvielfache aus beiden Fällen gilt; 0 = aus.'],
  ['deflMax', 'Max. Durchbiegung der Spitze bei 1 g', '% b/2', 1, 2, 30], ['battInWing', 'Akku im Flügel verteilt (entlastet den Holm)', '', 0, 0, 0, 'bool'],
  ['sparType', 'Holmbauweise', '', 0, 0, 0, 'sparType'], ['sparH', 'Holmhöhe / Profildicke', '%', 1, 50, 98, null, 'Abstand der Gurtschwerpunkte in % der Profildicke am Holm (Gurte direkt unter der Haut ≈ 90–95 %).'],
  ['xSpar', 'Holmlage', '% Tiefe', 1, 15, 50, null, 'Die elastische Achse liegt knapp vor dem Holm. Liegt sie hinter dem Neutralpunkt der Profile (25 %), droht Divergenz; liegt der Profilschwerpunkt weit dahinter, sinkt die Flattergeschwindigkeit.'],
  ['capBed', 'Auflage des Druckgurts', '', 0, 0, 0, 'capBed', 'Steg: Gurt liegt auf einem Steg oder Holz gleicher Breite (I-Holm) und knittert erst weit über der Festigkeit. Kasten: Gurt spannt zwischen zwei Stegen im Abstand der Gurtbreite, innen Schaum (Plattenbeulen mit Bettung). Schaum: Gurt liegt nur auf Schaum und knittert früh (XPS etwa 130 MPa).'],
  ['capW', 'Gurtbreite', 'mm', 0.5, 2, 100, null, 'Breite eines Gurts, beim Kastenholm zugleich der Stegabstand. Mit dem Querschnitt folgt daraus die Gurtdicke.'],
  ['capCore', 'Schaum unter dem Gurt', '', 0, 0, 0, 'capCore'],
  ['matCap', 'Holmgurte', '', 0, 0, 0, 'matCap'], ['matWeb', 'Holmsteg', '', 0, 0, 0, 'matWeb'], ['matSkin', 'Nasenbeplankung (Torsionsnase)', '', 0, 0, 0, 'matSkin', 'Bestimmt die Torsionssteifigkeit und damit Torsionsfrequenz, Flatter- und Divergenzgeschwindigkeit.'], ['matBoom', 'Leitwerksträger', '', 0, 0, 0, 'matBoom'],
  ['matKnock', 'Abminderung der Festigkeit', '%', 1, 20, 100, null, 'Zulässige Gurtspannung = Kennwert × Abminderung. Handlaminat, Feuchte, Temperatur, Kerben, Streuung: 45–60 %.'],
  ['splits', 'Flügelteilung', '', 0, 0, 0, 'splits'], ['splitEta', 'Lage der Außenteilung', '× b/2', 0.02, 0.2, 0.8],
  ['capMin', 'Mindest-Gurtquerschnitt', 'mm²', 0.5, 0, 50], ['wWeb', 'Holmsteg Flächengewicht', 'kg/m²', 0.05, 0, 3], ['ribSpacing', 'Rippenabstand', 'm', 0.01, 0.05, 0.6], ['wRib', 'Rippen Flächengewicht', 'kg/m²', 0.05, 0, 3],
  ['wLE', 'Nasenbeplankung', 'kg/m²', 0.01, 0, 2], ['wSkin', 'Bespannung', 'kg/m²', 0.005, 0, 1], ['wTE', 'Endleiste und Ruder', 'kg/m', 0.005, 0, 0.5], ['mJoint', 'Beschläge je Steckung', 'kg', 0.01, 0, 1, null, 'Zusätzlich zur rechnerischen Steckungszunge: Hülsen, Stifte, Stecker, Verriegelung.'],
  ['wTail', 'Leitwerk Flächengewicht', 'kg/m²', 0.01, 0, 3], ['boomLin', 'Leitwerksträger', 'kg/m', 0.01, 0, 1],
  ['etaTailMin', 'Leitwerkswirkung bei V_max mindestens', '%', 1, 0, 95, null, 'Träger bzw. Rumpfröhre werden so steif bemessen, dass das Leitwerk bei V_max mindestens so wirkt (0 = aus).'],
  ['wFus', 'Gondel Flächengewicht', 'kg/m²', 0.05, 0, 5], ['mFusFix', 'Gondel Einbauten', 'kg', 0.01, 0, 5],
  // Akku
  ['mBatt', 'Akkumasse', 'kg', 0.05, 0, 20], ['battSpec', 'Energiedichte (Pack)', 'Wh/kg', 5, 50, 450, null, 'Ganzer Pack inkl. Halter, Verbinder und BMS. Zelle 21700 5,0 Ah ≈ 70 g ≈ 257 Wh/kg, Molicel M65A 6,5 Ah ≈ 74,5 g ≈ 314 Wh/kg; der ganze Pack hat 8–15 % weniger. Genauer: Akku aus Zellen.'],
  ['battNP', 'Akku aus Zellen: Zellen parallel', '', 1, 0, 20, null, '0: Akku als Masse × Energiedichte des ganzen Packs. Ab 1: Pack aus Zellen in Reihe (Zellen in Reihe, Antrieb) × Zellen parallel; Masse, Energie und Ladung folgen aus den Zelldaten. Beispiel 6S6P aus 21700-Zellen: 6.'],
  ['battCellAh', 'Zellladung', 'Ah', 0.05, 0.1, 50, null, 'Nennladung einer Zelle laut Datenblatt. 21700: 4–5 Ah, Molicel M65A 6,5 Ah.'],
  ['battCellG', 'Zellmasse', 'g', 0.5, 1, 2000, null, '21700: 68–75 g, Molicel M65A 74,5 g.'],
  ['battPackG', 'Halter, BMS und Verbinder', 'g', 5, 0, 5000, null, 'Alles am Pack außer den Zellen: Zellhalter, Nickelstreifen, Schutzschaltung, Kabel, Stecker, Hülle.'],
  ['reserve', 'Reserve bei Landung', '%', 1, 0, 60], ['etaCharge', 'Ladewirkungsgrad', '%', 0.5, 70, 100], ['etaDischarge', 'Entladewirkungsgrad', '%', 0.5, 70, 100],
  ['battHealth', 'Alterung (Restkapazität)', '%', 1, 50, 100], ['battTempCoef', 'Kapazitätsverlust unter 20 °C', '%/K', 0.1, 0, 3], ['battHeat', 'Akku wärmer als Umgebung', 'K', 1, 0, 40, null, 'Isolierung, Eigenwärme und Heizung. Bestimmt Kapazität in der kältesten Nachtstunde.'],
  ['battRAh', 'Spezifischer Innenwiderstand', 'Ω·Ah', 0.01, 0.005, 2, null, 'Gleichstrom-Innenwiderstand einer Zelle mal ihrer Kapazität, bei 50 % Ladung und Akkutemperatur. Hochenergie-Rundzellen 0,1–0,2 Ω·Ah, Hochstrom-LiPo 0,02–0,05 Ω·Ah. Steigt bei Kälte stark an.'],
  ['hStore', 'Energie in der Höhe speichern bis', 'm über Einsatzhöhe', 10, 0, 2000, null, 'Solarüberschuss, den der Akku nicht mehr aufnimmt, hebt das Flugzeug; abends gleitet es zurück, bevor der Akku entladen wird. 0 heißt aus. Höhengrenze der Betriebsgenehmigung beachten.'],
  ['chargeC', 'Max. Laderate', 'C', 0.05, 0.1, 3], ['noColdCharge', 'Nicht unter 0 °C laden', '', 0, 0, 0, 'bool'],
  ['etaBus', 'Wirkungsgrad der Spannungswandler (Bordnetz)', '%', 0.5, 50, 100, null, 'Bordgeräte hängen über Wandler (5 V, 12 V, Servo-BEC) am Akku. Ihre Leistung kommt mit diesem Wirkungsgrad aus dem Akku. Gute Schaltwandler 88–94 %. 100 heißt: Leistungen der Komponenten schon am Akku gemessen (so bei AtlantikSolar und Sky-Sailor).'],
  ['pEscIdle', 'Leerlauf Motorregler', 'W', 0.1, 0, 20, null, 'Eigenverbrauch des Reglers (Logik, Treiber, Kühlung), läuft dauernd. Typisch 0,5–1,5 W. 0 heißt: im Reglerwirkungsgrad enthalten.'],
  // Solar
  ['solarMode', 'Zellbelegung', '', 0, 0, 0, 'solarMode', 'Ganze Zellen: so viele, wie im Zellband und zwischen den Freiräumen auf den Flügel passen. Das Zellband folgt aus der zulässigen Biegung der Zellen auf der Profiloberseite (je Profil und Flügeltiefe). Feste Anzahl: von der Wurzel nach außen. Fläche frei: nur für Vergleichsrechnungen, ohne Prüfung auf ganze Zellen.'],
  ['cellType', 'Zelle', '', 0, 0, 0, 'cellType', 'Nur quadratische Zellen, wie man sie bekommt. SunPower E60 (AtlantikSolar) und C60: 125 × 125 mm, Ecken vom 160-mm-Ingot abgeschnitten (153,3 cm²), 165 µm dick; C60 21,8–22,5 %, U_MPP 0,574–0,582 V; AtlantikSolar maß 23,7 % auf Modulebene. Eigene Zelle: Kantenlänge, Ingot-Durchmesser und Dicke eingeben.'],
  ['modType', 'Modulformat', '', 0, 0, 0, 'modType', 'Die Zellen sitzen in rechteckigen, laminierten Modulen. Ein Modul ist gerade: es muss auf ganzer Länge ins Zellband passen, überquert keine Teilung und kein Ruder und darf höchstens 10° gegen die Querachse gedreht sein. AtlantikSolar (ETH): zwei Zellreihen über die ganze Spannweite, Streifen eine Zelle tief (Kalibriermodul 125 × 750 mm, also 6 Zellen).'],
  ['modCells', 'Zellen je Modul in Spannweitenrichtung höchstens', '', 1, 1, 40, null, 'Länge des längsten Moduls. AtlantikSolar: 6 Zellen im Kalibriermodul, Teilflächen mit 12 und 20 Zellen am Flugzeug.'],
  ['modMin', 'Zellen je Modul mindestens', '', 1, 1, 40, null, 'Kürzere Module für Reste an Spitze, Ruder und Teilung. Gleich der Höchstzahl, wenn nur ein Modultyp gefertigt oder gekauft wird.'],
  ['modRows', 'Zellen je Modul in Flugrichtung', '', 1, 1, 4, null, 'Tiefe des Moduls in Zellen. Mehr als eine Zelle: das Modul muss als Ganzes ins Zellband passen.'],
  ['modEdge', 'Modulrand je Seite', 'mm', 0.5, 0, 30, null, 'Laminat über die Zellen hinaus (Folie, Kante, Klebefläche).'],
  ['modGap', 'Abstand zwischen Modulen', 'mm', 0.5, 0, 50, null, 'Fuge zwischen zwei Modulen (Stecker, Kabel, Wärmedehnung).'],
  ['cellA', 'Kantenlänge der Zelle', 'mm', 0.5, 20, 300], ['cellD', 'Ingot-Durchmesser', 'mm', 1, 0, 425, null, 'Pseudoquadratische Zellen: Durchmesser des Kreises, der die Ecken abschneidet. 0 heißt volles Quadrat.'], ['cellThk', 'Zelldicke', 'µm', 5, 30, 1000], ['cellVmp', 'Zellspannung im MPP', 'V', 0.01, 0.1, 5],
  ['cellMount', 'Einbau der Module', '', 0, 0, 0, 'cellMount', 'Gebogen: jede Zelle folgt der gewölbten Oberseite, die Kontur bleibt glatt; Grenzen sind Stich und Randdehnung der Zelle. Eben: jedes Modul liegt als gerade Sehne auf der Oberseite (Vorder- und Hinterkante auf der Kontur), das Profil bekommt ebene Abschnitte mit Knicken an den Modulkanten. Die Polaren dieses Facettenprofils rechnet NeuralFoil im Browser nach; angenommen wird Umschlag an der Vorderkante des ersten Moduls. Der Vergleich in der Ansicht Solar zeigt beide Einbauarten nebeneinander.'],
  ['facetDev', 'Ebenes Modul: größte Abweichung von der Kontur', '% der Tiefe', 0.1, 0.1, 5, null, 'Stich zwischen ebenem Modul und Profiloberseite. Je größer, desto weiter vorn und hinten passen Module, desto stärker ändert sich aber das Profil (dünner, weniger gewölbt, größere Knicke). 1,5 % sind bei 30 cm Tiefe 4,5 mm. Bei einem Modul der Länge l folgt der Knick an seinen Kanten etwa zu 4·δ/l.'],
  ['cellBend', 'Biegung je Zelle höchstens', '% Stich/Länge', 0.5, 0.5, 50, null, 'Stich der gebogenen Zelle (größter Abstand von der Sehne) bezogen auf ihre Länge in Flugrichtung. 10 % entspricht einem Biegeradius von 1,25 Zelllängen (156 mm bei 125 mm). Bestimmt mit der Dehnung, wie weit vorn und hinten auf jedem Profil Zellen liegen können.'],
  ['cellStrain', 'Zulässige Randdehnung der Zelle', '%', 0.01, 0.01, 2, null, 'Örtliche Biegung: ε = κ·t/2 mit der größten örtlichen Krümmung κ der Oberseite über die Zelle. 0,10 % entspricht 136 MPa bei E = 130 GPa, der Spannung, die 95 % der Siliziumzellen aushalten (Rion u. a. 2009); bei 165 µm Dicke ein Biegeradius von 83 mm. Begrenzt die Zellen vor allem an der Profilnase.'],
  ['cellOrient', 'Ausrichtung der Zellen', '', 0, 0, 0, 'cellOrient'],
  ['nCellsWing', 'Zellen auf dem Flügel (gesamt)', '', 2, 0, 4000, null, 'Beide Hälften zusammen, von der Wurzel nach außen belegt.'],
  ['cellGap', 'Zellabstand', 'mm', 0.5, 0, 20, null, 'Platz für Verbinder und Wärmedehnung, laminiert meist 1–3 mm.'],
  ['cellRootGap', 'Freiraum an der Wurzel', 'm ab Rumpfmitte', 0.01, 0, 1, null, 'Rumpf, Flügelauflage und Steckung. Gondel mit 16 cm Durchmesser: etwa 0,1 m.'],
  ['cellTipGap', 'Freiraum an der Spitze', 'm', 0.01, 0, 1], ['cellJointGap', 'Freiraum an der Außenteilung', 'm', 0.005, 0, 0.3, null, 'Breite der zellfreien Zone um die äußere Flügelteilung (Endrippen, Steckung, Stecker).'],
  ['cellsOnCtrl', 'Zellen auch auf Quer- und Höhenruder', '', 0, 0, 0, 'bool'],
  ['solarArea', 'Zellfläche Flügel', 'm²', 0.01, 0, 6], ['cellEff', 'Zellwirkungsgrad', '%', 0.1, 5, 35, null, 'Bei 25 °C und 1000 W/m², bezogen auf die Zellfläche. AtlantikSolar maß an seinen eingekapselten E60-Modulen 23,7 % (dann Laminatverlust 0, er ist enthalten).'], ['solarAreal', 'Flächengewicht Modul', 'kg/m²', 0.01, 0.1, 3, null, 'Laminiertes Modul je Modulfläche (Zellen, Verbinder, Folie, Träger). AtlantikSolar (E60, Folienfront, Kevlarträger) gemessen 590 g/m² (Oettershagen 2018, Tab. 4.1). Die Module ersetzen dort die Bespannung: unter ihnen rechnet die Struktur keine Haut.'],
  ['solarGeom', 'Einstrahlungsmodell', '', 0, 0, 0, 'solarGeom'], ['camberEta', 'Pauschaler Wölbungsfaktor', '%', 0.5, 50, 100],
  ['cellX0', 'Zellen frühestens ab Tiefe', '%', 1, 0, 60, null, 'Zusätzliche Grenze vorn, z. B. für einen Nasenkasten. 0 heißt: nur die Biegung begrenzt.'], ['cellX1', 'Zellen spätestens bis Tiefe', '%', 1, 30, 100, null, 'Hinterste Zellkante, z. B. vor der Endleiste. Ohne Freigabe enden die Zellen außerdem vor der Querruderachse.'], ['stringLayout', 'Verschaltung', '', 0, 0, 0, 'stringLayout', 'In Tiefenrichtung verschaltete Strings begrenzt die schlechtest beschienene Zelle.'],
  ['bypass', 'Verschattete Zellen', '', 0, 0, 0, 'bypass', 'Mit Bypassdiode je Zelle verliert ein Strang etwa die verschattete Fläche. Ohne Bypassdioden bestimmt die am stärksten verschattete Zelle den Strom des ganzen Strangs (je Flügelhälfte bzw. Höhenleitwerk ein Strang); das ist der ungünstigste Fall.'],
  ['mpptEff', 'MPPT-Wirkungsgrad', '%', 0.5, 80, 100], ['laminateLoss', 'Verlust Laminat/Folie', '%', 0.5, 0, 20, null, '0, wenn der Wirkungsgrad schon am fertigen Modul gemessen ist (AtlantikSolar 23,7 %).'], ['wiringLoss', 'Verlust Leitungen, Fehlanpassung', '%', 0.5, 0, 20], ['soiling', 'Verschmutzung', '%', 0.5, 0, 20],
  ['tempCoef', 'Temperaturkoeffizient', '%/K', 0.01, 0, 1, null, 'Leistungsverlust je Kelvin über 25 °C. SunPower E60: 0,3 %/K (Datenblatt, Oettershagen 2018).'], ['cellHeat', 'Zellerwärmung', 'K/(W/m²)', 0.001, 0, 0.06, null, '0,02 heißt 20 K über Luft bei 1000 W/m². Fahrtwind kühlt die Zellen: AtlantikSolar maß im Flug höchstens rund 12 K (0,012).'], ['albedo', 'Bodenreflexion (Albedo)', '', 0.01, 0, 0.9],
  // Umgebung
  ['date', 'Auslegungstag', '', 0, 0, 0, 'date'], ['lat', 'Breite', '°', 0.1, -66, 66], ['lon', 'Länge', '°', 0.1, -180, 180], ['tz', 'Zeitzone', '', 0, 0, 0, 'tz'],
  ['tMax', 'Lufttemperatur Maximum (Boden)', '°C', 1, -30, 50], ['tMin', 'Lufttemperatur Minimum (Boden)', '°C', 1, -40, 40], ['sky', 'Einstrahlung relativ zu klarem Himmel', '%', 5, 10, 120],
  // Wetter
  ['weather', 'Wetterdaten für die Jahresstatistik', '', 0, 0, 0, 'weather'], ['genYears', 'Simulierte Jahre (Generator)', '', 1, 1, 50], ['genSeed', 'Startwert Zufall', '', 1, 1, 9999],
  ['wind10', 'Mittlerer Wind in 10 m', 'm/s', 0.5, 0, 25], ['hellmann', 'Hellmann-Exponent', '', 0.01, 0.05, 0.5, null, 'Offenes Land 0,14–0,2, Wald und Hügel 0,25–0,35.'], ['weibullK', 'Weibull-Formfaktor', '', 0.1, 1.1, 4],
  // Einsatz
  ['tStart', 'Start', '', 0, 0, 0, 'time'], ['tEnd', 'Landung', '', 0, 0, 0, 'time'], ['tExcReq', 'Geforderte Excess Time', 'h', 0.1, 0, 12, null, 'ETH-Robustheitsmaß: Restflugzeit am Morgen. AtlantikSolar forderte rund 7 h für Dauerflug mit Schlechtwetterreserve.'],
  ['turbLevel', 'Turbulenz (MIL-F-8785C)', '', 0, 0, 0, 'turbLevel'],
  ['apBand', 'Bandbreite des Autopiloten', 'rad/s', 0.1, 0.1, 10, null, 'Lage und Bahn hält der Autopilot unterhalb dieser Kreisfrequenz; darüber wirkt die Turbulenz ungeregelt auf die Kamera. Kleine Flugzeuge 1–3 rad/s.'],
  ['irTau', 'Wärmebild Zeitkonstante', 'ms', 0.5, 0.5, 50, null, 'Thermische Zeitkonstante des Mikrobolometers, typisch 8–12 ms. Wirkt für die Bewegungsunschärfe wie eine Belichtungszeit.'],
  ['rgbExp', 'RGB Belichtungszeit', 'ms', 0.05, 0.02, 50, null, 'Bei Tag 0,5–2 ms, in der Dämmerung deutlich länger.'],
  ['irHFOV', 'Wärmebild Bildwinkel horizontal', '°', 1, 5, 120], ['irRes', 'Wärmebild Pixel horizontal', 'px', 1, 80, 2000], ['irResV', 'Wärmebild Pixel vertikal', 'px', 1, 60, 2000], ['irNETD', 'Wärmebild NETD', 'mK', 5, 10, 200],
  ['rgbHFOV', 'RGB Bildwinkel horizontal', '°', 1, 5, 120], ['rgbRes', 'RGB Pixel horizontal', 'px', 10, 320, 12000], ['rgbResV', 'RGB Pixel vertikal', 'px', 10, 240, 9000],
  ['overlap', 'Seitliche Überlappung', '%', 5, 0, 80], ['areaKm2', 'Zu überwachende Fläche', 'km²', 1, 0.1, 5000], ['legKm', 'Länge der Suchbahnen', 'km', 0.5, 0.2, 50],
  ['fireT', 'Brandtemperatur', 'K', 50, 450, 1500], ['bgT', 'Hintergrund', 'K', 1, 250, 340], ['clutterDT', 'Erkennungsschwelle über Hintergrund', 'K', 1, 1, 60, null, 'Sonnenbeschienene Felsen und Dächer erreichen 20–40 K über Umgebung. Die Schwelle bestimmt Fehlalarme.'], ['fireRef', 'Bezugsbrand für max. Flughöhe', 'm²', 0.1, 0.01, 100],
  // SORA
  ['density', 'Bevölkerungsdichte im Betriebsgebiet', '', 0, 0, 0, 'density'], ['m1a', 'M1(A) Abschirmung', '', 0, 0, 0, 'm1a'], ['m1b', 'M1(B) Betriebliche Beschränkungen', '', 0, 0, 0, 'm1b'], ['m1c', 'M1(C) Bodenbeobachtung', '', 0, 0, 0, 'm1c'], ['m2', 'M2 Fallschirm', '', 0, 0, 0, 'm2'],
  ['aec', 'Luftraum (Begegnungsklasse AEC)', '', 0, 0, 0, 'aec'], ['arcStrat', 'Strategische Luftrisiko-Minderung', '', 0, 0, 0, 'arcStrat'], ['opsRadius', 'Radius Betriebsgebiet', 'km', 0.5, 0.1, 100],
  // Fit
  ['fitM', 'Masse bei den Messflügen', 'kg', 0.1, 0.5, 50], ['fitRho', 'Luftdichte bei den Messflügen', 'kg/m³', 0.01, 0.5, 1.4]
].forEach(([k, l, u, step, min, max, sel, help]) => { PM[k] = { k, l, u, step, min, max, sel, help }; });

const FORMS = {
  quick: ['span', 'area', 'airfoil', 'v', 'mBatt', 'cellType', 'solarArea', 'date', 'lat', 'tStart', 'tEnd', 'tMax', 'tMin'],
  wing: ['span', 'area', 'planform', 'taper', 'centerFrac', 'washout', 'dihedral', 'sweep', 'airfoil', 'transition', 'cellMount', 'reTipMin'],
  tail: ['tailAirfoil', 'tailArm', 'vH', 'vV', 'arH', 'arV', 'zTail', 'etaTail', 'fusL', 'fusD', 'boomD', 'fusFlow', 'kInt', 'kDrag'],
  config: ['fusType', 'motorPos', 'tailType', 'zTail', 'fusL', 'fusD', 'coneD', 'boomD', 'tailArm', 'clrRad', 'clrAx'],
  layout: ['trimMode', 'smTarget', 'xWingLE', 'xBatt', 'zBatt', 'battL', 'battW', 'battH', 'battInWing', 'mAntrieb', 'payloadExtra'],
  layout2: ['htSolar', 'zTail', 'etaTail', 'tailArm', 'vH', 'fusL'],
  wire: ['wireModel', 'mWireFix', 'wireExtra', 'wireDropSol', 'nAilSeg', 'ailEta0', 'ailEta1'],
  ctrl: ['ailEta0', 'ailEta1', 'ailCf', 'ailMax', 'nAilSeg', 'elevCf', 'elevPivot', 'elevMax', 'rudCf', 'rudMax', 'vCross', 'cgTol', 'nCtrl', 'vH', 'vV'],
  ground: ['landGear', 'vSink', 'skidStroke', 'skidH', 'bellyStroke', 'skidCdA', 'wBelly', 'landPitch', 'launch', 'launchRail', 'launchAngle', 'vHand', 'vLaunchK', 'nLaunchMax'],
  dyn: ['dihedral', 'sweep', 'vV', 'arV', 'vH', 'tailArm', 'smTarget', 'v'],
  flight: ['v', 'vmax', 'mtomLimit', 'turnFrac', 'bank', 'hAGL', 'alt', 'turbDay', 'powerModel', 'pMeas', 'mMeas', 'rhoMeas', 'zuschlag'],
  prop: ['propModel', 'etaTotal', 'propD', 'nProp', 'etaProfile', 'etaMotor', 'etaEsc', 'etaGear', 'mAntrieb'],
  propb: ['propModel', 'propGeom', 'propD', 'propPitch', 'propChord', 'propBlades', 'propFoil'],
  motor: ['motKv', 'motR', 'motI0', 'motImax', 'nCells', 'cellV', 'gearRatio', 'etaEsc', 'etaGear', 'mAntrieb'],
  struct: ['structMode', 'mZelle', 'fixWing', 'fixTail', 'fixBoom', 'rugged', 'nLimit', 'safety', 'vGust', 'gustU', 'gustFracD', 'deflMax', 'battInWing'],
  struct2: ['sparType', 'sparH', 'xSpar', 'capBed', 'capW', 'capCore', 'capMin', 'wWeb', 'ribSpacing', 'wRib', 'wLE', 'wSkin', 'wTE', 'mJoint', 'wTail', 'boomLin', 'etaTailMin', 'wFus', 'wCone', 'mFusFix'],
  mat: ['matCap', 'matWeb', 'matSkin', 'matBoom', 'matKnock', 'sparType', 'xSpar', 'capBed', 'capW', 'capCore', 'vmax'],
  split: ['splits', 'splitEta', 'mJoint'],
  vib: ['wCtrl', 'ctrlXcg', 'ctrlBal', 'kServo', 'gvtAil', 'gvtElev', 'gvtRud', 'gvtB1', 'gvtT1', 'gvtFin', 'gvtHT'],
  env: ['date', 'tz', 'lat', 'lon', 'alt', 'hAGL', 'tMax', 'tMin', 'sky'],
  batt: ['battNP', 'mBatt', 'battSpec', 'battCellAh', 'battCellG', 'battPackG', 'reserve', 'battHealth', 'etaCharge', 'etaDischarge', 'battTempCoef', 'battHeat', 'chargeC', 'noColdCharge', 'nCells', 'cellV', 'battRAh', 'hStore', 'etaBus', 'pEscIdle'],
  bus: ['etaBus', 'pEscIdle'],
  solar: ['solarMode', 'cellType', 'cellA', 'cellD', 'cellThk', 'cellVmp', 'modType', 'modCells', 'modMin', 'modRows', 'modEdge', 'modGap', 'nCellsWing', 'solarArea', 'cellMount', 'facetDev', 'cellBend', 'cellStrain', 'cellX0', 'cellX1', 'cellGap', 'cellRootGap', 'cellTipGap', 'cellJointGap', 'cellsOnCtrl', 'cellEff', 'solarAreal', 'solarGeom', 'camberEta', 'stringLayout', 'bypass'],
  solar2: ['mpptEff', 'laminateLoss', 'wiringLoss', 'soiling', 'tempCoef', 'cellHeat', 'albedo'],
  wx: ['weather', 'genYears', 'genSeed'],
  wind: ['wind10', 'hellmann', 'weibullK'],
  mission: ['tStart', 'tEnd', 'tExcReq', 'hAGL', 'v', 'areaKm2', 'legKm', 'overlap'],
  sensor: ['irHFOV', 'irRes', 'irResV', 'irNETD', 'irTau', 'rgbHFOV', 'rgbRes', 'rgbResV', 'rgbExp'],
  turb: ['turbLevel', 'apBand', 'wind10', 'hellmann'],
  fire: ['fireT', 'bgT', 'clutterDT', 'fireRef'],
  sora: ['density', 'm1a', 'm1b', 'm1c', 'm2', 'aec', 'arcStrat', 'vmax', 'opsRadius'],
  fit: ['fitM', 'fitRho']
};
// Felder, die nur in bestimmten Modi gelten
const SHOW_IF = {
  taper: P => P.planform === 'taper' || P.planform === 'rect_taper', centerFrac: P => P.planform === 'rect_taper',
  pMeas: P => P.powerModel === 'mess', mMeas: P => P.powerModel === 'mess', rhoMeas: P => P.powerModel === 'mess',
  etaTotal: P => P.propModel === 'eta', propD: P => P.propModel !== 'eta' && P.propGeom !== 'apc10x7', nProp: P => P.propModel === 'model', etaProfile: P => P.propModel === 'model', etaMotor: P => P.propModel === 'model', etaEsc: P => P.propModel !== 'eta', etaGear: P => P.propModel !== 'eta',
  mZelle: P => P.structMode === 'fix', fixWing: P => P.structMode === 'fix', fixTail: P => P.structMode === 'fix', fixBoom: P => P.structMode === 'fix', rugged: P => P.structMode !== 'fix', nLimit: P => P.structMode !== 'fix', safety: P => P.structMode !== 'fix', vGust: P => P.structMode !== 'fix', gustU: P => P.structMode !== 'fix', gustFracD: P => P.structMode !== 'fix', deflMax: P => P.structMode !== 'fix',
  camberEta: P => P.solarGeom === 'flach', stringLayout: P => P.solarGeom !== 'flach',
  cellX0: P => P.solarGeom !== 'flach' || P.solarMode !== 'area', cellX1: P => P.solarGeom !== 'flach' || P.solarMode !== 'area',
  solarArea: P => P.solarMode === 'area', nCellsWing: P => P.solarMode === 'count',
  cellA: P => P.cellType === 'custom', cellD: P => P.cellType === 'custom', cellThk: P => P.cellType === 'custom', cellVmp: P => P.cellType === 'custom',
  cellBend: P => P.solarMode !== 'area' && P.cellMount !== 'flat', cellStrain: P => P.solarMode !== 'area' && P.cellMount !== 'flat',
  cellMount: P => P.solarMode !== 'area', facetDev: P => P.solarMode !== 'area' && P.cellMount === 'flat', transition: P => P.solarMode === 'area' || P.cellMount !== 'flat',
  cellOrient: () => false, modType: P => P.solarMode !== 'area', modCells: P => P.solarMode !== 'area' && P.modType !== 'cell', modMin: P => P.solarMode !== 'area' && P.modType !== 'cell',
  modRows: P => P.solarMode !== 'area' && P.modType === 'custom', modEdge: P => P.solarMode !== 'area' && P.modType !== 'cell', modGap: P => P.solarMode !== 'area' && P.modType !== 'cell', cellGap: P => P.solarMode !== 'area', cellRootGap: P => P.solarMode !== 'area', cellTipGap: P => P.solarMode !== 'area',
  cellJointGap: P => P.solarMode !== 'area' && (P.splits === 'outer' || P.splits === 'both'), cellsOnCtrl: P => P.solarMode !== 'area',
  genYears: P => P.weather === 'gen', genSeed: P => P.weather === 'gen',
  coneD: P => P.fusType === 'glider', wCone: P => P.fusType === 'glider', boomD: P => P.fusType !== 'glider', boomLin: P => P.fusType !== 'glider', etaTailMin: P => P.structMode !== 'fix',
  capBed: P => P.structMode !== 'fix' && P.sparType !== 'tube', capW: P => P.structMode !== 'fix' && P.sparType !== 'tube', capCore: P => P.structMode !== 'fix' && P.sparType !== 'tube' && P.capBed !== 'web',
  mWireFix: P => P.wireModel === 'fix', wireExtra: P => P.wireModel !== 'fix', wireDropSol: P => P.wireModel !== 'fix',
  skidStroke: P => P.landGear === 'skid', skidH: P => P.landGear === 'skid', skidCdA: P => P.landGear === 'skid', bellyStroke: P => P.landGear === 'belly', wBelly: P => P.landGear === 'belly',
  launchRail: P => P.launch === 'catapult', launchAngle: P => P.launch === 'catapult', nLaunchMax: P => P.launch === 'catapult', vHand: P => P.launch === 'hand',
  battL: P => !P.battInWing, battW: P => !P.battInWing, battH: P => !P.battInWing,
  xWingLE: P => P.trimMode !== 'wing', xBatt: P => !(P.trimMode === 'battery' || P.battInWing), smTarget: P => P.trimMode !== 'none',
  splitEta: P => P.splits === 'outer' || P.splits === 'both',
  mBatt: P => !(P.battNP > 0), battSpec: P => !(P.battNP > 0), battCellAh: P => P.battNP > 0, battCellG: P => P.battNP > 0, battPackG: P => P.battNP > 0,
  propPitch: P => P.propGeom !== 'apc10x7', propChord: P => P.propGeom !== 'apc10x7', propBlades: P => P.propGeom !== 'apc10x7'
};
function selOptions(key) {
  if (key === 'airfoil' || key === 'tailAirfoil') {
    const tail = key === 'tailAirfoil', cats = {};
    for (const f of AF.db.foils) if (!!f.tail === tail) (cats[f.cat] = cats[f.cat] || []).push(f);
    return Object.entries(cats).map(([c, fs]) => `<optgroup label="${esc(c)}">${fs.map(f => `<option value="${esc(f.key)}">${esc(f.name)} · ${nf(f.t * 100, 1)} %</option>`).join('')}</optgroup>`).join('');
  }
  if (key === 'propFoil') return `<option value="qprop">Generisch (QPROP, Drela)</option><optgroup label="Profildatenbank">${AF.db.foils.map(f => `<option value="${esc(f.key)}">${esc(f.name)}</option>`).join('')}</optgroup>`;
  if (MAT_SEL[key]) return MAT_SEL[key].map(k => `<option value="${k}">${esc(MAT[k].name)}</option>`).join('');
  if (key === 'density') return DENS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  if (key === 'aec') return AEC.map(([n, l, a]) => `<option value="${n}">AEC ${n}: ${esc(l)} (ARC-${a})</option>`).join('');
  if (MITIG[key]) return MITIG[key].opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  return (SEL[key] || []).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
}
function fieldHTML(k, form) {
  const m = PM[k]; if (!m) return '';
  const id = `f-${form}-${k}`, help = m.help ? `<span class="help">${esc(m.help)}</span>` : '';
  const lab = `${esc(m.l)}${m.u ? ` <span class="u">${esc(m.u)}</span>` : ''}`;
  const rq = `<button type="button" class="rq-btn" data-rq="${k}" aria-label="Anforderung oder Kommentar: ${esc(m.l)}"></button>`;
  const wide = ['airfoil', 'tailAirfoil', 'planform', 'transition', 'powerModel', 'propModel', 'structMode', 'solarGeom', 'stringLayout', 'solarMode', 'cellType', 'modType', 'cellMount', 'cellOrient', 'weather', 'density', 'aec', 'arcStrat', 'm1a', 'm1b', 'm1c', 'm2', 'bypass', 'sparType', 'fusFlow', 'tz', 'motorPos', 'fusType', 'tailType', 'landGear', 'launch', 'wireModel', 'trimMode', 'splits', 'matCap', 'matWeb', 'matSkin', 'matBoom', 'propGeom', 'propFoil'].includes(k) || m.help ? ' wide' : '';
  if (m.sel === 'bool') return `<div class="field chk wide" data-fk="${k}"><input type="checkbox" id="${id}" data-k="${k}"><label for="${id}">${lab}</label>${rq}${help}</div>`;
  if (m.sel === 'date') return `<div class="field" data-fk="${k}"><label for="${id}">${lab}</label>${rq}<input type="date" id="${id}" data-k="${k}"></div>`;
  if (m.sel === 'time') return `<div class="field" data-fk="${k}"><label for="${id}">${lab}</label>${rq}<input type="time" id="${id}" data-k="${k}"></div>`;
  if (m.sel) return `<div class="field${wide}" data-fk="${k}"><label for="${id}">${lab}</label>${rq}<select id="${id}" data-k="${k}">${selOptions(m.sel === true ? k : m.sel)}</select>${help}</div>`;
  return `<div class="field${wide}" data-fk="${k}"><label for="${id}">${lab}</label>${rq}<input type="number" id="${id}" data-k="${k}" step="${m.step}" min="${m.min}" max="${m.max}" inputmode="decimal">${help}</div>`;
}
function buildForms() {
  $$('[data-form]').forEach(el => { const f = el.dataset.form; el.innerHTML = (FORMS[f] || []).map(k => fieldHTML(k, f)).join(''); });
  fillForms();
}
function fillForms() {
  const P = S.params;
  $$('[data-k]').forEach(el => {
    const k = el.dataset.k, v = P[k];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (document.activeElement !== el) el.value = v == null ? '' : String(v);
  });
  $$('[data-fk]').forEach(el => { const f = SHOW_IF[el.dataset.fk]; el.hidden = f ? !f(P) : false; });
  if (typeof reqDecorate === 'function') reqDecorate();
}
function readField(el) {
  const k = el.dataset.k, m = PM[k];
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number') { const x = Number(el.value); if (el.value === '' || !fin(x)) return undefined; return x; }
  const def = DEFAULT_PARAMS[k];
  if (typeof def === 'number') { const x = Number(el.value); return fin(x) ? x : undefined; }
  return el.value;
}
document.addEventListener('input', e => {
  const el = e.target; if (!el.dataset || !el.dataset.k) return;
  const v = readField(el); if (v === undefined) return;
  S.params[el.dataset.k] = v;
  // gleiche Größe in anderen Formularen nachziehen
  $$(`[data-k="${el.dataset.k}"]`).forEach(o => { if (o !== el) { if (o.type === 'checkbox') o.checked = !!v; else o.value = String(v); } });
  if (['planform', 'powerModel', 'propModel', 'structMode', 'solarGeom', 'weather', 'motorPos', 'fusType', 'tailType', 'landGear', 'launch', 'wireModel', 'trimMode', 'battInWing', 'splits', 'propGeom', 'solarMode', 'cellType', 'modType', 'cellMount', 'sparType', 'capBed', 'battNP'].includes(el.dataset.k)) fillForms();
  if (el.dataset.k === 'weather') onWeatherChange();
  markPreset(); schedule();
});
document.addEventListener('change', e => { const el = e.target; if (el.dataset && el.dataset.k && el.type === 'number') { const v = readField(el); if (v === undefined) el.value = String(S.params[el.dataset.k]); } });

/* ---------- Zustand ---------- */
const STORE_KEY = 'waldbrand-uav-v5', OLD_KEY = 'waldbrand-uav-budget-v1', VIEW_KEY = 'waldbrand-uav-v5-view';
let S = null;
// Zustand (Dokument): Eingaben, Komponenten, Wettergenerator, eigene Wetterdatei, Anforderungen, Kommentare, Angaben zum Modell
// dc: Ergebnis von Digital DATCOM (ui-datcom.js, kompakt; nie die STEP-Datei selbst)
// Version 9: Bordnetz mit Wandlerwirkungsgrad und Reglerleerlauf, Grundlast p0 der Komponenten
function defaultState() { return { v: 9, params: { ...DEFAULT_PARAMS }, comps: DEFAULT_COMPS.map(c => ({ ...c })), gen: null, wx: null, req: {}, notes: {}, meta: { name: '', knapp: 5 }, preset: 'design', dc: null }; }
const TXT = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const REQ_KEY = /^(p|m):[A-Za-z0-9_]{1,40}$/, NOTE_KEY = /^((p|m|c):[A-Za-z0-9_-]{1,60}|model)$/;
function sanitizeReq(raw) {
  const out = {}; if (!raw || typeof raw !== 'object') return out;
  for (const [k, r] of Object.entries(raw)) {
    if (!REQ_KEY.test(k) || !r || typeof r !== 'object') continue;
    const [kind, key] = k.split(':');
    if (kind === 'p' && !(key in DEFAULT_PARAMS)) continue;
    if (kind === 'm' && !KENN_BY[key]) continue;
    const num = x => (x === null || x === undefined || x === '' || !fin(Number(x)) ? null : Number(x));
    const o = { min: num(r.min), max: num(r.max), by: TXT(r.by, 60), ts: fin(Number(r.ts)) ? Number(r.ts) : 0 };
    if (kind === 'p') {
      o.fix = !!r.fix;
      if (o.fix) { const d = DEFAULT_PARAMS[key]; o.val = typeof d === 'number' ? num(r.val) : typeof d === 'boolean' ? !!r.val : r.val == null ? null : String(r.val).slice(0, 80); }
      o.allow = Array.isArray(r.allow) ? r.allow.slice(0, 50).map(x => String(x).slice(0, 80)) : null;
      if (!o.fix && o.min === null && o.max === null && !(o.allow && o.allow.length)) continue;
    } else if (o.min === null && o.max === null) continue;
    out[k] = o;
  }
  return out;
}
function sanitizeNotes(raw) {
  const out = {}; if (!raw || typeof raw !== 'object') return out;
  for (const [k, list] of Object.entries(raw)) {
    if (!NOTE_KEY.test(k) || !Array.isArray(list)) continue;
    const l = list.filter(n => n && typeof n === 'object' && typeof n.text === 'string' && n.text.trim()).slice(-200)
      .map(n => ({ id: TXT(String(n.id || ''), 40) || Math.random().toString(36).slice(2, 10), text: n.text.slice(0, 2000), by: TXT(n.by, 60), ts: fin(Number(n.ts)) ? Number(n.ts) : 0 }));
    if (l.length) out[k] = l;
  }
  return out;
}
function sanitizeWx(w) {
  if (!w || typeof w !== 'object' || typeof w.data !== 'string' || w.data.length < 1000 || w.data.length > 200000 || !/^[A-Za-z0-9+/=]+$/.test(w.data)) return null;
  const n = x => (fin(Number(x)) ? Number(x) : 0);
  return { key: 'upload', name: TXT(w.name, 160) || 'Eigene Datei', lat: n(w.lat), lon: n(w.lon), elev: n(w.elev), utc: n(w.utc), tc: fin(Number(w.tc)) ? Number(w.tc) : 0.5, src: TXT(w.src, 160), data: w.data };
}
// Ältere Stände (bis Version 6): vier Motoranordnungen und Trägerzahl auf die neuen Varianten abbilden
function migrateParams(p) {
  const o = { ...p };
  if (o.fusType === undefined && Number(o.nBooms) >= 2) o.fusType = 'twin';
  if (o.motorPos === 'pod') o.motorPos = 'pusher';
  else if (o.motorPos === 'tail') o.motorPos = 'fin';
  else if (o.motorPos === 'wing') o.motorPos = 'nose';
  if (o.mGear !== undefined && o.landGear === undefined) o.landGear = Number(o.mGear) > 0 ? 'skid' : 'belly';
  // bis Version 8: halbe und Viertelzellen sowie AZUR-Rechteckzellen → ganze C60; eigene Rechteckzelle → Quadrat mit der längeren Kante
  if (CELL_OLD[o.cellType]) o.cellType = 'c60';
  if (o.cellType === 'custom' && o.cellB !== undefined && o.cellD === undefined) { o.cellA = Math.max(Number(o.cellA) || 125, Number(o.cellB) || 125); o.cellD = 0; }
  return o;
}
function sanitizeComp(c) {
  const o = {
    id: String(c.id || 'own-' + Math.random().toString(36).slice(2, 8)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || 'own-' + Math.random().toString(36).slice(2, 8), name: String(c.name || 'Komponente').slice(0, 120), group: GROUPS.some(g => g[0] === c.group) ? c.group : 'own',
    m: fin(Number(c.m)) ? Number(c.m) : 0, p: fin(Number(c.p)) ? Number(c.p) : 0, p0: fin(Number(c.p0)) ? clamp(Number(c.p0), 0, Math.max(0, Number(c.p) || 0)) : 0, d: fin(Number(c.d)) ? clamp(Number(c.d), 0, 100) : 100, on: c.on !== false,
    sched: SCHED.some(x => x[0] === c.sched) ? c.sched : 'always', cda: fin(Number(c.cda)) ? Number(c.cda) : 0,
    x: fin(Number(c.x)) ? clamp(Number(c.x), -0.5, 6) : compX(c.id), y: fin(Number(c.y)) ? Number(c.y) : 0, z: fin(Number(c.z)) ? clamp(Number(c.z), -0.5, 1) : compZ(c.id)
  };
  if (typeof c.note === 'string' && c.note) o.note = c.note.slice(0, 1000);
  // Hüllmaß L × B × H in mm (Einbauprüfung in der Gondel; fehlt es, gilt ein Würfel aus der Masse) und außen angebaut
  if (Array.isArray(c.box) && c.box.length === 3 && c.box.every(v => fin(Number(v)) && Number(v) >= 0)) o.box = c.box.map(v => Math.min(5000, Number(v)));
  if (c.ext === true) o.ext = true;
  return o;
}
function sanitize(raw) {
  const s = defaultState();
  if (!raw || typeof raw !== 'object') return s;
  const p = migrateParams(raw.params || {});
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    const d = DEFAULT_PARAMS[k], v = p[k];
    if (v === undefined || v === null) continue;
    if (typeof d === 'number') { const x = Number(v); if (fin(x)) s.params[k] = x; }
    else if (typeof d === 'boolean') s.params[k] = !!v;
    else s.params[k] = String(v);
  }
  if (Array.isArray(raw.comps)) s.comps = raw.comps.filter(c => c && typeof c === 'object').map(sanitizeComp);
  s.wx = sanitizeWx(raw.wx); s.req = sanitizeReq(raw.req); s.notes = sanitizeNotes(raw.notes); s.dc = sanitizeDc(raw.dc);
  if (raw.meta && typeof raw.meta === 'object') s.meta = { name: TXT(raw.meta.name, 120), knapp: fin(Number(raw.meta.knapp)) ? clamp(Number(raw.meta.knapp), 0.5, 50) : 5 };
  if (raw.gen && Array.isArray(raw.gen.months) && raw.gen.months.length === 12) s.gen = { src: String(raw.gen.src || ''), months: raw.gen.months.map(m => ({ kt: clamp(Number(m.kt) || 0.4, 0.05, 0.8), T: Number(m.T) || 10, amp: Number(m.amp) || 8, ws: Number(m.ws) || 2 })) };
  // Eingaben, die es damals noch nicht gab, wie damals gerechnet, damit sich die Ergebnisse alter Stände nicht ändern (defaults.js
  // paramsOld: frei eingegebene Zellfläche bis Version 7, Kufe fest 5 cm unter dem Rumpf, ohne Wandlerverluste und Reglerleerlauf bis Version 8)
  Object.assign(s.params, paramsOld(p, raw.v));
  if (!AF.map.has(s.params.airfoil)) s.params.airfoil = DEFAULT_PARAMS.airfoil;
  if (!AF.map.has(s.params.tailAirfoil)) s.params.tailAirfoil = DEFAULT_PARAMS.tailAirfoil;
  s.preset = typeof raw.preset === 'string' ? raw.preset : '';
  // Vorlage eines Stands aus einer früheren Version (vor Version 9 gab es η_Bus nicht): er rechnet weiter wie gespeichert, ist aber nicht
  // mehr die heutige Vorlage (Antrieb, Kufe, Bordnetz). Vorlage leeren; altPreset merkt sie für den Hinweis in der Übersicht (wird nicht
  // wieder eingelesen). Nicht über raw.v: Teamräume geben jeden Stand als Version 8 zurück, speichern aber alle Eingaben
  if (s.preset && p.etaBus == null) { s.altPreset = s.preset; s.preset = ''; }
  return s;
}
// Längslage einer Komponente ohne gespeicherte Lage (ältere Stände): Vorgabe aus der Standardliste; der Fahrtmesser lag damals in der
// Nase (ohne gespeicherte Lage dort lassen, die Seitenlage fehlt ebenso)
const COMP_POS_OLD = { pitot: { x: 0.05, z: 0 } };
function compX(id) { const d = COMP_POS_OLD[id] || DEFAULT_COMPS.find(c => c.id === id); return d && fin(d.x) ? d.x : 0.5; }
function compZ(id) { const d = COMP_POS_OLD[id] || DEFAULT_COMPS.find(c => c.id === id); return d && fin(d.z) ? d.z : 0; }
// Übernahme aus der Vorgängerversion des Rechners (gleiche Grundgrößen)
function migrateOld(o) {
  const s = defaultState(), p = o.params || {};
  for (const k of ['span', 'area', 'mBatt', 'battSpec', 'reserve', 'etaCharge', 'etaDischarge', 'solarArea', 'cellEff', 'solarAreal', 'date', 'lat', 'lon', 'alt', 'tStart', 'tEnd', 'sky', 'tExcReq', 'vmax', 'density', 'm2', 'v', 'mtomLimit', 'turbDay'])
    if (p[k] !== undefined) s.params[k] = typeof DEFAULT_PARAMS[k] === 'number' ? Number(p[k]) : String(p[k]);
  if (p.tGround !== undefined) { s.params.tMax = Number(p.tGround); s.params.tMin = Number(p.tGround) - 12; }
  if (p.arc) s.params.aec = { a: 12, b: 10, c: 8, d: 4 }[p.arc] || 10;
  if (Array.isArray(o.comps)) {
    const byId = new Map(DEFAULT_COMPS.map(c => [c.id, c]));
    s.comps = o.comps.map(c => ({ ...(byId.get(c.id) || { sched: 'always', cda: 0 }), ...c }));
  }
  return sanitize(s);
}
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = sanitize(JSON.parse(raw));
      // eigene Wetterdatei lag bis Version 7 getrennt im Browser
      if (!s.wx) { try { s.wx = sanitizeWx(JSON.parse(localStorage.getItem('waldbrand-uav-v5-upload') || 'null')); } catch (e) { /* ignorieren */ } }
      return s;
    }
  } catch (e) { /* ignorieren */ }
  try { const old = localStorage.getItem(OLD_KEY); if (old) return migrateOld(JSON.parse(old)); } catch (e) { /* ignorieren */ }
  return defaultState();
}
let saveTimer = null;
// Nach jeder Rechnung: im Browser speichern; SAVE_HOOKS (Teamarbeit) gleichen den Stand sofort ab
const SAVE_HOOKS = [];
function save() {
  for (const f of SAVE_HOOKS) { try { f(); } catch (e) { console.error(e); } }
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignorieren */ } }, 300);
}

/* ---------- Vorlagen ---------- */
function applyPreset(key) {
  const st = defaultState();
  if (key !== 'design' && REFS[key]) { st.params = { ...DEFAULT_PARAMS, ...REFS[key].params }; st.comps = REFS[key].comps.map(c => ({ ...c })); }
  if (S) { st.gen = S.gen; st.wx = S.wx; st.req = S.req; st.notes = S.notes; st.meta = S.meta; st.dc = S.dc; }
  for (const [k, r] of Object.entries(st.req)) if (r.fix && k.startsWith('p:') && r.val !== null && r.val !== undefined) st.params[k.slice(2)] = r.val;
  st.preset = key;
  S = st; refreshAll();
}
// nach dem Austausch des ganzen Zustands (Vorlage, Import, Teammodell): Formulare, Tabellen und Rechnung erneuern
function refreshAll() { buildForms(); renderCompTable(); onWeatherChange(); invalidateAll(); schedule(true); if (typeof reqRefresh === 'function') reqRefresh(); }
function markPreset() { S.preset = ''; const el = $('#preset-sel'); if (el) el.value = ''; }

/* ---------- Ansichten ---------- */
const VIEWS = ['uebersicht', 'flugzeug', 'konfiguration', 'schwerpunkt', 'struktur', 'antrieb', 'flugdynamik', 'ruder', 'profile', 'komponenten', 'energie', 'wetter', 'einsatz', 'robustheit', 'sora', 'anforderungen', 'entwurf', 'validierung', 'datcom', 'formeln', 'team'];
let VIEW = 'uebersicht';
function showView(v) {
  if (!VIEWS.includes(v) || !document.getElementById('v-' + v)) v = 'uebersicht';
  VIEW = v;
  $$('.view').forEach(s => { s.hidden = s.dataset.view !== v; });
  $$('#views a').forEach(a => { if (a.dataset.v === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* ignorieren */ }
  renderView(true);
}
window.addEventListener('hashchange', () => showView(location.hash.replace('#', '')));

/* ---------- Neuberechnung ---------- */
let R = null, recTimer = null, dirty = {};
const currentR = () => R;
function invalidateAll() { dirty = { all: true }; }
function schedule(now) {
  clearTimeout(recTimer);
  invalidateAll();
  if (typeof enforceFixed === 'function') enforceFixed();
  recTimer = setTimeout(() => { recompute(); save(); }, now ? 0 : 140);
}
// Hauptrechnung: mit den Werten von Digital DATCOM, wenn ein passendes Ergebnis vorliegt und eingeschaltet ist
const computeBase = () => baseResult(S.params, S.comps, dcOv());
function recompute() {
  try { R = computeBase(); }
  catch (err) {
    console.error(err);
    // Scheitert die Rechnung mit DATCOM-Vorrang (z. B. beschädigtes Ergebnis), einmal nur mit den Formeln rechnen; die
    // Übersicht und die Ansicht DATCOM melden das (R.dcFehler)
    let ok = false;
    if (dcOv()) { try { R = baseResult(S.params, S.comps, null); R.dcFehler = String(err.message || err); ok = true; } catch (e) { console.error(e); } }
    if (!ok) { $('#strip').innerHTML = `<div style="grid-column:1/-1">${pill('crit', 'Rechenfehler: ' + err.message)}</div>`; return; }
  }
  renderStrip(R);
  if (typeof reqUpdate === 'function') reqUpdate(R);
  renderView(false);
}
const viewDone = {};
function renderView(force) {
  if (!R) return;
  const fn = RENDER[VIEW];
  if (fn) { try { fn(R, force); } catch (err) { console.error(err); } }
}

/* ---------- Formeln zu Hinweisen, Sprung zur Stellgröße, Einfluss der Stellgrößen ---------- */
const shortCite = k => { const t = LIT[k] || k, m = /^([^,(]+?)(?:,[^()]*?)?\s*\((\d{4})\)/.exec(t); return m ? `${m[1].replace(/ u\. a\.$/, '').trim()} ${m[2]}` : t.split('. ')[0]; };
function paramText(k) {
  const m = PM[k], v = S.params[k]; if (!m) return esc(k);
  let val;
  if (m.sel === 'bool') val = v ? 'ja' : 'nein';
  else if (m.sel && SEL[m.sel === true ? k : m.sel]) { const o = SEL[m.sel === true ? k : m.sel].find(o => String(o[0]) === String(v)); val = o ? o[1] : String(v); }
  else if (typeof v === 'number') { const d = m.step >= 1 ? 0 : m.step >= 0.1 ? 1 : m.step >= 0.01 ? 2 : 3; val = nf(v, d) + (m.u ? ' ' + m.u : ''); }
  else val = String(v ?? '–');
  return `${esc(m.l)} <b>${esc(val)}</b>`;
}
// Ansicht, in der eine Stellgröße eingegeben wird (erstes Formular mit dieser Größe)
function paramView(k) {
  for (const el of $$('[data-form]')) if ((FORMS[el.dataset.form] || []).includes(k)) { const sec = el.closest('.view'); if (sec && sec.dataset.view !== 'uebersicht') return sec.dataset.view; }
  for (const el of $$('[data-form]')) if ((FORMS[el.dataset.form] || []).includes(k)) { const sec = el.closest('.view'); if (sec) return sec.dataset.view; }
  return null;
}
function jumpTo(k) {
  const v = paramView(k); if (!v) return;
  const go = () => {
    const el = $(`#v-${v} [data-k="${k}"]`); if (!el) return;
    const det = el.closest('details'); if (det) det.open = true;
    const fld = el.closest('.field') || el; fld.classList.add('flash'); setTimeout(() => fld.classList.remove('flash'), 2200);
    fld.scrollIntoView({ block: 'center', behavior: 'smooth' }); try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  };
  if (VIEW !== v) { location.hash = v; setTimeout(go, 120); } else go();
}
function formulaHTML(f, opt = {}) {
  const src = (f.s || []).map(litOf).map(l => `${esc(shortCite(l.k))}${l.at ? ', ' + esc(l.at) : ''}`).join('; ');
  const pars = (f.p || []).filter(k => PM[k]).map(k => `<button type="button" class="chip" data-jump="${k}" title="Zum Eingabefeld">${paramText(k)}</button>`).join('');
  return `<pre class="fx-f">${esc(f.f)}</pre>${f.v ? `<p class="fx-v">${esc(f.v)}</p>` : ''}${f.n ? `<p class="fx-v">${esc(f.n)}</p>` : ''}` +
    (pars ? `<div class="fx-p"><span class="muted">Stellgrößen</span>${pars}</div>` : '') +
    `<p class="fx-s">Quelle: ${src || '–'}${opt.link !== false ? ` · <a href="#formeln" data-fid="${f.id}">im Formelkatalog</a>` : ''}${opt.code ? ` · <code>${esc(f.at)}</code>` : ''}</p>`;
}
// Kennzahlen für den Einfluss der Stellgrößen (jeweils ganzer Rechenfall)
const METRICS = {
  mass: { l: 'Abflugmasse', u: 'kg', d: 2, fn: (P, c) => buildCase(P, c).m },
  vs: { l: 'Reise / Mindestfahrt', u: '', d: 2, fn: (P, c) => P.v / buildCase(P, c).vs },
  sm: { l: 'Stabilitätsmaß', u: '% MAC', d: 1, fn: (P, c) => buildCase(P, c).bal.sm * 100 },
  tExc: { l: 'Excess Time (klar, Auslegungstag)', u: 'h', d: 2, fn: (P, c) => { const C = buildCase(P, c), n = dayOfYear(P.date), y = yearOf(P.date); return periodic(C, daySeries(C, envClear(P, n, y))).tExc; } },
  vfWing: { l: 'Flattern Flügel', u: 'm/s', d: 1, fn: (P, c) => { const A = aeroelastic(buildCase(P, c), { nStep: 24 }); return A.flutter.vf || NaN; } },
  ucell: { l: 'Zellspannung Vollgas bei Reserve', u: 'V', d: 3, fn: (P, c) => battReport(buildCase(P, c)).climbRes.Ucell },
  roc: { l: 'Steigen bei Reserve', u: 'm/s', d: 2, fn: (P, c) => battReport(buildCase(P, c)).climbRes.roc },
  blur: { l: 'Unschärfe Wärmebild (3σ + vorwärts)', u: 'px', d: 2, fn: (P, c) => { const im = imageStability(buildCase(P, c)); return 3 * im.ir.blurE + im.ir.blurV; } },
  land: { l: 'Landestoß', u: 'g', d: 1, fn: (P, c) => buildCase(P, c).land.nCG },
  launch: { l: 'tiefster Punkt nach dem Start', u: 'm', d: 2, fn: (P, c) => launchCheck(buildCase(P, c)).sim.hMin },
  wire: { l: 'Kabelmasse', u: 'g', d: 0, fn: (P, c) => buildCase(P, c).mass.wire * 1000 }
};
function sensitivity(fid, mk, box) {
  const f = FORMULA_BY_ID[fid], M = METRICS[mk]; if (!f || !M) return;
  const P0 = S.params, comps = S.comps, keys = (f.p || []).filter(k => PM[k] && !PM[k].sel && typeof P0[k] === 'number' && PM[k].step > 0);
  if (!keys.length) { box.innerHTML = '<p class="note">Keine stetigen Stellgrößen in dieser Formel.</p>'; return; }
  let base; try { base = M.fn(P0, comps); } catch (e) { base = NaN; }
  const rows = []; let i = 0;
  box.innerHTML = `<p class="note">Rechnet ${keys.length} Stellgrößen …</p>`;
  const step = () => {
    if (i >= keys.length) {
      rows.sort((a, b) => Math.max(Math.abs(b.dm), Math.abs(b.dp)) - Math.max(Math.abs(a.dm), Math.abs(a.dp)));
      const fm = v => (fin(v) ? nf(v, M.d) : '–'), fd = v => (fin(v) ? nfs(v, M.d) : '–');
      box.innerHTML = `<table class="data sens"><thead><tr><th>Stellgröße</th><th class="n">−</th><th class="n">+</th></tr></thead><tbody>${rows.map(r => `<tr><td><button type="button" class="linkish" data-jump="${r.k}">${esc(PM[r.k].l)}</button><div class="small muted">${esc(r.lab)}</div></td><td class="n">${fm(r.vm)}<div class="small muted">${fd(r.dm)}</div></td><td class="n">${fm(r.vp)}<div class="small muted">${fd(r.dp)}</div></td></tr>`).join('')}</tbody>` +
        `<caption>${esc(M.l)} heute ${fm(base)}${M.u ? ' ' + esc(M.u) : ''}; jede Stellgröße allein um 10 % (ganzzahlige um einen Schritt) verändert.${esc(dcOhne(R && R.C))}</caption></table>`;
      return;
    }
    const k = keys[i++], m = PM[k], v0 = P0[k], dv = m.step >= 1 && Number.isInteger(v0) ? m.step : Math.max(Math.abs(v0) * 0.1, m.step);
    const vm = clamp(v0 - dv, m.min, m.max), vp = clamp(v0 + dv, m.min, m.max), ev = v => { if (v === v0) return base; try { return M.fn({ ...P0, [k]: v }, comps); } catch (e) { return NaN; } };
    const a = ev(vm), b = ev(vp), d = m.step >= 1 ? 0 : m.step >= 0.1 ? 1 : 2;
    rows.push({ k, vm: a, vp: b, dm: a - base, dp: b - base, lab: `${nf(vm, d)} … ${nf(vp, d)}${m.u ? ' ' + m.u : ''}` });
    box.firstElementChild && (box.firstElementChild.textContent = `Rechnet ${i} von ${keys.length} Stellgrößen …`);
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
document.addEventListener('toggle', e => {
  const d = e.target; if (!(d instanceof HTMLDetailsElement) || !d.classList.contains('pillx') || !d.open) return;
  const f = FORMULA_BY_ID[d.dataset.f], body = d.querySelector('.pillx-body'); if (!f || !body) return;
  body.innerHTML = `<div class="fx"><div class="fx-t">${esc(f.t)}</div>${formulaHTML(f)}${d.dataset.m && METRICS[d.dataset.m] ? `<div class="fx-act"><button type="button" class="btn sm" data-sens="${d.dataset.m}" data-sf="${f.id}">Einfluss der Stellgrößen auf ${esc(METRICS[d.dataset.m].l)} rechnen</button></div><div class="fx-sens"></div>` : ''}</div>`;
}, true);
document.addEventListener('click', e => {
  const j = e.target.closest('[data-jump]'); if (j) { e.preventDefault(); jumpTo(j.dataset.jump); return; }
  const sb = e.target.closest('[data-sens]'); if (sb) { const box = sb.closest('.fx').querySelector('.fx-sens'); sb.disabled = true; sensitivity(sb.dataset.sf, sb.dataset.sens, box); return; }
  const fl = e.target.closest('a[data-fid]'); if (fl) { UI.fxSel = fl.dataset.fid; UI.fxQuery = ''; }
});