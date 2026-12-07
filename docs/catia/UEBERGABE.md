# Übergabe: Waldbrand-UAV in CATIA V5 aufbauen

Stand 19.11.2026. Diese Datei ist für die nächste Sitzung (Claude Code auf dem Windows-Rechner) geschrieben:
Was es schon gibt, was am Rechner vorhanden ist und wie man vorgehen sollte.

## 1. Worum es geht

- Studententeam, solares Starrflügel-UAV zur Waldbrandüberwachung (5–6 m Spannweite, 8–15 kg).
- Die Auslegung läuft im **Waldbrand-UAV-Rechner** (Browser). Repository `Divitare/waldbrand-uav-rechner`
  (öffentlich), Veröffentlichung über Cloudflare bei jedem Push auf `main`.
- Nächster Schritt: Den Entwurf aus dem Rechner **per Python-Skript in CATIA V5** aufbauen. Danach Bilder und
  Messwerte aus CATIA holen, mit dem Rechner vergleichen und die Skripte nachbessern.
- Der Rechner exportiert dafür die Geometrie als JSON („Datei → CAD-Geometrie für CATIA“). Diese Datei ist die
  einzige Schnittstelle; CATIA muss nichts vom Rechner wissen.

## 2. Was am Windows-Rechner vorhanden ist (geprüft am 19.11.2026)

| Was | Befund |
|---|---|
| CATIA | **V5-6R2012** (= V5R22), Hochschulversion „CATIA V5 für Hochschulen“, deutsche Oberfläche, `C:\Program Files\Dassault Systemes\B22\win_b64\code\bin\CNEXT.exe` |
| Lizenz | läuft; neues Part angelegt, **Generative Shape Design** geladen (Menü Einfügen zeigt Drahtmodell, Flächen, Volumen, Operationen) |
| Python | **3.14.3** (64 bit) unter `%LOCALAPPDATA%\Programs\Python\Python314\`; zusätzlich 3.15 installiert, das **nicht** verwenden |
| Pakete | `pywin32` und `pycatia` sind **nicht** installiert |
| Verhalten | CATIA hängt beim Laden einer Arbeitsumgebung oder eines neuen Dokuments 10–30 s („Keine Rückmeldung“); Dialoge öffnen sich teils am Bildschirmrand |

Der Nutzer möchte, dass nur freigegebene Ordner benutzt werden (kein Vollzugriff auf Explorer). Vorschlag:
ein Arbeitsordner, z. B. `%USERPROFILE%\Documents\UAV-CATIA\`, darin `skripte\`, `eingabe\` (JSON aus dem
Rechner), `modelle\` (CATParts), `bilder\`, `berichte\`.

## 3. Einrichten

```powershell
cd $env:USERPROFILE\Documents\UAV-CATIA      # Arbeitsordner aus Abschnitt 2 (%USERPROFILE% heißt in PowerShell $env:USERPROFILE)
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install pywin32 pycatia
```

Erster Test bei laufendem CATIA (Verbindung über COM):

```python
from pycatia import catia
caa = catia()
print(caa.name, caa.documents.count)
doc = caa.documents.add("Part")          # neues Part
print(doc.name)
```

Klappt `pycatia` mit R2012 nicht vollständig, geht alles auch direkt mit `win32com.client.Dispatch("CATIA.Application")`
(die Automation-Schnittstelle von V5 ist seit Jahren gleich; Methodennamen englisch, unabhängig von der deutschen Oberfläche).
Vor größeren Skripten jede benutzte API-Funktion einmal einzeln prüfen.

**Rückmeldung ohne Klicken** (dafür ist die Skriptsteuerung da):
- Bild: `caa.active_window.active_viewer.capture_to_file(format, pfad)` (COM: `ActiveWindow.ActiveViewer.CaptureToFile`),
  vorher Ansicht setzen (`reframe`, Blickrichtung über den Viewpoint).
- Messen: Arbeitsumgebung `SPAWorkbench` des Dokuments, `GetMeasurable(referenz)` → Fläche, Volumen, Schwerpunkt,
  Längen, Abstände. Damit die Kontrollwerte aus Abschnitt 6 prüfen.
- Nach jedem Schritt `part.update()` und das Part speichern (`.CATPart` im Ordner `modelle\`).

## 4. Die CAD-Datei aus dem Rechner

Zwei Wege:
1. Im Rechner: Knopf **Datei** → „CAD-Geometrie für CATIA“ → „Geometrie herunterladen (.json)“.
2. Ohne Browser aus einer Modelldatei (Export „Datei herunterladen“, `*.uav.json`), mit Node.js ab 20 und dem Repository:
   `node calc/tools/cad_export.cjs modell.uav.json eingabe\entwurf.cad.json`
   (ohne Modelldatei: Standardentwurf). Die Modelldatei wird wie beim Laden im Rechner gelesen, auch ältere Stände
   (gleiche Regel, `calc/src/defaults.js` `docInputs`). Beispiel: `docs/catia/beispiel-standardentwurf.cad.json`.

Der Export wird in `calc/src/cad.js` erzeugt (Formel und Erklärung auch in `docs/BERECHNUNGEN.md`,
Eintrag „CAD-Export der Geometrie“).

### Konventionen

- Längen **mm** (auf 0,1 mm), Winkel **Grad**, Massen **g**, Trägheitsmomente kg·m².
- Achsen: **x nach hinten ab der Rumpfnase, y nach rechts (rechter Flügel), z nach oben**; Ursprung Rumpfnase auf der
  Rumpfachse. Nur die **rechte Hälfte**; symmetrisch zur xz-Ebene, also in CATIA spiegeln.
- Profile normiert auf Tiefe 1 (Nase (0, 0), Hinterkante (1, 0)), **Selig-Reihenfolge**: Hinterkante → Oberseite →
  Nase → Unterseite → Hinterkante. Originalkoordinaten (UIUC bzw. ETH), 60–300 Punkte.
- Schnitt bauen: Profil mit der Tiefe skalieren, um den **t/4-Punkt** um `twist_deg` drehen (**positiv = Nase hoch**),
  so verschieben, dass die Vorderkante auf `le` liegt. `le`/`te` sind die Punkte **nach** der Drehung und nach dem
  Flügelsitz `wing.seat` (der ganze Flügel ist so verschoben, dass die Wurzel-Hinterkante auf der Gondeloberkante bleibt);
  Kontrolle: |te − le| = chord. Schnitte stehen **senkrecht** (Ebenen parallel zur xz-Ebene), auch im V-Form-Bereich.

### Inhalt (Schlüssel)

| Schlüssel | Inhalt |
|---|---|
| `airfoils.wing`, `airfoils.tail` | Profilname, Dicke `t`, `coords` [[x, z], …] |
| `wing.sections[]` | `eta`, `label` (Wurzel, Knick, Querruder innen/außen, Teilung, Spitze), `y`, `chord`, `le`, `te`, `twist_deg`; bei ebenen Modulen `facets` [[x/c vorn, x/c hinten], …] je Modulreihe an diesem Schnitt |
| `wing.incidence_deg` | Einstellwinkel (Anstellwinkel der Wurzelsehne im Reiseflug, Rumpf liegt dann in Flugrichtung); ist in `twist_deg` schon enthalten. `incidence_basis`: Zustand, für den er gilt (Fahrt `v`, Dichte `rho`, c_A `CL`, Höhe `h_m`, Temperatur `T_C`) |
| `wing.seat` | Flügelsitz: Drehpunkt `pivot` (als Text: Hinterkante der Wurzel, bei negativem Einstellwinkel Vorderkante der Wurzel), Verschiebung `dx`, `dz` nach der Drehung um t/4, damit dieser Punkt auf der Gondeloberkante bleibt; in `le`/`te` schon enthalten |
| `wing.dihedral` | V-Form `deg` ab `from_y` (in den `le`-Höhen schon enthalten) |
| `wing.spar` | Holmart, Lage `x_c`, je Schnitt `height` = Abstand der Gurtschwerpunkte (Hebelarm, aus der Profildicke am Holm) und `depth` = Profildicke am Holm |
| `wing.ailerons` | `eta0`, `eta1`, Anzahl Segmente, Segmentgrenzen `segment_eta`, Drehachse `hinge_x_c`, `hinge_line` (nur Anfang und Ende), `hinge_polyline` mit `hinge_polyline_eta` (Linienzug durch Knick, Teilungen und Segmentgrenzen, so bauen), Ausschlag; Werte wie in der Ruderrechnung begrenzt |
| `wing.splits` | Flügelteilungen (`eta`, `y`) |
| `htail` | Spannweite, Tiefe, `x_le`, `z` (vor der Drehung um t/4, `pivot_x_c`), `sections` (Vorder- und Hinterkante nach der Drehung), `layout` (`conventional` = Normalleitwerk, `T`; `layout_key` ist der Schlüssel im Rechner), `incidence_deg` (unbelastet, so bauen) und `incidence_loaded_deg` (im Reiseflug, Träger durch die Leitwerkslast gebogen), `incidence_basis` wie beim Flügel, Höhenruder bzw. Pendelruder mit Aussparung ±`cutout_halfwidth` um y = 0 (`cutout_at` = `mitte`: Seitenleitwerk bzw. Träger in der Mitte) bzw. um y = ±`vtail.y` an den Trägern (`cutout_at` = `träger`, Doppelträger) |
| `vtail` | Anzahl, `y`, Höhe, Wurzel-/Spitzentiefe (flächentreues Trapez, Spitze 62 %), `x_le_root`/`x_le_tip`, `z_root`/`z_tip`, Seitenruderachse, Seitenruder ab `z_from` (bzw. bis `z_to` beim T-Leitwerk) über dem Fuß |
| `fuselage` | Typ, Länge, Durchmesser, `contour` (Konturgesetz: elliptische Nase bis `n1`, Zylinder bis `t0`, Heck ab `t0`: die Gondel läuft bis zum Ende auf `d_end` = D/4 aus; Seglerrumpf: Schale bis `l_pod`, dahinter die Röhre mit dem Durchmesser `d_end` am Ende, Oberkante am Ende auf `z_top_end`; die Formel steht als Text in `law`), `stations` [{x, z, d}] (Kreise mit Mittelpunkt z; Nase verdichtet, Knicke als Stationen), `boom` (Rohr von `start` nach `end`, Durchmesser `d`, bei Doppelträger y = ±`y`; `fairing`: Rückenhutze zwischen Gondel und Rohr von `x0` bis `x1`, Breite `width`, Höhe am Ende `height_end`, `profile` [x, z Gondeloberkante, z Rohrunterseite]), `tail_mount` (Leitwerksbock zwischen Träger und waagerechtem Leitwerksfuß in Höhe `z_top`, von `x0` bis `x1`, Breite `width`, Anzahl `count`, Höhe an der Vorderkante `gap_front`, `profile` [x, z Unterkante = Trägeroberkante]; Bauform offen) |
| `propulsion` | Anordnung, Propellerdurchmesser, Propellerebene `prop_plane_x`, Nabe `hub_z`, `hub_r`, Blattlänge `blade_len`, Motor, Gondel, Pylon; Zugpropeller in der Nase: `spinner` (Ø `d` von `x_tip` bis `x_base`) und Motorspant `firewall_x` (Skizze) |
| `landing` | Kufe oder Bauchlandung: Bodenpunkt `x`, `z` in der Landelage `pitch_deg` (Kufe: unbelastete Sohle, `height` unter der Rumpfunterkante; Bauchlandung: tiefster Punkt der Unterseite), Federweg `stroke`, `clearance` (tiefster Punkt von Unterseite, Trägeranfang und Heck über Grund, `unloaded` unbelastet und `compressed` voll eingefedert, Ort `at_x`, Teil `part`) |
| `launch` | Katapult: Schiene `rail`, Neigung, Schienenanfang `rail_start_height` über Grund, `cradle_min` (Lagerhöhe über der Schienenoberkante, damit der Propellerkreis frei bleibt; 0 = frei), Haken `hook` und `hook_mass_g` (Lage wie der Massenposten Landung; bei Kufe unter t/4 der Flügelwurzel, wandert mit dem Flügel); Handstart: Abwurfhöhe und Bahnwinkel |
| `solar` | `mount` (`bent` gebogen / `flat` eben), Zelle, Modulformat (`module.rows` = `cells_deep` = Zellen in der Tiefe je Modul, `depth` = abgewickelte Modultiefe inkl. Rand), bei eben `facet` (größte Abweichung, Knicke, Umschlag, Flächenanteil); `wing_modules[]` und `ht_modules[]`: je belegte Modulreihe `corners` = vier 3D-Ecken auf der Oberseite (vorn innen, vorn außen, hinten außen, hinten innen), `module_row` (Reihe in Flugrichtung, wie `row`), `cells_span` Zellen in Spannweitenrichtung × `cells_deep` in der Tiefe, davon `cells` belegt (bei fester Zellzahl endet die Reihe hinter ihrer letzten belegten Zelle); Zellen entlang der Spannweite nach `cells_span`, nicht nach `cells`. Gedrehte Module (gepfeiltes Zellband) sind Rechtecke |
| `mass` | Gesamtmasse, Schwerpunkt `cg`, `inertia` (Ixx, Iyy, Izz, Ixz um den Schwerpunkt, Achsen wie der Export; CATIA zeigt −Ixz), `items[]` mit Lage, Gruppe `grp` (`wing` wandert mit dem Flügel, auch Komponenten am Flügel wie Fahrtmesser und Lichter sowie die Kufe; `pod` bleibt), Eigenträgheit `inertia_own` [Ixx, Iyy, Izz, Ixz] um den Schwerpunkt des Postens (Paare mit y > 0: Schwerpunkt des Postens auf y = 0, die Anteile m·y² beider Hälften stecken schon in `inertia_own`; Steiner zum Gesamtschwerpunkt deshalb nur mit x und z) und bei Einbauten Hüllquader `box_mm` (`box_estimated`: aus der Masse geschätzt; `outside`: true, wenn außen angebaut); Σ(inertia_own + Steiner) = inertia; Servos einzeln je Querrudersegment, Höhen- und Seitenruder. **y > 0 heißt: je zur Hälfte bei +y und −y** |
| `zusatz` | ab Version 2, gleiche Schlüssel wie die frühere `*.zusatz.json` aus `skripte/rechner_zusatz.cjs` im Arbeitsordner (nicht im Repository): Eingaben, Flugzustand, Neutralpunkt, Propellerblatt mit Nabe, Sperrzylinder und Landefreigang (offen und als angelegtes Klappblatt mit Spitze `gefaltet_spitze_x_r`, je unbelastet und eingefedert; `gefaltet` ist der tiefere von Gelenk und Spitze, `gefaltet_gelenk` der frühere Prüfpunkt 35 mm unter der Nabe), Landung mit Kufenskizze (hinteres Ende = Bodenpunkt) und Bodenfreiheit der Unterseite, Start, Bauraumprüfung (mit Werten), Servos, bemessene Struktur (Holmstationen mit Gurtquerschnitt und -dicke, Steckungen, Träger), Lasten (Böe bei V_B und V_max) und Solar (Module, Bandkanten, Stränge); bei fester Strukturmasse `struktur` und `lasten` = null |

Geprüft: Fläche aus den Schnitten = `wing.area_mm2`; Modulecken höchstens 0,3 mm neben der Profiloberseite
(zwischen den Schnitten linear).

## 5. Vorgehen in CATIA (Vorschlag)

Jeder Schritt ein eigenes Skript, das die JSON liest, ein eigenes geometrisches Set erzeugt, das Part speichert,
ein Bild schreibt und Kontrollwerte in `berichte\` ablegt. Erst weiter, wenn der Schritt stimmt.

1. **Ein Profil**: Punkte und Spline des Wurzelschnitts in einem geometrischen Set; Hinterkante geschlossen
   (Dicke beachten). Kontrolle: Tiefe, Dicke.
2. **Flügel**: alle Schnitte als Splines, je Abschnitt zwischen zwei Schnitten Mehrschnittfläche (gerade
   Kanten wie im Rechner), dann spiegeln. Kontrolle: projizierte Fläche, Spannweite, mittlere Profiltiefe.
3. **Holm, Querruderachse, Teilungen**: Linien und Ebenen; Querruder abtrennen.
4. **Leitwerke**: Höhenleitwerk (Rechteck, Leitwerksprofil, Einstellwinkel), Seitenleitwerk (trapezförmig).
5. **Rumpf und Träger**: Drehkörper bzw. Mehrschnittfläche durch die Kreise der Stationen; Rohr(e); Propellerkreis
   als Scheibe zum Prüfen der Freigänge.
6. **Solarmodule**: gebogen = Viereck auf die Flügeloberseite projizieren; eben = ebene Fläche durch die Ecken,
   Abstand zur Kontur messen (muss ≤ `solar.facet.deviation_max` sein).
7. **Massen**: Punkte mit Massen als Parameter; Schwerpunkt aus CATIA mit `mass.cg` vergleichen.
8. **Abgleich**: Abweichungen berichten. Liegt ein Fehler im Export, im Repository `calc/src/cad.js` ändern.

## 6. Braucht die neue Sitzung das Repository?

Nicht zwingend: Für die Skripte reicht die JSON-Datei mit dieser Beschreibung. **Lesezugriff ist aber nützlich**:
`calc/src/cad.js` (Definition des Formats), `calc/tools/cad_export.cjs` (Export ohne Browser),
`docs/BERECHNUNGEN.md` (alle Formeln mit Quellen), `docs/catia/beispiel-standardentwurf.cad.json`.

Falls am Rechner etwas geändert werden muss:
- Auf einem eigenen Zweig arbeiten, fertig per Fast-Forward nach `main` (jeder Push auf `main` wird veröffentlicht).
- Vor dem Commit `npm run build` (baut, prüft `docs/BERECHNUNGEN.md` gegen den Formelkatalog, läuft `calc/tests/check.cjs`);
  nach Änderungen am Formelkatalog `npm run docs`.
- Das Repository ist öffentlich: keine Passwörter oder Schlüssel einchecken. Das Team-Passwort ist nur ein
  Cloudflare-Secret; Tests nutzen lokal `test`.
- Antworten an den Nutzer auf Deutsch.

## 7. Fachlicher Stand, der für das CAD wichtig ist

- **Solarzellen**: SunPower E60 (oder Nachfolger), 125 × 125 mm pseudoquadratisch, 165 µm, in Streifenmodulen eine
  Zelle tief, bis 6 Zellen lang, wie AtlantikSolar (ETH). Moduldaten: 23,7 % am fertigen Modul, 590 g/m², 0,3 %/K.
  Die Module sollen in die Flügelstruktur integriert werden und dort die Bespannung ersetzen.
- **Gebogen oder eben**: Der Rechner vergleicht beides. Gebogen (Zellen folgen der Oberseite) ist aerodynamisch
  besser, wenn die Module stufenlos eingebettet sind; eben braucht auf 30 cm Tiefe 4–5 mm Abweichung und Knicke von
  6–10°, kostet rund 25 % Profilwiderstand. Im CAD beide Varianten darstellbar halten (`solar.mount`).
- **Offen**: Auf 30,5 cm Tiefe passen mit den Vorgaben des Rechners (Zellen bis 90 % der Tiefe, 2 mm Modulrand,
  3 mm Fuge, 0,10 % Dehnung) über weite Teile der Spannweite nur eine Zellreihe; AtlantikSolar hatte zwei Reihen über
  die ganze Spannweite. Mit 92 %, 1 mm Rand und 2 mm Fuge passen 68 von 88 Zellen, mit Querruderachse bei 90 % 80.
  Die Toleranzen des eigenen Moduls festlegen und im Rechner eintragen, bevor das CAD als endgültig gilt.
- Quelle für AtlantikSolar: Oettershagen, P. (2018), Dissertation ETH Zürich Nr. 24947 (Tab. 4.1, Kap. 5).
