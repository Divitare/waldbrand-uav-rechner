# Übergabe an die Cloud-Sitzung (07.12.2026, 17 Uhr)

Arbeitsnotiz für die Fortsetzung in der Cloud. **Vor dem Zusammenführen in `main` löschen** (`git rm UEBERGABE_CLOUD.md`).

## Wo der Stand liegt

Branch `fehlerliste` (dieser Branch):

| Commit | Inhalt |
|---|---|
| `a363c79` | Runde 1: Fehlerliste abgearbeitet, Digital DATCOM als Prüfrechnung, 1. Schlussprüfung behoben (457 Prüfungen) |
| `4205fc7` | 2. Schlussprüfung, Gruppe A (DATCOM-Auswertung, CATIA-Weg, Texte, Team-Verlauf), gegengeprüft, 504 Prüfungen |
| `665d7b8` | **WIP SC1, ungeprüft** (Nachbesserung angefangen, beim Umzug angehalten) |
| Merge `fehlerliste4` | 2. Schlussprüfung, Gruppe G (Geometrie, CAD-Export, Doku, Lizenz), gegengeprüft |
| `0ec83a8` | Beispieldatei `docs/catia/beispiel-standardentwurf.cad.json` neu erzeugt (Kufe in Gruppe `wing`) |

Stand jetzt: **518 Prüfungen grün**, mit
`node calc/tools/build.mjs && node calc/tools/docs.mjs && node calc/tools/docs.mjs --check && node calc/tests/check.cjs`.

## Regeln

- Antworten an den Nutzer auf Deutsch, in einfacher Sprache.
- Das Repository ist öffentlich, und jeder Push nach `main` wird sofort veröffentlicht. Deshalb **nichts nach `main`**,
  nichts in `main` zusammenführen und keinen Pull Request ohne Rückfrage. Pushen nur auf `fehlerliste`.
- Keine Benutzerpfade, Namen, E-Mail-Adressen, Passwörter oder Schlüssel einchecken. Keine CATIA- oder STEP-Dateien
  des Nutzers.
- Commits als `Claude <noreply@anthropic.com>` (wie die bisherigen Commits). Jede Commit-Nachricht endet mit
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `calc/src/step.js`, `calc/src/datcom_wasi.js` und `calc/data/datcom.wasm` sind Kopien aus dem Ordner
  `werkzeuge/datcom/`. Der liegt nur beim Nutzer, nicht im Repository. **Nicht ändern.** Wenn es doch nötig ist, im
  Bericht genau sagen, was geändert wurde, damit der Nutzer es lokal überträgt.
- Alle Rechenkern-Dateien in `calc/src` teilen einen Gültigkeitsbereich (Reihenfolge in `calc/tools/modules.json`).
  Neue Namen auf oberster Ebene dürfen nicht doppelt vorkommen.

## Noch zu tun

### 1. SC1 fertig machen (Gegenprüfung: nicht in Ordnung)

**Befund:** In `dcmGeoStep` (`calc/src/datcom.js`) wird seit Gruppe A SSPNE an den Rumpf gekoppelt, der an DATCOM geht.
Ein Sonderfall ist ein Fertigungsmodell, dessen Rumpfteile in der Zuordnung auf „nicht für DATCOM“ stehen. Dann erkennt der
STEP-Leser nur den Leitwerksträger als Rumpf: 5 Stationen, R 15 mm, x = 814 … 2412 mm (CATIA), also erst hinter der
Flügelhinterkante. Weil r ≤ 1 mm ist, setzt der Code SSPNE mit dem Rumpf des Rechners. An DATCOM geht aber nur der Träger.

| Rechnung | C_nβ | C_Yβ | Ergebnis |
|---|---|---|---|
| vorher | – | – | „unbrauchbar“, es galten die Formeln |
| jetzt | 0,1016 | −0,363 | „aktiv“; Hauptrechnung C_nβ 0,0977 (Quelle d), Spirale Level 2 (T₂ 14,8 s) |
| mit CATIA-Rumpf | 0,0438 | −0,195 | – |
| mit Rechner-Rumpf | 0,0429 | – | – |
| Formel starr | 0,0526 | −0,220 | – |

**Korrektur aus der Gegenprüfung:**

- `ru` festlegen, bevor der Ursprung `o` berechnet wird.
- Den CATIA-Rumpf nur nehmen, wenn er unter der Flügelwurzel liegt: größte halbe Breite zwischen `w.xLE0` und
  `w.xLE0 + w.cr` über 1 mm.
- Sonst rechnen wie ohne CATIA-Rumpf: im else-Zweig der Rechner-Rumpf samt Träger, an den CATIA-Flügel geschoben, und
  SSPNE = b/2 − d_F/2. Dazu ein Hinweis.
- Neue Prüfung in `check.cjs`. Eingabe: `ext` mit einem Rumpf nur aus Trägerstationen hinter der Flügelhinterkante und
  se = b/2. Erwartet: `geo.rumpf.q === 'r'`, SSPNE = b/2 − d_F/2, DATCOM-C_nβ höchstens 1,3-mal die Formel.

**Stand im WIP-Commit `665d7b8`:** Die Auswahl ist eingebaut (`ruM`, `breiteZwischen`, zusätzlich mindestens die halbe
Wurzeltiefe Überdeckung), ebenso der Hinweistext im else-Zweig. Noch zu tun:

- Prüfen, ob `dcmTxtZahl` existiert. Wenn nicht, die übliche Zahlformatierung in `datcom.js` nehmen.
- Prüfen, ob alle späteren Stellen in `dcmGeoStep` mit `ru` und `ruM` stimmen.
- Die neue Prüfung in `check.cjs` schreiben.
- Alles laufen lassen.
- Der Rechner-Weg und die Zahlen des Standardentwurfs müssen gleich bleiben.

Die STEP-Dateien des Nutzers gibt es in der Cloud nicht. Deshalb mit einer gebauten `ext`-Eingabe prüfen.

### 2. Folge von DK1 dokumentieren (Gegenprüfung, Regression 2)

Die gemeinsame Klemme der Profilsteigung (`FOIL_SLOPE_LIM`: Flügel 5,2 … 7,0/rad) trifft auch verlässliche Polaren.
Ein Beispiel ist die Vorlage AtlantikSolar: Die Polare MH 139F hat 7,965/rad bei Konfidenz 1,00 und geht jetzt mit 7,0
an DATCOM. Mit DATCOM-Vorrang ändert sich:

| Größe | vorher | jetzt |
|---|---|---|
| C_Lα | 7,077 | 6,629 |
| x_S | – | −15,4 mm |
| Leistung Reiseflug | 41,84 W | 41,67 W |
| Excess Time | 7,05 h | 7,13 h |
| Spirale | Level 1 | Level 2 |

Ohne DATCOM ist alles gleich. Der Standardentwurf ist nicht betroffen. Weitere geklemmte Polaren bei Standard-Re:

| Polare | Steigung | Konfidenz |
|---|---|---|
| s7075 | 7,10 | 0,95 |
| e214 | 7,01 | 0,91 |
| fx63137 | 7,42 | 0,99 |

Zu tun:

- Im v-Text von `dc-deck` (`calc/src/formulas.js`) und im Kommentar zu `foilSlope` (`calc/src/core.js`) erwähnen.
- Optional: ein Hinweis in der Ansicht DATCOM, wenn c_lα geklemmt wurde.
- Ob DATCOM bei hoher Konfidenz die ungeklemmte Steigung bekommt, ist eine Teamfrage. Sie gehört in den Bericht.

### 3. Abschluss

- Bauen und alle Prüfungen laufen lassen. Die Zahl der Prüfungen nennen.
- Wenn in der Umgebung ein Browser vorhanden ist, `public/index.html` headless öffnen:
  - Ansicht DATCOM „Mit DATCOM rechnen“: alle 11 Läufe mit Status 0.
  - Alle Ansichten ohne Konsolenfehler.
  - Sonst den Test auslassen und das im Bericht sagen.
- Den Vergleich DATCOM gegen Formel für den Standardentwurf neu ausrechnen; die Zahlen aus Runde 1 stehen unten. In Node
  geht das wie im Block „DATCOM-Lauf“ in `check.cjs`.
- Committen, auf `fehlerliste` pushen, diese Datei vorher löschen.
- Den Schlussbericht an den Nutzer als letzte Nachricht schreiben, auf Deutsch und einfach. Inhalt:
  - Stand je Punkt der Fehlerliste: erledigt, teilweise oder offen, mit Grund; siehe Anhang.
  - DATCOM-Einbau.
  - DATCOM gegen Formel.
  - Folgen für den Standardentwurf.
  - Neue offene Punkte und offene Teamentscheidungen.
  - Was noch lokal zu tun ist.

## Was nur beim Nutzer zu Hause geht

- STEP-Prüfung mit den eigenen CATIA-Dateien (`werkzeuge/datcom/step_pruefen.cjs`).
- CATIA → DATCOM mit Modell v4.
- `FEHLERLISTE_RECHNER.md` liegt nicht im Repository. Der Statusabschnitt (Anhang) ist dort am 07.12. um 17 Uhr schon
  eingefügt. Änderungen danach nennt der Bericht.
- Die alten Arbeitskopien `rechner_fehler*` aufräumen.

## Neue offene Punkte (nicht beheben, nur berichten)

- **C_Yp, C_lp, C_np ohne Seitenleitwerksanteil:** DATCOM liefert sie so (VERTICAL TAIL zeigt CYP/CLP/CNP = 0).
  - Standardentwurf C_Yp: DATCOM −0,098, Formel −0,028.
  - Standardentwurf C_np: DATCOM −0,074, Formel −0,063.
  - Mit der Vorgabe `d` fehlt der Seitenleitwerksanteil. Das sollte untersucht werden.
- **Plausibilitätsprüfungen fehlen teilweise:** `dcmDaempfungPruefen` prüft in der Gruppe nur C_lp, nicht C_np. Für
  C_Yβ, C_nβ und C_lβ aus DATCOM gibt es gar keine Plausibilitätsprüfung.
- **Profilsteigung des Seitenleitwerks:** Die Formel nimmt fest 2π·0,9 = 5,65/rad, DATCOM bekommt die geklemmte Polare
  (5,23/rad). Das ist uneinheitlich, neben dem Faktor 1,55.
- **Fehlendes C_A,max:** Bei S1223, S1210, E423 und HT 14 endet die α-Tabelle vor DATCOMs C_A,max. Dort gilt ohnehin die
  Formel.
- **Methodensprung bei 13°:** DATCOM springt dort für x_N (Bild 4.1.3.3-55A). Bei gepfeilten Höhenleitwerken mit großer
  Streckung wäre das zu prüfen.
- **MAC der Flosse im Rechner-Weg:** 0,81·c_W statt genau 0,825·c_W. Die Wirkung ist klein (c_lα,V +0,45 %).
- **Rumpfbreite für DATCOM:** SSPN − SSPNE ist die halbe Rumpfbreite in Höhe der Flügelsehne. Bei Schulter- und
  Hochdeckern passt vielleicht die größte halbe Breite besser.
- **CAD-Export ohne Browser:** Er wendet ein gespeichertes DATCOM-Ergebnis nicht an, der Export im Browser schon.
  Beispiel Standardentwurf:

  | Größe | ohne Browser | im Browser |
  |---|---|---|
  | Höhenleitwerk | −0,428° | +0,142° |
  | x_S | 604,6 mm | 607,1 mm |

  Das braucht eine Teamentscheidung.
- **Kopfzeilen von `uebernehmen.cjs`:** Es schreibt „Kopie von werkzeuge/…“ in die Kopien. Vorschlag: ein neutraler Kopf.

## Offene Teamentscheidungen

- Fehlerliste: L14 B, L16 B, L1, L6/L5/L17b, L7, F3, H18, Kalibrierung zu H19, q_H/q, L10, Zellenstrang im Höhenleitwerk.
- Faktor 1,55 beim Seitenleitwerk.
- CATIA-Fingerabdruck ohne Flügelmaße.
- Servo-Regel für die Gelenkmomente: die Vorgabe Formel weicht hier vom Grundsatz „DATCOM hat Vorrang“ ab.
- Klemme der Profilsteigung bei verlässlichen Polaren (siehe 2).
- CAD-Export ohne Browser und DATCOM.

## Zahlen für den Bericht

- **Standardentwurf ohne DATCOM:** Abflugmasse 8,0877 kg, Reiseflug 85,46 W, Ausdauer 17 h 58 min, Excess Time −8,17 h.
- **Mit DATCOM-Vorrang:** 8,0881 kg, 85,36 W, 17,97 h, −8,10 h.

**DATCOM gegen Formel, Standardentwurf, Runde 1** (vor DK1, DK4 und N5; neu ausrechnen):

| Größe | Abweichung |
|---|---|
| C_Lα | +11 % |
| Neutralpunkt (45,8 → 46,7 % MAC) | +2 % |
| dε/dα | +42 % |
| C_mq | +19 % |
| C_Lq | −31 % |
| C_mα̇ | +63 % |
| C_Yβ | −24 % |
| C_nβ | −34 % |
| C_lβ | +33 % |
| C_lp | −16 % |
| C_np | +18 % |
| C_nr | 0 % |
| C_lr | −7 % |
| C_mδ | −16 % |
| C_hδ | −44 % |
| C_hα | −106 % |
| C_lδ | −34 % |
| C_nδ | +75 % |
| C_D | +24 % |
| C_A,max | +5 % |

## Anhang: Statusabschnitt der Fehlerliste (Stand 07.12.2026, 17 Uhr)


Alle Punkte dieser Liste wurden am 06. und 07.12.2026 im Rechner bearbeitet: Zweig `fehlerliste` im
Repository, auf GitHub gepusht, aber **nicht** in `main` und damit nicht auf der Seite veröffentlicht. Jede Gruppe wurde umgesetzt, von einem zweiten,
unabhängigen Durchgang gegengeprüft und danach zusammengeführt. Danach kamen zwei Schlussprüfungen über den ganzen Rechner
aus mehreren Blickwinkeln (50 und 32 bestätigte Befunde, vor allem in den neuen Teilen DATCOM, CATIA-Import und
Oberfläche); alle bis auf einen wurden behoben und wieder gegengeprüft (SC1, CATIA-Rumpf nur unter der Flügelwurzel, wird in einer
Cloud-Sitzung fertig gemacht). Alle automatischen Prüfungen (`calc/tests/check.cjs`, jetzt
518, Stand 07.12.2026 17 Uhr) sind grün.

Bedeutung: **erledigt** = so umgesetzt wie vorgeschlagen; **teilweise** = der Teil, der jetzt ohne Entscheidung möglich war,
ist umgesetzt, der Rest wartet auf das Team; **offen** = bewusst nicht geändert (Grund dabei).

| Nr. | Stand | Was jetzt gilt – und was fehlt, mit Grund |
|---|---|---|
| F1 | erledigt | Seitenleitwerk ist überall ein flächentreues Trapez (Wurzel 340,0 mm, Spitze 210,8 mm, Fläche = S_S). Neutralpunkt und Hebelarm aus diesem Trapez; Seitenruder mit ∫c_f² dz des Trapezes. |
| F2 | erledigt | Flügelsitz: Schnitte drehen um t/4, die Wurzel-Hinterkante bleibt auf der Gondel; Träger läuft unter der Endleiste durch. Neue Bauraumprüfung „Flügelwurzel frei“; im Export `wing.seat`. |
| F3 | erledigt | Der V-Form-Knick ist für Module gesperrt wie eine Teilung. **Nicht umgesetzt:** Modul über den Knick, wenn er in eine Zellfuge fällt (Laminat geknickt) – Teamentscheidung; ändert den Standardentwurf nicht. |
| F4 | erledigt | Querruderachse zusätzlich als Linienzug durch Knick und Segmentgrenzen (`hinge_polyline`), Warnung bei Segment über dem Knick. Die vorgeschlagene neue Vorgabe ailEta0 = 0,55 wurde nicht gesetzt (ändert gespeicherte Entwürfe). |
| F5 | erledigt | Servomoment je Querrudersegment mit ∫c_f² dy des Segments; Seitenruder ebenso über das gebaute Trapez. |
| F6 | erledigt | Ein Modul wird nur gedreht, wenn dann mehr Reihen passen; kein Teamentwurf ist mehr gedreht. |
| F7 | erledigt | Solarleitung mit dem Strangstrom im MPP (6,27 A), 16 AWG, 78,8 g; Leitung zum Höhenleitwerk so lang wie ihr Weg. Die Referenz Sky-Sailor rechnet mit einer passenden Zelle und ist in der Validierung wieder grün. **Offen:** Zellen auf dem Höhenleitwerk – eigener Strang oder in Reihe mit einer Flügelhälfte (Teamentscheidung; alle Entwürfe haben dort bisher keine Zellen). |
| F8 | erledigt | Solarmasse je belegter Zelle im Zellmittelpunkt; dieselbe Verteilung für Schwerpunkt, Trägheit, Biegeentlastung, Aeroelastik. Die Solarmasse auf dem Höhenleitwerk bleibt eine Punktmasse. |
| L1 | teilweise | Spalt unter dem Seitenleitwerk wird gemessen (32,8 mm vorn), als geschätzter Leitwerksbock mit Masse (8,8 g) und Widerstand gerechnet und exportiert. **Offen:** wie der Bock gebaut wird (Klotz, schräge Flossenwurzel, andere Trägerhöhe) – Teamentscheidung. |
| L2 | erledigt | Aussparungen der Leitwerksruder (Höhenruder ±20,0 mm, Seitenruder ab 27,1 mm über dem Fuß) in Ruderwirkung, Servo, Export, DATCOM und Ruderflattern. |
| L3 | erledigt | Bodenfreiheit von Gondelunterseite, Trägeranfang und Heck in der Landelage, unbelastet ≥ 2 cm und voll eingefedert ≥ 0. |
| L4 | erledigt | Kufenhöhe ist eine Eingabe (Vorgabe 8 cm; alte Stände 5 cm) und mit dem Federweg verknüpft. |
| L5 | erledigt | Angelegtes Klappblatt als Tangente an die Nase geprüft (Anlegewinkel 10,6°, 106 mm über Grund). |
| L6 | teilweise | Export mit Nabe, Blattlänge, Spinner und Motorspant. **Offen:** Eingabe Nasenring (P1: 78 mm) und Nabenradius – Teamentscheidung zusammen mit L17 b. |
| L7 | erledigt | Dehnungsgrenze mit der örtlichen Krümmung, exakte Bandkanten. **Zu bestätigen:** Modulrand darf 2 mm über das Zellband ragen (ohne diese Annahme 36 statt 54 Zellen). |
| L8 | teilweise | Gedrehte Module werden als starres Rechteck platziert und exportiert. **Offen:** gedrehte Zellen in der Spaltendarstellung (Schatten, Masse, Zeichnung) – zweiter Schritt, betrifft keinen Teamentwurf (keiner ist gedreht). |
| L9 | teilweise | Einbauprüfung in der Gondel mit Hüllmaßen (nur Warnungen), Überschneidungen und Füllgrad. **Offen:** Akkuverschiebebereich, Packen, Spanten, Luken – braucht die Rumpfkonstruktion (v4). |
| L10 | teilweise | Export ergänzt (Zusatzdaten, Segmentgrenzen, Bandkanten, Stränge, Gurtdicke, Zellecken). **Offen:** Endleistendicke und Ruderspalt – brauchen neue Eingaben (Teamentscheidung). |
| L11 | erledigt | Export mit vollem Trägheitstensor samt Ixz; aus dem Export nachgerechnet auf 0,1 %. |
| L12 | erledigt | Trägersteifigkeit wird so bemessen, dass die Leitwerkswirkung bei V_max mindestens 80 % ist (Grundbedingung). **Offen:** Staudruckverhältnis q_H/q in dieser Bedingung (Teamkonvention, senkt die Anforderung um ≈ 10 %). |
| L13 | erledigt | Böe auch bei V_max mit halber Böengeschwindigkeit (wählbar). |
| L14 | teilweise | Ein gemeinsamer Hebelarm des Seitenleitwerks für alle Rechnungen, auch für den Drall des Propellerstrahls (Teil A). **Offen:** Seitenleitwerk mit dem echten Hebelarm l_S bemessen (Teil B: +5,5 % Fläche, +3 g) – Teamentscheidung. |
| L15 | erledigt | Akku wahlweise aus Zellen (n_p, Zelldaten, Halter). **Offen:** welcher Akku Vorgabe wird – Teamentscheidung (Vorgabe bleibt 3 kg × 230 Wh/kg). |
| L16 | teilweise | Motor- und Propellerliste, Warnungen bei nicht kaufbaren Teilen, Vorgabe jetzt der Teamantrieb (MN501-S KV240, Klappblätter 22 × 14″, 0,42 kg). **Offen:** Propellerrechnung „bemt“ als Vorgabe (+23 % Leistung) und Entwurfssuche nur mit kaufbaren Propellern – Teamentscheidungen. |
| L17 | teilweise | Rückenhutze zwischen Gondel und Träger mit Masse und Widerstand (Teil a). **Offen:** Klappprüfung mit Nabe/Spinner (Teil b) – hängt an L6. |
| L18 | erledigt | Feste Strukturmasse nach eingegebenen Anteilen (Flügel/Leitwerk/Träger), Rest im Schwerpunkt der Gondelschale; P1: Akku bei 413,6 statt 289,9 mm. |
| L19 | erledigt | Druckgurt mit Stabilitätsnachweis (Knittern auf Schaum, Beulen im Kasten). Die Erweiterung auf Rohrholme ist nicht Teil des Fehlers. |
| L20 | erledigt | Propeller nahe am Stand neu gerechnet (Gleichgewicht ohne Induktionsbegrenzung, Abrissverzögerung höchstens bis zur geraden Auftriebskurve). Neue Zielwerte: P1 2961 /min und 30,4 N statt der hier genannten ≈ 2650 /min und ≈ 24 N. |
| H1 | teilweise | Lagerhöhe über der Katapultschiene, Haken im Export. **Offen:** Eingabe Schlittenhöhe mit Prüfung, Haken gegen Schwerpunkt – Katapult ist noch nicht konstruiert. |
| H2 | erledigt | Servos einzeln an den Rudern. |
| H3 | erledigt | Export `conventional` statt `cross` (dazu `layout_key`). |
| H4 | erledigt | Rumpfstationen mit den Konturknicken, Nase verdichtet. Ein dabei entstandener Rundungsfehler (Seglerrumpf rechnete nur noch NaN) ist behoben. |
| H5 | erledigt | Höhenleitwerk mit Drehpunkt und Schnitten nach der Drehung im Export. |
| H6 | erledigt | Einstellwinkel des Höhenleitwerks unbelastet (so bauen) und belastet (für DATCOM). |
| H7 | erledigt | Bezugszustand der Einstellwinkel (Fahrt, Dichte, c_A, Höhe, Temperatur) im Export. |
| H8 | erledigt | Kommentare berichtigt. |
| H9 | erledigt | Toter Wert `tail.lBoom` entfernt. |
| H10 | erledigt | Katapult im Formelkatalog mit Hangabtrieb; Schienenhöhe als Konstante dokumentiert. |
| H11 | erledigt | Anzeige trennt „von den Blättern“ und „von der Blattebene“. |
| H12 | erledigt | Holmhöhe und Nasenbeplankung mit der Profildicke am Holm. |
| H13 | erledigt | Zellband reicht bis 90 %, Modulmasse folgt der Belegung (F8), eindeutige Exportschlüssel. |
| H14 | erledigt | Ruderwerte überall gleich begrenzt (`ctrlGeom`). |
| H15 | erledigt | Steckungen mit eindeutigem Schlüssel `joint:<y in mm>`. |
| H16 | erledigt | Leitungen enden an den Servos bzw. Zellen, Motorleitung durch die Flosse. |
| H17 | erledigt | Flügelmassen im gebauten (gedrehten) Flügel; Fahrtmesser nicht mehr am Ort des Motors. Anbauten am Flügel (Fahrtmesser, Lichter) und die Kufe wandern mit dem Flügel (Exportgruppe `wing`); sitzt ein Anbau nach einer Änderung nicht mehr am Flügel, kommt eine Warnung. |
| H18 | erledigt | Trägerrohr exakt als Kreisring. **Offen:** Rohrkatalog bzw. Eingabe Wanddicke (Teamentscheidung). |
| H19 | erledigt | Grundlast der Geräte, Spannungswandler 90 %, Reglerleerlauf 1 W; alte Stände rechnen im Rechner und im CAD-Export ohne Browser gleich (ohne Wandler und Leerlauf). **Zu kalibrieren:** beide Werte nach Messung. |

**Folgen für den Standardentwurf** (frischer Stand, ohne gespeicherte Eingaben, ohne DATCOM): Abflugmasse 8,20 → 8,09 kg,
Leistung im Reiseflug 80 → 85 W, Ausdauer 18 h 20 min → 17 h 58 min, Excess Time −7,1 → −8,2 h. Gründe: Teamantrieb
(leichter, aber anderer Wirkungsgrad), Bordleistung mit Wandler und Leerlauf (H19), schwerere Solarleitung (F7). Mit
DATCOM-Vorrang: Abflugmasse 8,09 kg, Reiseflug 85,4 W, Ausdauer 17 h 58 min, Excess Time −8,1 h. Gespeicherte Entwürfe behalten ihre Eingaben und rechnen wie bisher, wo die Änderung nur eine neue
Vorgabe ist; ein alter gespeicherter Standardentwurf bekommt einen Hinweis, dass sich die Vorlage geändert hat.

**Neu dazugekommen:** Digital DATCOM rechnet im Rechner mit (Ansicht DATCOM; CATIA-Modell als STEP-Datei ladbar; 11
Rechenläufe mit je einer Geschwindigkeit). Seine Werte haben Vorrang vor den Formeln (Neutralpunkt, Auftriebsanstieg,
Abwind, Dämpfungs- und Seitenbeiwerte, Ruderwirkung), aber nur, wenn sie plausibel sind – sonst gilt mit Hinweis die
Formel. Widerstand, c_A,max und die Gelenkmomente des Höhenruders bleiben als Vorgabe bei den Formeln (dort liegt DATCOM
bei unseren kleinen Reynoldszahlen außerhalb seines Bereichs; je Größe wählbar). Jede Zahl trägt eine Quellenmarke.

**In den Schlussprüfungen außerdem gefunden und behoben:** drei Rückschritte aus dem Sammel-Patch (Seglerrumpf rechnete
nur noch NaN, Sky-Sailor-Referenz außerhalb der Toleranz, Beispieldatei für CATIA veraltet) und lokale Pfade mit
Benutzernamen in `docs/catia/UEBERGABE.md` (stehen in der schon veröffentlichten Fassung und damit in der Git-Geschichte).
