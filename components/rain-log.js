/* rain-log.js: the rain log on /rain-log (Dec 3, 2026).

   WHY. A farmer's own gauge is the number he trusts. Paid apps charge about $20 a year to keep those readings and
   add them up. This page keeps them free, in this browser, for one or more named gauges, and sets each gauge's
   month and year totals beside the county's figures for the same days.

   WHAT IT SHOWS, AND FROM WHAT
   - Your gauge: the readings typed here. A reading counts on the day it is entered for; a day after the log starts
     with no reading counts as no rain (that is how a paper log is kept). The log starts on the gauge's "Logging
     since" day, else on its first reading of that year.
   - The county's station: the NOAA co-op or CoCoRaHS gauge the county rain page uses (data/rain/<st>.json station,
     its days in data/rain/daily/<st>.json, packed by scripts/county_rain.py pack_days). A county with no usable
     gauge uses the nearest county that has one (the "none" list) and says so. Same days only: from the log's
     start to the station's latest reported day. A day with no report of its own (M, or part of a multi-day
     reading that runs past the window) is counted and named, and then no difference is shown.
   - The county-wide estimate: PRISM averaged over the county (data/rain/context/<st>.json grid.total), Jan 1 to
     the file's day. It exists only as that one total, so a difference is shown only when the log covers Jan 1 to
     that day; otherwise the figure is shown with its own dates and no difference.
   - Nothing is guessed: no file, no figure, and a plain line that says it could not be read.

   STORAGE. localStorage agsist-rain-log: {"v":1,"g":[{"id","name","fips"?,"since"?}],"r":{"<id>":{"YYYY-MM-DD":in}}}.
   Every read and write sits in try/catch. With storage off the log works for the visit and says so; a CSV keeps it.
   Readings typed in the My fields tab of /rain (agsist-fields + agsist-field-gauge) can be brought in once.
   Nothing here sends a reading anywhere: the page fetches only the site's own rain files for a gauge's state.

   window.AgRainLog (node: module.exports, test/rain-log.test.mjs). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object' && typeof root.document !== 'undefined') {
    root.AgRainLog = api;
    var run = function () { try { api.boot(root); } catch (e) { if (root.console) root.console.error(e); } };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', run); else run();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'agsist-rain-log';
  var MAXG = 20;            // gauges
  var MAXR = 4000;          // readings per gauge (about ten years of every day)
  var MAXIN = 30;           // inches in one reading
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var ST = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
    DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
    KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
    MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
    NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
    OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
    TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia',
    WI: 'Wisconsin', WY: 'Wyoming' };
  var FIPS2 = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '12': 'FL',
    '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME',
    '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH',
    '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI',
    '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI',
    '56': 'WY' };

  /* ---------- dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function okDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
    var d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    return iso(d) === s && +s.slice(0, 4) >= 1900;
  }
  function addDays(s, n) { var d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n); return iso(d); }
  function dayIndex(s, year) {   // days since Jan 1 of year (DST-safe: UTC dates)
    return Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - Date.UTC(year, 0, 1)) / 864e5);
  }
  function monthEnd(y, m) { return iso(new Date(y, m + 1, 0)); }   // m 0-11
  function dShort(s) { return MON[+s.slice(5, 7) - 1] + ' ' + (+s.slice(8, 10)); }
  function dLong(s) { return dShort(s) + ', ' + s.slice(0, 4); }
  function minS(a, b) { return a < b ? a : b; }
  function maxS(a, b) { return a > b ? a : b; }
  /* a date as typed or as a spreadsheet saves it: 2026-05-03, 2026/5/3, 5/3/2026, 05/03/26 */
  function readDate(s) {
    s = String(s == null ? '' : s).trim();
    var m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[ T].*)?$/), out;
    if (m) out = m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) out = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad(+m[1]) + '-' + pad(+m[2]);
    return out && okDate(out) ? out : null;
  }

  /* ---------- numbers ---------- */
  function hund(v) { return Math.round(v * 100); }
  function inch(h) { return (h / 100).toFixed(2); }
  function diffText(h) { return h === 0 ? '0.00' : (h > 0 ? '+' : '−') + inch(Math.abs(h)); }
  function readInches(v) {
    var s = String(v == null ? '' : v).trim().replace(/\s*(in|inches|")\.?$/i, '');
    if (!/^\d*\.?\d+$/.test(s)) return null;
    var n = +s;
    return isFinite(n) && n >= 0 && n <= MAXIN ? Math.round(n * 100) / 100 : null;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cleanName(s) { return String(s == null ? '' : s).replace(/^'/, '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }

  /* ---------- the stored log ---------- */
  function empty() { return { v: 1, g: [], r: {} }; }
  function parseStore(raw) {
    var o, out = empty(), seen = {};
    try { o = JSON.parse(raw || 'null'); } catch (e) { return out; }
    if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.g)) return out;
    o.g.forEach(function (g) {
      if (!g || typeof g !== 'object' || out.g.length >= MAXG) return;
      var id = String(g.id || ''), name = cleanName(g.name);
      if (!/^g[0-9a-z]{1,16}$/.test(id) || seen[id] || !name) return;
      seen[id] = 1;
      var x = { id: id, name: name };
      if (typeof g.fips === 'string' && /^\d{5}$/.test(g.fips) && FIPS2[g.fips.slice(0, 2)]) x.fips = g.fips;
      if (okDate(g.since)) x.since = g.since;
      out.g.push(x);
      var rr = o.r && o.r[id], n = 0;
      out.r[id] = {};
      if (rr && typeof rr === 'object') Object.keys(rr).sort().forEach(function (d) {
        var v = rr[d];
        if (n < MAXR && okDate(d) && typeof v === 'number' && v >= 0 && v <= MAXIN) { out.r[id][d] = Math.round(v * 100) / 100; n++; }
      });
    });
    return out;
  }
  function clone(s) { return JSON.parse(JSON.stringify(s)); }
  function newId(store) {
    var i = store.g.length + 1, id;
    do { id = 'g' + (Date.now() % 1e8).toString(36) + i.toString(36); i++; } while (store.g.some(function (g) { return g.id === id; }));
    return id;
  }
  function findGauge(store, id) { for (var i = 0; i < store.g.length; i++) if (store.g[i].id === id) return store.g[i]; return null; }
  function byName(store, name) {
    var k = cleanName(name).toLowerCase();
    for (var i = 0; i < store.g.length; i++) if (store.g[i].name.toLowerCase() === k) return store.g[i];
    return null;
  }
  function addGauge(store, name, fips, since) {
    var out = clone(store), nm = cleanName(name);
    if (!nm) throw new Error('Give the gauge a name, like North 80.');
    if (out.g.length >= MAXG) throw new Error('The log holds ' + MAXG + ' gauges. Remove one to add another.');
    if (byName(out, nm)) throw new Error('A gauge is already called ' + nm + '.');
    var g = { id: newId(out), name: nm };
    if (fips && /^\d{5}$/.test(fips) && FIPS2[fips.slice(0, 2)]) g.fips = fips;
    if (since && okDate(since)) g.since = since;
    out.g.push(g);
    out.r[g.id] = {};
    return { store: out, id: g.id };
  }
  function editGauge(store, id, name, fips, since) {
    var out = clone(store), g = findGauge(out, id), nm = cleanName(name), other = byName(out, nm);
    if (!g) throw new Error('That gauge is no longer in the log.');
    if (!nm) throw new Error('Give the gauge a name, like North 80.');
    if (other && other.id !== id) throw new Error('A gauge is already called ' + nm + '.');
    g.name = nm;
    if (fips && /^\d{5}$/.test(fips) && FIPS2[fips.slice(0, 2)]) g.fips = fips; else delete g.fips;
    if (since && okDate(since)) g.since = since; else delete g.since;
    return out;
  }
  function removeGauge(store, id) {
    var out = clone(store);
    out.g = out.g.filter(function (g) { return g.id !== id; });
    delete out.r[id];
    return out;
  }
  /* one reading; v '' or null removes that day */
  function putReading(store, id, date, v, today) {
    var out = clone(store);
    if (!findGauge(out, id)) throw new Error('Pick a gauge first.');
    if (!okDate(date) || date > today) throw new Error('Pick the day you read the gauge (today or earlier).');
    out.r[id] = out.r[id] || {};
    if (v == null || v === '') { delete out.r[id][date]; return out; }
    var n = readInches(v);
    if (n == null) throw new Error('Enter the reading in inches, like 0.45 (0 to ' + MAXIN + ').');
    if (!(date in out.r[id]) && Object.keys(out.r[id]).length >= MAXR) throw new Error('This gauge holds ' + MAXR + ' readings. Save a CSV and start a new gauge.');
    out.r[id][date] = n;
    return out;
  }

  /* ---------- the gauge's own totals ---------- */
  /* the day the log starts in `year`: "Logging since" (or Jan 1 when it is earlier), else the first reading that year; null without either */
  function startOf(g, readings, year) {
    var y0 = year + '-01-01', y1 = year + '-12-31', first = null;
    Object.keys(readings || {}).forEach(function (d) { if (d >= y0 && d <= y1 && (!first || d < first)) first = d; });
    var s = g && g.since && g.since <= y1 ? maxS(g.since, y0) : null;
    if (s && first) return minS(s, first);
    return s || first;
  }
  function gaugeSum(readings, from, to) {
    var h = 0, n = 0;
    Object.keys(readings || {}).forEach(function (d) { if (d >= from && d <= to) { h += hund(readings[d]); n++; } });
    return { h: h, n: n };
  }
  function years(store, now) {
    var ys = {};
    ys[now.slice(0, 4)] = 1;
    Object.keys(store.r).forEach(function (id) { Object.keys(store.r[id]).forEach(function (d) { ys[d.slice(0, 4)] = 1; }); });
    return Object.keys(ys).map(Number).sort(function (a, b) { return b - a; });
  }

  /* ---------- the station's days ---------- */
  /* packed days -> [{t: 'n'|'T'|'M'|'S'|'A', h}] (scripts/county_rain.py pack_days: hundredths, A = a multi-day total
     that holds the S days just before it) */
  function unpack(s) {
    var out = [];
    String(s || '').split(',').forEach(function (t) {
      if (!t) return;
      var k = 1, i = t.indexOf('*');
      if (i > 0) { k = +t.slice(i + 1); t = t.slice(0, i); }
      var x;
      if (t === 'M' || t === 'T' || t === 'S') x = { t: t, h: 0 };
      else if (/^\d+A$/.test(t)) x = { t: 'A', h: +t.slice(0, -1) };
      else if (/^\d+$/.test(t)) x = { t: 'n', h: +t };
      else x = { t: 'M', h: 0 };
      for (var j = 0; j < k && out.length < 400; j++) out.push(x);
    });
    return out;
  }
  /* the station over days a..b (indexes from Jan 1): {h, unrep}. A multi-day reading counts only when all of its days
     fall inside; otherwise its days inside are "no report of their own". */
  function stationSum(days, a, b) {
    var h = 0, unrep = 0, i, j, k;
    for (i = 0; i < days.length && i <= b; i++) {
      var x = days[i];
      if (x.t === 'S' || x.t === 'A') {
        j = i;
        while (j < days.length && days[j].t === 'S') j++;
        var end = j < days.length && days[j].t === 'A' ? j : j - 1;   // an S run with no A after it: no report
        var whole = end >= 0 && days[end].t === 'A' && i >= a && end <= b;
        for (k = i; k <= end; k++) if (k >= a && k <= b) { if (!whole) unrep++; }
        if (whole) h += days[end].h;
        i = end;
        continue;
      }
      if (i < a) continue;
      if (x.t === 'M') unrep++;
      else if (x.t === 'n') h += x.h;
    }
    return { h: h, unrep: unrep };
  }

  /* ---------- the comparison for one gauge and one year ----------
     D: {year, name, stName, station: {name, mi, net, ll}, viaName?, days: [...], ctx: {edate, total}|null, countyName} */
  function compare(g, readings, year, today, D) {
    var s = startOf(g, readings, year), out = { start: s, year: year };
    var yEnd = year + '-12-31', thru = minS(today, yEnd);
    if (!s || s > thru) return out;
    var mo = today.slice(0, 7);
    out.year_total = gaugeSum(readings, s, thru).h;
    out.thru = thru;
    if (mo.slice(0, 4) === String(year)) out.month = { from: maxS(s, mo + '-01'), to: today, h: gaugeSum(readings, maxS(s, mo + '-01'), today).h, m: +mo.slice(5) - 1 };
    if (!D || D.year !== year) return out;
    var y0 = year + '-01-01';
    // the station, the same days
    if (D.days && D.days.length) {
      var sEnd = addDays(y0, D.days.length - 1), to = minS(thru, sEnd);
      if (s <= to) {
        var st = stationSum(D.days, dayIndex(s, year), dayIndex(to, year)), mine = gaugeSum(readings, s, to).h;
        out.station = { from: s, to: to, mine: mine, theirs: st.h, unrep: st.unrep, diff: st.unrep ? null : mine - st.h };
        out.months = [];
        for (var m = +s.slice(5, 7) - 1; m <= +to.slice(5, 7) - 1; m++) {
          var f = maxS(s, year + '-' + pad(m + 1) + '-01'), t = minS(to, monthEnd(year, m));
          var sm = stationSum(D.days, dayIndex(f, year), dayIndex(t, year)), gm = gaugeSum(readings, f, t).h;
          out.months.push({ m: m, from: f, to: t, full: f === year + '-' + pad(m + 1) + '-01' && t === monthEnd(year, m), mine: gm, theirs: sm.h, unrep: sm.unrep, diff: sm.unrep ? null : gm - sm.h });
        }
      } else out.station = { none: 'after', sEnd: sEnd };
    }
    // the county-wide estimate: one total, Jan 1 to the file's day
    if (D.ctx && typeof D.ctx.total === 'number' && okDate(D.ctx.edate) && D.ctx.edate.slice(0, 4) === String(year)) {
      var e = { from: y0, to: D.ctx.edate, theirs: Math.round(D.ctx.total * 100) };
      if (s <= y0 && D.ctx.edate <= thru) { e.mine = gaugeSum(readings, y0, D.ctx.edate).h; e.diff = e.mine - e.theirs; }
      out.est = e;
    }
    return out;
  }

  /* ---------- CSV ---------- */
  function csvCell(s) {
    s = String(s == null ? '' : s);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;            // a spreadsheet never runs a gauge name as a formula
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(store) {
    var lines = ['date,gauge,inches,county_fips,logging_since'];
    store.g.forEach(function (g) {
      var r = store.r[g.id] || {}, ds = Object.keys(r).sort();
      if (!ds.length) lines.push(['', csvCell(g.name), '', g.fips || '', g.since || ''].join(','));
      ds.forEach(function (d) { lines.push([d, csvCell(g.name), r[d].toFixed(2), g.fips || '', g.since || ''].join(',')); });
    });
    return lines.join('\r\n') + '\r\n';
  }
  function parseCSV(text) {
    var rows = [], row = [], cell = '', q = false, i, c;
    text = String(text || '').replace(/^﻿/, '');
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
      if (rows.length > 50000) break;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  /* a CSV into the log: new gauges by name, readings added or replaced on the same day; nothing is removed */
  function importCSV(store, text, today, fallbackName) {
    var rows = parseCSV(text);
    if (!rows.length) throw new Error('That file is empty.');
    var head = rows[0].map(function (h) { return String(h).trim().toLowerCase().replace(/[^a-z_ ]/g, '').replace(/\s+/g, '_'); });
    var col = function (names) { for (var i = 0; i < head.length; i++) if (names.indexOf(head[i]) >= 0) return i; return -1; };
    var cD = col(['date', 'day']), cG = col(['gauge', 'name', 'field', 'gauge_name']), cI = col(['inches', 'rain', 'in', 'amount', 'rain_in', 'rainfall', 'reading']);
    var cF = col(['county_fips', 'fips']), cS = col(['logging_since', 'since']);
    if (cD < 0 || cI < 0) throw new Error('The first row needs a date column and an inches column (and a gauge column for more than one gauge).');
    var out = clone(store), added = 0, replaced = 0, same = 0, skipped = [], made = [], full = false;
    for (var n = 1; n < rows.length; n++) {
      var r = rows[n], name = cleanName(cG >= 0 ? r[cG] : '') || cleanName(fallbackName) || 'My gauge';
      var g = byName(out, name);
      var fips = cF >= 0 ? String(r[cF] || '').trim() : '', since = cS >= 0 ? readDate(r[cS]) : null;
      if (fips && /^\d{4}$/.test(fips)) fips = '0' + fips;           // a spreadsheet drops the leading zero
      if (!g) {
        if (out.g.length >= MAXG) { full = true; skipped.push(n + 1); continue; }
        var a = addGauge(out, name, fips, since); out = a.store; g = findGauge(out, a.id); made.push(name);
      } else {
        if (fips && /^\d{5}$/.test(fips) && !g.fips && FIPS2[fips.slice(0, 2)]) g.fips = fips;
        if (since && !g.since) g.since = since;
      }
      var dRaw = String(r[cD] == null ? '' : r[cD]).trim(), iRaw = String(r[cI] == null ? '' : r[cI]).trim();
      if (!dRaw && !iRaw) continue;                                   // a gauge row with no readings
      var d = readDate(dRaw), v = readInches(iRaw);
      if (!d || d > today || v == null) { skipped.push(n + 1); continue; }
      var rr = out.r[g.id] = out.r[g.id] || {};
      if (d in rr) { if (rr[d] === v) same++; else { rr[d] = v; replaced++; } }
      else if (Object.keys(rr).length >= MAXR) { skipped.push(n + 1); continue; }
      else { rr[d] = v; added++; }
    }
    return { store: out, added: added, replaced: replaced, same: same, skipped: skipped, made: made, full: full };
  }
  function importLine(res) {
    var bits = [];
    bits.push(res.added + ' reading' + (res.added === 1 ? '' : 's') + ' added');
    if (res.replaced) bits.push(res.replaced + ' replaced (the file’s number for that day)');
    if (res.same) bits.push(res.same + ' already here');
    var s = bits.join(', ') + '.';
    if (res.made.length) s += ' New gauge' + (res.made.length === 1 ? '' : 's') + ': ' + res.made.join(', ') + '.';
    if (res.skipped.length) s += ' ' + res.skipped.length + ' row' + (res.skipped.length === 1 ? '' : 's') + ' skipped (row ' + res.skipped.slice(0, 5).join(', ') + (res.skipped.length > 5 ? ' and more' : '') + (res.full ? '; the log holds ' + MAXG + ' gauges' : '; a date, today or earlier, and inches from 0 to ' + MAXIN) + ').';
    return s;
  }

  /* ---------- readings typed in the My fields tab of /rain ---------- */
  function fieldReadings(fieldsRaw, gaugeRaw) {
    var fs, gs, out = [];
    try { fs = JSON.parse(fieldsRaw || '[]'); } catch (e) { fs = []; }
    try { gs = JSON.parse(gaugeRaw || '{}'); } catch (e) { gs = {}; }
    if (!Array.isArray(fs) || !gs || typeof gs !== 'object') return out;
    fs.forEach(function (f) {
      if (!f || !isFinite(+f.lat) || !isFinite(+f.lon)) return;
      var k = (+f.lat).toFixed(4) + ',' + (+f.lon).toFixed(4), r = gs[k], rr = {};
      if (!r || typeof r !== 'object') return;
      Object.keys(r).forEach(function (d) { var v = r[d]; if (okDate(d) && typeof v === 'number' && v >= 0 && v <= MAXIN) rr[d] = Math.round(v * 100) / 100; });
      if (Object.keys(rr).length) out.push({ name: cleanName(f.name) || 'Field', r: rr });
    });
    return out;
  }
  function fieldsToBring(store, fr) {
    return fr.filter(function (f) {
      var g = byName(store, f.name);
      if (!g) return true;
      var have = store.r[g.id] || {};
      return Object.keys(f.r).some(function (d) { return !(d in have); });
    });
  }
  function bringField(store, f) {
    var out = clone(store), g = byName(out, f.name), n = 0;
    if (!g) { var a = addGauge(out, f.name); out = a.store; g = findGauge(out, a.id); }
    var rr = out.r[g.id];
    Object.keys(f.r).forEach(function (d) { if (!(d in rr) && Object.keys(rr).length < MAXR) { rr[d] = f.r[d]; n++; } });
    return { store: out, n: n, id: g.id };
  }

  /* ---------- the Rain Print link ---------- */
  function printHref(year, place, ll) {
    var q = [];
    if (place) q.push('place=' + encodeURIComponent(place).replace(/%20/g, '+'));
    q.push('year=' + year);
    if (ll && isFinite(ll[0]) && isFinite(ll[1])) q.push('ll=' + encodeURIComponent((+ll[1]).toFixed(4) + ',' + (+ll[0]).toFixed(4)));
    q.push('src=rain-log');
    return '/rain-print?' + q.join('&');
  }

  /* ---------- the county files of one state ---------- */
  /* {main: data/rain/<st>.json, daily: data/rain/daily/<st>.json, ctx: data/rain/context/<st>.json} -> D for compare */
  function countyData(files, fips) {
    var m = files.main, dl = files.daily, cx = files.ctx;
    if (!m || !m.counties) return null;
    var own = m.counties[fips], none = m.none && m.none[fips], use = fips, via = null;
    if (!own && none && none.near && m.counties[none.near]) { use = none.near; via = none.near_name || m.counties[none.near].name; }
    var c = m.counties[use];
    var name = (own && own.name) || (none && none.name) || null;
    if (!name) return null;
    var D = { year: +m.year, countyName: name, fips: fips, st: m.state || FIPS2[fips.slice(0, 2)] };
    if (c && c.station && dl && +dl.year === +m.year && dl.counties && dl.counties[use] && dl.counties[use].p) {
      D.station = { name: c.station.name, mi: c.station.mi, net: c.station.net, ll: c.station.ll };
      D.days = unpack(dl.counties[use].p);
      if (via) D.via = via;
    }
    var g = cx && +cx.year === +m.year && cx.counties && cx.counties[fips] && cx.counties[fips].grid;
    if (g && typeof g.total === 'number') D.ctx = { total: g.total, edate: cx.edate };
    return D;
  }
  function countyList(main) {
    var out = [];
    ['counties', 'none'].forEach(function (k) {
      var o = (main && main[k]) || {};
      Object.keys(o).forEach(function (f) { if (/^\d{5}$/.test(f) && o[f] && o[f].name) out.push([f, o[f].name]); });
    });
    return out.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0; });
  }

  /* the reader's own readings, saved as a file (test/no-data-downloads.test.mjs USER_OWN: only this block may build
     a file; it holds the gauges and readings the reader typed, never a county, station or PRISM figure) */
  function saveOwnReadings(w, d, store, day) {
    var blob = new w.Blob([toCSV(store)], { type: 'text/csv' }), a = d.createElement('a');
    a.href = w.URL.createObjectURL(blob); a.download = 'rain-log-' + day + '.csv';
    d.body.appendChild(a); a.click(); a.remove();
    w.setTimeout(function () { w.URL.revokeObjectURL(a.href); }, 4000);
  }

  /* ---------- the page ---------- */
  function boot(w) {
    var d = w.document, app = d.getElementById('rl-app');
    if (!app) return;
    var $ = function (id) { return d.getElementById(id); };
    var S = { store: empty(), mem: false, sel: null, year: null, files: {}, msg: '', armed: null };
    var today = function () { return iso(new Date()); };
    // storage: try it once; if it fails, the log works for this visit only
    try {
      var t = '__rl_' + Date.now();
      w.localStorage.setItem(t, '1'); w.localStorage.removeItem(t);
      S.store = parseStore(w.localStorage.getItem(KEY));
    } catch (e) { S.mem = true; }
    function save() {
      if (S.mem) return;
      try { w.localStorage.setItem(KEY, JSON.stringify(S.store)); } catch (e) { S.mem = true; }
    }
    var params = {};
    try { (w.location.search || '').replace(/^\?/, '').split('&').forEach(function (p) { var i = p.indexOf('='); if (i > 0) params[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1).replace(/\+/g, ' ')); }); } catch (e) {}
    var askFips = /^\d{5}$/.test(params.fips || '') && FIPS2[params.fips.slice(0, 2)] ? params.fips : null;
    if (S.store.g.length) S.sel = S.store.g[0].id;
    if (askFips) S.store.g.some(function (g) { if (g.fips === askFips) { S.sel = g.id; return true; } return false; });

    function files(st) {
      if (!S.files[st]) {
        var lo = st.toLowerCase(), get = function (p) { return w.fetch(p).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }); };
        S.files[st] = Promise.all([get('/data/rain/' + lo + '.json'), get('/data/rain/daily/' + lo + '.json').catch(function () { return null; }),
          get('/data/rain/context/' + lo + '.json').catch(function () { return null; })])
          .then(function (x) { return { main: x[0], daily: x[1], ctx: x[2] }; });
        S.files[st].catch(function () { delete S.files[st]; });
      }
      return S.files[st];
    }
    function stateOpts(sel) {
      return '<option value="">State</option>' + Object.keys(ST).sort(function (a, b) { return ST[a] < ST[b] ? -1 : 1; })
        .map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + ST[k] + '</option>'; }).join('');
    }
    function fillCounties(selSt, selCo, want) {
      selCo.innerHTML = '<option value="">' + (selSt.value ? 'Loading counties' : 'County (optional)') + '</option>';
      selCo.disabled = true;
      if (!selSt.value) return;
      var st = selSt.value;
      files(st).then(function (f) {
        if (selSt.value !== st) return;
        selCo.innerHTML = '<option value="">County (optional)</option>' + countyList(f.main).map(function (c) {
          return '<option value="' + c[0] + '"' + (c[0] === want ? ' selected' : '') + '>' + esc(c[1]) + '</option>'; }).join('');
        selCo.disabled = false;
      }, function () {
        if (selSt.value !== st) return;
        selCo.innerHTML = '<option value="">Could not read the county list</option>';
      });
    }

    function gaugeForm(g) {
      var st = g && g.fips ? FIPS2[g.fips.slice(0, 2)] : (!g && askFips ? FIPS2[askFips.slice(0, 2)] : '');
      return '<form class="rl-f rl-gf" id="rl-gform" data-id="' + (g ? esc(g.id) : '') + '" autocomplete="off">' +
        '<h3>' + (g ? 'Gauge settings' : 'Add a gauge') + '</h3>' +
        '<div class="rl-grid">' +
        '<div><label for="rl-gname">Name</label><input id="rl-gname" maxlength="40" placeholder="North 80" value="' + (g ? esc(g.name) : '') + '"></div>' +
        '<div><label for="rl-gst">State</label><select id="rl-gst">' + stateOpts(st) + '</select></div>' +
        '<div><label for="rl-gco">County</label><select id="rl-gco" disabled><option value="">County (optional)</option></select><small>For the station and county figures beside your gauge.</small></div>' +
        '<div><label for="rl-gsince">Logging since (optional)</label><input id="rl-gsince" type="date" value="' + (g && g.since ? g.since : '') + '"><small>Days after this with no reading count as no rain.</small></div>' +
        '</div><p class="rl-row"><button type="submit" class="rl-go">' + (g ? 'Save settings' : 'Add this gauge') + '</button>' +
        (g ? ' <button type="button" id="rl-gdel" class="rl-del">' + (S.armed === 'g' + g.id ? 'Tap again to remove ' + esc(g.name) + ' and its readings' : 'Remove this gauge') + '</button>' : '') +
        (g || S.store.g.length ? ' <button type="button" id="rl-gcancel">Cancel</button>' : '') + '</p></form>';
    }

    function readingsList(g, year) {
      var r = S.store.r[g.id] || {}, ds = Object.keys(r).filter(function (x) { return x.slice(0, 4) === String(year); }).sort().reverse();
      if (!ds.length) return '<p class="rl-small">No readings for ' + year + ' yet.</p>';
      return '<details class="rl-list"' + (ds.length <= 8 ? ' open' : '') + '><summary>' + ds.length + ' reading' + (ds.length === 1 ? '' : 's') + ' in ' + year + '</summary><ul>' +
        ds.map(function (x) { return '<li><span>' + dShort(x) + '</span><b>' + r[x].toFixed(2) + ' in</b><button type="button" data-del="' + x + '" aria-label="Remove the reading of ' + dShort(x) + '">' + (S.armed === 'r' + x ? 'Tap again' : 'Remove') + '</button></li>'; }).join('') +
        '</ul></details>';
    }

    function compareHtml(g, year, D, err) {
      var r = S.store.r[g.id] || {}, td = today();
      var c = compare(g, r, year, td, D && !err ? D : null), h = '';
      if (!c.start) return '<p class="rl-need">Add a reading for ' + year + ' and the totals show here.</p>';
      h += '<div class="rl-tot">';
      if (c.month) h += '<p><span>' + MONL[c.month.m] + ' so far</span><b>' + inch(c.month.h) + ' in</b></p>';
      h += '<p><span>' + year + (c.thru === year + '-12-31' ? ', the year' : ' so far') + '</span><b>' + inch(c.year_total) + ' in</b></p></div>';
      h += '<p class="rl-small">Your gauge, ' + dShort(c.start) + ' to ' + dShort(c.thru) + '. Days with no reading count as no rain.</p>';
      if (!g.fips) return h + '<p class="rl-need">Pick this gauge’s county in its settings to see the county’s station and estimate beside it.</p>';
      if (err) return h + '<p class="rl-need">Could not read the county rain figures just now. Your readings are fine; try again later.</p>';
      if (!D) return h + '<p class="rl-need">Reading the county rain figures.</p>';
      if (D.year !== year) return h + '<p class="rl-need">The county figures cover ' + D.year + ' only.</p>';
      var stLab = D.station ? (D.station.name + ' ' + (D.station.net === 'cocorahs' ? 'volunteer gauge (CoCoRaHS)' : 'station (NOAA)')) : '';
      h += '<h3>Beside ' + esc(D.countyName) + '</h3>';
      if (D.station && D.via) h += '<p class="rl-small">No gauge in ' + esc(D.countyName) + ' has a full enough record, so this is the gauge used for ' + esc(D.via) + '.</p>';
      var rows = [];
      if (c.station && !c.station.none) {
        rows.push('<tr><th scope="row">' + esc(stLab) + '<small>' + dShort(c.station.from) + ' to ' + dShort(c.station.to) + (D.station.mi != null ? ', ' + Math.round(D.station.mi) + ' mi from the middle of the county' : '') + '</small></th>' +
          '<td class="n">' + inch(c.station.mine) + '</td><td class="n">' + inch(c.station.theirs) + '</td><td class="n">' +
          (c.station.diff == null ? '<small>' + c.station.unrep + ' day' + (c.station.unrep === 1 ? '' : 's') + ' not reported</small>' : diffText(c.station.diff)) + '</td></tr>');
      }
      if (c.est) {
        rows.push('<tr><th scope="row">County-wide estimate (PRISM)<small>' + dShort(c.est.from) + ' to ' + dShort(c.est.to) + '</small></th>' +
          '<td class="n">' + (c.est.mine == null ? '<small>not the same days</small>' : inch(c.est.mine)) + '</td><td class="n">' + inch(c.est.theirs) + '</td><td class="n">' +
          (c.est.diff == null ? '<small>none shown</small>' : diffText(c.est.diff)) + '</td></tr>');
      }
      if (rows.length) {
        h += '<div class="rl-tw"><table class="rl-t"><thead><tr><th scope="col">Same days</th><th scope="col" class="n">Your gauge, in</th><th scope="col" class="n">Theirs, in</th><th scope="col" class="n">Difference</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
        if (c.est && c.est.mine == null) h += '<p class="rl-small">The county-wide estimate is one total from Jan 1. Your log starts ' + dShort(c.start) + ', so no difference is shown.</p>';
      }
      if (c.station && c.station.none === 'after') h += '<p class="rl-small">The station has reported through ' + dShort(c.station.sEnd) + '; your log starts after that. Station reports come in a few days late.</p>';
      if (!D.station) h += '<p class="rl-small">No gauge record for this county in ' + D.year + '.</p>';
      if (c.months && c.months.length) {
        h += '<h3>Month by month, beside the ' + esc(D.station.name) + ' gauge</h3><div class="rl-tw"><table class="rl-t rl-m"><thead><tr><th scope="col">Month</th><th scope="col" class="n">Your gauge</th><th scope="col" class="n">Station</th><th scope="col" class="n">Difference</th></tr></thead><tbody>' +
          c.months.map(function (m) {
            return '<tr><th scope="row">' + MON[m.m] + (m.full ? '' : '<small>' + (+m.from.slice(8)) + ' to ' + (+m.to.slice(8)) + '</small>') + '</th><td class="n">' + inch(m.mine) + '</td><td class="n">' + inch(m.theirs) + '</td><td class="n">' +
              (m.diff == null ? '<small>' + m.unrep + ' day' + (m.unrep === 1 ? '' : 's') + ' not reported</small>' : diffText(m.diff)) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        h += '<p class="rl-small">Difference is your gauge minus the station, in inches. A day the station did not report is counted, and that row shows no difference.</p>';
      }
      return h;
    }

    function printLink(g, year, D) {
      var place = D && D.countyName ? D.countyName + ', ' + D.st : '', ll = D && D.station && D.station.ll;
      return '<div class="rl-rp"><a class="rl-rpb" href="' + esc(printHref(year, place, ll)) + '">Make a Rain Print from your year</a>' +
        '<p class="rl-small">Rain Print draws ' + year + ' day by day from the nearest weather station' + (D && D.station ? ' (here, the ' + esc(D.station.name) + ' gauge)' : '') + ', not from the readings in this log.</p></div>';
    }

    function render() {
      var td = today(), g = S.sel ? findGauge(S.store, S.sel) : null, h = '';
      if (S.mem) h += '<p class="rl-warn" id="rl-mem">This browser is not saving anything for this page (a private window or blocked site data). Readings added now last until the page closes. Save a CSV before you leave.</p>';
      var fr = [];
      try { fr = S.mem ? [] : fieldsToBring(S.store, fieldReadings(w.localStorage.getItem('agsist-fields'), w.localStorage.getItem('agsist-field-gauge'))); } catch (e) { fr = []; }
      if (fr.length) h += '<div class="rl-bring"><p>Gauge readings from the My fields tab of the rain page:</p>' + fr.map(function (f, i) {
        return '<button type="button" data-bring="' + i + '">Add ' + esc(f.name) + ' (' + Object.keys(f.r).length + ' reading' + (Object.keys(f.r).length === 1 ? '' : 's') + ')</button>'; }).join(' ') + '</div>';
      S.fr = fr;
      if (!S.store.g.length || S.mode === 'add') {
        h += gaugeForm(null);
      } else {
        h += '<div class="rl-pick"><label for="rl-sel">Gauge</label><div class="rl-row"><select id="rl-sel">' + S.store.g.map(function (x) {
          return '<option value="' + esc(x.id) + '"' + (g && x.id === g.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>' +
          '<button type="button" id="rl-add">Add a gauge</button><button type="button" id="rl-set">Settings</button></div></div>';
        if (S.mode === 'edit' && g) h += gaugeForm(g);
      }
      if (g && S.mode !== 'add') {
        var ys = years(S.store, td);
        if (!S.year || ys.indexOf(S.year) < 0) S.year = ys[0];
        h += '<form class="rl-f rl-rf" id="rl-rform" autocomplete="off"><h3>Add a reading to ' + esc(g.name) + '</h3><div class="rl-grid">' +
          '<div><label for="rl-date">Day</label><input id="rl-date" type="date" max="' + td + '" value="' + esc(S.lastDate || td) + '"></div>' +
          '<div><label for="rl-in">Inches</label><input id="rl-in" inputmode="decimal" placeholder="0.45"></div></div>' +
          '<p class="rl-row"><button type="submit" class="rl-go">Save reading</button></p></form>';
        h += '<p class="rl-msg" id="rl-msg" role="status">' + esc(S.msg) + '</p>';
        h += '<div class="rl-yr"><label for="rl-year">Year</label><select id="rl-year">' + ys.map(function (y) { return '<option' + (y === S.year ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></div>';
        h += '<div id="rl-cmp" class="rl-cmp">' + compareHtml(g, S.year, null, false) + '</div>';
        h += readingsList(g, S.year);
        h += '<div id="rl-rpw">' + printLink(g, S.year, null) + '</div>';
      } else h += '<p class="rl-msg" id="rl-msg" role="status">' + esc(S.msg) + '</p>';
      h += '<div class="rl-csv"><h3>Keep a copy</h3><p class="rl-small">A CSV file opens in any spreadsheet. Open it here on another phone or computer to carry the log over. Columns: date, gauge, inches, county_fips, logging_since.</p>' +
        '<p class="rl-row"><button type="button" id="rl-save"' + (S.store.g.length ? '' : ' disabled') + '>Save a CSV</button><label class="rl-file">Open a CSV<input type="file" id="rl-open" accept=".csv,text/csv,text/plain"></label></p></div>';
      app.innerHTML = h;
      app.setAttribute('aria-busy', 'false');
      wire(g);
      if (g && g.fips && S.mode !== 'add') {
        var st = FIPS2[g.fips.slice(0, 2)], gid = g.id, yr = S.year;
        files(st).then(function (f) {
          if (S.sel !== gid || S.year !== yr) return;
          var D = countyData(f, g.fips), el = $('rl-cmp');
          if (el) el.innerHTML = compareHtml(g, yr, D, !D);
          var rp = $('rl-rpw'); if (rp && D) rp.innerHTML = printLink(g, yr, D);
        }, function () {
          if (S.sel !== gid || S.year !== yr) return;
          var el = $('rl-cmp'); if (el) el.innerHTML = compareHtml(g, yr, null, true);
        });
      }
    }

    function say(m) { S.msg = m; var el = $('rl-msg'); if (el) el.textContent = m; }
    function set(store, m) { S.store = store; save(); S.msg = m || ''; S.armed = null; render(); }

    function wire(g) {
      var gf = $('rl-gform');
      if (gf) {
        var sst = $('rl-gst'), sco = $('rl-gco'), cur = gf.getAttribute('data-id') ? findGauge(S.store, gf.getAttribute('data-id')) : null;
        fillCounties(sst, sco, cur ? cur.fips : askFips);
        sst.addEventListener('change', function () { fillCounties(sst, sco, null); });
        gf.addEventListener('submit', function (e) {
          e.preventDefault();
          try {
            var id = gf.getAttribute('data-id');
            if (id) { var ed = editGauge(S.store, id, $('rl-gname').value, sco.value, $('rl-gsince').value); S.mode = null; set(ed, 'Settings saved.'); }
            else { var a = addGauge(S.store, $('rl-gname').value, sco.value, $('rl-gsince').value); S.sel = a.id; S.mode = null; set(a.store, 'Gauge added. Type its first reading.'); }
          } catch (er) { var m = gf.querySelector('.rl-err') || gf.appendChild(d.createElement('p')); m.className = 'rl-err'; m.setAttribute('role', 'alert'); m.textContent = er.message; }
        });
        var del = $('rl-gdel');
        if (del) del.addEventListener('click', function () {
          var id = gf.getAttribute('data-id');
          if (S.armed !== 'g' + id) { S.armed = 'g' + id; render(); return; }
          var nm = (findGauge(S.store, id) || {}).name;
          var out = removeGauge(S.store, id); S.sel = out.g.length ? out.g[0].id : null; S.mode = null; set(out, nm + ' removed.');
        });
        var cn = $('rl-gcancel');
        if (cn) cn.addEventListener('click', function () { S.mode = null; S.armed = null; render(); });
      }
      var sel = $('rl-sel');
      if (sel) sel.addEventListener('change', function () { S.sel = sel.value; S.msg = ''; S.mode = null; S.armed = null; render(); });
      var ad = $('rl-add'); if (ad) ad.addEventListener('click', function () { S.mode = 'add'; S.armed = null; render(); var n = $('rl-gname'); if (n) n.focus(); });
      var se = $('rl-set'); if (se) se.addEventListener('click', function () { S.mode = S.mode === 'edit' ? null : 'edit'; S.armed = null; render(); });
      var yr = $('rl-year'); if (yr) yr.addEventListener('change', function () { S.year = +yr.value; render(); });
      var rf = $('rl-rform');
      if (rf) rf.addEventListener('submit', function (e) {
        e.preventDefault();
        var dt = $('rl-date').value, v = $('rl-in').value;
        try {
          if (String(v).trim() === '') throw new Error('Enter the reading in inches, like 0.45. Enter 0 for a dry check.');
          var out = putReading(S.store, g.id, dt, v, today());
          S.lastDate = dt; S.year = +dt.slice(0, 4);
          set(out, 'Saved: ' + dLong(dt) + ', ' + out.r[g.id][dt].toFixed(2) + ' in' + (S.mem ? ' (for this visit only).' : '.'));
          var i = $('rl-in'); if (i) i.focus();
        } catch (er) { say(er.message); }
      });
      app.querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', function () {
          var dt = b.getAttribute('data-del');
          if (S.armed !== 'r' + dt) { S.armed = 'r' + dt; render(); return; }
          set(putReading(S.store, g.id, dt, null, today()), 'Removed the reading of ' + dLong(dt) + '.');
        });
      });
      app.querySelectorAll('[data-bring]').forEach(function (b) {
        b.addEventListener('click', function () {
          var f = S.fr[+b.getAttribute('data-bring')];
          if (!f) return;
          try { var res = bringField(S.store, f); S.sel = res.id; S.mode = null; set(res.store, res.n + ' reading' + (res.n === 1 ? '' : 's') + ' from ' + f.name + ' added.'); }
          catch (er) { say(er.message); }
        });
      });
      var sv = $('rl-save');
      if (sv) sv.addEventListener('click', function () {
        try { saveOwnReadings(w, d, S.store, today()); say('CSV saved to your downloads.'); }
        catch (er) { say('Could not save the file in this browser.'); }
      });
      var op = $('rl-open');
      if (op) op.addEventListener('change', function () {
        var f = op.files && op.files[0];
        if (!f) return;
        if (f.size > 2e6) { say('That file is too big for a rain log (over 2 MB).'); return; }
        var rd = new w.FileReader();
        rd.onload = function () {
          try {
            var res = importCSV(S.store, String(rd.result || ''), today(), g ? g.name : '');
            if (!S.sel && res.store.g.length) S.sel = res.store.g[0].id;
            S.mode = null;
            set(res.store, importLine(res));
          } catch (er) { say(er.message); }
        };
        rd.onerror = function () { say('Could not read that file.'); };
        rd.readAsText(f);
      });
    }
    render();
  }

  return { KEY: KEY, MAXG: MAXG, okDate: okDate, readDate: readDate, readInches: readInches, parseStore: parseStore,
    addGauge: addGauge, editGauge: editGauge, removeGauge: removeGauge, putReading: putReading, startOf: startOf,
    gaugeSum: gaugeSum, unpack: unpack, stationSum: stationSum, compare: compare, toCSV: toCSV, parseCSV: parseCSV,
    importCSV: importCSV, importLine: importLine, fieldReadings: fieldReadings, fieldsToBring: fieldsToBring,
    bringField: bringField, printHref: printHref, countyData: countyData, countyList: countyList, diffText: diffText, boot: boot };
});
