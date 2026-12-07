// Kopie von werkzeuge/datcom/step_geometrie.js im Projektordner (übernommen mit werkzeuge/datcom/uebernehmen.cjs,
// hier ohne den module.exports-Block). Änderungen bitte dort machen und neu übernehmen.
// Für calc/src/step.js im Rechner gilt: die Quelle (step_geometrie.js), uebernehmen.cjs und step_pruefen.cjs liegen im
// Projektordner des Teams, nicht im Rechner-Repository. calc/src/step.js nicht von Hand ändern; Herkunft siehe
// calc/data/LICENSE-DATCOM.txt.
/* step_geometrie.js – STEP-Leser (ISO 10303-21, AP203/AP214) für die aerodynamische Geometrie (Eingabe für DATCOM).
 *
 * Ohne Abhängigkeiten, läuft im Browser und in Node. Alle Funktionen beginnen mit "stp".
 * Koordinaten wie im Modell (bei unseren Modellen: x nach hinten ab Rumpfnase, y rechts, z oben); alle Längen in METERN,
 * Winkel in Grad (Ergebnisse) bzw. Radiant (intern).
 *
 * Ablauf:
 *   const m   = stpParse(text);                          // 1. Datei lesen (Entitäten nur indiziert, Parameter erst bei Bedarf)
 *   const asm = stpAssembly(m);                          // 2./3. Einheiten, Baugruppe, Teile mit Weltlage, Körper und Flächen
 *   const cls = stpClassify(asm, m);                     // 6. Zuordnung Flügel/Rumpf/HLW/SLW/Sonstiges (änderbar)
 *   const smp = stpSample(m, asm, {assignment: cls});    // 4./5. Flächen abtasten: Punktwolke (+ Normalen) je Teil
 *   const w   = stpLiftingSurface(smp, cls, 'wing');     // 7a. Tragfläche: Schnitte, Grundriss, Profile
 *   const f   = stpFuselage(smp, cls);                   // 7b. Rumpf: Querschnitte, DATCOM-Stationen
 *   oder alles zusammen: stpAnalyse(text, opts)
 *
 * Methoden in Kürze (Einzelheiten an den Funktionen):
 *  - Flächen werden in ihrem (u,v)-Parameterraum abgetastet: der äußere Rand (FACE_OUTER_BOUND) wird als Kantenzug
 *    abgetastet, in (u,v) zurückgerechnet (analytisch bzw. Gauß-Newton für B-Splines, Start aus einem Grobraster und
 *    entlang des Randes fortgesetzt), periodische Richtungen werden abgewickelt, und das Polygon wird mit einem
 *    versetzten Raster (~2 mm im Raum) gefüllt. Innere Ränder (Löcher, Schlitze, Bohrungen) werden ABSICHTLICH
 *    ignoriert: für die Außenkontur zählen sie als gefüllt. Ausnahme: zwei um die Periode laufende Ränder (Band).
 *  - Schnitte (Profile, Rumpfquerschnitte) entstehen aus einer dünnen Scheibe |s − s0| < δ um die Schnittebene. Jeder
 *    Punkt wird entlang seiner Fläche (Richtung aus der Normale) auf die Ebene gezogen, Kantenpunkte entlang ihrer Kante
 *    (Fehler 2. Ordnung in δ); so verschmiert die Scheibe weder Pfeilung noch V-Form, und die versetzten Rasterzeilen
 *    ergeben einen dichten Schnitt. Damit das Ziehen keine Fläche über ihr Ende verlängert, bleibt jeder gezogene Punkt im
 *    Hüllquader seiner Fläche und wird höchstens um die halbe mittlere Breite der Fläche gezogen (stpSlab).
 *  - Profil: Sehne = weitestes Punktpaar der konvexen Hülle (Nase = weitester Hüllpunkt von der Mitte der ggf. stumpfen
 *    Endleiste), Ober-/Unterseite als äußere Hüllkurve im Sehnensystem (an der Nase die Hülle selbst, sonst je Eimer der
 *    äußerste Punkt, Einbrüche > 0,05 mm durch fehlende Außenpunkte entfernt).
 *  - Grundriss je Hälfte: Knicke aus Vorderkante, Hinterkante und Höhe der Vorderkante; je Abschnitt Vorderkante und
 *    Tiefe linear, Einstellwinkel linear oder (wenn deutlich) mit Krümmung, Hinterkante daraus; robuste Ausgleichs-
 *    rechnung über 50 Schnitte je Hälfte plus Schnitte an den Knicken; Kennwerte je Abschnitt (DATCOM-Trapeze).
 *  - Rumpf: nur der Körper um die Mittelebene (stpCentralPart); seitlich getrennte Teile wie die Träger eines
 *    Doppelträgers zählen weder als Rumpfquerschnitt noch als Rumpf an der Wurzel von Flügel und Höhenleitwerk.
 *  - Abmessungen der Teile (Anzeige, Zuordnung nach Geometrie): Hüllquader aus einer groben Abtastung (stpBodyBoxes).
 *
 * Genauigkeit (step_pruefen.cjs im Projektordner an vier CATIA-Modellen, beide nicht im Rechner-Repository): Lagen und
 * Tiefen der Schnitte auf 0,01–0,05 mm, Winkel auf 0,005–0,02°, Fläche auf 0,03 %, Profilkontur auf 0,03 mm; Abweichungen
 * darüber stammen aus der CAD-Fläche selbst.
 */
'use strict';

// =====================================================================================================================
// 1. Parser für ISO 10303-21
// =====================================================================================================================

/** Dekodiert STEP-Zeichenketten-Escapes: \X2\hhhh…\X0\ (UTF-16), \X4\hhhhhhhh…\X0\ (Unicode), \X\hh (Latin-1),
 *  \S\c (c + 128), \P?\ (Codeseite, ignoriert), \\ → \. Das Verdoppeln von ' ist schon vorher aufgelöst.
 *  Roh eingebettetes UTF-8 (manche Schreiber, Datei als Latin-1 gelesen) wird ebenfalls zurückgewandelt. */
function stpDecodeString(s) {
  if (s.indexOf('\\') < 0) return stpFixUtf8(s);
  let out = '';
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c !== 92) { out += s[i++]; continue; }               // kein Backslash
    if (s.startsWith('\\X2\\', i)) {
      i += 4;
      while (i + 4 <= n && !s.startsWith('\\X0\\', i)) {
        out += String.fromCharCode(parseInt(s.substr(i, 4), 16));
        i += 4;
      }
      i += 4;
    } else if (s.startsWith('\\X4\\', i)) {
      i += 4;
      while (i + 8 <= n && !s.startsWith('\\X0\\', i)) {
        out += String.fromCodePoint(parseInt(s.substr(i, 8), 16));
        i += 8;
      }
      i += 4;
    } else if (s.startsWith('\\X\\', i)) {
      out += String.fromCharCode(parseInt(s.substr(i + 3, 2), 16));
      i += 5;
    } else if (s.startsWith('\\S\\', i)) {
      out += String.fromCharCode(s.charCodeAt(i + 3) + 128);
      i += 4;
    } else if (s.charCodeAt(i + 1) === 80 && s.charCodeAt(i + 3) === 92) {   // \P?\ Codeseite
      i += 4;
    } else if (s.charCodeAt(i + 1) === 92) {
      out += '\\';
      i += 2;
    } else {
      out += '\\';
      i += 1;
    }
  }
  return stpFixUtf8(out);
}

/** Roh-UTF-8, das als Latin-1 gelesen wurde (z. B. "FlÃ¼gel"), zurückwandeln; sonst unverändert. */
function stpFixUtf8(s) {
  if (!/[Â-ô][\u0080-¿]/.test(s) || typeof TextDecoder === 'undefined') return s;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 255) return s;
  try {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch (e) { return s; }
}

/** Liest einen Parameterwert ab Position i. Rückgabe [wert, neue Position].
 *  Abbildung: Zahl → number; Referenz #n → number n (der Aufrufer weiß aus dem Schema, wo Referenzen stehen);
 *  'text' → string; .ENUM. → '.ENUM.' bzw. .T./.F. → true/false (.U. → null); $ → null; * → '*';
 *  Liste → Array; getypter Wert TYP(…) → {type, v:[…]}. */
function stpParseValue(t, i) {
  let c = t.charCodeAt(i);
  while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++i);
  if (c === 35) {                                            // '#'
    let j = i + 1, v = 0;
    c = t.charCodeAt(j);
    while (c >= 48 && c <= 57) { v = v * 10 + (c - 48); c = t.charCodeAt(++j); }
    return [v, j];
  }
  if (c === 39) {                                            // Zeichenkette
    let j = i + 1, s = '', start = j;
    for (;;) {
      const k = t.indexOf("'", j);
      if (k < 0) { s += t.slice(start); j = t.length; break; }
      if (t.charCodeAt(k + 1) === 39) { s += t.slice(start, k + 1); j = k + 2; start = j; continue; }
      s += t.slice(start, k);
      j = k + 1;
      break;
    }
    return [stpDecodeString(s), j];
  }
  if (c === 40) {                                            // Liste
    const arr = [];
    let j = i + 1;
    for (;;) {
      c = t.charCodeAt(j);
      while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++j);
      if (c === 41) return [arr, j + 1];
      if (c === 44) { j++; continue; }
      if (j >= t.length) return [arr, j];
      const r = stpParseValue(t, j);
      arr.push(r[0]);
      j = r[1];
    }
  }
  if (c === 46) {                                            // .ENUM. (oder ".5" von nachlässigen Schreibern)
    const d = t.charCodeAt(i + 1);
    if (!(d >= 48 && d <= 57)) {
      const k = t.indexOf('.', i + 1);
      const e = t.slice(i, k + 1).toUpperCase();
      if (e === '.T.') return [true, k + 1];
      if (e === '.F.') return [false, k + 1];
      if (e === '.U.') return [null, k + 1];
      return [e, k + 1];
    }
  }
  if (c === 36) return [null, i + 1];                        // $
  if (c === 42) return ['*', i + 1];                         // *
  if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) {   // Zahl
    let j = i + 1;
    c = t.charCodeAt(j);
    while ((c >= 48 && c <= 57) || c === 46 || c === 69 || c === 101 || c === 45 || c === 43) c = t.charCodeAt(++j);
    return [parseFloat(t.slice(i, j)), j];
  }
  // getypter Parameter, z. B. LENGTH_MEASURE(0.005) oder PARAMETER_VALUE(1.)
  let j = i;
  while ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95) c = t.charCodeAt(++j);
  const type = t.slice(i, j).toUpperCase();
  while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++j);
  if (c === 40) {
    const r = stpParseValue(t, j);
    return [{ type, v: r[0] }, r[1]];
  }
  if (j === i) return [null, i + 1];                         // unbekanntes Zeichen: überspringen
  return [{ type, v: [] }, j];
}

/**
 * Liest eine STEP-Datei (Text). Die DATA-Sektion wird nur indiziert (Nummer, Typ, Lage der Parameter);
 * Parameter werden erst beim Zugriff gelesen (args) und zwischengespeichert (argsRaw ohne Zwischenspeicher).
 * Rückgabe: Modell {header, count, maxId, typeOf(id), args(id), argsRaw(id), part(id, typ), partTypes(id),
 * isComplex(id), byType(name), has(id), typeCounts(), clearCache()}.
 */
function stpParse(text, opts) {
  opts = opts || {};
  const t = text;
  const n = t.length;
  const header = { description: null, name: null, schema: null, raw: '' };
  const pos = t.indexOf('HEADER;');
  // erster DATA-Abschnitt nach dem Kopf: „DATA;“ oder (3. Ausgabe) „DATA('name', ('schema'));“
  const rx0 = /DATA\s*[;(]/g;
  rx0.lastIndex = pos < 0 ? 0 : Math.max(pos, t.indexOf('ENDSEC;', pos));
  const m0 = rx0.exec(t);
  if (!m0) throw new Error('STEP: keine DATA-Sektion gefunden (keine ISO-10303-21-Datei?)');
  const dataPos = t.indexOf(';', m0.index) - 4;              // so, dass dataPos + 5 hinter dem Semikolon liegt
  if (pos >= 0) {
    const hend = t.indexOf('ENDSEC;', pos);
    header.raw = t.slice(pos + 7, hend < 0 ? dataPos : hend);
    const hk = (name) => {
      const k = header.raw.indexOf(name + '(');
      if (k < 0) return null;
      try { return stpParseValue(header.raw, k + name.length)[0]; } catch (e) { return null; }
    };
    header.description = hk('FILE_DESCRIPTION');
    header.name = hk('FILE_NAME');
    header.schema = hk('FILE_SCHEMA');
  }
  // Indizes in wachsenden typisierten Feldern
  let cap = Math.max(1024, (n / 60) | 0);
  let ids = new Int32Array(cap), st = new Int32Array(cap), en = new Int32Array(cap), ty = new Int32Array(cap);
  const typeNames = [], typeIndex = new Map();
  const typeId = (name) => {
    let k = typeIndex.get(name);
    if (k === undefined) { k = typeNames.length; typeNames.push(name); typeIndex.set(name, k); }
    return k;
  };
  const complexTypes = new Map();        // Eintragsindex → Liste der Teiltypen
  let cnt = 0, maxId = 0;
  let i = dataPos + 5;
  for (;;) {
    // nächstes '#' am Anweisungsanfang suchen (Kommentare überspringen)
    let c = t.charCodeAt(i);
    while (i < n && c !== 35) {
      if (c === 47 && t.charCodeAt(i + 1) === 42) {        // /* Kommentar */
        const k = t.indexOf('*/', i + 2);
        i = k < 0 ? n : k + 2;
      } else if (c === 69 && t.startsWith('ENDSEC;', i)) {
        // weiterer DATA-Abschnitt (ISO 10303-21, 3. Ausgabe: DATA; bzw. DATA('name', ('schema'));)? sonst Ende
        const rx = /DATA\s*[;(]/g;
        rx.lastIndex = i + 7;
        const r = rx.exec(t), fin = t.indexOf('END-ISO-10303-21', i + 7);
        if (r && (fin < 0 || r.index < fin)) { const q = t.indexOf(';', r.index); i = q < 0 ? n : q + 1; }
        else { i = n; break; }
      } else i++;
      c = t.charCodeAt(i);
    }
    if (i >= n) break;
    // #id
    let j = i + 1, id = 0;
    c = t.charCodeAt(j);
    while (c >= 48 && c <= 57) { id = id * 10 + (c - 48); c = t.charCodeAt(++j); }
    while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++j);
    if (c !== 61) { i = j; continue; }                        // kein '=' → keine Instanz
    c = t.charCodeAt(++j);
    while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++j);
    let typ, pstart;
    let complex = false;
    if (c === 40) {                                          // komplexe Instanz (A(..)B(..))
      complex = true;
      typ = '';
      pstart = j;
    } else {
      const k0 = j;
      while ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95) c = t.charCodeAt(++j);
      typ = t.slice(k0, j).toUpperCase();
      while (c === 32 || c === 10 || c === 13 || c === 9) c = t.charCodeAt(++j);
      pstart = j;                                            // zeigt auf '('
    }
    // Ende der Anweisung: ';' außerhalb von Zeichenketten und Kommentaren
    let k = pstart;
    for (;;) {
      c = t.charCodeAt(k);
      if (c === 59) break;
      if (c === 39) {
        k++;
        for (;;) {
          const q = t.indexOf("'", k);
          if (q < 0) { k = n; break; }
          if (t.charCodeAt(q + 1) === 39) { k = q + 2; continue; }
          k = q + 1;
          break;
        }
        continue;
      }
      if (c === 47 && t.charCodeAt(k + 1) === 42) { const q = t.indexOf('*/', k + 2); k = q < 0 ? n : q + 2; continue; }
      if (k >= n) break;
      k++;
    }
    if (cnt >= cap) {
      cap *= 2;
      const grow = (a) => { const b = new Int32Array(cap); b.set(a); return b; };
      ids = grow(ids); st = grow(st); en = grow(en); ty = grow(ty);
    }
    ids[cnt] = id; st[cnt] = pstart; en[cnt] = k;
    if (complex) {
      // Teiltypen lesen: auf Tiefe 0 (innerhalb der äußeren Klammer) stehen NAME(…)
      const parts = [];
      let p = pstart + 1, depth = 0;
      while (p < k) {
        const cc = t.charCodeAt(p);
        if (cc === 39) {
          p++;
          for (;;) { const q = t.indexOf("'", p); if (q < 0) { p = k; break; } if (t.charCodeAt(q + 1) === 39) { p = q + 2; continue; } p = q + 1; break; }
          continue;
        }
        if (cc === 40) { depth++; p++; continue; }
        if (cc === 41) { depth--; p++; continue; }
        if (depth === 0 && ((cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122))) {
          const q0 = p;
          let c2 = cc;
          while (p < k && ((c2 >= 65 && c2 <= 90) || (c2 >= 97 && c2 <= 122) || (c2 >= 48 && c2 <= 57) || c2 === 95)) c2 = t.charCodeAt(++p);
          parts.push(t.slice(q0, p).toUpperCase());
          continue;
        }
        p++;
      }
      complexTypes.set(cnt, parts);
      ty[cnt] = typeId('(' + parts.join(' ') + ')');
    } else {
      ty[cnt] = typeId(typ);
    }
    if (id > maxId) maxId = id;
    cnt++;
    i = k + 1;
  }
  // Nummer → Eintrag
  let lookup = null, lookupMap = null;
  if (maxId < cnt * 8 + 100000) {
    lookup = new Int32Array(maxId + 1).fill(-1);
    for (let e = 0; e < cnt; e++) lookup[ids[e]] = e;
  } else {
    lookupMap = new Map();
    for (let e = 0; e < cnt; e++) lookupMap.set(ids[e], e);
  }
  const idx = (id) => {
    if (lookup) return id >= 0 && id < lookup.length ? lookup[id] : -1;
    const e = lookupMap.get(id);
    return e === undefined ? -1 : e;
  };
  const readArgs = (e) => {
    if (complexTypes.has(e)) {
      // (A(…) B(…) …): als Liste getypter Werte lesen
      const a = [];
      let p = st[e] + 1;
      const end = en[e];
      while (p < end) {
        const cc = t.charCodeAt(p);
        if ((cc >= 65 && cc <= 90) || (cc >= 97 && cc <= 122)) {
          const r = stpParseValue(t, p);
          a.push(r[0]);
          p = r[1];
        } else p++;
      }
      return a;
    }
    return stpParseValue(t, st[e])[0];
  };
  const cache = new Map();
  const byTypeCache = new Map();
  const model = {
    header, count: cnt, maxId,
    text: t,
    /** false, wenn das Dateiende „END-ISO-10303-21;“ fehlt (abgeschnittene Datei, z. B. unvollständiges Hochladen). */
    complete: t.lastIndexOf('END-ISO-10303-21') > dataPos,
    /** Typname der Instanz (bei komplexen Instanzen "(A B C)"). */
    typeOf(id) { const e = idx(id); return e < 0 ? null : typeNames[ty[e]]; },
    has(id) { return idx(id) >= 0; },
    isComplex(id) { const e = idx(id); return e >= 0 && complexTypes.has(e); },
    /** Teiltypen einer komplexen Instanz bzw. [Typ] einer einfachen. */
    partTypes(id) { const e = idx(id); if (e < 0) return []; return complexTypes.get(e) || [typeNames[ty[e]]]; },
    /** Parameter einer einfachen Instanz als Array; bei komplexen Instanzen eine Liste {type, v}. Zwischengespeichert. */
    args(id) {
      let a = cache.get(id);
      if (a !== undefined) return a;
      const e = idx(id);
      if (e < 0) return null;
      a = readArgs(e);
      cache.set(id, a);
      return a;
    },
    /** wie args, aber ohne Zwischenspeicher (für Massendaten wie Kontrollpunkte). */
    argsRaw(id) {
      const a = cache.get(id);
      if (a !== undefined) return a;
      const e = idx(id);
      return e < 0 ? null : readArgs(e);
    },
    /** Parameter des Teiltyps 'name' einer komplexen Instanz (oder der einfachen Instanz, wenn der Typ passt). */
    part(id, name) {
      const e = idx(id);
      if (e < 0) return null;
      if (!complexTypes.has(e)) return typeNames[ty[e]] === name ? this.args(id) : null;
      const a = this.args(id);
      for (const p of a) if (p && p.type === name) return p.v;
      return null;
    },
    /** Alle Nummern eines Typs (einfache Instanzen mit genau diesem Typ und komplexe, die ihn als Teil enthalten). */
    byType(name) {
      let r = byTypeCache.get(name);
      if (r) return r;
      r = [];
      const want = new Set();
      typeNames.forEach((tn, k) => {
        if (tn === name) want.add(k);
        else if (tn.charCodeAt(0) === 40 && tn.slice(1, -1).split(' ').indexOf(name) >= 0) want.add(k);
      });
      for (let e = 0; e < cnt; e++) if (want.has(ty[e])) r.push(ids[e]);
      byTypeCache.set(name, r);
      return r;
    },
    /** Alle vorkommenden Typen mit Anzahl. */
    typeCounts() {
      const c = new Map();
      for (let e = 0; e < cnt; e++) { const tn = typeNames[ty[e]]; c.set(tn, (c.get(tn) || 0) + 1); }
      return c;
    },
    /** Zwischenspeicher der gelesenen Parameter leeren (spart Speicher nach der Auswertung). */
    clearCache() { cache.clear(); },
  };
  return model;
}

/** Bequemer Zugriff: Parameter einer Instanz (siehe model.args). */
function stpArgs(model, id) { return model.args(id); }

// =====================================================================================================================
// 2. Einheiten
// =====================================================================================================================

const STP_SI_PREFIX = {
  '.EXA.': 1e18, '.PETA.': 1e15, '.TERA.': 1e12, '.GIGA.': 1e9, '.MEGA.': 1e6, '.KILO.': 1e3, '.HECTO.': 1e2, '.DECA.': 1e1,
  '.DECI.': 1e-1, '.CENTI.': 1e-2, '.MILLI.': 1e-3, '.MICRO.': 1e-6, '.NANO.': 1e-9, '.PICO.': 1e-12, '.FEMTO.': 1e-15, '.ATTO.': 1e-18,
};

/** Faktor einer Einheit auf die SI-Grundeinheit (Meter bzw. Radiant). Unterstützt SI_UNIT mit Vorsatz und
 *  CONVERSION_BASED_UNIT (z. B. INCH, FOOT, DEGREE) über die Maßangabe mit Einheit. */
function stpUnitFactor(model, unitId, depth) {
  depth = depth || 0;
  if (!unitId || depth > 5) return 1;
  const si = model.part(unitId, 'SI_UNIT');
  if (si) {
    const pre = si[0];
    return pre && STP_SI_PREFIX[pre] ? STP_SI_PREFIX[pre] : 1;
  }
  const cb = model.part(unitId, 'CONVERSION_BASED_UNIT');
  if (cb) {
    const meas = cb[1];
    const ma = model.args(meas);
    // LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4), #unit) bzw. PLANE_ANGLE_MEASURE_WITH_UNIT(…)
    let v = 1, u = null;
    if (model.isComplex(meas)) {
      for (const p of ma || []) {
        if (p && /MEASURE_WITH_UNIT$/.test(p.type)) { const val = p.v[0]; v = val && typeof val === 'object' ? val.v[0] : val; u = p.v[1]; }
      }
    } else if (Array.isArray(ma)) {
      const val = ma[0];
      v = val && typeof val === 'object' ? val.v[0] : (typeof val === 'number' ? val : 1);
      u = ma[1];
    }
    return (typeof v === 'number' ? v : 1) * stpUnitFactor(model, u, depth + 1);
  }
  return 1;
}

/** Längen- und Winkeleinheit eines Darstellungskontexts (GLOBAL_UNIT_ASSIGNED_CONTEXT).
 *  Rückgabe {length (m je Einheit), angle (rad je Einheit), lengthName, found}. */
function stpContextUnits(model, ctxId) {
  const res = { length: 0.001, angle: 1, lengthName: 'mm (Annahme)', found: false };
  if (!ctxId || !model.has(ctxId)) return res;
  const gu = model.part(ctxId, 'GLOBAL_UNIT_ASSIGNED_CONTEXT');
  if (!gu) return res;
  for (const u of gu[0] || []) {
    const types = model.partTypes(u);
    if (types.indexOf('LENGTH_UNIT') >= 0) {
      res.length = stpUnitFactor(model, u);
      res.found = true;
      const si = model.part(u, 'SI_UNIT');
      const cb = model.part(u, 'CONVERSION_BASED_UNIT');
      res.lengthName = si ? ((si[0] || '').replace(/\./g, '').toLowerCase() + 'metre') : (cb ? String(cb[0]) : '?');
    } else if (types.indexOf('PLANE_ANGLE_UNIT') >= 0) {
      res.angle = stpUnitFactor(model, u);
    }
  }
  return res;
}

// =====================================================================================================================
// 3. Kleine Vektor- und Matrixhilfen (3×4-Matrizen als Float64Array(12), zeilenweise: R | t)
// =====================================================================================================================

function stpMatIdentity() { return new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); }

/** Matrix aus Achsensystem: Spalten = Achsen x, y, z, Translation = Ursprung. */
function stpMatFromAxes(o, x, y, z) {
  return new Float64Array([x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]]);
}

function stpMatMul(a, b) {          // a · b
  const r = new Float64Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j];
    r[i * 4 + 3] = a[i * 4] * b[3] + a[i * 4 + 1] * b[7] + a[i * 4 + 2] * b[11] + a[i * 4 + 3];
  }
  return r;
}

function stpMatInv(a) {             // Inverse einer Starrkörpermatrix (R orthonormal): Rᵀ, −Rᵀt
  const r = new Float64Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 4 + j] = a[j * 4 + i];
  for (let i = 0; i < 3; i++) r[i * 4 + 3] = -(r[i * 4] * a[3] + r[i * 4 + 1] * a[7] + r[i * 4 + 2] * a[11]);
  return r;
}

function stpMatApply(m, p, out, o) {
  o = o || 0;
  const x = p[0], y = p[1], z = p[2];
  out[o] = m[0] * x + m[1] * y + m[2] * z + m[3];
  out[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
  out[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  return out;
}

function stpMatIsIdentity(m) {
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  for (let k = 0; k < 12; k++) if (Math.abs(m[k] - I[k]) > 1e-12) return false;
  return true;
}

/** 3×4-Matrix als 4×4 (zeilenweise, gewöhnliches Array). */
function stpMat4(m) { return [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1]; }

const stpV = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]),
  norm: (a) => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  dist: (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2),
};

/** Punkt (CARTESIAN_POINT) in Metern; s = Längenfaktor. */
function stpPoint(model, id, s) {
  const a = model.argsRaw(id);
  const c = a[1];
  return [c[0] * s, (c[1] || 0) * s, (c[2] || 0) * s];
}

function stpDirection(model, id) {
  const a = model.args(id);
  const c = a[1];
  return stpV.norm([c[0], c[1] || 0, c[2] || 0]);
}

/** Achsensystem (AXIS2_PLACEMENT_3D / _2D, AXIS1_PLACEMENT): {o, x, y, z} in Metern, orthonormal (wie ISO 10303-42). */
function stpPlacement(model, id, s) {
  const typ = model.typeOf(id);
  const a = model.args(id);
  const o = stpPoint(model, a[1], s);
  if (typ === 'AXIS2_PLACEMENT_2D') {
    const x = a[2] ? stpDirection(model, a[2]) : [1, 0, 0];
    return { o, x: [x[0], x[1], 0], y: [-x[1], x[0], 0], z: [0, 0, 1] };
  }
  if (typ === 'AXIS1_PLACEMENT') {
    const z = a[2] ? stpDirection(model, a[2]) : [0, 0, 1];
    const t = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const x = stpV.norm(stpV.sub(t, stpV.mul(z, stpV.dot(t, z))));
    return { o, x, y: stpV.cross(z, x), z };
  }
  const z = a[2] ? stpDirection(model, a[2]) : [0, 0, 1];
  const xr = a[3] ? stpDirection(model, a[3]) : (Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  let x = stpV.sub(xr, stpV.mul(z, stpV.dot(xr, z)));
  if (stpV.len(x) < 1e-12) x = Math.abs(z[0]) < 0.9 ? stpV.sub([1, 0, 0], stpV.mul(z, z[0])) : stpV.sub([0, 1, 0], stpV.mul(z, z[1]));
  x = stpV.norm(x);
  return { o, x, y: stpV.cross(z, x), z };
}

function stpPlacementMatrix(pl) { return stpMatFromAxes(pl.o, pl.x, pl.y, pl.z); }

// =====================================================================================================================
// 3b. Baugruppe: Produkte, Teile, Lage, Darstellungen, Körper, Flächen
// =====================================================================================================================

/** Name eines Produkts (PRODUCT.id, .name, .description). */
function stpProductInfo(model, productId) {
  const a = (productId && model.args(productId)) || [];
  return { id: a[0] || '', name: a[1] || '', description: a[2] || '' };
}

/**
 * Baugruppenstruktur auflösen.
 * Rückgabe {unit, unitName, instances:[{key, name, description, product, instancePath, transform (4×4 zeilenweise, m),
 *           matrix (Float64Array 12: lokal → Welt, m), bodies:[{key, id, type, name, faces, faceIds, matrix, unit, angle}]}],
 *           warnings, nFaces}.
 * Unterstützt: NEXT_ASSEMBLY_USAGE_OCCURRENCE + CONTEXT_DEPENDENT_SHAPE_REPRESENTATION mit
 * (REPRESENTATION_RELATIONSHIP … REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION … SHAPE_REPRESENTATION_RELATIONSHIP)
 * und ITEM_DEFINED_TRANSFORMATION oder CARTESIAN_TRANSFORMATION_OPERATOR_3D, verschachtelte Baugruppen, Mehrfach-
 * verwendung, MAPPED_ITEM (REPRESENTATION_MAP), SHAPE_REPRESENTATION_RELATIONSHIP ohne Transformation (Teil → ABSR/MSSR),
 * Darstellungen ohne Produkt (Notfall: ein Teil "Modell").
 */
function stpAssembly(model, opts) {
  opts = opts || {};
  const warnings = [];
  // --- Produkte und Produktdefinitionen
  const pdOfProduct = new Map(), productOfPd = new Map();
  const pdfToProduct = new Map();
  for (const tn of ['PRODUCT_DEFINITION_FORMATION', 'PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE']) {
    for (const id of model.byType(tn)) pdfToProduct.set(id, model.args(id)[2]);
  }
  const pdTypes = ['PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS'];
  const pdIds = [];
  for (const tn of pdTypes) for (const id of model.byType(tn)) pdIds.push(id);
  for (const pd of pdIds) {
    const a = model.args(pd);
    const pdf = a[2];
    const prod = pdfToProduct.get(pdf);
    if (prod) { productOfPd.set(pd, prod); if (!pdOfProduct.has(prod)) pdOfProduct.set(prod, pd); }
  }
  // --- Formdefinitionen: PDS (definition = PD oder NAUO) → Darstellung(en)
  const pdsOf = new Map();               // PD/NAUO → [PDS]
  for (const id of model.byType('PRODUCT_DEFINITION_SHAPE')) {
    const def = model.args(id)[2];
    if (!pdsOf.has(def)) pdsOf.set(def, []);
    pdsOf.get(def).push(id);
  }
  const repsOfPds = new Map();
  const mainReps = new Set();            // Darstellungen, die über SHAPE_DEFINITION_REPRESENTATION zu einem Produkt gehören
  for (const id of model.byType('SHAPE_DEFINITION_REPRESENTATION')) {
    const a = model.args(id);
    if (!repsOfPds.has(a[0])) repsOfPds.set(a[0], []);
    repsOfPds.get(a[0]).push(a[1]);
    mainReps.add(a[1]);
  }
  const repsOfPd = (pd) => {
    const r = [];
    for (const pds of pdsOf.get(pd) || []) for (const rep of repsOfPds.get(pds) || []) r.push(rep);
    return r;
  };
  // --- Beziehungen zwischen Darstellungen ohne Transformation (Teil-Darstellung ↔ Geometrie-Darstellung)
  const plainRel = new Map();            // rep → [rep]
  const relIds = new Set([...model.byType('SHAPE_REPRESENTATION_RELATIONSHIP'), ...model.byType('REPRESENTATION_RELATIONSHIP')]);
  for (const id of relIds) {
    let rr = model.part(id, 'REPRESENTATION_RELATIONSHIP');
    if (!rr && model.typeOf(id) === 'SHAPE_REPRESENTATION_RELATIONSHIP') rr = model.args(id);
    if (!rr) continue;
    if (model.part(id, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION')) continue;
    const rep1 = rr[2], rep2 = rr[3];
    if (!plainRel.has(rep1)) plainRel.set(rep1, []);
    if (!plainRel.has(rep2)) plainRel.set(rep2, []);
    plainRel.get(rep1).push(rep2);
    plainRel.get(rep2).push(rep1);
  }
  // --- Darstellung: Einheiten, Elemente
  const repInfo = new Map();
  const repData = (rep) => {
    let r = repInfo.get(rep);
    if (r) return r;
    const a = model.args(rep) || [];
    const units = stpContextUnits(model, a[2]);
    r = { id: rep, type: model.typeOf(rep), name: a[0], items: Array.isArray(a[1]) ? a[1] : [], units };
    repInfo.set(rep, r);
    return r;
  };
  // Transformation: Matrix, die Koordinaten der Darstellung 'from' in die Darstellung 'to' bringt (Meter)
  const opMatrix = (op, repFrom, repTo) => {
    const tp = model.typeOf(op);
    if (tp === 'ITEM_DEFINED_TRANSFORMATION') {
      const a = model.args(op);
      const it1 = a[2], it2 = a[3];
      const dFrom = repData(repFrom), dTo = repData(repTo);
      // Normalfall (CATIA u. a.): item1 ∈ rep_1 (Kind), item2 ∈ rep_2 (Eltern); vertauscht, wenn die Zugehörigkeit es zeigt
      let pFrom = it1, pTo = it2;
      if (dFrom.items.indexOf(it2) >= 0 && dTo.items.indexOf(it1) >= 0 && !(dFrom.items.indexOf(it1) >= 0)) { pFrom = it2; pTo = it1; }
      const mFrom = stpPlacementMatrix(stpPlacement(model, pFrom, dFrom.units.length));
      const mTo = stpPlacementMatrix(stpPlacement(model, pTo, dTo.units.length));
      return stpMatMul(mTo, stpMatInv(mFrom));
    }
    if (tp === 'CARTESIAN_TRANSFORMATION_OPERATOR_3D' || (model.isComplex(op) && model.part(op, 'CARTESIAN_TRANSFORMATION_OPERATOR'))) {
      let a = model.args(op);
      // (name, description, axis1, axis2, local_origin, scale, axis3); komplexe Form: Teile zusammensetzen
      if (model.isComplex(op)) {
        const c = model.part(op, 'CARTESIAN_TRANSFORMATION_OPERATOR') || [];
        const c3 = model.part(op, 'CARTESIAN_TRANSFORMATION_OPERATOR_3D') || [];
        a = ['', '', c[0], c[1], c[2], c[3], c3[0]];
      }
      const s = repData(repTo).units.length;
      const o = stpPoint(model, a[4], s);
      const x = a[2] ? stpDirection(model, a[2]) : [1, 0, 0];
      const zz = a[6] ? stpDirection(model, a[6]) : [0, 0, 1];
      const y = stpV.norm(stpV.cross(zz, x));
      const z = stpV.cross(x, y);
      if (typeof a[5] === 'number' && Math.abs(a[5] - 1) > 1e-9) warnings.push(`Transformation #${op}: Maßstab ${a[5]} ignoriert`);
      return stpMatFromAxes(o, x, y, z);
    }
    warnings.push(`Transformation #${op} vom Typ ${tp} nicht unterstützt (Einheitsmatrix angenommen)`);
    return stpMatIdentity();
  };
  // --- Kinder je Produktdefinition (NAUO) mit der Transformation (Kind → Eltern)
  const childrenOf = new Map();
  const isChild = new Set();
  const cdsrByPds = new Map();
  for (const id of model.byType('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION')) {
    const a = model.args(id);
    cdsrByPds.set(a[1], a[0]);
  }
  for (const nauo of model.byType('NEXT_ASSEMBLY_USAGE_OCCURRENCE')) {
    const a = model.args(nauo);
    const parent = a[3], child = a[4];
    isChild.add(child);
    let matrix = stpMatIdentity();
    let found = false;
    for (const pds of pdsOf.get(nauo) || []) {
      const rel = cdsrByPds.get(pds);
      if (!rel) continue;
      const rr = model.part(rel, 'REPRESENTATION_RELATIONSHIP');
      const rrwt = model.part(rel, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION');
      if (!rr || !rrwt) continue;
      // rep_1/rep_2: welche gehört zum Kind?
      const childReps = new Set(repsOfPd(child));
      let repChild = rr[2], repParent = rr[3];
      if (!childReps.has(repChild) && childReps.has(repParent)) { repChild = rr[3]; repParent = rr[2]; }
      matrix = opMatrix(rrwt[0], repChild, repParent);
      found = true;
      break;
    }
    if (!found) warnings.push(`Baugruppenbeziehung ${a[0] || '#' + nauo}: keine Lage gefunden (Einheitsmatrix)`);
    if (!childrenOf.has(parent)) childrenOf.set(parent, []);
    childrenOf.get(parent).push({ nauo, child, matrix, name: a[1] || a[0] || '' });
  }
  // --- Geometrische Elemente einer Produktdefinition (über SRR ohne Transformation und MAPPED_ITEM)
  const BODY_TYPES = new Set(['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'SHELL_BASED_SURFACE_MODEL', 'FACETED_BREP',
    'FACE_BASED_SURFACE_MODEL', 'CLOSED_SHELL', 'OPEN_SHELL', 'ADVANCED_FACE', 'FACE_SURFACE']);
  const collectBodies = (reps, baseMatrix) => {
    // Rückgabe [{bodyId, matrix, unit, angle, rep}]
    const out = [];
    const seen = new Set();
    const own = new Set(reps);
    const stack = reps.map((r) => ({ rep: r, m: baseMatrix }));
    while (stack.length) {
      const { rep, m } = stack.pop();
      const key = rep + ':' + (m === baseMatrix ? 'b' : Array.from(m).join(','));
      if (seen.has(key)) continue;
      seen.add(key);
      const d = repData(rep);
      for (const it of d.items) {
        const typ = model.typeOf(it);
        if (!typ) continue;
        if (BODY_TYPES.has(typ)) out.push({ bodyId: it, matrix: m, unit: d.units.length, angle: d.units.angle, rep });
        else if (typ === 'MAPPED_ITEM') {
          const ma = model.args(it);
          const map = model.args(ma[1]);              // REPRESENTATION_MAP(mapping_origin, mapped_representation)
          const target = ma[2];
          const repM = map[1];
          const dm = repData(repM);
          const mo = stpPlacementMatrix(stpPlacement(model, map[0], dm.units.length));
          const mt = model.typeOf(target) === 'AXIS2_PLACEMENT_3D'
            ? stpPlacementMatrix(stpPlacement(model, target, d.units.length)) : opMatrix(target, repM, rep);
          stack.push({ rep: repM, m: stpMatMul(m, stpMatMul(mt, stpMatInv(mo))) });
        }
      }
      // Geometrie-Darstellungen ohne Transformation; nie in die Haupt-Darstellung eines anderen Produkts wechseln
      for (const r2 of plainRel.get(rep) || []) if (own.has(r2) || !mainReps.has(r2)) stack.push({ rep: r2, m });
    }
    return out;
  };
  // --- Durchlauf ab den Wurzeln
  const instances = [];
  const roots = pdIds.filter((pd) => !isChild.has(pd));
  const walk = (pd, matrix, pathNames, depth) => {
    if (depth > 30) { warnings.push('Baugruppe zu tief verschachtelt (Zyklus?)'); return; }
    const prod = productOfPd.get(pd);
    const info = prod ? stpProductInfo(model, prod) : { id: '#' + pd, name: '', description: '' };
    const reps = repsOfPd(pd);
    const bodies = collectBodies(reps, matrix);
    if (bodies.length) {
      const inst = {
        key: 'i' + instances.length,
        name: info.id || info.name || ('#' + pd),
        product: info,
        description: info.description,
        instancePath: pathNames.join(' / '),
        matrix,
        transform: stpMat4(matrix),
        bodies: [],
      };
      const seenB = new Set();
      for (const b of bodies) {
        const sig = b.bodyId + ':' + Array.from(b.matrix).join(',');
        if (seenB.has(sig)) continue;
        seenB.add(sig);
        inst.bodies.push(stpBodyInfo(model, b.bodyId, inst.key + '/b' + inst.bodies.length, b.matrix, b.unit, b.angle));
      }
      instances.push(inst);
    }
    for (const ch of childrenOf.get(pd) || []) {
      walk(ch.child, stpMatMul(matrix, ch.matrix), pathNames.concat([ch.name]), depth + 1);
    }
  };
  for (const r of roots) walk(r, stpMatIdentity(), [stpProductInfo(model, productOfPd.get(r) || 0).id || '#' + r], 0);
  // --- Notfall: Formkörper ohne Produktstruktur
  if (!instances.length) {
    const reps = [...model.byType('ADVANCED_BREP_SHAPE_REPRESENTATION'), ...model.byType('MANIFOLD_SURFACE_SHAPE_REPRESENTATION'),
      ...model.byType('SHAPE_REPRESENTATION'), ...model.byType('FACETED_BREP_SHAPE_REPRESENTATION')];
    const bodies = collectBodies(reps, stpMatIdentity());
    if (bodies.length) {
      const inst = { key: 'i0', name: 'Modell', product: { id: 'Modell', name: '', description: '' }, description: '', instancePath: '',
        matrix: stpMatIdentity(), transform: stpMat4(stpMatIdentity()), bodies: [] };
      const seenB = new Set();
      bodies.forEach((b) => {
        if (seenB.has(b.bodyId)) return;
        seenB.add(b.bodyId);
        inst.bodies.push(stpBodyInfo(model, b.bodyId, 'i0/b' + inst.bodies.length, b.matrix, b.unit, b.angle));
      });
      instances.push(inst);
      warnings.push('Keine Produktstruktur gefunden: alle Körper als ein Teil gelesen');
    }
  }
  // Längeneinheit (häufigste)
  const unitCount = new Map();
  for (const inst of instances) for (const b of inst.bodies) unitCount.set(b.unit, (unitCount.get(b.unit) || 0) + 1);
  let unit = 0.001, best = -1;
  for (const [u, c] of unitCount) if (c > best) { best = c; unit = u; }
  if (unitCount.size > 1) warnings.push('Mehrere Längeneinheiten in der Datei: ' + [...unitCount.keys()].join(', '));
  let nFaces = 0;
  for (const inst of instances) for (const b of inst.bodies) nFaces += b.faceIds.length;
  if (model.complete === false) warnings.push('Datei unvollständig: „END-ISO-10303-21;“ fehlt (abgeschnitten?) – Teile oder Baugruppe können fehlen');
  if (!nFaces) warnings.push('Keine Flächen gefunden (weder Volumen noch Flächenmodelle über die Produktstruktur erreichbar)');
  const unitName = Math.abs(unit - 0.001) < 1e-12 ? 'mm' : Math.abs(unit - 0.0254) < 1e-9 ? 'inch' : Math.abs(unit - 1) < 1e-12 ? 'm' : unit + ' m';
  return { unit, unitName, instances, warnings, nFaces };
}

/** Körper: Name und Flächenliste (äußere Schale; Hohlräume von BREP_WITH_VOIDS werden ignoriert). */
function stpBodyInfo(model, bodyId, key, matrix, unit, angle) {
  const typ = model.typeOf(bodyId);
  const a = model.args(bodyId);
  let name = a[0] || '';
  const shells = [];
  if (typ === 'MANIFOLD_SOLID_BREP' || typ === 'FACETED_BREP' || typ === 'BREP_WITH_VOIDS') shells.push(a[1]);
  else if (typ === 'SHELL_BASED_SURFACE_MODEL' || typ === 'FACE_BASED_SURFACE_MODEL') for (const s of a[1]) shells.push(s);
  else if (typ === 'CLOSED_SHELL' || typ === 'OPEN_SHELL') shells.push(bodyId);
  const faceIds = [];
  const shellNames = [];
  if (typ === 'ADVANCED_FACE' || typ === 'FACE_SURFACE') faceIds.push(bodyId);
  for (const s0 of shells) {
    let s = s0;
    if (model.typeOf(s) === 'ORIENTED_CLOSED_SHELL' || model.typeOf(s) === 'ORIENTED_OPEN_SHELL') s = model.args(s)[2];
    const sa = model.args(s);
    if (!sa) continue;
    if (sa[0] && sa[0] !== 'NONE') shellNames.push(sa[0]);
    const fl = sa[1];
    if (Array.isArray(fl)) for (const f of fl) {
      const ft = model.typeOf(f);
      if (ft === 'ORIENTED_FACE') faceIds.push(model.args(f)[2]);
      else faceIds.push(f);
    }
  }
  if ((!name || name === 'NONE') && shellNames.length) name = shellNames[0];
  return { key, id: bodyId, type: typ, name: name || typ + ' #' + bodyId, matrix, unit, angle: angle || 1, faceIds, faces: faceIds };
}

// =====================================================================================================================
// 4. Geometrie: B-Splines, Kurven, Flächen (Auswertung, Ableitung, Rückrechnung)
//    Kurven: ev(t, r) schreibt Punkt r[0..2] und Ableitung r[3..5] (Meter, lokale Koordinaten).
//    Flächen: ev(u, v, r) schreibt Punkt r[0..2], ∂/∂u r[3..5], ∂/∂v r[6..8]; inv(P, start) → [u, v, Abstand].
// =====================================================================================================================

const STP_TWO_PI = 2 * Math.PI;

/** Knotenvektor aus Vielfachheiten und Knotenwerten. */
function stpKnots(mults, knots) {
  let n = 0;
  for (const k of mults) n += k;
  const U = new Float64Array(n);
  let i = 0;
  for (let k = 0; k < knots.length; k++) for (let r = 0; r < mults[k]; r++) U[i++] = knots[k];
  return U;
}

/** Knotenvektor für UNIFORM_…, QUASI_UNIFORM_… und BEZIER_… (ISO 10303-42). */
function stpImpliedKnots(nCtrl, p, kind) {
  const m = nCtrl + p + 1, U = new Float64Array(m);
  if (kind === 'UNIFORM') { for (let i = 0; i < m; i++) U[i] = i - p; return U; }
  if (kind === 'QUASI_UNIFORM') { for (let i = 0; i < m; i++) U[i] = Math.min(Math.max(i - p, 0), nCtrl - p); return U; }
  // BEZIER (stückweise): Enden p+1-fach, innen p-fach
  const segs = Math.max(1, Math.round((nCtrl - 1) / p));
  let i = 0;
  for (let k = 0; k <= segs; k++) {
    const mult = (k === 0 || k === segs) ? p + 1 : p;
    for (let r = 0; r < mult && i < m; r++) U[i++] = k;
  }
  while (i < m) U[i++] = segs;
  return U;
}

/** Knotenspanne: U[s] ≤ u < U[s+1] (n = Anzahl Kontrollpunkte − 1). */
function stpSpan(n, p, u, U) {
  if (u >= U[n + 1]) return n;
  if (u <= U[p]) return p;
  let lo = p, hi = n + 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (u < U[mid]) hi = mid; else lo = mid; }
  return lo;
}

/** Basisfunktionen N[0..p] und erste Ableitungen dN[0..p] in der Spanne i (Piegl/Tiller A2.3, n = 1). */
function stpBasisD1(i, u, p, U, N, dN, ndu, left, right) {
  const P1 = p + 1;
  ndu[0] = 1;
  for (let j = 1; j <= p; j++) {
    left[j] = u - U[i + 1 - j];
    right[j] = U[i + j] - u;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      const lo = right[r + 1] + left[j - r];
      ndu[j * P1 + r] = lo;
      const temp = lo !== 0 ? ndu[r * P1 + j - 1] / lo : 0;
      ndu[r * P1 + j] = saved + right[r + 1] * temp;
      saved = left[j - r] * temp;
    }
    ndu[j * P1 + j] = saved;
  }
  for (let j = 0; j <= p; j++) N[j] = ndu[j * P1 + p];
  if (p === 0) { dN[0] = 0; return; }
  for (let r = 0; r <= p; r++) {
    let d = 0;
    if (r >= 1) { const den = ndu[p * P1 + r - 1]; if (den !== 0) d += ndu[(r - 1) * P1 + p - 1] / den; }
    if (r <= p - 1) { const den = ndu[p * P1 + r]; if (den !== 0) d -= ndu[r * P1 + p - 1] / den; }
    dN[r] = p * d;
  }
}

/** Daten einer B-Spline-Kurve oder -Fläche lesen (einfache und komplexe Instanzen, rational, UNIFORM/QUASI_UNIFORM/BEZIER). */
function stpBsplineData(model, id, surface) {
  const types = model.partTypes(id);
  const kindOf = (tps) => {
    for (const k of ['QUASI_UNIFORM', 'UNIFORM', 'BEZIER']) if (tps.indexOf(k + (surface ? '_SURFACE' : '_CURVE')) >= 0) return k;
    return null;
  };
  let base, kn = null, w = null, kind = null;
  if (!model.isComplex(id)) {
    const a = model.args(id);
    if (surface) { base = a.slice(1, 8); if (types[0] === 'B_SPLINE_SURFACE_WITH_KNOTS') kn = a.slice(8, 12); }
    else { base = a.slice(1, 6); if (types[0] === 'B_SPLINE_CURVE_WITH_KNOTS') kn = a.slice(6, 8); }
    if (!kn) kind = kindOf(types);
  } else {
    base = model.part(id, surface ? 'B_SPLINE_SURFACE' : 'B_SPLINE_CURVE');
    kn = model.part(id, surface ? 'B_SPLINE_SURFACE_WITH_KNOTS' : 'B_SPLINE_CURVE_WITH_KNOTS');
    if (!kn) kind = kindOf(types);
    const r = model.part(id, surface ? 'RATIONAL_B_SPLINE_SURFACE' : 'RATIONAL_B_SPLINE_CURVE');
    if (r) w = r[0];
  }
  if (!base) throw new Error('B-Spline #' + id + ' ohne Grunddaten');
  if (!kn && !kind) throw new Error('B-Spline #' + id + ' ohne Knotenvektor');
  return { base, kn, w, kind };
}

/** Kontrollpunkte (Liste von CARTESIAN_POINT-Nummern) → Float64Array xyz in Metern. */
function stpCtrlPoints(model, ids, s, out, off) {
  for (let k = 0; k < ids.length; k++) {
    const c = model.argsRaw(ids[k])[1];
    out[off + 3 * k] = c[0] * s; out[off + 3 * k + 1] = (c[1] || 0) * s; out[off + 3 * k + 2] = (c[2] || 0) * s;
  }
}

/** Gemeinsame Rückrechnung (Gauß-Newton mit Schrittdämpfung) für Flächen: nächster Punkt ab (u, v). */
function stpSurfPolish(S, P, u, v, maxIt) {
  const r = S._r || (S._r = new Float64Array(9)), q = S._q || (S._q = new Float64Array(9));
  S.ev(u, v, r);
  let d2 = (r[0] - P[0]) ** 2 + (r[1] - P[1]) ** 2 + (r[2] - P[2]) ** 2;
  const uSpan = isFinite(S.u1 - S.u0) ? S.u1 - S.u0 : Infinity, vSpan = isFinite(S.v1 - S.v0) ? S.v1 - S.v0 : Infinity;
  for (let it = 0; it < (maxIt || 25); it++) {
    if (d2 < 1e-26) break;
    const ex = r[0] - P[0], ey = r[1] - P[1], ez = r[2] - P[2];
    const a11 = r[3] * r[3] + r[4] * r[4] + r[5] * r[5], a12 = r[3] * r[6] + r[4] * r[7] + r[5] * r[8], a22 = r[6] * r[6] + r[7] * r[7] + r[8] * r[8];
    const g1 = r[3] * ex + r[4] * ey + r[5] * ez, g2 = r[6] * ex + r[7] * ey + r[8] * ez;
    const det = a11 * a22 - a12 * a12;
    let du = 0, dv = 0;
    if (a11 > 0 && a22 > 0 && det > 1e-10 * a11 * a22) { du = -(g1 * a22 - g2 * a12) / det; dv = -(a11 * g2 - a12 * g1) / det; }
    else if (a22 > 0 && a22 >= a11) dv = -g2 / a22;          // u entartet (Pol)
    else if (a11 > 0) du = -g1 / a11;                         // v entartet
    else break;
    if (Math.abs(du) > 0.5 * uSpan) du = Math.sign(du) * 0.5 * uSpan;
    if (Math.abs(dv) > 0.5 * vSpan) dv = Math.sign(dv) * 0.5 * vSpan;
    let lam = 1, improved = false;
    for (let h = 0; h < 10; h++) {
      let un = u + lam * du, vn = v + lam * dv;
      if (!S.uPer) un = un < S.u0 ? S.u0 : un > S.u1 ? S.u1 : un;
      if (!S.vPer) vn = vn < S.v0 ? S.v0 : vn > S.v1 ? S.v1 : vn;
      S.ev(un, vn, q);
      const dn = (q[0] - P[0]) ** 2 + (q[1] - P[1]) ** 2 + (q[2] - P[2]) ** 2;
      if (dn < d2) { u = un; v = vn; d2 = dn; r.set(q); improved = true; break; }
      lam *= 0.5;
    }
    if (!improved) break;
    const tol = 1e-12;
    if (Math.abs(lam * du) <= tol * (1 + Math.abs(u)) && Math.abs(lam * dv) <= tol * (1 + Math.abs(v))) break;
  }
  return [u, v, Math.sqrt(d2)];
}

/** Grobraster einer Fläche für Startwerte der Rückrechnung (Parameterwerte je Knotenspanne verteilt). */
function stpSurfGrid(S, us, vs) {
  const nu = us.length, nv = vs.length, pts = new Float64Array(nu * nv * 3), r = new Float64Array(9);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    S.ev(us[i], vs[j], r);
    const k = 3 * (i * nv + j);
    pts[k] = r[0]; pts[k + 1] = r[1]; pts[k + 2] = r[2];
  }
  return { us, vs, pts };
}

/** Rückrechnung mit Startwert (Fortsetzung) und Grobraster als Rückfall. */
function stpSurfInvGrid(S, P, start) {
  let best = null;
  if (start) {
    best = stpSurfPolish(S, P, start[0], start[1], 25);
    if (best[2] < S.tolGood) return best;
  }
  if (!S._grid) S._grid = stpSurfGrid(S, S.gridU(), S.gridV());
  const G = S._grid, nv = G.vs.length, pts = G.pts;
  // die drei nächsten Rasterpunkte probieren
  const cand = [[Infinity, -1], [Infinity, -1], [Infinity, -1]];
  for (let k = 0, m = pts.length / 3; k < m; k++) {
    const d = (pts[3 * k] - P[0]) ** 2 + (pts[3 * k + 1] - P[1]) ** 2 + (pts[3 * k + 2] - P[2]) ** 2;
    if (d < cand[2][0]) { cand[2] = [d, k]; cand.sort((a, b) => a[0] - b[0]); }
  }
  for (const [d, k] of cand) {
    if (k < 0) continue;
    const r = stpSurfPolish(S, P, G.us[(k / nv) | 0], G.vs[k % nv], 40);
    if (!best || r[2] < best[2]) best = r;
    if (best[2] < S.tolGood) break;
  }
  return best;
}

/** Parameterwerte für das Grobraster: je Knotenspanne 'per' Werte, höchstens 'cap'. */
function stpSpanSamples(U, p, n, per, cap) {
  const out = [];
  for (let k = p; k <= n; k++) {
    const a = U[k], b = U[k + 1];
    if (b <= a) continue;
    for (let j = 0; j < per; j++) out.push(a + (b - a) * j / per);
  }
  out.push(U[n + 1]);
  if (out.length <= cap) return out;
  const r = [];
  for (let i = 0; i < cap; i++) r.push(out[Math.round(i * (out.length - 1) / (cap - 1))]);
  return r;
}

function stpBsplineSurface(model, id, s) {
  const d = stpBsplineData(model, id, true);
  const p = d.base[0], q = d.base[1], rows = d.base[2];
  const nu = rows.length, nv = rows[0].length;
  const P = new Float64Array(nu * nv * 3);
  for (let i = 0; i < nu; i++) stpCtrlPoints(model, rows[i], s, P, i * nv * 3);
  let W = null;
  if (d.w) {
    W = new Float64Array(nu * nv);
    let allOne = true;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { W[i * nv + j] = d.w[i][j]; if (Math.abs(d.w[i][j] - 1) > 1e-12) allOne = false; }
    if (allOne) W = null;
    else for (let k = 0; k < nu * nv; k++) { P[3 * k] *= W[k]; P[3 * k + 1] *= W[k]; P[3 * k + 2] *= W[k]; }
  }
  let U, V;
  if (d.kn) { U = stpKnots(d.kn[0], d.kn[2]); V = stpKnots(d.kn[1], d.kn[3]); }
  else { U = stpImpliedKnots(nu, p, d.kind); V = stpImpliedKnots(nv, q, d.kind); }
  if (U.length !== nu + p + 1 || V.length !== nv + q + 1) throw new Error(`B-Spline-Fläche #${id}: Knotenzahl passt nicht (${U.length}/${nu + p + 1}, ${V.length}/${nv + q + 1})`);
  const n = nu - 1, mv = nv - 1;
  const u0 = U[p], u1 = U[n + 1], v0 = V[q], v1 = V[mv + 1];
  // geschlossen (Naht)? Erste und letzte Kontrollreihe gleich
  const rowsEqual = (uDir) => {
    let mx = 0, sc = 0;
    const cnt = uDir ? nv : nu;
    for (let k = 0; k < cnt; k++) {
      const a = uDir ? k : k * nv, b = uDir ? n * nv + k : k * nv + mv;
      const wa = W ? W[a] : 1, wb = W ? W[b] : 1;
      for (let c = 0; c < 3; c++) { mx = Math.max(mx, Math.abs(P[3 * a + c] / wa - P[3 * b + c] / wb)); sc = Math.max(sc, Math.abs(P[3 * a + c] / wa)); }
    }
    return mx <= 1e-7 * Math.max(sc, 1e-3);
  };
  let uPer = rowsEqual(true) ? u1 - u0 : 0;
  let vPer = rowsEqual(false) ? v1 - v0 : 0;
  const Nu = new Float64Array(p + 1), dNu = new Float64Array(p + 1), Nv = new Float64Array(q + 1), dNv = new Float64Array(q + 1);
  const nduU = new Float64Array((p + 1) * (p + 1)), lU = new Float64Array(p + 2), rU = new Float64Array(p + 2);
  const nduV = new Float64Array((q + 1) * (q + 1)), lV = new Float64Array(q + 2), rV = new Float64Array(q + 2);
  const S = {
    kind: 'B_SPLINE_SURFACE', u0, u1, v0, v1, uPer, vPer, tolGood: 2e-5,
    ev(u, v, r) {
      if (uPer) u = u0 + ((((u - u0) % uPer) + uPer) % uPer); else u = u < u0 ? u0 : u > u1 ? u1 : u;
      if (vPer) v = v0 + ((((v - v0) % vPer) + vPer) % vPer); else v = v < v0 ? v0 : v > v1 ? v1 : v;
      const su = stpSpan(n, p, u, U), sv = stpSpan(mv, q, v, V);
      stpBasisD1(su, u, p, U, Nu, dNu, nduU, lU, rU);
      stpBasisD1(sv, v, q, V, Nv, dNv, nduV, lV, rV);
      let x = 0, y = 0, z = 0, xu = 0, yu = 0, zu = 0, xv = 0, yv = 0, zv = 0, w = 0, wu = 0, wv = 0;
      for (let k = 0; k <= p; k++) {
        const row = (su - p + k) * nv + sv - q, a = Nu[k], da = dNu[k];
        for (let l = 0; l <= q; l++) {
          const ix = row + l, b = Nv[l], db = dNv[l];
          const f = a * b, fu = da * b, fv = a * db;
          const px = P[3 * ix], py = P[3 * ix + 1], pz = P[3 * ix + 2];
          x += f * px; y += f * py; z += f * pz;
          xu += fu * px; yu += fu * py; zu += fu * pz;
          xv += fv * px; yv += fv * py; zv += fv * pz;
          if (W) { const ww = W[ix]; w += f * ww; wu += fu * ww; wv += fv * ww; }
        }
      }
      if (W) {
        const iw = 1 / w;
        x *= iw; y *= iw; z *= iw;
        xu = (xu - wu * x) * iw; yu = (yu - wu * y) * iw; zu = (zu - wu * z) * iw;
        xv = (xv - wv * x) * iw; yv = (yv - wv * y) * iw; zv = (zv - wv * z) * iw;
      }
      r[0] = x; r[1] = y; r[2] = z; r[3] = xu; r[4] = yu; r[5] = zu; r[6] = xv; r[7] = yv; r[8] = zv;
      return r;
    },
    gridU() { return stpSpanSamples(U, p, n, 3, 90); },
    gridV() { return stpSpanSamples(V, q, mv, 3, 90); },
    inv(P0, start) { return stpSurfInvGrid(S, P0, start); },
  };
  // Nicht eingespannter (periodischer) Knotenvektor: die Kontrollreihen sind nicht gleich, geschlossen ist die Fläche, wenn die
  // beiden Randkurven S(u0, ·) und S(u1, ·) zusammenfallen (sonst fiele eine geschlossene Randkante auf einen Punkt zusammen)
  const sameEdges = (uDir) => {
    const ra = new Float64Array(9), rb = new Float64Array(9), m = 2 * (uDir ? nv : nu) + 4;
    let mx = 0, sc = 0;
    for (let k = 0; k <= m; k++) {
      const t = uDir ? v0 + (v1 - v0) * k / m : u0 + (u1 - u0) * k / m;
      if (uDir) { S.ev(u0, t, ra); S.ev(u1, t, rb); } else { S.ev(t, v0, ra); S.ev(t, v1, rb); }
      for (let c = 0; c < 3; c++) { mx = Math.max(mx, Math.abs(ra[c] - rb[c])); sc = Math.max(sc, Math.abs(ra[c])); }
    }
    return mx <= 1e-7 * Math.max(sc, 1e-3);
  };
  if (!uPer && !(U[0] === U[p] && U[n + 1] === U[n + p + 1]) && sameEdges(true)) S.uPer = uPer = u1 - u0;
  if (!vPer && !(V[0] === V[q] && V[mv + 1] === V[mv + q + 1]) && sameEdges(false)) S.vPer = vPer = v1 - v0;
  return S;
}

function stpBsplineCurve(model, id, s) {
  const d = stpBsplineData(model, id, false);
  const p = d.base[0], ids = d.base[1];
  const nc = ids.length;
  const P = new Float64Array(nc * 3);
  stpCtrlPoints(model, ids, s, P, 0);
  let W = null;
  if (d.w) {
    W = Float64Array.from(d.w);
    if (W.every((x) => Math.abs(x - 1) < 1e-12)) W = null;
    else for (let k = 0; k < nc; k++) { P[3 * k] *= W[k]; P[3 * k + 1] *= W[k]; P[3 * k + 2] *= W[k]; }
  }
  const U = d.kn ? stpKnots(d.kn[0], d.kn[1]) : stpImpliedKnots(nc, p, d.kind);
  if (U.length !== nc + p + 1) throw new Error(`B-Spline-Kurve #${id}: Knotenzahl passt nicht (${U.length}/${nc + p + 1})`);
  const n = nc - 1, t0 = U[p], t1 = U[n + 1];
  const N = new Float64Array(p + 1), dN = new Float64Array(p + 1), ndu = new Float64Array((p + 1) * (p + 1)), L = new Float64Array(p + 2), R = new Float64Array(p + 2);
  const e0 = [P[0] / (W ? W[0] : 1), P[1] / (W ? W[0] : 1), P[2] / (W ? W[0] : 1)];
  const e1 = [P[3 * n] / (W ? W[n] : 1), P[3 * n + 1] / (W ? W[n] : 1), P[3 * n + 2] / (W ? W[n] : 1)];
  const closed = stpV.dist(e0, e1) < 1e-9;
  let nSpans = 0;
  for (let k = p; k <= n; k++) if (U[k + 1] > U[k]) nSpans++;
  const C = {
    kind: 'B_SPLINE_CURVE', t0, t1, per: closed ? t1 - t0 : 0, closed,
    ev(t, r) {
      if (C.per) t = t0 + ((((t - t0) % C.per) + C.per) % C.per); else t = t < t0 ? t0 : t > t1 ? t1 : t;
      const sp = stpSpan(n, p, t, U);
      stpBasisD1(sp, t, p, U, N, dN, ndu, L, R);
      let x = 0, y = 0, z = 0, xt = 0, yt = 0, zt = 0, w = 0, wt = 0;
      for (let k = 0; k <= p; k++) {
        const ix = sp - p + k, a = N[k], da = dN[k];
        x += a * P[3 * ix]; y += a * P[3 * ix + 1]; z += a * P[3 * ix + 2];
        xt += da * P[3 * ix]; yt += da * P[3 * ix + 1]; zt += da * P[3 * ix + 2];
        if (W) { w += a * W[ix]; wt += da * W[ix]; }
      }
      if (W) { const iw = 1 / w; x *= iw; y *= iw; z *= iw; xt = (xt - wt * x) * iw; yt = (yt - wt * y) * iw; zt = (zt - wt * z) * iw; }
      r[0] = x; r[1] = y; r[2] = z; r[3] = xt; r[4] = yt; r[5] = zt;
      return r;
    },
    seg(ta, tb) { return Math.max(4, Math.ceil(nSpans * 3 * Math.abs(tb - ta) / ((t1 - t0) || 1))); },
    inv(Pt) { return stpCurveInvSampled(C, Pt, Math.min(400, Math.max(24, nSpans * 6))); },
  };
  // nicht eingespannter (periodischer) Knotenvektor: geschlossen, wenn Anfangs- und Endpunkt der Kurve zusammenfallen
  if (!closed && !(U[0] === U[p] && U[n + 1] === U[n + p + 1])) {
    const a = C.ev(t0, new Float64Array(6)), b = C.ev(t1, new Float64Array(6));
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9) { C.closed = true; C.per = t1 - t0; }
  }
  return C;
}

/** Nächster Kurvenparameter: Stichproben im Bereich [t0, t1], dann Gauß-Newton. */
function stpCurveInvSampled(C, P, ns, ta, tb) {
  const r = C._r || (C._r = new Float64Array(6));
  ta = ta === undefined ? C.t0 : ta; tb = tb === undefined ? C.t1 : tb;
  let bt = ta, bd = Infinity;
  for (let k = 0; k <= ns; k++) {
    const t = ta + (tb - ta) * k / ns;
    C.ev(t, r);
    const d = (r[0] - P[0]) ** 2 + (r[1] - P[1]) ** 2 + (r[2] - P[2]) ** 2;
    if (d < bd) { bd = d; bt = t; }
  }
  return stpCurvePolish(C, P, bt, (tb - ta) / ns);
}

function stpCurvePolish(C, P, t, maxStep) {
  const r = C._r || (C._r = new Float64Array(6));
  C.ev(t, r);
  let d2 = (r[0] - P[0]) ** 2 + (r[1] - P[1]) ** 2 + (r[2] - P[2]) ** 2;
  for (let it = 0; it < 30; it++) {
    const g = (r[0] - P[0]) * r[3] + (r[1] - P[1]) * r[4] + (r[2] - P[2]) * r[5];
    const a = r[3] * r[3] + r[4] * r[4] + r[5] * r[5];
    if (!(a > 0)) break;
    let dt = -g / a;
    if (maxStep && Math.abs(dt) > 2 * maxStep) dt = Math.sign(dt) * 2 * maxStep;
    let lam = 1, ok = false;
    const q = C._q || (C._q = new Float64Array(6));
    for (let h = 0; h < 8; h++) {
      let tn = t + lam * dt;
      if (!C.per && isFinite(C.t0)) tn = Math.min(Math.max(tn, C.t0), C.t1);
      C.ev(tn, q);
      const dn = (q[0] - P[0]) ** 2 + (q[1] - P[1]) ** 2 + (q[2] - P[2]) ** 2;
      if (dn < d2) { t = tn; d2 = dn; r.set(q); ok = true; break; }
      lam *= 0.5;
    }
    if (!ok || Math.abs(lam * dt) < 1e-13 * (1 + Math.abs(t))) break;
  }
  return t;
}

/** Kurvenobjekt (zwischengespeichert je Geometriekontext). */
function stpCurve(ctx, id) {
  let c = ctx.curves.get(id);
  if (c) return c;
  c = stpMakeCurve(ctx, id);
  ctx.curves.set(id, c);
  return c;
}

function stpMakeCurve(ctx, id) {
  const m = ctx.model, s = ctx.s;
  const typ = m.typeOf(id);
  const types = m.partTypes(id);
  if (typ === 'LINE') {
    const a = m.args(id);
    const P0 = stpPoint(m, a[1], s);
    const va = m.args(a[2]);                   // VECTOR(name, orientation, magnitude)
    const dir = stpDirection(m, va[1]), mag = (va[2] || 1) * s;
    const V = [dir[0] * mag, dir[1] * mag, dir[2] * mag], vv = mag * mag;
    return {
      kind: 'LINE', t0: -Infinity, t1: Infinity, per: 0, closed: false,
      ev(t, r) { r[0] = P0[0] + t * V[0]; r[1] = P0[1] + t * V[1]; r[2] = P0[2] + t * V[2]; r[3] = V[0]; r[4] = V[1]; r[5] = V[2]; return r; },
      inv(P) { return ((P[0] - P0[0]) * V[0] + (P[1] - P0[1]) * V[1] + (P[2] - P0[2]) * V[2]) / vv; },
      seg() { return 1; },
    };
  }
  if (typ === 'CIRCLE' || typ === 'ELLIPSE') {
    const a = m.args(id);
    const pl = stpPlacement(m, a[1], s);
    const A = a[2] * s, B = (typ === 'ELLIPSE' ? a[3] : a[2]) * s;
    const o = pl.o, X = pl.x, Y = pl.y;
    const C = {
      kind: typ, t0: 0, t1: STP_TWO_PI, per: STP_TWO_PI, closed: true, radius: A,
      ev(t, r) {
        const c = Math.cos(t), sn = Math.sin(t);
        for (let k = 0; k < 3; k++) { r[k] = o[k] + A * c * X[k] + B * sn * Y[k]; r[3 + k] = -A * sn * X[k] + B * c * Y[k]; }
        return r;
      },
      inv(P) {
        const dx = P[0] - o[0], dy = P[1] - o[1], dz = P[2] - o[2];
        const t = Math.atan2((dx * Y[0] + dy * Y[1] + dz * Y[2]) / B, (dx * X[0] + dy * X[1] + dz * X[2]) / A);
        return typ === 'CIRCLE' ? t : stpCurvePolish(C, P, t, 0.3);
      },
      seg(ta, tb) { return Math.max(4, Math.ceil(Math.abs(tb - ta) / (Math.PI / 36))); },
    };
    return C;
  }
  if (typ === 'POLYLINE') {
    const pts = m.args(id)[1].map((q) => stpPoint(m, q, s));
    const nseg = pts.length - 1;
    const C = {
      kind: 'POLYLINE', t0: 0, t1: nseg, per: 0, closed: stpV.dist(pts[0], pts[nseg]) < 1e-9,
      ev(t, r) {
        let k = Math.floor(t); if (k < 0) k = 0; if (k > nseg - 1) k = nseg - 1;
        const f = t - k, a = pts[k], b = pts[k + 1];
        for (let i = 0; i < 3; i++) { r[i] = a[i] + f * (b[i] - a[i]); r[3 + i] = b[i] - a[i]; }
        return r;
      },
      inv(P) {
        let bt = 0, bd = Infinity;
        for (let k = 0; k < nseg; k++) {
          const a = pts[k], b = pts[k + 1], ab = stpV.sub(b, a), l2 = stpV.dot(ab, ab) || 1e-30;
          const f = Math.min(1, Math.max(0, stpV.dot(stpV.sub(P, a), ab) / l2));
          const d = stpV.dist(P, stpV.add(a, stpV.mul(ab, f)));
          if (d < bd) { bd = d; bt = k + f; }
        }
        return bt;
      },
      seg(ta, tb) { return Math.max(1, Math.ceil(Math.abs(tb - ta))); },
    };
    return C;
  }
  if (typ === 'TRIMMED_CURVE') {
    // TRIMMED_CURVE(name, basis, trim_1, trim_2, sense_agreement, master)
    const a = m.args(id);
    const B = stpCurve(ctx, a[1]);
    const sense = a[4] !== false;
    const trimPar = (tr) => {
      let par = null, pt = null;
      for (const x of tr || []) {
        if (x && typeof x === 'object' && x.type === 'PARAMETER_VALUE') par = x.v[0];
        else if (typeof x === 'number' && m.typeOf(x) === 'CARTESIAN_POINT') pt = stpPoint(m, x, s);
      }
      if (par !== null) return (B.kind === 'CIRCLE' || B.kind === 'ELLIPSE') ? par * ctx.a : par;
      if (pt) return B.inv(pt);
      return null;
    };
    let ta = trimPar(a[2]), tb = trimPar(a[3]);
    if (ta === null) ta = B.t0;
    if (tb === null) tb = B.t1;
    if (B.per) { if (sense) { while (tb <= ta) tb += B.per; } else { while (tb >= ta) tb -= B.per; } }
    const sg = sense ? 1 : -1;
    const C = {
      kind: 'TRIMMED_CURVE', basis: B, t0: sg * ta, t1: sg * tb, per: B.per, closed: false,
      ev(t, r) { B.ev(sg * t, r); if (!sense) { r[3] = -r[3]; r[4] = -r[4]; r[5] = -r[5]; } return r; },
      inv(P) {
        let t = B.inv(P);
        if (B.per) {
          // in den getrimmten Bereich legen
          const lo = Math.min(ta, tb);
          while (t < lo - 1e-9) t += B.per;
          while (t > lo + B.per + 1e-9) t -= B.per;
        }
        return sg * t;
      },
      seg(x, y) { return B.seg ? B.seg(sg * x, sg * y) : 8; },
    };
    if (!B.per && isFinite(C.t0) && isFinite(C.t1)) { const lo = Math.min(C.t0, C.t1), hi = Math.max(C.t0, C.t1); C.t0 = lo; C.t1 = hi; }
    return C;
  }
  if (typ === 'COMPOSITE_CURVE' || typ === 'COMPOSITE_CURVE_ON_SURFACE') {
    const a = m.args(id);
    const segs = [];
    for (const sid of a[1]) {
      const sa = m.args(sid);                    // COMPOSITE_CURVE_SEGMENT(transition, same_sense, parent)
      const c = stpCurve(ctx, sa[2]);
      if (!isFinite(c.t0) || !isFinite(c.t1)) throw new Error('Verbundkurve mit unbegrenztem Teil');
      segs.push({ c, sense: sa[1] !== false });
    }
    const ns = segs.length;
    const r6 = new Float64Array(6);
    const map = (t) => {
      let k = Math.floor(t); if (k < 0) k = 0; if (k > ns - 1) k = ns - 1;
      const f = t - k, sg = segs[k];
      const lt = sg.sense ? sg.c.t0 + f * (sg.c.t1 - sg.c.t0) : sg.c.t1 - f * (sg.c.t1 - sg.c.t0);
      return [k, lt, (sg.sense ? 1 : -1) * (sg.c.t1 - sg.c.t0)];
    };
    const C = {
      kind: 'COMPOSITE_CURVE', t0: 0, t1: ns, per: 0, closed: false,
      ev(t, r) { const [k, lt, sc] = map(t); segs[k].c.ev(lt, r); r[3] *= sc; r[4] *= sc; r[5] *= sc; return r; },
      inv(P) {
        let bt = 0, bd = Infinity;
        segs.forEach((sg, k) => {
          let lt = sg.c.inv(P);
          lt = Math.min(Math.max(lt, sg.c.t0), sg.c.t1);
          sg.c.ev(lt, r6);
          const d = (r6[0] - P[0]) ** 2 + (r6[1] - P[1]) ** 2 + (r6[2] - P[2]) ** 2;
          if (d < bd) { bd = d; const f = (lt - sg.c.t0) / ((sg.c.t1 - sg.c.t0) || 1); bt = k + (sg.sense ? f : 1 - f); }
        });
        return bt;
      },
      seg(ta, tb) { return Math.max(4, Math.ceil(Math.abs(tb - ta) * 8)); },
    };
    const p0 = C.ev(0, new Float64Array(6)), p1 = C.ev(ns, new Float64Array(6));
    C.closed = Math.hypot(p0[0] - p1[0], p0[1] - p1[1], p0[2] - p1[2]) < 1e-9;
    if (C.closed) C.per = ns;
    return C;
  }
  if (typ === 'SURFACE_CURVE' || typ === 'SEAM_CURVE' || typ === 'INTERSECTION_CURVE' || typ === 'BOUNDED_SURFACE_CURVE' ||
      (m.isComplex(id) && (types.indexOf('SURFACE_CURVE') >= 0))) {
    const a = m.isComplex(id) ? m.part(id, 'SURFACE_CURVE') : m.args(id);
    return stpCurve(ctx, m.isComplex(id) ? a[0] : a[1]);
  }
  if (types.indexOf('B_SPLINE_CURVE_WITH_KNOTS') >= 0 || types.indexOf('B_SPLINE_CURVE') >= 0 || types.indexOf('BEZIER_CURVE') >= 0 ||
      types.indexOf('UNIFORM_CURVE') >= 0 || types.indexOf('QUASI_UNIFORM_CURVE') >= 0) {
    return stpBsplineCurve(m, id, s);
  }
  throw new Error('Kurventyp ' + typ + ' nicht unterstützt');
}

/** Flächenobjekt (zwischengespeichert je Geometriekontext). */
function stpSurface(ctx, id) {
  let S = ctx.surfaces.get(id);
  if (S) return S;
  S = stpMakeSurface(ctx, id);
  ctx.surfaces.set(id, S);
  return S;
}

function stpMakeSurface(ctx, id) {
  const m = ctx.model, s = ctx.s;
  const typ = m.typeOf(id);
  const types = m.partTypes(id);
  const a = m.isComplex(id) ? null : m.args(id);
  if (typ === 'PLANE') {
    const pl = stpPlacement(m, a[1], s);
    const o = pl.o, X = pl.x, Y = pl.y;
    return {
      kind: 'PLANE', u0: -Infinity, u1: Infinity, v0: -Infinity, v1: Infinity, uPer: 0, vPer: 0, tolGood: 2e-5,
      ev(u, v, r) { for (let k = 0; k < 3; k++) { r[k] = o[k] + u * X[k] + v * Y[k]; r[3 + k] = X[k]; r[6 + k] = Y[k]; } return r; },
      inv(P) {
        const dx = P[0] - o[0], dy = P[1] - o[1], dz = P[2] - o[2];
        const n = stpV.cross(X, Y);
        return [dx * X[0] + dy * X[1] + dz * X[2], dx * Y[0] + dy * Y[1] + dz * Y[2], Math.abs(dx * n[0] + dy * n[1] + dz * n[2])];
      },
    };
  }
  if (typ === 'CYLINDRICAL_SURFACE' || typ === 'CONICAL_SURFACE' || typ === 'SPHERICAL_SURFACE' || typ === 'TOROIDAL_SURFACE') {
    const pl = stpPlacement(m, a[1], s);
    const o = pl.o, X = pl.x, Y = pl.y, Z = pl.z;
    const R = a[2] * s;
    const tanA = typ === 'CONICAL_SURFACE' ? Math.tan(a[3] * ctx.a) : 0;
    const rr = typ === 'TOROIDAL_SURFACE' ? a[3] * s : 0;
    const S = {
      kind: typ, u0: 0, u1: STP_TWO_PI, v0: -Infinity, v1: Infinity, uPer: STP_TWO_PI, vPer: 0, tolGood: 2e-5,
      ev(u, v, r) {
        const cu = Math.cos(u), su = Math.sin(u);
        if (typ === 'CYLINDRICAL_SURFACE' || typ === 'CONICAL_SURFACE') {
          const rad = R + v * tanA;
          for (let k = 0; k < 3; k++) {
            const radial = cu * X[k] + su * Y[k];
            r[k] = o[k] + rad * radial + v * Z[k];
            r[3 + k] = rad * (-su * X[k] + cu * Y[k]);
            r[6 + k] = tanA * radial + Z[k];
          }
        } else if (typ === 'SPHERICAL_SURFACE') {
          const cv = Math.cos(v), sv = Math.sin(v);
          for (let k = 0; k < 3; k++) {
            const radial = cu * X[k] + su * Y[k];
            r[k] = o[k] + R * cv * radial + R * sv * Z[k];
            r[3 + k] = R * cv * (-su * X[k] + cu * Y[k]);
            r[6 + k] = -R * sv * radial + R * cv * Z[k];
          }
        } else {
          const cv = Math.cos(v), sv = Math.sin(v), rad = R + rr * cv;
          for (let k = 0; k < 3; k++) {
            const radial = cu * X[k] + su * Y[k];
            r[k] = o[k] + rad * radial + rr * sv * Z[k];
            r[3 + k] = rad * (-su * X[k] + cu * Y[k]);
            r[6 + k] = -rr * sv * radial + rr * cv * Z[k];
          }
        }
        return r;
      },
      inv(P) {
        const dx = P[0] - o[0], dy = P[1] - o[1], dz = P[2] - o[2];
        const px = dx * X[0] + dy * X[1] + dz * X[2], py = dx * Y[0] + dy * Y[1] + dz * Y[2], pz = dx * Z[0] + dy * Z[1] + dz * Z[2];
        let u = Math.atan2(py, px), v;
        const rho = Math.hypot(px, py);
        if (typ === 'CYLINDRICAL_SURFACE') v = pz;
        else if (typ === 'CONICAL_SURFACE') {
          // nächster Punkt auf der Mantellinie (ρ = R + v·tanα, z = v)
          const cosA = 1 / Math.sqrt(1 + tanA * tanA);
          v = (pz + (rho - R) * tanA) * cosA * cosA;
          if (R + v * tanA < 0) u += Math.PI;
        } else if (typ === 'SPHERICAL_SURFACE') v = Math.atan2(pz, rho);
        else v = Math.atan2(pz, rho - R);
        const r = S._r || (S._r = new Float64Array(9));
        S.ev(u, v, r);
        return [u, v, Math.hypot(r[0] - P[0], r[1] - P[1], r[2] - P[2])];
      },
    };
    if (typ === 'SPHERICAL_SURFACE') { S.v0 = -Math.PI / 2; S.v1 = Math.PI / 2; }
    if (typ === 'TOROIDAL_SURFACE') { S.v0 = 0; S.v1 = STP_TWO_PI; S.vPer = STP_TWO_PI; }
    // Kegelspitze (Radius 0): Pol für Ränder, die nur um die Achse laufen (Spitze ohne Nahtkante, ggf. VERTEX_LOOP)
    if (typ === 'CONICAL_SURFACE' && tanA !== 0) S.vApex = -R / tanA;
    return S;
  }
  if (typ === 'SURFACE_OF_REVOLUTION') {
    // SURFACE_OF_REVOLUTION(name, swept_curve, axis_position: AXIS1_PLACEMENT); u = Drehwinkel, v = Kurvenparameter
    const C = stpCurve(ctx, a[1]);
    const ax = stpPlacement(m, a[2], s);
    const o = ax.o, A = ax.z, E1 = ax.x, E2 = ax.y;
    const c6 = new Float64Array(6);
    const S = {
      kind: typ, u0: 0, u1: STP_TWO_PI, v0: C.t0, v1: C.t1, uPer: STP_TWO_PI, vPer: C.per || 0, tolGood: 2e-5,
      ev(u, v, r) {
        C.ev(v, c6);
        const cu = Math.cos(u), su = Math.sin(u);
        const wx = c6[0] - o[0], wy = c6[1] - o[1], wz = c6[2] - o[2];
        const aw = A[0] * wx + A[1] * wy + A[2] * wz;
        const kx = A[1] * wz - A[2] * wy, ky = A[2] * wx - A[0] * wz, kz = A[0] * wy - A[1] * wx;   // A × w
        r[0] = o[0] + wx * cu + kx * su + A[0] * aw * (1 - cu);
        r[1] = o[1] + wy * cu + ky * su + A[1] * aw * (1 - cu);
        r[2] = o[2] + wz * cu + kz * su + A[2] * aw * (1 - cu);
        r[3] = -wx * su + kx * cu + A[0] * aw * su;
        r[4] = -wy * su + ky * cu + A[1] * aw * su;
        r[5] = -wz * su + kz * cu + A[2] * aw * su;
        const tx = c6[3], ty = c6[4], tz = c6[5];
        const at = A[0] * tx + A[1] * ty + A[2] * tz;
        const lx = A[1] * tz - A[2] * ty, ly = A[2] * tx - A[0] * tz, lz = A[0] * ty - A[1] * tx;
        r[6] = tx * cu + lx * su + A[0] * at * (1 - cu);
        r[7] = ty * cu + ly * su + A[1] * at * (1 - cu);
        r[8] = tz * cu + lz * su + A[2] * at * (1 - cu);
        return r;
      },
      inv(P, start) {
        if (start) { const r0 = stpSurfPolish(S, P, start[0], start[1], 25); if (r0[2] < S.tolGood) return r0; }
        // Meridian: (Höhe h, Radius ρ, Winkel θ) des Punkts; nächste Kurvenstichprobe in (h, ρ)
        const dx = P[0] - o[0], dy = P[1] - o[1], dz = P[2] - o[2];
        const h = dx * A[0] + dy * A[1] + dz * A[2];
        const rx = dx - h * A[0], ry = dy - h * A[1], rz = dz - h * A[2];
        const rho = Math.hypot(rx, ry, rz), th = Math.atan2(rx * E2[0] + ry * E2[1] + rz * E2[2], rx * E1[0] + ry * E1[1] + rz * E1[2]);
        if (!S._mer) {
          let ta = C.t0, tb = C.t1;
          if (!isFinite(ta) || !isFinite(tb)) { const t0 = C.inv(P); ta = t0 - 1; tb = t0 + 1; }
          const ns = 256, mer = [];
          for (let k = 0; k <= ns; k++) {
            const t = ta + (tb - ta) * k / ns;
            C.ev(t, c6);
            const wx = c6[0] - o[0], wy = c6[1] - o[1], wz = c6[2] - o[2];
            const hh = wx * A[0] + wy * A[1] + wz * A[2];
            const qx = wx - hh * A[0], qy = wy - hh * A[1], qz = wz - hh * A[2];
            mer.push([t, hh, Math.hypot(qx, qy, qz), Math.atan2(qx * E2[0] + qy * E2[1] + qz * E2[2], qx * E1[0] + qy * E1[1] + qz * E1[2])]);
          }
          if (isFinite(C.t0) && isFinite(C.t1)) S._mer = mer; else { S._merTmp = mer; }
        }
        const mer = S._mer || S._merTmp;
        let best = mer[0], bd = Infinity;
        for (const q of mer) { const d = (q[1] - h) ** 2 + (q[2] - rho) ** 2; if (d < bd) { bd = d; best = q; } }
        S._merTmp = null;
        return stpSurfPolish(S, P, th - best[3], best[0], 40);
      },
    };
    return S;
  }
  if (typ === 'SURFACE_OF_LINEAR_EXTRUSION') {
    // SURFACE_OF_LINEAR_EXTRUSION(name, swept_curve, extrusion_axis: VECTOR); u = Kurvenparameter, v = Strecke
    const C = stpCurve(ctx, a[1]);
    const va = m.args(a[2]);
    const dir = stpDirection(m, va[1]), mag = (va[2] || 1) * s;
    const V = [dir[0] * mag, dir[1] * mag, dir[2] * mag];
    const c6 = new Float64Array(6);
    const S = {
      kind: typ, u0: C.t0, u1: C.t1, v0: -Infinity, v1: Infinity, uPer: C.per || 0, vPer: 0, tolGood: 2e-5,
      ev(u, v, r) {
        C.ev(u, c6);
        for (let k = 0; k < 3; k++) { r[k] = c6[k] + v * V[k]; r[3 + k] = c6[3 + k]; r[6 + k] = V[k]; }
        return r;
      },
      inv(P, start) {
        if (start) { const r0 = stpSurfPolish(S, P, start[0], start[1], 25); if (r0[2] < S.tolGood) return r0; }
        // Kurvenpunkt mit kleinstem Abstand quer zur Auszugsrichtung
        let ta = C.t0, tb = C.t1;
        if (!isFinite(ta) || !isFinite(tb)) { const t0 = C.inv(P); ta = t0 - 1; tb = t0 + 1; }
        let bt = ta, bd = Infinity;
        for (let k = 0; k <= 200; k++) {
          const t = ta + (tb - ta) * k / 200;
          C.ev(t, c6);
          const ex = P[0] - c6[0], ey = P[1] - c6[1], ez = P[2] - c6[2], pr = ex * dir[0] + ey * dir[1] + ez * dir[2];
          const d = (ex - pr * dir[0]) ** 2 + (ey - pr * dir[1]) ** 2 + (ez - pr * dir[2]) ** 2;
          if (d < bd) { bd = d; bt = t; }
        }
        C.ev(bt, c6);
        const v = ((P[0] - c6[0]) * V[0] + (P[1] - c6[1]) * V[1] + (P[2] - c6[2]) * V[2]) / (mag * mag);
        return stpSurfPolish(S, P, bt, v, 40);
      },
    };
    return S;
  }
  if (typ === 'OFFSET_SURFACE') {
    // OFFSET_SURFACE(name, basis_surface, distance, self_intersect)
    const B = stpSurface(ctx, a[1]);
    const dist = a[2] * s;
    const S = {
      kind: typ, u0: B.u0, u1: B.u1, v0: B.v0, v1: B.v1, uPer: B.uPer, vPer: B.vPer, tolGood: 2e-5,
      ev(u, v, r) {
        B.ev(u, v, r);
        const nx = r[4] * r[8] - r[5] * r[7], ny = r[5] * r[6] - r[3] * r[8], nz = r[3] * r[7] - r[4] * r[6];
        const l = Math.hypot(nx, ny, nz) || 1;
        r[0] += dist * nx / l; r[1] += dist * ny / l; r[2] += dist * nz / l;       // Ableitungen ≈ die der Grundfläche
        return r;
      },
      inv(P, start) {
        const q = B.inv(P, start);
        const r = new Float64Array(9);
        S.ev(q[0], q[1], r);
        return [q[0], q[1], Math.hypot(r[0] - P[0], r[1] - P[1], r[2] - P[2])];
      },
    };
    return S;
  }
  if (typ === 'RECTANGULAR_TRIMMED_SURFACE') return stpSurface(ctx, a[1]);     // Grenzen ergeben sich aus den Rändern der Fläche
  if (types.indexOf('B_SPLINE_SURFACE_WITH_KNOTS') >= 0 || types.indexOf('B_SPLINE_SURFACE') >= 0 || types.indexOf('BEZIER_SURFACE') >= 0 ||
      types.indexOf('UNIFORM_SURFACE') >= 0 || types.indexOf('QUASI_UNIFORM_SURFACE') >= 0) {
    return stpBsplineSurface(m, id, s);
  }
  throw new Error('Flächentyp ' + typ + ' nicht unterstützt');
}

// =====================================================================================================================
// 5. Abtastung: Kanten, Ränder, Flächen
// =====================================================================================================================

/** Geometriekontext je Einheitensatz (s = m je Längeneinheit, a = rad je Winkeleinheit) mit Zwischenspeichern. */
function stpGeoContext(model, s, a) {
  return { model, s, a: a || 1, curves: new Map(), surfaces: new Map(), edges: new Map(), verts: new Map() };
}

function stpVertex(ctx, id) {
  let p = ctx.verts.get(id);
  if (p) return p;
  const a = ctx.model.args(id);                // VERTEX_POINT(name, CARTESIAN_POINT)
  p = stpPoint(ctx.model, a[1], ctx.s);
  ctx.verts.set(id, p);
  return p;
}

/** Abtasten einer Kurve von ta nach tb: Startteilung + Halbierung, bis Sehne ≤ h und Durchhang ≤ sag. */
function stpSampleCurve(C, ta, tb, h, sag, maxPts) {
  const n0 = Math.max(1, Math.min(2000, C.seg ? C.seg(ta, tb) : 16));
  const out = [];
  const r = new Float64Array(6);
  const P = (t) => { C.ev(t, r); return [r[0], r[1], r[2]]; };
  let pa = P(ta);
  out.push(pa[0], pa[1], pa[2]);
  const rec = (t0, p0, t1, p1, depth) => {
    const tm = 0.5 * (t0 + t1), pm = P(tm);
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    // Abstand des Mittelpunkts zur Sehne
    let dev;
    if (L < 1e-15) dev = Math.hypot(pm[0] - p0[0], pm[1] - p0[1], pm[2] - p0[2]);
    else {
      const ux = (p1[0] - p0[0]) / L, uy = (p1[1] - p0[1]) / L, uz = (p1[2] - p0[2]) / L;
      const wx = pm[0] - p0[0], wy = pm[1] - p0[1], wz = pm[2] - p0[2], pr = wx * ux + wy * uy + wz * uz;
      dev = Math.hypot(wx - pr * ux, wy - pr * uy, wz - pr * uz);
    }
    if (depth < 14 && out.length < 3 * maxPts && (L > h || dev > sag)) { rec(t0, p0, tm, pm, depth + 1); rec(tm, pm, t1, p1, depth + 1); }
    else out.push(p1[0], p1[1], p1[2]);
  };
  for (let k = 1; k <= n0; k++) {
    const t = ta + (tb - ta) * k / n0, pb = P(t);
    rec(ta + (tb - ta) * (k - 1) / n0, pa, t, pb, 0);
    pa = pb;
  }
  return out;
}

/** Punkte einer Kante (EDGE_CURVE) von edge_start nach edge_end (Float64Array xyz, lokale Meter), zwischengespeichert. */
function stpEdgePoints(ctx, edgeId, o) {
  let pts = ctx.edges.get(edgeId);
  if (pts) return pts;
  const m = ctx.model;
  let typ = m.typeOf(edgeId), a = m.args(edgeId);
  if (typ === 'ORIENTED_EDGE') {
    const inner = stpEdgePoints(ctx, a[3], o);
    pts = a[4] === false ? stpReversePts(inner) : inner;
    ctx.edges.set(edgeId, pts);
    return pts;
  }
  let curveId = a[3], sense = a[4] !== false;
  if (typ === 'SUBEDGE') {          // SUBEDGE(name, start, end, parent_edge): Kurve der Elternkante
    let pe = a[3], sg = true;
    while (m.typeOf(pe) === 'ORIENTED_EDGE' || m.typeOf(pe) === 'SUBEDGE') {
      const pa = m.args(pe);
      if (m.typeOf(pe) === 'ORIENTED_EDGE' && pa[4] === false) sg = !sg;
      pe = pa[3];
    }
    const ea = m.args(pe);
    curveId = ea[3]; sense = (ea[4] !== false) === sg;
  } else if (typ !== 'EDGE_CURVE') throw new Error('Kantentyp ' + typ + ' nicht unterstützt');
  const P0 = stpVertex(ctx, a[1]), P1 = stpVertex(ctx, a[2]);
  const C = stpCurve(ctx, curveId);
  const closedEdge = a[1] === a[2] || stpV.dist(P0, P1) < 1e-10;
  let t0, t1;
  if (C.kind === 'LINE') {
    t0 = C.inv(P0); t1 = C.inv(P1);
  } else {
    t0 = C.inv(P0); t1 = C.inv(P1);
    if (C.per > 0) {
      if (sense) {
        while (t1 <= t0 + 1e-12) t1 += C.per;
        while (t1 - t0 > C.per + 1e-12) t1 -= C.per;
        if (closedEdge) t1 = t0 + C.per;
      } else {
        while (t1 >= t0 - 1e-12) t1 -= C.per;
        while (t0 - t1 > C.per + 1e-12) t1 += C.per;
        if (closedEdge) t1 = t0 - C.per;
      }
    } else if (closedEdge) {
      if (C.closed && isFinite(C.t0)) { t0 = sense ? C.t0 : C.t1; t1 = sense ? C.t1 : C.t0; }
      else { pts = Float64Array.from(P0); ctx.edges.set(edgeId, pts); return pts; }
    } else if (sense ? t1 < t0 : t1 > t0) {
      // Richtung widerspricht same_sense (z. B. Rundungsfehler an Kurvenenden): Parameterreihenfolge der Ecken gilt
    }
  }
  const raw = stpSampleCurve(C, t0, t1, o.hEdge, o.sag, o.maxEdgePts || 20000);
  pts = Float64Array.from(raw);
  // Endpunkte exakt auf die Ecken legen (geschlossene Ränder)
  const nP = pts.length / 3;
  if (nP >= 2) {
    pts[0] = P0[0]; pts[1] = P0[1]; pts[2] = P0[2];
    pts[3 * nP - 3] = P1[0]; pts[3 * nP - 2] = P1[1]; pts[3 * nP - 1] = P1[2];
  }
  ctx.edges.set(edgeId, pts);
  return pts;
}

function stpReversePts(p) {
  const n = p.length / 3, r = new Float64Array(p.length);
  for (let k = 0; k < n; k++) { r[3 * k] = p[3 * (n - 1 - k)]; r[3 * k + 1] = p[3 * (n - 1 - k) + 1]; r[3 * k + 2] = p[3 * (n - 1 - k) + 2]; }
  return r;
}

/** Punkte eines Randes (EDGE_LOOP, VERTEX_LOOP, POLY_LOOP) als geschlossener Zug (letzter Punkt ≠ erster). */
function stpLoopPoints(ctx, loopId, orient, o) {
  const m = ctx.model;
  const typ = m.typeOf(loopId), a = m.args(loopId);
  const out = [];
  const push = (x, y, z) => {
    const k = out.length;
    if (k >= 3 && Math.abs(out[k - 3] - x) < 1e-12 && Math.abs(out[k - 2] - y) < 1e-12 && Math.abs(out[k - 1] - z) < 1e-12) return;
    out.push(x, y, z);
  };
  if (typ === 'EDGE_LOOP') {
    for (const oe of a[1]) {
      const oa = m.args(oe);                   // ORIENTED_EDGE(name, *, *, edge_element, orientation)
      let pts = stpEdgePoints(ctx, oa[3], o);
      const fwd = oa[4] !== false;
      const n = pts.length / 3;
      for (let k = 0; k < n; k++) {
        const j = fwd ? k : n - 1 - k;
        push(pts[3 * j], pts[3 * j + 1], pts[3 * j + 2]);
      }
    }
  } else if (typ === 'VERTEX_LOOP') {
    const p = stpVertex(ctx, a[1]);
    out.push(p[0], p[1], p[2]);
  } else if (typ === 'POLY_LOOP') {
    for (const q of a[1]) { const p = stpPoint(m, q, ctx.s); push(p[0], p[1], p[2]); }
  } else throw new Error('Randtyp ' + typ + ' nicht unterstützt');
  // geschlossen: letzten Punkt weglassen, wenn er dem ersten gleicht
  let n = out.length / 3;
  if (n > 1 && Math.hypot(out[0] - out[3 * n - 3], out[1] - out[3 * n - 2], out[2] - out[3 * n - 1]) < 1e-9) { out.length -= 3; n--; }
  let res = Float64Array.from(out);
  if (orient === false) res = stpReversePts(res);
  return res;
}

/** Rand in den Parameterraum zurückrechnen, abwickeln und Pole behandeln.
 *  Rückgabe {uv (Float64Array), n, bad (Anzahl nicht auf der Fläche), wrapU, wrapV (Umläufe), area (vorzeichenbehaftet)}. */
function stpProjectLoop(S, pts, tolAcc) {
  const n = pts.length / 3;
  const uv = new Float64Array(2 * n), dU = new Float64Array(n), dV = new Float64Array(n);
  const r = new Float64Array(9), P = [0, 0, 0];
  let start = null, bad = 0;
  for (let k = 0; k < n; k++) {
    P[0] = pts[3 * k]; P[1] = pts[3 * k + 1]; P[2] = pts[3 * k + 2];
    const q = S.inv(P, start);
    uv[2 * k] = q[0]; uv[2 * k + 1] = q[1];
    S.ev(q[0], q[1], r);
    dU[k] = Math.hypot(r[3], r[4], r[5]); dV[k] = Math.hypot(r[6], r[7], r[8]);
    if (!(q[2] <= tolAcc)) bad++;
    else start = [q[0], q[1]];
  }
  // Pole: Parameter ohne Wirkung (|∂S/∂u| ≈ 0) – Wert aus den Nachbarn
  const med = (arr) => { const c = Array.from(arr).filter((x) => x > 0).sort((x, y) => x - y); return c.length ? c[c.length >> 1] : 0; };
  const mU = med(dU), mV = med(dV);
  const degU = new Uint8Array(n), degV = new Uint8Array(n);
  for (let k = 0; k < n; k++) { if (dU[k] < 1e-4 * mU) degU[k] = 1; if (dV[k] < 1e-4 * mV) degV[k] = 1; }
  // Abwickeln periodischer Richtungen (an nicht entarteten Punkten), Umläufe zählen. Läuft der Rand über einen Pol
  // (entarteter Punkt der anderen Richtung), ist der Sprung dort frei: Beginn direkt hinter dem Pol, kein Umlauf.
  const unwrap = (c, per, deg, degOther) => {
    if (!per) return 0;
    let k0 = 0, pole = false;
    for (let k = 0; k < n; k++) {
      const km = (k - 1 + n) % n;
      if (!deg[k] && (deg[km] || degOther[km])) { k0 = k; pole = true; break; }
    }
    let ref = -1, first = -1;
    for (let q = 0; q < n; q++) {
      const k = (k0 + q) % n;
      if (deg[k]) continue;
      if (ref >= 0) {
        let v = uv[2 * k + c];
        const pv = uv[2 * ref + c];
        while (v - pv > per / 2) v -= per;
        while (v - pv < -per / 2) v += per;
        uv[2 * k + c] = v;
      } else first = k;
      ref = k;
    }
    if (first < 0 || pole) return 0;
    // Schlussschritt letzter → erster Punkt
    const v = uv[2 * first + c], pv = uv[2 * ref + c];
    let shift = 0;
    while (v + shift - pv > per / 2) shift -= per;
    while (v + shift - pv < -per / 2) shift += per;
    return Math.round(-shift / per);
  };
  const wrapU = unwrap(0, S.uPer, degU, degV), wrapV = unwrap(1, S.vPer, degV, degU);
  // Entartete Punkte: Parameter durch beide Nachbarwerte ersetzen (Pol wird zur Strecke im Parameterraum)
  const res = [];
  const neighbor = (k, dir, c, deg) => {
    for (let s = 1; s < n; s++) { const j = (k + dir * s + n) % n; if (!deg[j]) return uv[2 * j + c]; }
    return uv[2 * k + c];
  };
  for (let k = 0; k < n; k++) {
    if (degU[k] && !degV[k]) {
      res.push(neighbor(k, -1, 0, degU), uv[2 * k + 1], neighbor(k, 1, 0, degU), uv[2 * k + 1]);
    } else if (degV[k] && !degU[k]) {
      res.push(uv[2 * k], neighbor(k, -1, 1, degV), uv[2 * k], neighbor(k, 1, 1, degV));
    } else res.push(uv[2 * k], uv[2 * k + 1]);
  }
  const out = Float64Array.from(res);
  const m2 = out.length / 2;
  let area = 0;
  for (let k = 0; k < m2; k++) { const j = (k + 1) % m2; area += out[2 * k] * out[2 * j + 1] - out[2 * j] * out[2 * k + 1]; }
  return { uv: out, n: m2, bad, wrapU, wrapV, area: area / 2, degU, degV, uvPts: uv };
}

/** Teilzug einer abgewickelten, um eine Periode laufenden Kurve von a = a0 bis a0 + per (Koordinate c). */
function stpOnePeriod(uv, c, per, a0) {
  const n = uv.length / 2, o = 1 - c;
  // aufsteigend orientieren
  let tot = 0;
  for (let k = 0; k < n - 1; k++) tot += uv[2 * (k + 1) + c] - uv[2 * k + c];
  const seq = [];
  for (let k = 0; k < n; k++) seq.push([uv[2 * k + c], uv[2 * k + o]]);
  // Schlusspunkt: erster Punkt um eine Periode verschoben
  const closeShift = Math.round((seq[n - 1][0] - seq[0][0]) / per) * per || (tot >= 0 ? per : -per);
  seq.push([seq[0][0] + closeShift, seq[0][1]]);
  if (closeShift < 0) { seq.reverse(); }
  // auf zwei Perioden ausrollen, so dass a0 im ersten Durchlauf liegt
  const L = seq.length;
  let base = seq[0][0];
  let sh = 0;
  while (base + sh > a0 + 1e-12) sh -= per;
  while (base + sh + per <= a0 + 1e-12) sh += per;
  const roll = [];
  for (let rep = 0; rep < 3; rep++) for (let k = (rep ? 1 : 0); k < L; k++) roll.push([seq[k][0] + sh + rep * per, seq[k][1]]);
  // Kreuzungen mit a0 und a0 + per
  const cross = (target, from) => {
    for (let k = from; k < roll.length - 1; k++) {
      const pa = roll[k], pb = roll[k + 1];
      if (pa[0] <= target && pb[0] > target) { const f = (target - pa[0]) / (pb[0] - pa[0]); return [k, [target, pa[1] + f * (pb[1] - pa[1])]]; }
    }
    return null;
  };
  const c0 = cross(a0, 0);
  if (!c0) return null;
  const c1 = cross(a0 + per, c0[0] + 1);
  if (!c1) return null;
  const out = [c0[1]];
  for (let k = c0[0] + 1; k <= c1[0]; k++) out.push(roll[k]);
  out.push(c1[1]);
  return out;            // Liste [a, b]
}

/** Polygon im Parameterraum (Float64Array u,v) aus dem äußeren Rand; Bänder und Pole periodischer Flächen. */
function stpFacePolygon(S, loops, sameSense) {
  const good = loops.filter((L) => L.proj && L.proj.n >= 3 && L.proj.bad <= 0.2 * L.proj.n);
  if (!good.length) return null;
  let outer = good.find((L) => L.outer);
  const closedOnes = good.filter((L) => !L.proj.wrapU && !L.proj.wrapV);
  if (!outer) {
    // nur FACE_BOUNDs: der Rand mit der größten Parameterfläche
    if (closedOnes.length) outer = closedOnes.reduce((a, b) => (Math.abs(b.proj.area) > Math.abs(a.proj.area) ? b : a));
    else outer = good[0];
  }
  const pr = outer.proj;
  if (!pr.wrapU && !pr.wrapV) return { poly: pr.uv, kind: 'geschlossen', loops: [outer] };
  // um die Periode laufender Rand
  const c = pr.wrapU ? 0 : 1, per = c === 0 ? S.uPer : S.vPer;
  const others = good.filter((L) => L !== outer && (c === 0 ? L.proj.wrapU : L.proj.wrapV));
  const a0 = pr.uv[c];
  const A = stpOnePeriod(pr.uv, c, per, a0);
  if (!A) return null;
  let tail;
  let kind;
  let used = [outer];
  if (others.length) {
    // Band zwischen zwei umlaufenden Rändern (bei mehreren: der mit dem größten Abstand in der anderen Richtung)
    const meanB = (L) => { let s = 0; for (let k = 0; k < L.proj.n; k++) s += L.proj.uv[2 * k + 1 - c]; return s / L.proj.n; };
    const mA = meanB(outer);
    const other = others.reduce((a, b) => (Math.abs(meanB(b) - mA) > Math.abs(meanB(a) - mA) ? b : a));
    const B = stpOnePeriod(other.proj.uv, c, per, a0);
    if (!B) return null;
    tail = B.slice().reverse();
    kind = 'Band';
    used.push(other);
  } else {
    // Pol oder Bereichsgrenze der anderen Richtung
    let lo = c === 0 ? S.v0 : S.u0, hi = c === 0 ? S.v1 : S.u1;
    // Kegel (v unbegrenzt): die Spitze auf der Seite des Randes ist der Pol
    if (c === 0 && typeof S.vApex === 'number' && isFinite(S.vApex)) {
      let vm = 0;
      for (let k = 0; k < pr.n; k++) vm += pr.uv[2 * k + 1];
      if (vm / pr.n > S.vApex) lo = Math.max(lo, S.vApex); else hi = Math.min(hi, S.vApex);
    }
    const isPole = (val) => {
      if (!isFinite(val)) return false;
      const r = new Float64Array(9), q = [];
      for (let k = 0; k < 4; k++) { const t = a0 + per * k / 4; if (c === 0) S.ev(t, val, r); else S.ev(val, t, r); q.push([r[0], r[1], r[2]]); }
      let mx = 0;
      for (const p of q) mx = Math.max(mx, stpV.dist(p, q[0]));
      return mx < 1e-7;
    };
    const pLo = isPole(lo), pHi = isPole(hi);
    let side;
    if (pLo !== pHi) side = pHi ? 1 : -1;
    else {
      // Seite nach der Randrichtung: Fläche links vom Rand (bezogen auf die Flächennormale)
      let tot = 0;
      for (let k = 0; k < pr.n - 1; k++) tot += pr.uv[2 * (k + 1) + c] - pr.uv[2 * k + c];
      side = Math.sign(tot) * (sameSense ? 1 : -1) * (c === 0 ? 1 : -1);
    }
    const end = side > 0 ? hi : lo;
    if (!isFinite(end)) return null;
    tail = [[a0 + per, end], [a0, end]];
    kind = 'Pol';
  }
  const all = A.concat(tail);
  const poly = new Float64Array(2 * all.length);
  all.forEach((q, k) => { poly[2 * k + c] = q[0]; poly[2 * k + 1 - c] = q[1]; });
  return { poly, kind, loops: used };
}

/** Streifenindex für Punkt-in-Polygon-Tests (gerade-ungerade-Regel, Strahl nach +u). */
function stpPolyIndex(poly) {
  const n = poly.length / 2;
  let vmin = Infinity, vmax = -Infinity;
  for (let k = 0; k < n; k++) { const v = poly[2 * k + 1]; if (v < vmin) vmin = v; if (v > vmax) vmax = v; }
  const ns = Math.max(1, Math.min(4096, Math.round(Math.sqrt(n) * 2)));
  const dv = (vmax - vmin) / ns || 1;
  const lists = Array.from({ length: ns }, () => []);
  for (let k = 0; k < n; k++) {
    const j = k + 1 === n ? 0 : k + 1;
    const va = poly[2 * k + 1], vb = poly[2 * j + 1];
    if (va === vb) continue;
    let s0 = Math.floor((Math.min(va, vb) - vmin) / dv), s1 = Math.floor((Math.max(va, vb) - vmin) / dv);
    if (s0 < 0) s0 = 0;
    if (s1 >= ns) s1 = ns - 1;
    for (let s = s0; s <= s1; s++) lists[s].push(k);
  }
  return { poly, n, vmin, vmax, dv, ns, strips: lists.map((l) => Int32Array.from(l)) };
}

function stpInside(ix, u, v) {
  const s = Math.floor((v - ix.vmin) / ix.dv);
  if (s < 0 || s >= ix.ns) return false;
  const st = ix.strips[s], P = ix.poly, n = ix.n;
  let c = false;
  for (let q = 0; q < st.length; q++) {
    const k = st[q], j = k + 1 === n ? 0 : k + 1;
    const va = P[2 * k + 1], vb = P[2 * j + 1];
    if ((va > v) !== (vb > v)) {
      const ux = P[2 * k] + (v - va) * (P[2 * j] - P[2 * k]) / (vb - va);
      if (ux > u) c = !c;
    }
  }
  return c;
}

/**
 * Eine Fläche abtasten. Rückgabe {pts: number[] (xyz, lokal, m), nrm: number[], nInner, nBoundary, area (m²), kind, badLoopPts}.
 * o: {h (Rasterweite im Raum, m), hEdge, sag, maxPerFace}.
 */
function stpSampleFace(ctx, faceId, o) {
  const m = ctx.model;
  const typ = m.typeOf(faceId);
  if (typ !== 'ADVANCED_FACE' && typ !== 'FACE_SURFACE') throw new Error('Flächentyp ' + typ + ' nicht unterstützt');
  const a = m.args(faceId);
  const S = stpSurface(ctx, a[2]);
  const sameSense = a[3] !== false;
  const loops = [];
  for (const b of a[1] || []) {
    const bt = m.typeOf(b), ba = m.args(b);
    if (bt !== 'FACE_OUTER_BOUND' && bt !== 'FACE_BOUND') continue;
    const pts = stpLoopPoints(ctx, ba[1], ba[2] !== false, o);
    loops.push({ outer: bt === 'FACE_OUTER_BOUND', pts });
  }
  if (!loops.length) throw new Error('Fläche ohne Rand');
  // Nur der äußere Rand (und für Bänder/Pole die umlaufenden Ränder) wird gebraucht; Löcher werden nicht zurückgerechnet.
  const tolAcc = o.tolLoop || 5e-5;
  const outerFirst = loops.find((L) => L.outer);
  const needAll = !outerFirst || S.uPer || S.vPer;
  for (const L of loops) {
    if (L.pts.length < 9) continue;
    if (!needAll && L !== outerFirst) continue;
    L.proj = stpProjectLoop(S, L.pts, tolAcc);
  }
  const fp = stpFacePolygon(S, loops, sameSense);
  if (!fp) {
    const bad = loops.map((L) => (L.proj ? `${L.proj.bad}/${L.proj.n}` : '–')).join(', ');
    throw new Error('Rand nicht in den Parameterraum abbildbar (nicht auf der Fläche: ' + bad + ')');
  }
  const poly = fp.poly;
  const np = poly.length / 2;
  let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
  for (let k = 0; k < np; k++) {
    const u = poly[2 * k], v = poly[2 * k + 1];
    if (u < umin) umin = u; if (u > umax) umax = u; if (v < vmin) vmin = v; if (v > vmax) vmax = v;
  }
  // Parameterfläche des Polygons
  let auv = 0;
  for (let k = 0; k < np; k++) { const j = (k + 1) % np; auv += poly[2 * k] * poly[2 * j + 1] - poly[2 * j] * poly[2 * k + 1]; }
  auv = Math.abs(auv) / 2;
  // Bogenlänge je Parameterrichtung (größter Wert über einige Parameterlinien): das Raster wird im Raum gleichmäßig,
  // auch wenn die Parametrisierung ungleichmäßig ist (z. B. gestreckt an der Profilnase).
  // Zur Bogenlänge kommt ein Krümmungsanteil ℓ·Δθ (Drehung der Tangente): stark gekrümmte Bereiche (Profilnase,
  // Rundungen) bekommen mehr Punkte.
  const r = new Float64Array(9);
  const ell = (o.turnLength !== undefined ? o.turnLength : 5) * o.h;
  const arcTable = (dir, nS, nL) => {
    // dir 0: entlang u (Linien v = konst.), 1: entlang v
    const cum = new Float64Array(nS + 1);
    const seg = new Float64Array(nS);
    const px = new Float64Array(nS + 1), py = new Float64Array(nS + 1), pz = new Float64Array(nS + 1);
    for (let l = 0; l < nL; l++) {
      const w = nL === 1 ? 0.5 : l / (nL - 1);
      for (let k = 0; k <= nS; k++) {
        const t = k / nS;
        if (dir === 0) S.ev(umin + (umax - umin) * t, vmin + (vmax - vmin) * w, r); else S.ev(umin + (umax - umin) * w, vmin + (vmax - vmin) * t, r);
        px[k] = r[0]; py[k] = r[1]; pz[k] = r[2];
      }
      for (let k = 0; k < nS; k++) {
        const ax = px[k + 1] - px[k], ay = py[k + 1] - py[k], az = pz[k + 1] - pz[k];
        const d = Math.hypot(ax, ay, az);
        // Drehwinkel zu den Nachbarsegmenten (je zur Hälfte)
        let th = 0;
        for (const q of [k - 1, k + 1]) {
          if (q < 0 || q >= nS || d <= 0) continue;
          const bx = px[q + 1] - px[q], by = py[q + 1] - py[q], bz = pz[q + 1] - pz[q];
          const e = Math.hypot(bx, by, bz);
          if (e <= 0) continue;
          const cs = (ax * bx + ay * by + az * bz) / (d * e);
          th += 0.5 * Math.acos(cs > 1 ? 1 : cs < -1 ? -1 : cs);
        }
        const wgt = d + ell * th;
        if (wgt > seg[k]) seg[k] = wgt;
      }
    }
    for (let k = 0; k < nS; k++) cum[k + 1] = cum[k] + Math.max(seg[k], 1e-15);
    return cum;
  };
  let tu = arcTable(0, 8, 5), tv = arcTable(1, 8, 5);
  let Lu = tu[8], Lv = tv[8];
  if (Lu > 16 * o.h) { tu = arcTable(0, Math.min(256, Math.ceil(Lu / (3 * o.h))), 5); Lu = tu[tu.length - 1]; }
  if (Lv > 16 * o.h) { tv = arcTable(1, Math.min(256, Math.ceil(Lv / (3 * o.h))), 5); Lv = tv[tv.length - 1]; }
  let nu = Math.max(1, Math.ceil(Lu / o.h)), nv = Math.max(1, Math.ceil(Lv / o.h));
  const cap = o.maxPerFace || 300000;
  if (nu * nv > 4 * cap) { const f = Math.sqrt(4 * cap / (nu * nv)); nu = Math.max(1, Math.floor(nu * f)); nv = Math.max(1, Math.floor(nv * f)); }
  // Bogenlänge → Parameter (stückweise linear); liefert Parameter und dParameter/dBogen
  const mapArc = (cum, a0, a1, s, out) => {
    const nS = cum.length - 1, L = cum[nS];
    if (s <= 0) s = 0; else if (s >= L) s = L;
    let lo = 0, hi = nS;
    while (hi - lo > 1) { const m2 = (lo + hi) >> 1; if (cum[m2] <= s) lo = m2; else hi = m2; }
    const ds = cum[hi] - cum[lo], f = ds > 0 ? (s - cum[lo]) / ds : 0;
    const da = (a1 - a0) / nS;
    out[0] = a0 + (lo + f) * da;
    out[1] = ds > 0 ? da / ds : 0;
    return out;
  };
  const hu = Lu / nu, hv = Lv / nv;
  const ix = stpPolyIndex(poly);
  const pts = [], nrm = [];
  const sg = sameSense ? 1 : -1;
  let areaSum = 0, nIn = 0;
  // versetztes Raster: jede Zeile/Spalte um einen irrationalen Bruchteil verschoben (dichte Schnitte bei Scheiben)
  const PHI1 = 0.6180339887498949, PHI2 = 0.7548776662466927;
  let accepted = 0;
  const keepEvery = nu * nv > cap ? (nu * nv) / cap : 1;
  let acc = 0;
  const mu = [0, 0], mv = [0, 0];
  for (let j = 0; j < nv; j++) {
    const fu = (0.5 + j * PHI1) % 1;
    for (let i = 0; i < nu; i++) {
      const fv = (0.5 + i * PHI2) % 1;
      mapArc(tu, umin, umax, (i + fu) * hu, mu);
      mapArc(tv, vmin, vmax, (j + fv) * hv, mv);
      const u = mu[0], v = mv[0];
      if (!stpInside(ix, u, v)) continue;
      nIn++;
      if (keepEvery > 1) { acc += 1; if (acc < keepEvery) continue; acc -= keepEvery; }
      S.ev(u, v, r);
      const nx = r[4] * r[8] - r[5] * r[7], ny = r[5] * r[6] - r[3] * r[8], nz = r[3] * r[7] - r[4] * r[6];
      const l = Math.hypot(nx, ny, nz);
      areaSum += l * mu[1] * hu * mv[1] * hv * (keepEvery > 1 ? keepEvery : 1);
      accepted++;
      pts.push(r[0], r[1], r[2]);
      if (l > 0) nrm.push(sg * nx / l, sg * ny / l, sg * nz / l); else nrm.push(0, 0, 0);
    }
  }
  // Randpunkte (äußerer Rand bzw. beide Bandränder) mit der Tangente ihrer Kante statt der Normale: beim Ziehen auf eine
  // Schnittebene bleiben sie so auf der Kante (über die Normale wanderten sie bei gepfeilten Kanten über das Flächenende).
  // Art: 0 = Flächenpunkt (Normale), 1 = Kantenpunkt (Tangente), 2 = Ecke (keine Richtung).
  const kind = new Array(accepted).fill(0);
  let nB = 0;
  for (const L of fp.loops) {
    const P = L.pts, nL = P.length / 3;
    for (let k = 0; k < nL; k++) {
      pts.push(P[3 * k], P[3 * k + 1], P[3 * k + 2]);
      nB++;
      const a = (k - 1 + nL) % nL, b = (k + 1) % nL;
      const ux = P[3 * k] - P[3 * a], uy = P[3 * k + 1] - P[3 * a + 1], uz = P[3 * k + 2] - P[3 * a + 2];
      const wx = P[3 * b] - P[3 * k], wy = P[3 * b + 1] - P[3 * k + 1], wz = P[3 * b + 2] - P[3 * k + 2];
      const lu = Math.hypot(ux, uy, uz), lw = Math.hypot(wx, wy, wz);
      if (nL < 3 || lu === 0 || lw === 0 || (ux * wx + uy * wy + uz * wz) / (lu * lw) < 0.94) { nrm.push(0, 0, 0); kind.push(2); continue; }
      const tx = ux / lu + wx / lw, ty = uy / lu + wy / lw, tz = uz / lu + wz / lw, lt = Math.hypot(tx, ty, tz);
      nrm.push(tx / lt, ty / lt, tz / lt);
      kind.push(1);
    }
  }
  // Flächeninhalt: Σ |Su × Sv| · Zellgröße im Parameterraum (Riemann-Summe über die Rasterpunkte im Polygon);
  // ohne Rasterpunkte aus dem Randpolygon (Newell)
  let area;
  if (accepted > 0) area = areaSum;
  else {
    const P = fp.loops[0].pts, nL = P.length / 3;
    let ax = 0, ay = 0, az = 0;
    for (let k = 0; k < nL; k++) {
      const j = (k + 1) % nL;
      ax += (P[3 * k + 1] - P[3 * j + 1]) * (P[3 * k + 2] + P[3 * j + 2]);
      ay += (P[3 * k + 2] - P[3 * j + 2]) * (P[3 * k] + P[3 * j]);
      az += (P[3 * k] - P[3 * j]) * (P[3 * k + 1] + P[3 * j + 1]);
    }
    area = 0.5 * Math.hypot(ax, ay, az);
  }
  return { pts, nrm, kind, nInner: accepted, nBoundary: nB, area, polyKind: fp.kind, surface: S.kind };
}

/**
 * Alle (bzw. die zugeordneten) Teile abtasten.
 * opts: {assignment (stpClassify), classes (Liste der abzutastenden Klassen; null = alle; Vorgabe: wing, fuselage, htail, vtail),
 *        h (Rasterweite im Raum, Vorgabe 0.002 m), hEdge (Vorgabe min(h/2, 1 mm)), sag (Vorgabe 0.02 mm), maxPerFace (Vorgabe 300000),
 *        onProgress(fertig, gesamt)}.
 * Rückgabe {h, instances:[{key, name, cls, xyz (Float32Array, Welt, m), nrm (Float32Array: Einheitsnormale bzw. bei Randpunkten
 *           die Kantentangente), kind (Uint8Array: 0 Flächenpunkt, 1 Kantenpunkt, 2 Ecke), n,
 *           faceStart (Int32Array: erster Punkt jeder abgetasteten Fläche; die Punkte einer Fläche liegen zusammen),
 *           faceBox (Float32Array: je Fläche Hüllquader xmin, ymin, zmin, xmax, ymax, zmax in Metern),
 *           faceWidth (Float32Array: mittlere Breite jeder Fläche = Fläche / Diagonale ihres Hüllquaders, m),
 *           bodies:[{key, name, cls, start, end (Punktindizes), nFaces, nFailed, area (m²)}], nFaces, nFailed}],
 *           failures:[{instance, body, face, error}], stats:{points, faces, failed, ms, byKind}}.
 * Eine fehlerhafte Fläche bricht nichts ab; sie wird gezählt und mit Grund gemeldet.
 */
function stpSample(model, asm, opts) {
  opts = opts || {};
  const t0 = Date.now();
  const h = opts.h || 0.002;
  const o = { h, hEdge: opts.hEdge || Math.min(h / 2, 0.001), sag: opts.sag || 2e-5, maxPerFace: opts.maxPerFace || 300000, tolLoop: opts.tolLoop || 5e-5 };
  const wanted = opts.classes === null ? null : new Set(opts.classes || ['wing', 'fuselage', 'htail', 'vtail']);
  const asg = opts.assignment || null;
  const ctxs = new Map();
  const getCtx = (s, a) => {
    const key = s + ':' + a;
    let c = ctxs.get(key);
    if (!c) { c = stpGeoContext(model, s, a); ctxs.set(key, c); }
    return c;
  };
  let total = 0;
  for (const inst of asm.instances) for (const b of inst.bodies) {
    const cls = asg ? stpClassOf(asg, inst, b) : null;
    if (!wanted || wanted.has(cls)) total += b.faceIds.length;
  }
  const res = { h, instances: [], failures: [], stats: { points: 0, faces: 0, failed: 0, ms: 0, byKind: {} } };
  let done = 0;
  for (const inst of asm.instances) {
    // Punkte je Fläche als eigene Stücke, am Ende einmal zusammengefügt (Spitze ≈ 2 × Endgröße statt bis zu 3 × beim Verdoppeln)
    const cP = [], cN = [], cK = [];
    let nPts = 0;
    // Flächentabelle: erster Punkt jeder Fläche, ihr Hüllquader (Welt) und ihre mittlere Breite – begrenzt das Ziehen auf
    // Schnittebenen (stpSlab)
    let FS = new Int32Array(256), FB = new Float32Array(6 * 256), FW = new Float32Array(256), nF = 0;
    const ri = { key: inst.key, name: inst.name, cls: asg ? (asg.instances[inst.key] || 'other') : null, xyz: null, nrm: null, kind: null, n: 0, bodies: [], nFaces: 0, nFailed: 0,
      faceStart: null, faceBox: null, faceWidth: null };
    for (const b of inst.bodies) {
      const cls = asg ? stpClassOf(asg, inst, b) : null;
      const rb = { key: b.key, name: b.name, cls, start: nPts, end: nPts, nFaces: 0, nFailed: 0, area: 0 };
      ri.bodies.push(rb);
      if (wanted && !wanted.has(cls)) continue;
      const ctx = getCtx(b.unit, b.angle || 1);
      const M = b.matrix, ident = stpMatIsIdentity(M);
      for (const f of b.faceIds) {
        rb.nFaces++;
        done++;
        try {
          const fr = stpSampleFace(ctx, f, o);
          const k = fr.pts.length / 3;
          rb.area += fr.area;
          res.stats.byKind[fr.surface] = (res.stats.byKind[fr.surface] || 0) + 1;
          if (k > 0) {
            const pa = new Float32Array(3 * k), na = new Float32Array(3 * k);
            let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
            for (let q = 0; q < k; q++) {
              const x = fr.pts[3 * q], y = fr.pts[3 * q + 1], z = fr.pts[3 * q + 2];
              const nx = fr.nrm[3 * q], ny = fr.nrm[3 * q + 1], nz = fr.nrm[3 * q + 2];
              if (ident) { pa[3 * q] = x; pa[3 * q + 1] = y; pa[3 * q + 2] = z; na[3 * q] = nx; na[3 * q + 1] = ny; na[3 * q + 2] = nz; }
              else {
                pa[3 * q] = M[0] * x + M[1] * y + M[2] * z + M[3];
                pa[3 * q + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
                pa[3 * q + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
                na[3 * q] = M[0] * nx + M[1] * ny + M[2] * nz;
                na[3 * q + 1] = M[4] * nx + M[5] * ny + M[6] * nz;
                na[3 * q + 2] = M[8] * nx + M[9] * ny + M[10] * nz;
              }
              const px = pa[3 * q], py = pa[3 * q + 1], pz = pa[3 * q + 2];
              if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
            }
            if (nF + 1 > FS.length) {
              const a = new Int32Array(2 * FS.length); a.set(FS); FS = a;
              const bb = new Float32Array(6 * FS.length); bb.set(FB); FB = bb;
              const ww = new Float32Array(FS.length); ww.set(FW); FW = ww;
            }
            FS[nF] = nPts;
            FB[6 * nF] = x0; FB[6 * nF + 1] = y0; FB[6 * nF + 2] = z0; FB[6 * nF + 3] = x1; FB[6 * nF + 4] = y1; FB[6 * nF + 5] = z1;
            // mittlere Breite (Fläche / Diagonale des Hüllquaders): begrenzt, wie weit ihre Punkte auf eine Ebene gezogen werden
            const diag = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
            FW[nF] = diag > 0 ? fr.area / diag : 0;
            nF++;
            cP.push(pa); cN.push(na); cK.push(Uint8Array.from(fr.kind));
            nPts += k;
          }
        } catch (e) {
          rb.nFailed++;
          res.failures.push({ instance: inst.name, body: b.name, face: f, error: String(e && e.message || e) });
        }
        if (opts.onProgress && (done % 200 === 0)) opts.onProgress(done, total);
      }
      rb.end = nPts;
      ri.nFaces += rb.nFaces;
      ri.nFailed += rb.nFailed;
    }
    ri.xyz = new Float32Array(3 * nPts); ri.nrm = new Float32Array(3 * nPts); ri.kind = new Uint8Array(nPts);
    for (let c = 0, o3 = 0, o1 = 0; c < cP.length; c++) {
      ri.xyz.set(cP[c], o3); ri.nrm.set(cN[c], o3); ri.kind.set(cK[c], o1);
      o3 += cP[c].length; o1 += cK[c].length;
      cP[c] = cN[c] = cK[c] = null;
    }
    ri.n = nPts;
    ri.faceStart = FS.slice(0, nF);
    ri.faceBox = FB.slice(0, 6 * nF);
    ri.faceWidth = FW.slice(0, nF);
    res.stats.points += ri.n;
    res.stats.faces += ri.nFaces;
    res.stats.failed += ri.nFailed;
    res.instances.push(ri);
  }
  res.stats.ms = Date.now() - t0;
  return res;
}

// =====================================================================================================================
// 6. Zuordnung der Teile: Flügel, Rumpf, Höhenleitwerk, Seitenleitwerk, Sonstiges
// =====================================================================================================================

/** Namen vereinheitlichen: Großbuchstaben, Umlaute ausgeschrieben, Sonderzeichen → '_'. */
function stpNormName(s) {
  return String(s || '').toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS')
    .replace(/[^A-Z0-9]+/g, '_');
}

// Regeln in Prüfreihenfolge. 'w' = nur als ganzes Wort (Token), sonst Teilzeichenkette.
const STP_RULES = [
  // Sonstiges mit Vorrang: Antrieb, Einbauten, Ersatzkörper, Fahrwerk, Solarauflagen, Anbauteile, die aus der Außenform ragen
  ['other', ['ANTRIEB', 'MOTOR', 'PROPELLER', 'PROP', 'SPINNER', 'NABE', 'AUSBAU', 'EINBAU', 'AKKU', 'BATTER', 'INTERNAL',
    'SKELETT', 'SKELETON', 'MASSEN', 'ERSATZ', 'SOLAR', 'KUFE', 'FAHRWERK', 'LANDING', 'GEAR', 'SKID', 'START_LANDUNG',
    'PITOT', 'STAUROHR', 'SERVO', 'KAMERA', 'CAMERA', 'ANTENNE', 'ANTENNA', 'LICHT', 'LIGHT', 'BLICKFELD', 'RUDERHORN', 'HORN', 'GESTAENGE']],
  ['htail', ['HOEHENLEITWERK', 'HOEHENFLOSSE', 'HOEHENRUDER', 'HORIZONTAL', 'STABILI', 'ELEVATOR', ['HLW', 'w'], ['HTP', 'w'], ['HT', 'w']]],
  ['vtail', ['SEITENLEITWERK', 'SEITENFLOSSE', 'SEITENRUDER', 'VERTICAL', 'RUDDER', ['SLW', 'w'], ['VTP', 'w'], ['FIN', 'w'], ['VT', 'w']]],
  ['wing', ['FLUEGEL', 'FLUGEL', 'WING', 'TRAGFLAECHE', 'QUERRUDER', 'AILERON']],
  ['fuselage', ['RUMPF', 'FUSELAGE', 'GONDEL', 'NASE', 'WANNE', 'DECK', 'TRAEGER', 'TRAGER', 'BOOM', 'HECK', ['BODY', 'w'], ['POD', 'w']]],
];
// Anbauteile, die auch in einem eindeutig benannten Teil auf Körperebene ausgenommen werden (ragen aus der Außenform)
const STP_BODY_EXCLUDE = ['PITOT', 'STAUROHR', 'RUDERHORN', 'HORN', 'GESTAENGE', 'ANTENNE', 'ANTENNA', 'BLICKFELD', 'KUFE'];

/** Klasse nach Namensregeln; Rückgabe {cls, kw} oder null. Zuerst ganze Wörter (HLW, SLW, …: eindeutige Kürzel),
 *  dann Teilzeichenketten (auch in zusammengesetzten deutschen Wörtern, z. B. „Innenfluegel“). Zwischen „Sonstiges“ und
 *  den Bauteilklassen entscheidet die Regelreihenfolge; treffen mehrere Bauteilklassen, gilt das früheste Schlüsselwort
 *  im Namen („SLW_Rippe_ueber_HLW“ → Seitenleitwerk). */
function stpMatchName(name, rules) {
  const n = stpNormName(name);
  if (!n) return null;
  const R = rules || STP_RULES;
  const tokens = n.split('_').filter(Boolean);
  const pick = (cands) => {
    if (!cands.length) return null;
    const first = cands.reduce((a, b) => (b.r < a.r ? b : a));
    if (first.cls === 'other') return { cls: first.cls, kw: first.kw };
    const best = cands.filter((c) => c.cls !== 'other').reduce((a, b) => (b.pos < a.pos || (b.pos === a.pos && b.r < a.r) ? b : a));
    return { cls: best.cls, kw: best.kw };
  };
  const tok = [], sub = [];
  R.forEach(([cls, kws], r) => {
    for (const k of kws) {
      if (Array.isArray(k)) { const i = tokens.indexOf(k[0]); if (i >= 0) tok.push({ cls, kw: k[0], pos: i, r }); }
      else { const i = n.indexOf(k); if (i >= 0) sub.push({ cls, kw: k, pos: i, r }); }
    }
  });
  return pick(tok) || pick(sub);
}

/** Hüllquader eines Körpers aus den Eckpunkten seiner Kanten (Welt, m) – für die Zuordnung nach Geometrie. */
function stpBodyBounds(model, body) {
  const s = body.unit, M = body.matrix;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const seen = new Set();
  const out = [0, 0, 0];
  const add = (p) => { stpMatApply(M, p, out); for (let k = 0; k < 3; k++) { if (out[k] < lo[k]) lo[k] = out[k]; if (out[k] > hi[k]) hi[k] = out[k]; } };
  for (const f of body.faceIds) {
    const fa = model.args(f);
    if (!fa || !Array.isArray(fa[1])) continue;
    for (const b of fa[1]) {
      const ba = model.args(b);
      if (!ba) continue;
      const la = model.args(ba[1]);
      if (!la || !Array.isArray(la[1])) continue;
      for (const oe of la[1]) {
        const oa = model.args(oe);
        if (!oa) continue;
        const ea = model.args(oa[3]);
        if (!ea) continue;
        for (const v of [ea[1], ea[2]]) {
          if (seen.has(v)) continue;
          seen.add(v);
          const va = model.args(v);
          if (va && va[1]) add(stpPoint(model, va[1], s));
        }
        // Kreise: Mittelpunkt ± Radius
        const ct = model.typeOf(ea[3]);
        if (ct === 'CIRCLE') {
          const ca = model.args(ea[3]);
          const pl = stpPlacement(model, ca[1], s), R = ca[2] * s;
          for (const sx of [-1, 1]) for (const ax of [pl.x, pl.y]) add([pl.o[0] + sx * R * ax[0], pl.o[1] + sx * R * ax[1], pl.o[2] + sx * R * ax[2]]);
        }
      }
    }
  }
  return { lo, hi };
}

/** Hüllquader je Körper aus einer groben Abtastung aller Körper (Vorgabe: Raster 20 mm, Kanten 10 mm; die Abtastung legt an
 *  starken Krümmungen von selbst mehr Punkte). Anders als stpBodyBounds (nur Kantenecken und Kreise als Vollkreis) stimmt
 *  er auch für Dreh- und B-Spline-Flächen mit Nahtkanten, Pole und Teilbögen (an v1–v4 auf 0,1 mm wie mit 2 mm Raster).
 *  Körper ohne abgetastete Punkte: stpBodyBounds, als ungefähr markiert (genau: false).
 *  opts: {h, hEdge, onProgress(fertig, gesamt)}. Rückgabe Map Körper-Schlüssel → {lo, hi, genau}. */
function stpBodyBoxes(model, asm, opts) {
  opts = opts || {};
  const smp = stpSample(model, asm, { classes: null, h: opts.h || 0.02, hEdge: opts.hEdge || 0.01, sag: 2e-4, onProgress: opts.onProgress });
  const out = new Map();
  smp.instances.forEach((ri, k) => {
    const inst = asm.instances[k];
    ri.bodies.forEach((rb, j) => {
      if (rb.end > rb.start) {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let i = rb.start; i < rb.end; i++) for (let a = 0; a < 3; a++) { const v = ri.xyz[3 * i + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
        out.set(rb.key, { lo, hi, genau: true });
        return;
      }
      try { const bb = stpBodyBounds(model, inst.bodies[j]); if (isFinite(bb.lo[0]) && isFinite(bb.hi[0])) out.set(rb.key, { lo: bb.lo, hi: bb.hi, genau: false }); } catch (e) { /* ohne Quader */ }
    });
  });
  return out;
}

/**
 * Teile (und Körper) zuordnen: wing, fuselage, htail, vtail, other.
 * 1. Name des Teils (PRODUCT.id/name), sonst Beschreibung; 2. für Teile ohne eindeutigen Namen je Körper nach dessen Namen;
 * 3. sonst nach der Geometrie (Hüllquader im Flugzeugsystem: x hinten, y rechts, z oben).
 * Anbauteile wie Pitotrohr, Ruderhörner, Gestänge werden auch in eindeutig benannten Teilen auf Körperebene ausgenommen.
 * opts: {rules, geometry (false: ohne Schritt 3), boxes (Map Körper-Schlüssel → {lo, hi}, z. B. aus stpBodyBoxes; sonst
 * stpBodyBounds)}.
 * Rückgabe {instances: {key: cls}, bodies: {key: cls}, reasons: {key: Text}, names: {key: Name}} – frei änderbar;
 * stpClassOf(assignment, inst, body) liefert die gültige Klasse eines Körpers.
 */
function stpClassify(asm, model, opts) {
  opts = opts || {};
  const rules = opts.rules || STP_RULES;
  // Körper in Teilen ohne eindeutigen Namen: Bauteilklassen vor „Sonstiges“ (ein Servodeckel in der Flossenhaut gehört zur Flosse)
  const bodyRules = rules.filter((r) => r[0] !== 'other').concat(rules.filter((r) => r[0] === 'other'));
  const res = { instances: {}, bodies: {}, reasons: {}, names: {} };
  const undecided = [];
  for (const inst of asm.instances) {
    res.names[inst.key] = inst.name;
    // Name des Teils entscheidet für alle Körper; ohne Treffer im Namen gelten zuerst die Körpernamen, dann die Beschreibung
    const mt = stpMatchName(inst.name, rules) || stpMatchName(inst.product && inst.product.name, rules);
    const md = mt ? null : stpMatchName(inst.description, rules);
    const icls = mt ? mt.cls : null;
    res.instances[inst.key] = icls || 'other';
    res.reasons[inst.key] = mt ? `Name „${inst.name}“: ${mt.kw}` : (md ? `kein Schlüsselwort im Namen; Beschreibung: ${md.kw}` : 'kein Schlüsselwort im Namen');
    for (const b of inst.bodies) {
      res.names[b.key] = b.name;
      let bcls = icls, bwhy = 'wie das Teil';
      const ex = stpMatchName(b.name, [['other', STP_BODY_EXCLUDE]]);
      if (ex) { bcls = 'other'; bwhy = `Körpername „${b.name}“: ${ex.kw} (Anbauteil)`; }
      else if (!icls) {
        const bm = stpMatchName(b.name, bodyRules);
        if (bm) { bcls = bm.cls; bwhy = `Körpername „${b.name}“: ${bm.kw}`; }
        else if (md) { bcls = md.cls; bwhy = `Beschreibung des Teils: ${md.kw}`; }
        else { bcls = null; undecided.push({ inst, b }); }
      }
      res.bodies[b.key] = bcls || 'other';
      res.reasons[b.key] = bwhy;
    }
    // Teil ohne eindeutigen Namen: Klasse des Teils = häufigste Körperklasse
    if (!icls) {
      const cnt = {};
      for (const b of inst.bodies) { const c = res.bodies[b.key]; cnt[c] = (cnt[c] || 0) + b.faceIds.length; }
      const best = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0];
      if (best) { res.instances[inst.key] = best; res.reasons[inst.key] += `; nach den Körpern: ${best}`; }
    }
  }
  // Geometrie für Körper ohne Namensmerkmal
  if (undecided.length && model && opts.geometry !== false) {
    const boxes = new Map();
    let glo = [Infinity, Infinity, Infinity], ghi = [-Infinity, -Infinity, -Infinity];
    for (const inst of asm.instances) for (const b of inst.bodies) {
      let bb = opts.boxes ? opts.boxes.get(b.key) : null;
      if (!bb) { try { bb = stpBodyBounds(model, b); } catch (e) { continue; } }
      if (!isFinite(bb.lo[0])) continue;
      boxes.set(b.key, bb);
      for (let k = 0; k < 3; k++) { glo[k] = Math.min(glo[k], bb.lo[k]); ghi[k] = Math.max(ghi[k], bb.hi[k]); }
    }
    const gd = [ghi[0] - glo[0], ghi[1] - glo[1], ghi[2] - glo[2]];
    for (const { inst, b } of undecided) {
      const bb = boxes.get(b.key);
      let cls = 'other', why = 'Geometrie: ohne Hüllquader';
      if (bb) {
        const d = [bb.hi[0] - bb.lo[0], bb.hi[1] - bb.lo[1], bb.hi[2] - bb.lo[2]];
        const c = [(bb.hi[0] + bb.lo[0]) / 2, (bb.hi[1] + bb.lo[1]) / 2, (bb.hi[2] + bb.lo[2]) / 2];
        const aft = (c[0] - glo[0]) / (gd[0] || 1);
        const small = Math.max(d[0], d[1], d[2]) < 0.05 * Math.max(gd[0], gd[1], gd[2]);
        if (small) { cls = 'other'; why = 'Geometrie: klein gegenüber dem Modell'; }
        else if (d[1] > 0.6 * gd[1] && d[1] > 3 * d[0] && d[1] > 5 * d[2]) { cls = 'wing'; why = 'Geometrie: größte Spannweite, flach'; }
        else if (d[2] > 1.2 * d[1] && d[2] > 0.25 * d[0] && Math.abs(c[1]) < 0.1 * gd[1] && aft > 0.5) { cls = 'vtail'; why = 'Geometrie: hoch und schmal, hinten'; }
        else if (d[1] > 2 * d[2] && d[1] < 0.6 * gd[1] && aft > 0.6) { cls = 'htail'; why = 'Geometrie: breit und flach, hinten'; }
        else if (d[0] > 2 * Math.max(d[1], d[2]) && Math.abs(c[1]) < 0.1 * gd[1]) { cls = 'fuselage'; why = 'Geometrie: lang in x, auf der Mittelebene'; }
        else why = 'Geometrie: keine eindeutige Form';
      }
      res.bodies[b.key] = cls;
      res.reasons[b.key] = why;
    }
    // Teilklassen neu bestimmen
    for (const inst of asm.instances) {
      if (stpMatchName(inst.name, rules) || stpMatchName(inst.product && inst.product.name, rules) || stpMatchName(inst.description, rules)) continue;
      const cnt = {};
      for (const b of inst.bodies) { const c = res.bodies[b.key]; cnt[c] = (cnt[c] || 0) + b.faceIds.length; }
      const best = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0];
      if (best) res.instances[inst.key] = best;
    }
  }
  return res;
}

/** Gültige Klasse eines Körpers nach der (vom Nutzer änderbaren) Zuordnung. */
function stpClassOf(assignment, inst, body) {
  if (!assignment) return null;
  const ik = typeof inst === 'string' ? inst : inst.key;
  const bk = body ? (typeof body === 'string' ? body : body.key) : null;
  if (bk && assignment.bodies && assignment.bodies[bk]) return assignment.bodies[bk];
  return (assignment.instances && assignment.instances[ik]) || 'other';
}

/** Punkte, Normalen/Tangenten und Punktarten aller Körper einer Klasse sammeln.
 *  Rückgabe {xyz, nrm, kind, n, parts:[Namen], faceStart, faceBox} (Flächentabelle wie bei stpSample, umnummeriert). */
function stpGather(samples, assignment, cls) {
  let n = 0, nf = 0;
  const parts = new Set();
  const take = [];
  // Flächen eines Körpers: Einträge der Flächentabelle mit start ∈ [rb.start, rb.end)
  const facesOf = (ri, rb) => {
    const fs = ri.faceStart;
    if (!fs || !fs.length) return [0, 0];
    let lo = 0, hi = fs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (fs[m] < rb.start) lo = m + 1; else hi = m; }
    let e = lo;
    while (e < fs.length && fs[e] < rb.end) e++;
    return [lo, e];
  };
  for (const ri of samples.instances) for (const rb of ri.bodies) {
    const c = assignment ? stpClassOf(assignment, ri.key, rb.key) : rb.cls;
    if (c !== cls || rb.end <= rb.start) continue;
    const fr = facesOf(ri, rb);
    take.push([ri, rb, fr]);
    n += rb.end - rb.start;
    nf += fr[1] - fr[0];
    parts.add(ri.name);
  }
  const xyz = new Float32Array(3 * n), nrm = new Float32Array(3 * n), kind = new Uint8Array(n);
  const faceStart = new Int32Array(nf), faceBox = new Float32Array(6 * nf), faceWidth = new Float32Array(nf);
  let o = 0, of = 0;
  for (const [ri, rb, fr] of take) {
    xyz.set(ri.xyz.subarray(3 * rb.start, 3 * rb.end), 3 * o);
    nrm.set(ri.nrm.subarray(3 * rb.start, 3 * rb.end), 3 * o);
    if (ri.kind) kind.set(ri.kind.subarray(rb.start, rb.end), o);
    for (let f = fr[0]; f < fr[1]; f++) {
      faceStart[of] = ri.faceStart[f] - rb.start + o;
      faceBox.set(ri.faceBox.subarray(6 * f, 6 * f + 6), 6 * of);
      faceWidth[of] = ri.faceWidth ? ri.faceWidth[f] : Infinity;
      of++;
    }
    o += rb.end - rb.start;
  }
  return { xyz, nrm, kind, n, parts: [...parts], faceStart, faceBox, faceWidth };
}

/** Gruppen der Punkte entlang einer Achse (Eimer zu bw m, getrennt durch Lücken ≥ gap m).
 *  Rückgabe [{lo, hi, mid, n}] (Meter) aufsteigend. */
function stpClusters(G, ax, bw, gap) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < G.n; i++) { const v = G.xyz[3 * i + ax]; if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi >= lo)) return [];
  const nb = Math.max(1, Math.ceil((hi - lo) / bw) + 1), cnt = new Int32Array(nb);
  for (let i = 0; i < G.n; i++) cnt[Math.floor((G.xyz[3 * i + ax] - lo) / bw)]++;
  const out = [], gb = Math.ceil(gap / bw);
  let cur = null, leer = 0;
  for (let b = 0; b < nb; b++) {
    if (cnt[b]) {
      if (!cur || leer >= gb) { cur = { b0: b, b1: b, n: 0 }; out.push(cur); }
      cur.b1 = b; cur.n += cnt[b]; leer = 0;
    } else leer++;
  }
  return out.map((c) => ({ lo: lo + c.b0 * bw, hi: lo + (c.b1 + 1) * bw, mid: lo + (c.b0 + c.b1 + 1) * bw / 2, n: c.n }));
}

/** Teilmenge gesammelter Punkte (stpGather): ganze Flächen, deren Hüllquader keepFace(lo, hi) erfüllt; ohne Flächentabelle
 *  einzelne Punkte nach keepPoint([x, y, z]). Rückgabe im selben Aufbau wie stpGather. */
function stpSubset(G, keepFace, keepPoint) {
  const FS = G.faceStart, nF = FS ? FS.length : 0;
  const runs = [];
  if (nF) {
    for (let f = 0; f < nF; f++) {
      const b = G.faceBox.subarray(6 * f, 6 * f + 6);
      if (keepFace([b[0], b[1], b[2]], [b[3], b[4], b[5]])) runs.push([FS[f], f + 1 < nF ? FS[f + 1] : G.n, f]);
    }
  } else {
    for (let i = 0; i < G.n; i++) if (keepPoint([G.xyz[3 * i], G.xyz[3 * i + 1], G.xyz[3 * i + 2]])) runs.push([i, i + 1, -1]);
  }
  let n = 0;
  for (const r of runs) n += r[1] - r[0];
  const xyz = new Float32Array(3 * n), nrm = new Float32Array(3 * n), kind = new Uint8Array(n);
  const faceStart = new Int32Array(nF ? runs.length : 0), faceBox = new Float32Array(nF ? 6 * runs.length : 0), faceWidth = new Float32Array(nF ? runs.length : 0);
  let o = 0;
  runs.forEach((r, k) => {
    xyz.set(G.xyz.subarray(3 * r[0], 3 * r[1]), 3 * o);
    nrm.set(G.nrm.subarray(3 * r[0], 3 * r[1]), 3 * o);
    if (G.kind) kind.set(G.kind.subarray(r[0], r[1]), o);
    if (nF) { faceStart[k] = o; faceBox.set(G.faceBox.subarray(6 * r[2], 6 * r[2] + 6), 6 * k); faceWidth[k] = G.faceWidth ? G.faceWidth[r[2]] : Infinity; }
    o += r[1] - r[0];
  });
  return { xyz, nrm, kind, n, parts: G.parts, faceStart: nF ? faceStart : null, faceBox: nF ? faceBox : null, faceWidth: nF ? faceWidth : null };
}

/** Rumpf für DATCOM: nur der Körper um die Mittelebene. Je Scheibe in x (Vorgabe 10 mm) werden die gesammelten Punkte in y
 *  gruppiert (Eimer 2 mm, Lücke ≥ 20 mm); es bleiben die Gruppen, die bis auf 20 mm an y = 0 heranreichen. Seitlich
 *  getrennte Teile (Träger eines Doppelträgers, Außengondeln) fallen weg: DATCOM kennt nur einen Rumpf, und jede
 *  Rumpfkontur verbände sonst die äußersten Punkte links und rechts (halbe Breite bis zum Träger, ein Höhenleitwerk
 *  zwischen den Trägern läge „im Rumpf“). Ein Teil, das ohne Lücke am Rumpf hängt, bleibt. Ohne seitliche Teile kommt G
 *  unverändert zurück. opts: {slab, bin, gap, center} (m).
 *  Rückgabe wie stpGather (Teilmenge; Flächen, die geteilt werden, behalten ihren Hüllquader), dazu
 *  .side = [{y, x0, x1, n}]: Lage der weggelassenen Teile (mittleres y, Bereich in x, Punkte), nach Lage zusammengefasst. */
function stpCentralPart(G, opts) {
  opts = opts || {};
  if (!G || !G.n) return G;
  const X = G.xyz, n = G.n, gap = opts.gap || 0.02, tol = opts.center !== undefined ? opts.center : 0.02;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = X[3 * i], y = X[3 * i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const sx = Math.max(opts.slab || 0.01, (x1 - x0) / 5000), by = Math.max(opts.bin || 0.002, (y1 - y0) / 4000);
  const nx = Math.floor((x1 - x0) / sx) + 1, ny = Math.floor((y1 - y0) / by) + 1;
  const cnt = new Int32Array(nx * ny), bin = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const b = Math.min(nx - 1, Math.floor((X[3 * i] - x0) / sx)) * ny + Math.min(ny - 1, Math.floor((X[3 * i + 1] - y0) / by));
    bin[i] = b; cnt[b]++;
  }
  const keep = new Uint8Array(nx * ny), gb = Math.ceil(gap / by), seite = [];
  let weg = 0;
  for (let ix = 0; ix < nx; ix++) {
    const o = ix * ny, runs = [];
    let a = -1, last = -1;
    for (let iy = 0; iy < ny; iy++) {
      if (!cnt[o + iy]) continue;
      if (a < 0 || iy - last - 1 >= gb) { if (a >= 0) runs.push([a, last]); a = iy; }
      last = iy;
    }
    if (a >= 0) runs.push([a, last]);
    for (const [b0, b1] of runs) {
      const ylo = y0 + b0 * by, yhi = y0 + (b1 + 1) * by;
      if (ylo <= tol && yhi >= -tol) { for (let iy = b0; iy <= b1; iy++) keep[o + iy] = 1; continue; }
      let c = 0;
      for (let iy = b0; iy <= b1; iy++) c += cnt[o + iy];
      weg += c;
      seite.push({ y: 0.5 * (ylo + yhi), x: x0 + (ix + 0.5) * sx, n: c });
    }
  }
  if (!weg) return G;
  // weggelassene Teile nach Lage zusammenfassen (Abstand in y unter 2 Lücken)
  seite.sort((p, q) => p.y - q.y);
  const side = [];
  for (const s of seite) {
    const t = side[side.length - 1];
    if (t && s.y - t.yMax < 2 * gap) { t.yS += s.y * s.n; t.n += s.n; t.yMax = s.y; t.x0 = Math.min(t.x0, s.x - sx / 2); t.x1 = Math.max(t.x1, s.x + sx / 2); }
    else side.push({ yS: s.y * s.n, n: s.n, yMax: s.y, x0: s.x - sx / 2, x1: s.x + sx / 2 });
  }
  // Teilmenge: je Fläche die zusammenhängenden behaltenen Punkte (Flächentabelle bleibt gültig)
  const FS = G.faceStart && G.faceStart.length ? G.faceStart : null, nF = FS ? FS.length : 0, runs = [];
  const laeufe = (s, e, f) => {
    let r0 = -1;
    for (let i = s; i < e; i++) { const k = keep[bin[i]]; if (k && r0 < 0) r0 = i; else if (!k && r0 >= 0) { runs.push([r0, i, f]); r0 = -1; } }
    if (r0 >= 0) runs.push([r0, e, f]);
  };
  if (nF) { if (FS[0] > 0) laeufe(0, FS[0], -1); for (let f = 0; f < nF; f++) laeufe(FS[f], f + 1 < nF ? FS[f + 1] : n, f); }
  else laeufe(0, n, -1);
  let m = 0;
  for (const r of runs) m += r[1] - r[0];
  const xyz = new Float32Array(3 * m), nrm = new Float32Array(3 * m), kind = new Uint8Array(m);
  const faceStart = new Int32Array(nF ? runs.length : 0), faceBox = new Float32Array(nF ? 6 * runs.length : 0), faceWidth = new Float32Array(nF ? runs.length : 0);
  let o = 0;
  runs.forEach((r, k) => {
    xyz.set(G.xyz.subarray(3 * r[0], 3 * r[1]), 3 * o);
    nrm.set(G.nrm.subarray(3 * r[0], 3 * r[1]), 3 * o);
    if (G.kind) kind.set(G.kind.subarray(r[0], r[1]), o);
    if (nF) {
      faceStart[k] = o;
      if (r[2] >= 0) { faceBox.set(G.faceBox.subarray(6 * r[2], 6 * r[2] + 6), 6 * k); faceWidth[k] = G.faceWidth ? G.faceWidth[r[2]] : Infinity; }
      else { faceBox.set([-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity], 6 * k); faceWidth[k] = Infinity; }
    }
    o += r[1] - r[0];
  });
  return { xyz, nrm, kind, n: m, parts: G.parts, faceStart: nF ? faceStart : null, faceBox: nF ? faceBox : null, faceWidth: nF ? faceWidth : null,
    side: side.map((t) => ({ y: t.yS / t.n, x0: t.x0, x1: t.x1, n: t.n })) };
}

// =====================================================================================================================
// 7. Schnitte und Kennwerte
// =====================================================================================================================

/** Index der Punkte nach einer Koordinate (Eimer zu 'bw' m) für schnelle Scheibenabfragen. */
function stpAxisIndex(G, ax, bw) {
  bw = bw || 0.0005;
  const n = G.n, X = G.xyz;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const v = X[3 * i + ax]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const nb = Math.max(1, Math.ceil((hi - lo) / bw) + 1);
  const cnt = new Int32Array(nb + 1);
  for (let i = 0; i < n; i++) cnt[((X[3 * i + ax] - lo) / bw | 0) + 1]++;
  for (let b = 0; b < nb; b++) cnt[b + 1] += cnt[b];
  const order = new Int32Array(n), fill = cnt.slice(0, nb);
  for (let i = 0; i < n; i++) order[fill[(X[3 * i + ax] - lo) / bw | 0]++] = i;
  return { ax, lo, hi, bw, nb, start: cnt, order };
}

/** Toleranz (m), um die ein auf die Schnittebene gezogener Punkt den Hüllquader seiner Fläche verlassen darf. */
const STP_SLAB_BOX_TOL = 1e-4;

/**
 * Scheibe |p_ax − c| < δ: Punkte auf die Ebene p_ax = c ziehen – Flächenpunkte tangential in Richtung des stärksten
 * Anstiegs von p_ax (aus der Normale), Kantenpunkte entlang ihrer Kante. Rückgabe Float64Array (a, b) mit a = Koordinate i1,
 * b = Koordinate i2. Punkte auf Flächen fast parallel zur Ebene (|n_ax| > 0,9), auf Kanten fast parallel zur Ebene
 * (|t_ax| < 0,3) und Ecken zählen nur, wenn sie in der Ebene liegen (|e| < flat).
 * Das Ziehen darf eine Fläche nicht über ihr Ende hinaus verlängern (sonst Scheinpunkte außerhalb des Körpers, z. B. an
 * Schlitzwänden, Fasen, Stoßflächen von Schalen an einer gepfeilten Nase). Mit der Flächentabelle aus stpGather gilt daher:
 * ein gezogener Punkt muss im Hüllquader seiner Fläche bleiben (Toleranz 0,1 mm), und ein Flächenpunkt wird höchstens um
 * die halbe mittlere Breite seiner Fläche (G.faceWidth) entlang der Fläche gezogen – schmale Flächen tragen so über ihre
 * Randkanten bei, deren Punkte entlang der Kante gezogen werden und dabei auf der Kante bleiben. Ohne Flächentabelle
 * entfallen beide Prüfungen.
 */
function stpSlab(G, I, c, delta, i1, i2, flat) {
  const ax = I.ax, X = G.xyz, N = G.nrm, KD = G.kind;
  flat = flat === undefined ? 2e-4 : flat;
  const FS = G.faceStart && G.faceStart.length ? G.faceStart : null, FB = G.faceBox, FWd = G.faceWidth, nF = FS ? FS.length : 0, tol = STP_SLAB_BOX_TOL;
  const faceOf = (i) => {
    let lo = 0, hi = nF - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (FS[m] <= i) lo = m; else hi = m - 1; }
    return lo;
  };
  // gezogener Punkt (Ebene c, Koordinaten a, b) im Hüllquader der Fläche f?
  const inBox = (f, a, b) => {
    const o = 6 * f;
    return c >= FB[o + ax] - tol && c <= FB[o + 3 + ax] + tol && a >= FB[o + i1] - tol && a <= FB[o + 3 + i1] + tol &&
      b >= FB[o + i2] - tol && b <= FB[o + 3 + i2] + tol;
  };
  let b0 = Math.floor((c - delta - I.lo) / I.bw), b1 = Math.floor((c + delta - I.lo) / I.bw);
  if (b0 < 0) b0 = 0;
  if (b1 > I.nb - 1) b1 = I.nb - 1;
  const out = [], ok = [];
  for (let b = b0; b <= b1; b++) {
    for (let q = I.start[b]; q < I.start[b + 1]; q++) {
      const i = I.order[q];
      const e = X[3 * i + ax] - c;
      if (e > delta || e < -delta) continue;
      const kd = KD ? KD[i] : 0;
      if (kd === 1) {
        const tg = N[3 * i + ax];
        if (tg > -0.3 && tg < 0.3) { if (Math.abs(e) <= flat) { out.push(X[3 * i + i1], X[3 * i + i2]); ok.push(1); } continue; }
        const g = -e / tg;
        const pa = X[3 * i + i1] + g * N[3 * i + i1], pb = X[3 * i + i2] + g * N[3 * i + i2];
        if (FS && !inBox(faceOf(i), pa, pb)) continue;
        out.push(pa, pb);
        ok.push(1);
        continue;
      }
      if (kd === 2) { if (Math.abs(e) <= flat) { out.push(X[3 * i + i1], X[3 * i + i2]); ok.push(2); } continue; }
      const na = N[3 * i + ax], ta = 1 - na * na;
      if (ta < 0.19 || (N[3 * i] === 0 && N[3 * i + 1] === 0 && N[3 * i + 2] === 0)) {
        if (Math.abs(e) <= flat) { out.push(X[3 * i + i1], X[3 * i + i2]); ok.push(0); }
        continue;
      }
      const f0 = FS ? faceOf(i) : -1;
      // Weg entlang der Fläche |e|/√(1 − n_ax²) höchstens die halbe mittlere Breite der Fläche
      if (f0 >= 0 && FWd && e * e > 0.25 * FWd[f0] * FWd[f0] * ta) {
        if (Math.abs(e) <= flat) { out.push(X[3 * i + i1], X[3 * i + i2]); ok.push(0); }
        continue;
      }
      // p' = p + λ t,  t = e_ax − n_ax n,  λ = −e / t_ax
      const f = e * na / ta;
      const pa = X[3 * i + i1] + f * N[3 * i + i1], pb = X[3 * i + i2] + f * N[3 * i + i2];
      if (f0 >= 0 && !inBox(f0, pa, pb)) continue;
      out.push(pa, pb);
      ok.push(0);
    }
  }
  const res = Float64Array.from(out);
  res.kind = Uint8Array.from(ok);          // Punktart je Punkt (0 Fläche, 1 Kante, 2 Ecke)
  return res;
}

/** Konvexe Hülle (monotone Kette), Indizes gegen den Uhrzeigersinn. */
function stpHull(P) {
  const n = P.length / 2;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => (P[2 * a] - P[2 * b]) || (P[2 * a + 1] - P[2 * b + 1]));
  const cross = (o, a, b) => (P[2 * a] - P[2 * o]) * (P[2 * b + 1] - P[2 * o + 1]) - (P[2 * a + 1] - P[2 * o + 1]) * (P[2 * b] - P[2 * o]);
  const lower = [], upper = [];
  for (const i of idx) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
  for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

/** Kosinusverteilte Stellen 0 … 1 (n Stück). */
function stpCosineSpacing(n) {
  const r = [];
  for (let k = 0; k < n; k++) r.push(0.5 * (1 - Math.cos(Math.PI * k / (n - 1))));
  return r;
}

/** Lineare Interpolation in einer nach x steigenden Liste [[x, y], …]. */
function stpInterp(arr, x) {
  if (!arr.length) return NaN;
  if (x <= arr[0][0]) return arr[0][1];
  let lo = 0, hi = arr.length - 1;
  if (x >= arr[hi][0]) return arr[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m][0] <= x) lo = m; else hi = m; }
  const a = arr[lo], b = arr[hi];
  return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1e-30);
}

/**
 * Profil aus Schnittpunkten (a = x, b = Dickenrichtung z bzw. y). Sehne = weitestes Punktpaar der Hülle, verfeinert:
 * Hinterkante = Mitte der Endleiste (stumpf oder spitz), Nase = weitester Punkt von dieser Mitte.
 * Rückgabe {le:[a,b], te:[a,b], chord, angle (rad, positiv: Nase in +b), tc, xtc, camber, xcamber, teThickness,
 *           xc, upper, lower (41 Stellen), arcUpper, arcLower (Bogenlängen, m), n, gap} oder null.
 */
function stpProfile(P, opts) {
  opts = opts || {};
  const n = P.length / 2;
  if (n < 20) return null;
  const KP = P.kind || null;
  const hull = stpHull(P);
  if (hull.length < 3) return null;
  let best = -1, A = hull[0], B = hull[0];
  for (let i = 0; i < hull.length; i++) for (let j = i + 1; j < hull.length; j++) {
    const a = hull[i], b = hull[j];
    const d = (P[2 * a] - P[2 * b]) ** 2 + (P[2 * a + 1] - P[2 * b + 1]) ** 2;
    if (d > best) { best = d; A = a; B = b; }
  }
  let le = [P[2 * A], P[2 * A + 1]], te = [P[2 * B], P[2 * B + 1]];
  if (le[0] > te[0]) { const t = le; le = te; te = t; }
  let teT = 0;
  // Nase: weitester Hüllpunkt von der Endleistenmitte (die Hülle enthält nur Punkte der Außenkontur; Innenpunkte von
  // Holmen, Kernen usw. stören nicht). Bei glatter, dicht abgetasteter Nase liegt der wahre weiteste Punkt zwischen zwei
  // Hüllpunkten; der Abstand ändert sich dort nur quadratisch (Fehler in der Tiefe ≈ s²/(8R): Punktabstand s 0,3 mm,
  // Nasenradius R 4 mm → 3 µm), quer zur Sehne um bis zu ±s/2. Verfeinert wird mit einer Parabel durch den Hüllpunkt und
  // je zwei Hüllnachbarn, nur wenn sie glatt passt (Restfehler ≤ 2 µm), ihr Scheitel zwischen den direkten Nachbarn liegt
  // und höchstens 20 µm weiter reicht. Eine eckige Nase (Profil als Vieleck) behält so ihren Eckpunkt.
  const noseFromHull = () => {
    const H = hull.length;
    let kb = 0, db = -1;
    for (let k = 0; k < H; k++) { const j = hull[k], d = Math.hypot(P[2 * j] - te[0], P[2 * j + 1] - te[1]); if (d > db) { db = d; kb = k; } }
    const j0 = hull[kb];
    le = [P[2 * j0], P[2 * j0 + 1]];
    if (H < 5 || !(db > 0)) return;
    const ux = (le[0] - te[0]) / db, uy = (le[1] - te[1]) / db, vx = -uy, vy = ux;
    const idx = [-2, -1, 0, 1, 2].map((o) => hull[(kb + o + 2 * H) % H]);
    const z = idx.map((j) => (P[2 * j] - le[0]) * vx + (P[2 * j + 1] - le[1]) * vy);
    const d = idx.map((j) => Math.hypot(P[2 * j] - te[0], P[2 * j + 1] - te[1]) - db);
    const up = z[0] < z[1] && z[1] < z[2] && z[2] < z[3] && z[3] < z[4], dn = z[0] > z[1] && z[1] > z[2] && z[2] > z[3] && z[3] > z[4];
    if (!up && !dn) return;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
    for (let k = 0; k < 5; k++) { const zz = z[k], z2 = zz * zz; s0 += 1; s1 += zz; s2 += z2; s3 += z2 * zz; s4 += z2 * z2; t0 += d[k]; t1 += d[k] * zz; t2 += d[k] * z2; }
    const sol = stpSolve([[s0, s1, s2], [s1, s2, s3], [s2, s3, s4]], [t0, t1, t2]);
    if (!sol || !(sol[2] < 0)) return;
    let rr = 0;
    for (let k = 0; k < 5; k++) rr += (d[k] - sol[0] - sol[1] * z[k] - sol[2] * z[k] * z[k]) ** 2;
    if (Math.sqrt(rr / 5) > 2e-6) return;
    const zv = -sol[1] / (2 * sol[2]), dv = sol[0] - sol[1] * sol[1] / (4 * sol[2]);
    if (!(zv > Math.min(z[1], z[3]) && zv < Math.max(z[1], z[3])) || !(dv > -1e-6 && dv < 2e-5)) return;
    // Punkt der Hülle bei zv (zwischen den benachbarten Hüllpunkten)
    const k1 = (zv - z[1]) * (zv - z[2]) <= 0 ? 1 : 2, ja = idx[k1], jb = idx[k1 + 1];
    const f = (zv - z[k1]) / ((z[k1 + 1] - z[k1]) || 1e-30);
    le = [P[2 * ja] + f * (P[2 * jb] - P[2 * ja]), P[2 * ja + 1] + f * (P[2 * jb + 1] - P[2 * ja + 1])];
  };
  for (let it = 0; it < 4; it++) {
    if (it >= 2) noseFromHull();
    const c = Math.hypot(te[0] - le[0], te[1] - le[1]);
    const ex = (te[0] - le[0]) / c, ey = (te[1] - le[1]) / c;
    const nx = -ey, ny = ex;
    let smax = -Infinity, smaxE = -Infinity;
    for (let k = 0; k < n; k++) {
      const s = (P[2 * k] - le[0]) * ex + (P[2 * k + 1] - le[1]) * ey;
      if (s > smax) smax = s;
      if (KP && KP[k] && s > smaxE) smaxE = s;
    }
    // Liegt die Endleiste auf einer Flächenkante, gilt die Kante: Flächenpunkte, die beim Ziehen auf die Ebene über eine
    // gepfeilte Kante hinauswandern (bis ≈ δ·tan Pfeilung), werden abgeschnitten.
    if (smaxE > smax - Math.max(5e-4, 0.003 * c)) smax = smaxE;
    // Endleiste: Punkte bis eps vor dem hintersten; Mitte quer zur Sehne, Lage längs = hinterster Punkt
    const eps = Math.max(1e-4, Math.min(3e-4, 0.001 * c));
    let qmin = Infinity, qmax = -Infinity;
    for (let k = 0; k < n; k++) {
      const dx = P[2 * k] - le[0], dy = P[2 * k + 1] - le[1];
      const s = dx * ex + dy * ey;
      if (s < smax - eps) continue;
      const q = dx * nx + dy * ny;
      if (q < qmin) qmin = q;
      if (q > qmax) qmax = q;
    }
    const qm = 0.5 * (qmin + qmax);
    te = [le[0] + smax * ex + qm * nx, le[1] + smax * ey + qm * ny];
    teT = qmax - qmin;
    if (it >= 1) continue;
    // Nase (Grobwert): weitester Hüllpunkt von der Endleistenmitte
    let dmax = -1, kb = hull[0];
    for (const k of hull) { const d = (P[2 * k] - te[0]) ** 2 + (P[2 * k + 1] - te[1]) ** 2; if (d > dmax) { dmax = d; kb = k; } }
    le = [P[2 * kb], P[2 * kb + 1]];
  }
  const c = Math.hypot(te[0] - le[0], te[1] - le[1]);
  const ex = (te[0] - le[0]) / c, ey = (te[1] - le[1]) / c, nx = -ey, ny = ex;
  const angle = Math.atan2(le[1] - te[1], te[0] - le[0]);
  // Hüllkurven Ober-/Unterseite im Sehnensystem. Erst eine vorläufige Skelettlinie aus groben Eimern (beide Seiten in
  // jedem Eimer), dann jeden Punkt der Ober- oder Unterseite zuordnen, dann je feinem Eimer der äußerste Punkt.
  const xiA = new Float64Array(n), zeA = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const dx = P[2 * k] - le[0], dy = P[2 * k + 1] - le[1];
    xiA[k] = (dx * ex + dy * ey) / c; zeA[k] = (dx * nx + dy * ny) / c;
  }
  const binner = (NBx) => (xi) => {
    if (xi <= 0) return 0;
    if (xi >= 1) return NBx - 1;
    const k = Math.floor(Math.acos(1 - 2 * xi) / Math.PI * NBx);
    return k < 0 ? 0 : k >= NBx ? NBx - 1 : k;
  };
  const NBc = 30, bc = binner(NBc), bMax = new Float64Array(NBc).fill(-Infinity), bMin = new Float64Array(NBc).fill(Infinity), bX = new Float64Array(NBc), bN = new Int32Array(NBc);
  for (let k = 0; k < n; k++) {
    if (xiA[k] < 0 || xiA[k] > 1) continue;
    const b = bc(xiA[k]);
    if (zeA[k] > bMax[b]) bMax[b] = zeA[k];
    if (zeA[k] < bMin[b]) bMin[b] = zeA[k];
    bX[b] += xiA[k]; bN[b]++;
  }
  const mean = [[0, 0]];
  for (let b = 0; b < NBc; b++) if (bN[b] >= 4 && bMax[b] - bMin[b] > 1e-4) mean.push([bX[b] / bN[b], 0.5 * (bMax[b] + bMin[b])]);
  mean.push([1, 0]);
  mean.sort((p, q) => p[0] - q[0]);
  const NB = opts.bins || Math.max(40, Math.min(150, Math.round(c / 0.0025)));
  const bf = binner(NB);
  // Nase (bis 5 % der Tiefe): die konvexe Hülle ist dort die Außenkontur. Ihre beiden Ketten ab dem vordersten Hüllpunkt
  // (gegen den Uhrzeigersinn erst die Unterseite, dann zurück über die Oberseite) ersetzen die Eimer: an der Nase sind die
  // Eimer sehr schmal und oft nur mit Innenpunkten (Kernkante, Hautinnenseite) besetzt, und die vorläufige Skelettlinie
  // ordnet Punkte dort unsicher zu.
  const XH = 0.05, hullUp = [], hullLo = [];
  {
    const H = hull.length;
    let k0 = 0;
    for (let k = 1; k < H; k++) if (xiA[hull[k]] < xiA[hull[k0]]) k0 = k;
    for (let q = 1; q < H; q++) { const j = hull[(k0 + q) % H]; if (xiA[j] > XH) break; if (xiA[j] > 0) hullLo.push([xiA[j], zeA[j]]); }
    for (let q = 1; q < H; q++) { const j = hull[(k0 - q + H) % H]; if (xiA[j] > XH) break; if (xiA[j] > 0) hullUp.push([xiA[j], zeA[j]]); }
  }
  const upB = new Array(NB).fill(null), loB = new Array(NB).fill(null);
  for (let k = 0; k < n; k++) {
    const xi = xiA[k], ze = zeA[k];
    if (xi <= XH || xi > 1.01) continue;
    const b = bf(xi);
    if (ze >= stpInterp(mean, xi)) { if (!upB[b] || ze > upB[b][1]) upB[b] = [xi, ze]; }
    else if (!loB[b] || ze < loB[b][1]) loB[b] = [xi, ze];
  }
  // Beide Seiten beginnen an der Nase (0, 0) und enden an der Endleiste (1, ±halbe Endleistendicke): sonst hielte die
  // Interpolation hinter dem letzten Eimerpunkt einer Seite dessen Höhe fest (an einer spitzen Endleiste fehlen der
  // Oberseite oft die letzten Punkte, weil die Kantenpunkte knapp unter der Skelettlinie liegen) – Scheindicke dort.
  let up = [[0, 0], ...hullUp], lo = [[0, 0], ...hullLo];
  for (let b = 0; b < NB; b++) { if (upB[b] && upB[b][0] < 1) up.push(upB[b]); if (loB[b] && loB[b][0] < 1) lo.push(loB[b]); }
  up.push([1, 0.5 * teT / c]); lo.push([1, -0.5 * teT / c]);
  up.sort((p, q) => p[0] - q[0]); lo.sort((p, q) => p[0] - q[0]);
  // Einbrüche entfernen: enthält ein Eimer keinen Punkt der Außenhaut, wird ein Innenpunkt (Hautinnenseite, Kern, Holm)
  // gewählt, der um eine Lagendicke (0,2–1 mm) unter der Verbindung seiner Nachbarn liegt. Eine echte Hohlstelle (z. B. die
  // hintere Unterseite eines S-Schlag-Profils) weicht über einen Eimerabstand nur um µm davon ab. Schwelle 0,05 mm.
  const undip = (arr, sgn) => {
    const thr = 5e-5 / c;
    for (let pass = 0; pass < 3; pass++) {
      const keep = [arr[0]];
      for (let k = 1; k < arr.length - 1; k++) {
        const a = keep[keep.length - 1], b = arr[k + 1], p = arr[k];
        const f = (p[0] - a[0]) / ((b[0] - a[0]) || 1e-30), zl = a[1] + f * (b[1] - a[1]);
        if (sgn * (zl - p[1]) > thr) continue;
        keep.push(p);
      }
      keep.push(arr[arr.length - 1]);
      if (keep.length === arr.length) break;
      arr = keep;
    }
    return arr;
  };
  up = undip(up, 1); lo = undip(lo, -1);
  // Lücken (fehlende Punkte) erkennen
  let gap = 0;
  for (const arr of [up, lo]) for (let k = 1; k < arr.length; k++) gap = Math.max(gap, arr[k][0] - arr[k - 1][0]);
  const xc = stpCosineSpacing(opts.nCoords || 41);
  const upper = xc.map((x) => stpInterp(up, x)), lower = xc.map((x) => stpInterp(lo, x));
  // Dicke und Wölbung auf feinem Raster
  let tmax = -Infinity, xt = 0, cmax = 0, xcm = 0;
  const NF = 400;
  const tArr = [];
  for (let k = 0; k <= NF; k++) {
    const x = 0.5 * (1 - Math.cos(Math.PI * k / NF));
    const u = stpInterp(up, x), l = stpInterp(lo, x);
    const t = u - l, cm = 0.5 * (u + l);
    tArr.push([x, t]);
    if (t > tmax) { tmax = t; xt = x; }
    if (Math.abs(cm) > Math.abs(cmax)) { cmax = cm; xcm = x; }
  }
  // Bogenlängen (für die benetzte Fläche)
  const arc = (arr) => { let s = 0; for (let k = 1; k < arr.length; k++) s += Math.hypot(arr[k][0] - arr[k - 1][0], arr[k][1] - arr[k - 1][1]); return s * c; };
  return {
    le, te, chord: c, angle, tc: tmax, xtc: xt, camber: cmax, xcamber: xcm, teThickness: teT,
    xc, upper, lower, arcUpper: arc(up), arcLower: arc(lo), n, gap,
  };
}

/** Kleinste Quadrate einer Geraden y = a + b x (Gewichte optional). */
function stpLineFit(x, y) {
  const n = x.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
  const d = n * sxx - sx * sx;
  const b = Math.abs(d) > 1e-30 ? (n * sxy - sx * sy) / d : 0, a = (sy - b * sx) / n;
  let sse = 0, mx = 0;
  for (let i = 0; i < n; i++) { const r = y[i] - a - b * x[i]; sse += r * r; mx = Math.max(mx, Math.abs(r)); }
  return { a, b, sse, maxres: mx };
}

/** Lineares Gleichungssystem (Gauß mit Spaltenpivot). */
function stpSolve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => row.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Stetiger, stückweise linearer Ausgleich f(s) = a + b s + Σ c_k max(0, s − s_k); mit quad = true zusätzlich je Abschnitt
 *  ein quadratisches Glied (c s² + Σ e_k max(0, s − s_k)²). Rückgabe {coef, at(s), slope(s), res, maxres, rms, sse}. */
function stpHingeFit(s, f, breaks, quad) {
  const K = breaks.length;
  // ohne genügend Punkte je Abschnitt kein quadratisches Glied
  if (quad) {
    const ends = [-Infinity, ...breaks, Infinity];
    for (let k = 0; k < ends.length - 1; k++) if (s.filter((x) => x >= ends[k] && x <= ends[k + 1]).length < 5) { quad = false; break; }
  }
  const m = 2 + K + (quad ? 1 + K : 0);
  const A = Array.from({ length: m }, () => new Array(m).fill(0)), b = new Array(m).fill(0);
  const s0 = s.length ? s.reduce((p, q) => p + q, 0) / s.length : 0;      // Bezugspunkt für das quadratische Glied (Kondition)
  const row = (x) => {
    const r = [1, x];
    for (const k of breaks) r.push(Math.max(0, x - k));
    if (quad) { r.push((x - s0) * (x - s0)); for (const k of breaks) r.push(Math.max(0, x - k) ** 2); }
    return r;
  };
  for (let i = 0; i < s.length; i++) {
    const r = row(s[i]);
    for (let p = 0; p < m; p++) { b[p] += r[p] * f[i]; for (let q = 0; q < m; q++) A[p][q] += r[p] * r[q]; }
  }
  const coef = stpSolve(A, b) || new Array(m).fill(0);
  const at = (x) => { const r = row(x); let v = 0; for (let p = 0; p < m; p++) v += r[p] * coef[p]; return v; };
  const slope = (x) => {
    let v = coef[1];
    breaks.forEach((k, j) => { if (x > k) v += coef[2 + j]; });
    if (quad) { v += 2 * coef[2 + K] * (x - s0); breaks.forEach((k, j) => { if (x > k) v += 2 * coef[3 + K + j] * (x - k); }); }
    return v;
  };
  const res = s.map((x, i) => f[i] - at(x));
  let mx = 0, ss = 0;
  for (const r of res) { mx = Math.max(mx, Math.abs(r)); ss += r * r; }
  return { coef, at, slope, res, maxres: mx, rms: s.length ? Math.sqrt(ss / s.length) : 0, sse: ss };
}

/**
 * Stetiger Ausgleich je Abschnitt: f(s) = a + b·s + Σ c_k·max(0, s − s_k) + Σ_j d_j·φ_j(s) mit der Abschnittsbeule
 * φ_j(s) = (s − e_j)·(e_{j+1} − s) für e_j < s < e_{j+1} (sonst 0); ends = [e_0, Knicke …, e_n]. Die Beule gibt einem
 * Abschnitt eine Krümmung, ohne die Werte an seinen Enden festzulegen. Sie bleibt nur, wenn der Abschnitt mindestens
 * 6 Punkte hat und ihre Höhe in der Abschnittsmitte (|d_j|·L²/4) größer als max(minBump, 3·Restfehler) ist; sonst ist der
 * Abschnitt gerade (minBump = Infinity: überall gerade). Rückgabe {coef, quad (Abschnitte mit Krümmung), at(s), slope(s),
 * res, maxres, rms, sse}.
 */
function stpPanelFit(s, f, breaks, ends, minBump) {
  const K = breaks.length, nP = ends.length - 1;
  const fitWith = (qs) => {
    const m = 2 + K + qs.length;
    const row = (x) => {
      const r = [1, x];
      for (const k of breaks) r.push(Math.max(0, x - k));
      for (const j of qs) { const a = ends[j], b = ends[j + 1]; r.push(x > a && x < b ? (x - a) * (b - x) : 0); }
      return r;
    };
    const A = Array.from({ length: m }, () => new Array(m).fill(0)), bv = new Array(m).fill(0);
    for (let i = 0; i < s.length; i++) {
      const r = row(s[i]);
      for (let p = 0; p < m; p++) { bv[p] += r[p] * f[i]; for (let q = 0; q < m; q++) A[p][q] += r[p] * r[q]; }
    }
    const coef = stpSolve(A, bv) || new Array(m).fill(0);
    const at = (x) => { const r = row(x); let v = 0; for (let p = 0; p < m; p++) v += r[p] * coef[p]; return v; };
    const slope = (x) => {
      let v = coef[1];
      breaks.forEach((k, j) => { if (x > k) v += coef[2 + j]; });
      qs.forEach((j, i) => { const a = ends[j], b = ends[j + 1]; if (x > a && x < b) v += coef[2 + K + i] * (a + b - 2 * x); });
      return v;
    };
    const res = s.map((x, i) => f[i] - at(x));
    let mx = 0, ss = 0;
    for (const r of res) { mx = Math.max(mx, Math.abs(r)); ss += r * r; }
    return { coef, quad: qs.slice(), at, slope, res, maxres: mx, rms: s.length ? Math.sqrt(ss / s.length) : 0, sse: ss };
  };
  let qs = [];
  if (isFinite(minBump)) for (let j = 0; j < nP; j++) if (s.filter((x) => x > ends[j] && x < ends[j + 1]).length >= 6) qs.push(j);
  let F = fitWith(qs);
  for (;;) {
    if (!qs.length) break;
    const thr = Math.max(minBump, 3 * F.rms);
    let worst = -1, wv = Infinity;
    qs.forEach((j, i) => { const L = ends[j + 1] - ends[j], amp = Math.abs(F.coef[2 + K + i]) * L * L / 4; if (amp < thr && amp < wv) { wv = amp; worst = i; } });
    if (worst < 0) break;
    qs.splice(worst, 1);
    F = fitWith(qs);
  }
  return F;
}

/** Knickstellen einer Folge (s, f) durch rekursives Teilen, solange eine Gerade nicht innerhalb tol passt. */
function stpFindBreaks(s, f, tol, minPts, out) {
  out = out || [];
  const n = s.length;
  if (n < 2 * minPts) return out;
  const lf = stpLineFit(s, f);
  if (lf.maxres <= tol) return out;
  let bestM = -1, bestE = Infinity, L = null, R = null;
  for (let m = minPts; m <= n - minPts; m++) {
    const l = stpLineFit(s.slice(0, m), f.slice(0, m)), r = stpLineFit(s.slice(m), f.slice(m));
    if (l.sse + r.sse < bestE) { bestE = l.sse + r.sse; bestM = m; L = l; R = r; }
  }
  if (bestM < 0) return out;
  // Knick am Schnitt der beiden Geraden (falls dazwischen), sonst in der Mitte der Lücke
  let sb = (L.a - R.a) / ((R.b - L.b) || 1e-30);
  const sl = s[bestM - 1], sr = s[bestM];
  if (!(sb > sl - (sr - sl) && sb < sr + (sr - sl))) sb = 0.5 * (sl + sr);
  stpFindBreaks(s.slice(0, bestM), f.slice(0, bestM), tol, minPts, out);
  out.push(sb);
  stpFindBreaks(s.slice(bestM), f.slice(bestM), tol, minPts, out);
  return out;
}

/** Robuster Mittelwert (Median). */
function stpMedian(a) {
  const b = a.filter((x) => isFinite(x)).sort((x, y) => x - y);
  if (!b.length) return NaN;
  return b.length % 2 ? b[b.length >> 1] : 0.5 * (b[b.length / 2 - 1] + b[b.length / 2]);
}

/**
 * Tragfläche (wing, htail: Spannweite y; vtail: Spannweite z) aus den abgetasteten Punkten.
 * opts: {nStations (je Hälfte, Vorgabe 50), delta (Scheibe ±, Vorgabe 2,5 mm; bei wenigen Punkten bis 4 mm),
 *        deltaMax (Vorgabe 4 mm), tolLine (Knicksuche, Vorgabe 1 mm), fuselage (Ergebnis von stpGather 'fuselage', sonst aus samples)}.
 * Koordinaten der Schnitte: a = x (Längsrichtung), b = Dickenrichtung (z bei wing/htail, y bei vtail); s = Spannweitenlage
 * (|y| bzw. z). Rückgabe (Meter, Grad; null, wenn keine Punkte der Klasse vorliegen):
 *  {cls, vertical, count (Zahl der Seitenleitwerke), nPoints, parts,
 *   span (Spannweite bzw. SLW-Höhe über der Wurzel), semiSpan, area (Integral der Tiefe, beide Hälften), areaMeasured (Trapez
 *   über die gemessenen Schnitte), mac, xLEmac, zLEmac (Vorderkante der mittleren Profiltiefe), sMac (ihre Spannweitenlage, absolut),
 *   rootChord, rootLE [a, b], rootInc (bei s = 0 bzw. an der Wurzel des SLW, durch den Rumpf verlängert), tipChord, tipLE, tipInc,
 *   twist (Spitze − Wurzel), root {fuselageHalfWidth} bzw. {fuselageTop}, semiSpanExposed, wettedExposed (Ober- + Unterseite
 *   freiliegend), asymmetry {span, rootChord, tipChord, breaks}, profiles [{sTarget, s, xc, upper, lower (41 Stellen, Teile der
 *   Tiefe), tc, xtc, camber, xcamber}] an Wurzel, Knicken und Spitze, warnings,
 *   halves [{side, sign, sRoot, sTip, semiSpan, breaks [s], panels [{sIn, sOut, length, chordIn, chordOut, taper, leIn, leOut,
 *     teIn, teOut, leMid, teMid [a, b], sweepLE, sweepTE, sweepC4, dihedral (t/4-Linie), dihedralLE, dihedralTE, incIn, incMid,
 *     incOut, twist, twistNonlinearity, area, nStations, resLEmax, resTEmax, resLEzMax, resTEzMax, resQCmax, resLErms, resTErms,
 *     resChordMax, resIncMax, resIncRms}], area, areaMeasured, mac, sMac, xLEmac, zLEmac, rootChord, rootLE, rootTE, rootInc,
 *     tipChord, tipLE, tipTE, tipInc, lineAt(s), wettedExposed, sInner,
 *     stations [{s, sa, delta, le, te, chord, inc, tc, xtc, camber, xcamber, teThickness, n, used, flag, gap}]}]}.
 * Grundrissmodell je Abschnitt (stpPlanformAt): Vorderkante und Tiefe linear, Einstellwinkel durch incIn/incMid/incOut,
 * Hinterkante = Vorderkante + Tiefe·(cos i, −sin i). flag eines Schnitts: '' (verwendet), 'im Rumpf', 'Ausreißer',
 * 'Ausreißer (Ausgleich)', 'Sprung (anderer Bereich)', 'Spitzenzone', 'am Knick', 'Scheibe über dem Knick'.
 */
function stpLiftingSurface(samples, assignment, cls, opts) {
  opts = opts || {};
  let G = stpGather(samples, assignment, cls);
  if (G.n < 100) return null;
  const vertical = cls === 'vtail';
  const ax = vertical ? 2 : 1, tb = vertical ? 1 : 2;      // Spannweitenachse, Dickenrichtung
  const F = opts.fuselage || stpGather(samples, assignment, 'fuselage');
  const warnings = [];
  // Mehrere Seitenleitwerke (z. B. an zwei Trägern): Gruppen in y mit mindestens 20 mm Lücke; ausgewertet wird die größte
  // auf der rechten Seite (bzw. die größte), die Zahl steht in .count
  let fins = null;
  if (vertical) {
    fins = stpClusters(G, 1, 0.002, 0.02).filter((c) => c.n >= 0.1 * G.n);
    if (fins.length > 1) {
      const rechts = fins.filter((c) => c.mid >= -0.005);
      const pick = (rechts.length ? rechts : fins).reduce((a, b) => (b.n > a.n ? b : a));
      G = stpSubset(G, (lo, hi) => 0.5 * (lo[1] + hi[1]) >= pick.lo - 0.01 && 0.5 * (lo[1] + hi[1]) <= pick.hi + 0.01, (p) => p[1] >= pick.lo - 0.01 && p[1] <= pick.hi + 0.01);
      warnings.push(`${fins.length} Seitenleitwerke (y ≈ ${fins.map((c) => (c.mid * 1000).toFixed(0)).join(', ')} mm); ausgewertet wird das bei y ≈ ${(pick.mid * 1000).toFixed(0)} mm`);
    }
  }
  const I = stpAxisIndex(G, ax, 0.0005);
  const delta0 = opts.delta || 0.0025, deltaMax = opts.deltaMax || 0.004;
  const nSt = opts.nStations || 50;
  // Ausdehnung
  let smin = Infinity, smax = -Infinity;
  for (let i = 0; i < G.n; i++) { const v = G.xyz[3 * i + ax]; if (v < smin) smin = v; if (v > smax) smax = v; }
  // Hälften: bei wing/htail getrennt nach Vorzeichen von y (Spiegelbild), bei vtail eine Hälfte
  const halves = [];
  if (vertical) halves.push({ sign: 1, side: 'oben', s0: smin, s1: smax });
  else {
    if (smax > 0.02) halves.push({ sign: 1, side: 'rechts', s0: Math.max(0, smin), s1: smax });
    if (smin < -0.02) halves.push({ sign: -1, side: 'links', s0: Math.max(0, -smax), s1: -smin });
  }
  // Rumpfbreite bzw. Rumpfoberkante an der Wurzel (für die freiliegende Spannweite)
  const station = (s) => {
    let d = delta0, pts = null, pr = null;
    for (;;) {
      pts = stpSlab(G, I, s, d, 0, tb);
      if (pts.length / 2 >= 150 || d >= deltaMax) break;
      d = Math.min(deltaMax, d * 1.4);
    }
    pr = stpProfile(pts);
    return { s, delta: d, pr };
  };
  const analyseHalf = (hf) => {
    const sg = hf.sign;
    const s0 = hf.s0, s1 = hf.s1;
    const span = s1 - s0;
    const marginTip = Math.max(delta0 * 1.2, 0.001);
    const list = [];
    const addStation = (sa) => {
      if (sa < s0 - 1e-9 || sa > s1 - marginTip + 1e-9) return;
      if (list.some((q) => Math.abs(q.sa - sa) < 0.25 * delta0)) return;
      const st = station(sg * sa);
      st.sa = sa;
      list.push(st);
    };
    const first = vertical ? s0 + marginTip : Math.max(s0, delta0);
    for (let k = 0; k < nSt; k++) addStation(first + (s1 - marginTip - first) * k / (nSt - 1));
    return { list, span, s0, s1 };
  };
  const results = [];
  for (const hf of halves) {
    const A = analyseHalf(hf);
    results.push({ hf, A });
  }
  // Rumpf an jedem Schnitt: Flügel/HLW – halbe Rumpfbreite in Höhe der eigenen Sehne (zwischen Vorder- und Hinterkante,
  // ±2 mm); SLW – Rumpf-/Trägeroberkante unter der eigenen Sehne. Ein Schnitt liegt „im Rumpf“, wenn er näher als 2δ an
  // diesem Wert liegt; er zählt dann nicht für den Grundriss. Der Wert am Übergang ergibt die freiliegende Spannweite.
  let FX = null;
  if (F && F.n) {
    let xa = Infinity, xb = -Infinity;
    for (const { A } of results) for (const q of A.list) if (q.pr) { xa = Math.min(xa, q.pr.le[0], q.pr.te[0]); xb = Math.max(xb, q.pr.le[0], q.pr.te[0]); }
    const keep = [];
    for (let i = 0; i < F.n; i++) { const x = F.xyz[3 * i]; if (x >= xa - 0.01 && x <= xb + 0.01) keep.push(i); }
    FX = new Float64Array(3 * keep.length);
    keep.forEach((i, k) => { FX[3 * k] = F.xyz[3 * i]; FX[3 * k + 1] = F.xyz[3 * i + 1]; FX[3 * k + 2] = F.xyz[3 * i + 2]; });
  }
  const fusAt = (pr) => {
    if (!FX || !pr) return null;
    const le = pr.le, te = pr.te, xa = Math.min(le[0], te[0]), xb = Math.max(le[0], te[0]);
    const slope = (te[1] - le[1]) / ((te[0] - le[0]) || 1e-30);
    let v = -Infinity;
    if (!vertical) {
      // schmales Band (±0,5 mm, bei zu wenigen Punkten breiter): an runden Rümpfen ändert sich die Breite stark mit der Höhe
      for (let band = 0.0005; band <= 0.004 && v === -Infinity; band *= 2) {
        let cnt = 0, vv = -Infinity;
        for (let k = 0; k < FX.length / 3; k++) {
          const x = FX[3 * k];
          if (x < xa || x > xb || Math.abs(FX[3 * k + 2] - (le[1] + slope * (x - le[0]))) > band) continue;
          vv = Math.max(vv, Math.abs(FX[3 * k + 1])); cnt++;
        }
        if (cnt >= 3) v = vv;
      }
    } else {
      const half = 0.5 * pr.chord * Math.max(0.04, pr.tc || 0.1) + 0.002;
      for (let k = 0; k < FX.length / 3; k++) {
        const x = FX[3 * k];
        if (x < xa || x > xb || Math.abs(FX[3 * k + 1] - (le[1] + slope * (x - le[0]))) > half) continue;
        v = Math.max(v, FX[3 * k + 2]);
      }
    }
    return isFinite(v) ? v : null;
  };
  let junction = null;
  for (const { A } of results) for (const q of A.list) {
    q.fus = fusAt(q.pr);
    const sv = vertical ? q.s : q.sa;
    q.inside = q.fus !== null && sv < q.fus + 2 * delta0;
    if (q.inside && (junction === null || q.fus > junction)) junction = q.fus;
  }
  const rootInfo = vertical ? { half: 0, top: junction } : { half: junction || 0, top: null };
  const halfOut = [];
  for (const { hf, A } of results) {
    const sg = hf.sign;
    const st = A.list.filter((q) => q.pr).sort((p, q) => p.sa - q.sa);
    if (st.length < 6) { warnings.push(`${hf.side}: zu wenige gültige Schnitte (${st.length})`); continue; }
    // Werte je Schnitt: Vorderkante a, Hinterkante a, t/4-Lage in Dickenrichtung, Tiefe, Winkel
    const rec = st.map((q) => {
      const pr = q.pr;
      const qc = [pr.le[0] + 0.25 * (pr.te[0] - pr.le[0]), pr.le[1] + 0.25 * (pr.te[1] - pr.le[1])];
      return { sa: q.sa, s: q.s, delta: q.delta, leA: pr.le[0], leB: pr.le[1], teA: pr.te[0], teB: pr.te[1], qcB: qc[1], chord: pr.chord,
        inc: pr.angle * 180 / Math.PI * (vertical ? 1 : 1), pr, use: true, flag: '' };
    });
    // innerhalb des Rumpfs nicht für die Ausgleichsgeraden verwenden
    const sInner = vertical ? (rootInfo.top !== null ? rootInfo.top + 2 * delta0 : -Infinity) : (rootInfo.half > 0 ? rootInfo.half + 2 * delta0 : 0);
    st.forEach((q, k) => { if (q.inside || (vertical ? rec[k].s : rec[k].sa) < sInner) { rec[k].use = false; rec[k].flag = 'im Rumpf'; } });
    // Knick = Abweichung von einer Geraden über tol (Vorgabe 1 mm); kleinere Stufen (Bauteilstöße u. Ä.) sind für DATCOM ohne Belang
    const tol = opts.tolLine || 0.001;
    const fitSet = () => rec.filter((r) => r.use);
    const KEYS = ['leA', 'teA', 'leB', 'teB'];
    const noise = {};
    const madSigma = (arr) => { const m = stpMedian(arr.map(Math.abs)); return 1.4826 * (isFinite(m) ? m : 0); };
    // 1. Grobe Einzelausreißer (z. B. Anbauteile, Lücken): Abweichung von den Geraden durch die drei Nachbarn links bzw.
    //    rechts und von der Verbindung der beiden direkten Nachbarn (die kleinste zählt, so bleiben Schnitte an einem Knick
    //    und neben einer gestörten Nachbarschaft unberührt); Schwelle max(0,5 mm; 8 σ)
    {
      const U0 = fitSet();
      const res = KEYS.map(() => []), idx = [];
      for (let k = 0; k < U0.length; k++) {
        const L = U0.slice(Math.max(0, k - 3), k), R = U0.slice(k + 1, k + 4), Z = k > 0 && k < U0.length - 1 ? [U0[k - 1], U0[k + 1]] : [];
        if (L.length < 2 && R.length < 2) continue;
        idx.push(k);
        KEYS.forEach((key, j) => {
          let best = Infinity;
          for (const nb of [L, R, Z]) {
            if (nb.length < 2) continue;
            const lf = stpLineFit(nb.map((r) => r.sa), nb.map((r) => r[key]));
            best = Math.min(best, Math.abs(U0[k][key] - (lf.a + lf.b * U0[k].sa)));
          }
          res[j].push(best);
        });
      }
      const thr = KEYS.map((_, j) => Math.max(0.0005, 8 * madSigma(res[j])));
      idx.forEach((k, q) => { if (KEYS.some((_, j) => res[j][q] > thr[j])) { U0[k].use = false; U0[k].flag = 'Ausreißer'; } });
      // Streuung je Größe (für die Knicksuche: Toleranz mindestens 4 σ)
      KEYS.forEach((key, j) => { noise[key] = madSigma(res[j]); });
    }
    let U = fitSet();
    let mainRange = null;
    // 1b. Sprünge: ändern sich Vorder- oder Hinterkante zwischen benachbarten Schnitten um mehr als max(5 mm; 1,5 Δs),
    //     liegt dazwischen eine Grenze (z. B. Ruderausschnitt, Flossenfuß). Nur der längste zusammenhängende Bereich zählt.
    {
      const segs = [[U[0]]];
      for (let k = 1; k < U.length; k++) {
        const a = U[k - 1], b = U[k], dsa = Math.abs(b.sa - a.sa), lim = Math.max(0.005, 1.5 * dsa);
        if (Math.abs(b.leA - a.leA) > lim || Math.abs(b.teA - a.teA) > lim || Math.abs(b.chord - a.chord) > lim) segs.push([b]);
        else segs[segs.length - 1].push(b);
      }
      if (segs.length > 1) {
        const ext = (g) => g[g.length - 1].sa - g[0].sa;
        const main = segs.reduce((p, q) => (ext(q) > ext(p) || (ext(q) === ext(p) && q.length > p.length) ? q : p));
        for (const g of segs) if (g !== main) for (const r of g) { r.use = false; r.flag = 'Sprung (anderer Bereich)'; }
        mainRange = [main[0].sa, main[main.length - 1].sa];
        U = fitSet();
      }
    }
    // Spitzenzone: äußerste Schnitte, die von der Geraden der letzten Schnitte abweichen (Randbogen, Endrippe)
    for (let pass = 0; pass < 2 && U.length > 8; pass++) {
      const tail = U.slice(-8, -2);
      const lc = stpLineFit(tail.map((r) => r.sa), tail.map((r) => r.chord));
      for (let k = U.length - 2; k < U.length; k++) {
        const r = U[k];
        if (Math.abs(r.chord - (lc.a + lc.b * r.sa)) > Math.max(3 * tol, 0.001)) { r.use = false; r.flag = 'Spitzenzone'; }
      }
      U = fitSet();
    }
    if (U.length < 6) { warnings.push(`${hf.side}: zu wenige Schnitte für den Grundriss`); continue; }
    const mergeBreaks = (br, dS, S) => {
      br = br.slice().sort((a, b) => a - b);
      const merged = [];
      for (const b of br) { if (merged.length && b - merged[merged.length - 1][merged[merged.length - 1].length - 1] < 4 * dS) merged[merged.length - 1].push(b); else merged.push([b]); }
      return merged.map((g) => g.reduce((x, y) => x + y, 0) / g.length).filter((b) => b > S[0] + dS && b < S[S.length - 1] - dS);
    };
    // 2. Vorläufige Knicke aus der Hinterkante (sehr stabil) und der Vorderkante mit dreifacher Toleranz
    //    (örtliche Nasenfehler sollen keine Knicke erzeugen)
    let S = U.map((r) => r.sa);
    const minPts = Math.max(3, Math.round(U.length / 12));
    let dS = (S[S.length - 1] - S[0]) / (S.length - 1);
    const tolK = (key, f) => Math.max(f * tol, 4 * (noise[key] || 0));
    let breaks = mergeBreaks([...stpFindBreaks(S, U.map((r) => r.leA), tolK('leA', 2), minPts), ...stpFindBreaks(S, U.map((r) => r.teA), tolK('teA', 1), minPts)], dS, S);
    // 3. Robuste Ausgleichsrechnung: Schnitte, die von den Linien (Vorder-/Hinterkante in x und Höhe) mehr als
    //    max(0,15 mm; 5 σ) abweichen, nicht verwenden (σ aus dem Median der Abweichungen)
    const robustReject = (bk) => {
      for (let it = 0; it < 3; it++) {
        const UU = fitSet();
        const SS = UU.map((r) => r.sa);
        let changed = false;
        const resid = KEYS.map((key) => { const hf2 = stpHingeFit(SS, UU.map((r) => r[key]), bk, key === 'teB'); return hf2.res; });
        const thr = resid.map((rr) => Math.max(0.00015, 5 * madSigma(rr)));
        UU.forEach((r, k) => { if (KEYS.some((_, j) => Math.abs(resid[j][k]) > thr[j])) { r.use = false; r.flag = 'Ausreißer (Ausgleich)'; changed = true; } });
        if (!changed) break;
      }
    };
    robustReject(breaks);
    // 4. Knicke aus den verbliebenen Schnitten: Vorder-/Hinterkante (volle Toleranz) und Höhe der t/4-Linie (V-Form)
    U = fitSet(); S = U.map((r) => r.sa); dS = (S[S.length - 1] - S[0]) / (S.length - 1);
    breaks = mergeBreaks([...breaks, ...stpFindBreaks(S, U.map((r) => r.leA), tolK('leA', 1), minPts), ...stpFindBreaks(S, U.map((r) => r.teA), tolK('teA', 1), minPts),
      ...stpFindBreaks(S, U.map((r) => r.leB), tolK('leB', 0.75), minPts)], dS, S);
    // Lage verfeinern: Summe der Fehlerquadrate der stetigen Ausgleiche minimieren (goldener Schnitt je Knick)
    const refine = () => {
      const UU = fitSet(), SS = UU.map((r) => r.sa);
      const cost = (bk) => {
        let c = 0;
        for (const key of ['leA', 'teA', 'leB']) c += stpHingeFit(SS, UU.map((r) => r[key]), bk).sse / (key === 'leB' ? 0.5 : 1);
        return c;
      };
      for (let it = 0; it < 2; it++) {
        breaks.sort((a, b) => a - b);
        breaks = breaks.map((b, j) => {
          // Suchbereich ±3 Schnittabstände, aber zwischen den Nachbarknicken und innerhalb der Schnitte
          let lo = Math.max(b - 3 * dS, j > 0 ? breaks[j - 1] + dS : SS[0] + dS), hi = Math.min(b + 3 * dS, j < breaks.length - 1 ? breaks[j + 1] - dS : SS[SS.length - 1] - dS);
          if (!(hi > lo)) return b;
          const g = 0.381966;
          let x1 = lo + g * (hi - lo), x2 = hi - g * (hi - lo);
          const f = (x) => { const bk = breaks.slice(); bk[j] = x; return cost(bk); };
          let f1 = f(x1), f2 = f(x2);
          for (let k = 0; k < 40; k++) {
            if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = lo + g * (hi - lo); f1 = f(x1); }
            else { lo = x1; x1 = x2; f1 = f2; x2 = hi - g * (hi - lo); f2 = f(x2); }
          }
          return 0.5 * (lo + hi);
        });
      }
    };
    refine();
    breaks = mergeBreaks(breaks, dS, S);
    // 5. zusätzliche Schnitte nahe den Knicken (nicht in der Scheibe über den Knick)
    for (const b of breaks) for (const d of [-12, -6, -3.5, 3.5, 6, 12]) {
      const sa = b + d * delta0;
      if (sa <= A.s0 || sa >= A.s1) continue;
      if (!A.list.some((q) => Math.abs(q.sa - sa) < 0.4 * delta0)) {
        const q = station(sg * sa);
        q.sa = sa;
        A.list.push(q);
        if (q.pr) {
          const pr = q.pr;
          const r = { sa, s: q.s, delta: q.delta, leA: pr.le[0], leB: pr.le[1], teA: pr.te[0], teB: pr.te[1],
            qcB: pr.le[1] + 0.25 * (pr.te[1] - pr.le[1]), chord: pr.chord, inc: pr.angle * 180 / Math.PI, pr, use: true, flag: 'am Knick' };
          q.fus = fusAt(pr);
          if ((q.fus !== null && (vertical ? r.s : r.sa) < q.fus + 2 * delta0) || (vertical ? r.s : r.sa) < sInner) { r.use = false; r.flag = 'im Rumpf'; }
          else if (mainRange && (sa < mainRange[0] - 1e-9 || sa > mainRange[1] + 1e-9)) { r.use = false; r.flag = 'Sprung (anderer Bereich)'; }
          rec.push(r);
        }
      }
    }
    rec.sort((p, q) => p.sa - q.sa);
    // Schnitte, deren Scheibe einen Knick überdeckt, nicht verwenden
    for (const r of rec) for (const b of breaks) if (Math.abs(r.sa - b) < r.delta * 1.05 && r.use) { r.use = false; r.flag = 'Scheibe über dem Knick'; }
    // 6. letzte robuste Runde und endgültige Ausgleiche; Knicke ohne genügend verwendete Schnitte je Abschnitt entfallen
    const prune = () => {
      for (;;) {
        const UU = fitSet(), bk = breaks.slice().sort((a, b) => a - b), ends = [-Infinity, ...bk, Infinity];
        const cnt = ends.slice(0, -1).map((a, k) => UU.filter((r) => r.sa > a && r.sa < ends[k + 1]).length);
        const k = cnt.findIndex((c) => c < Math.max(3, minPts));
        if (k < 0 || !bk.length) { breaks = bk; return; }
        bk.splice(k < bk.length ? k : bk.length - 1, 1);           // Knick am zu kleinen Abschnitt weglassen
        breaks = bk;
      }
    };
    robustReject(breaks);
    prune();
    refine();
    breaks = mergeBreaks(breaks, dS, S);
    prune();
    U = fitSet();
    const S2 = U.map((r) => r.sa);
    let sRoot = vertical ? (rootInfo.top !== null ? rootInfo.top : rec[0].sa) : 0;
    const sTip = A.s1;
    let ends = [sRoot, ...breaks, sTip];
    // Grundriss je Abschnitt (Ausgleich über die verwendeten Schnitte, stetig an den Knicken): Vorderkante (Längs- und
    // Dickenrichtung) und Tiefe linear wie im Trapezmodell von DATCOM; Einstellwinkel linear, mit einer Krümmung im
    // Abschnitt nur, wenn sie deutlich ist (stpPanelFit). Die Hinterkante folgt daraus: TE = LE + c·(cos i, −sin i).
    // So passt das Modell zu beiden Bauweisen: Regelflächen zwischen wenigen Schnitten (Kanten gerade, örtlicher Winkel
    // gekrümmt, v1–v3) und linear verwundene Flügel mit vielen Zwischenschnitten (Hinterkante in der Höhe gekrümmt, v4).
    // Die Hinterkante unmittelbar auszugleichen hieße, eine gekrümmte oder schwach geknickte Linie (Schnitt am Querruderende)
    // bis zur Spitze fortzusetzen: dort wichen Höhe und Einstellwinkel um bis zu 0,2 mm bzw. 0,1° ab.
    const fits = {};
    const doFits = () => {
      ends = [sRoot, ...breaks, sTip];
      for (const key of ['leA', 'leB', 'chord']) fits[key] = stpPanelFit(S2, U.map((r) => r[key]), breaks, ends, Infinity);
      fits.inc = stpPanelFit(S2, U.map((r) => r.inc), breaks, ends, 0.02);
    };
    doFits();
    const D2R = Math.PI / 180;
    const LEat = (s) => [fits.leA.at(s), fits.leB.at(s)];
    const chordAt = (s) => fits.chord.at(s);
    const incAt = (s) => fits.inc.at(s);
    const TEat = (s) => { const le = LEat(s), c = chordAt(s), i = incAt(s) * D2R; return [le[0] + c * Math.cos(i), le[1] - c * Math.sin(i)]; };
    const QCat = (s) => { const le = LEat(s), te = TEat(s); return [le[0] + 0.25 * (te[0] - le[0]), le[1] + 0.25 * (te[1] - le[1])]; };
    // SLW: Wurzel = höchster Punkt von Rumpf bzw. Träger unter der ganzen ausgeglichenen Wurzelsehne. Die Schnitte über dem
    // Rumpf können verkürzt sein (Ruderausschnitt am Fuß, Höhenleitwerk) und sähen den Träger dann nur unter einem Teil der Sehne.
    if (vertical && FX) {
      const tcm = stpMedian(U.map((r) => r.pr.tc));
      for (let it = 0; it < 4; it++) {
        const top = fusAt({ le: LEat(sRoot), te: TEat(sRoot), chord: chordAt(sRoot), tc: tcm });
        if (top === null || Math.abs(top - sRoot) < 2e-4) break;
        sRoot = top;
        doFits();
      }
      rootInfo.top = sRoot;
    }
    const dds = (f, s) => (f(s + 1e-4) - f(s - 1e-4)) / 2e-4;
    const panels = [];
    for (let k = 0; k < ends.length - 1; k++) {
      const a = ends[k], b = ends[k + 1], L = b - a;
      const sm = 0.5 * (a + b);
      const inRange = U.filter((r) => r.sa >= a - 1e-9 && r.sa <= b + 1e-9);
      const resLE = inRange.map((r) => r.leA - fits.leA.at(r.sa)), resTE = inRange.map((r) => r.teA - TEat(r.sa)[0]);
      const resLEz = inRange.map((r) => r.leB - fits.leB.at(r.sa)), resTEz = inRange.map((r) => r.teB - TEat(r.sa)[1]);
      const resQ = inRange.map((r) => r.qcB - QCat(r.sa)[1]);
      const resC = inRange.map((r) => r.chord - chordAt(r.sa)), resI = inRange.map((r) => r.inc - incAt(r.sa));
      const mx = (arr) => arr.reduce((p, q) => Math.max(p, Math.abs(q)), 0);
      const rms = (arr) => (arr.length ? Math.sqrt(arr.reduce((p, q) => p + q * q, 0) / arr.length) : 0);
      const cIn = chordAt(a), cOut = chordAt(b);
      // Fläche des Abschnitts: Tiefe linear → Trapez
      const ar = 0.5 * (cIn + cOut) * L;
      // Abweichung des örtlichen Winkels von der linearen Verwindung zwischen den Enden (Krümmung, s. o.)
      let nonlin = 0;
      for (let q = 1; q < 20; q++) { const s = a + L * q / 20; nonlin = Math.max(nonlin, Math.abs(incAt(s) - (incAt(a) + (incAt(b) - incAt(a)) * q / 20))); }
      panels.push({
        sIn: a, sOut: b, length: L,
        chordIn: cIn, chordOut: cOut, taper: cOut / cIn,
        leIn: LEat(a), leOut: LEat(b), teIn: TEat(a), teOut: TEat(b),
        sweepLE: Math.atan(fits.leA.slope(sm)) * 180 / Math.PI,
        sweepTE: Math.atan(dds((s) => TEat(s)[0], sm)) * 180 / Math.PI,
        sweepC4: Math.atan(dds((s) => QCat(s)[0], sm)) * 180 / Math.PI,
        dihedral: vertical ? null : Math.atan((QCat(b)[1] - QCat(a)[1]) / L) * 180 / Math.PI,
        dihedralLE: vertical ? null : Math.atan(fits.leB.slope(sm)) * 180 / Math.PI,
        dihedralTE: vertical ? null : Math.atan(dds((s) => TEat(s)[1], sm)) * 180 / Math.PI,
        incIn: incAt(a), incOut: incAt(b), incMid: incAt(sm), twist: incAt(b) - incAt(a), twistNonlinearity: nonlin,
        area: ar,
        nStations: inRange.length,
        teMid: TEat(sm), leMid: LEat(sm),
        resLEmax: mx(resLE), resTEmax: mx(resTE), resLEzMax: mx(resLEz), resTEzMax: mx(resTEz), resQCmax: mx(resQ), resLErms: rms(resLE), resTErms: rms(resTE),
        resChordMax: mx(resC), resIncMax: mx(resI), resIncRms: rms(resI),
      });
    }
    // Fläche (Integral der Tiefe), mittlere Profiltiefe, Lage
    let area = 0, cc = 0, cy = 0, cx = 0, cz = 0;
    const NI = 2000;
    for (let k = 0; k < NI; k++) {
      const s = sRoot + (sTip - sRoot) * (k + 0.5) / NI, ds = (sTip - sRoot) / NI;
      const c = chordAt(s);
      area += c * ds; cc += c * c * ds; cy += c * s * ds; cx += fits.leA.at(s) * c * ds; cz += fits.leB.at(s) * c * ds;
    }
    // Fläche aus den gemessenen Schnitten (Trapez), innen mit den Ausgleichslinien ergänzt
    const meas = rec.filter((r) => r.pr && r.flag !== 'Ausreißer' && r.flag !== 'Ausreißer (Ausgleich)');
    let areaMeas = 0;
    const pts = [[sRoot, chordAt(sRoot)], ...meas.filter((r) => r.sa > sRoot && r.sa < sTip).map((r) => [r.sa, r.chord]), [sTip, chordAt(sTip)]];
    for (let k = 1; k < pts.length; k++) areaMeas += 0.5 * (pts[k][1] + pts[k - 1][1]) * (pts[k][0] - pts[k - 1][0]);
    // benetzte Fläche (Ober- + Unterseite) freiliegend: vom Rumpfübergang bis zur Spitze (Enden mit dem nächsten Schnitt)
    let wet = 0;
    const sJ = vertical ? (rootInfo.top !== null ? rootInfo.top : sRoot) : rootInfo.half;
    const wetPts = meas.filter((r) => r.flag !== 'im Rumpf' && (vertical ? r.s : r.sa) >= sJ).map((r) => [vertical ? r.s : r.sa, r.pr.arcUpper + r.pr.arcLower]);
    if (wetPts.length) {
      wetPts.unshift([sJ, wetPts[0][1]]);
      wetPts.push([vertical ? sTip : sTip, wetPts[wetPts.length - 1][1]]);
    }
    for (let k = 1; k < wetPts.length; k++) wet += 0.5 * (wetPts[k][1] + wetPts[k - 1][1]) * (wetPts[k][0] - wetPts[k - 1][0]);
    halfOut.push({
      side: hf.side, sign: sg, sRoot, sTip, semiSpan: sTip - (vertical ? sRoot : 0),
      breaks, panels, fits,
      area, areaMeasured: areaMeas, mac: cc / area, sMac: cy / area, xLEmac: cx / area, zLEmac: cz / area,
      rootChord: chordAt(sRoot), rootLE: LEat(sRoot), rootTE: TEat(sRoot), rootInc: incAt(sRoot),
      tipChord: chordAt(sTip), tipLE: LEat(sTip), tipTE: TEat(sTip), tipInc: incAt(sTip),
      lineAt: (s) => ({ le: LEat(s), te: TEat(s), chord: chordAt(s), inc: incAt(s), qc: QCat(s) }),
      wettedExposed: wet, sInner,
      stations: rec.map((r) => ({
        s: r.s, sa: r.sa, delta: r.delta, le: [r.leA, r.leB], te: [r.teA, r.teB], chord: r.chord, inc: r.inc,
        tc: r.pr.tc, xtc: r.pr.xtc, camber: r.pr.camber, xcamber: r.pr.xcamber, teThickness: r.pr.teThickness, n: r.pr.n,
        used: r.use, flag: r.flag, gap: r.pr.gap,
      })),
      profiles: rec.map((r) => r.pr),
    });
  }
  if (!halfOut.length) return { cls, nPoints: G.n, parts: G.parts, warnings: warnings.concat(['keine auswertbare Hälfte']) };
  // Profile an Wurzel, Knicken und Spitze (Mittel beider Hälften, wenn vorhanden): nächstgelegener verwendeter Schnitt
  const profileAt = (hfo, s) => {
    let best = null;
    hfo.stations.forEach((st, k) => { if (!st.used) return; if (!best || Math.abs(st.sa - s) < Math.abs(best.st.sa - s)) best = { st, pr: hfo.profiles[k] }; });
    return best;
  };
  const keyProfiles = [];
  const H0 = halfOut[0];
  const keySt = [H0.panels[0].sIn, ...H0.breaks, H0.sTip];
  for (const s of keySt) {
    const cand = halfOut.map((h) => profileAt(h, s)).filter(Boolean);
    if (!cand.length) continue;
    const xc = cand[0].pr.xc;
    const upper = xc.map((_, i) => cand.reduce((p, c) => p + c.pr.upper[i], 0) / cand.length);
    const lower = xc.map((_, i) => cand.reduce((p, c) => p + c.pr.lower[i], 0) / cand.length);
    keyProfiles.push({ sTarget: s, s: cand.map((c) => c.st.sa), xc, upper, lower,
      tc: cand.reduce((p, c) => p + c.pr.tc, 0) / cand.length, xtc: cand.reduce((p, c) => p + c.pr.xtc, 0) / cand.length,
      camber: cand.reduce((p, c) => p + c.pr.camber, 0) / cand.length, xcamber: cand.reduce((p, c) => p + c.pr.xcamber, 0) / cand.length });
  }
  // Zusammenfassung (Mittel der Hälften; Unterschiede als Asymmetrie)
  const mean = (f) => halfOut.reduce((p, h) => p + f(h), 0) / halfOut.length;
  const spread = (f) => (halfOut.length > 1 ? Math.abs(f(halfOut[0]) - f(halfOut[1])) : 0);
  const nH = vertical ? 1 : 2;
  const exposedHalf = vertical ? null : rootInfo.half;
  const out = {
    cls, nPoints: G.n, parts: G.parts, vertical, count: fins && fins.length > 1 ? fins.length : 1,
    span: vertical ? mean((h) => h.sTip - h.sRoot) : (halfOut.length === 2 ? halfOut[0].sTip + halfOut[1].sTip : 2 * halfOut[0].sTip),
    semiSpan: mean((h) => h.semiSpan),
    area: nH * mean((h) => h.area), areaMeasured: nH * mean((h) => h.areaMeasured),
    mac: mean((h) => h.mac), xLEmac: mean((h) => h.xLEmac), sMac: mean((h) => h.sMac), zLEmac: mean((h) => h.zLEmac),
    rootChord: mean((h) => h.rootChord), rootLE: [mean((h) => h.rootLE[0]), mean((h) => h.rootLE[1])], rootInc: mean((h) => h.rootInc),
    tipChord: mean((h) => h.tipChord), tipLE: [mean((h) => h.tipLE[0]), mean((h) => h.tipLE[1])], tipInc: mean((h) => h.tipInc),
    twist: mean((h) => h.tipInc - h.rootInc),
    root: vertical ? { fuselageTop: rootInfo.top } : { fuselageHalfWidth: exposedHalf },
    semiSpanExposed: vertical ? mean((h) => h.sTip - (rootInfo.top !== null ? rootInfo.top : h.sRoot)) : mean((h) => h.sTip) - (exposedHalf || 0),
    wettedExposed: nH * mean((h) => h.wettedExposed),
    asymmetry: { span: spread((h) => h.sTip), rootChord: spread((h) => h.rootChord), tipChord: spread((h) => h.tipChord), breaks: halfOut.length > 1 ? halfOut[0].breaks.map((b, i) => Math.abs(b - (halfOut[1].breaks[i] || 0))) : [] },
    halves: halfOut.map((h) => { const c = Object.assign({}, h); delete c.fits; delete c.profiles; return c; }),
    profiles: keyProfiles,
    warnings,
  };
  // Hinweise
  if (halfOut.length === 2 && halfOut[0].breaks.length !== halfOut[1].breaks.length) warnings.push('Hälften mit unterschiedlicher Zahl von Knicken: ' + halfOut.map((h) => h.breaks.length).join('/'));
  for (const h of halfOut) {
    const fl = h.stations.filter((s) => s.flag === 'Ausreißer' || s.flag === 'Ausreißer (Ausgleich)');
    if (fl.length) warnings.push(`${h.side}: ${fl.length} Schnitt(e) als Ausreißer verworfen bei s = ` + fl.map((s) => (s.sa * 1000).toFixed(0) + ' mm').join(', '));
  }
  return out;
}

/**
 * Einzelner Schnitt an beliebiger Stelle: cls 'wing'/'htail' (Ebene y = value), 'vtail' (z = value), 'fuselage' (x = value).
 * Für Tragflächen das Profil (stpProfile), für den Rumpf die Kontur (stpContour). opts: {delta (Vorgabe 2,5 mm), G (vorab
 * gesammelte Punkte), I (Index)}. Rückgabe {value, delta, n, profile | contour} oder null.
 */
function stpSectionAt(samples, assignment, cls, value, opts) {
  opts = opts || {};
  const G = opts.G || stpGather(samples, assignment, cls);
  if (!G.n) return null;
  const ax = cls === 'fuselage' ? 0 : cls === 'vtail' ? 2 : 1;
  const I = opts.I || stpAxisIndex(G, ax, 0.0005);
  let d = opts.delta || 0.0025, P;
  const dMax = opts.deltaMax || 0.004;
  for (;;) {
    P = cls === 'fuselage' ? stpSlab(G, I, value, d, 1, 2, 5e-5) : stpSlab(G, I, value, d, 0, cls === 'vtail' ? 1 : 2);
    if (P.length / 2 >= 150 || d >= dMax) break;
    d = Math.min(dMax, d * 1.4);
  }
  const out = { value, delta: d, n: P.length / 2 };
  if (cls === 'fuselage') out.contour = stpContour(P, opts);
  else out.profile = stpProfile(P, opts);
  return out;
}

/** Grundriss einer Hälfte (Ergebnis von stpLiftingSurface: .halves[k]) an der Spannweitenstelle s (m; Betrag y bei Flügel
 *  und HLW, z beim SLW) nach dem Abschnittsmodell: Vorderkante und Tiefe linear, Einstellwinkel quadratisch durch Anfang,
 *  Mitte und Ende des Abschnitts (Grad), Hinterkante = Vorderkante + Tiefe·(cos i, −sin i); außerhalb verlängert.
 *  Rückgabe {le:[a,b], te:[a,b], chord, inc, qc:[a,b]} (Meter, Grad). */
function stpPlanformAt(half, s) {
  const P = half.panels;
  let p = P[0];
  for (const q of P) if (s >= q.sIn - 1e-12) p = q;
  const f = (s - p.sIn) / ((p.sOut - p.sIn) || 1e-30);
  const lin = (a, b) => a + f * (b - a);
  const q3 = (a, m, b) => (m === undefined || m === null ? lin(a, b) : a * (1 - f) * (1 - 2 * f) + 4 * m * f * (1 - f) + b * f * (2 * f - 1));
  const le = [lin(p.leIn[0], p.leOut[0]), lin(p.leIn[1], p.leOut[1])];
  const chord = lin(p.chordIn, p.chordOut), inc = q3(p.incIn, p.incMid, p.incOut), i = inc * Math.PI / 180;
  const te = [le[0] + chord * Math.cos(i), le[1] - chord * Math.sin(i)];
  return { le, te, chord, inc, qc: [le[0] + 0.25 * (te[0] - le[0]), le[1] + 0.25 * (te[1] - le[1])] };
}

/** Querschnitt aus Punkten (a = y, b = z): Hüllkontur je z-Streifen (rechts der äußerste Punkt mit y ≥ Mitte, links mit
 *  y ≤ Mitte), Lücken bis max(4 mm, 3 % der Höhe) überbrückt, größere Lücken trennen Teilkonturen (z. B. Gondel und
 *  darüberliegender Träger); fehlt eine Seite ganz (Halbmodell), wird gespiegelt.
 *  Rückgabe {area, perimeter, halfWidth, yMin, yMax, zTop, zBottom, zCentroid, lobes, n, mirrored, poly (Float64Array y,z)} oder null. */
function stpContour(P, opts) {
  opts = opts || {};
  const n = P.length / 2;
  if (n < 6) return null;
  let zlo = Infinity, zhi = -Infinity, ylo = Infinity, yhi = -Infinity;
  for (let k = 0; k < n; k++) { const y = P[2 * k], z = P[2 * k + 1]; if (z < zlo) zlo = z; if (z > zhi) zhi = z; if (y < ylo) ylo = y; if (y > yhi) yhi = y; }
  const H = zhi - zlo;
  if (!(H > 0)) return null;
  const mirror = opts.mirror !== undefined ? opts.mirror : (ylo > -0.02 * (yhi - ylo) - 1e-4);
  const yc = mirror ? 0 : (opts.yCenter !== undefined ? opts.yCenter : 0.5 * (ylo + yhi));
  const dz = Math.max(opts.minBin || 1e-3, H / (opts.bins || 120));
  const nb = Math.max(1, Math.ceil(H / dz));
  const R = new Array(nb).fill(null), L = new Array(nb).fill(null);
  for (let k = 0; k < n; k++) {
    const y = P[2 * k], z = P[2 * k + 1];
    let b = Math.floor((z - zlo) / dz);
    if (b >= nb) b = nb - 1;
    if (y >= yc) { if (!R[b] || y > R[b][0]) R[b] = [y, z]; }
    if (y <= yc) { if (!L[b] || y < L[b][0]) L[b] = [y, z]; }
  }
  // Einbrüche entfernen: liegt der äußerste Punkt eines Streifens deutlich innerhalb beider Nachbarbereiche (dort fehlte ein
  // Punkt der Außenhaut, gewählt wurde eine innere Lage, z. B. die Innenhaut eines Sandwichs), zählt der Streifen als leer.
  const dip = opts.dip || 5e-4;
  const undip = (A, sgn) => {
    for (let pass = 0; pass < 2; pass++) for (let b = 0; b < nb; b++) {
      if (!A[b]) continue;
      const side = (lo2, hi2) => { let m = null; for (let q = lo2; q <= hi2; q++) if (q >= 0 && q < nb && q !== b && A[q]) m = m === null ? sgn * A[q][0] : Math.max(m, sgn * A[q][0]); return m; };
      const l = side(b - 2, b - 1), r = side(b + 1, b + 2);
      if (l !== null && r !== null && sgn * A[b][0] < Math.min(l, r) - dip) A[b] = null;
    }
  };
  undip(R, 1); undip(L, -1);
  // Teilkonturen: Läufe belegter Streifen, kleine Lücken überbrückt
  // nur sehr kleine Lücken überbrücken (die Punkte liegen entlang der Kontur dichter als ein Streifen)
  const gapBins = Math.ceil(Math.max(opts.gap || 0.001, 1.5 * dz) / dz);
  const lobes = [];
  let cur = null, empty = 0;
  for (let b = 0; b < nb; b++) {
    const occ = R[b] || L[b];
    if (occ) { if (!cur || empty > gapBins) { cur = []; lobes.push(cur); } cur.push(b); empty = 0; }
    else empty++;
  }
  let area = 0, per = 0, zs = 0, as = 0;
  const polys = [];
  const polyArea = (poly) => { let a = 0; for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
  for (const lb of lobes) {
    let right, left;
    if (mirror) {
      right = lb.filter((b) => R[b]).map((b) => [Math.abs(R[b][0]), R[b][1]]);
      left = right.map((p) => [-p[0], p[1]]);
    } else {
      right = lb.filter((b) => R[b]).map((b) => R[b]);
      left = lb.filter((b) => L[b]).map((b) => L[b]);
    }
    right.sort((p, q) => p[1] - q[1]);
    left.sort((p, q) => q[1] - p[1]);
    let poly = right.concat(left);
    if (poly.length < 3) continue;
    // Kappen oben/unten: die z-Streifen schneiden sie ab. Zusätzlich je y-Streifen der höchste und tiefste Punkt der
    // Teilkontur; alle Randpunkte nach dem Winkel um die Mitte ordnen (für sternförmige Querschnitte exakt).
    {
      const zA = zlo + lb[0] * dz - 1e-12, zB = zlo + (lb[lb.length - 1] + 1) * dz + 1e-12;
      let ya = Infinity, yb = -Infinity;
      for (const p of poly) { if (p[0] < ya) ya = p[0]; if (p[0] > yb) yb = p[0]; }
      const W = yb - ya, dy = Math.max(opts.minBin || 1e-3, W / (opts.bins || 120)), ny = Math.max(1, Math.ceil(W / dy));
      const T = new Array(ny).fill(null), Bm = new Array(ny).fill(null);
      for (let k = 0; k < n; k++) {
        let y = P[2 * k];
        const z = P[2 * k + 1];
        if (z < zA || z > zB) continue;
        if (mirror) y = Math.abs(y);
        if (y < ya - 1e-12 || y > yb + 1e-12) continue;
        let b = Math.floor((y - ya) / dy);
        if (b >= ny) b = ny - 1;
        if (b < 0) b = 0;
        if (!T[b] || z > T[b][1]) T[b] = [y, z];
        if (!Bm[b] || z < Bm[b][1]) Bm[b] = [y, z];
      }
      // Einbrüche oben/unten ebenso entfernen
      for (const [A, sgn] of [[T, 1], [Bm, -1]]) for (let pass = 0; pass < 2; pass++) for (let b = 0; b < ny; b++) {
        if (!A[b]) continue;
        const side = (lo2, hi2) => { let m = null; for (let q = lo2; q <= hi2; q++) if (q >= 0 && q < ny && q !== b && A[q]) m = m === null ? sgn * A[q][1] : Math.max(m, sgn * A[q][1]); return m; };
        const l = side(b - 2, b - 1), r = side(b + 1, b + 2);
        if (l !== null && r !== null && sgn * A[b][1] < Math.min(l, r) - dip) A[b] = null;
      }
      let cand = poly.slice();
      for (let b = 0; b < ny; b++) { if (T[b]) cand.push(T[b]); if (Bm[b]) cand.push(Bm[b]); }
      if (mirror) cand = cand.concat(cand.filter((p) => p[0] > 0).map((p) => [-p[0], p[1]]));
      const cyM = mirror ? 0 : 0.5 * (ya + yb), czM = 0.5 * (zA + zB);
      cand.sort((p, q) => Math.atan2(p[1] - czM, p[0] - cyM) - Math.atan2(q[1] - czM, q[0] - cyM));
      const ang = [];
      for (const p of cand) if (!ang.length || Math.hypot(p[0] - ang[ang.length - 1][0], p[1] - ang[ang.length - 1][1]) > 1e-9) ang.push(p);
      const a0 = polyArea(poly), a1 = polyArea(ang);
      const perim = (pl) => { let p = 0; for (let k = 0; k < pl.length; k++) { const a = pl[k], b = pl[(k + 1) % pl.length]; p += Math.hypot(b[0] - a[0], b[1] - a[1]); } return p; };
      // nur übernehmen, wenn plausibel (Fläche gleich oder etwas größer, Umfang kaum größer; sonst nicht sternförmig)
      if (a1 >= a0 * 0.999 && a1 <= a0 * 1.03 && perim(ang) <= perim(poly) * 1.02) poly = ang;
    }
    let a = 0, pp = 0, za = 0;
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k], q = poly[(k + 1) % poly.length];
      const cr = p[0] * q[1] - q[0] * p[1];
      a += cr; za += (p[1] + q[1]) * cr;
      pp += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    area += Math.abs(a) / 2;
    per += pp;
    if (a !== 0) { zs += za / 6; as += a / 2; }
    polys.push(poly);
  }
  if (!polys.length) return null;
  const big = polys.reduce((p, q) => (q.length > p.length ? q : p), polys[0]);
  return {
    area, perimeter: per, halfWidth: Math.max(Math.abs(ylo), Math.abs(yhi)), yMin: mirror ? -Math.max(Math.abs(ylo), Math.abs(yhi)) : ylo, yMax: yhi,
    zTop: zhi, zBottom: zlo, zCentroid: as !== 0 ? zs / as : 0.5 * (zlo + zhi), lobes: polys.length, n, mirrored: mirror,
    poly: Float64Array.from(big.flat()),
  };
}

/**
 * Rumpf: Querschnitte von der Nase bis zum Ende (dicht, ~1 % der Länge) und Auswahl von höchstens 20 Stationen für DATCOM.
 * Gerechnet wird nur der Körper um die Mittelebene (stpCentralPart): seitlich getrennte Teile (Träger eines Doppelträgers)
 * stehen in .sideParts.
 * opts: {nStations (Vorgabe 121), delta (Vorgabe 2,5 mm), datcomMax (Vorgabe 20), datcomTol (relativer Fehler, Vorgabe 0,005),
 *        seamStep (Abstand der Nachbarschnitte bei der Fugenprüfung, Vorgabe 1,5 mm), keepSides (true: alle Punkte)}.
 */
function stpFuselage(samples, assignment, opts) {
  opts = opts || {};
  const G0 = stpGather(samples, assignment, 'fuselage');
  const G = opts.keepSides ? G0 : stpCentralPart(G0);
  if (G.n < 100) return null;
  const I = stpAxisIndex(G, 0, 0.0005);
  const x0 = I.lo, x1 = I.hi, L = x1 - x0;
  const N = opts.nStations || 121;
  const delta0 = opts.delta || 0.0025, deltaMax = opts.deltaMax || 0.004;
  // Schnitt bei x: an den Rumpfenden dünnere Scheibe (starke Krümmung längs; am Ende selbst nur Punkte in der Ebene,
  // z. B. eine Stirnfläche)
  const sect = (x) => {
    const dCap = Math.min(deltaMax, Math.max(3e-4, 0.08 * Math.min(x - x0, x1 - x)));
    let d = Math.min(delta0, dCap), pts;
    for (;;) {
      pts = stpSlab(G, I, x, d, 1, 2, 5e-5);
      if (pts.length / 2 >= 120 || d >= dCap) break;
      d = Math.min(dCap, d * 1.4);
    }
    return { d, pts, c: stpContour(pts, opts) };
  };
  const station = (x, d, c, n) => (c ? { x, delta: d, area: c.area, perimeter: c.perimeter, halfWidth: c.halfWidth, yMin: c.yMin, yMax: c.yMax, zTop: c.zTop, zBottom: c.zBottom,
    zCentroid: c.zCentroid, rEq: Math.sqrt(c.area / Math.PI), lobes: c.lobes, n: c.n, mirrored: c.mirrored, poly: c.poly }
    : { x, delta: d, area: 0, perimeter: 0, halfWidth: 0, yMin: 0, yMax: 0, zTop: null, zBottom: null, zCentroid: null, rEq: 0, lobes: 0, n });
  const st = [];
  for (let k = 0; k < N; k++) {
    const x = x0 + L * k / (N - 1), r = sect(x);
    st.push(station(x, r.d, r.c, r.pts.length / 2));
  }
  // Fugen zwischen Schalenkörpern (v4: 0,6–1,1 mm breite Spalte bei x = 325 und 476 mm): Liegt ein Schnitt in einer
  // Fuge, fehlen dort die Hautpunkte (gezogene Punkte müssen in der Hüllbox ihrer Fläche bleiben) und der Querschnitt
  // bricht ein (bis −8 %). Liegt die Fläche mehr als 1 % unter der Geraden durch die Nachbarstationen und unter beiden
  // Schnitten bei x ± seamStep, gilt die Hülle der Punkte beider Nachbarschnitte (über die Fuge hinweg).
  const hF = opts.seamStep || 0.0015, seams = [];
  for (let k = 1; k < N - 1; k++) {
    const s = st[k], a = st[k - 1], b = st[k + 1];
    if (!(s.area > 0 && a.area > 0 && b.area > 0)) continue;
    const ip = a.area + (b.area - a.area) * (s.x - a.x) / ((b.x - a.x) || 1e-30);
    if (!(s.area < 0.99 * ip)) continue;
    const m = sect(s.x - hF), p = sect(s.x + hF);
    if (!m.c || !p.c || !(m.c.area > 1.01 * s.area && p.c.area > 1.01 * s.area)) continue;
    const both = new Float64Array(m.pts.length + p.pts.length);
    both.set(m.pts); both.set(p.pts, m.pts.length);
    if (m.pts.kind && p.pts.kind) { const kd = new Uint8Array(m.pts.kind.length + p.pts.kind.length); kd.set(m.pts.kind); kd.set(p.pts.kind, m.pts.kind.length); both.kind = kd; }
    const c = stpContour(both, opts);
    if (!c || !(c.area > s.area)) continue;
    st[k] = Object.assign(station(s.x, Math.max(m.d, p.d) + hF, c, c.n), { seam: true });
    seams.push(s.x);
  }
  // Kennwerte
  let amax = 0, kmax = 0, wmax = 0, hmax = 0;
  st.forEach((s, k) => {
    if (s.area > amax) { amax = s.area; kmax = k; }
    wmax = Math.max(wmax, 2 * s.halfWidth);
    if (s.zTop !== null) hmax = Math.max(hmax, s.zTop - s.zBottom);
  });
  const rmax = Math.sqrt(amax / Math.PI);
  const thr = opts.cylinderFraction || 0.98;
  let kn = st.findIndex((s) => s.rEq >= thr * rmax), ka = st.length - 1;
  while (ka > 0 && st[ka].rEq < thr * rmax) ka--;
  // Auswahl für DATCOM (gierig: größter Interpolationsfehler zuerst)
  const maxSel = opts.datcomMax || 20, tolSel = opts.datcomTol || 0.005;
  const sel = new Set([0, st.length - 1]);
  if (kmax > 0 && kmax < st.length - 1) sel.add(kmax);
  const zr = Math.max(hmax, 1e-9);
  const errAt = (k, s) => {
    const ks = [...s].sort((a, b) => a - b);
    let j = 0;
    while (j < ks.length - 1 && ks[j + 1] < k) j++;
    const a = ks[j], b = ks[Math.min(j + 1, ks.length - 1)];
    if (a === k || b === k) return 0;
    const f = (st[k].x - st[a].x) / ((st[b].x - st[a].x) || 1e-30);
    const ip = (key) => (st[a][key] === null || st[b][key] === null ? null : st[a][key] + f * (st[b][key] - st[a][key]));
    const e = [Math.abs(st[k].area - ip('area')) / (amax || 1), Math.abs(st[k].rEq - ip('rEq')) / (rmax || 1), Math.abs(st[k].halfWidth - ip('halfWidth')) / (rmax || 1)];
    if (st[k].zTop !== null && ip('zTop') !== null) e.push(Math.abs(st[k].zTop - ip('zTop')) / zr, Math.abs(st[k].zBottom - ip('zBottom')) / zr);
    return Math.max(...e);
  };
  while (sel.size < maxSel) {
    let bk = -1, be = 0;
    for (let k = 0; k < st.length; k++) { if (sel.has(k)) continue; const e = errAt(k, sel); if (e > be) { be = e; bk = k; } }
    if (bk < 0 || be < tolSel) break;
    sel.add(bk);
  }
  const selected = [...sel].sort((a, b) => a - b).map((k) => { const s = Object.assign({}, st[k]); delete s.poly; s.index = k; return s; });
  let maxErr = 0;
  for (let k = 0; k < st.length; k++) maxErr = Math.max(maxErr, errAt(k, sel));
  // benetzte Fläche (Mantel) und Volumen
  let wet = 0, vol = 0;
  for (let k = 1; k < st.length; k++) {
    const dx = st[k].x - st[k - 1].x;
    wet += 0.5 * (st[k].perimeter + st[k - 1].perimeter) * dx;
    vol += 0.5 * (st[k].area + st[k - 1].area) * dx;
  }
  return {
    nPoints: G.n, parts: G.parts,
    xNose: x0, xTail: x1, length: L,
    maxArea: amax, xMaxArea: st[kmax].x, maxWidth: wmax, maxHeight: hmax, rEqMax: rmax,
    noseLength: kn >= 0 ? st[kn].x - x0 : null, tailLength: ka >= 0 ? x1 - st[ka].x : null,
    xCylinderStart: kn >= 0 ? st[kn].x : null, xCylinderEnd: ka >= 0 ? st[ka].x : null,
    noseArea: st[0].area, endArea: st[st.length - 1].area,
    // Bodenfläche: größter Querschnitt im letzten 1 % der Länge (ein schräg abgeschnittenes Rohrende läuft in x auf null aus)
    baseArea: Math.max(...st.filter((s) => s.x >= x1 - Math.max(0.01 * L, 0.01)).map((s) => s.area)),
    baseHalfWidth: st[st.length - 1].halfWidth,
    wetted: wet, volume: vol,
    stations: st.map((s) => { const c = Object.assign({}, s); delete c.poly; return c; }),
    contours: st.map((s) => ({ x: s.x, poly: s.poly ? Array.from(s.poly) : [] })),
    datcom: selected, datcomMaxError: maxErr, seams, sideParts: G.side || [],
  };
}

/** Benetzte Flächen aus den Schnitten (Rumpf: ∫Umfang dx; Tragflächen: ∫(Ober- + Unterseite) ds, freiliegend) und
 *  zum Vergleich die Summe aller abgetasteten Flächen je Klasse (nur bei reinen Außenform-Modellen aussagekräftig). */
function stpWetted(samples, assignment, res) {
  const faceSum = {};
  for (const ri of samples.instances) for (const rb of ri.bodies) {
    const c = assignment ? stpClassOf(assignment, ri.key, rb.key) : rb.cls;
    faceSum[c] = (faceSum[c] || 0) + rb.area;
  }
  const out = { fromSections: {}, faceAreaSum: faceSum };
  let tot = 0;
  for (const k of ['wing', 'htail', 'vtail']) if (res[k] && res[k].wettedExposed) { out.fromSections[k] = res[k].wettedExposed; tot += res[k].wettedExposed; }
  if (res.fuselage) { out.fromSections.fuselage = res.fuselage.wetted; tot += res.fuselage.wetted; }
  out.total = tot;
  return out;
}

/**
 * Alles in einem: lesen, Baugruppe, Zuordnung, Abtastung, Auswertung.
 * opts: {assignment (sonst stpClassify), h, nStations, delta, …}. Rückgabe ohne die großen Punktfelder (die stehen in .samples).
 */
function stpAnalyse(text, opts) {
  opts = opts || {};
  const T = {};
  let t = Date.now();
  const model = stpParse(text);
  T.parse = Date.now() - t; t = Date.now();
  const asm = stpAssembly(model);
  T.assembly = Date.now() - t; t = Date.now();
  const assignment = opts.assignment || stpClassify(asm, model);
  T.classify = Date.now() - t; t = Date.now();
  const samples = stpSample(model, asm, { assignment, h: opts.h, classes: opts.classes, onProgress: opts.onProgress });
  model.clearCache();                                     // gelesene Parameter werden nicht mehr gebraucht (≈ 40 MB bei 21 MB Datei)
  T.sample = Date.now() - t; t = Date.now();
  // Rumpf an der Wurzel von Flügel und Höhenleitwerk: nur der Körper um die Mittelebene (stpCentralPart; Träger eines
  // Doppelträgers zählen dort nicht); das Seitenleitwerk sucht seinen Fuß auf Rumpf und Trägern
  const F = stpGather(samples, assignment, 'fuselage');
  const lo = Object.assign({}, opts.lifting || {}, { fuselage: stpCentralPart(F) }), loV = Object.assign({}, opts.lifting || {}, { fuselage: F });
  const res = {
    wing: stpLiftingSurface(samples, assignment, 'wing', lo),
    htail: stpLiftingSurface(samples, assignment, 'htail', lo),
    vtail: stpLiftingSurface(samples, assignment, 'vtail', loV),
  };
  T.lifting = Date.now() - t; t = Date.now();
  res.fuselage = stpFuselage(samples, assignment, opts.fuselage || {});
  T.fuselage = Date.now() - t;
  res.wetted = stpWetted(samples, assignment, res);
  return {
    header: { name: model.header.name, schema: model.header.schema, description: model.header.description },
    entities: model.count,
    unit: asm.unit, unitName: asm.unitName,
    instances: asm.instances.map((i) => ({ key: i.key, name: i.name, description: i.description, path: i.instancePath, transform: i.transform,
      cls: assignment.instances[i.key], bodies: i.bodies.length, faces: i.bodies.reduce((s, b) => s + b.faceIds.length, 0) })),
    assignment,
    sampling: { h: samples.h, points: samples.stats.points, faces: samples.stats.faces, failed: samples.stats.failed, ms: samples.stats.ms,
      byKind: samples.stats.byKind, failures: samples.failures.slice(0, 200) },
    wing: res.wing, htail: res.htail, vtail: res.vtail, fuselage: res.fuselage, wetted: res.wetted,
    warnings: asm.warnings,
    timings: T,
    samples, model, asm,
  };
}

