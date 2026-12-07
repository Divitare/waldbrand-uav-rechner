# Berechnungen und Quellen

Dieses Dokument wird aus dem Formelkatalog des Rechners erzeugt (`calc/src/formulas.js`, Werkzeug `calc/tools/docs.mjs`).
Dieselben Einträge zeigt der Rechner in der Ansicht **Formeln**; die aufklappbaren Hinweise in den Ansichten verweisen darauf.

**Koordinaten:** x vom Bug nach hinten, y zur rechten Flügelspitze, z nach oben; Ursprung an der Bugspitze auf der Rumpfachse.
Flugdynamik in Körperachsen nach Etkin (x vorn, z unten). Einheiten SI, Winkel im Bogenmaß, soweit nicht anders angegeben.

**Prüffälle** (`calc/tests/check.cjs`, laufen vor jedem Deploy): AtlantikSolar (Masse, Leistung, Excess Time), Goland-Flügel (Flattern, Divergenz),
typischer Profilschnitt nach Hodges & Pierce (ohne und mit Ruder), Navion (Eigenwerte), APC 10×7E (Schub, Wirkungsgrad), freies Flugzeug gegen die Flugdynamik.

## Inhalt

- [Atmosphäre](#atmosphaere) (3)
- [Profile und Tragflügel](#profile-und-tragfluegel) (8)
- [Widerstand und Flugleistung](#widerstand-und-flugleistung) (8)
- [Anordnung, Massen und Schwerpunkt](#anordnung-massen-und-schwerpunkt) (7)
- [Bauraum und Freigang](#bauraum-und-freigang) (4)
- [Flügelstruktur und Lasten](#fluegelstruktur-und-lasten) (9)
- [Leitwerk, Träger, Start und Landung](#leitwerk-traeger-start-und-landung) (9)
- [Verkabelung](#verkabelung) (3)
- [Antrieb und Propellerstrahl](#antrieb-und-propellerstrahl) (8)
- [Stabilität und Flugdynamik](#stabilitaet-und-flugdynamik) (5)
- [Ruder](#ruder) (8)
- [Aeroelastik und Schwingungen](#aeroelastik-und-schwingungen) (14)
- [Solarenergie und Wetter](#solarenergie-und-wetter) (11)
- [Akku und Energiehaushalt](#akku-und-energiehaushalt) (8)
- [Einsatz, Sensorik und Turbulenz](#einsatz-sensorik-und-turbulenz) (9)
- [Betriebsrisiko (SORA)](#betriebsrisiko-sora) (2)
- [Anforderungen und Entwurfsvorschläge](#anforderungen-und-entwurfsvorschlaege) (5)
- [CATIA-Geometrie und Digital DATCOM](#catia-geometrie-und-digital-datcom) (13)
- [Literatur](#literatur) (103)

## Atmosphäre

### Luftdruck über der Höhe

```
p = 101 325 Pa · (1 − 2,25577·10⁻⁵·h)^5,25588
```

h Höhe über NN in m (Troposphäre)

**Stellgrößen:** Geländehöhe über NN (`alt`), Flughöhe über Grund (`hAGL`)

**Quelle:** [45] ISO 2533:1975

**Im Code:** `core.js · pressure`

### Luftdichte

```
ρ = p / (R_L·T),  R_L = 287,05 J/(kg·K)
```

T Lufttemperatur in Flughöhe: Tagesmittel am Boden minus 6,5 K/km

**Stellgrößen:** Geländehöhe über NN (`alt`), Flughöhe über Grund (`hAGL`), Lufttemperatur Maximum (Boden) (`tMax`), Lufttemperatur Minimum (Boden) (`tMin`)

**Quelle:** [45] ISO 2533:1975

**Im Code:** `core.js · rhoAt, buildCase`

### Zähigkeit der Luft (Sutherland)

```
μ = 1,458·10⁻⁶ · T^1,5 / (T + 110,4 K),  ν = μ/ρ
```

**Stellgrößen:** Lufttemperatur Maximum (Boden) (`tMax`), Lufttemperatur Minimum (Boden) (`tMin`)

**Quelle:** [90] Sutherland, W; [45] ISO 2533:1975

**Im Code:** `core.js · muAir, nuAt`

## Profile und Tragflügel

### Polaren mit ebenen Solarmodulen (Facettenprofil)

```
c_d,eben(c_l, Re) = c_d,DB(c_l, Re) + φ·[c_d,NF(Facetten, x_tr = x_v,1) − c_d,NF(Original, frei)];  ebenso α(c_l), α₀, Auftriebsanstieg und c_m;
c_l,max,eben = c_l,max,DB + φ·min(0, Δc_l,max);  φ = Flächenanteil mit Modulen;
NF: NeuralFoil, Netz „xlarge“, Profil und gespiegeltes Profil gemittelt; Kontur als Kulfan-Parameter: y = √x·(1 − x)·Σ_{i=0..7} A_i·B_i,7(x) + Nasen- und Hinterkantenterm (kleinste Quadrate)
```

Die Oberseite des Facettenprofils ist zwischen den Kanten jeder Modulreihe gerade (Sehne der ursprünglichen Kontur), sonst unverändert; die Kulfan-Annäherung rundet die Knicke leicht. Knicke von einigen Grad lösen in laminarer Grenzschicht den Umschlag aus, daher Umschlag oben an der Vorderkante des ersten Moduls (x_v,1), unten frei. Das Netz rechnet bei Re = 40 000, 80 000, 130 000, 220 000, 400 000 und 750 000 über α = −5 … 17° (Schritt 0,5°), dazwischen log-Re-linear. Weil Original und Facettenprofil mit demselben Netz aus denselben Stützstellen gerechnet werden, heben sich dessen Fehler weitgehend auf: an 5 Profilen mit zufälligen Facetten wich die Differenz rund 10 Zähler (10⁻⁴) rms von der des großen Netzes ab, bei Differenzen von rund 80 Zählern rms. Gewichte je Zeile auf 16 bit gerundet (Abweichung der Beiwerte unter 2·10⁻⁴). c_l,max wird nur verringert. Probe: MH 139F, Re 200 000, α = 0/4/8°: c_l, c_d, c_m wie NeuralFoil in Python auf 10⁻⁴.

**Stellgrößen:** Einbau der Module (`cellMount`), Ebenes Modul: größte Abweichung von der Kontur (`facetDev`), Profil (`airfoil`), Modulformat (`modType`), Modulrand je Seite (`modEdge`), Abstand zwischen Modulen (`modGap`)

**Quelle:** [86] Sharpe, P; [54] Kulfan, B; [19] Drela, M; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `facet.js · facetFoil, facetDelta, nfAero, kulfanFit; core.js · buildCase`

### Profilpolaren

```
c_d(c_l, Re) aus XFoil-Polaren (Re-Raster), linear zwischen Re-Stufen; außerhalb des anliegenden Bereichs quadratischer Anstieg (Abrissstrafe)
```

Tabellen mit NeuralFoil (Netz xxxlarge, an XFoil-Rechnungen trainiert) über α = −8 … 20° gerechnet, MH 139F zusätzlich mit den XFoil-Polaren der ETH. Umschlag frei (N_krit 9) oder fest an der Zellkante (x/c 10 %); mit ebenen Modulen gelten die Polaren des Facettenprofils (nächster Eintrag).

**Stellgrößen:** Profil (`airfoil`), Grenzschicht Flügel (`transition`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [19] Drela, M; [86] Sharpe, P

**Im Code:** `core.js · profileCd, rowCd`

### Tragflügel als Wirbelgitter (Weissinger)

```
je Streifen ein Hufeisenwirbel auf der t/4-Linie, Aufpunkt bei t/4 + (t/2)·a₀/(2π);
Σ A_ij·Γ_j = V·(α + ε_i) (Randbedingung keine Durchströmung); C_L = 2Σ Γ_j·Δy_j/(V·S)
```

a₀ Profilauftriebsanstieg, ε Schränkung, Spiegelung an der Symmetrieebene

**Stellgrößen:** Spannweite (`span`), Flügelfläche (`area`), Grundriss (`planform`), Zuspitzung (Spitze/Wurzel) (`taper`), Anteil Rechteck-Mittelteil (`centerFrac`), Schränkung an der Spitze (`washout`), Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [96] Weissinger, J; [49] Katz, J., Plotkin, A, Kap. 12

**Im Code:** `vlm.js · vlmWing`

### Induzierter Widerstand (Trefftz-Ebene)

```
C_Di = Σ Γ_j·w_j·Δy_j / (½·V²·S),  w aus der Wirbelschleppe in der Trefftz-Ebene;  e = C_L²/(π·Λ·C_Di)
```

**Stellgrößen:** Spannweite (`span`), Flügelfläche (`area`), Grundriss (`planform`), Zuspitzung (Spitze/Wurzel) (`taper`), Schränkung an der Spitze (`washout`)

**Quelle:** [49] Katz, J., Plotkin, A, Kap. 8.4

**Im Code:** `vlm.js · vlmWing`

### Profilbeiwert bei Pfeilung

```
c_l,Profil = c_l / cos²Λ (einfache Pfeilungstheorie)
```

**Stellgrößen:** Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [77] Raymer, D, Kap. 12

**Im Code:** `core.js · aeroCore`

### Größter Flügelauftrieb (kritische Station)

```
C_L,max = min_i [C_L,b + C_L,α·(0,97·c_l,max,i·cos²Λ − f_b,i)/f_a,i]
```

die erste Station, die c_l,max erreicht, begrenzt den Flügel

**Stellgrößen:** Profil (`airfoil`), Grundriss (`planform`), Schränkung an der Spitze (`washout`), Zuspitzung (Spitze/Wurzel) (`taper`)

**Quelle:** [77] Raymer, D, Kap. 12.4; [5] Anderson, J, Kap. 5

**Im Code:** `core.js · wingClmax`

### Auftriebsanstieg kleiner Flächen (Helmbold)

```
a = π·Λ / (1 + √(1 + (π·Λ/a₀)²))
```

Leitwerke; Seitenleitwerk mit wirksamer Streckung k·Λ_S (Endscheibe Rumpf bzw. Höhenleitwerk: k = 1,4 … 1,75)

**Stellgrößen:** Streckung Höhenleitwerk (`arH`), Streckung Seitenleitwerk (`arV`), Leitwerksform (`tailType`), Rumpfform (`fusType`)

**Quelle:** [36] Hoak, D, 4.1.3.2; [5] Anderson, J, Kap. 5.3

**Im Code:** `dyn.js · helmbold; layout.js · neutralPoint`

### Reynoldszahl an der Flügelspitze

```
Re_Spitze = V·c_Spitze/ν ≥ Re_min  (Vorgabe 60 000)
```

Unter etwa 50 000–70 000 bilden sich an glatten Profilen laminare Ablöseblasen, die nicht wieder anlegen; Auftrieb und Widerstand werden stark von Turbulenz und Oberfläche abhängig, auch die Profilpolaren sind dort unsicher. Grundbedingung der Entwurfssuche; 0 schaltet sie aus.

**Stellgrößen:** Reynoldszahl an der Spitze mindestens (`reTipMin`), Spannweite (`span`), Flügelfläche (`area`), Grundriss (`planform`), Zuspitzung (Spitze/Wurzel) (`taper`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [56] Lissaman, P

**Im Code:** `kenn.js · DESIGN_CHECKS (tip)`

## Widerstand und Flugleistung

### Widerstandsaufbau

```
D = q·S·c_D,Profil + q·S·C_Di + D_Leitwerk + D_Rumpf + D_Träger + D_Anbauten + D_Kufe,  dann × (1 + Reserve)
```

q = ½ρV²; Anbauten mit Interferenzzuschlag k_I

**Stellgrößen:** Interferenz und Spalte (`kInt`), Widerstandsreserve gesamt (`kDrag`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [77] Raymer, D, Kap. 12.5; [38] Hoerner, S

**Im Code:** `core.js · aeroCore`

### Reibung schlanker Körper

```
c_f,turb = 0,074·Re^−0,2;  teilweise laminar: c_f = 0,074·Re^−0,2 − 1742/Re (Re > 5·10⁵), sonst 1,328/√Re
```

**Stellgrößen:** Grenzschicht Rumpf (`fusFlow`)

**Quelle:** [84] Schlichting, H., Gersten, K, Kap. 21

**Im Code:** `core.js · cfFlat`

### Rumpf als Rotationskörper

```
C_D·A = c_f·(1 + 60/f³ + f/400)·S_benetzt,  f = L/D;
Kontur: Nase r = D/2·√(1 − (1 − x/n1)²), n1 = min(0,3·L, 2,2·D);  Zylinder bis t0 = 0,72·L;  Heck d = D·(1 − 0,75·ξ²) (Segler: auf d_E zum Leitwerk);
Träger: C_D·A = 1,05·c_f(Re_l)·π·d·(l − ½·l_E),  l_E halb in der Gondel;  Rückenhutze: C_D·A = 1,2·c_f,turb(Re_L)·(2·A_Seite + d·L)
```

Rückenhutze (Gondel mit einem Rohrträger): Verkleidung zwischen Gondeloberkante und Rohrunterseite von der Stelle, an der das ansteigende Rohr die Gondel verlässt, bis zum Gondelende (Länge L, Seitenfläche A_Seite); Masse mit dem Flächengewicht der Gondel. S_benetzt, Volumen und Schalenmomente aus etwa 65 Stationen als Kegelstümpfe: an der Nase in gleichen Winkelschritten der Ellipse (dicht an der Spitze), die Knicke n1 und t0 und beim Seglerrumpf das Gondelende als eigene Stationen.

**Stellgrößen:** Rumpfform (`fusType`), Rumpfgondel Länge (`fusL`), Rumpfgondel Durchmesser (`fusD`), Rumpfröhre am Leitwerk Durchmesser (`coneD`), Grenzschicht Rumpf (`fusFlow`), Leitwerksträger Durchmesser (`boomD`), Gondel Flächengewicht (`wFus`)

**Quelle:** [77] Raymer, D, Gl. 12.31

**Im Code:** `core.js · aeroCore; layout.js · fuselageShape, geomPositions (fair)`

### Leitwerkswiderstand

```
D_H = q·q_H/q·η_H·S_H·(c_d(c_l,H) + c_l,H²/(π·Λ_H·0,85)),  D_S = q·q_S/q·(S_S + S_Bock/2)·c_d(0)
```

q_H/q, q_S/q Staudruckverhältnis im Propellerstrahl. S_Bock: benetzte Fläche des Leitwerksbocks (Füllstück zwischen ansteigendem Träger und waagerechtem Leitwerksfuß, 2·A_Seite + d·L; Bauform offen, Masse mit dem Flächengewicht des Leitwerks geschätzt).

**Stellgrößen:** Leitwerksprofil (`tailAirfoil`), Staudruckverhältnis am Leitwerk (`etaTail`), Streckung Höhenleitwerk (`arH`)

**Quelle:** [77] Raymer, D, Kap. 12; [58] McCormick, B, Kap. 6

**Im Code:** `core.js · aeroCore`

### Höhenleitwerkslast im Trimm

```
L_H = [n·W·(x_S − x_N,F) + q·S·c·c_m,ac + ΔM_Antrieb] / (x_N,H − x_N,F)
```

x_S Schwerpunkt, x_N,F und x_N,H Neutralpunkte von Flügel und Leitwerk; ΔM aus Schublinie und Propeller-Normalkraft

**Stellgrößen:** Ziel-Stabilitätsmaß (`smTarget`), Motoranordnung (`motorPos`), Flügelvorderkante an der Wurzel (`xWingLE`), Leitwerkshebelarm (`tailArm`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 2; [65] Nelson, R, Kap. 2

**Im Code:** `layout.js · tailLoad`

### Elektrische Antriebsleistung

```
P_el = T·V/η_ges + I²·R_Leitung,  T = D (Kurvenflug: n = 1/cos φ)
```

**Stellgrößen:** Reisegeschwindigkeit (wahre Fahrt) (`v`), Querneigung im Kurvenflug (`bank`), Anteil Kurvenflug (`turnFrac`), Antriebsmodell (`propModel`), Gesamtwirkungsgrad (`etaTotal`)

**Quelle:** [68] Noth, A, Kap. 3; [55] Leutenegger, S., Jabas, M., Siegwart, R

**Im Code:** `core.js · flightPower`

### Mindestgeschwindigkeit

```
V_s = √(2·n·m·g / (ρ·S·C_L,max(V_s)))  (iteriert, da c_l,max von Re abhängt)
```

**Stellgrößen:** Spannweite (`span`), Flügelfläche (`area`), Profil (`airfoil`), Akkumasse (`mBatt`)

**Quelle:** [4] Anderson, J, Kap. 5

**Im Code:** `core.js · stallSpeed`

### Steigen und Gleiten

```
w_Steig = (T_max − D)·V/W,  w_Sink = D·V/W (Motor aus)
```

**Stellgrößen:** Motor-Drehzahlkonstante Kv (`motKv`), Propellerdurchmesser (`propD`), Steigung (`propPitch`), Zellen in Reihe (`nCells`)

**Quelle:** [4] Anderson, J, Kap. 5

**Im Code:** `prop.js · climbGlide`

## Anordnung, Massen und Schwerpunkt

### Abflugmasse (Fixpunkt)

```
m = m_Akku + m_Solar + m_Antrieb + m_Komponenten + m_Struktur(m) + m_Ballast + m_Kabel = g(m);
Sekantenschritt m_{i+1} = m_i + (g(m_i) − m_i)/(1 − g′),  g′ = (g(m_i) − g(m_{i−1}))/(m_i − m_{i−1})
```

Strukturmasse hängt über die Lasten von m ab: Iteration bis |g(m) − m| < 1 mg. Der Sekantenschritt (nur für −2 < g′ < 0,8, sonst einfache Einsetzung) braucht etwa vier statt sieben Durchgänge. Die Trimmung (Akku- oder Flügellage) setzt beim Ergebnis des vorigen Durchgangs an.

**Stellgrößen:** Akkumasse (`mBatt`), Zellfläche Flügel (`solarArea`), Masse Antrieb (Motor, Regler, Propeller) (`mAntrieb`), Strukturmasse (`structMode`)

**Quelle:** [68] Noth, A, Kap. 3; [55] Leutenegger, S., Jabas, M., Siegwart, R

**Im Code:** `core.js · buildCase`

### Schwerpunkt und Trägheitstensor

```
x_S = Σm_i·x_i/Σm_i,  z_S entsprechend;
I_yy = Σ(m_i(x_i² + z_i²)) − m(x_S² + z_S²) + ΣI_yy,0,i,  I_xz = Σm_i·x_i·z_i − m·x_S·z_S + ΣI_xz,0,i (Steiner);
schräger Träger als Stab entlang u = (Δx, 0, Δz)/l:  I_0 = c·(1 − u·uᵀ),  c = m·l²/12  ⇒  I_xx,0 = c·u_z²,  I_yy,0 = c,  I_zz,0 = c·u_x²,  I_xz,0 = c·u_x·u_z
```

Servos einzeln an den Rudern (je Querrudersegment ein Paar, Höhen- und Seitenruder); jede Steckung ein eigener Posten (Schlüssel joint:y in mm). Solarmodule nach der Belegung: je belegte Zelle ihr Anteil am Modullaminat (Fläche L_M·D_M/(N·M), Einzelzellen (s + g)²) mal Flächengewicht im Zellmittelpunkt auf der Oberseite; dieselbe Verteilung m′_Solar(y) gilt für die Biegeentlastung, die Aeroelastik und die Transportstücke (frei eingegebene Fläche: nach der Tiefe bis zur letzten Zelle im mittleren Zellband). Feste Strukturmasse: Anteile Flügel, Leitwerk und Träger nach Eingabe (Vorgabe 60/15/0 %, zusammen höchstens 100 %), Rest Rumpf im Schwerpunkt der Gondelschale; ohne Trägeranteil sitzen Rumpf und Träger wie bisher zusammen bei 0,55 × Gondellänge. Komponenten am Flügel (|y| > 0,3 m, z. B. Fahrtmesser und Lichter) gehören zum Flügel: bei der Trimmung über den Flügel wandern sie um s mit (Lage x_K + s, auch für Leitungen, Schwingungen und CAD-Export, Gruppe wing); die eingegebene Lage gilt für den Flügel an der eingegebenen Vorderkante. Liegt eine außerhalb der örtlichen Flügeltiefe oder in der Höhe mehr als die halbe Profildicke + 3 cm neben der Flügelsehne an ihrer Stelle (z. B. nach Ändern von V-Form, Grundriss oder Knicklage), warnt die Bauraumprüfung; die Entwurfssuche zeigt solche Warnungen im Vorschlag, zählt sie aber nicht als Bedingung.

**Stellgrößen:** Akku-Schwerpunkt (`xBatt`), Akku Höhe über Rumpfachse (`zBatt`), Flügelvorderkante an der Wurzel (`xWingLE`), Feste Strukturmasse (`mZelle`), Anteil Flügel an der festen Strukturmasse (`fixWing`), Anteil Leitwerk an der festen Strukturmasse (`fixTail`), Anteil Leitwerksträger bzw. Rumpfröhre (`fixBoom`), Flächengewicht Modul (`solarAreal`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 4.3

**Im Code:** `layout.js · massItems; solar.js · solarPieces; vib.js · wingCompOff`

### CAD-Export der Geometrie

```
Flügelschnitt bei y: P(x_r, z_r) = P_t/4 + R(θ)·((x_r − ¼)·c, z_r·c),  P_t/4 = (x_VK(y) + c/4 + Δx, y, z_F(y) + Δz),  θ = i_F + ε_V(η) (Nase hoch positiv);
Flügelsitz: Δx = k·c_W·(1 − cos i_F),  Δz = k·c_W·sin i_F,  k = ¾ für i_F ≥ 0 (Wurzel-Hinterkante bleibt auf der Gondeloberkante), k = −¼ für i_F < 0 (Vorderkante bleibt);
i_F = α der Wurzelsehne im Reiseflug (Rumpf in Flugrichtung);  Höhenleitwerk belastet i_H,L = c_A,H/a_H + (dε/dα)·c_A/a_F, unbelastet (so bauen) i_H = i_H,L + L_H/n_T·∂θ/∂L
```

L_H: Leitwerkslast im Reiseflug, ∂θ/∂L: Drehung des Leitwerks je Newton durch die Biegung des Trägers bzw. der Rumpfröhre (tail-flex), n_T Zahl der Träger; DATCOM rechnet mit i_H,L. Beide Einstellwinkel gelten für den Reiseflug in Auslegungshöhe und Tagesmitteltemperatur (incidence_basis: Fahrt, Dichte, c_A, Höhe, Temperatur). Höhenleitwerk: x_le und z vor der Drehung um t/4, sections mit Vorder- und Hinterkante danach. Massen im Flügel (Struktur, Steckungen, Solarmodule, Akku im Flügel, Querruderservos) liegen im so gebauten Flügel; in der Massenschleife gilt der Einstellwinkel des ersten Reiseflug-Durchgangs (Abweichung höchstens einige Hundertstel Grad). Längen in mm, Winkel in Grad, Massen in g; x nach hinten ab der Rumpfnase, y nach rechts, z nach oben, nur die rechte Hälfte. Schnitte senkrecht an Wurzel, Knick, Querruderenden, Teilungen und Spitze (elliptisch 13 Schnitte), dazwischen gerade Kanten wie im Rechner. Profile normiert in Selig-Reihenfolge aus den Originalkoordinaten. Solarmodule als Ecken je belegter Modulreihe auf der Oberseite (cells_span Zellen in Spannweitenrichtung × cells_deep in der Tiefe, cells davon belegt; bei fester Zellzahl endet die Reihe hinter ihrer letzten belegten Zelle); mit ebenen Modulen zusätzlich die Facetten je Schnitt. Dazu Holm (Gurtabstand und Profildicke am Holm je Schnitt), Ruderachsen (Rudergeometrie wie in der Ruderrechnung begrenzt; die Querruderachse zusätzlich als Linienzug durch Knick, Teilungen und Segmentgrenzen), Leitwerke (Normalleitwerk als conventional; Aussparung des Höhenruders und Unterkante bzw. Oberkante des Seitenruders), Rumpf als Drehkörper mit Konturgesetz, Träger mit Rückenhutze, Leitwerksbock, Antrieb (Nabe, Blattlänge, Spinner und Motorspant der Nase) und alle Massen mit Lage, Gruppe (wing wandert mit dem Flügel, auch die Kufe und Komponenten am Flügel; pod bleibt), Eigenträgheit je Posten [I_xx, I_yy, I_zz, I_xz] um seinen Schwerpunkt, Schwerpunkt und Trägheitstensor mit I_xz um den Schwerpunkt; die Servos einzeln; Landung (Bodenpunkt, Kufenhöhe, Federweg, Bodenfreiheit der Unterseite) und Katapult (Schienenhöhe, Lagerhöhe über der Schiene, Haken). Version 2 enthält außerdem zusatz: Eingaben, Flugzustand, Neutralpunkt, Propellerblatt und Freigänge, Landung, Start, Bauraumprüfung, Servos, bemessene Struktur (Holmstationen, Steckungen, Träger) und Lasten (Böe bei V_B und V_max), Solarmodule und Verschaltung. Die Einstellwinkel sind Vorschläge für den getrimmten Reiseflug mit Rudern in Nulllage.

**Stellgrößen:** Flügelvorderkante an der Wurzel (`xWingLE`), Holmlage (`xSpar`), Holmhöhe / Profildicke (`sparH`), Querruder Tiefe (`ailCf`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Höhenruder Tiefe (`elevCf`), Drehachse Pendelruder (`elevPivot`), Seitenruder Tiefe (`rudCf`), Flügelteilung (`splits`), Einbau der Module (`cellMount`), Leitwerksform (`tailType`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 2.3; [36] Hoak, D; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `cad.js · cadExport, cadWingPt, htIncidence, cadMassItem, cadZusatz; layout.js · wingSeat, wingPt, massItems`

### Neutralpunkt

```
x_N = (a_F·x_N,F + V_H·a_H·(1 − dε/dα)·η_H·k_el·x_N,H + C_Nα,P·x_P)/C_Lα − C_mα,Rumpf·c/C_Lα
```

a_F aus dem Wirbelgitter, V_H = S_H/S, k_el elastische Leitwerkswirksamkeit, C_Nα,P Propeller-Normalkraft

**Stellgrößen:** Leitwerkshebelarm (`tailArm`), Höhenleitwerksvolumen (`vH`), Streckung Höhenleitwerk (`arH`), Leitwerksfuß über Flügelebene (`zTail`), Staudruckverhältnis am Leitwerk (`etaTail`), Motoranordnung (`motorPos`), Rumpfform (`fusType`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 2.3; [77] Raymer, D, Kap. 16.3; [80] Ribner, H

**Im Code:** `layout.js · neutralPoint`

### Abwind am Höhenleitwerk

```
dε/dα = 4,44·[K_Λ·K_λ·K_H·√cos Λ_¼]^1,19,  K_Λ = 1/Λ − 1/(1 + Λ^1,7), K_λ = (10 − 3λ)/7, K_H = (1 − |h_H/b|)/∛(2l_H/b)
```

**Stellgrößen:** Spannweite (`span`), Flügelfläche (`area`), Zuspitzung (Spitze/Wurzel) (`taper`), Leitwerksfuß über Flügelebene (`zTail`), Leitwerkshebelarm (`tailArm`), Leitwerksform (`tailType`)

**Quelle:** [36] Hoak, D, 4.4.1

**Im Code:** `layout.js · neutralPoint`

### Rumpf-Nickmoment (Munk-Moment)

```
C_mα,Rumpf = K_f·W_f²·L_f / (c·S)  je Grad, K_f über der Lage der Flügelwurzel-t/4 in % der Rumpflänge
```

**Stellgrößen:** Rumpfform (`fusType`), Rumpfgondel Länge (`fusL`), Rumpfgondel Durchmesser (`fusD`), Flügelvorderkante an der Wurzel (`xWingLE`)

**Quelle:** [77] Raymer, D, Abb. 16.14, Gl. 16.25

**Im Code:** `layout.js · kFus, neutralPoint`

### Trimmung auf das Stabilitätsmaß

```
Ziel x_S = x_N − σ·c;  Akku: x_A = (x_Ziel·m − Σ_übrige m_i·x_i)/m_A;  Ballast: m_B = m·Δx/(x_Ziel − x_B)
```

**Stellgrößen:** Schwerpunkt einstellen über (`trimMode`), Ziel-Stabilitätsmaß (`smTarget`), Akku-Schwerpunkt (`xBatt`), Flügelvorderkante an der Wurzel (`xWingLE`)

**Quelle:** [77] Raymer, D, Kap. 16.3

**Im Code:** `layout.js · balance`

## Bauraum und Freigang

### Freigang des Propellers

```
gesperrt: Zylinder um die Propellerachse mit Radius R + c_r und Länge 2·(e + c_a),  e = 0,6·max_r(c(r)·sin β(r));
axial  a = min |x − x_P| − e   über alle x mit d(x) < R + c_r;
radial r = min d(x) − R         über alle x mit |x − x_P| ≤ e + c_a;
frei, wenn a ≥ c_a (gleichbedeutend r ≥ c_r);
Boden bei der Landung: H = (z − z_B)·cos θ + (x_B − x)·sin θ;  voll eingefedert: Kufe z_B + δ_K, Rumpfboden H − δ_R;
offen frei, wenn H(x_P, z_P − R) ≥ 3 cm und eingefedert ≥ 0, sonst Klapppropeller;
Klappblatt: w = max arctan((r(x) + t_B/2 − r_G)/(x − x_P))  mit (x − x_P)/cos w ≤ R − r_G,  Spitze (x_P + (R − r_G)·cos w,  r_G + (R − r_G)·sin w);
gefaltet (Gelenk und Spitze) H ≥ 1 cm, eingefedert unter 0: Warnung;
Katapultschiene: Lagerhöhe h_L = z_K − (z_P − R) + c_r über der Schienenoberkante (Hinweis)
```

d(x) ist der kleinste Abstand eines Teils an der Längsstelle x von der Propellerachse: Rumpfquerschnitte aus der Kontur, Rohre, Profilschnitte von Flügel (beide Hälften, V-Form) und Höhenleitwerk, gepfeiltes Seitenleitwerk, Pylon. Motorgondel und Spinner gehören zum Antrieb. c_r = 25,4 mm und c_a = 12,7 mm nach 14 CFR 23.925(d); e ist die halbe Bautiefe der Blätter (Tiefe mal Sinus des Einstellwinkels, Drehachse bei etwa 40 % der Tiefe). Boden: Rumpf um den Landewinkel θ aufgerichtet; Bodenpunkt (x_B, z_B) an der unbelasteten Kufensohle bzw. am tiefsten Punkt der gedrehten Unterseite (Rumpfboden). Voll eingefedert sitzt die Kufensohle um den Federweg δ_K höher am Rumpf, beim Rumpfboden liegt alles um den Eindrückweg δ_R tiefer. Gefaltet: Blatt vom Gelenk auf dem Spinnerradius r_G = 35 mm mit der Länge R − r_G, nach hinten als Tangente an Rumpfnase plus halbe Blattdicke t_B = 6 mm angelegt (r(x) Abstand der Unterseite von der Propellerachse; wie im Prototyp-Skript klappblatt_p1.py des Teams, nicht veröffentlicht); hinter Druckpropellern liegt nichts, die Blätter stehen gerade nach hinten, am Leitwerksmotor liegen sie an der Motorgondel. Unter 3 cm offen (oder eingefedert unter 0) braucht es einen Klapppropeller, der gefaltete Propeller muss frei bleiben (23.925(a), (b)). Katapult: Die Schiene läuft während des Hubs unter der Blattebene durch; liegt das Flugzeug weniger als h_L über der Schiene, darf der Motor erst nach dem Verlassen der Schiene anlaufen.

**Stellgrößen:** Freigang Blattspitze – Struktur (`clrRad`), Freigang Blätter – feste Teile (längs) (`clrAx`), Propellerdurchmesser (`propD`), Steigung (`propPitch`), Blatttiefe relativ zu APC (`propChord`), Motoranordnung (`motorPos`), Lage beim Aufsetzen (Nase hoch) (`landPitch`), Landung (`landGear`), Höhe der Kufe unter dem Rumpf (`skidH`), Federweg der Kufe (`skidStroke`), Eindrückweg Rumpfboden (`bellyStroke`), Start (`launch`)

**Quelle:** [94] U.S

**Im Code:** `bau.js · bauParts, propZone, bauraum; ground.js · groundPoint, groundLine, foldedBlade, propClearance`

### Lage von Motor und Propeller

```
Nase: x_P = −max(3 cm, e + c_a);
Seitenleitwerk: z_P = z_Spitze + 2 cm,  x_P = min(x_VK,Spitze − 8 cm,  x_VK(z_u) − e − c_a,  x_VK,HLW − e − c_a),  z_u = max(z_Fuß, z_P − R − c_r),  Überstand ≤ 35 cm;
Pylon: x_P = max(x_HK,Wurzel + 6 cm,  max x_HK(|y| ≤ R + c_r) + e + c_a),  z_P = z_Oberkante + R + c_r + 1,5 cm;
Doppelträger: x_P = max(L_Gondel + 9 cm,  max x_HK(|y| ≤ R + c_r) + e + c_a),  y_Träger ≥ R + c_r + d_Rohr/2 + 2,5 cm
```

x_VK(z) gepfeilte Vorderkante des Seitenleitwerks (unten weiter vorn), x_VK,HLW Nasenleiste des Höhenleitwerks, sofern es im Propellerkreis liegt (T-Leitwerk), x_HK Flügelendleiste, z_Oberkante Rumpf bzw. Rohr unter der Blattebene. Träger und Rumpfröhre unter einem Motor am Seitenleitwerk lassen sich nicht durch Verschieben freistellen: dann muss das Seitenleitwerk höher sein. Motorgondel (Ø 7 cm) und Pylon (Tiefe 12 cm): Masse als Schale mit dem Flächengewicht der Rumpfgondel, 85 % frei umströmt, Motorspant 15 g; Widerstand mit dem Formfaktor 1 + 0,35/f (Gondel, f = l/d) bzw. 1,3 (Pylonstrebe).

**Stellgrößen:** Freigang Blattspitze – Struktur (`clrRad`), Freigang Blätter – feste Teile (längs) (`clrAx`), Motoranordnung (`motorPos`), Rumpfform (`fusType`), Leitwerksform (`tailType`), Propellerdurchmesser (`propD`), Streckung Seitenleitwerk (`arV`), Seitenleitwerksvolumen (`vV`)

**Quelle:** [94] U.S; [77] Raymer, D, Kap. 12.5

**Im Code:** `layout.js · geomPositions; tail.js · tailStructure; core.js · aeroCore`

### Heck, Leitwerk und Flügellage

```
Unterseite bei der Landung: min H über Gondel- bzw. Rumpfunterseite (nur mit Kufe), Trägeranfang und Heck ≥ 2 cm unbelastet, ≥ 0 voll eingefedert,
  H = (z − z_B)·cos θ + (x_B − x)·sin θ;  nötige Kufenhöhe h_K + Fehlbetrag/cos θ;
Leitwerk hinter der Gondel: min(x_VK,HLW, x_VK,SLW) − L_Gondel ≥ 5 cm;
Heckkegel: max(arctan((z_Fuß − d_E + r)/l_K), arctan((r − z_Fuß)/l_K)) ≤ 15°,  l_K = L − 0,72·L_Gondel;
Flügel auf dem Rumpf: Überdeckung der Wurzeltiefe ≥ 60 %;  Höhenleitwerk ≥ 5 cm hinter der Flügelendleiste;
gebaute Flügelwurzel (Einstellwinkel, Flügelsitz) gegen Gondel und Träger: max(z_Gondel,oben − z_Oberseite,  z_Rohr,oben − z_Unterseite) ≤ 1 mm;
Rohranfang: z_B0 = min(z_F − d_R/2,  (z_F − d_R/2 − f·z_B1)/(1 − f)),  f = (x_HK − x_B0)/(x_B1 − x_B0) (Rohroberkante höchstens auf der Wurzel-Endleiste)
```

Landung: Bodenpunkt (x_B, z_B) und Einfedern wie beim Freigang des Propellers; die Gondel- bzw. Rumpfunterseite zählt an allen Konturstationen, beim Rumpfboden trägt sie selbst (dann Trägeranfang und Heck). Voll eingefedert darf nichts unter den Boden reichen (vgl. 23.925(a)(2)); eine höhere Kufe hebt alle Punkte um Δh_K·cos θ. Die Wurzel wird wie im CAD-Export gedreht und verschoben (Doppelträger: Schnitt über dem Träger). Ein Querrudersegment über dem Knick des Grundrisses (Drehachse geknickt) wird als Warnung gemeldet. Der Seglerrumpf endet am Seitenleitwerk; seine Unterkante steigt zum Leitwerksfuß an, die Oberkante fällt, wenn der Fuß unter der Flügelebene liegt. Konische Heckkegel bleiben bei 10° anliegend, bei 14° bildet sich eine Ablöseblase (Tran et al. 2019); 15° ist hier die Grenze. Gondel mit Rohr und Doppelträger: das Leitwerk sitzt am Rohrende hinter der Gondel. Jede verletzte Prüfung zählt in der Grundbedingung „baubar“ der Entwurfsvorschläge als bezogener Abstand. Damit die Suche diese Prüfungen selbst erfüllen kann, sind Leitwerksfuß (0 bis 0,4 m über der Flügelebene) und Flügelvorderkante (0,15 bis 1,2 m ab Bug, bei Trimmung über Akku oder Ballast) freie Größen der Gruppe „Leitwerk und Trimmung“.

**Stellgrößen:** Leitwerkshebelarm (`tailArm`), Leitwerksfuß über Flügelebene (`zTail`), Rumpfgondel Länge (`fusL`), Rumpfgondel Durchmesser (`fusD`), Rumpfröhre am Leitwerk Durchmesser (`coneD`), Lage beim Aufsetzen (Nase hoch) (`landPitch`), Landung (`landGear`), Höhe der Kufe unter dem Rumpf (`skidH`), Federweg der Kufe (`skidStroke`), Eindrückweg Rumpfboden (`bellyStroke`), Flügelvorderkante an der Wurzel (`xWingLE`), Schwerpunkt einstellen über (`trimMode`), Leitwerksträger Durchmesser (`boomD`)

**Quelle:** [93] Tran, T; [94] U.S

**Im Code:** `bau.js · bauraum; ground.js · groundLine; layout.js · fuselageShape, geomPositions, wingSeat`

### Einbauten in der Gondel

```
Hüllquader L × B × H je Einbau um seinen Schwerpunkt (x, y, z);  Rand = min über x ∈ {x − L/2, x, x + L/2} von d(x)/2 − t_Wand − √((|y| + B/2)² + (|z − z_R(x)| + H/2)²),  t_Wand = 3 mm;
Überdeckung zweier Quader V = Π max(0, min(a₂, b₂) − max(a₁, b₁)) je Achse;  Füllgrad = ΣL·B·H / Rumpfvolumen
```

d(x) und z_R(x) Durchmesser und Mitte der runden Rumpfkontur. Hüllmaß aus der Komponentenliste; ohne Angabe ein Würfel aus der Masse bei 1 g/cm³ (Ersatzkörper wie im CAD), der Akku als Block aus 6S6P-21700-Zellen (235 × 72 × 92 mm, mit ∛(m/3 kg) skaliert). Geprüft werden die Einbauten in der Gondel bzw. im Seglerrumpf (|y| ≤ 0,3 m, nicht außen angebaut, ohne Servos und ohne die zusätzliche Nutzlast, die nur eine gedachte Masse ist). Ein Rand unter null und Überdeckungen sind Warnungen: die Hüllen sind oft geschätzt und die Kontur rund; „baubar“ hängt nicht davon ab. Nicht geprüft: Spanten, Deckel, Zugänglichkeit, eckige Rümpfe.

**Stellgrößen:** Rumpfgondel Länge (`fusL`), Rumpfgondel Durchmesser (`fusD`), Akku-Schwerpunkt (`xBatt`), Akku Höhe über Rumpfachse (`zBatt`), Akku Länge (Hüllmaß) (`battL`), Akku Breite (Hüllmaß) (`battW`), Akku Höhe (Hüllmaß) (`battH`)

**Quelle:** [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `bau.js · fitBoxes, bauraum`

## Flügelstruktur und Lasten

### Böenlastvielfaches

```
Δn(V, U) = ρ₀·U·V·a·K_g/(2·W/S),  K_g = 0,88μ/(5,3 + μ),  μ = 2(W/S)/(ρ₀·c·a·g),  a = 2πΛ/(Λ + 2(Λ + 4)/(Λ + 2));
n_Böe(V, U) = 1 + min(Δn, n_Abriss(V) − 1);  n_lim = max(n_Manöver,  n_Böe(V_B, U_de),  n_Böe(V_max, k_D·U_de))
```

U_de Böengeschwindigkeit, V_B Böen-Auslegungsgeschwindigkeit, k_D Anteil der Böe bei V_max (CS-23.333(c): bei V_D die halbe Böe, hier bei V_max); die Böe kann nicht mehr Auftrieb erzeugen, als der Flügel bis zum Abriss hergibt. Bei V_max begrenzt der Abriss erst bei viel höherem Lastvielfachen, deshalb ist die halbe Böe dort oft maßgebend.

**Stellgrößen:** Böengeschwindigkeit (`gustU`), Böen-Auslegungsgeschwindigkeit (`vGust`), Böe bei V_max (Anteil der Böengeschwindigkeit) (`gustFracD`), Höchstgeschwindigkeit (SORA) (`vmax`), Manöver-Lastvielfaches (`nLimit`)

**Quelle:** [74] Pratt, K; [24] EASA (2012), 23.333(c), 23.341

**Im Code:** `core.js · gustLoad`

### Spannweitige Lastverteilung (Schrenk)

```
L′(y) = n_u·m·g/b · ½·(c(y)/c_m + 4/π·√(1 − η²)) − n_u·g·m′_Entlastung(y);
m′_Solar(y) = Σ_Zellen m_Zelle·(Anteil ihrer Breite im Streifen)/Δy,  m_Zelle = Flächengewicht·Laminatanteil der Zelle
```

Entlastung durch Solarzellen, Akku im Flügel, Leitungen; n_u = j·n_lim, j = Sicherheitsfaktor. Die Solarmasse folgt der Belegung (innen zwei Modulreihen, außen eine, bis zum ersten Modul keine), wie Schwerpunkt und Trägheit.

**Stellgrößen:** Sicherheitsfaktor (`safety`), Manöver-Lastvielfaches (`nLimit`), Akku im Flügel verteilt (entlastet den Holm) (`battInWing`)

**Quelle:** [85] Schrenk, O; [24] EASA (2012), 23.303

**Im Code:** `core.js · structureMass; solar.js · solarStrip`

### Holmgurte auf Biegung

```
A_Gurt = 2M/(σ_zul·h) (zwei Gurte) bzw. 4M/(σ_zul·h) (Rohrholm),  σ_zul = min(σ_Druck·k_Abminderung,  σ_kr(t));
h = k_Holm·t(x_Holm)·c  (Gurtabstand aus der örtlichen Profildicke am Holm),  Gurtdicke t = A_Gurt/(2·b_Gurt)
```

k_Holm Holmhöhe/Profildicke (Abstand der Gurtschwerpunkte), t(x_Holm) Profildicke an der Holmlage aus der Kontur; σ_kr Stabilität des Druckgurts (eigener Eintrag), beide Gurte gleich

**Stellgrößen:** Holmgurte (`matCap`), Abminderung der Festigkeit (`matKnock`), Holmhöhe / Profildicke (`sparH`), Mindest-Gurtquerschnitt (`capMin`), Holmbauweise (`sparType`), Holmlage (`xSpar`), Gurtbreite (`capW`)

**Quelle:** [61] Megson, T, Kap. 16; [83] SAE International (2012)

**Im Code:** `core.js · structureMass`

### Stabilität des Druckgurts

```
Knittern auf der Auflage: σ_kr = 0,5·∛(E₁·E_K·G_K);
Kasten (Gurt zwischen zwei Stegen im Abstand b über Schaum): σ_kr·t = max(σ_Knitter·t,  2·√(D₁₁·(D₂₂·p⁴ + k)) + 2·H·p²),
p = π/b,  D₁₁ = E₁t³/12,  D₂₂ = E₂t³/12,  H = (ν₁₂E₂ + 2G₁₂)·t³/12,  k = E_K/(h/2)
```

E₁, E₂, G₁₂ Gurtwerkstoff längs, quer und Schub; E_K, G_K Kern (XPS 20/8 MPa, EPS 6/3, Rohacell 31 36/13, Rohacell 51 70/19); Steg oder Holz gleicher Breite unter dem Gurt wie Balsa (3000/150 MPa): Knittern erst bei rund 1900 MPa, also keine Abminderung. Plattenbeulen der orthotropen Platte mit gelenkigen Längsrändern auf elastischer Bettung (Schaum zwischen den Gurten als Winkler-Bettung über die halbe Holmhöhe). Wo σ = 2M/(A·h) über σ_kr liegt, werden beide Gurte verstärkt, bis σ = σ_kr(t); danach folgt die Steifigkeitsbemessung. Streuung etwa ±20 %; Hoff gilt für dünne Deckschichten.

**Stellgrößen:** Auflage des Druckgurts (`capBed`), Gurtbreite (`capW`), Schaum unter dem Gurt (`capCore`), Holmgurte (`matCap`), Holmhöhe / Profildicke (`sparH`)

**Quelle:** [39] Hoff, N; [92] Timoshenko, S, Kap. 9

**Im Code:** `aeroel.js · capCrit; core.js · structureMass`

### Durchbiegung bei 1 g

```
w_Spitze = ∫∫ M(y)/(E·I) dy dy,  I = A·h²/4 (Gurte) bzw. A·h²/8 (Rohr); Gurte vergrößert, bis w_Spitze ≤ zulässig
```

**Stellgrößen:** Max. Durchbiegung der Spitze bei 1 g (`deflMax`), Holmgurte (`matCap`)

**Quelle:** [61] Megson, T, Kap. 16

**Im Code:** `core.js · structureMass`

### Holmsteg auf Querkraft

```
t·ρ ≥ Q/(h·τ_zul/ρ), mindestens Flächengewicht w_Steg
```

**Stellgrößen:** Holmsteg (`matWeb`), Holmsteg Flächengewicht (`wWeb`)

**Quelle:** [61] Megson, T, Kap. 17

**Im Code:** `core.js · structureMass`

### Torsionssteifigkeit und Masse der Nase (Bredt)

```
GJ = 4·A_e² / (∮ ds/(G·t));  Nasenbeplankung m′ = w_Nase·s_Nase(x_Holm)·c
```

A_e eingeschlossene Fläche und s_Nase Umfang der Torsionsnase vor dem Holm aus der Profilkontur; Masse und Steifigkeit mit demselben Umfang

**Stellgrößen:** Nasenbeplankung (Torsionsnase) (`matSkin`), Nasenbeplankung (`wLE`), Holmlage (`xSpar`)

**Quelle:** [61] Megson, T, Kap. 18

**Im Code:** `aeroel.js · dboxGeom, wingSections; core.js · structureMass`

### Steckungen

```
A_Zunge = 2M/(σ·h),  m = A·24h·ρ·1,3 + m_Beschlag
```

**Stellgrößen:** Flügelteilung (`splits`), Lage der Außenteilung (`splitEta`), Beschläge je Steckung (`mJoint`)

**Quelle:** [61] Megson, T, Kap. 16

**Im Code:** `core.js · structureMass`

### Werkstoffkennwerte

```
Gurte: E, G, ρ, σ_Druck; Schalen: G/ρ und E/ρ je Flächengewicht; Rohre: E längs, E quer, G, σ, τ
```

typische Werte für Epoxid-Faserverbunde (Handlaminat bis Prepreg), Holz, Aluminium

**Stellgrößen:** Holmgurte (`matCap`), Holmsteg (`matWeb`), Nasenbeplankung (Torsionsnase) (`matSkin`), Leitwerksträger (`matBoom`), Abminderung der Festigkeit (`matKnock`)

**Quelle:** [83] SAE International (2012)

**Im Code:** `aeroel.js · MAT`

## Leitwerk, Träger, Start und Landung

### Leitwerksgröße

```
S_H = V_H·S·c/l_H,  S_S = V_S·S·b/l_H;
Seitenleitwerk: c_m = √(S_S/Λ_S),  b_S = S_S/c_m;  flächentreues Trapez c_W = 2·c_m/(1 + λ_S),  c_Sp = λ_S·c_W,  λ_S = 0,62;
MAC_S = ⅔·c_W·(1 + λ_S + λ_S²)/(1 + λ_S) in der Höhe z_MAC = b_S/3·(1 + 2λ_S)/(1 + λ_S);  Neutralpunkt x_N,S = x_VK,W + 0,32·z_MAC + ¼·MAC_S
```

l_H: Leitwerkshebel (Eingabe), auch für das Seitenleitwerk. Das Trapez hat genau die Fläche S_S; die Vorderkante ist je Meter Höhe 0,32 m zurückgesetzt, die Wurzel-Endleiste liegt 1 cm hinter der Höhenleitwerks-Endleiste (T-Leitwerk: Spitze unter dem Höhenleitwerk). Seitenstabilität, Strahl, Lasten, Flattern, Schatten, Zeichnung und CAD-Export nehmen dieses Trapez und seinen Neutralpunkt; der Abstand der Neutralpunkte von Flügel und Seitenleitwerk ist kürzer als l_H, das wirksame Seitenleitwerksvolumen (Flugdynamik) daher etwas kleiner als V_S.

**Stellgrößen:** Höhenleitwerksvolumen (`vH`), Seitenleitwerksvolumen (`vV`), Leitwerkshebelarm (`tailArm`), Streckung Höhenleitwerk (`arH`), Streckung Seitenleitwerk (`arV`)

**Quelle:** [77] Raymer, D, Kap. 6.4; [28] Etkin, B., Reid, L, Kap. 5

**Im Code:** `layout.js · tailGeom, geomPositions (finX, xacV)`

### Leitwerkslasten

```
L_H = max(q_A·S_H·0,9;  ½ρ₀·(U·V)_max·a_H·S_H·K_g·(1 − dε/dα)),  (U·V)_max = max(U_de·V_B,  k_D·U_de·V_max);  L_S entsprechend mit K_g,S; einseitig 100/0 %
```

**Stellgrößen:** Böengeschwindigkeit (`gustU`), Böen-Auslegungsgeschwindigkeit (`vGust`), Böe bei V_max (Anteil der Böengeschwindigkeit) (`gustFracD`), Höchstgeschwindigkeit (SORA) (`vmax`), Manöver-Lastvielfaches (`nLimit`), Sicherheitsfaktor (`safety`)

**Quelle:** [24] EASA (2012), 23.333(c), 23.421, 23.423, 23.425, 23.427, 23.441, 23.443

**Im Code:** `tail.js · tailStructure`

### Rohr (Festigkeit und Querschnittswerte)

```
I = π/4·(r_a⁴ − r_i⁴),  J = 2I,  r_i = √(r_a² − m′/(π·ρ));
σ = M·r_a/I,  τ = T·r_a/J,  (σ/σ_zul)² + (τ/τ_zul)² ≤ 1  ⇒  I ≥ r_a·√((M/σ_zul)² + (T/(2τ_zul))²)
```

r_a Außenradius (halber Trägerdurchmesser), m′ Längenmasse, Wand t = r_a − r_i; exakte Querschnittswerte statt der dünnwandigen Näherung (beim 30 × 28-mm-Rohr wäre I = π·r_a³·t 10 % zu groß). Reicht der Vollstab nicht, ist t = r_a.

**Stellgrößen:** Leitwerksträger Durchmesser (`boomD`), Leitwerksträger (`boomLin`), Leitwerksträger (`matBoom`)

**Quelle:** [61] Megson, T, Kap. 16, 18

**Im Code:** `tail.js · tubeOf, tubeWall`

### Beulen unter Biegung

```
σ_kr = 0,605·γ·√(E_x·E_θ)·t/r,  γ = 1 − 0,731·(1 − e^−φ),  φ = √(r/t)/16
```

**Stellgrößen:** Leitwerksträger Durchmesser (`boomD`), Leitwerksträger (`boomLin`), Leitwerksträger (`matBoom`), Rumpfröhre Mindest-Flächengewicht (`wCone`)

**Quelle:** [64] NASA SP-8007 (1968)

**Im Code:** `tail.js · tubeWall`

### Elastische Leitwerkswirksamkeit

```
k_el = 1/(1 + q·S_H·a_H·l²/(2EI)) (Träger) bzw. 1/(1 + q·S_H·a_H·∫(x_L − x)/EI dx) (Rumpfröhre);
Bemessung k_el(V_max) ≥ η_min:  EI ≥ q_max·max(S_H/n·a_H·l_H²,  S_S·a_S·l_S²)/2 · η_min/(1 − η_min)  (Träger, höchstens Vollstab);
Rumpfröhre: Schale × max(1,  η_min/(1 − η_min)·q_max·S·a·∫(x_L − x)/EI dx)
```

q_max = ½·ρ·V_max² in Flughöhe, n Zahl der Träger, l Hebel vom Trägeranschluss zum Druckpunkt des Leitwerks. Die Längenmasse des Trägers ist das Größte aus Eingabe, Festigkeit und Steifigkeit; η_min = 0 schaltet die Steifigkeitsbemessung aus.

**Stellgrößen:** Leitwerksträger Durchmesser (`boomD`), Leitwerksträger (`boomLin`), Leitwerksträger (`matBoom`), Leitwerkshebelarm (`tailArm`), Leitwerkswirkung bei V_max mindestens (`etaTailMin`), Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [101] Wright, J, Kap. 8

**Im Code:** `tail.js · tailStructure; layout.js · neutralPoint`

### Seitenleitwerk mit Motor bzw. T-Leitwerk

```
Holm für die Spitzenmomente; bei Motor zusätzlich f₁ = √(3EI/((m_Spitze + 0,24·m_SL)·b_S³))/(2π) ≥ 1,2·n_max
```

**Stellgrößen:** Motoranordnung (`motorPos`), Leitwerksform (`tailType`), Holmgurte (`matCap`)

**Quelle:** [61] Megson, T, Kap. 16; [37] Hodges, D, Kap. 3

**Im Code:** `tail.js · tailStructure`

### Landestoß ohne Fahrwerk

```
E = m·(v²/2 + (1 − L/W)·g·δ),  N = E/(η·δ·W),  n_S = N + L/W,  L/W = 2/3
```

η = 0,5 Blattfeder (Kufe), 0,7 Schaum (Rumpfboden)

**Stellgrößen:** Landung (`landGear`), Sinkgeschwindigkeit beim Aufsetzen (`vSink`), Federweg der Kufe (`skidStroke`), Eindrückweg Rumpfboden (`bellyStroke`)

**Quelle:** [14] Currey, N, Kap. 5; [24] EASA (2012), 23.473

**Im Code:** `ground.js · landingGear`

### Kufe als Blattfeder gleicher Festigkeit

```
Arbeitsvermögen je Volumen u = σ_zul²/(2E)·⅓,  m_Feder = W_Stoß·ρ/u = 6·E·W_Stoß·ρ/σ_zul²,  σ_zul = 650 MPa·k/j (GFK-UD, E = 40 GPa)
```

W_Stoß aufzunehmende Arbeit aus dem Landestoß, k Abminderung, j Sicherheitsfaktor

**Stellgrößen:** Landung (`landGear`), Federweg der Kufe (`skidStroke`), Sinkgeschwindigkeit beim Aufsetzen (`vSink`), Abminderung der Festigkeit (`matKnock`), Sicherheitsfaktor (`safety`)

**Quelle:** [14] Currey, N, Kap. 5; [61] Megson, T, Kap. 16; [83] SAE International (2012)

**Im Code:** `ground.js · landingGear`

### Hand- und Katapultstart

```
m·dV/dt = T − D − W·sin γ,  m·V·dγ/dt = L − W·cos γ,  C_L ≤ 0,9·C_L,max;
Katapult: V₀ = k·V_s,  a = V₀²/(2·s),  n_x = a/g + sin γ_S,  Start am Schienenende in h₀ = 1,2 m + s·sin γ_S mit γ₀ = γ_S;
  Startenergie E = ½·m·V₀² beim Lösen, mit Hubarbeit E + m·g·s·sin γ_S;
Handstart: V₀ = v_Hand,  γ₀ = 5°,  h₀ = 1,8 m
```

n_x ist die Last längs der Schiene (Beschleunigung plus Hangabtrieb), verglichen mit der zulässigen Startbeschleunigung; Schienenanfang 1,2 m über Grund; V_s bei Höchsttemperatur und Höhe des Startplatzes; Absturz, wenn die Bahn unter 5 cm sinkt.

**Stellgrößen:** Start (`launch`), Abwurfgeschwindigkeit Handstart (`vHand`), Schienenlänge Katapult (`launchRail`), Neigung der Startschiene (`launchAngle`), Startgeschwindigkeit / Mindestfahrt (`vLaunchK`), Zulässige Startbeschleunigung (`nLaunchMax`)

**Quelle:** [4] Anderson, J, Kap. 6

**Im Code:** `ground.js · launchSim, launchCheck`

## Verkabelung

### Leitungsquerschnitt

```
A ≥ max(2·L·I·ρ_Cu/(ΔU_zul), I/j_max),  ρ_Cu = 1/58 Ω·mm²/m,  j_max = 10 A/mm², aufgerundet auf AWG
```

ΔU_zul: Motorleitung 7 % bei Höchststrom, Solarleitungen nach Eingabe. Solarleitungen: I = A_Zelle·1000 W/m²·η/U_mp (je Flügelhälfte ein Strang, alle Zellen in Reihe), Bezugsspannung U = n_Hälfte·U_mp; Zellen auf dem Höhenleitwerk in Reihe mit einer Hälfte (U = (n_Hälfte + n_HLW)·U_mp). L ist die Länge des Leitungswegs (Solarleitung des Höhenleitwerks: durch Träger bzw. Rumpfröhre bis zu den Zellen), dazu 15 cm je Anschluss.

**Stellgrößen:** Spannungsfall Solarleitungen (`wireDropSol`), Zellwirkungsgrad (`cellEff`), Maximalstrom (`motImax`), Zellen in Reihe (`nCells`), Zellspannung (Mittel) (`cellV`), Motoranordnung (`motorPos`)

**Quelle:** [30] FAA AC 43.13-1B (1998), Tab. 11-6; [43] IEC 60028 (1925)

**Im Code:** `harness.js · sizePair, harness`

### Leitungsmasse

```
m′ = (8,89·A + 1,4·√A + 0,3) g/m  (A in mm²; Kupfer plus Dünnwand-Isolierung)
```

Jede Leitung als Linienzug: zum Leitwerk im Träger bzw. in der Rumpfröhre bis unter den Endpunkt (Servo, Zellen des Höhenleitwerks), dann zu ihm; zum Motor oben am Seitenleitwerk durch die Flosse (Fuß bei 30 % der Tiefe).

**Stellgrößen:** Zuschlag Kabelbaum (`wireExtra`), Verkabelung (`wireModel`)

**Quelle:** [82] SAE AS22759/32; [43] IEC 60028 (1925)

**Im Code:** `harness.js · wireLinA, harness`

### Leitungsverlust

```
P_V = I²·R_Leitung,  I = P_el/U_Akku
```

**Stellgrößen:** Zellen in Reihe (`nCells`), Zellspannung (Mittel) (`cellV`)

**Quelle:** [30] FAA AC 43.13-1B (1998)

**Im Code:** `harness.js · wireLoss`

## Antrieb und Propellerstrahl

### Strahltheorie (Impulssatz)

```
v_i = (−V + √(V² + 2T/(ρA)))/2,  η_i = V/(V + v_i)
```

**Stellgrößen:** Propellerdurchmesser (`propD`), Antriebsmodell (`propModel`)

**Quelle:** [33] Glauert, H, Kap. 15; [58] McCormick, B, Kap. 6

**Im Code:** `core.js · propulsion`

### Blattelement-Impuls-Theorie

```
dT = ½ρW²·B·c·(c_l cos φ − c_d sin φ)·dr,  dQ = ½ρW²·B·c·(c_l sin φ + c_d cos φ)·r·dr,
Induktion aus dem Impulssatz mit Prandtl-Spitzen- und Nabenverlust F = (2/π)·arccos(e^−f), in Geschwindigkeitsform:
V·(sin φ cos φ + q_t) = Ω·r·(sin²φ − q_n),  q_n,t = σ·c_n,t/(4F),  W = Ω·r·sin φ/(sin φ cos φ + q_t);
im Abriss drehender Blätter c_l + min(1, 3·(c/r)²)·(c_l,lin − c_l)
```

Gleichgewicht im Anströmwinkel φ wie bei Ning (2014), mit Ω·r·sin φ durchmultipliziert: gilt bis zum Stand (V = 0), ohne Begrenzung der Induktion. Abrissverzögerung nach Snel u. a. (1994), höchstens bis zur geraden Auftriebskurve c_l,lin (an der Blattwurzel ist 3·(c/r)² > 1). Kennlinie ab J_s = 0,3 bei Reisefluggeschwindigkeit, darunter bei der festen Drehzahl von J_s bis J = 0. Prüffall APC 10×7E nahe am Stand (J = 0,063): C_T 0,1205 und C_Q 0,00834 gegen gemessen 0,1201 und 0,00878.

**Stellgrößen:** Propellerdurchmesser (`propD`), Steigung (`propPitch`), Blatttiefe relativ zu APC (`propChord`), Blattzahl (`propBlades`), Blattprofil (`propFoil`), Propeller (`propGeom`)

**Quelle:** [20] Drela, M; [33] Glauert, H, Kap. 16; [66] Ning, S; [87] Snel, H., Houwink, R., Bosschers, J; [59] McCrink, M

**Im Code:** `prop.js · bemtElem, bemt, propTable`

### Motor erster Ordnung

```
U = Ω/K_v + I·R,  Q = (I − I₀)/K_v,  η_M = Q·Ω/(U·I)
```

Kaufbare Motoren mit Datenblattwerten in einer Liste (MOTOR_DB); I₀ der Datenblätter gilt bei 18 V und steigt mit der Spannung. Hinweis, wenn die Eingaben idealer sind als vergleichbare Datenblätter (bei K_v ≤ 300 U/min/V: I₀ < 0,5 A oder R < 0,08 Ω).

**Stellgrößen:** Motor-Drehzahlkonstante Kv (`motKv`), Wicklungswiderstand (`motR`), Leerlaufstrom (`motI0`), Maximalstrom (`motImax`), Getriebeuntersetzung (`gearRatio`)

**Quelle:** [21] Drela, M

**Im Code:** `prop.js · motorAt, MOTOR_DB, motorIdeal`

### Propellergeometrie

```
Entwurf: β(r) = arctan(H/(2πr)) (gleiche Steigung H), c(r) = k·c_APC(r/R)·R;  Vorlage APC 10×7E mit gemessener Geometrie
```

Kaufbar, wenn ein gelisteter Klapppropeller (D, H) passt: D − 13 mm ≤ D_Eingabe ≤ D + 50 mm (größeres Mittelstück vergrößert den wirksamen Durchmesser) und |H_Eingabe − H·D_Eingabe/D| ≤ 30 mm.

**Stellgrößen:** Propeller (`propGeom`), Propellerdurchmesser (`propD`), Steigung (`propPitch`), Blatttiefe relativ zu APC (`propChord`)

**Quelle:** [2] Alvarez, E; [59] McCrink, M

**Im Code:** `prop.js · propGeometry, propBuyable`

### Propellerstrahl

```
v(ξ) = v_i·(1 + ξ/√(ξ² + R²)),  R_s = R·√((V + v_i)/(V + v(ξ))),  q_s/q = ((V + v)/V)²
```

Strahlachse hinter dem Flügel um ε = (dε/dα)·C_L/a_F abgelenkt

**Stellgrößen:** Propellerdurchmesser (`propD`), Motoranordnung (`motorPos`), Leitwerksfuß über Flügelebene (`zTail`)

**Quelle:** [58] McCormick, B, Kap. 6; [33] Glauert, H, Kap. 15

**Im Code:** `power.js · slipGeom`

### Drall im Strahl

```
r·v_t = K = Q/(ρ·(V + v_i)·π·R²) (Potentialwirbel, Kern 0,2·R_s);
Seitenleitwerk: Y = q_s·a_S·S_S·f_S·β_D,  C_n = Y·l_S/(q·S·b),  C_l = Y·z_S/(q·S·b)
```

q_s Staudruck im Strahl, f_S angeblasener Höhenanteil, β_D mittlerer Seitenwind aus der Umfangsgeschwindigkeit. l_S, z_S: Lage des Neutralpunkts des Seitenleitwerks (t/4 der MAC in ihrer Höhe) hinter bzw. über dem Schwerpunkt, wie in der Seitenstabilität.

**Stellgrößen:** Propellerdurchmesser (`propD`), Motoranordnung (`motorPos`)

**Quelle:** [58] McCormick, B, Kap. 6

**Im Code:** `power.js · slipGeom, powerEffects`

### Propeller-Normalkraft

```
N = ½·V·α_P·∫∂F_t/∂U_t dr (Blattelement-Ableitung),  α_P = α·(1 + 0,1) vor bzw. α·(1 − dε/dα) hinter dem Flügel
```

**Stellgrößen:** Propellerdurchmesser (`propD`), Blattzahl (`propBlades`), Motoranordnung (`motorPos`)

**Quelle:** [80] Ribner, H

**Im Code:** `prop.js · propNormalDeriv; power.js · powerEffects`

### Schubmoment

```
M_T = T·(z_S − z_P) + N·(x_S − x_P)  (Nase hoch positiv)
```

**Stellgrößen:** Motoranordnung (`motorPos`), Akku Höhe über Rumpfachse (`zBatt`), Leitwerksfuß über Flügelebene (`zTail`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 3.4; [65] Nelson, R, Kap. 2

**Im Code:** `power.js · thrustMoment`

## Stabilität und Flugdynamik

### Längsbewegung

```
ẋ = A_lon·x,  x = [u, w, q, θ];  X_u = −3D/V, Z_u = −2mg/V, Z_w = −q S/V·(C_Lα + C_D), M_w = qSc/V·C_mα, M_q = qSc²/(2V)·C_mq, M_ẇ = qSc²/(2V²)·C_mα̇
```

**Stellgrößen:** Ziel-Stabilitätsmaß (`smTarget`), Höhenleitwerksvolumen (`vH`), Leitwerkshebelarm (`tailArm`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 4, 5; [65] Nelson, R, Kap. 4

**Im Code:** `dyn.js · lonMatrix`

### Seitenbewegung mit Deviationsmoment

```
ẋ = A_lat·x,  x = [v, p, r, φ];  [I_x −I_xz; −I_xz I_z]·[ṗ; ṙ] = [L; N]
```

**Stellgrößen:** V-Form der Außenflügel (`dihedral`), Seitenleitwerksvolumen (`vV`), Streckung Seitenleitwerk (`arV`), Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 4.9; [65] Nelson, R, Kap. 5

**Im Code:** `dyn.js · latMatrix`

### Seitenstabilität

```
C_nβ = a_S·η_S·S_S/S·l_S/b + C_nβ,Rumpf + C_nβ,P;  C_lβ = C_lβ,V-Form + C_lβ,Pfeil + ΔC_lβ,Hochdecker − a_S·S_S/S·z_S/b;
ΔC_lβ,Hochdecker = 1,2·√Λ·(z_F/b)·(2D/b);  C_nβ,Rumpf = −1,3·Vol/(S·b)
```

l_S, z_S: Lage des Neutralpunkts des Seitenleitwerks (t/4 der MAC des flächentreuen Trapezes, in ihrer Höhe) hinter bzw. über dem Schwerpunkt.

**Stellgrößen:** Seitenleitwerksvolumen (`vV`), Streckung Seitenleitwerk (`arV`), V-Form der Außenflügel (`dihedral`), Pfeilung der t/4-Linie (`sweep`), Rumpfform (`fusType`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 5; [36] Hoak, D, 5.2.2.1; [77] Raymer, D, Gl. 16.48; [65] Nelson, R, Kap. 3

**Im Code:** `dyn.js · derivatives`

### Biegung als zusätzliche V-Form

```
Γ_el ≈ 1,2·w_Spitze/(b/2)
```

**Stellgrößen:** Max. Durchbiegung der Spitze bei 1 g (`deflMax`), Holmgurte (`matCap`), Holmhöhe / Profildicke (`sparH`)

**Quelle:** [67] Noll, T

**Im Code:** `dyn.js · derivatives`

### Flugeigenschaften (Level 1)

```
Anstellwinkelschwingung ζ 0,3–2; Phygoide ζ ≥ 0,04; Taumelschwingung ζ ≥ 0,08, ζω ≥ 0,15, ω ≥ 0,4; Rollen τ ≤ 1,4 s; Spirale T₂ ≥ 20 s
```

**Stellgrößen:** Ziel-Stabilitätsmaß (`smTarget`), V-Form der Außenflügel (`dihedral`), Seitenleitwerksvolumen (`vV`)

**Quelle:** [62] MIL-F-8785C (1980), 3.2, 3.3 (Klasse I, Kat. B)

**Im Code:** `dyn.js · flightDynamics`

## Ruder

### Ruderwirksamkeit

```
τ = 1 − (θ_h − sin θ_h)/π,  θ_h = arccos(2E − 1),  η_δ = 0,85 bis 12°, linear auf 0,55 bei 30°
```

E Rudertiefe/Profiltiefe. Alle Rechnungen (Ruder, Servos, Kabel, Zellbelegung, Schwingungen, Zeichnungen, CAD-Export) begrenzen die Eingaben gleich: Querruder η₀ 0,1–0,95, η₁ mindestens η₀ + 0,02, Tiefe 5–60 %, 1–8 Segmente je Seite; Höhenruder 10–100 % (100 % heißt Pendelruder, Drehachse 10–60 % der Tiefe); Seitenruder 10–90 %. Eingaben außerhalb meldet die Ansicht Ruder.

**Stellgrößen:** Querruder Tiefe (`ailCf`), Höhenruder Tiefe (`elevCf`), Seitenruder Tiefe (`rudCf`), Querruder Vollausschlag (`ailMax`), Höhenruder Vollausschlag (`elevMax`), Seitenruder Vollausschlag (`rudMax`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder-Segmente je Seite (`nAilSeg`), Drehachse Pendelruder (`elevPivot`)

**Quelle:** [33] Glauert, H, Kap. 7; [36] Hoak, D, 6.1.1.1; [72] Olson, E

**Im Code:** `controls.js · flapTau, flapEta, ctrlGeom`

### Gelenkmomente

```
C_h = C_hα·α + C_hδ·δ aus der Profiltheorie dünner Profile (Fourier-Integration), Servo: 1,5·max(H(V_A, voll), H(V_max, ⅓));
Querruder je Segment: H = q·C_h·∫c_f² dy über die Segmentspannweite (c_f = E·c(y), Simpson je geradem Abschnitt, Knick als Stützstelle), wirksame Rudertiefe ∫c_f² dy/∫c_f dy;
Höhenruder (Rechteck): H = q·C_h·c_f²·b;  Pendelhöhenruder: H = q·S_H·c_H·max(|0,25 − x_D|, 0,02)·c_A,max (Auftrieb am Neutralpunkt c/4, Hebel zur Drehachse x_D);
Seitenruder auf dem flächentreuen Trapez: H = q·C_h·∫c_f² dz über die Ruderhöhe (c_f = E·c(z) linear, über die ganze Höhe c_f = E·MAC_S)
```

Das größte Segment bestimmt den Servo; innen ist das Ruder tiefer, das Moment wächst mit dem Quadrat der Rudertiefe. Der Mindesthebel von 2 % der Tiefe deckt die unsichere Lage des Neutralpunkts der Fläche ab. Die Profiltheorie liegt eher zu hoch (gemessen meist 50–70 % davon). Steht „Gelenkmoment Höhenruder“ auf DATCOM (Vorgabe: Formel; ältere DATCOM-Ergebnisse ohne eigene Wahl: wie die Höhenruderwirkung), kommen C_hα und C_hδ des Höhenruders aus SYMFLP (mit Korrekturen für Endleistenwinkel und Grenzschicht, bei unseren Reynoldszahlen außerhalb seines Bereichs; Standardentwurf 47 % des Servomoments nach der Profiltheorie). Die Ansicht Ruder zeigt dann die Quelle, das Servomoment nach der Formel und eine Warnung, wenn es kleiner ist.

**Stellgrößen:** Querruder Tiefe (`ailCf`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder-Segmente je Seite (`nAilSeg`), Höhenruder Tiefe (`elevCf`), Drehachse Pendelruder (`elevPivot`), Seitenruder Tiefe (`rudCf`), Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [34] Glauert, H; [91] Theodorsen, T; [5] Anderson, J, Kap. 4; [99] Williams, J, Kap. 6.1.5

**Im Code:** `controls.js · hingeCoef, flapStrip, finStrip, controlSurfaces`

### Rollleistung

```
I_x·ṗ = q S b·(C_lδa·δ_a + C_lp·p·b/(2V)),  Forderung 60° in 1,7 s (Kat. B), 30° in 1,3 s (Kat. C)
```

**Stellgrößen:** Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder Tiefe (`ailCf`), Querruder Vollausschlag (`ailMax`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 7; [62] MIL-F-8785C (1980), 3.3.4

**Im Code:** `controls.js · controlSurfaces`

### Negatives Wendemoment

```
C_n,δa = −2Σ(Γ₀·Δw + ΔΓ·w₀)·y·Δy/(S·b·V)  (Trefftz-Ebene, antimetrische Lösung)
```

**Stellgrößen:** Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder Tiefe (`ailCf`)

**Quelle:** [49] Katz, J., Plotkin, A, Kap. 8.4

**Im Code:** `controls.js · aileronVLM`

### Querruder am elastischen Flügel

```
stationäres Rollen am Biege-Torsions-Balken: Wirksamkeit = C_l,elastisch/C_l,starr; Umkehr, wo sie null wird
```

**Stellgrößen:** Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Nasenbeplankung (Torsionsnase) (`matSkin`), Nasenbeplankung (`wLE`), Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [101] Wright, J, Kap. 8

**Im Code:** `controls.js · aileronElastic, aileronReversal`

### Höhenruder

```
δ_e aus C_m = 0 (mit Schubmoment, Strahl, nachgiebigem Träger);  dδ/dn = −C_W·(−σ + ρScC_mq/(4m))/C_mδ;
Aussparung um Träger bzw. Seitenleitwerk: τ_H = τ(E)·k_H,  k_H = 1 − 2·y_A/b_H,  y_A = max(d_R/2, t_S/2) + 3 mm (T-Leitwerk: t_S/2 an der Flossenspitze; Pendelruder am T-Leitwerk k_H = 1)
```

t_S: Dicke des Seitenleitwerks an der Wurzel bzw. Spitze. Doppelträger: Aussparung an den Trägern. Mit DATCOM-Vorrang beginnt das Höhenruder in SYMFLP ebenso bei y_A (Doppelträger: endet y_A vor dem Träger). Die Servofläche ist um die Aussparung kleiner.

**Stellgrößen:** Höhenruder Tiefe (`elevCf`), Höhenruder Vollausschlag (`elevMax`), Schwerpunkttoleranz (`cgTol`), Lastvielfaches für die Ruderauslegung (`nCtrl`), Höhenleitwerksvolumen (`vH`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 2.4, 3.1; [65] Nelson, R, Kap. 2

**Im Code:** `controls.js · elevatorFor, controlSurfaces`

### Seitenruder

```
stationärer Schiebeflug: C_Y = 0, C_l = 0, C_n = 0 nach β, δ_a, δ_r, φ;  Seitenwind ≥ 0,2·V_s;
frei von der Höhenruder-Hinterkante: h_A = c_e·sin δ_e,max + 5 mm,  τ_S = τ(E)·(1 − h_A/b_S)
```

c_e: Tiefe des Höhenruders (Pendelruder: hinter der Drehachse). Normalleitwerk und Doppelträger: das Seitenruder beginnt h_A über dem Fuß, T-Leitwerk: es endet h_A unter der Spitze; das Gelenkmoment gilt für die verbleibende Ruderhöhe.

**Stellgrößen:** Seitenruder Tiefe (`rudCf`), Seitenruder Vollausschlag (`rudMax`), Seitenwind bei der Landung (`vCross`), Seitenleitwerksvolumen (`vV`)

**Quelle:** [65] Nelson, R, Kap. 2.8; [24] EASA (2012), 23.233

**Im Code:** `controls.js · controlSurfaces`

### Grundbedingung „Ruder reichen“ und Richtwerte

```
V_Ruder = max(0, |δ_e|max − 0,8·δ_e,voll)/δ_e,voll + Σ max(0, t_Rollen − t_gef)/t_gef + max(0, 1,2·V_max − V_Umkehr)/(1,2·V_max) + max(0, |δ_r|max − 0,8·δ_r,voll)/δ_r,voll;
t_gef: 60° in 1,7 s (Reiseflug, Kat. B), 30° in 1,3 s (Anflug, Kat. C);
Richtwerte: Querruder etwa 50–90 % der Halbspannweite, 15–30 % der Tiefe; Höhen- und Seitenruder 25–50 % der Leitwerkstiefe
```

Die Grundbedingung der Entwurfssuche fasst die Ruderrechnung (Höhenruder in allen Fällen dieser Ansicht, Rollen, Umkehr am elastischen Flügel, Seitenruder bei Seitenwind, Drall und Wendemoment) mit 20 % Reserve zum Vollausschlag zusammen. Querrudertiefe und -lage, Höhen- und Seitenrudertiefe sind freie Größen der Gruppe „Ruder“; weil die Zellmodule vor der Ruderachse enden, wägt die Suche Ruder gegen Zellen ab. Richtwerte außerhalb der üblichen Bereiche werden nur gemeldet.

**Stellgrößen:** Querruder Tiefe (`ailCf`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder Vollausschlag (`ailMax`), Höhenruder Tiefe (`elevCf`), Höhenruder Vollausschlag (`elevMax`), Seitenruder Tiefe (`rudCf`), Seitenruder Vollausschlag (`rudMax`), Seitenwind bei der Landung (`vCross`), Schwerpunkttoleranz (`cgTol`), Lastvielfaches für die Ruderauslegung (`nCtrl`)

**Quelle:** [77] Raymer, D, Kap. 6.5; [62] MIL-F-8785C (1980); [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `kenn.js · ctrlCheck; controls.js · controlSurfaces; ui-views4.js · renderRuder`

## Aeroelastik und Schwingungen

### Flügel als Biege-Torsions-Balken

```
K·u + M·ü = F;  Hermite-Elemente für die Biegung, lineare für die Torsion, Massenkopplung über den Abstand Profilschwerpunkt–elastische Achse;
Eigenformen: K·φ = ω²·M·φ  →  (L⁻¹·K·L⁻ᵀ)·y = ω²·y mit M = L·Lᵀ (Cholesky), φ = L⁻ᵀ·y
```

Das symmetrische Eigenwertproblem löst eine Householder-Tridiagonalisierung mit implizitem QL-Verfahren (tred2/tql2); gleiche Ergebnisse wie das Jacobi-Verfahren, aber etwa fünfmal schneller.

**Stellgrößen:** Holmgurte (`matCap`), Nasenbeplankung (Torsionsnase) (`matSkin`), Nasenbeplankung (`wLE`), Holmlage (`xSpar`), Holmhöhe / Profildicke (`sparH`)

**Quelle:** [75] Przemieniecki, J; [37] Hodges, D, Kap. 3, 4; [98] Wilkinson, J

**Im Code:** `aeroel.js · beamModel, beamModes; linalg.js · symEig, genSymEig`

### Divergenz

```
(K − q·K_a)·u = 0 → q_D = 1/λ_max(K⁻¹K_a),  α = θ − w′·tan Λ
```

**Stellgrößen:** Pfeilung der t/4-Linie (`sweep`), Nasenbeplankung (Torsionsnase) (`matSkin`), Holmlage (`xSpar`)

**Quelle:** [17] Diederich, F; [95] Weisshaar, T; [37] Hodges, D, Kap. 4

**Im Code:** `aeroel.js · divergence`

### Flattern (Theodorsen-Streifen, p-Verfahren)

```
L = πρb²(ḧ + Uα̇ − baα̈) + 2πρUb·C(k)·[ḣ + Uα + b(½ − a)α̇],  C(k) über Wagner-Funktion φ(s) = 1 − 0,165e^−0,0455s − 0,335e^−0,3s
```

L nach oben, h nach unten, α Nase hoch; b halbe Profiltiefe, a Lage der Drehachse in b hinter der Profilmitte. Gepfeilt: Normalschnitt mit U = V·cos Λ und α = θ − w′·tan Λ (modifizierte Streifentheorie).

**Stellgrößen:** Höchstgeschwindigkeit (SORA) (`vmax`), Nasenbeplankung (Torsionsnase) (`matSkin`), Holmlage (`xSpar`), Nasenbeplankung (`wLE`)

**Quelle:** [91] Theodorsen, T; [48] Jones, R; [37] Hodges, D, Kap. 5; [9] Barmby, J; [102] Yates, E

**Im Code:** `aeroel.js · flutterMatrix, flutterSearch`

### Prüffall Goland-Flügel

```
V_F = 137,2 m/s, V_D = 252,8 m/s (Literatur); Rechner 137,4 bzw. 252,4 m/s
```

**Quelle:** [35] Goland, M; [101] Wright, J, Kap. 10

**Im Code:** `aeroel.js · golandCheck`

### Nachweisgeschwindigkeit und Dämpfung

```
flatterfrei von V_S bis 1,2·V_D mit Strukturdämpfung g = 0,03 (ζ = g/2);  Fehlerfälle bis V_D;  statische Divergenz (reeller positiver Eigenwert) zählt wie Flattern
```

V_S Abrissgeschwindigkeit bei 1 g. Darunter fliegt das Flugzeug nicht stationär, und die Theorie mit anliegender Strömung gilt nicht; Instabilitäten freier Ruder bei sehr kleiner Fahrt zählen deshalb nicht.

**Stellgrößen:** Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [29] FAA AC 23.629-1B (2004); [7] ASTM F3093/F3093M-21, 4.3; [1] 14 CFR § 25.629 (CS-25.629), (b)(2)

**Im Code:** `vib.js · VIB_G, vibAnalysis`

### Freies Flugzeug

```
Halbflügel mit Rumpf als Starrkörper an der Wurzel, Wurzel über Zwangsbedingungen an den Flugzeugachsen:
symmetrisch Hub w₀ und Nicken Θ mit w′ = −sin Λ·Θ, θ = cos Λ·Θ (Rumpf m_R/2, I_yy,R/2); antimetrisch Rollen φ mit w′ = cos Λ·φ, θ = sin Λ·φ (I_xx,R/2)
```

w′ Neigung entlang der gepfeilten Achse, θ Verdrehung um sie

**Stellgrößen:** Gemessen: 1. symmetrische Flügelbiegung (`gvtB1`), Gemessen: 1. Flügeltorsion (`gvtT1`), Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [37] Hodges, D, Kap. 3; [101] Wright, J, Kap. 3, Anhang C

**Im Code:** `vib.js · freeModes, fuselageRigid`

### Freies Flugzeug: Body-Freedom-Flattern

```
α_H = (1 − dε/dα)(Θ − ẇ₀/V) + (1 + dε/dα)·l_H·Θ̇/V − dε/dα·l_H·ẅ₀/V²;  Rumpfmoment und Propeller-Normalkraft mit α = Θ − ẇ₀/V;
Flügelstreifen mit a_n = a_F/cos Λ (Gesamtanstieg a_n·cos Λ = a_F)
```

Gegenprobe: quasistationäre Starrkörper-Anstellwinkelschwingung gegen die Flugdynamik, Abweichung höchstens 3 % (ungepfeilt) bzw. 5 % (10° Pfeilung); die Prüfung läuft vor jedem Deploy.

**Stellgrößen:** Leitwerkshebelarm (`tailArm`), Höhenleitwerksvolumen (`vH`), Ziel-Stabilitätsmaß (`smTarget`), Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [28] Etkin, B., Reid, L, Kap. 5.4, 5.5; [102] Yates, E; [101] Wright, J, Kap. 13

**Im Code:** `vib.js · bodyFreedom`

### Ruderflattern

```
Ruder als Freiheitsgrad mit T-Funktionen; Kopplung M_rβ = ∫(−S_β·W_r + (I_β + (c − a)b·S_β)·T_r) ds über die Ruderspannweite;  Servo als Drehfeder ω_β = √(k/I_β),  I_β ∝ ∫c_f³ dy des vom Servo gehaltenen Ruders, untersucht 0,5–1,5 × Nennwert (Steifigkeit 0,25- bis 2,25-fach) und frei (k = 0, ohne Dämpfung: Spiel, Servoausfall)
```

Ruderspannweite ohne die Aussparungen: Seitenruder von z₀ bis z₁ über dem Fuß, Höhenruder ab y_A neben Seitenleitwerk bzw. Träger (Doppelträger: bis y_A vor dem Träger). Querruder: je Segment ein Servo; Nennwert ist das Segment mit der tiefsten Frequenz (meist das innere), im Flattermodell ist das ganze Querruder ein Freiheitsgrad mit der Tiefe in seiner Mitte. Seitenruder mit der gleichwertigen Tiefe (∫c_f³ dz/h_R)^⅓ auf dem Trapez. Ein Messwert geht vor; beim Querruder gilt er für das maßgebende Segment und eicht die übrigen.

**Stellgrößen:** Steifigkeit Servo und Gestänge (`kServo`), Flächengewicht der Ruder (`wCtrl`), Ruderschwerpunkt hinter der Drehachse (`ctrlXcg`), Massenausgleich eingebaut (`ctrlBal`), Gemessen: Querruder-Drehfrequenz (`gvtAil`), Gemessen: Höhenruder-Drehfrequenz (`gvtElev`), Gemessen: Seitenruder-Drehfrequenz (`gvtRud`)

**Quelle:** [91] Theodorsen, T; [29] FAA AC 23.629-1B (2004); [37] Hodges, D, Kap. 5

**Im Code:** `vib.js · ctrlCase, aileronCase, tailCase; controls.js · flapStrip, finStrip, ctrlCuts; aeroel.js · tFun`

### Massenausgleich

```
m_A = β·m_R·x_R/d (d = ¼ Rudertiefe vor der Achse),  S_β = m_R·x_R − m_A·d;  Halter: 24 g senkrecht, 12 g längs der Achse, f_Halter ≥ 1,5·f_max
```

**Stellgrößen:** Massenausgleich eingebaut (`ctrlBal`), Flächengewicht der Ruder (`wCtrl`), Ruderschwerpunkt hinter der Drehachse (`ctrlXcg`)

**Quelle:** [29] FAA AC 23.629-1B (2004), Anhang 1; [11] CAA/FAA (1955)

**Im Code:** `vib.js · ctrlProps, balancePoints`

### Leitwerk auf dem Träger

```
Träger als Feder an der Leitwerkswurzel: K = EI/L³·[[12, 6L], [6L, 4L²]] (Hub, Drehung), GJ/L (Rollen), verschoben auf die elastische Achse;
Doppelträger: Höhenleitwerk an seinen Enden auf den Trägern, Mitte symmetrisch frei; Pendelhöhenruder dreht um die Achse bei x_D, Trägerdrehung als eigener Freiheitsgrad, Servo als Drehfeder dazwischen
```

Seitenruder höchstens 0,9 der Tiefe; ein Pendelhöhenruder am Doppelträger wird ohne Servofeder (Fläche fest) gerechnet und als Hinweis gemeldet.

**Stellgrößen:** Leitwerksträger Durchmesser (`boomD`), Leitwerksträger (`boomLin`), Leitwerksträger (`matBoom`), Gemessen: Seitenleitwerk quer (`gvtFin`), Gemessen: Höhenleitwerk auf und ab (`gvtHT`), Motoranordnung (`motorPos`), Leitwerksform (`tailType`), Rumpfform (`fusType`), Höhenruder Tiefe (`elevCf`), Drehachse Pendelruder (`elevPivot`)

**Quelle:** [75] Przemieniecki, J; [101] Wright, J, Kap. 3

**Im Code:** `vib.js · boomSprings, finModel, htModel`

### Eichung aus dem Standschwingversuch

```
k = (f_gemessen/f_Modell)², angewandt auf EI bzw. GJ (Flügel) oder die Trägerfedern
```

**Stellgrößen:** Gemessen: 1. symmetrische Flügelbiegung (`gvtB1`), Gemessen: 1. Flügeltorsion (`gvtT1`), Gemessen: Seitenleitwerk quer (`gvtFin`), Gemessen: Höhenleitwerk auf und ab (`gvtHT`)

**Quelle:** [101] Wright, J, Kap. 25

**Im Code:** `vib.js · calibrate, vibAnalysis`

### Torsionsnachgiebigkeit (Report 45)

```
F = ∫ θ·c² ds ≤ 200/V_D² (V_D in mph, F in rad·ft²/lb) → SI: 0,8347/V_D² rad·m²/N
```

nur Orientierung: gilt für V_D < 260 kn ohne T-Leitwerk und ohne große Außenmassen

**Stellgrößen:** Nasenbeplankung (Torsionsnase) (`matSkin`), Nasenbeplankung (`wLE`), Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [11] CAA/FAA (1955); [7] ASTM F3093/F3093M-21, 4.4

**Im Code:** `vib.js · wingTorsionFactor`

### Resonanz mit dem Propeller

```
Anregung mit 1 × und B × Drehzahl; kritisch, wenn f_Eigen/k innerhalb ±12 % der Reisedrehzahl liegt
```

**Stellgrößen:** Blattzahl (`propBlades`), Motor-Drehzahlkonstante Kv (`motKv`), Zellen in Reihe (`nCells`)

**Quelle:** [101] Wright, J, Kap. 1

**Im Code:** `aeroel.js · resonance`

### Wirbelflattern des Propellers am Seitenleitwerk

```
Querströmung in der Scheibe w = V·(ψ, −θ) − (v̇, −u̇),  Drehgeschwindigkeit Ω_b = (θ̇, ψ̇);
F = ½·I_Bt·w + ½·s·I_Bar·Ω_b + T·(ψ, −θ),   M = ½·s·I_Atr·w + ½·I_Aarr·Ω_b,   M_Kreisel = s·J_X·Ω·(−ψ̇, θ̇);
I_Bt = ∫∂F′/∂U_t dr,  I_Bar = ∫r·∂F′/∂U_a dr,  I_Atr = ∫r·∂T′/∂U_t dr,  I_Aarr = ∫r²·∂T′/∂U_a dr;
q̈ + (2ζω − D_a − G)·q̇ + (ω² − K_a)·q = 0  in den Eigenformen von Seitenleitwerk (ψ = θ_S·cos Λ − w′·sin Λ, v = w + f·ψ + Δz·w′) und Träger (θ, u, Halbmodell ÷ √2)
```

Starre Propellerscheibe an der Seitenleitwerksspitze; ψ Gieren, θ Nicken der Propellerachse, v und u Querverschiebung und Hub der Nabe, s Drehsinn, f Abstand der Nabe vor der elastischen Achse. F′ = dQ′/r ist die Umfangskraft, T′ der Schub je Meter Radius aller Blätter; die Ableitungen kommen aus den Blattelementen im Impulsgleichgewicht und sind über den Umlauf gemittelt (quasistationär). Probe: ½·V·I_Bt ist die Normalkraft-Ableitung des Propellers. Kreiselträgheit J_X aus Blättern (Masse ∝ D^2,5, J = 0,2·m·R²) und Motorglocke. Eigenwerte über der Fahrt bei Vollgasdrehzahl; instabil, sobald eine Dämpfung negativ wird. Erwartungsgemäß wird der rückwärts umlaufende Wirbel instabil, früher bei weicher, in Nicken und Gieren gleich steifer Lagerung, später mit mehr Dämpfung und ungleichen Steifigkeiten (Reed 1967). Luftkräfte der Leitwerksflächen sind nicht enthalten.

**Stellgrößen:** Motoranordnung (`motorPos`), Propellerdurchmesser (`propD`), Steigung (`propPitch`), Blattzahl (`propBlades`), Streckung Seitenleitwerk (`arV`), Seitenleitwerksvolumen (`vV`), Leitwerksträger Durchmesser (`boomD`), Leitwerksträger (`boomLin`), Höchstgeschwindigkeit (SORA) (`vmax`)

**Quelle:** [79] Reed, W; [41] Houbolt, J; [80] Ribner, H; [12] Čečrdle, J

**Im Code:** `vib.js · whirlDerivs, whirlModel, whirlMatrix, whirlCase`

## Solarenergie und Wetter

### Sonnenstand

```
sin h = sin φ·sin δ + cos φ·cos δ·cos ω,  δ = 23,45°·sin(360°·(284 + n)/365) (Cooper);
Zeitgleichung E = 9,87·sin 2B − 7,53·cos B − 1,5·sin B (min), B = 360°·(n − 81)/364
```

**Stellgrößen:** Breite (`lat`), Länge (`lon`), Auslegungstag (`date`), Zeitzone (`tz`)

**Quelle:** [23] Duffie, J, Kap. 1.5, 1.6

**Im Code:** `sim.js · sunDay, sinElev`

### Klarhimmel

```
DNI = A·e^(−B·m·τ_h),  m = 35/√(1224·sin²h + 1),  τ_h = (1 − h_NN/44 308 m)^5,257,  DHI = C·DNI
```

A, B, C monatsweise nach ASHRAE; GHI = DNI·(sin h + C)

**Stellgrößen:** Geländehöhe über NN (`alt`), Einstrahlung relativ zu klarem Himmel (`sky`)

**Quelle:** [6] ASHRAE (1985); [53] Kreith, F., Kreider, J; [55] Leutenegger, S., Jabas, M., Siegwart, R

**Im Code:** `sim.js · clearSky, sunDay`

### Einstrahlung auf den gewölbten Flügel

```
G_Zellen = DNI·F_b(h) + DHI·F_d + GHI·ρ_Boden·F_g;  F_b über Kurs, Lage und Wölbung gemittelt, Einfallswinkel-Faktor IAM = 1 − b₀·(1/cos θ − 1), b₀ = 0,05;
Kursmittel je Zellreihe geschlossen: cos θ·IAM = max(0, (1+b₀)·cos θ − b₀), cos θ = A·cos(ψ − ψ₀) + B  →  ⟨max(0, α·cos φ + β)⟩ = (β·arccos(−β/α) + √(α² − β²))/π für |β| < α, sonst max(0, β)
```

A = cos h·√(n_x² + n_y²), B = sin h·n_z mit der Flächennormalen n der Zellreihe im Körpersystem, α = (1+b₀)·A, β = (1+b₀)·B − b₀. Bei Strings in Tiefenrichtung zählt je Kurs die schwächste Zellreihe, dort wird über 36 Kurse gemittelt. Ebene Module: je Facette eine Normale (Neigung der Modulsehne).

**Stellgrößen:** Einstrahlungsmodell (`solarGeom`), Biegung je Zelle höchstens (`cellBend`), Zulässige Randdehnung der Zelle (`cellStrain`), Einbau der Module (`cellMount`), V-Form der Außenflügel (`dihedral`), Bodenreflexion (Albedo) (`albedo`)

**Quelle:** [23] Duffie, J, Kap. 5; [68] Noth, A, Kap. 4; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `sim.js · cellPanels, geomFactors`

### Belegung mit ganzen Zellen in rechteckigen Modulen

```
Modul N Zellen lang, M tief, Rand e, Zellfuge g:  L_M = N·s + (N−1)·g + 2e,  D_M = M·s + (M−1)·g + 2e;
über die Modullänge gemeinsames Zellband (Modul um φ gedreht, |φ| ≤ 10°):  W = min_y(x_h(y) − y·tan φ) − max_y(x_v(y) − y·tan φ);
Modulreihen m = ⌊(L_B·cos φ + g_M)/(D_M + g_M)⌋ (L_B Bogenlänge über W, g_M Modulfuge);  je Stelle die Länge N mit den meisten Zellen je Meter Spannweite: N·m·M/(L_M + g_M);
gedrehtes Modul (starres Rechteck, |φ| > 0): in Spannweitenrichtung L_F = L_M·cos φ + (m·D_M + (m − 1)·g_M)·|sin φ| breit, Band über L_F geprüft, Dichte N·m·M/(L_F + g_M);
A_Zellen = Σ N·M·m·A_Zelle,  A_Modul = Σ m·L_M·D_M (Einzelzellen: Σ n·(s + g)²);
pseudoquadratisch (Seite s, Ingot-Radius R, h = s/2, x₀ = √(R² − h²)): A = 4·(h·x₀ + F(h) − F(x₀)),  F(x) = ½·(x·√(R² − x²) + R²·arcsin(x/R))
```

Nur ganze quadratische Zellen in geraden, laminierten Modulen. Vorgabe wie AtlantikSolar (ETH): SunPower E60 mit 125 mm Kante, zwei Zellreihen über die ganze Spannweite, Teilflächen mit 12 und 20 Zellen; das Kalibriermodul war 125 × 750 mm groß (Streifen aus 6 Zellen). Rand und Fuge der Module sind Annahmen (Vorgabe 2 und 3 mm) und an die eigenen Module anzupassen. Ein Modul überquert keine Flügelteilung, keinen Knick der Grundform (dort beginnen Zuspitzung, V-Form und Verwindung; Sperre so breit wie die Modulfuge) und keine Ruderachse; Ruder tragen mit Freigabe eigene Module hinter der Achse. Gedreht wird ein Modul nur, wenn dadurch mehr Modulreihen passen; bei gleich vielen Reihen gilt die kleinste Drehung (meist keine). Das Zellband jeder Station folgt aus der Biegung der einzelnen Zelle (nächster Eintrag). Einzelzellen sind der Sonderfall N = M = 1, e = 0, ungedreht. Frei eingegebene Fläche: als zu groß gemeldet, wenn ganze Module weniger belegen können. Probe: C60/E60 mit 125 mm und 160 mm Durchmesser ergibt 153,3 cm²; Band 0,3 m tief, 0,87 m frei: 12 Einzelzellen bzw. 2 Streifen zu 6 Zellen.

**Stellgrößen:** Zellbelegung (`solarMode`), Zelle (`cellType`), Modulformat (`modType`), Zellen je Modul in Spannweitenrichtung höchstens (`modCells`), Zellen je Modul mindestens (`modMin`), Zellen je Modul in Flugrichtung (`modRows`), Modulrand je Seite (`modEdge`), Abstand zwischen Modulen (`modGap`), Kantenlänge der Zelle (`cellA`), Ingot-Durchmesser (`cellD`), Zellabstand (`cellGap`), Freiraum an der Wurzel (`cellRootGap`), Freiraum an der Spitze (`cellTipGap`), Freiraum an der Außenteilung (`cellJointGap`), Zellen auch auf Quer- und Höhenruder (`cellsOnCtrl`), Zellen auf dem Flügel (gesamt) (`nCellsWing`), Querruder Tiefe (`ailCf`), Höhenruder Tiefe (`elevCf`)

**Quelle:** [89] SunPower Corporation (2010); [70] Oettershagen, P; [71] Oettershagen, P., Melzer, A., Mantel, T., Rudin, K., Stastny, T., Wawrzacz, B., Hinzmann, T., Leutenegger, S., Alexis, K., Siegwart, R; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `solar.js · solarLayout, packModules, modRowsOf, modSpec, cellSpec`

### Biegung der Zellen auf der Profiloberseite

```
Stich je Zelle: f = max Abstand der Kontur von der Sehne zwischen Zellanfang und -ende,  f/l ≤ β (Vorgabe 10 %);
örtliche Randdehnung: ε = κ_örtlich·t/2 ≤ ε_zul,  κ_örtlich = größte Krümmung der Kontur über die Zelle (Kreis durch die Punkte i − 2, i, i + 2 der Splinetabelle);
gleichwertiger Biegeradius ρ = l²/(8f);  bei f = β·l: ρ = l/(8β),  ε = 4·β·t/l;
Zellband: größter zusammenhängender Bereich zulässiger Zellanfänge auf der Oberseite (je Profil und örtlicher Tiefe c, λ = l/c; Anfänge im Raster λ/25, Grenzen an Stich und Dehnung durch Halbieren genau, der letzte Anfang genau an der Eingabegrenze);
Modulrand e (Laminat ohne Zelle) über das Zellband hinaus: vorn, wo Stich oder Dehnung begrenzen, hinten zusätzlich an der Eingabegrenze; nie über eine Ruderachse
```

Die Zelle wird beim Laminieren auf die gewölbte Oberseite gebogen. β begrenzt die Biegung der ganzen Zelle (Stich bezogen auf die Länge), ε_zul die örtliche Biegung: 0,10 % entspricht 136 MPa bei E = 130 GPa, der Zugspannung, die 95 % der geprüften Siliziumzellen aushalten (Rion u. a. 2009). Bei 165 µm Dicke heißt das ρ ≥ 83 mm; 10 % Stich bei 125 mm Länge heißt ρ ≥ 156 mm und ε = 0,05 %. Kontur der Oberseite als natürlicher kubischer Spline in Parameterform (krümmungsstetig), 801 Stützstellen. Vorn begrenzt meist die Dehnung an der Profilnase, hinten die Eingabe oder die Ruderachse; bei kleinen Tiefen und stark gewölbten Profilen passt keine Zelle mehr. Die Krümmung zählt örtlich, als größter Wert über die Zelle: das frühere Mittel über ein Zwölftel der Zelllänge (rund 1 cm) unterschätzte die Dehnung an der Nase, wo die Krümmung schnell abfällt, um bis zu 13 %. Die Krümmung der Tabelle hat die Unsicherheit der Profilkontur aus 33 Punkten (etwa ±15 %). Der Modulrand trägt keine Zelle und darf darum über das Zellband ragen, wo Biegung, Dehnung oder das späteste Zellende begrenzen; Module auf Rudern nicht.

**Stellgrößen:** Biegung je Zelle höchstens (`cellBend`), Zulässige Randdehnung der Zelle (`cellStrain`), Zelldicke (`cellThk`), Zellen frühestens ab Tiefe (`cellX0`), Zellen spätestens bis Tiefe (`cellX1`), Profil (`airfoil`), Zellen auch auf Quer- und Höhenruder (`cellsOnCtrl`), Querruder Tiefe (`ailCf`)

**Quelle:** [81] Rion, J., Leterrier, Y., Månson, J.-A; [89] SunPower Corporation (2010); [15] de Boor, C

**Im Code:** `solar.js · bendScan, cellBand, foilUpper`

### Ebene Module (Facetten) auf der Profiloberseite

```
Modul als gerade Sehne zwischen Vorder- und Hinterkante auf der Kontur:  δ = max Abstand der Kontur von der Sehne ≤ δ_zul·c;
bei gleichmäßiger Krümmung κ und Modultiefe l: δ = κ·l²/8, Knick an jeder Kante ≈ κ·l/2 = 4·δ/l;
Neigung der Facette gegen die Profilsehne θ = arctan((y_h − y_v)/(x_h − x_v)), Einstrahlung je Facette mit ihrer Normalen
```

Ein ebenes Modul wird nicht gebogen, also gibt es keine Dehnungsgrenze; dafür ändert es das Profil. Zulässig ist jede Lage, in der die Kontur höchstens δ_zul·c über der Modulfläche liegt; das Band je Station ist der größte zusammenhängende Bereich solcher Lagen (jede Modullage darin ist zulässig; Grenzen an der Abweichung zwischen den Rasterpunkten genau bestimmt, hinten bis an die Eingabegrenze), Modulreihen wie bei gebogenen Modulen. Für Polaren und Einstrahlung gilt das Facettenprofil bei der häufigsten Zahl von Modulreihen, Lage und Tiefe nach Zellen gemittelt; φ ist der Anteil der Flügelfläche, über dem Module liegen. AtlantikSolar rechnet im ausführlichen Solarmodell ebenfalls mit ebenen Teilflächen fester Neigung (Tab. 5.1: −0,5° und 9,4°). Das Höhenleitwerk bekommt dieselbe Lagegrenze, seine Polaren bleiben unverändert.

**Stellgrößen:** Einbau der Module (`cellMount`), Ebenes Modul: größte Abweichung von der Kontur (`facetDev`), Modulformat (`modType`), Zellen je Modul in Flugrichtung (`modRows`), Modulrand je Seite (`modEdge`), Abstand zwischen Modulen (`modGap`), Zellen frühestens ab Tiefe (`cellX0`), Zellen spätestens bis Tiefe (`cellX1`), Profil (`airfoil`)

**Quelle:** [69] Oettershagen, P, Kap. 5, Tab. 5.1; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `solar.js · flatScan, cellBand, facetGeom, solarLayout; sim.js · solarGeometry`

### Schatten auf den Zellen

```
Sonne s = (−cos h·cos ψ, cos h·sin ψ, sin h) (Körperachsen, ψ gegen die Flugrichtung, 16 Kurse);
Schatten eines Punkts auf der Zellebene z₀: P′ = P − s·(P_z − z₀)/s_z;  Anteil je Zelle f_k = Σ_Werfer w·A(Schatten ∩ Zelle)/A_Zelle;
mit Bypassdiode je Zelle: Verlust = Σ f_k·A_k/Σ A_k,  ohne: Verlust = max f_k  (je Strang);
F_b,Schatten(h) = F_b(h)·(1 − S(h)),  S über alle Kurse gemittelt
```

Schattenwerfer: Seitenleitwerk(e) als ebene Vierecke, Motorgondel als Quader (konvexe Hülle der Projektion), Pylon, Propellerscheibe mit dem Gewicht w = σ = B·∫c dr/(πR²) (sie deckt im Mittel die Blattfläche). Nur der Teil über der Zellebene wirft Schatten; Schnitt mit den Zellrechtecken nach Sutherland–Hodgman. Stränge: je Flügelhälfte einer, Höhenleitwerk einer (Zellen von außen nach innen belegt, weg vom Seitenleitwerk). Ohne Bypassdioden begrenzt die am stärksten verschattete Zelle den Strom des Strangs; der Schatten nimmt nur die Direktstrahlung, die diffuse Strahlung bleibt. Höhenleitwerkszellen diffus 97 % (Seitenleitwerk verdeckt einen Teil des Himmels).

**Stellgrößen:** Verschattete Zellen (`bypass`), Zellen auf dem Höhenleitwerk (`htSolar`), Leitwerksform (`tailType`), Motoranordnung (`motorPos`), Rumpfform (`fusType`), Propellerdurchmesser (`propD`), Zellen auch auf Quer- und Höhenruder (`cellsOnCtrl`)

**Quelle:** [76] Quaschning, V., Hanitsch, R; [23] Duffie, J, Kap. 1.9, 2.15

**Im Code:** `shade.js · shadeCasters, shadowOn, shadeFactors; core.js · buildCase`

### Solarleistung

```
P = G·A·η_Zelle·η_MPPT·(1 − Laminat)(1 − Leitung)(1 − Schmutz)·(1 − c_T·(T_Zelle − 25 °C)),  T_Zelle = T_Luft + k·G
```

Vorgabe wie die Module von AtlantikSolar (SunPower E60, Folienfront, Kevlarträger): η = 23,7 % am fertigen Modul gemessen (Laminatverlust darin enthalten, also 0), 590 g/m² Modul, c_T = 0,3 %/K (E60-Datenblatt), k = 0,012 K/(W/m²) aus den im Flug gemessenen höchstens rund 12 K über der Luft; MPPT 97 %.

**Stellgrößen:** Zellbelegung (`solarMode`), Zelle (`cellType`), Zellfläche Flügel (`solarArea`), Zellwirkungsgrad (`cellEff`), MPPT-Wirkungsgrad (`mpptEff`), Verlust Laminat/Folie (`laminateLoss`), Verlust Leitungen, Fehlanpassung (`wiringLoss`), Verschmutzung (`soiling`), Temperaturkoeffizient (`tempCoef`), Zellerwärmung (`cellHeat`)

**Quelle:** [23] Duffie, J, Kap. 23; [70] Oettershagen, P; [69] Oettershagen, P, Tab. 4.1, Kap. 5.3

**Im Code:** `sim.js · solarPowerAt, daySeries`

### Diffusanteil aus dem Klarheitsindex

```
k_d = 1 − 0,09k_t (k_t ≤ 0,22); 0,9511 − 0,1604k_t + 4,388k_t² − 16,638k_t³ + 12,336k_t⁴ (≤ 0,8); 0,165
```

**Stellgrößen:** Wetterdaten für die Jahresstatistik (`weather`)

**Quelle:** [26] Erbs, D

**Im Code:** `sim.js · erbs`

### Wettergenerator

```
Tagesklarheit k_t aus der Verteilung nach Bendt (Monatsmittel), Tagesgang aus dem Klarhimmel
```

**Stellgrößen:** Wetterdaten für die Jahresstatistik (`weather`), Simulierte Jahre (Generator) (`genYears`), Startwert Zufall (`genSeed`)

**Quelle:** [10] Bendt, P., Collares-Pereira, M., Rabl, A; [42] Huld, T., Müller, R., Gambardella, A

**Im Code:** `sim.js · bendt, genWeather`

### Wetterdaten

```
typisches meteorologisches Jahr (GHI, DHI, Temperatur, Wind) aus PVGIS
```

**Stellgrößen:** Wetterdaten für die Jahresstatistik (`weather`)

**Quelle:** [42] Huld, T., Müller, R., Gambardella, A

**Im Code:** `sim.js · envWeather`

## Akku und Energiehaushalt

### Nutzbare Akkuenergie

```
E = m_A·e_spez·SoH·k_T,  k_T = 1 − c_T·max(0, 20 °C − T_Akku);
wahlweise aus Zellen: E_nenn = m_A·e_spez = n_s·n_p·Q_Z·U_Z,  m_A = n_s·n_p·m_Z + m_Pack
```

Aus Zellen (n_p > 0): Masse und Energiedichte des Packs folgen aus Zellladung, Zellmasse und dem Rest des Packs (Halter, BMS, Verbinder); sonst Masse und Energiedichte des ganzen Packs als Eingabe.

**Stellgrößen:** Akkumasse (`mBatt`), Energiedichte (Pack) (`battSpec`), Akku aus Zellen: Zellen parallel (`battNP`), Zellladung (`battCellAh`), Zellmasse (`battCellG`), Halter, BMS und Verbinder (`battPackG`), Alterung (Restkapazität) (`battHealth`), Kapazitätsverlust unter 20 °C (`battTempCoef`), Akku wärmer als Umgebung (`battHeat`)

**Quelle:** [68] Noth, A, Kap. 3; [70] Oettershagen, P

**Im Code:** `core.js · battFromCells, buildCase`

### Bordleistung am Akku

```
P_Bord = Σ_Zeitplan (p₀ + (p − p₀)·d)/η_Bus + P_Regler,0
```

Je Gerät Last p mit Einschaltdauer d und Grundlast p₀, die auch in der Aus-Zeit anliegt (Leerlauf des Rechners). Die Geräte hängen über Spannungswandler am Akku (η_Bus); der Leerlauf des Motorreglers läuft dauernd und zählt zu „immer“. Stände bis Version 8 rechnen ohne beides (η_Bus 100 %, P_Regler,0 = 0).

**Stellgrößen:** Wirkungsgrad der Spannungswandler (Bordnetz) (`etaBus`), Leerlauf Motorregler (`pEscIdle`)

**Quelle:** [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `core.js · compMeanP, buildCase`

### Energiebilanz

```
Überschuss: E += min(P_Lade,max, (P_S − P_V)·η_L)·Δt;  Fehlbetrag: E −= (P_V − P_S)/η_E·Δt;  Ladebegrenzung über 90 % exponentiell auf 4,6 %
```

**Stellgrößen:** Ladewirkungsgrad (`etaCharge`), Entladewirkungsgrad (`etaDischarge`), Max. Laderate (`chargeC`), Nicht unter 0 °C laden (`noColdCharge`)

**Quelle:** [70] Oettershagen, P; [55] Leutenegger, S., Jabas, M., Siegwart, R

**Im Code:** `sim.js · stepE, chargeLimit`

### Excess Time und Charge Margin

```
Start im Leistungsgleichgewicht mit leerem Akku; t_exc = E(zweites Gleichgewicht)·η_E/P_V;  Charge Margin = Zeit mit vollem Akku
```

**Stellgrößen:** Akkumasse (`mBatt`), Zellfläche Flügel (`solarArea`), Auslegungstag (`date`), Breite (`lat`)

**Quelle:** [70] Oettershagen, P; [55] Leutenegger, S., Jabas, M., Siegwart, R

**Im Code:** `sim.js · periodic`

### Ruhespannung über dem Ladezustand

```
U₀,Zelle(z) aus der Kennlinie (10-%-Stützstellen, linear); Li-Ionen 3,31 … 4,18 V; LiFePO₄ bei Nennspannung ≤ 3,4 V
```

**Stellgrößen:** Zellspannung (Mittel) (`cellV`), Zellen in Reihe (`nCells`)

**Quelle:** [3] Analog Devices (Maxim Integrated); [22] Drypower IFR18650 E1600, Ruhespannungskennlinie (übernommen in Zephyr RTOS, dt-bindings/battery).

**Im Code:** `batt.js · cellOCV`

### Innenwiderstand über dem Ladezustand

```
R(z) = (R·Q)·n_s/Q_Pack·g(z),  g = (R_s + R_TS + R_TL)(z)/(…)(0,5) mit R_s = 0,1562e^(−24,37z) + 0,07446, R_TS = 0,3208e^(−29,14z) + 0,04669, R_TL = 6,603e^(−155,2z) + 0,04984
```

**Stellgrößen:** Spezifischer Innenwiderstand (`battRAh`), Zellen in Reihe (`nCells`), Zellspannung (Mittel) (`cellV`), Akkumasse (`mBatt`), Energiedichte (Pack) (`battSpec`), Akku aus Zellen: Zellen parallel (`battNP`), Zellladung (`battCellAh`)

**Quelle:** [13] Chen, M., Rincón-Mora, G

**Im Code:** `batt.js · rShape, battPack`

### Klemmenspannung unter Last

```
U = (U₀ + √(U₀² − 4R·P))/2,  I = P/U,  P_max = U₀²/(4R);  Abschaltung Li-Ionen 3,0 V, LiFePO₄ 2,5 V je Zelle
```

P Leistung an den Klemmen: Antrieb, Bordsysteme und Nutzlast; die Verluste I²R stecken in der Formel. Im Tagesverlauf P aus der Änderung des Ladezustands (Entladen −dE/dt·η_E, Laden −dE/dt).

**Stellgrößen:** Spezifischer Innenwiderstand (`battRAh`), Reserve bei Landung (`reserve`), Zellen in Reihe (`nCells`)

**Quelle:** [13] Chen, M., Rincón-Mora, G

**Im Code:** `batt.js · battAt, climbAtSoc`

### Energie in der Höhe

```
Überschuss, den der Akku nicht aufnimmt: dh/dt = P_Rest·η_Antrieb/(m·g) bis h_max;  Fehlbetrag: Gleiten ersetzt die Antriebsleistung, höchstens P_Antrieb(h), den Rest (Bordsysteme, Nutzlast) liefert der Akku;
P_Antrieb(h) ∝ e^(h/(2H)), H = R_L·T/g
```

**Stellgrößen:** Energie in der Höhe speichern bis (`hStore`), Flughöhe über Grund (`hAGL`)

**Quelle:** [32] Gao, X.-Z., Hou, Z.-X., Guo, Z., Liu, J.-X., Chen, X.-Q; [50] Klesh, A

**Im Code:** `sim.js · stepEH`

## Einsatz, Sensorik und Turbulenz

### Bildstreifen und Bodenauflösung

```
Streifen = 2h·tan(HFOV/2),  GSD = Streifen/N_x
```

**Stellgrößen:** Flughöhe über Grund (`hAGL`), Wärmebild Bildwinkel horizontal (`irHFOV`), Wärmebild Pixel horizontal (`irRes`), RGB Bildwinkel horizontal (`rgbHFOV`), RGB Pixel horizontal (`rgbRes`)

**Quelle:** [52] Kraus, K

**Im Code:** `ext.js · footprint`

### Flächenleistung

```
A/t = Streifen·(1 − Überlappung)·V·k_Bahn·k_Wind,  k_Bahn = L/(L + π·max(R_Kurve, Streifen/2)),
k_Wind = ½(1 − r²) + ½√(1 − r²), r = w/V, über die Windverteilung gemittelt
```

Mäander: Hin- und Rückflug längs zum Wind, Vorhaltewinkel quer; Wende als Halbkreis

**Stellgrößen:** Seitliche Überlappung (`overlap`), Länge der Suchbahnen (`legKm`), Querneigung im Kurvenflug (`bank`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [25] Eigene Herleitung im Rechner aus Geometrie bzw; [57] Manwell, J, Kap. 2

**Im Code:** `ext.js · missionPerf`

### Wind in Flughöhe

```
u(h) = u₁₀·(h/10 m)^α (Hellmann),  Weibull-Verteilung mit c = ū/Γ(1 + 1/k)
```

**Stellgrößen:** Mittlerer Wind in 10 m (`wind10`), Hellmann-Exponent (`hellmann`), Weibull-Formfaktor (`weibullK`), Flughöhe über Grund (`hAGL`)

**Quelle:** [57] Manwell, J, Kap. 2

**Im Code:** `ext.js · windAtAlt, windStats`

### Brand-Erkennung (Mischpixel)

```
f_min = (L(T_B + ΔT) − L(T_B))/(L(T_F) − L(T_B)),  A_min = f_min·GSD²;  L Bandstrahldichte 8–14 µm nach Planck
```

**Stellgrößen:** Brandtemperatur (`fireT`), Hintergrund (`bgT`), Erkennungsschwelle über Hintergrund (`clutterDT`), Wärmebild NETD (`irNETD`), Wärmebild Bildwinkel horizontal (`irHFOV`), Wärmebild Pixel horizontal (`irRes`), Flughöhe über Grund (`hAGL`)

**Quelle:** [18] Dozier, J

**Im Code:** `ext.js · fireDetection`

### Funkhorizont

```
d = 4,12·(√h₁ + √h₂) km (h in m, Erdradius-Faktor 4/3)
```

**Stellgrößen:** Flughöhe über Grund (`hAGL`)

**Quelle:** [46] ITU-R P.834-9 (2017)

**Im Code:** `ext.js · missionPerf`

### Dryden-Turbulenz (niedrige Höhe)

```
L_w = h, L_u = L_v = h/(0,177 + 0,000823h)^1,2 (h in ft);  σ_w = 0,1·W₂₀, σ_u = σ_v = σ_w/(0,177 + 0,000823h)^0,4
```

W₂₀: leicht 15 kn, mittel 30 kn, stark 45 kn

**Stellgrößen:** Turbulenz (MIL-F-8785C) (`turbLevel`), Flughöhe über Grund (`hAGL`), Mittlerer Wind in 10 m (`wind10`)

**Quelle:** [62] MIL-F-8785C (1980), 3.7; [63] MIL-HDBK-1797 (1997)

**Im Code:** `turb.js · drydenParams`

### Formfilter der Böen

```
H_u = σ_u√(2L_u/(πV))/(1 + L_u s/V);  H_w = σ_w√(L_w/(πV))(1 + √3 L_w s/V)/(1 + L_w s/V)²;
H_p = σ_w√(0,8/V)(π/4b)^(1/6)/(L_w^(1/3)(1 + 4bs/(πV)));  q_g = −(s/V)/(1 + 4bs/(πV))·w_g, r_g = (s/V)/(1 + 3bs/(πV))·v_g
```

**Stellgrößen:** Turbulenz (MIL-F-8785C) (`turbLevel`), Reisegeschwindigkeit (wahre Fahrt) (`v`), Spannweite (`span`)

**Quelle:** [62] MIL-F-8785C (1980), 3.7; [63] MIL-HDBK-1797 (1997)

**Im Code:** `turb.js · turbResponse`

### Antwort an der Kamera

```
Y(jω) = C(jωI − A)⁻¹B·g(jω),  g = [u_g, w_g, q_g, ẇ_g], ẇ_g = jω·w_g;  σ_y² = ∫_{ω_AP}^∞ Σ|Y_k|² dω;  a_Kamera = a_S + ω̇ × r
```

Die Luftkräfte hängen von w − w_g, ẇ − ẇ_g (Abwindverzug) und q − q_g ab. Mit q_g ≈ −ẇ_g/V sieht das Leitwerk die eingefrorene Böe (1 − dε/dα)·w_g(t − l_H/V)/V.

**Stellgrößen:** Bandbreite des Autopiloten (`apBand`), Turbulenz (MIL-F-8785C) (`turbLevel`)

**Quelle:** [27] Etkin, B, Kap. 13; [101] Wright, J, Kap. 14; [65] Nelson, R, Kap. 6; [63] MIL-HDBK-1797 (1997)

**Im Code:** `turb.js · turbResponse`

### Bewegungsunschärfe

```
Δ = ω·t/IFOV,  IFOV = HFOV/N_x;  Vorwärtsflug Δ = V·t/GSD;  Wärmebild: t = thermische Zeitkonstante
```

**Stellgrößen:** Wärmebild Zeitkonstante (`irTau`), RGB Belichtungszeit (`rgbExp`), Wärmebild Bildwinkel horizontal (`irHFOV`), Wärmebild Pixel horizontal (`irRes`), Flughöhe über Grund (`hAGL`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [40] Holst, G; [52] Kraus, K

**Im Code:** `turb.js · imageStability`

## Betriebsrisiko (SORA)

### Bodenrisiko (GRC)

```
iGRC aus Bevölkerungsdichte und Spannweite/Geschwindigkeit (Tab. 2); fGRC = iGRC + M1(A) + M1(B) + M1(C) + M2
```

**Stellgrößen:** Bevölkerungsdichte im Betriebsgebiet (`density`), Spannweite (`span`), Höchstgeschwindigkeit (SORA) (`vmax`), M1(A) Abschirmung (`m1a`), M1(B) Betriebliche Beschränkungen (`m1b`), M1(C) Bodenbeobachtung (`m1c`), M2 Fallschirm (`m2`)

**Quelle:** [47] JARUS (2024), Main Body Tab. 2, 5

**Im Code:** `ext.js · sora`

### Luftrisiko und SAIL

```
ARC aus der Begegnungsklasse (AEC), strategische Minderung; SAIL aus fGRC und Rest-ARC (Tab. 7)
```

**Stellgrößen:** Luftraum (Begegnungsklasse AEC) (`aec`), Strategische Luftrisiko-Minderung (`arcStrat`)

**Quelle:** [47] JARUS (2024), Main Body Tab. 7, Annex C

**Im Code:** `ext.js · sora`

## Anforderungen und Entwurfsvorschläge

### Stand einer Anforderung

```
zwei Grenzen: m = min(x − x_min, x_max − x)/(x_max − x_min);  eine Grenze: m = (x − x_min)/|x_min| bzw. (x_max − x)/|x_max|;
verletzt bei m < 0, knapp bei 0 ≤ m < m_knapp, sonst erfüllt
```

m_knapp ist die Knapp-Schwelle (Standard 5 %). Ganzzahlige Größen (SAIL, Bodenrisikoklasse, Zellzahl) sind knapp, wenn sie genau auf der Grenze liegen. Aufwendige Größen (Flattern aller Fälle) rechnet die Seite nach jeder Änderung im Hintergrund nach.

**Quelle:** [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `ui-req.js · rangeState`

### Bedingungen und Vergleich zweier Entwürfe

```
V = Σ_k [max(0, x_min,k − x_k)/s(x_min,k) + max(0, x_k − x_max,k)/s(x_max,k)] + Σ_j V_j,  s(b) = max(|b|, s_k);  zulässig heißt V = 0;
a schlägt b: beide zulässig und f(a) ≤ f(b), oder nur a zulässig, oder beide unzulässig und V(a) ≤ V(b)
```

f ist das Ziel als Größe, die kleiner werden soll (bei „möglichst groß“ mit umgekehrtem Vorzeichen). s_k ist die typische Größe der Kenngröße (z. B. 1 h für die Excess Time, 10 W für die Leistungsreserve): Liegt eine Grenze bei null (Excess Time ≥ 0 h), wächst die Verletzung so weiter mit dem Abstand, statt bei 100 % stehen zu bleiben. Reicht die Solarleistung nie für den Verbrauch, zählt für die Suche bei der Excess Time zusätzlich der Abstand der besten Stunde zum Gleichgewicht: −24 h − 24 h·(1 − max P_Solar/P_Verbrauch). V_j sind die Grundbedingungen als bezogene Abstände: Abflugmasse höchstens die zulässige, Reise mindestens 1,25 × Mindestfahrt, Stabilitätsmaß mindestens 3 % MAC, gewünschte Zellen passen, Einsatz am Auslegungstag gelingt, Flügel flatterfrei bis 1,2 × V_D, baubar (Bauraum und Freigang), Ruder reichen mit Reserve, Reynoldszahl an der Spitze mindestens die Vorgabe; wahlweise die geforderte Excess Time. Mit „Abstand halten“ werden die Grenzen um die Knapp-Schwelle verschärft.

**Stellgrößen:** Zulässige Abflugmasse (`mtomLimit`), Geforderte Excess Time (`tExcReq`)

**Quelle:** [16] Deb, K

**Im Code:** `kenn.js · DESIGN_CHECKS; opt.js · optEvalVals, optBetter`

### Suche: Differential Evolution (JADE)

```
v = x_i + F·(x_pbest − x_i) + F·(x_r1 − x_r2);  u_j = v_j für Zufall < CR oder j = j_rand, sonst x_i,j;
F ~ Cauchy(μ_F; 0,1), CR ~ N(μ_CR; 0,1);  μ_CR ← 0,9·μ_CR + 0,1·mittel(S_CR),  μ_F ← 0,9·μ_F + 0,1·ΣS_F²/ΣS_F
```

Alle freien Größen auf [0, 1] skaliert; ganzzahlige und Auswahlgrößen werden beim Entschlüsseln gerundet, Zahlengrößen auf das Raster a + k·Δ um den jetzigen Wert a (so ist der jetzige Entwurf genau darstellbar, auch wenn a nicht auf einem Vielfachen der Schrittweite Δ liegt). x_pbest aus dem besten Fünftel, S_F und S_CR sind die Werte erfolgreicher Kinder. Anfangsbevölkerung: der jetzige Entwurf, beim Weiterrechnen bis zur Hälfte die besten Entwürfe der letzten Suche, 30 % Nachbarn, der Rest als lateinischer Hyperwürfel. Profile liegen nach Wölbung und Dicke geordnet auf der Suchachse. Neustart, wenn die Bevölkerung zusammenfällt (mittlere Streuung unter 0,02) oder der beste Entwurf lange gleich bleibt: die besten 20 % bleiben, der Rest wird neu gewürfelt. Mehrere Läufe (ein Lauf je Prozessorkern, bis acht) rechnen parallel mit eigenem Startwert; höchstens alle 1,5 s ersetzt der beste Entwurf aller Läufe ein zufälliges Mitglied der schlechteren Hälfte in jedem schwächeren Lauf (Inselmodell mit Migration).

**Quelle:** [88] Storn, R., Price, K; [103] Zhang, J., Sanderson, A; [60] McKay, M; [97] Whitley, D., Rana, S., Heckendorn, R; [8] Auger, A., Hansen, N

**Im Code:** `opt.js · optIsland, optRunIslands; ui-opt.js · optMigrate`

### Warum kein zulässiger Entwurf?

```
je Anforderung k über alle vollständig gerechneten Entwürfe:  V_k,min = min V_k;  V_k,min|übrige = min {V_k : Σ_{j≠k} V_j = 0};  Wertebereich [min x_k, max x_k]
```

„Woran hängt es?“ (jetziger Entwurf, vor der Suche) und „Was vom nächstbesten Entwurf aus noch hilft“ (nach einer Suche ohne zulässigen Entwurf): jede Größe einzeln an den unteren und oberen Rand ihres Suchbereichs, Auswahlgrößen bis zu acht Optionen, alles andere bleibt; gemeldet werden die Größen, die die Verletzung am stärksten verringern, getrennt nach freien und nicht freien (festgehalten, Gruppe aus, abgewählt). V_k,min > 0: die Anforderung wurde nie erreicht. V_k,min = 0, aber V_k,min|übrige > 0: einzeln erreichbar, nicht zusammen mit den übrigen. Ist der Wertebereich null breit, hängt die Kenngröße nicht von den freien Größen ab (z. B. SAIL bei festen Angaben zu Bevölkerung und Luftraum).

**Quelle:** [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `opt.js · optDiagAdd, optDiagMerge, optInfluence; ui-opt.js · optRenderDiag, optWhy`

### Feinschliff und Aufräumen

```
(1+1)-ES: x′ = x + s·σ ∘ N(0, I);  Erfolg: s ← s·e^(1/3), sonst s ← s·e^(−1/12)  (Gleichgewicht bei jedem fünften Erfolg);
Koordinatensuche: x_j ± h, h halbieren bis unter das Raster;
Aufräumen: Größe j zurück auf den alten Wert, solange zulässig und Σ Einbuße ≤ max(0,2 % · |f|, 1 % · Gewinn)
```

σ je Größe aus der Streuung des besten Fünftels der Bevölkerung. Danach werden die Auswahlgrößen (Profil, Grundriss, Werkstoffe …) beim besten Entwurf der Reihe nach durchprobiert. Hat der Suchraum (Produkt der Rasterpunkte aller freien Größen) höchstens so viele Entwürfe wie Rechnungen erlaubt sind, rechnet die Suche einfach alle; sonst bricht die Evolutionsstrategie ab, wenn sie nur noch schon gerechnete Entwürfe erzeugt. Rechnung in Stufen: ein Kind, das schon nach dem Rechenfall gegen sein Elternteil verliert, wird nicht weiter gerechnet (Tagesbilanz und Flattern entfallen). Werte am Rand des Suchbereichs werden markiert.

**Quelle:** [78] Rechenberg, I; [51] Kolda, T; [25] Eigene Herleitung im Rechner aus Geometrie bzw

**Im Code:** `opt.js · optIsland, optPolish`

## CATIA-Geometrie und Digital DATCOM

### Geometrie aus der CATIA-Datei (STEP)

```
Flächen (Ebene, Zylinder, Kegel, Drehfläche, B-Spline/NURBS) im (u,v)-Raum innerhalb der äußeren Randkurve abtasten (Löcher gelten als geschlossen);
Schnitt bei y = konst.: Sehne = längster Abstand zweier Punkte der Hülle (Vorderkante, Hinterkante), Einstellwinkel θ = atan((z_VK − z_HK)/(x_HK − x_VK));
Rumpf je Station x: Umriss aus der größten Breite je Höhe, S = ∮, Umfang P, halbe Breite R, Ober- und Unterkante; nur der Körper um die Mittelebene (je Scheibe Δx = 10 mm Punktgruppen in y mit Lücken ≥ 20 mm, es zählen die Gruppen bis 20 mm an y = 0);
Rumpfachse z_A = Median von (z_oben + z_unten)/2 über die Schnitte mit R ≥ 0,98·R_max (größte halbe Breite; ein Buckel oben oder unten macht den Rumpf nicht breiter);
CATIA-Rumpf nur, wenn er unter der Flügelwurzel liegt: über mindestens c_W/2 der Wurzeltiefe c_W, halbe Breite dort > 1 mm; sonst Rumpf samt Träger aus dem Rechner (wie ohne Rumpf in der STEP-Datei);
n Seitenleitwerke: Ersatzleitwerk c_r′ = √n·c_r, c_t′ = √n·c_t, h′ = √n·h, Fuß um (√n − 1)·z_MAC tiefer, z_MAC = h·(1 + 2λ)/(3(1 + λ)), λ = c_t/c_r (Fläche n·S_V, gleiche Streckung, Endleiste der Wurzel fest, MAC in der Höhe der gemessenen Flosse; wie im Rechner-Weg);
Flügel: tan Λ_t/4 = Σ S_i·tan Λ_t/4,i / Σ S_i über die Abschnitte, |Λ_t/4| < 0,05° → 0 (Messrauschen eines geraden Flügels);  SSPNE = gemessene freiliegende Halbspannweite s_e; ohne gemessenen Rumpfanschluss (s_e = b/2) SSPNE = b/2 − R_W, R_W = größte halbe Breite des CATIA-Rumpfes unter der Wurzeltiefe, ohne CATIA-Rumpf d_F/2 des Rechners;
c_lα, c_l,max aus den Polaren des Rechners bei der Reynoldszahl der gemessenen MAC (Flügel, Höhenleitwerk, eine Flosse)
```

*Seitlich getrennte Rumpfteile (Träger eines Doppelträgers) gehen nicht in den DATCOM-Rumpf und nicht in die Rumpfbreite an der Wurzel von Flügel und Höhenleitwerk; das Seitenleitwerk sucht seinen Fuß auf Rumpf und Trägern. Höhenruder wie im Rechner-Weg: SPANFI = max(y_A, s − s_e), Doppelträger SPANFI = 0, SPANFO = s − y_A. Eine geänderte Rolle gilt für alle Körper des Teils, Anbauteile (Staurohr, Ruderhorn, Kufe …) bleiben draußen. Abmessungen der Teile in der Tabelle: Hüllquader einer groben Abtastung (20 mm). DATCOM rechnet C_lr nur für Λ_t/4 ≥ 0 (schon ab −0,001° NDM); das Rauschen der gemessenen Pfeilung (v3 −0,006°, v4 −0,001°) ließ C_lr deshalb fehlen. DATCOM nimmt SSPN − SSPNE als halbe Rumpfbreite am Flügel: mit SSPNE = SSPN wird C_Yβ von Flügel und Rumpf unendlich und jeder Lauf scheitert (STEP-Datei ohne Rumpf: früher 0 von 11 Läufen). Stehen die Rumpfteile auf „nicht für DATCOM“, erkennt der STEP-Leser nur den Leitwerksträger als Rumpf (v3: Rohr ab 7 mm hinter der Hinterkante der Wurzel); er ging früher allein als Rumpf an DATCOM, SSPNE gehörte zu keinem Körper am Flügel (C_nβ doppelt so groß wie die Formel, Spirale Level 2). Kommen Teile aus dem Rechner, stehen seine Hinweise dazu auch hier (Ersatz-Seitenleitwerk mehrerer Flossen, Rumpf und Träger als ein Körper, Doppelträger). Die Profilwerte hingen früher über die Reynoldszahl an den Flügelmaßen des Rechners, die der Fingerabdruck im CATIA-Modus nicht enthält.*

**Quelle:** [44] ISO 10303-21:2016 (Clear text encoding of the exchange structure) und ISO 10303-203 (Configuration controlled 3D design); [73] Piegl, L., Tiller, W, Kap. 2–4

**Im Code:** `step.js · stp…, stpCentralPart, stpBodyBoxes; datcom.js · dcmStepZuordnung, dcmStepAusmessen, dcmStepAchse, dcmGeoStep, dcmSektion`

### Gleichwertiger Trapezflügel für das Komplettflugzeug

```
q = 3·c̄·(b/2)/(2S);  λ = [(2q − 1) − √(4q − 3)]/[2(1 − q)];  c_r = S/[(b/2)(1 + λ)];  t/4-Linie mit gleicher Pfeilung durch den t/4-Punkt der echten MAC
```

gleiche Spannweite b, Fläche S und mittlere Flügeltiefe c̄ wie der echte (geknickte) Flügel

*DATCOM rechnet Abwind, Leitwerksbeiwerte und Dämpfung des Komplettflugzeugs nur mit geradem Trapezflügel (Handbuch Tab. 2, datcom.f M10O12). Seine Methode für Knickflügel (TYPE 3) gilt nur für stark gepfeilte Knickflügel (Beispiel 2: 75°/55°); für unsere Grundrisse liefert sie NaN (Innenflügel ungepfeilt) bzw. C_Lα ≈ 0,7/rad und wird nicht gerechnet.*

**Stellgrößen:** Spannweite (`span`), Flügelfläche (`area`), Grundriss (`planform`), Zuspitzung (Spitze/Wurzel) (`taper`), Anteil Rechteck-Mittelteil (`centerFrac`), Pfeilung der t/4-Linie (`sweep`)

**Quelle:** [99] Williams, J, Tab. 2, Kap. 4.2.2

**Im Code:** `datcom.js · dcmTrapez`

### DATCOM-Eingabe aus der Geometrie

```
FLTCON: Mach = V/a, RNNUB = V/ν (je m, DIM M), α-Tabelle (Rumpfachse) je Entwurf mit höchstens 19 Werten: α₁ = min(−4°, ⌊α₀,F − 3°⌋), α_N = ⌈α₀,F + min(19°, c_a,max/c_lα + 5°)⌉ (mindestens 2°; c_a,max und c_lα je Grad aus den Polaren), Schritte von 1° zwischen −4° und 4° und am Abriss (ganze Grad von α_A + 1° bis α_A + 4°, α_A = α₀,F + c_a,max/c_lα), dazwischen und außen gleichmäßig;
α₀,F = α₀,Profil − i_W − 0,4·ε_V (α₀,Profil nach der Theorie dünner Profile aus der Skelettlinie, i_W Einstellwinkel der Wurzel, ε_V Verwindung);  OPTINS: S, c̄, b der DATCOM-Rechnung (Flügel des Rechners bzw. des CATIA-Modells: S_D, c̄_D, b_D, siehe Bezugsgrößen bei CATIA-Geometrie);  SYNTHS: Schwerpunkt, Flügel- und Leitwerksvorderkanten (Flügel wie gebaut mit Flügelsitz), ALIW = Einstellwinkel der Wurzel, ALIH = Einstellwinkel des Höhenleitwerks belastet (Reiseflug);
BODY ≤ 20 Stationen (S, P, R);  WGPLNF/HTPLNF/VTPLNF (TYPE 1, Seitenleitwerk flächentreu; n_S Seitenleitwerke als eines mit gleicher Streckung: c_W, c_S und Höhe ·√n_S, Wurzel-Endleiste fest, Fuß um (√n_S − 1)·z_MAC tiefer, so dass die MAC in der Höhe einer Flosse liegt);  WGSCHR: Profil als ≤ 50 Koordinaten, dazu c_lα und c_l,max je Machzahl aus den Polaren (DATCOMs Profilmodul hält Re unter 2,7·10⁵ fest; c_lα begrenzt wie in den Formeln: Flügel 5,2…7,0, Leitwerke 5,0…6,8 je rad; Reynoldszahl mit der MAC der Flächen, die an DATCOM gehen, im CATIA-Weg der gemessenen);
SYMFLP (Höhenruder ohne die Aussparung um Träger bzw. Seitenleitwerk: SPANFI = max(y_A, s − s_e), SPANFO = s; Doppelträger SPANFI = 0, SPANFO = s − y_A; mit TRIM), ASYFLP (Querruder, ohne Leitwerk), PROPWR (Zugpropeller, C_T = T/(q·S_D), S_D = SREF);
zweiter Durchgang „daempfung“ (DAMP) mit α₁ = α_Reise aus „voll“; „gondel“: Flügel und Gondel ohne Leitwerksträger; „seite“: wie „voll“, Höhenleitwerk mit seiner Höhe über dem Flossenfuß und ohne Einstellwinkel (DAMP, nur für die Seitenbeiwerte);
Vergleichsläufe, gehen nicht in die Rechnung ein (Unterschied zu „voll“ in der Ansicht DATCOM): „voll_rein“ wie „voll“ ohne c_lα und c_l,max aus den Polaren (DATCOMs eigenes Profilmodul, unter Re 2,7·10⁵ außerhalb seines Bereichs), „antrieb“ mit PROPWR (Schub = Widerstand im Reiseflug)
```

Mit 20 Winkeln laufen in datcom.f SUBRYW/SUBHYW die Felder CLSUB(20)/ALSCH2(20) über (C_lp mit falschem Vorzeichen); C_lp braucht C_A,Flügel(α₁) ≤ 0 ≤ C_A,Flügel(α_N) und nach dem Abriss keinen zweiten Nulldurchgang, ebenso der Anteil des Höhenleitwerks C_A,HLW(α₁) ≤ 0 ≤ C_A,HLW(α_N) (SUBHYW). Mit c_lα wie in den Formeln hat der Flügel allein am Tabellenende bei allen 34 Profilen und beiden Grundrissen noch Auftrieb (C_A 0,59…1,88); ungeklemmt bekam DATCOM für S1223 14,4/rad, die Tabelle war zu kurz und S1223, S1210 fielen schon ab α₀ + 15° in den Abtrieb. Die Grenze trifft auch verlässliche Polaren (Konfidenz ≥ 0,9) mit mehr als 7,0/rad: Die Vorlage AtlantikSolar (MH 139F, 7,97/rad bei Konfidenz 1,00) geht mit 7,0/rad an DATCOM; mit DATCOM-Vorrang C_Lα 6,63 statt 7,08/rad, Schwerpunkt 15 mm weiter vorn, Antriebsleistung im Reiseflug 35,67 statt 35,84 W, Excess Time 7,13 statt 7,05 h (ohne DATCOM unverändert). Bei der Reynoldszahl des Standardentwurfs würden auch FX 63-137 (7,42), S7075 (7,10) und E214 (7,01) begrenzt, sein Profil SD7032 (6,21) nicht. Wo begrenzt wurde, zeigt die Ansicht DATCOM; ob DATCOM bei verlässlicher Polare die ungeklemmte Steigung bekommt, ist offen. DATCOMs C_A,max des Komplettflugzeugs liegt meist bei α_A + 2…3° (62 von 68 Fällen: 34 Profile, 2 Grundrisse); mit Schritten von 1,5–2° war der größte Tabellenwert bis 3 % zu klein.

**Stellgrößen:** Reisegeschwindigkeit (wahre Fahrt) (`v`), Höchstgeschwindigkeit (SORA) (`vmax`), Geländehöhe über NN (`alt`), Flughöhe über Grund (`hAGL`), Lufttemperatur Maximum (Boden) (`tMax`), Lufttemperatur Minimum (Boden) (`tMin`), Profil (`airfoil`), Leitwerksprofil (`tailAirfoil`), Höhenruder Tiefe (`elevCf`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder Tiefe (`ailCf`), Schränkung an der Spitze (`washout`)

**Quelle:** [99] Williams, J, Kap. 3, Anh. A, B; [100] Williams, J

**Im Code:** `datcom.js · dcmGeoRechner, dcmAlphaTabelle, dcmNullauftrieb, dcmLaeufe, dcmLaeufeNach`

### Neutralpunkt und Stabilitätsmaß aus DATCOM

```
x_N = x_S − (C_mα/C_Lα)·c̄  bei α_Reise (DATCOM, starr, ohne Antrieb; C_L,DATCOM(α_Reise) = C_A des Reiseflugs);  h = (x_N − x_MAC)/c̄;
im Rechner: x_N = x_MAC + h·c̄ + Δx_N,Rechner (nachgiebiger Träger, Propeller);  σ = (x_N − x_S)/c̄;  C_mα = −C_Lα·σ
```

*Wie C_lβ, C_lp und dε/dα beim Reiseflug-α abgelesen; liegt α_Reise mehr als 1° neben dem Reiseflug des Rechners (Rumpf in Flugrichtung, α = 0), zeigt die Ansicht DATCOM einen Hinweis. Erreicht DATCOM den Reise-Auftrieb in seiner α-Tabelle nicht (über seinem C_A,max), wird nicht verlängert; bei α = 0 wäre DATCOMs Flügel dann schon abgerissen, deshalb gelten C_Lα, Neutralpunkt, Abwind und die Ableitungen aus den Formeln des Rechners (Hinweis). Verwendet werden C_Lα, Neutralpunkt und dε/dα nur, wenn sie plausibel sind (Plausibilität der Längsbeiwerte).*

**Stellgrößen:** Ziel-Stabilitätsmaß (`smTarget`), Schwerpunkt einstellen über (`trimMode`)

**Quelle:** [99] Williams, J, Kap. 6.1; [28] Etkin, B., Reid, L, Kap. 2.3

**Im Code:** `datcom_aus.js · dcmKennwerte; datcom.js · dcmNeutralpunkt`

### Plausibilität der Längsbeiwerte aus DATCOM

```
Pfeilung: A·tan|Λ_VK| ≤ 4  (A Streckung, Λ_VK Vorderkantenpfeilung des Flügels, wie ihn DATCOM rechnet);
0,75 ≤ C_Lα,DATCOM/C_Lα,Formel ≤ 1,35;  |x_N,DATCOM − x_N,Formel| ≤ 5 % c̄ (beide als Abstand zur MAC-Vorderkante);  0 ≤ dε/dα ≤ 0,6;
c_A,max,DATCOM ≤ 1,2·c_a,max,Profil  (Formel starr und ohne Antrieb wie DATCOM, am Schwerpunkt und mit der Flügellage des Entwurfs)
```

Geprüft an 34 Profilen mit zwei Grundrissen, den Vorlagen, Varianten des Standardentwurfs (Leitwerk, Hebel, Grundriss, Spannweite, Fahrt 11–20 m/s) und den CATIA-Modellen v1–v4: C_Lα,DATCOM/C_Lα,Formel 0,98…1,21, |Δx_N| höchstens 4,9 % c̄, dε/dα 0,18…0,33, c_A,max/c_a,max 0,93…1,00 (94 Fälle; verworfen nur S1210 mit einer Polare der Konfidenz 0,06: Neutralpunkt 7,4–8,0 % c̄ vor der Formel). 5 % c̄ sind die Hälfte des üblichen Stabilitätsmaßes; bei Streckung 6 liegt dε/dα ≈ 2·C_Lα/(π·A) noch unter 0,5; ein Flügel erreicht das Profil-c_a,max nicht. Pfeilung: DATCOMs Auftriebskurve des Flügels (Bild 4.1.3.3-55A, Kennzahl J mit dem Glied (A·tan Λ_VK)³) wechselt bei A·tan Λ_VK um 4,5 den Zweig (geprüft für Streckung 13 bis 30: 4,4 bis 4,9) – bei Streckung 20 ab Λ_VK ≈ 13° fällt C_Lα um 10 %, der Neutralpunkt springt um 3 % c̄; ab ≈ 18° wird die Kurve unbrauchbar (25°: C_Lα ×4,3, dε/dα 0,63, C_A bis 4; 30°: Schwerpunkt mit Vorrang 117 mm zu weit vorn, C_np das −62-Fache der Formel). Bei Vorpfeilung bleibt die Kurve glatt, DATCOMs Flügel-Neutralpunkt (gleichwertiges Trapez) wandert aber gegen das Wirbelgitter um rund 0,5 % c̄ je Grad. Reiseflug nahe an DATCOMs Abriss (9 m/s): x_N beim Reiseflug-α 12,8 % c̄ hinter der Formel, mit Vorrang läge der Schwerpunkt 35 mm zu weit hinten.

*Fällt eine Bedingung heraus, gilt die Gruppe nicht: C_Lα, Neutralpunkt und dε/dα liest DATCOM aus derselben Kurve, die Nickdämpfung (C_mq, C_Lq, C_Lα̇, C_mα̇ mit DATCOMs dε/dα) bleibt mit ihnen bei der Formel; c_A,max allein. Über der Pfeilungsgrenze gilt alles nicht, was DATCOM aus der Auftriebskurve des Flügels abliest: zusätzlich c_A,max, Widerstandspolare und Rolldämpfung (C_lp, C_np, C_Yp). Ein kleineres c_A,max ergibt eine höhere Mindestfahrt (sichere Seite) und bleibt. Die Prüfung gilt auch für gespeicherte Ergebnisse: die DATCOM-Zahlen bleiben, unplausible werden nicht verwendet (Quellenmarke Formel, Hinweis in der Ansicht DATCOM). Im CATIA-Weg wird gegen die Formel des Rechner-Entwurfs geprüft; weicht das CATIA-Modell stark davon ab, kann auch das die Prüfung auslösen.*

**Stellgrößen:** Pfeilung der t/4-Linie (`sweep`), Spannweite (`span`), Flügelfläche (`area`), Profil (`airfoil`), Reisegeschwindigkeit (wahre Fahrt) (`v`)

**Quelle:** [99] Williams, J, Kap. 4.1.3, 4.4.1; [28] Etkin, B., Reid, L, Kap. 2.3

**Im Code:** `datcom.js · dcmLaengsPruefen, dcmLaengsWerte, dcmVorrangPruefen; core.js · buildCase`

### Dämpfungsableitungen aus DATCOM

```
C_lp, C_np, C_Yp, C_nr, C_lr aus „voll“ bei α_Reise (α-Tabelle beginnt mit dem Flügel im Abtrieb);  C_Lq, C_mq, C_Lα̇, C_mα̇ aus „daempfung“ (erster Winkel = α_Reise);
verwendet nur, wenn C_lp, C_mq, C_nr < 0 und 1/3 ≤ C_DATCOM/C_Formel,starr ≤ 3 (Formel starr und ohne Antrieb wie DATCOM); sonst bleibt die Gruppe (C_lp, C_np, C_Yp), (C_mq, C_Lq, C_Lα̇, C_mα̇) bzw. (C_nr, C_lr) bei der Formel; ebenso C_lp, C_np, C_Yp, wenn der Flügel allein in der α-Tabelle von „voll“ nicht genau einmal von Ab- zu Auftrieb wechselt; C_lp allein, wenn das Höhenleitwerk allein das nicht tut (sein Anteil an C_lp, datcom.f SUBHYW, sonst unter 0,5 % von C_lp)
```

*DATCOM rechnet C_Lq und C_mq nur beim ersten Winkel der Tabelle (Höhenleitwerk mit seinem Auftriebsanstieg dort, datcom.f DNPWBT), C_Lα̇ und C_mα̇ enthalten denselben Wert. C_lp nimmt den Auftriebsanstieg am Nullauftriebswinkel des Flügels (SUBRYW); nach dem Abriss kann DATCOM ihn falsch finden (z. B. Flügel im Abtrieb am Tabellenende) – daher die Plausibilitätsprüfung mit Hinweis in der Ansicht DATCOM. C_lr rechnet DATCOM nur für Λ_t/4 ≥ 0 (datcom.f CLRDER, sonst NDM auch für den Seitenleitwerksanteil); bei Vorwärtspfeilung gilt für C_lr die Formel, mit Hinweis in der Ansicht DATCOM.*

**Quelle:** [99] Williams, J, Kap. 7; [28] Etkin, B., Reid, L, Kap. 5

**Im Code:** `datcom.js · dcmLaeufeNach, dcmDaempfungPruefen, dcmAbleitungen, dcmAuswerten`

### Seitenbeiwerte des Rumpfes aus DATCOM

```
C_nβ = C_nβ,voll − C_nβ,FR(Gondel + Träger) + C_nβ,FR(Gondel)  (FR: Flügel-Rumpf, Bild 5.2.3.1-8: C_nβ,B = −K_N·K_Rl·S_BS·l_B/(S·b));
C_Yβ = C_Yβ,voll − C_Yβ,FR(Gondel + Träger) + C_Yβ,FR(Gondel)  (Rumpfanteil −2·K_i·S₀/S, S₀ Querschnitt bei x₀ = (0,378 + 0,527·x₁/l_B)·l_B);
Gondel: Rechner bis zum Gondelende; CATIA: Stationen bis vor den Träger (hintere Stationen mit Radius ≤ 1,15·R_Ende, R_Ende ≤ 0,35·R_max, über mindestens ¼ der Länge, ohne Endkappe)
```

Bild 5.2.3.1-8 gilt für 2,5 ≤ l_B²/S_BS ≤ 20 (S_BS Seitenfläche). Gondel und Träger als ein Körper liegen beim Standardentwurf bei 19 (Leitwerkshebel 1,2 m), 27 (1,7 m) und 54 (3 m); DATCOM verlängert dann quadratisch, C_nβ des Komplettflugzeugs wird bei langem Träger negativ. Mit dem langen Körper liegt x₀ auf dem Träger: Rumpfanteil von C_Yβ fast null statt ≈ −2·S_max/S.

*Der dünne Träger trägt zu C_nβ und C_Yβ kaum bei; C_lβ und die übrigen Beiwerte rechnet DATCOM weiter mit Gondel und Träger (das Seitenleitwerk sieht den Träger als Körper unter sich). Liegt auch die Gondel (oder ein Seglerrumpf) außerhalb des Bildes, zeigt die Ansicht DATCOM einen Hinweis. Fehlt der Lauf „gondel“, gelten für C_nβ und C_Yβ die Formeln des Rechners. Fehlen die Kennwerte von „voll“ und gelten die der ersten Geschwindigkeit (Lauf ohne Bauteilaufbau), fehlt dort der Abzug: C_nβ und C_Yβ kommen dann ebenfalls aus den Formeln.*

**Stellgrößen:** Leitwerkshebelarm (`tailArm`), Rumpfgondel Länge (`fusL`), Rumpfgondel Durchmesser (`fusD`), Leitwerksträger Durchmesser (`boomD`), Rumpfform (`fusType`)

**Quelle:** [99] Williams, J, Kap. 4.2.1.1, 5.2

**Im Code:** `datcom.js · dcmGeoRechner, dcmGondelEnde, dcmSchlankheit, dcmAuswerten`

### Endscheibenwirkung des Höhenleitwerks am Seitenleitwerk (DATCOM)

```
A_V,eff = (A_V(B)/A_V)·A_V·[1 + K_H·(A_V(HB)/A_V(B) − 1)]  (DATCOM 5.3.1.1, Bilder 22A–22C; A_V(HB)/A_V(B) über z_H/b_V und x̄/c_V);
Lauf „seite“: wie „voll“, z_H = Höhe des Höhenleitwerks über dem Fuß der echten Flosse (bei n_S Flossen ·√n_S wie das Ersatzleitwerk; darunter wie am Fuß), Einstellwinkel des Höhenleitwerks 0;
C = C_voll + (C_seite − C_voll)  für C_Yβ, C_nβ, C_lβ, C_nr, C_lr (Seitenleitwerksanteil; Flügel, Rumpf und Höhenleitwerk geben in beiden Läufen dieselben Werte)
```

DATCOM nimmt die Höhe des Höhenleitwerks ZH von z = 0 aus, wo bei ihm der gedachte Flossenfuß auf der Rumpfachse liegt, und misst dort auch die Flossentiefe c_V (datcom.f SUBLAT); ZV zieht es nur für den Hebel z_V ab. Unsere Flosse beginnt bei ZV auf dem hoch liegenden Träger. Beim Kreuzleitwerk (Höhenleitwerk am Flossenfuß) sah DATCOM z_H/b_V = 0,52 statt 0: A_V(HB)/A_V(B) 0,87 statt 1,18, A_V,eff/A_V 0,91 statt 1,18, Seitenleitwerksanteil von C_nβ 0,0368 statt 0,0443 (Standardentwurf); CATIA-Modelle v1–v3 ebenso. ZH bestimmt in „voll“ auch Abwind und Staudruck am Höhenleitwerk, deshalb ein eigener Lauf. Den Einstellwinkel setzt „seite“ auf 0, weil DATCOM sonst einen Anteil davon von ZH abzieht und bei ZH < 0 die Endscheibenwirkung ganz weglässt. T-Leitwerk: z_H/b_V ≥ 1 in beiden Fällen, kein Lauf „seite“.

*Die Formel des Rechners (Seitenleitwerk, Helmbold) nimmt A_V,eff = 1,55·A_V (Normalleitwerk) und kommt beim Standardentwurf auf einen Seitenleitwerksanteil von C_nβ = 0,0559 (DATCOM mit Lauf „seite“ 0,0443); mit DATCOMs eigenen Bilddaten für diese Flosse auf dem Ø-30-mm-Träger (A_V,eff ≈ 1,18·A_V) wären es 0,0469. Ob der Faktor 1,55 für Flossen auf dünnem Träger zu hoch ist, ist offen (Teamentscheidung). Gespeicherte Ergebnisse von vor dem 07.12.2026 haben den Lauf nicht und rechnen weiter wie bisher (Hinweis in der Ansicht DATCOM).*

**Stellgrößen:** Leitwerksform (`tailType`), Leitwerksfuß über Flügelebene (`zTail`), Streckung Seitenleitwerk (`arV`), Seitenleitwerksvolumen (`vV`), Rumpfform (`fusType`)

**Quelle:** [99] Williams, J, Kap. 5.3.1.1

**Im Code:** `datcom.js · dcmSeiteHoehe, dcmLaeufe, dcmAuswerten`

### Ableitungen auf den Schwerpunkt umrechnen

```
d = Δx/c̄, d_b = Δx/b (Δx nach hinten positiv, gegen die MAC-Vorderkante gemessen):
C_mα′ = C_mα + C_Lα·d;  C_Lq′ = C_Lq − 2d·C_Lα;  C_mq′ = C_mq − 2d·C_mα + d·C_Lq − 2d²·C_Lα;  C_mα̇′ = C_mα̇ + d·C_Lα̇;
C_nβ′ = C_nβ + d_b·C_Yβ;  C_nr′ = C_nr + 2d_b·C_nβ + d_b·C_Yr + 2d_b²·C_Yβ;  C_lr′ = C_lr + 2d_b·C_lβ;  C_np′ = C_np + d_b·C_Yp
```

C_nr: am alten Bezugspunkt gilt β_alt = β + 2d_b·r̂ (β, r̂ am Schwerpunkt), um den Schwerpunkt C_n = C_n,alt + d_b·C_Y. Gegenprobe mit der Formel des Rechners (starr, Schwerpunkt 5 cm weiter hinten): ΔC_nr wie die Formel selbst (ohne d_b·C_Yr nur die Hälfte; bis Schlussprüfung 2).

*Dazu die Zuschläge des Rechners wie beim Neutralpunkt: C = C_DATCOM′ + (C_Formel − C_Formel,starr), C_Formel,starr ohne Flügelbiegung, nachgiebigen Träger und Antrieb (k_Flex = 1, η = Nachlauf, keine Normalkraft), mit demselben Abwind und Schwerpunkt. So kommen Flügelbiegung (C_lβ), k_Flex·η an Höhen- und Seitenleitwerk (C_mq, C_Lq, C_mα̇, C_Lα̇ und die Seitenleitwerksanteile) und die Propeller-Normalkraft (C_Yβ, C_nβ) zu den starren DATCOM-Werten. C_Yr gibt DATCOM nicht aus; für die Umrechnung von C_nr gilt C_Yr der Formel starr und ohne Antrieb. C_Lα und C_mα = −C_Lα·σ kommen aus dem Neutralpunkt (Wahl cla und np). Fehlen C_nβ und C_Yβ aus DATCOM (Lauf „gondel“ gescheitert), rechnet C_nr mit den Werten der Formel starr und ohne Antrieb um (früher mit 0).*

**Quelle:** [28] Etkin, B., Reid, L, Kap. 5

**Im Code:** `datcom.js · dcmUmBezug, dcmAbleitungen`

### Bezugsgrößen bei CATIA-Geometrie

```
f_S = S_D/S,  f_c = c̄_D/c̄,  f_b = b_D/b  (D: Bezug der DATCOM-Rechnung, ohne Index: Rechner);
C_L, C_D, C_Y ·f_S;  C_m ·f_S·f_c;  C_l, C_n ·f_S·f_b;  C_Lq, C_Lα̇ ·f_S·f_c;  C_mq, C_mα̇ ·f_S·f_c²;  C_Yp ·f_S·f_b;  C_lp, C_np, C_nr, C_lr ·f_S·f_b²;  Polare C_D = c₀·f_S + c₁·C_L + (c₂/f_S)·C_L²
```

Kräfte und Momente bleiben gleich; Neutralpunkt und Schwerpunkt bleiben als Abstand zur MAC-Vorderkante. Mit der Geometrie des Rechners sind alle Faktoren 1. Umgerechnet werden nur vorhandene Werte: ein fehlender bleibt fehlend (früher wurde aus null·f eine 0, z. B. C_mδ = 0). Gelenkmomentbeiwerte beziehen sich auf das Ruder und bleiben. Den Reiseflug liest der Rechner bei dem α ab, bei dem DATCOM den Auftrieb des Reiseflugs im eigenen Bezug erreicht: C_A,D = m·g/(q·S_D). Ebenso geht der Schub des Laufs „antrieb“ im Bezug der DATCOM-Rechnung ein: C_T = T/(q·S_D) (PROPWR THSTCP, T = Widerstand des Rechners im Reiseflug).

**Quelle:** [28] Etkin, B., Reid, L, Kap. 4

**Im Code:** `datcom.js · dcmAufBezug, dcmGeoStep; datcom_stand.js · dcmClReise; core.js · buildCase`

### Ruderwirkung aus DATCOM

```
Höhenruder (SYMFLP): C_mδ = ΔC_m/Δδ bei δ = 0 (beidseitig), auf den Schwerpunkt umgerechnet; im Rechner τ′ = τ·C_mδ,DATCOM/C_mδ,Formel,starr  mit C_mδ,Formel,starr = −a_H·η·S_H·(x_N,H − x_S)/(S·c̄)·τ (η = Nachlauf, k_Flex = 1, ohne Strahl);
nachgiebigen Träger und Strahl rechnet die Trimmung selbst dazu, im Reiseflug wirkt C_mδ,DATCOM·k_Flex·η_H/η;  Gelenkmomente C_hα, C_hδ (je rad, bezogen auf S_R·c_R);
Querruder (ASYFLP): C_lδ = −2·(C_l)_Roll/(δ_l − δ_r), C_nδ = −2·C_n/(δ_l − δ_r) (Ausschlag einer Seite, Vorzeichen wie im Rechner); Vollausschlag aus der DATCOM-Tabelle
```

*Die Gelenkmomente des Höhenruders sind eigens wählbar (Ansicht DATCOM) und bestimmen das Servomoment; Vorgabe Formel (Profiltheorie, eher zu hoch), damit der Servo konservativ bleibt – DATCOM liegt bei unseren Reynoldszahlen weit darunter. Gespeicherte Ergebnisse einer früheren Fassung ohne eigene Wahl: wie die Höhenruderwirkung. Fehlt C_mδ oder C_Lδ (gespeichertes oder geladenes Ergebnis), gilt für die Ruderwirkung die Formel; die gewählten Gelenkmomente bleiben (früher fielen auch sie still auf die Formel). Seitenruder: keine DATCOM-Methode, bleibt Formel, ebenso die Gelenkmomente von Quer- und Seitenruder.*

**Stellgrößen:** Höhenruder Tiefe (`elevCf`), Höhenruder Vollausschlag (`elevMax`), Querruder von (`ailEta0`), Querruder bis (`ailEta1`), Querruder Tiefe (`ailCf`), Querruder Vollausschlag (`ailMax`)

**Quelle:** [99] Williams, J, Kap. 6.1.5, Bsp. 6 und 7; [100] Williams, J

**Im Code:** `datcom.js · dcmHoehenruder, dcmQuerruder; controls.js`

### Widerstand und c_A,max aus DATCOM (wählbar)

```
C_D(C_A, V) aus der Polare des Komplettflugzeugs (lineare Interpolation in C_A und zwischen den Machzahlen) ersetzt Flügel-, Rumpf-, Träger- und Leitwerkswiderstand; Anbauteile, Kufe, Strahl und Zuschlag bleiben;
c_A,max: größter Wert der DATCOM-Tabelle (am Abriss Schritte von 1°), wenn sie den Abriss enthält
```

*Vorgabe: Formeln des Rechners. Laut Handbuch sind die DATCOM-Widerstandsmethoden nicht für Flugleistungen gedacht und rechnen die Reibung voll turbulent; das c_l,max-Diagramm beginnt bei Re 3·10⁶. DATCOMs C_A,max liegt meist bei α₀,F + c_a,max/c_lα + 2…3°; mit Schritten von 1,5–2° war der größte Tabellenwert bis 3 % zu klein (Standardentwurf 1,396 statt 1,401), mit 1° wie mit der früheren festen Tabelle (Schlussprüfung 07.12.2026). Verwendet nur bis 1,2·c_a,max des Profils, Polare und c_A,max nicht über der Pfeilungsgrenze (Plausibilität der Längsbeiwerte).*

**Quelle:** [99] Williams, J, S. 3, 9; Anh. B

**Im Code:** `datcom.js · dcmWiderstand, dcmCLmax; core.js · aeroCore, stallSpeed`

### Digital DATCOM im Browser

```
datcom.f (PDAS) → Fortran 77 (nur Schreibweisen) → f2c → C → WebAssembly (Zig, wasm32-wasi); eigene WASI-Laufzeit mit Dateisystem im Speicher; je Lauf eine frische Instanz
```

*Bei jedem Build geprüft (calc/tests/check.cjs): alle 11 Beispielfälle aus AFFDL-TR-79-3032 gegen die Sollausgaben (gleiche Zeilen, Zahlen bis auf Rundung der letzten Stelle) und alle Läufe des Standardentwurfs. In libf2c liest rdfmt.c zusätzlich Inf/NaN (DATCOM schreibt sie bei PRINT EXTRAP in eine Hilfsdatei). Jeder Lauf rechnet genau eine Machzahl: mit mehreren Machzahlen in einem Fall hängen manche Ergebnisse von den übrigen ab (Bauteil-C_mq bis 7 %, bei großem α bis 2 %). DATCOM bekommt mindestens Mach 0,02, weil seine Profil-Iteration darunter hängen kann; ein Lauf, der nicht endet, wird nach 30 s mit dem Hintergrundprozess beendet. Ob ein Lauf gelungen ist, zeigt datcom.out (Ergebnistabellen, Abbruchmeldungen), nicht der Rückgabewert.*

**Quelle:** [99] Williams, J; [31] Feldman, S

**Im Code:** `datcom_wasi.js · datcomRun`

## Literatur

1. 14 CFR § 25.629 (CS-25.629). Aeroelastic stability requirements.
2. Alvarez, E. J., Ning, A. (2020). High-fidelity modeling of multirotor aerodynamic interactions for aircraft design. AIAA Journal 58(10), 4385–4400 (FLOWUnsteady, Propellergeometrien).
3. Analog Devices (Maxim Integrated). Application Note 4189, Tab. 1: Ruhespannung einer typischen Li-Ionen-Zelle über dem Ladezustand (übernommen in Zephyr RTOS, dt-bindings/battery).
4. Anderson, J. D. (1999). Aircraft Performance and Design. McGraw-Hill.
5. Anderson, J. D. (2017). Fundamentals of Aerodynamics, 6. Aufl. McGraw-Hill.
6. ASHRAE (1985). Handbook of Fundamentals, Kap. 27: Klarhimmelmodell (Koeffizienten A, B, C nach Threlkeld & Jordan 1958).
7. ASTM F3093/F3093M-21. Standard Specification for Aeroelasticity Requirements.
8. Auger, A., Hansen, N. (2005). A Restart CMA Evolution Strategy With Increasing Population Size. IEEE Congress on Evolutionary Computation 2005, 1769–1776.
9. Barmby, J. G., Cunningham, H. J., Garrick, I. E. (1951). Study of effects of sweep on the flutter of cantilever wings. NACA Report 1014.
10. Bendt, P., Collares-Pereira, M., Rabl, A. (1981). The frequency distribution of daily insolation values. Solar Energy 27(1), 1–5.
11. CAA/FAA (1955). Airframe and Equipment Engineering Report No. 45: Simplified Flutter Prevention Criteria for Personal Type Aircraft.
12. Čečrdle, J. (2017). Aeroelastic stability of turboprop aircraft: whirl flutter. In: Flutter and Its Application, IntechOpen, doi:10.5772/intechopen.70171.
13. Chen, M., Rincón-Mora, G. A. (2006). An accurate electrical battery model capable of predicting runtime and I–V performance. IEEE Transactions on Energy Conversion 21(2), 504–511.
14. Currey, N. S. (1988). Aircraft Landing Gear Design: Principles and Practices. AIAA Education Series.
15. de Boor, C. (2001). A Practical Guide to Splines, überarbeitete Aufl. Springer, Applied Mathematical Sciences 27.
16. Deb, K. (2000). An efficient constraint handling method for genetic algorithms. Computer Methods in Applied Mechanics and Engineering 186(2–4), 311–338.
17. Diederich, F. W., Budiansky, B. (1948). Divergence of swept wings. NACA TN 1680.
18. Dozier, J. (1981). A method for satellite identification of surface temperature fields of subpixel resolution. Remote Sensing of Environment 11, 221–229.
19. Drela, M. (1989). XFOIL: An analysis and design system for low Reynolds number airfoils. In: Mueller, T. J. (Hrsg.), Low Reynolds Number Aerodynamics, Lecture Notes in Engineering 54, Springer, 1–12.
20. Drela, M. (2006). QPROP Formulation. Massachusetts Institute of Technology, Aeronautics and Astronautics.
21. Drela, M. (2007). First-Order DC Electric Motor Model. Massachusetts Institute of Technology.
22. Drypower IFR18650 E1600, Ruhespannungskennlinie (übernommen in Zephyr RTOS, dt-bindings/battery).
23. Duffie, J. A., Beckman, W. A. (2013). Solar Engineering of Thermal Processes, 4. Aufl. Wiley.
24. EASA (2012). CS-23 Amendment 3, Certification Specifications for Normal, Utility, Aerobatic and Commuter Category Aeroplanes (Lastvorschriften CS-23.301 bis 23.561).
25. Eigene Herleitung im Rechner aus Geometrie bzw. Bilanzgleichung (keine externe Quelle); Annahmen stehen beim Eintrag.
26. Erbs, D. G., Klein, S. A., Duffie, J. A. (1982). Estimation of the diffuse radiation fraction for hourly, daily and monthly-average global radiation. Solar Energy 28(4), 293–302.
27. Etkin, B. (1972). Dynamics of Atmospheric Flight. Wiley; Nachdruck Dover 2005 (Kap. 13: Flight in a Turbulent Atmosphere).
28. Etkin, B., Reid, L. D. (1996). Dynamics of Flight: Stability and Control, 3. Aufl. Wiley.
29. FAA AC 23.629-1B (2004). Means of Compliance with Title 14 CFR, Part 23, § 23.629, Flutter.
30. FAA AC 43.13-1B (1998). Acceptable Methods, Techniques, and Practices – Aircraft Inspection and Repair, Kap. 11 (Elektrische Leitungen).
31. Feldman, S. I., Gay, D. M., Maimone, M. W., Schryer, N. L. (1990). A Fortran-to-C Converter. AT&T Bell Laboratories, Computing Science Technical Report 149 (netlib.org/f2c).
32. Gao, X.-Z., Hou, Z.-X., Guo, Z., Liu, J.-X., Chen, X.-Q. (2013). Energy management strategy for solar-powered high-altitude long-endurance aircraft. Energy Conversion and Management 70, 20–30.
33. Glauert, H. (1926). The Elements of Aerofoil and Airscrew Theory. Cambridge University Press.
34. Glauert, H. (1927). Theoretical relationships for an aerofoil with hinged flap. ARC R&M 1095.
35. Goland, M. (1945). The flutter of a uniform cantilever wing. Journal of Applied Mechanics 12(4), A197–A208.
36. Hoak, D. E., Finck, R. D. u. a. (1978). USAF Stability and Control DATCOM. Air Force Flight Dynamics Laboratory, Wright-Patterson AFB.
37. Hodges, D. H., Pierce, G. A. (2011). Introduction to Structural Dynamics and Aeroelasticity, 2. Aufl. Cambridge University Press.
38. Hoerner, S. F. (1965). Fluid-Dynamic Drag. Hoerner Fluid Dynamics, Bricktown NJ.
39. Hoff, N. J., Mautner, S. E. (1945). The buckling of sandwich-type panels. Journal of the Aeronautical Sciences 12(3), 285–297.
40. Holst, G. C. (2008). Electro-Optical Imaging System Performance, 5. Aufl. JCD Publishing / SPIE Press.
41. Houbolt, J. C., Reed, W. H. III (1962). Propeller-nacelle whirl flutter. Journal of the Aerospace Sciences 29(3), 333–346.
42. Huld, T., Müller, R., Gambardella, A. (2012). A new solar radiation database for estimating PV performance in Europe and Africa. Solar Energy 86(6), 1803–1815 (PVGIS).
43. IEC 60028 (1925). International standard of resistance for copper.
44. ISO 10303-21:2016 (Clear text encoding of the exchange structure) und ISO 10303-203 (Configuration controlled 3D design). International Organization for Standardization, Genf.
45. ISO 2533:1975. Standard Atmosphere. International Organization for Standardization, Genf.
46. ITU-R P.834-9 (2017). Effects of tropospheric refraction on radiowave propagation (Erdradius-Faktor k = 4/3).
47. JARUS (2024). JARUS guidelines on Specific Operations Risk Assessment (SORA), Edition 2.5, Main Body und Annexe.
48. Jones, R. T. (1940). The unsteady lift of a wing of finite aspect ratio. NACA Report 681.
49. Katz, J., Plotkin, A. (2001). Low-Speed Aerodynamics, 2. Aufl. Cambridge University Press.
50. Klesh, A. T., Kabamba, P. T. (2009). Solar-powered aircraft: Energy-optimal path planning and perpetual endurance. Journal of Guidance, Control, and Dynamics 32(4), 1320–1329.
51. Kolda, T. G., Lewis, R. M., Torczon, V. (2003). Optimization by Direct Search: New Perspectives on Some Classical and Modern Methods. SIAM Review 45(3), 385–482.
52. Kraus, K. (2007). Photogrammetry: Geometry from Images and Laser Scans, 2. Aufl. de Gruyter.
53. Kreith, F., Kreider, J. F. (1978). Principles of Solar Engineering. Hemisphere/McGraw-Hill (Luftmasse m = 35/√(1224·sin²h + 1)).
54. Kulfan, B. M. (2008). Universal Parametric Geometry Representation Method. Journal of Aircraft 45(1), 142–158.
55. Leutenegger, S., Jabas, M., Siegwart, R. (2011). Solar airplane conceptual design and performance estimation. Journal of Intelligent & Robotic Systems 61, 545–561.
56. Lissaman, P. B. S. (1983). Low-Reynolds-number airfoils. Annual Review of Fluid Mechanics 15, 223–239.
57. Manwell, J. F., McGowan, J. G., Rogers, A. L. (2009). Wind Energy Explained, 2. Aufl. Wiley (Potenzgesetz, Weibull-Verteilung).
58. McCormick, B. W. (1995). Aerodynamics, Aeronautics, and Flight Mechanics, 2. Aufl. Wiley.
59. McCrink, M. H., Gregory, J. W. (2017). Blade element momentum modeling of low-Reynolds electric propulsion systems. Journal of Aircraft 54(1), 163–176.
60. McKay, M. D., Beckman, R. J., Conover, W. J. (1979). A Comparison of Three Methods for Selecting Values of Input Variables in the Analysis of Output from a Computer Code. Technometrics 21(2), 239–245.
61. Megson, T. H. G. (2017). Aircraft Structures for Engineering Students, 6. Aufl. Butterworth-Heinemann.
62. MIL-F-8785C (1980). Military Specification: Flying Qualities of Piloted Airplanes. U.S. Department of Defense.
63. MIL-HDBK-1797 (1997). Flying Qualities of Piloted Aircraft. U.S. Department of Defense.
64. NASA SP-8007 (1968). Buckling of Thin-Walled Circular Cylinders. NASA Space Vehicle Design Criteria (Structures).
65. Nelson, R. C. (1998). Flight Stability and Automatic Control, 2. Aufl. McGraw-Hill.
66. Ning, S. A. (2014). A simple solution method for the blade element momentum equations with guaranteed convergence. Wind Energy 17(9), 1327–1345.
67. Noll, T. E. u. a. (2004). Investigation of the Helios Prototype Aircraft Mishap, Vol. I. NASA.
68. Noth, A. (2008). Design of Solar Powered Airplanes for Continuous Flight. Dissertation ETH Zürich Nr. 18010.
69. Oettershagen, P. (2018). Solar-Powered Unmanned Aerial Vehicles: Design and Environment-Aware Navigation for Robust Low-Altitude Multi-Day Continuous Flight. Dissertation ETH Zürich, Diss. ETH Nr. 24947 (Tab. 4.1: η_sm 23,7 %, k_sm 590 g/m²; Kap. 5: Solarleistungsmodell mit ebenen Teilflächen, 0,3 %/K, ΔT_max ≈ 12 K).
70. Oettershagen, P. u. a. (2017). Design of small hand-launched solar-powered UAVs: From concept study to a multi-day world endurance record flight. Journal of Field Robotics 34(7), 1352–1377.
71. Oettershagen, P., Melzer, A., Mantel, T., Rudin, K., Stastny, T., Wawrzacz, B., Hinzmann, T., Leutenegger, S., Alexis, K., Siegwart, R. (2016). Perpetual flight with a small solar-powered UAV: Flight results, performance analysis and model validation. IEEE Aerospace Conference 2016 (Teilflächen A1–A6 mit 12 bzw. 20 E60-Zellen, Tabelle 2).
72. Olson, E. D. (2015). Semi-empirical prediction of aircraft low-speed aerodynamic characteristics. NASA/TM-2015-218489.
73. Piegl, L., Tiller, W. (1997). The NURBS Book, 2. Aufl. Springer.
74. Pratt, K. G., Walker, W. G. (1954). A revised gust-load formula and a re-evaluation of V-G data taken on civil transport airplanes from 1933 to 1950. NACA Report 1206.
75. Przemieniecki, J. S. (1968). Theory of Matrix Structural Analysis. McGraw-Hill.
76. Quaschning, V., Hanitsch, R. (1996). Numerical simulation of current-voltage characteristics of photovoltaic systems with shaded solar cells. Solar Energy 56(6), 513–520.
77. Raymer, D. P. (2018). Aircraft Design: A Conceptual Approach, 6. Aufl. AIAA Education Series.
78. Rechenberg, I. (1973). Evolutionsstrategie: Optimierung technischer Systeme nach Prinzipien der biologischen Evolution. Frommann-Holzboog, Stuttgart.
79. Reed, W. H. III (1967). Review of propeller-rotor whirl flutter. NASA Technical Report R-264.
80. Ribner, H. S. (1945). Formulas for propellers in yaw and charts of the side-force derivative. NACA Report 819.
81. Rion, J., Leterrier, Y., Månson, J.-A. E., Blairon, J.-M. (2009). Ultra-light asymmetric photovoltaic sandwich structures. Composites Part A: Applied Science and Manufacturing 40, 1167–1173.
82. SAE AS22759/32. Wire, Electrical, Fluoropolymer-Insulated, Crosslinked Modified ETFE, Thin Wall, Silver-Coated Copper.
83. SAE International (2012). CMH-17 Composite Materials Handbook, Vol. 2: Polymer Matrix Composites, Materials Properties.
84. Schlichting, H., Gersten, K. (2017). Boundary-Layer Theory, 9. Aufl. Springer.
85. Schrenk, O. (1940). A simple approximation method for obtaining the spanwise lift distribution. NACA TM 948.
86. Sharpe, P. D., Hansman, R. J. (2025). NeuralFoil: An Airfoil Aerodynamics Analysis Tool Using Physics-Informed Machine Learning. arXiv:2503.16323 (Software: github.com/peterdsharpe/NeuralFoil).
87. Snel, H., Houwink, R., Bosschers, J. (1994). Sectional prediction of lift coefficients on rotating wind turbine blades in stall. ECN-C--93-052, Energy Research Centre of the Netherlands, Petten.
88. Storn, R., Price, K. (1997). Differential Evolution – A Simple and Efficient Heuristic for Global Optimization over Continuous Spaces. Journal of Global Optimization 11(4), 341–359.
89. SunPower Corporation (2010). C60 Solar Cell, Mono Crystalline Silicon. Datenblatt 001-66352 Rev A4 (125 × 125 mm, Durchmesser 160 mm, 21,8–22,5 %, U_MPP 0,574–0,582 V).
90. Sutherland, W. (1893). The viscosity of gases and molecular force. Philosophical Magazine 36(223), 507–531.
91. Theodorsen, T. (1935). General theory of aerodynamic instability and the mechanism of flutter. NACA Report 496.
92. Timoshenko, S. P., Gere, J. M. (1961). Theory of Elastic Stability, 2. Aufl. McGraw-Hill.
93. Tran, T. H., Ambo, T., Chen, L., Nonomura, T., Asai, K. (2019). Effect of boattail angle on pressure distribution and drag of axisymmetric afterbodies under low-speed conditions. Transactions of the Japan Society for Aeronautical and Space Sciences 62(4), 219–226.
94. U.S. Federal Aviation Administration. 14 CFR § 23.925 Propeller clearance, Fassung vor der Neufassung von Part 23 (Amendment 23-64, 2017): (a) Bodenfreiheit, (b) hinten liegende Propeller, (d) Abstand zur Struktur (1 Zoll radial, ½ Zoll in Längsrichtung).
95. Weisshaar, T. A. (1980). Divergence of forward swept composite wings. Journal of Aircraft 17(6), 442–448.
96. Weissinger, J. (1947). The lift distribution of swept-back wings. NACA TM 1120 (Übersetzung von Forschungsbericht 1553, 1942).
97. Whitley, D., Rana, S., Heckendorn, R. B. (1999). The Island Model Genetic Algorithm: On Separability, Population Size and Convergence. Journal of Computing and Information Technology 7(1), 33–47.
98. Wilkinson, J. H., Reinsch, C. (1971). Handbook for Automatic Computation, Vol. II: Linear Algebra. Springer, Berlin (Beiträge II/2 tred2 und II/3 tql2).
99. Williams, J. E., Vukelich, S. R. (1979). The USAF Stability and Control Digital DATCOM, Vol. I: Users Manual. AFFDL-TR-79-3032, Air Force Flight Dynamics Laboratory, Wright-Patterson AFB (Programmfassung PDAS, R. Carmichael, 2022).
100. Williams, J. E., Vukelich, S. R. (1979). The USAF Stability and Control Digital DATCOM, Vol. II: Implementation of Datcom Methods. AFFDL-TR-79-3032.
101. Wright, J. R., Cooper, J. E. (2015). Introduction to Aircraft Aeroelasticity and Loads, 2. Aufl. Wiley.
102. Yates, E. C. (1966). Modified-strip-analysis method for predicting wing flutter at subsonic to hypersonic speeds. Journal of Aircraft 3(1), 25–29.
103. Zhang, J., Sanderson, A. C. (2009). JADE: Adaptive Differential Evolution With Optional External Archive. IEEE Transactions on Evolutionary Computation 13(5), 945–958.
