/* ===================================================================
   Standardwerte: Auslegung Waldbrand-UAV, Komponenten, Referenzflugzeuge;
   Regeln für gespeicherte Stände (docInputs: Laden im Rechner und
   CAD-Export ohne Browser)
   =================================================================== */
const DEFAULT_PARAMS = {
  // Flügel und Leitwerk
  span: 5.5, area: 1.5, planform: 'rect_taper', taper: 0.5, centerFrac: 0.55, washout: 1.5, dihedral: 3, sweep: 0,
  airfoil: 'sd7032', transition: 'free', tailAirfoil: 'naca0010',
  vH: 0.45, vV: 0.025, tailArm: 1.7, arH: 5, arV: 1.6,
  fusL: 1.3, fusD: 0.16, boomD: 0.03, fusFlow: 'turb', kInt: 10, kDrag: 5, zTail: 0.15, etaTail: 90,
  // Anordnung: Rumpf, Leitwerk, Motor; Längsaufteilung und Trimmung
  fusType: 'pod', tailType: 'cross', motorPos: 'nose', coneD: 0.05, wCone: 0.45, clrRad: 25.4, clrAx: 12.7,
  xWingLE: 0.5, trimMode: 'battery', smTarget: 10, xBatt: 0.45, zBatt: 0, htSolar: 0, payloadExtra: 0,
  // Verkabelung
  wireModel: 'model', mWireFix: 0.3, wireExtra: 15, wireDropSol: 1.5,
  // Ruder
  reTipMin: 60000, nAilSeg: 2, ailEta0: 0.5, ailEta1: 0.95, ailCf: 0.25, ailMax: 20, elevCf: 0.35, elevMax: 25, rudCf: 0.4, rudMax: 25, vCross: 2, cgTol: 2, nCtrl: 1.5,
  wCtrl: 0.5, ctrlXcg: 40, ctrlBal: 0, kServo: 10, elevPivot: 23, gvtAil: 0, gvtElev: 0, gvtRud: 0, gvtB1: 0, gvtT1: 0, gvtFin: 0, gvtHT: 0,
  // Start und Landung (kein Fahrwerk)
  landGear: 'skid', vSink: 1.5, skidStroke: 0.04, skidH: 0.08, bellyStroke: 0.015, skidCdA: 4, wBelly: 0.6, landPitch: 5,
  launch: 'catapult', launchRail: 2.5, launchAngle: 10, vHand: 7, vLaunchK: 1.2, nLaunchMax: 8,
  // Flugzustand
  v: 13, vmax: 25, mtomLimit: 15, turnFrac: 30, bank: 20, hAGL: 120, alt: 600, turbDay: 0, zuschlag: 0,
  // Antrieb
  // Motor und Propeller wie vom Team am 02.12.2026 gewählt (Prototyp P1 und Endversion): T-Motor MN501-S KV240 (Datenblatt, I₀ bei
  // 18 V, höchstens 25 A) mit GM-Klappblättern 22 × 14″ am Mittelstück Ø 82 mm, wirksam 23,5 × 15,4″; Antrieb mit Regler ≈ 0,42 kg
  propModel: 'model', etaTotal: 60, propD: 0.598, nProp: 1, etaProfile: 88, etaMotor: 85, etaEsc: 95, etaGear: 100, mAntrieb: 0.42,
  propGeom: 'design', propPitch: 0.391, propChord: 0.7, propBlades: 2, propFoil: 'qprop', motKv: 240, motR: 0.085, motI0: 0.9, motImax: 25, nCells: 6, cellV: 3.6, gearRatio: 1,
  powerModel: 'physik', pMeas: 60, mMeas: 13, rhoMeas: 1.15, fitA: 0, fitB: 0, fitM: 8.2, fitRho: 1.11,
  // Struktur
  structMode: 'model', mZelle: 7.5, fixWing: 60, fixTail: 15, fixBoom: 0, nLimit: 4, safety: 1.5, gustU: 15.24, vGust: 18, gustFracD: 50, sparType: 'caps', sparH: 85, capMin: 3, xSpar: 28, capBed: 'web', capW: 12.5, capCore: 'xps',
  matCap: 'cfk_ud', matWeb: 'balsa_gfk', matSkin: 'foam_cfk', matBoom: 'cfk_roll', matKnock: 55, splits: 'center', splitEta: 0.5,
  deflMax: 10, wWeb: 0.45, ribSpacing: 0.15, wRib: 0.5, wLE: 0.2, wSkin: 0.05, wTE: 0.035, mJoint: 0.06,
  wTail: 0.35, boomLin: 0.09, wFus: 0.8, mFusFix: 0.15, rugged: 15, battInWing: false, etaTailMin: 80,
  // Akku und Bordnetz (Spannungswandler der Bordgeräte, Leerlauf des Motorreglers)
  mBatt: 3.0, battSpec: 230, reserve: 20, etaCharge: 95, etaDischarge: 97, battHealth: 100, battTempCoef: 0.6, battHeat: 8, chargeC: 0.5, noColdCharge: true, battRAh: 0.15, hStore: 0, battL: 0, battW: 0, battH: 0, etaBus: 90, pEscIdle: 1,
  // Akku wahlweise aus Zellen: n_p Zellen parallel (0 = Masse × Energiedichte), Zelldaten, Halter/BMS/Verbinder
  battNP: 0, battCellAh: 5.0, battCellG: 70, battPackG: 480,
  // Solar
  // Module wie AtlantikSolar (Oettershagen 2018, Tab. 4.1 und Kap. 5.3): SunPower E60, eingekapselt mit Folienfront, gemessen
  // 23,7 % auf Modulebene (Laminatverlust darin enthalten) und 590 g/m²; 0,3 %/K; im Flug höchstens rund 12 K über Luft
  solarMode: 'fill', cellType: 'e60', modType: 'strip', modCells: 6, modMin: 1, modRows: 1, modEdge: 2, modGap: 3, cellA: 125, cellD: 160, cellThk: 165, cellVmp: 0.58, cellOrient: 'auto', nCellsWing: 100, cellGap: 2, cellBend: 10, cellStrain: 0.1, bypass: 'cell',
  cellMount: 'bent', facetDev: 1.5, cellRootGap: 0.1, cellTipGap: 0.03, cellJointGap: 0.04, cellsOnCtrl: false,
  solarArea: 1.0, cellEff: 23.7, solarAreal: 0.59, solarGeom: 'profil', cellX0: 0, cellX1: 90, stringLayout: 'span', camberEta: 95,
  mpptEff: 97, laminateLoss: 0, wiringLoss: 2, soiling: 1, tempCoef: 0.3, cellHeat: 0.012, albedo: 0.15,
  // Umgebung
  date: '2026-06-21', lat: 47.5, lon: 14.5, tz: 'auto', tMax: 25, tMin: 12, sky: 100, weather: 'clear', genYears: 20, genSeed: 7,
  wind10: 3, hellmann: 0.2, weibullK: 2, turbLevel: 'light', apBand: 1.5, irTau: 10, rgbExp: 1,
  // Einsatz
  tStart: '08:00', tEnd: '20:00', tExcReq: 6.9,
  irHFOV: 50, irRes: 640, irResV: 512, irNETD: 50, rgbHFOV: 70, rgbRes: 4000, rgbResV: 3000, overlap: 20, areaKm2: 50, legKm: 5,
  fireT: 800, bgT: 300, clutterDT: 10, fireRef: 1,
  // SORA 2.5
  density: '50', m1a: 0, m1b: 0, m1c: 0, m2: -1, aec: 10, arcStrat: 0, opsRadius: 10
};
// Ältere Stände (bis Version 6): vier Motoranordnungen und Trägerzahl auf die neuen Varianten abbilden (gilt beim Laden im Rechner und
// im CAD-Export ohne Browser, docInputs)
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
// Gespeicherte Stände ohne neuere Eingaben (p: gespeicherte Eingaben, v: Version des Stands, fehlt bei sehr alten Ständen): Werte, mit
// denen sie damals gerechnet wurden, statt der Vorgaben. Gemeinsame Regel für sanitize() und tools/cad_export.cjs (beide über docInputs)
//   bis Version 7: Zellfläche frei eingegeben (solarMode 'area')
//   Kufenhöhe (Fehlerliste L4): bis dahin fest 5 cm unter dem Rumpf
//   bis Version 8: weder Spannungswandler (η_Bus 100 %) noch Leerlauf des Motorreglers (0 W); die Grundlast p0 der Komponenten bleibt 0
// Die Regeln fragen deshalb, ob die Eingabe fehlt: Teamräume geben jeden Stand als Version 8 zurück, speichern aber alle Eingaben
function paramsOld(p, v) {
  const o = {}, ver = Number(v);
  if (!p) return o;
  if (!(ver >= 8) && p.solarMode === undefined) o.solarMode = 'area';
  if (p.skidH === undefined && p.landGear !== undefined) o.skidH = 0.05;
  if (!(ver >= 9)) { if (p.etaBus == null) o.etaBus = 100; if (p.pEscIdle == null) o.pEscIdle = 0; }
  return o;
}

const GROUPS = [['av', 'Basis-Avionik'], ['sich', 'Luftraum & Sicherheit'], ['kom', 'Kommunikation'], ['sens', 'Sensorik'], ['mar', 'Maritim'], ['own', 'Eigene']];
const SCHED = [['always', 'immer'], ['mission', 'im Einsatzfenster'], ['day', 'bei Tag'], ['night', 'bei Nacht']];
// m in g, p in W, d Einschaltdauer %, p0 Grundlast in W (auch in der Aus-Zeit, z. B. Leerlauf des Rechners), cda Widerstandsfläche cm² (Anbauten außen)
const DEFAULT_COMPS = [
  { id: 'ap', name: 'Autopilot + GNSS (Pixhawk-Klasse)', group: 'av', m: 80, p: 2.5, d: 100, on: true, sched: 'always', cda: 0, x: 0.55, y: 0, z: 0 },
  { id: 'servo', name: 'Servos an den Rudern, Haltelast im Mittel', group: 'av', m: 180, p: 3, d: 100, on: true, sched: 'always', cda: 0, x: 1.2, y: 0, z: 0 },
  // Fahrtmesser am Flügel außerhalb des Propellerstrahls (vorher am Ort des Motors in der Nase, Fehlerliste H17)
  { id: 'pitot', name: 'Fahrtmesser (Pitot + Sensor)', group: 'av', m: 15, p: 0.1, d: 100, on: true, sched: 'always', cda: 1.5, x: 0.5, y: 0.6, z: 0.08 },
  { id: 'mppt', name: 'Solar-MPPT-Laderegler', group: 'av', m: 60, p: 0.5, d: 100, on: true, sched: 'always', cda: 0, x: 0.6, y: 0, z: 0 },
  { id: 'lights', name: 'Positions- und Blitzlichter', group: 'av', m: 30, p: 1.5, d: 100, on: true, sched: 'always', cda: 1, x: 0.62, y: 2.7, z: 0.15 },
  { id: 'heat', name: 'Akkuheizung (Heizfolie, thermostatisch)', group: 'av', m: 25, p: 4, d: 40, on: false, sched: 'night', cda: 0, x: 0.45, y: 0, z: 0 },
  { id: 'flarm', name: 'FLARM + ADS-B In + Remote ID', group: 'sich', m: 50, p: 1.4, d: 100, on: true, sched: 'always', cda: 2, x: 0.7, y: 0, z: 0 },
  { id: 'chute', name: 'Rettungsfallschirm (M2)', group: 'sich', m: 550, p: 0, d: 100, on: true, sched: 'always', cda: 0, x: 0.62, y: 0, z: 0 },
  { id: 'fts', name: 'Unabhängige Fallschirmauslösung', group: 'sich', m: 40, p: 0.3, d: 100, on: true, sched: 'always', cda: 0, x: 0.66, y: 0, z: 0 },
  { id: 'telem', name: 'Telemetriefunk 868 MHz', group: 'kom', m: 40, p: 1, d: 100, on: true, sched: 'always', cda: 2, x: 0.8, y: 0, z: 0 },
  { id: 'lte', name: 'LTE-Modem', group: 'kom', m: 60, p: 2.5, d: 100, on: true, sched: 'always', cda: 2, x: 0.85, y: 0, z: 0 },
  { id: 'irid', name: 'Iridium-Kurznachrichtenmodem (C2-Backup)', group: 'kom', m: 35, p: 1.5, d: 20, on: true, sched: 'always', cda: 1, x: 0.9, y: 0, z: 0 },
  { id: 'video', name: 'Video-Downlink (Dauerstream)', group: 'kom', m: 120, p: 7, d: 100, on: false, sched: 'mission', cda: 2, x: 0.4, y: 0, z: 0 },
  { id: 'ir', name: 'Radiometrische LWIR-Wärmebildkamera (640)', group: 'sens', m: 80, p: 1.2, d: 100, on: true, sched: 'mission', cda: 4, x: 0.12, y: 0, z: -0.05 },
  { id: 'rgb', name: 'RGB-Kamera, fest montiert', group: 'sens', m: 70, p: 2.5, d: 100, on: true, sched: 'day', cda: 3, x: 0.14, y: 0, z: -0.05 },
  { id: 'pm', name: 'Partikelsensor PM1 / 2,5 / 10', group: 'sens', m: 35, p: 0.35, d: 100, on: true, sched: 'mission', cda: 1, x: 0.2, y: 0, z: 0 },
  { id: 'gas', name: 'CO + CO₂ (NDIR) + Temp./Feuchte/Druck', group: 'sens', m: 50, p: 0.4, d: 100, on: true, sched: 'mission', cda: 1, x: 0.25, y: 0, z: 0 },
  { id: 'cpu', name: 'Edge-Rechner (Pi 5 + KI-Beschleuniger)', group: 'sens', m: 100, p: 6.1, p0: 3.8, d: 50, on: true, sched: 'mission', cda: 0, x: 0.35, y: 0, z: 0 },
  { id: 'gimbal', name: 'Gimbal EO/IR mit Zoom + Laser-Entfernungsmesser', group: 'sens', m: 650, p: 12, d: 100, on: false, sched: 'mission', cda: 45, x: 0.25, y: 0, z: -0.1, ext: true },
  { id: 'lrf', name: 'Laser-Entfernungsmesser-Modul (einzeln)', group: 'sens', m: 45, p: 1.5, d: 10, on: false, sched: 'mission', cda: 2, x: 0.16, y: 0, z: -0.05 },
  { id: 'ms', name: 'Multispektralkamera', group: 'sens', m: 250, p: 5, d: 100, on: false, sched: 'day', cda: 8, x: 0.3, y: 0, z: -0.05 },
  { id: 'lidar', name: 'LiDAR + präzises INS', group: 'sens', m: 400, p: 8, d: 100, on: false, sched: 'mission', cda: 25, x: 0.3, y: 0, z: -0.05 },
  { id: 'swir', name: 'SWIR-Kamera', group: 'sens', m: 220, p: 4.5, d: 100, on: false, sched: 'mission', cda: 5, x: 0.2, y: 0, z: -0.05 },
  { id: 'ais', name: 'AIS-Empfänger', group: 'mar', m: 40, p: 0.8, d: 100, on: false, sched: 'always', cda: 3, x: 0.9, y: 0, z: 0 },
  { id: 'pol', name: 'Polarisationskamera', group: 'mar', m: 100, p: 3, d: 100, on: false, sched: 'day', cda: 5, x: 0.2, y: 0, z: -0.05 },
  { id: 'sdr', name: 'SDR-Spektrummonitor', group: 'mar', m: 120, p: 4, d: 100, on: false, sched: 'mission', cda: 2, x: 0.8, y: 0, z: 0 }
];
// Längslage einer Komponente ohne gespeicherte Lage (ältere Stände): Vorgabe aus der Standardliste; der Fahrtmesser lag damals in der
// Nase (ohne gespeicherte Lage dort lassen, die Seitenlage fehlt ebenso)
const COMP_POS_OLD = { pitot: { x: 0.05, z: 0 } };
function compX(id) { const d = COMP_POS_OLD[id] || DEFAULT_COMPS.find(c => c.id === id); return d && fin(d.x) ? d.x : 0.5; }
function compZ(id) { const d = COMP_POS_OLD[id] || DEFAULT_COMPS.find(c => c.id === id); return d && fin(d.z) ? d.z : 0; }
// Komponente aus einem gespeicherten Stand oder einer Teamänderung: bekannte Felder mit gültigem Typ und Bereich, fehlende Lage aus der Vorgabe
function sanitizeComp(c) {
  const o = {
    id: String(c.id || 'own-' + Math.random().toString(36).slice(2, 8)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || 'own-' + Math.random().toString(36).slice(2, 8), name: String(c.name || 'Komponente').slice(0, 120), group: GROUPS.some(g => g[0] === c.group) ? c.group : 'own',
    m: fin(Number(c.m)) ? Number(c.m) : 0, p: fin(Number(c.p)) ? Number(c.p) : 0, p0: fin(Number(c.p0)) ? clamp(Number(c.p0), 0, Math.max(0, Number(c.p) || 0)) : 0, d: fin(Number(c.d)) ? clamp(Number(c.d), 0, 100) : 100, on: c.on !== false,
    sched: SCHED.some(x => x[0] === c.sched) ? c.sched : 'always', cda: fin(Number(c.cda)) ? Number(c.cda) : 0,
    x: fin(Number(c.x)) ? clamp(Number(c.x), -0.5, 6) : compX(c.id), y: fin(Number(c.y)) ? Number(c.y) : 0, z: fin(Number(c.z)) ? clamp(Number(c.z), -0.5, 1) : compZ(c.id)
  };
  if (typeof c.note === 'string' && c.note) o.note = c.note.slice(0, 1000);
  // Hüllmaß L × B × H in mm (Einbauprüfung in Gondel bzw. Rumpf; fehlt es, gilt ein Würfel aus der Masse) und außen angebaut
  if (Array.isArray(c.box) && c.box.length === 3 && c.box.every(v => fin(Number(v)) && Number(v) >= 0)) o.box = c.box.map(v => Math.min(5000, Number(v)));
  if (c.ext === true) o.ext = true;
  return o;
}
// Eingaben und Komponenten eines gespeicherten Stands (doc: { v, params, comps }) nach einer Regel für das Laden im Rechner (ui-base.js
// sanitize) und den CAD-Export ohne Browser (tools/cad_export.cjs): ältere Schlüssel umstellen (migrateParams), nur bekannte Eingaben mit
// dem Typ der Vorgabe (Zahl nur, wenn endlich; Wahrheitswert; sonst Text), Eingaben, die es damals noch nicht gab, wie damals gerechnet
// (paramsOld mit der Version doc.v), unbekanntes Profil → Vorgabe; Komponenten bereinigt (sanitizeComp), ohne Liste null (dann gilt die
// Vorgabe). raw: die umgestellten gespeicherten Eingaben (für Fragen wie „fehlt η_Bus?“)
function docInputs(doc) {
  const p = migrateParams((doc && doc.params) || {}), params = { ...DEFAULT_PARAMS };
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    const d = DEFAULT_PARAMS[k], v = p[k];
    if (v === undefined || v === null) continue;
    if (typeof d === 'number') { const x = Number(v); if (fin(x)) params[k] = x; }
    else if (typeof d === 'boolean') params[k] = !!v;
    else params[k] = String(v);
  }
  Object.assign(params, paramsOld(p, doc && doc.v));
  if (!AF.map.has(params.airfoil)) params.airfoil = DEFAULT_PARAMS.airfoil;
  if (!AF.map.has(params.tailAirfoil)) params.tailAirfoil = DEFAULT_PARAMS.tailAirfoil;
  const comps = doc && Array.isArray(doc.comps) ? doc.comps.filter(c => c && typeof c === 'object').map(sanitizeComp) : null;
  return { params, comps, raw: p };
}

// Solarmodule wie AtlantikSolar: Werte für den Knopf „Moduldaten wie AtlantikSolar“ (gleiche Quelle wie oben)
const ATLANTIK_MODULES = { cellType: 'e60', modType: 'strip', modCells: 6, modMin: 1, modEdge: 2, modGap: 3, cellGap: 2, cellEff: 23.7, laminateLoss: 0, solarAreal: 0.59, tempCoef: 0.3, cellHeat: 0.012, mpptEff: 97, solarGeom: 'profil' };

/* ---------- Referenzflugzeuge (Validierung) ----------
   ref: veröffentlichte Werte, gegen die das Modell geprüft wird. */
// Antrieb der Referenzen, soweit nicht veröffentlicht (Motor, Propellerform, Zellenzahl): die Vorgaben vom 02.12.2026 festgeschrieben,
// damit spätere Vorgaben die Validierung nicht unbemerkt verschieben (Masse, Startschub, Klappblatt über Grund)
const REF_ANTRIEB = { propGeom: 'design', propPitch: 0.391, propChord: 0.7, propBlades: 2, propFoil: 'qprop', motKv: 240, motR: 0.085, motI0: 0.9, motImax: 25, nCells: 6, cellV: 3.6, gearRatio: 1 };
const REFS = {
  atlantik: {
    name: 'AtlantikSolar AS-2 (ETH Zürich)',
    src: 'Oettershagen et al. 2017, J. Field Robotics 34, Tab. 4 (Massen gemessen); Werkzeug fw_conceptual_design (Leutenegger/ETH)',
    params: {
      span: 5.69, area: 1.735, planform: 'rect_taper', taper: 0.6, centerFrac: 0.7, washout: 0, dihedral: 2, airfoil: 'mh139f_xf', transition: 'free', battInWing: true,
      vH: 0.4, vV: 0.02, tailArm: 1.45, fusL: 0.9, fusD: 0.12, boomD: 0.025, kDrag: 0, kInt: 10,
      v: 8.6, vmax: 15, vGust: 15, turnFrac: 0, bank: 20, hAGL: 0, alt: 536, mAntrieb: 0.28,
      ...REF_ANTRIEB, propModel: 'model', propD: 0.66, etaProfile: 89, etaMotor: 80.6, etaEsc: 95, etaGear: 95,
      structMode: 'model', mZelle: 1.54, rugged: 0, splits: 'outer', splitEta: 0.42, mFusFix: 0.05, fusType: 'pod', tailType: 'cross', motorPos: 'nose', trimMode: 'wing', xWingLE: 0.3, xBatt: 0.3,
      landGear: 'belly', wBelly: 0, launch: 'hand', vHand: 8, wireModel: 'fix', mWireFix: 0.628, nAilSeg: 1,
      mBatt: 2.92, battSpec: 251, etaBus: 100, pEscIdle: 0, reserve: 0, battHealth: 100, battHeat: 30, battTempCoef: 0,
      solarMode: 'area', solarArea: 1.35, cellEff: 23.7, solarAreal: 0.622, solarGeom: 'flach', camberEta: 95, mpptEff: 97, laminateLoss: 0, wiringLoss: 0, soiling: 0, cellHeat: 0, tempCoef: 0.3,
      date: '2015-06-21', lat: 47.6, lon: 8.53, tz: 'auto', tMax: 25, tMin: 25, sky: 100, turbDay: 0, weather: 'clear', tStart: '08:00', tEnd: '20:00'
    },
    comps: [
      { id: 'as-av', name: 'Avionik + Nutzlast AtlantikSolar (ohne Kabel)', group: 'av', m: 592, p: 6, d: 100, on: true, sched: 'always', cda: 0 },
      { id: 'as-mppt', name: 'MPPT AtlantikSolar', group: 'av', m: 120, p: 0, d: 100, on: true, sched: 'always', cda: 0 }
    ],
    // Massen gemessen nach Oettershagen et al. 2017, Tab. 4: Avionik 1,22 kg = 592 g Geräte + 628 g Kabel und Beschläge, Struktur 1,52 kg
    ref: { mTotal: 6.92, mStruct: 1.52, mWire: 0.628, pProp: 35.8, pTotal: 41.8, tExc: 7.0 }
  },
  skysailor: {
    name: 'Sky-Sailor (ETH/EPFL, Noth)',
    src: 'Noth, Engel, Siegwart 2006 (Sky-Sailor-Paper, EPFL Infoscience 97522)',
    params: {
      span: 3.2, area: 0.776, planform: 'rect_taper', taper: 0.6, centerFrac: 0.6, washout: 0, airfoil: 'sd7037', transition: 'free',
      vH: 0.4, vV: 0.02, tailArm: 0.9, fusL: 0.6, fusD: 0.08, boomD: 0.015, kDrag: 0,
      v: 8.2, vmax: 14, vGust: 13, turnFrac: 0, hAGL: 0, alt: 500, mAntrieb: 0.25,
      ...REF_ANTRIEB, propModel: 'model', propD: 0.6, etaProfile: 85, etaMotor: 85, etaEsc: 95, etaGear: 92,
      structMode: 'model', rugged: 0, splits: 'center', mJoint: 0.03, mFusFix: 0.03, fusType: 'pod', tailType: 'cross', motorPos: 'nose', trimMode: 'wing', xWingLE: 0.2, xBatt: 0.2,
      landGear: 'belly', wBelly: 0, launch: 'hand', vHand: 7, nAilSeg: 1,
      mBatt: 1.2, battSpec: 173, etaBus: 100, pEscIdle: 0, reserve: 0, battHeat: 30, battTempCoef: 0,
      // 216 Siliziumzellen auf 0,512 m², also 23,7 cm² je Zelle (48,7 mm Kante): mit der Vorgabe E60 (153 cm²) wären es 17 große Zellen je
      // Flügelhälfte, die Solarleitungen für 4,5 A statt 0,7 A bemessen und das Flugzeug 44 g zu schwer
      cellType: 'custom', cellA: 48.7, cellD: 0, cellVmp: 0.58,
      solarMode: 'area', solarArea: 0.512, cellEff: 17, solarAreal: 0.4, solarGeom: 'flach', camberEta: 95, mpptEff: 97, laminateLoss: 0, wiringLoss: 0, soiling: 0, cellHeat: 0,
      date: '2008-06-21', lat: 47.4, lon: 8.5, tMax: 25, tMin: 15
    },
    comps: [{ id: 'ss-av', name: 'Avionik, MPPT, Nutzlast Sky-Sailor', group: 'av', m: 250, p: 2, d: 100, on: true, sched: 'always', cda: 0 }],
    ref: { mTotal: 2.5, mStruct: 0.6, pTotal: 13.2 }
  }
};
