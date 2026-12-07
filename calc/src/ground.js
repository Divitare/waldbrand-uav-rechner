/* ===================================================================
   Boden: Landung ohne Fahrwerk (Kufe oder verstärkter Rumpfboden),
   Hand- oder Katapultstart, Freigang des Propellers.
   - Landestoß nach Currey (Aircraft Landing Gear Design, 1988):
     aufzunehmende Arbeit E = m·v²/2 + (W − L)·δ, Kraftfaktor der Kufe
     N = E/(η·δ·W), Lastvielfaches am Schwerpunkt n = N + L/W.
     Flügelauftrieb beim Aufsetzen L = 2/3·W (CS-23.473).
     η: Blattfeder 0,5 (linear), Schaumstoff/Bauchschale 0,7.
   - Kufe als Blattfeder gleicher Festigkeit (Dreieck): Energiedichte
     σ²/(2E)·1/3; GFK-UD (E 40 GPa, Festigkeit 650 MPa × Abminderung).
   - Start: Punktmasse in der Längsebene (Anderson, Aircraft Performance
     and Design, 1999): m·dV/dt = T − D − W·sinγ, m·V·dγ/dt = L − W·cosγ;
     Auftriebsbeiwert auf 90 % von c_A,max begrenzt, Höchstschub aus dem
     Propeller-Kennfeld, Widerstand aus dem Flugzeugmodell. Katapult: Last
     längs der Schiene n_x = a/g + sin γ_S, Start am Schienenende.
   - Landung: Bodenlinie an Kufe bzw. Rumpfboden (unbelastet und voll
     eingefedert) für Propeller, Klappblatt und Unterseite (bau.js).
   =================================================================== */
// Start: Katapulthaken (kg, sitzt beim Massenposten der Landung), Schienenanfang über Grund (m), Handstart Abwurfhöhe (m) und
// Bahnwinkel (°); die Flugbahn gilt als Absturz, wenn sie unter LAUNCH_HMIN sinkt (m)
const HOOK_M = 0.03, LAUNCH_H0 = 1.2, HAND_H0 = 1.8, HAND_GAM0 = 5, LAUNCH_HMIN = 0.05;
function landingGear(C, m) {
  const P = C.P, v = Math.max(0.2, P.vSink), skid = P.landGear === 'skid';
  const d = Math.max(0.003, skid ? P.skidStroke : P.bellyStroke), eta = skid ? 0.5 : 0.7, LW = 2 / 3;
  const E = m * (v * v / 2 + (1 - LW) * G * d), nGear = E / (eta * d * m * G), nCG = nGear + LW;
  let mass, mSpring = 0;
  const hook = P.launch === 'catapult' ? HOOK_M : 0;
  if (skid) {
    const sa = 650e6 * P.matKnock / 100 / P.safety, u = sa * sa / (2 * 40e9) / 3;
    mSpring = E * 1950 / u; mass = mSpring + 0.04 + hook;
  } else mass = Math.max(0, P.wBelly) * P.fusD * Math.min(P.fusL, 1.2) + hook;
  return { skid, v, d, eta, E, nGear, nCG, mass, mSpring, cda: skid ? Math.max(0, P.skidCdA) / 1e4 : 0, hook };
}
// Klappgelenk der Blätter auf dem Spinnerradius (Ø 70 mm wie Spinner und Motorgondel) und Blattdicke an der Wurzel (m)
const SPIN_R = SPINNER_SK.d / 2, BLADE_T = 0.006;
// Bodenpunkt (x_B, z_B) bei der Landung, Rumpf um th Nase hoch: Kufe an der unbelasteten Kufensohle; Rumpfboden am tiefsten
// Punkt der gedrehten Unterseite (Nase hoch: hinten am Heckkegel)
function groundPoint(C, g, th) {
  if (C.P.landGear === 'skid') return [g.xSkid, g.zLow];
  const c = Math.cos(th), s = Math.sin(th); let b = [0, g.zLow], v0 = Infinity;
  for (const p of g.fus.st) { const v = p.bot * c - p.x * s; if (v < v0) { v0 = v; b = [p.x, p.bot]; } }
  return b;
}
// Bodenlinie: Höhe eines rumpffesten Punkts (x, z) über Grund, H = (z − z_B)·cos θ + (x_B − x)·sin θ. Voll eingefedert (comp)
// sitzt die Kufensohle um den Federweg höher am Rumpf; beim Rumpfboden liegt alles um den Eindrückweg tiefer
function groundLine(C, g, th, comp) {
  const P = C.P, c = Math.cos(th), s = Math.sin(th), v = (x, z) => z * c - x * s, [xB, zB] = groundPoint(C, g, th);
  const v0 = v(xB, zB) + (comp ? (P.landGear === 'skid' ? Math.max(0, P.skidStroke) * c : Math.max(0, P.bellyStroke)) : 0);
  return (x, z) => v(x, z) - v0;
}
// Angelegtes Klappblatt (wie im Prototyp-Skript klappblatt_p1.py des Teams, nicht in diesem Repository): Gerade vom Gelenk
// (Blattebene, Radius r_G) mit der Länge R − r_G, nach hinten an die Kontur dahinter gelegt: Tangente vom Gelenk an Rumpfnase + halbe
// Blattdicke, Winkel w zur Achse.
// Zugpropeller am Leitwerk: entlang der Motorgondel; Druckpropeller: nichts dahinter, die Blätter stehen gerade nach hinten
function foldedBlade(C, g) {
  const rG = SPIN_R, L = Math.max(0, g.R - rG), xg = g.xProp;
  if (C.cfg.mot !== 'nose') return { x: xg + L, r: C.cfg.mot === 'fin' && g.nac ? Math.max(rG, g.nac.d / 2 + BLADE_T / 2) : rG, w: 0 };
  let w = 0;
  for (let i = 1; i <= 120; i++) {
    const x = xg + L * i / 120, a = Math.atan2((x > 0 ? Math.max(0, g.zP - fusAt(g.fus, x).bot) : 0) + BLADE_T / 2 - rG, x - xg);
    if ((x - xg) / Math.cos(a) <= L) w = Math.max(w, a);
  }
  return { x: xg + L * Math.cos(w), r: rG + L * Math.sin(w), w };
}
// Freigang des Propellers bei der Landung (Rumpf um th Nase hoch): offen die untere Blattspitze, gefaltet Gelenk und Spitze des
// nach unten angelegten Blatts; je unbelastet und voll eingefedert. Offen unter 3 cm oder eingefedert unter 0: Klapppropeller
// nötig; gefaltet unbelastet unter 1 cm: Bodenberührung
function propClearance(C, thDeg) {
  const P = C.P, g = C.bal.g, th = (thDeg ?? P.landPitch) * DEG, H = groundLine(C, g, th, false), Hc = groundLine(C, g, th, true), fb = foldedBlade(C, g);
  const open = H(g.xProp, g.zP - g.R), openC = Hc(g.xProp, g.zP - g.R);
  const fold = h => Math.min(h(g.xProp, g.zP - SPIN_R), h(fb.x, g.zP - fb.r)), folded = fold(H), foldedC = fold(Hc);
  return { open, openC, folded, foldedC, fb, th: th * RAD, need: open < 0.03 || openC < 0 ? (folded < 0.01 ? 'strike' : 'fold') : 'free' };
}
// Start: Flugbahn nach dem Loslassen bzw. Verlassen der Schiene
function launchSim(C, V0, gam0, h0, rho, nu, CLmax) {
  const m = C.m, W = m * G, S = C.pf.S, CLm = 0.9 * CLmax, dt = 0.02, gT = 4 * DEG, out = [];
  let V = V0, gam = gam0, h = h0, x = 0, t = 0, hMin = h0, tSafe = null, Tmin = Infinity;
  const vSafe = 1.2 * Math.sqrt(2 * W / (rho * S * CLmax));
  while (t < 8) {
    const q = 0.5 * rho * V * V, T = Math.max(0, propMaxThrust(C, Math.max(V, 1.5), rho).T);
    const Lreq = W * Math.cos(gam) + m * V * 1.5 * (gT - gam), CL = clamp(Lreq / Math.max(1e-6, q * S), 0, CLm), L = CL * q * S;
    const D = aero(C, Math.max(V, 1), Math.max(0.02, L / W), rho, nu).Dtot * (V * V) / Math.max(1, V * V);
    const dV = (T - D) / m - G * Math.sin(gam), dg = (L - W * Math.cos(gam)) / (m * Math.max(V, 0.5));
    V = Math.max(0.5, V + dV * dt); gam += dg * dt; h += V * Math.sin(gam) * dt; x += V * Math.cos(gam) * dt; t += dt;
    Tmin = Math.min(Tmin, T);
    if (h < hMin) hMin = h;
    if (tSafe === null && V >= vSafe && gam > 0) tSafe = t;
    if (out.length < 400 && Math.round(t / dt) % 5 === 0) out.push([t, h, V, gam * RAD]);
    if (h <= 0) { hMin = Math.min(hMin, 0); break; }
    if (tSafe !== null && t > Math.max(4, tSafe + 2)) break;
  }
  return { hMin, tSafe, vSafe, pts: out, x, crash: hMin <= LAUNCH_HMIN, Tmin };
}
// Katapult: gleichmäßig beschleunigt auf V₀ = k·V_s über die Schiene s, n_x = a/g + sin γ_S ist die Last längs der Schiene
// (Beschleunigung plus Hangabtrieb); Start am Schienenende in 1,2 m + s·sin γ_S über Grund mit γ₀ = γ_S. E: Bewegungsenergie
// beim Lösen, Ecat mit der Hubarbeit auf der Schiene (m·g·s·sin γ_S). Handstart: V₀ = v_Hand, γ₀ = 5°, 1,8 m über Grund
function launchCheck(C) {
  const P = C.P, rho = rhoAt(P.alt, P.tMax), nu = nuAt(P.alt, P.tMax);
  const s = stallSpeed(C, 1), CLmax = s.CLmax, Vs = Math.sqrt(2 * C.m * G / (rho * C.pf.S * CLmax)), Vreq = P.vLaunchK * Vs;
  const T0 = propMaxThrust(C, Math.max(2, 0.6 * Vs), rho).T, TW = T0 / (C.m * G);
  if (P.launch === 'catapult') {
    const s0 = Math.max(0.3, P.launchRail), sg = Math.sin(P.launchAngle * DEG), a = Vreq * Vreq / (2 * s0), nx = a / G + sg, E = 0.5 * C.m * Vreq * Vreq, Ecat = E + C.m * G * s0 * sg;
    const sim = launchSim(C, Vreq, P.launchAngle * DEG, LAUNCH_H0 + s0 * sg, rho, nu, CLmax);
    return { kind: 'catapult', rho, Vs, Vreq, a, nx, E, Ecat, sim, TW, ok: !sim.crash && nx <= P.nLaunchMax, V0: Vreq };
  }
  const V0 = P.vHand, sim = launchSim(C, V0, HAND_GAM0 * DEG, HAND_H0, rho, nu, CLmax);
  return { kind: 'hand', rho, Vs, Vreq, V0, sim, TW, ok: !sim.crash && V0 >= 0.95 * Vs, short: V0 < Vreq };
}
