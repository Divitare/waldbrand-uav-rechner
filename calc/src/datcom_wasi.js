// Kopie von werkzeuge/datcom/datcom_lauf.js im Projektordner (übernommen mit werkzeuge/datcom/uebernehmen.cjs,
// hier ohne die module.exports-Zeile). Änderungen bitte dort machen und neu übernehmen.
// Für calc/src/datcom_wasi.js im Rechner gilt: die Quelle (datcom_lauf.js), uebernehmen.cjs und die Bauwerkzeuge von
// datcom.wasm liegen im Projektordner des Teams, nicht im Rechner-Repository. calc/src/datcom_wasi.js nicht von Hand
// ändern; Herkunft, Bauweg und Prüfsumme siehe calc/data/LICENSE-DATCOM.txt.
// datcom_lauf.js - Digital DATCOM (build/datcom.wasm, WASI-Programm) ausführen: eigene
// WASI-preview1-Laufzeit mit Dateisystem im Speicher, ohne Node-APIs.
//
//   Browser, klassisches Skript oder Web Worker (importScripts('datcom_lauf.js')):
//     const mod = await WebAssembly.compileStreaming(fetch('datcom.wasm'));
//     const r = datcomRun(mod, deckText, { timeoutMs: 30000 });      // synchron
//     // Hauptthread: await datcomRunAsync(mod, deckText, optionen)  (asynchron instanziert)
//   Node:
//     const { datcomRun } = require('./datcom_lauf.js');
//     const r = datcomRun(new WebAssembly.Module(fs.readFileSync('build/datcom.wasm')), deck);
//
// Ergebnis: { out, stdout, stderr, exitCode, files, ms, trap, timedOut, outputLimit }
//   out       Inhalt von datcom.out (Text, Bytes 1:1 als Zeichen 0-255; '' wenn nicht da)
//   stdout    Text auf Einheit/Deskriptor 1 (DATCOM schreibt dort nichts)
//   stderr    Haftungsausschluss, Fortschrittsmeldungen ("Return to main program from
//             ...") und Fehler der Fortran-Laufzeit (libf2c), z.B. "fmt: read unexpected
//             character" + "apparent state: unit 5 named for005.dat"
//   exitCode  0 = normal (Programmende oder STOP), sonst Status von exit();
//             134 = Falle (abort() nach einem fatalen libf2c-Fehler oder ein anderer
//             RuntimeError, Text in trap), 124 = Zeitlimit (timeoutMs),
//             153 = Platzlimit (maxBytes) - die Ausgabe ist dann abgeschnitten
//   files     { name: Uint8Array } aller Dateien im Arbeitsverzeichnis nach dem Lauf
//             (for005.dat, datcom.out, for013.dat, for014.dat; SCRATCH-Dateien tmp.F*
//             sind nach normalem Ende gelöscht, nach einem Abbruch noch vorhanden)
//   ms        Laufzeit von _start in Millisekunden (ohne Instanziierung)
//   trap      Fehlermeldung bei einer Falle, sonst null
//   timedOut  true, wenn timeoutMs überschritten wurde
//   outputLimit true, wenn maxBytes überschritten wurde
//
// Optionen: { args: ['datcom'], env: {}, files: { name: Text|Uint8Array } (weitere
//   Eingabedateien), maxBytes: 64 MiB (Summe aller Dateien + stdout/stderr; darüber wird
//   der Lauf abgebrochen - libf2c prüft Schreibfehler nicht und würde mit ENOSPC still
//   eine abgeschnittene Ausgabe liefern), timeoutMs: 0 (aus) }
//
// Das Deck wird als for005.dat abgelegt: CR LF und einzelnes CR -> LF, fehlt am Ende der
// Zeilenwechsel, wird einer ergänzt (sonst liest libf2c die letzte Zeile, z.B. "NEXT
// CASE", nicht als Satz). Zeichen über 255 werden zu '?'. stdin ist leer.
//
// Jeder Aufruf erzeugt eine neue Instanz und ein neues Dateisystem (DATCOM hält seinen
// Zustand in statischen Variablen und darf nicht zweimal in derselben Instanz laufen).
//
// Zeitlimit: Die Prüfung von timeoutMs geschieht bei jedem WASI-Aufruf (DATCOM schreibt
// laufend Ausgabe); eine Endlosschleife ganz ohne Ein-/Ausgabe fängt sie nicht. Sicher
// ist nur ein Web Worker, den der Aufrufer nach einer Frist mit worker.terminate() beendet.
// Solche Schleifen gibt es wirklich (Prüfung 06.12.2026): mit Profilmodul (NACA-Karte oder
// WGSCHR TYPEIN) iteriert SUBROUTINE SLOPE ohne Obergrenze und konvergiert bei sehr kleiner
// Machzahl nicht mehr (Auslöschung in REAL*4; bei MACH = UNUSED = 1E-30 wird alles NaN).
// MACH(1)=0.001 oder 0.0005, ebenso NMACH=2.0 mit nur einem MACH-Wert, laufen ohne Ende,
// auch mit timeoutMs (MACH(1)=0.0001 endet, schreibt aber NaN in datcom.out).
// Eingaben vorher prüfen: NMACH = Zahl der MACH- und RNNUB-Werte, MACH >= 0.01 (MACH = 0
// läuft durch, gibt aber eine sprunghaft um ~9 % größere Profil-Auftriebssteigung).
'use strict';

var DatcomLauf = (function () {
  // ---- WASI-Konstanten (wasi_snapshot_preview1) -------------------------------------
  var E = {
    SUCCESS: 0, ACCES: 2, BADF: 8, EXIST: 20, FBIG: 22, INVAL: 28, IO: 29, ISDIR: 31,
    NAMETOOLONG: 37, NOENT: 44, NOSPC: 51, NOSYS: 52, NOTDIR: 54, NOTEMPTY: 55, NOTSUP: 58,
    OVERFLOW: 61, PERM: 63, SPIPE: 70, NOTCAPABLE: 76,
  };
  var TYP = { UNBEKANNT: 0, ZEICHENGERAET: 2, VERZEICHNIS: 3, DATEI: 4 };
  var R_FD_READ = BigInt(1 << 1), R_FD_SEEK = BigInt(1 << 2), R_FD_TELL = BigInt(1 << 5), R_FD_WRITE = BigInt(1 << 6);
  var ALLE_RECHTE = BigInt(0x1fffffff); // Bits 0..28 (fd_datasync ... sock_accept)
  var O_CREAT = 1, O_DIRECTORY = 2, O_EXCL = 4, O_TRUNC = 8;
  var FDFLAG_APPEND = 1;

  var jetzt = (typeof performance !== 'undefined' && performance.now) ? function () { return performance.now(); } : function () { return Date.now(); };

  function WasiEnde(code) { this.code = code; }
  function WasiZeitlimit() {}
  function WasiPlatzlimit() {}

  // Text <-> Bytes, 1:1 für die Zeichen 0-255 (kein TextDecoder: "latin1" ist dort windows-1252)
  function textZuBytes(s) {
    var b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); b[i] = c < 256 ? c : 63; }
    return b;
  }
  function bytesZuText(b) {
    var s = '';
    for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return s;
  }

  // ---- ein Lauf: Dateisystem, Deskriptoren, WASI-Funktionen ----------------------------
  function vorbereiten(modul, deckText, optionen) {
    var opt = optionen || {};
    var args = opt.args || ['datcom'];
    var env = opt.env || {};
    var maxBytes = opt.maxBytes || 64 * 1024 * 1024;
    var timeoutMs = opt.timeoutMs || 0;

    // Dateisystem: ein flaches Verzeichnis (das Arbeitsverzeichnis, Preopen ".")
    var dateien = new Map(); // name -> { daten: Uint8Array, groesse, ino, zeit }
    var naechsteIno = 2;
    var belegt = 0;
    var zeitNs = BigInt(Date.now()) * BigInt(1000000);
    function neueDatei(name) {
      var d = { daten: new Uint8Array(0), groesse: 0, ino: naechsteIno++, zeit: zeitNs };
      dateien.set(name, d);
      return d;
    }
    // Größe setzen (kürzen oder mit Nullen verlängern); false bei Platzmangel
    function setzeGroesse(d, n) {
      if (n > d.groesse) {
        if (belegt + (n - d.groesse) > maxBytes) return false;
        platz(d, n);
        d.daten.fill(0, d.groesse, n);
      }
      belegt += n - d.groesse;
      d.groesse = n;
      return true;
    }
    function platz(d, n) {
      if (n <= d.daten.length) return;
      var neu = new Uint8Array(Math.max(n, 2 * d.daten.length, 4096));
      neu.set(d.daten.subarray(0, d.groesse));
      d.daten = neu;
    }
    // schreibt Bytes an pos; false bei Platzmangel
    function schreibeIn(d, pos, quelle) {
      var ende = pos + quelle.length;
      if (ende > d.groesse && belegt + (ende - d.groesse) > maxBytes) return false;
      platz(d, ende);
      if (pos > d.groesse) d.daten.fill(0, d.groesse, pos);
      d.daten.set(quelle, pos);
      if (ende > d.groesse) { belegt += ende - d.groesse; d.groesse = ende; }
      return true;
    }

    // Eingaben
    var deck = String(deckText).replace(/\r\n?/g, '\n');
    if (deck.length && deck.charAt(deck.length - 1) !== '\n') deck += '\n';
    schreibeIn(neueDatei('for005.dat'), 0, textZuBytes(deck));
    if (opt.files) {
      Object.keys(opt.files).forEach(function (n) {
        var inhalt = opt.files[n];
        schreibeIn(neueDatei(n), 0, typeof inhalt === 'string' ? textZuBytes(inhalt) : new Uint8Array(inhalt));
      });
    }

    // Deskriptoren
    var fds = new Map();
    fds.set(0, { art: 'stdin' });
    fds.set(1, { art: 'stdout', teile: [] });
    fds.set(2, { art: 'stderr', teile: [] });
    fds.set(3, { art: 'verz', preopen: '.' });
    function freierFd() { var n = 3; while (fds.has(n)) n++; return n; }

    // Speicher der Instanz (Sichten nach memory.grow erneuern)
    var speicher = null, puffer = null, dv = null, u8 = null;
    function sicht() {
      if (puffer !== speicher.buffer) { puffer = speicher.buffer; dv = new DataView(puffer); u8 = new Uint8Array(puffer); }
    }
    function iovecs(ptr, n) {
      var l = [];
      for (var i = 0; i < n; i++) l.push([dv.getUint32(ptr + 8 * i, true), dv.getUint32(ptr + 8 * i + 4, true)]);
      return l;
    }
    function liesPfad(ptr, len) { return bytesZuText(u8.subarray(ptr, ptr + len)); }
    // nur das Arbeitsverzeichnis selbst und Dateien direkt darin
    function pfad(p) {
      if (p.charAt(0) === '/') return { fehler: E.NOTCAPABLE };
      var teile = p.split('/'), aus = [];
      for (var i = 0; i < teile.length; i++) {
        var t = teile[i];
        if (t === '' || t === '.') continue;
        if (t === '..') { if (!aus.length) return { fehler: E.NOTCAPABLE }; aus.pop(); continue; }
        aus.push(t);
      }
      if (!aus.length) return { verz: true };
      if (aus.length > 1) return { fehler: E.NOENT };
      return { name: aus[0] };
    }
    function filestat(ptr, typ, groesse, ino, zeit) {
      u8.fill(0, ptr, ptr + 64);
      dv.setBigUint64(ptr, BigInt(1), true);
      dv.setBigUint64(ptr + 8, BigInt(ino), true);
      dv.setUint8(ptr + 16, typ);
      dv.setBigUint64(ptr + 24, BigInt(1), true);
      dv.setBigUint64(ptr + 32, BigInt(groesse), true);
      dv.setBigUint64(ptr + 40, zeit, true);
      dv.setBigUint64(ptr + 48, zeit, true);
      dv.setBigUint64(ptr + 56, zeit, true);
    }
    var frist = 0;
    function pruefeZeit() { if (frist && jetzt() > frist) throw new WasiZeitlimit(); }
    function stdBytes(f, quelle) {
      if (belegt + quelle.length > maxBytes) return false;
      belegt += quelle.length;
      f.teile.push(quelle.slice());
      return true;
    }
    function kopieIovs(liste) {
      var n = 0, i;
      for (i = 0; i < liste.length; i++) n += liste[i][1];
      var b = new Uint8Array(n), p = 0;
      for (i = 0; i < liste.length; i++) { b.set(u8.subarray(liste[i][0], liste[i][0] + liste[i][1]), p); p += liste[i][1]; }
      return b;
    }
    function liesDatei(f, pos, liste) {
      var d = f.datei, n = 0;
      for (var i = 0; i < liste.length; i++) {
        var k = Math.max(0, Math.min(liste[i][1], d.groesse - pos));
        u8.set(d.daten.subarray(pos, pos + k), liste[i][0]);
        pos += k; n += k;
        if (k < liste[i][1]) break;
      }
      return n;
    }
    function strings(liste, ptrFeld, ptrPuffer) {
      var p = ptrPuffer;
      for (var i = 0; i < liste.length; i++) {
        dv.setUint32(ptrFeld + 4 * i, p, true);
        var b = textZuBytes(liste[i]);
        u8.set(b, p); u8[p + b.length] = 0;
        p += b.length + 1;
      }
    }
    function groesse(liste) { var n = 0; for (var i = 0; i < liste.length; i++) n += textZuBytes(liste[i]).length + 1; return n; }
    var umgebung = Object.keys(env).map(function (k) { return k + '=' + env[k]; });

    var wasi = {
      args_sizes_get: function (pAnz, pGr) { sicht(); dv.setUint32(pAnz, args.length, true); dv.setUint32(pGr, groesse(args), true); return E.SUCCESS; },
      args_get: function (pFeld, pPuf) { sicht(); strings(args, pFeld, pPuf); return E.SUCCESS; },
      environ_sizes_get: function (pAnz, pGr) { sicht(); dv.setUint32(pAnz, umgebung.length, true); dv.setUint32(pGr, groesse(umgebung), true); return E.SUCCESS; },
      environ_get: function (pFeld, pPuf) { sicht(); strings(umgebung, pFeld, pPuf); return E.SUCCESS; },

      clock_res_get: function (id, p) { sicht(); if (id < 0 || id > 3) return E.INVAL; dv.setBigUint64(p, BigInt(1000), true); return E.SUCCESS; },
      clock_time_get: function (id, genauigkeit, p) {
        sicht();
        if (id === 0) dv.setBigUint64(p, BigInt(Date.now()) * BigInt(1000000), true);
        else if (id >= 1 && id <= 3) dv.setBigUint64(p, BigInt(Math.round(jetzt() * 1e6)), true);
        else return E.INVAL;
        return E.SUCCESS;
      },
      random_get: function (p, n) {
        sicht();
        var ziel = u8.subarray(p, p + n);
        var c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
        for (var i = 0; i < n; i += 65536) {
          var t = ziel.subarray(i, Math.min(n, i + 65536));
          if (c) c.getRandomValues(t); else for (var j = 0; j < t.length; j++) t[j] = Math.floor(Math.random() * 256);
        }
        return E.SUCCESS;
      },
      sched_yield: function () { return E.SUCCESS; },
      proc_exit: function (code) { throw new WasiEnde(code >>> 0); },
      proc_raise: function () { return E.NOSYS; },
      poll_oneoff: function () { return E.NOSYS; },

      fd_prestat_get: function (fd, p) {
        sicht();
        var f = fds.get(fd);
        if (!f || !f.preopen) return E.BADF;
        dv.setUint8(p, 0); // Verzeichnis
        dv.setUint32(p + 4, textZuBytes(f.preopen).length, true);
        return E.SUCCESS;
      },
      fd_prestat_dir_name: function (fd, p, len) {
        sicht();
        var f = fds.get(fd);
        if (!f || !f.preopen) return E.BADF;
        var b = textZuBytes(f.preopen);
        if (len < b.length) return E.NAMETOOLONG;
        u8.set(b, p);
        return E.SUCCESS;
      },
      fd_fdstat_get: function (fd, p) {
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        var typ, flags = 0, rechte = ALLE_RECHTE;
        if (f.art === 'datei') { typ = TYP.DATEI; if (f.anhaengen) flags = FDFLAG_APPEND; }
        else if (f.art === 'verz') typ = TYP.VERZEICHNIS;
        else { typ = TYP.ZEICHENGERAET; rechte = ALLE_RECHTE & ~(R_FD_SEEK | R_FD_TELL); }
        u8.fill(0, p, p + 24);
        dv.setUint8(p, typ);
        dv.setUint16(p + 2, flags, true);
        dv.setBigUint64(p + 8, rechte, true);
        dv.setBigUint64(p + 16, rechte, true);
        return E.SUCCESS;
      },
      fd_fdstat_set_flags: function (fd, flags) {
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art === 'datei') f.anhaengen = (flags & FDFLAG_APPEND) !== 0;
        return E.SUCCESS;
      },
      fd_fdstat_set_rights: function (fd) { return fds.has(fd) ? E.SUCCESS : E.BADF; },
      fd_filestat_get: function (fd, p) {
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art === 'datei') filestat(p, TYP.DATEI, f.datei.groesse, f.datei.ino, f.datei.zeit);
        else if (f.art === 'verz') filestat(p, TYP.VERZEICHNIS, 0, 1, zeitNs);
        else filestat(p, TYP.ZEICHENGERAET, 0, 100 + fd, zeitNs);
        return E.SUCCESS;
      },
      fd_filestat_set_size: function (fd, n) {
        pruefeZeit();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return f.art === 'verz' ? E.ISDIR : E.INVAL;
        if (!f.schreiben) return E.BADF;
        if (!setzeGroesse(f.datei, Number(n))) throw new WasiPlatzlimit();
        return E.SUCCESS;
      },
      fd_filestat_set_times: function (fd) { return fds.has(fd) ? E.SUCCESS : E.BADF; },
      fd_advise: function (fd) { return fds.has(fd) ? E.SUCCESS : E.BADF; },
      fd_allocate: function (fd, off, len) {
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return E.INVAL;
        var ende = Number(off) + Number(len);
        if (ende > f.datei.groesse && !setzeGroesse(f.datei, ende)) throw new WasiPlatzlimit();
        return E.SUCCESS;
      },
      fd_datasync: function (fd) { return fds.has(fd) ? E.SUCCESS : E.BADF; },
      fd_sync: function (fd) { return fds.has(fd) ? E.SUCCESS : E.BADF; },
      fd_close: function (fd) { if (!fds.has(fd)) return E.BADF; fds.delete(fd); return E.SUCCESS; },
      fd_renumber: function (von, nach) {
        if (!fds.has(von) || !fds.has(nach)) return E.BADF;
        if (von !== nach) { fds.set(nach, fds.get(von)); fds.delete(von); }
        return E.SUCCESS;
      },
      fd_seek: function (fd, off, woher, pNeu) {
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return f.art === 'verz' ? E.BADF : E.SPIPE;
        var basis = woher === 0 ? 0 : woher === 1 ? f.pos : woher === 2 ? f.datei.groesse : -1;
        if (basis < 0) return E.INVAL;
        var neu = basis + Number(off);
        if (neu < 0) return E.INVAL;
        f.pos = neu;
        dv.setBigUint64(pNeu, BigInt(neu), true);
        return E.SUCCESS;
      },
      fd_tell: function (fd, p) {
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return f.art === 'verz' ? E.BADF : E.SPIPE;
        dv.setBigUint64(p, BigInt(f.pos), true);
        return E.SUCCESS;
      },
      fd_write: function (fd, iovs, anz, pAnz) {
        pruefeZeit();
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        var b = kopieIovs(iovecs(iovs, anz));
        if (f.art === 'stdout' || f.art === 'stderr') { if (!stdBytes(f, b)) throw new WasiPlatzlimit(); }
        else if (f.art === 'datei') {
          if (!f.schreiben) return E.BADF;
          var pos = f.anhaengen ? f.datei.groesse : f.pos;
          if (!schreibeIn(f.datei, pos, b)) throw new WasiPlatzlimit();
          f.pos = pos + b.length;
        } else return f.art === 'verz' ? E.ISDIR : E.BADF;
        dv.setUint32(pAnz, b.length, true);
        return E.SUCCESS;
      },
      fd_pwrite: function (fd, iovs, anz, off, pAnz) {
        pruefeZeit();
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return f.art === 'verz' ? E.ISDIR : E.SPIPE;
        if (!f.schreiben) return E.BADF;
        var b = kopieIovs(iovecs(iovs, anz));
        if (!schreibeIn(f.datei, Number(off), b)) throw new WasiPlatzlimit();
        dv.setUint32(pAnz, b.length, true);
        return E.SUCCESS;
      },
      fd_read: function (fd, iovs, anz, pAnz) {
        pruefeZeit();
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art === 'stdin') { dv.setUint32(pAnz, 0, true); return E.SUCCESS; } // leere Eingabe
        if (f.art !== 'datei') return f.art === 'verz' ? E.ISDIR : E.BADF;
        if (!f.lesen) return E.BADF;
        var n = liesDatei(f, f.pos, iovecs(iovs, anz));
        f.pos += n;
        dv.setUint32(pAnz, n, true);
        return E.SUCCESS;
      },
      fd_pread: function (fd, iovs, anz, off, pAnz) {
        pruefeZeit();
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'datei') return f.art === 'verz' ? E.ISDIR : E.SPIPE;
        if (!f.lesen) return E.BADF;
        dv.setUint32(pAnz, liesDatei(f, Number(off), iovecs(iovs, anz)), true);
        return E.SUCCESS;
      },
      fd_readdir: function (fd, p, len, cookie, pBenutzt) {
        sicht();
        var f = fds.get(fd);
        if (!f) return E.BADF;
        if (f.art !== 'verz') return E.NOTDIR;
        var eintraege = [['.', 1, TYP.VERZEICHNIS], ['..', 1, TYP.VERZEICHNIS]];
        Array.from(dateien.keys()).sort().forEach(function (n) { eintraege.push([n, dateien.get(n).ino, TYP.DATEI]); });
        var benutzt = 0;
        for (var i = Number(cookie); i < eintraege.length && benutzt < len; i++) {
          var name = textZuBytes(eintraege[i][0]);
          var kopf = new Uint8Array(24), kdv = new DataView(kopf.buffer);
          kdv.setBigUint64(0, BigInt(i + 1), true);
          kdv.setBigUint64(8, BigInt(eintraege[i][1]), true);
          kdv.setUint32(16, name.length, true);
          kdv.setUint8(20, eintraege[i][2]);
          var ganz = new Uint8Array(24 + name.length);
          ganz.set(kopf); ganz.set(name, 24);
          var k = Math.min(ganz.length, len - benutzt);
          u8.set(ganz.subarray(0, k), p + benutzt);
          benutzt += k;
        }
        dv.setUint32(pBenutzt, benutzt, true);
        return E.SUCCESS;
      },
      path_open: function (dirfd, dirflags, pPfad, lPfad, oflags, rechte, rechteErbe, fdflags, pFd) {
        pruefeZeit();
        sicht();
        var v = fds.get(dirfd);
        if (!v) return E.BADF;
        if (v.art !== 'verz') return E.NOTDIR;
        var r = pfad(liesPfad(pPfad, lPfad));
        if (r.fehler) return r.fehler;
        var neu;
        if (r.verz) {
          if (oflags & (O_CREAT | O_TRUNC)) return (oflags & O_EXCL) ? E.EXIST : E.ISDIR;
          neu = { art: 'verz' };
        } else {
          var d = dateien.get(r.name);
          if (oflags & O_DIRECTORY) return d ? E.NOTDIR : E.NOENT;
          if (d && (oflags & O_CREAT) && (oflags & O_EXCL)) return E.EXIST;
          if (!d) { if (!(oflags & O_CREAT)) return E.NOENT; d = neueDatei(r.name); }
          if (oflags & O_TRUNC) setzeGroesse(d, 0);
          neu = { art: 'datei', datei: d, pos: 0, lesen: (rechte & R_FD_READ) !== BigInt(0), schreiben: (rechte & R_FD_WRITE) !== BigInt(0), anhaengen: (fdflags & FDFLAG_APPEND) !== 0 };
        }
        var fd = freierFd();
        fds.set(fd, neu);
        dv.setUint32(pFd, fd, true);
        return E.SUCCESS;
      },
      path_filestat_get: function (dirfd, flags, pPfad, lPfad, p) {
        sicht();
        var v = fds.get(dirfd);
        if (!v) return E.BADF;
        if (v.art !== 'verz') return E.NOTDIR;
        var r = pfad(liesPfad(pPfad, lPfad));
        if (r.fehler) return r.fehler;
        if (r.verz) { filestat(p, TYP.VERZEICHNIS, 0, 1, zeitNs); return E.SUCCESS; }
        var d = dateien.get(r.name);
        if (!d) return E.NOENT;
        filestat(p, TYP.DATEI, d.groesse, d.ino, d.zeit);
        return E.SUCCESS;
      },
      path_filestat_set_times: function (dirfd, flags, pPfad, lPfad) {
        sicht();
        var r = pfad(liesPfad(pPfad, lPfad));
        if (r.fehler) return r.fehler;
        return (r.verz || dateien.has(r.name)) ? E.SUCCESS : E.NOENT;
      },
      path_unlink_file: function (dirfd, pPfad, lPfad) {
        sicht();
        var v = fds.get(dirfd);
        if (!v) return E.BADF;
        if (v.art !== 'verz') return E.NOTDIR;
        var r = pfad(liesPfad(pPfad, lPfad));
        if (r.fehler) return r.fehler;
        if (r.verz) return E.ISDIR;
        var d = dateien.get(r.name);
        if (!d) return E.NOENT;
        dateien.delete(r.name);
        belegt -= d.groesse; // offene Deskriptoren behalten den Inhalt (wie POSIX)
        return E.SUCCESS;
      },
      path_rename: function (fd1, p1, l1, fd2, p2, l2) {
        sicht();
        var a = pfad(liesPfad(p1, l1)), b = pfad(liesPfad(p2, l2));
        if (a.fehler) return a.fehler;
        if (b.fehler) return b.fehler;
        if (a.verz || b.verz) return E.INVAL;
        var d = dateien.get(a.name);
        if (!d) return E.NOENT;
        var alt = dateien.get(b.name);
        if (alt && alt !== d) belegt -= alt.groesse;
        dateien.delete(a.name);
        dateien.set(b.name, d);
        return E.SUCCESS;
      },
      path_create_directory: function () { return E.NOTSUP; },
      path_remove_directory: function (dirfd, pPfad, lPfad) {
        sicht();
        var r = pfad(liesPfad(pPfad, lPfad));
        if (r.fehler) return r.fehler;
        if (r.verz) return E.INVAL;
        return dateien.has(r.name) ? E.NOTDIR : E.NOENT;
      },
      path_link: function () { return E.NOTSUP; },
      path_symlink: function () { return E.NOTSUP; },
      path_readlink: function () { return E.INVAL; },
    };

    // Importobjekt genau nach den Importen des Moduls
    var importe = {};
    WebAssembly.Module.imports(modul).forEach(function (i) {
      if (i.module !== 'wasi_snapshot_preview1' || i.kind !== 'function') throw new Error('datcom_lauf: nicht unterstützter Import ' + i.module + '.' + i.name);
      importe[i.module] = importe[i.module] || {};
      importe[i.module][i.name] = wasi[i.name] || function () { return E.NOSYS; };
    });

    function ausfuehren(instanz) {
      speicher = instanz.exports.memory;
      var exitCode = 0, trap = null, timedOut = false, outputLimit = false;
      var t0 = jetzt();
      if (timeoutMs) frist = t0 + timeoutMs;
      try {
        instanz.exports._start();
      } catch (e) {
        if (e instanceof WasiEnde) exitCode = e.code;
        else if (e instanceof WasiZeitlimit) { exitCode = 124; timedOut = true; }
        else if (e instanceof WasiPlatzlimit) { exitCode = 153; outputLimit = true; }
        else { exitCode = 134; trap = String((e && e.message) || e); }
      }
      var ms = jetzt() - t0;
      var files = {};
      dateien.forEach(function (d, n) { files[n] = d.daten.slice(0, d.groesse); });
      function zusammen(teile) {
        var n = 0, i;
        for (i = 0; i < teile.length; i++) n += teile[i].length;
        var b = new Uint8Array(n), p = 0;
        for (i = 0; i < teile.length; i++) { b.set(teile[i], p); p += teile[i].length; }
        return bytesZuText(b);
      }
      return {
        out: files['datcom.out'] ? bytesZuText(files['datcom.out']) : '',
        stdout: zusammen(fds.get(1) ? fds.get(1).teile || [] : []),
        stderr: zusammen(fds.get(2) ? fds.get(2).teile || [] : []),
        exitCode: exitCode, files: files, ms: ms, trap: trap, timedOut: timedOut, outputLimit: outputLimit,
      };
    }
    return { importe: importe, ausfuehren: ausfuehren };
  }

  function datcomRun(modul, deckText, optionen) {
    var lauf = vorbereiten(modul, deckText, optionen);
    return lauf.ausfuehren(new WebAssembly.Instance(modul, lauf.importe));
  }
  function datcomRunAsync(modul, deckText, optionen) {
    var lauf;
    try { lauf = vorbereiten(modul, deckText, optionen); } catch (e) { return Promise.reject(e); }
    return WebAssembly.instantiate(modul, lauf.importe).then(function (inst) { return lauf.ausfuehren(inst); });
  }
  return { datcomRun: datcomRun, datcomRunAsync: datcomRunAsync, bytesZuText: bytesZuText, textZuBytes: textZuBytes };
})();

function datcomRun(wasmModule, deckText, options) { return DatcomLauf.datcomRun(wasmModule, deckText, options); }
function datcomRunAsync(wasmModule, deckText, options) { return DatcomLauf.datcomRunAsync(wasmModule, deckText, options); }

