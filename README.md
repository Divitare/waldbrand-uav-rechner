# Waldbrand-UAV-Rechner

Auslegungsrechner für ein solarbetriebenes Starrflügel-UAV zur Waldbrandüberwachung
(5–6 m Spannweite, 10–15 kg, BVLOS, SORA 2.5). Rechnet komplett im Browser; der
Cloudflare-Worker liefert die Seite aus, hält gemeinsame Teammodelle live synchron und holt PVGIS-Wetterdaten.

Ansichten: Übersicht, Flugzeug, Konfiguration, Schwerpunkt, Struktur, Antrieb, Flugdynamik, Ruder,
Profile, Komponenten, Energie, Wetter, Einsatz, Robustheit, SORA, Anforderungen, Entwurf, Validierung, DATCOM, Formeln, Team.

- **Bauraum und Freigang:** Motor, Motorgondel und Pylon liegen so, dass die Propellerblätter die Mindestabstände
  nach 14 CFR 23.925 einhalten (25,4 mm zur Struktur, 12,7 mm zwischen Blättern und feststehenden Teilen, einstellbar).
  Geprüft wird der Propellerkreis gegen Rumpf, Träger, Flügel, Seiten- und Höhenleitwerk, dazu der Boden bei der
  Landung: Propeller offen und als angelegtes Klappblatt, Gondel- bzw. Rumpfunterseite, Trägeranfang und Heck, je
  unbelastet und voll eingefedert (Kufenhöhe einstellbar), beim Katapult die Lagerhöhe über der Schiene;
  Leitwerk hinter der Gondel, Heckkegel nicht steiler als 15°. Nicht baubare Entwürfe meldet die Übersicht,
  die Seitenansicht zeigt den gesperrten Bereich rot; „Entwurf berechnen“ lässt nur baubare Entwürfe zu.
  Einbauten in der Gondel bzw. im Seglerrumpf als Hüllquader (Hüllmaß in der Komponentenliste, sonst Würfel aus der
  Masse; Akkublock) gegen die Rumpfkontur und gegeneinander, Komponenten am Flügel (Fahrtmesser, Lichter) gegen die
  örtliche Flügeltiefe und die Höhe der Flügelsehne: nur Warnungen; die Entwurfsvorschläge zeigen, welche neu dazukämen.
- **Struktur:** Böe bei V_B und mit halber Böe bei V_max (CS-23.333(c)), Gurtabstand aus der Profildicke am Holm,
  Stabilität des Druckgurts je nach Auflage (Steg, Kasten, Schaum: Knittern und Plattenbeulen), Leitwerksträger als
  Rohr mit exakten Querschnittswerten und so steif, dass das Leitwerk bei V_max mindestens 80 % wirkt (einstellbar).
  Feste Strukturmasse mit eigenen Anteilen für Flügel, Leitwerk und Träger.
- **Solarzellen:** nur ganze quadratische Zellen (SunPower E60 wie AtlantikSolar, C60, 125 mm, oder eigene) in
  rechteckigen, geraden Modulen: Vorgabe Streifen eine Zelle tief und bis 6 Zellen lang wie bei AtlantikSolar (ETH),
  einstellbar bis zu eigenen Rechteckmodulen oder Einzelzellen. Ein Modul liegt auf ganzer Länge im Zellband, ist
  höchstens 10° gedreht (nur wenn so mehr Modulreihen passen) und überquert weder Teilung noch Knick der Grundform
  noch Ruderachse. Moduldaten wie AtlantikSolar (Oettershagen 2018): 23,7 % am fertigen Modul, 590 g/m², 0,3 %/K,
  im Flug höchstens rund 12 K über der Luft; ein Knopf übernimmt sie in ein bestehendes Modell. Schatten von
  Seitenleitwerk, Motorgondel, Pylon und Propellerkreis auf Flügel- und Leitwerkszellen, mit und ohne Bypassdioden.
- **Module gebogen oder eben:** gebogen folgt jede Zelle der gewölbten Oberseite (Grenzen: Stich 10 % je Zelle und
  Randdehnung), die Kontur bleibt glatt. Eben liegt jedes Modul als gerade Sehne auf der Kontur (Grenze: Abweichung,
  Vorgabe 1,5 % der Tiefe); das Profil bekommt ebene Abschnitte mit Knicken. Dessen Polaren rechnet NeuralFoil (Netz
  „xlarge“, MIT) direkt im Browser nach, als Differenz zum Originalprofil; die Knicke lösen den Umschlag aus. Die
  Ansicht Energie vergleicht gebogen glatt, gebogen mit Umschlag an der Modulkante und eben nebeneinander (Zellen,
  Profilwiderstand, Leistung, Solarertrag, Excess Time, Ausdauer) und zeigt den Profilschnitt.
- **Motor auf dem Seitenleitwerk:** Abschätzung des Propeller-Wirbelflatterns (Whirl Flutter) aus den
  Eigenformen von Seitenleitwerk und Träger, Blattelement-Luftkräften und Kreiselkopplung.
- **Antrieb und Akku:** Propeller-Kennfeld nach der Blattelementmethode bis zum Stand (Gleichgewicht in
  Geschwindigkeitsform, Abrissverzögerung drehender Blätter nach Snel; geprüft an der APC-10×7E-Messung nahe am Stand).
  Vorgabe wie vom Team gewählt: T-Motor MN501-S KV240 mit GM-Klappblättern 22 × 14″ am Mittelstück Ø 82 mm (wirksam
  23,5 × 15,4″). Motoren und Klapppropeller aus einer Liste mit Datenblattwerten; der Leerlaufstrom I₀ der Datenblätter
  gilt bei 18 V und steigt mit der Spannung, deshalb Kv, R und I₀ nach Lieferung selbst messen. Hinweise, wenn der
  Propeller nicht gelistet ist, die Motorwerte idealer als Datenblätter sind oder die Wirkungsgradkette mehr als 5 % neben
  Kennfeld und Motor liegt. Akku wahlweise aus Zellen (in Reihe × parallel, Zellladung, Zellmasse, Halter/BMS/Verbinder).
  Bordleistung am Akku mit Grundlast der Geräte, Spannungswandlern und Leerlauf des Motorreglers; Solarleitungen mit dem
  Zellstrom je Strang über die Länge ihres Wegs bemessen.
- **Ruder als Bedingung:** Grundbedingung „Ruder reichen“ der Entwurfssuche (Höhenruder höchstens 80 % des
  Vollausschlags, Rollen Level 1 nach MIL-F-8785C, Querruderumkehr über 1,2 × V_max, Seitenruder mit Reserve),
  Rudergrößen als freie Größen, Richtwerte nach Raymer als Hinweis; dazu eine Mindest-Reynoldszahl an der Flügelspitze.
- **Anforderungen:** Jede Eingabe lässt sich über das Fähnchen am Feld festhalten (Feld gesperrt) oder auf einen
  Bereich bzw. erlaubte Werte begrenzen; Ergebnisse (Masse, SAIL, Excess Time, Flattersicherheit …) bekommen
  Mindest- und Höchstwerte. Was knapp an der Grenze liegt, ist markiert. Kommentare an Feldern, Ergebnissen und am Modell.
- **Entwurf berechnen:** sucht Entwürfe, die alle Anforderungen erfüllen und ein gewähltes Ziel verbessern
  (z. B. möglichst leicht, möglichst viel Nutzlast). Festgehaltenes bleibt, Bereiche begrenzen die Suche.
  Ein Lauf je Prozessorkern (bis acht) parallel im Browser, die Läufe tauschen ihre besten Entwürfe aus
  (Differential Evolution mit Machbarkeitsregeln und Neustart bei Stillstand, Feinschliff mit Evolutionsstrategie,
  Durchprobieren der Auswahlgrößen und Koordinatensuche, Aufräumen auf die Änderungen, die zählen); vier Stufen
  bis „sehr gründlich“ und „Weiterrechnen“ ab den besten Entwürfen der letzten Suche; bei wenigen freien Größen werden
  einfach alle Entwürfe gerechnet. Vor der Suche zeigt „Jetziger Entwurf“, welche Bedingungen schon jetzt verletzt
  sind, und „Woran hängt es?“, welche Größe daran etwas ändert – auch festgehaltene oder ausgeschaltete. Findet die
  Suche keinen zulässigen Entwurf, zeigt sie je Anforderung, was erreicht wurde und ob sie überhaupt von den freien
  Größen abhängt.
  Vorschläge mit Grundriss-Vergleich und Übernehmen/Rückgängig.
- **Datei:** Export und Import eines Modells mit allem (Eingaben, Komponenten, Wetter, Anforderungen, Kommentare).
- **CAD-Export:** Geometrie des Entwurfs als JSON für CATIA V5 (Generative Shape Design, Python-Skripte): Flügelschnitte
  mit Profilkoordinaten, Einstellwinkel und Verwindung, Flügelsitz (Wurzel-Hinterkante auf der Gondel), Holm (Gurtabstand
  und Profildicke am Holm), Querruderachse als Linienzug über Knick, Segmentgrenzen und Teilungen, Leitwerke mit Ruderachsen
  und Aussparungen (Normalleitwerk als `conventional`, Seitenleitwerk flächentreu, Höhenleitwerk unbelastet und belastet),
  Rumpf als Drehkörper mit Konturgesetz, Träger mit Rückenhutze und Leitwerksbock, Antrieb mit Nabe und Spinner,
  Solarmodule (Ecken auf der Oberseite, gebogen oder eben) und alle Massen mit Gruppe, Eigenträgheit
  und Hüllquader, Schwerpunkt und Trägheitstensor mit I_xz um den Schwerpunkt, Servos einzeln, Landung (Bodenpunkt,
  Kufenhöhe, Federweg, Bodenfreiheit) und Katapult (Schienenhöhe, Lagerhöhe über der Schiene, Haken). Version 2 enthält dazu
  `zusatz` (bisher eine getrennte Datei aus einem Skript des CATIA-Arbeitsordners, nicht in diesem Repository):
  Propellerblatt und Freigänge, Landung, Start, Bauraumprüfung, Servos, bemessene Struktur, Lasten und Verschaltung der
  Module. mm, x nach hinten ab der Rumpfnase, y nach rechts, z nach oben, rechte Hälfte.
  Ohne Browser: `node calc/tools/cad_export.cjs modell.uav.json ausgabe.cad.json`. Übergabe für den Aufbau in CATIA:
  [`docs/catia/UEBERGABE.md`](docs/catia/UEBERGABE.md).
- **Digital DATCOM und CATIA-Modell:** USAF Stability and Control Digital DATCOM (AFFDL-TR-79-3032, Fassung von PDAS)
  läuft als WebAssembly im Browser. Ansicht *DATCOM*: STEP-Datei aus CATIA ablegen; der Rechner erkennt die Bauteile
  (Rolle änderbar), misst Flügel (Grundriss mit Knick, V-Form, Verwindung, Einstellwinkel, Profil), Rumpf (bis 20
  Querschnitte) und Leitwerke aus und gibt sie an DATCOM. Was im Modell fehlt (z. B. das Leitwerk), kommt aus dem
  Rechner. Ohne CATIA rechnet DATCOM mit der Geometrie des Rechners. Die Rechenläufe (Komplettflugzeug im Reiseflug und
  bei den übrigen Geschwindigkeiten, Flügel mit der Gondel ohne Leitwerksträger für
  C_nβ und C_Yβ des Rumpfes, Seitenleitwerk mit der Höhe des Höhenleitwerks über dem Flossenfuß für dessen
  Endscheibenwirkung, Höhenruder mit Trimmung, Querruder, danach die Nickdämpfung mit einer α-Tabelle
  ab dem Reiseflug-α; jeder Lauf mit genau einer Machzahl, mindestens 0,02, und höchstens 19 Anstellwinkeln, vom Flügel
  im Abtrieb bis hinter den Abriss, solange der Flügel noch Auftrieb hat, um den Reiseflug und am Abriss in Schritten
  von 1°) liefern Auftriebsanstieg, Neutralpunkt, Abwind,
  Dämpfungs- und Seitenbeiwerte, Ruderwirkung und Gelenkmomente des Höhenruders, abgelesen beim Reiseflug-α von DATCOM.
  Zwei Vergleichsläufe (dasselbe mit DATCOMs eigenem Profilmodul und mit Propeller) gehen nicht in die Rechnung ein;
  ihren Unterschied zum Komplettflugzeug zeigt die Ansicht DATCOM. DATCOM rechnet starr und ohne Antrieb;
  Flügelbiegung, nachgiebigen Träger, Propellerstrahl und Normalkraft legt der Rechner überall wie beim Neutralpunkt dazu. Diese Werte haben Vorrang vor
  den Formeln des Rechners (je Gruppe abwählbar); Dämpfungsbeiwerte, Auftriebsanstieg, Neutralpunkt, Abwind und c_A,max,
  die DATCOM unplausibel liefert, bleiben mit Hinweis bei der Formel, bei starker Pfeilung (Streckung·tan Λ_VK über 4)
  alles, was DATCOM aus der Auftriebskurve des Flügels abliest. Der Profil-Auftriebsanstieg geht mit denselben Grenzen
  wie in den Formeln an DATCOM. Ein Lauf mit NaN oder unendlichen Werten in seinen Ergebnissen gilt als gescheitert.
  DATCOMs Methode für Knickflügel passt nicht zu unseren Grundrissen; der Flügel geht als gleichwertiges Trapez ein. Widerstand,
  c_A,max und die Gelenkmomente des Höhenruders (Servo) bleiben vorgegeben bei den Formeln, weil DATCOM dafür bei
  unseren Reynoldszahlen außerhalb seines Bereichs liegt; so bleibt der Servo konservativ ausgelegt. Erreicht DATCOM
  den Auftrieb des Reiseflugs nicht (Entwurf nach DATCOM über dem Abriss), gelten für Auftriebsanstieg, Neutralpunkt,
  Abwind und Ableitungen die Formeln. Jeder Wert trägt eine Quellenmarke (CATIA, Rechner,
  Eingabe, Formel, Annahme, Digital DATCOM, Profilpolare). Extrapolationen und Warnungen von DATCOM werden angezeigt,
  Eingabe- und Ausgabedateien lassen sich herunterladen. Die STEP-Datei selbst wird nicht gespeichert, nur die
  ausgemessene Geometrie und die Ergebnisse.
  Ein Ergebnis gilt nur für die Eingaben beim Start der Rechnung (ändert sich eine davon, ist es „veraltet“; bei ebenen
  Modulen gehört der Modulbelag dazu, weil er das Facettenprofil bestimmt). Studien,
  die solche Eingaben verändern (Rumpf und Motor, Pfeilung, Spannweite und Flügeltiefe, Profil, Einbau der Module, Fahrt,
  Flughöhe, Robustheit, Einfluss der Stellgrößen), und die Entwurfssuche rechnen alle Varianten ohne DATCOM-Vorrang mit
  den Formeln und sagen das dazu; Studien zu Akku, Zellfläche (bei ebenen Modulen ohne DATCOM-Vorrang), Zellen auf dem
  Höhenleitwerk und Werkstoffen rechnen mit DATCOM wie die Hauptrechnung. Ergebnisse aus Modelldateien und Teammodellen
  werden beim Laden geprüft (Aufbau, Zahlen, Namen der Läufe); ein beschädigtes Ergebnis wird nicht verwendet.
- **Team:** gemeinsame Modelle mit einem Team-Passwort. Änderungen erscheinen sofort bei allen, die das Modell offen
  haben; verschiedene Stellen gelten beide, an derselben Stelle gilt die spätere. Anzeige, wer wo arbeitet,
  Verlauf mit Rückgängig, gespeicherte Stände, Papierkorb. Ohne Netz geht die Arbeit weiter und wird nachgereicht.

**Alle Formeln mit Quellen:** [`docs/BERECHNUNGEN.md`](docs/BERECHNUNGEN.md) (im Rechner: Ansicht *Formeln*).
Warnungen und Hinweise lassen sich aufklappen: Formel, Stellgrößen mit Sprung zum Eingabefeld und auf
Knopfdruck der Einfluss jeder Stellgröße.

## Arbeitsablauf

```
Änderung in calc/ oder worker/  →  git push auf main  →  Cloudflare baut, prüft, veröffentlicht
```

Cloudflare Workers Builds führt bei jedem Push auf `main` aus:

1. `npm run build` – erzeugt `public/index.html` aus `calc/`, prüft, ob `docs/BERECHNUNGEN.md` zum
   Formelkatalog passt, und prüft die Rechenkerne (AtlantikSolar, Goland-Flügel, typischer Profilschnitt
   mit Ruder, Navion, APC-Propeller, Standardentwurf, freies Flugzeug gegen Flugdynamik, Digital DATCOM an allen 11
   Beispielfällen aus AFFDL-TR-79-3032 und mit allen Läufen des Standardentwurfs).
   **Schlägt eine Prüfung fehl, wird nichts veröffentlicht** – die alte Version bleibt online.
2. `npx wrangler deploy` – lädt Worker und Seite hoch.

Teammodelle liegen in Durable Objects (je Modell eine eigene SQLite-Datenbank mit Dokument, Verlauf und
Ständen), die Liste der Modelle in der D1-Datenbank; beides bleibt bei jedem Deploy erhalten.
Andere Zweige als `main` werden nur gebaut und geprüft (GitHub Actions), nicht veröffentlicht.

GitHub Actions: **Prüfung** (`check.yml`) baut und prüft bei jedem Push. **Teamarbeit** (`team.yml`) startet bei
Änderungen an Worker oder Teamarbeit die echte Cloudflare-Laufzeit im Runner (`wrangler dev`, workerd mit
Durable Objects und D1 lokal) und spielt mit zwei Browsern alle Teamfunktionen durch (`calc/tests/t16.cjs`);
das Passwort `test` gilt nur in diesem Lauf. Von Hand: Reiter *Actions* → *Teamarbeit* → *Run workflow*.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `calc/src/` | Rechenkern und Oberfläche, Reihenfolge in `calc/tools/modules.json` (siehe unten) |
| `calc/src/formulas.js` | Formelkatalog mit Quellen; daraus entstehen Ansicht *Formeln* und `docs/BERECHNUNGEN.md` |
| `docs/BERECHNUNGEN.md` | erzeugt mit `npm run docs`, nicht von Hand ändern |
| `calc/data/` | Profilpolaren, Profilkoordinaten, NeuralFoil-Netz (MIT-Lizenz, `LICENSE-NeuralFoil.txt`), Wetterdaten, Komponententexte (eingebettet in die Seite); `datcom.wasm` (Digital DATCOM als WebAssembly; Herkunft, Bauweg und Lizenzen in `LICENSE-DATCOM.txt`) |
| `calc/tools/build.mjs` | baut `dist/uav-budget.html` (Einzelseite) und `public/index.html` (Worker-Seite) |
| `calc/tools/*.py` | erzeugen `calc/data/` neu (nur bei Bedarf, brauchen externe Quellen unter `ext/`); `make_polars.py --nn-only` erneuert nur Netz, Profilkoordinaten und Beschreibungen |
| `calc/tests/` | `check.cjs` (Prüfung vor dem Deploy), weitere Rechen- und Browsertests, `cfsim.mjs` (Cloudflare-Nachbildung) |
| `worker/index.js` | Worker: Seite, `/api/team` (Modelle; je Modell ein Durable Object `ModelRoom` mit WebSocket), `/api/pvgis` |
| `worker/schema.sql` | Tabelle `models` der D1-Datenbank (legt der Worker auch selbst an) |
| `wrangler.jsonc` | Worker-Konfiguration: D1-Datenbank `uav-budget`, Durable Object `ModelRoom` (SQLite) |

`public/index.html`, `public/datcom.wasm` und `dist/` sind Build-Ergebnisse und stehen nicht im Repository. Die Einzelseite
enthält DATCOM eingebettet (gzip, Base64), die Worker-Seite lädt `datcom.wasm` erst, wenn jemand DATCOM rechnet.

Rechenkern in `calc/src/`:

| Datei | Inhalt |
|---|---|
| `core.js` | Atmosphäre, Profilpolaren, Widerstand, Antrieb (Impuls), Flügelstruktur, Rechenfall |
| `vlm.js` | Wirbelgitter (Weissinger) mit Pfeilung |
| `layout.js` | Rumpfformen, Leitwerk, drei Motoranordnungen, Massen in x/y/z, Schwerpunkt, Trägheit, Neutralpunkt, Trimmung |
| `harness.js` | Verkabelung je Konfiguration (Spannungsfall, Erwärmung, Masse) |
| `ground.js`, `tail.js` | Landung ohne Fahrwerk, Hand-/Katapultstart; Leitwerk, Träger, Rumpfröhre, Pylon und Motorgondel als tragende Bauteile |
| `bau.js` | Bauraum und Freigang: Propellerkreis gegen alle Teile (14 CFR 23.925), Boden, Heck, Flügellage, Einbauten in Gondel bzw. Rumpf, Komponenten am Flügel |
| `shade.js` | Schatten von Seitenleitwerk, Motorgondel, Pylon und Propeller auf den Zellen, Verschaltung mit und ohne Bypassdioden |
| `prop.js`, `power.js` | Propeller (Blattelement) und Motor; Propellerstrahl, Drall, Normalkraft, Schubmoment |
| `aeroel.js`, `vib.js` | Balkenmodell, Divergenz, Flattern; freies Flugzeug, Leitwerks- und Ruderflattern, Propeller-Wirbelflattern, Massenausgleich, Standschwingversuch |
| `dyn.js`, `controls.js` | Flugdynamik (MIL-F-8785C); Quer-, Höhen- und Seitenruder |
| `batt.js`, `turb.js` | Akkuspannung über dem Ladezustand; Dryden-Turbulenz und Bildruhe an der Kamera |
| `sim.js`, `ext.js` | Sonne, Wetter, Tages- und Dauerflug, Energie in der Höhe; Einsatzleistung, SORA, Unsicherheit |
| `solar.js` | ganze quadratische Zellen in rechteckigen Modulen auf Flügel und Höhenleitwerk packen; Zellband je Profil und Tiefe aus Stich und Dehnung der gebogenen Zelle bzw. aus der Abweichung des ebenen Moduls |
| `facet.js` | NeuralFoil (Netz xlarge) im Browser: Kulfan-Anpassung, Polaren des Profils mit ebenen Modulen als Differenz zum Originalprofil |
| `cad.js` | CAD-Export der Geometrie (JSON für CATIA) |
| `step.js` | STEP-Leser (ISO 10303-21, AP203/AP214): Baugruppe und Einheiten, Flächen (Ebene bis NURBS) abtasten, Flügel-, Leitwerks- und Rumpfschnitte |
| `datcom_wasi.js`, `datcom_ein.js`, `datcom_aus.js`, `datcom.js`, `datcom_stand.js` | Digital DATCOM: WASI-Laufzeit für `datcom.wasm`, Eingabedeck, Leser der Druckausgabe; Geometrie aus Rechner oder CATIA, Rechenläufe, Kennwerte, Vorrang vor den Formeln mit Quellenmarke; gespeichertes Ergebnis prüfen (Speicher, Datei, Team), Zustand, Vorrang in Studien |
| `kenn.js`, `opt.js` | Kenngrößen mit Richtung und Rechenaufwand, Grundbedingungen; Entwurfsvorschläge (Optimierer, auch im Web Worker) |

Oberfläche: `ui-*.js` (Ansichten, `ui-doc.js` Datei, `ui-req.js` Anforderungen und Kommentare, `ui-opt.js` Entwurf, `ui-datcom.js` DATCOM),
`team.js`/`team.html`/`team.css` nur in der Worker-Seite.

## Einmalige Einrichtung

### 1. Repository auf GitHub

Leeres Repository anlegen (ohne README), dann:

```bash
git remote add origin https://github.com/<konto>/waldbrand-uav-rechner.git
git push -u origin main
```

### 2. Cloudflare mit dem Repository verbinden

**Worker gibt es schon** (Name `waldbrand-uav-rechner`):
Cloudflare-Dashboard → **Workers & Pages** → `waldbrand-uav-rechner` → **Settings** → **Builds** → **Connect**,
GitHub-Konto autorisieren, Repository wählen.

**Worker gibt es noch nicht:** **Workers & Pages** → **Create application** → **GitHub** →
Repository wählen.

Einstellungen in beiden Fällen:

| Feld | Wert |
|---|---|
| Branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | leer lassen (`/`) |

Der Worker-Name im Dashboard muss `waldbrand-uav-rechner` sein wie in `wrangler.jsonc`, sonst bricht der Build ab.

### 3. Team-Passwort und Datenbank (nur falls noch nicht geschehen)

- Team-Passwort: Worker → **Settings** → **Variables and Secrets** → Secret `TEAM_KEY` anlegen
  (oder `npx wrangler secret put TEAM_KEY`). Secrets bleiben über alle Deploys erhalten. Ohne Secret
  meldet die Ansicht Team, dass noch kein Passwort gesetzt ist; der Rechner selbst läuft trotzdem.
- Datenbank: Die D1-Datenbank `uav-budget` ist in `wrangler.jsonc` eingetragen und angelegt; die Tabelle
  `models` legt der Worker beim ersten Zugriff an.
- Durable Objects: Die Klasse `ModelRoom` legt der erste Deploy über den Eintrag `migrations` in
  `wrangler.jsonc` an (SQLite-Speicher, im Free-Plan enthalten). Diesen Eintrag nie ändern oder entfernen.

Danach genügt ein Push auf `main`. Den Build-Verlauf zeigt Cloudflare unter **Deployments**,
GitHub zeigt am Commit ein Häkchen oder Kreuz.

## Lokal arbeiten

Voraussetzung: Node.js 20 oder neuer.

```bash
npm run build          # Seiten bauen und prüfen; dist/uav-budget.html direkt im Browser öffnen
npm run docs           # docs/BERECHNUNGEN.md nach Änderungen am Formelkatalog neu erzeugen
npm install            # Wrangler für den lokalen Worker
echo 'TEAM_KEY="test"' > .dev.vars
npm run dev            # http://localhost:8787 mit Teamarbeit
```

Ohne Wrangler und Cloudflare-Konto: `npm run teamsim` startet eine Nachbildung der Cloudflare-Laufzeit
(`calc/tests/cfsim.mjs`: Durable Objects mit SQLite über `node:sqlite`, WebSockets, D1, Seiten aus `public/`)
unter http://127.0.0.1:8787 mit dem Team-Passwort `test`. Sie braucht Node.js 22 und das Paket `ws`
(kommt mit Wrangler).

Wer lokal `npm install` ausführt, sollte die entstehende `package-lock.json` mit einchecken,
damit Cloudflare immer dieselbe Wrangler-Version verwendet.

Browsertests (`calc/tests/t*.cjs`, `interact.cjs`, `presets.cjs`, `hint.cjs`, `elshot.cjs`) brauchen Playwright
und öffnen `dist/uav-budget.html`; Bilder landen in `calc/tests/out/`. `t15.cjs` prüft „Entwurf berechnen“ im
Browser, `t18.cjs` dasselbe bei unerreichbaren Anforderungen (Diagnose, Weiterrechnen), `t19.cjs` bei nicht baubarem
Ausgangsentwurf (verletzte Bauraum-Prüfung, „Woran hängt es?“), `t20.cjs` Solarmodule und Ruderbedingungen, `t21.cjs` Module
gebogen oder eben, Moduldaten wie AtlantikSolar und den CAD-Export, `t17.cjs` den Optimierer im
Rechenkern (auch mehrere Inseln mit Austausch und eine Grenze bei null), `t16.cjs` die Teamarbeit mit zwei Browsern gegen die Nachbildung
oder mit `TEAM_BASE=http://127.0.0.1:8787` gegen `npm run dev`.

## Zugriff

- Der Rechner selbst ist für alle mit dem Link nutzbar; ohne Anmeldung bleibt alles im eigenen Browser.
- Teammodelle lesen und ändern: nur mit dem Team-Passwort (ein gemeinsames für alle, keine Konten). Der Name
  beim Anmelden dient nur der Anzeige. Das Passwort steht im Browser, bis man sich abmeldet.
- Soll die Seite nicht öffentlich sein: beim Worker unter **Settings → Domains & Routes**
  Cloudflare Access aktivieren und die E-Mail-Adressen des Teams freigeben.
