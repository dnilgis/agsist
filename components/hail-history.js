/* components/hail-history.js: every hail report on file near one spot, at 1, 5 and 10 miles.
 *
 * The hail map's spot panel hands it the files it already reads and it answers in plain words:
 *   - NOAA NCEI Storm Events (data/hail/ncei/tiles, 1-degree tiles), the long record;
 *   - NOAA SPC storm reports (data/hail/events-YYYY.json), the checked recent years;
 *   - NWS local storm reports from the daily feed (data/hail/recent.json), only for days after
 *     the checked files end, marked preliminary.
 * Radar estimates (MESH) stay in the panel's own radar check: an estimate is never counted
 * as a report. Reports are where someone saw hail and called it in, so a quiet record is not
 * proof that no hail fell.
 *
 *   H.collect(src, lat, lon, maxMi)  -> [{date, size, mi, src, approx, pre}] newest first
 *   H.rings(list, [1, 5, 10])        -> [{mi, n, days, largest}]
 *   H.coverage(src)                  -> {first, through, gaps, spans}
 *   H.sentence(ring, cov)            -> "12 hail reports within 5 miles on file since 1955; largest 2.0 in on Jun 14, 2023."
 *   H.html(state)                    -> the box's inner HTML
 */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MAX_IN = 8;   // the US record stone (Vivian, SD, 2010); a bigger size is a bad entry: kept, size unknown
  var SRC = {
    ncei: 'NCEI Storm Events',
    spc: 'SPC storm report',
    lsr: 'NWS report, preliminary'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function miles(a, b, c, d) {
    var R = 3958.8, p = Math.PI / 180, x = (c - a) * p, y = (d - b) * p,
      s = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * p) * Math.cos(c * p) * Math.sin(y / 2) * Math.sin(y / 2);
    return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  }
  function size(v) { v = +v; return isFinite(v) && v > 0 && v <= MAX_IN ? v : null; }
  function iso(s) { s = String(s || '').replace(/\//g, '-'); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
    return m ? MON[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : String(d || '');
  }
  function fmtSize(v) { return v == null ? '' : v.toFixed(2).replace(/0$/, '') + ' in'; }
  function fmtMi(v) { return (v < 10 ? v.toFixed(1) : String(Math.round(v))) + ' mi'; }

  /* The 1-degree NCEI tiles a circle of maxMi miles can touch. */
  function tileKeys(lat, lon, maxMi) {
    var r = (maxMi || 10) / 69, cl = Math.cos(lat * Math.PI / 180) || 1e-6, keys = {};
    [[0, 0], [r, 0], [-r, 0], [0, r / cl], [0, -r / cl], [r, r / cl], [r, -r / cl], [-r, r / cl], [-r, -r / cl]].forEach(function (d) {
      keys[Math.floor(lat + d[0]) + '_' + Math.floor(lon + d[1])] = 1;
    });
    return Object.keys(keys);
  }

  /* src: {ncei: [tile, ...], nceiCutoff: 2020, spc: [{year, ev}], spcThrough: 'YYYY-MM-DD', recent: {reports}} */
  function collect(src, lat, lon, maxMi) {
    src = src || {}; maxMi = maxMi || 10;
    var out = [], cut = +src.nceiCutoff || 0, spcYears = {};
    (src.spc || []).forEach(function (f) { if (f && f.year) spcYears[+f.year] = 1; });
    (src.ncei || []).forEach(function (t) {
      ((t && t.e) || []).forEach(function (e) {
        if (!e || e.length < 4) return;
        var d = String(e[0]), y = +d.slice(0, 4);
        if (d.length !== 8 || (cut && y > cut) || spcYears[y]) return;   // the two records never overlap
        var la = e[2] / 10000, lo = e[3] / 10000, mi = miles(lat, lon, la, lo);
        if (mi > maxMi) return;
        out.push({ date: d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8), size: size(e[1] / 100), mi: mi, src: 'ncei', approx: e[4] === 'c', pre: false });
      });
    });
    (src.spc || []).forEach(function (f) {
      if (!f || !f.year) return;
      (f.ev || []).forEach(function (e) {
        if (!e || e.length < 4) return;
        var mi = miles(lat, lon, +e[0], +e[1]);
        if (mi > maxMi) return;
        var date = iso(f.year + '-' + String(e[3]).replace(/\//g, '-'));
        if (!date) return;
        out.push({ date: date, size: size(e[2]), mi: mi, src: 'spc', approx: false, pre: false });
      });
    });
    var after = iso(src.spcThrough);
    if (after) {
      ((src.recent && src.recent.reports) || []).forEach(function (r) {
        var date = iso(r && r.date);
        if (!date || date <= after || typeof r.lat !== 'number' || typeof r.lon !== 'number') return;
        var mi = miles(lat, lon, r.lat, r.lon);
        if (mi > maxMi) return;
        out.push({ date: date, size: size(r.mag), mi: mi, src: 'lsr', approx: false, pre: true });
      });
    }
    out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : a.mi - b.mi; });
    return out;
  }

  /* The largest measured stone, the earlier date on a tie (the first time that size came). */
  function largest(list) {
    var best = null;
    list.forEach(function (e) {
      if (e.size == null) return;
      if (!best || e.size > best.size || (e.size === best.size && e.date < best.date)) best = e;
    });
    return best;
  }
  function rings(list, radii) {
    return (radii || [1, 5, 10]).map(function (mi) {
      var inR = list.filter(function (e) { return e.mi <= mi; }), days = {};
      inR.forEach(function (e) { days[e.date] = 1; });
      return { mi: mi, n: inR.length, days: Object.keys(days).length, largest: largest(inR), list: inR };
    });
  }

  /* What years are on file: the NCEI years, the SPC years (through the checked file's day), the
     preliminary days after it, and every whole year in neither. */
  function coverage(src) {
    src = src || {};
    var years = {}, first = null, spcYears = (src.spc || []).map(function (f) { return +f.year; }).filter(isFinite).sort();
    var n0 = src.nceiFirst ? +src.nceiFirst : null, n1 = src.nceiCutoff ? +src.nceiCutoff : null;
    if (n0 && n1) for (var y = n0; y <= n1; y++) years[y] = 1;
    spcYears.forEach(function (y) { years[y] = 1; });
    var all = Object.keys(years).map(Number).sort(function (a, b) { return a - b; });
    if (!all.length) return { first: null, through: '', gaps: [], spans: [] };
    first = all[0];
    var last = all[all.length - 1], gaps = [];
    for (var g = first; g <= last; g++) if (!years[g]) gaps.push(g);
    var through = iso(src.spcThrough), recentThrough = iso(src.recent && src.recent.generated);
    var spans = [];
    if (n0 && n1) spans.push({ src: 'ncei', from: n0, to: String(n1) });
    if (spcYears.length) spans.push({ src: 'spc', from: spcYears[0], to: through || String(spcYears[spcYears.length - 1]) });
    if (through && recentThrough && recentThrough > through) spans.push({ src: 'lsr', from: through, to: recentThrough });
    return { first: first, through: recentThrough && recentThrough > through ? recentThrough : through, gaps: gaps, spans: spans };
  }
  function yearList(gaps) {
    if (!gaps.length) return '';
    var runs = [], s = gaps[0], p = gaps[0];
    for (var i = 1; i <= gaps.length; i++) {
      if (gaps[i] === p + 1) { p = gaps[i]; continue; }
      runs.push(s === p ? String(s) : s + ' to ' + p);
      s = p = gaps[i];
    }
    return runs.join(', ');
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  function sentence(ring, cov) {
    var since = cov && cov.first ? ' on file since ' + cov.first : ' on file';
    var gap = cov && cov.gaps && cov.gaps.length ? ' (' + yearList(cov.gaps) + ' not on file)' : '';
    var within = ' within ' + ring.mi + ' mile' + (ring.mi === 1 ? '' : 's');
    if (!ring.n) return 'No hail reports' + within + since + gap + '.';
    var big = ring.largest;
    return plural(ring.n, 'hail report') + within + since + gap + '; ' +
      (big ? 'largest ' + fmtSize(big.size) + ' on ' + fmtDate(big.date) + '.' : 'none gave a size.');
  }

  function srcLine(cov) {
    var parts = [];
    (cov.spans || []).forEach(function (s) {
      if (s.src === 'ncei') parts.push('NOAA NCEI Storm Events, ' + s.from + ' to ' + s.to);
      else if (s.src === 'spc') parts.push('NOAA SPC storm reports, ' + s.from + ' to ' + (/-/.test(s.to) ? fmtDate(s.to) : s.to));
      else parts.push('NWS local storm reports after ' + fmtDate(s.from) + ' through ' + fmtDate(s.to) + ', preliminary');
    });
    return parts.join('; ') + '.' + (cov.gaps && cov.gaps.length ? ' ' + yearList(cov.gaps) + (cov.gaps.length === 1 ? ' is' : ' are') + ' not on file.' : '');
  }

  /* Reports per decade in the chosen ring, first decade on file to the last; the latest decade is
     partial and says so. */
  function decades(ring, cov) {
    if (!cov || !cov.first || !cov.through) return [];
    var d0 = Math.floor(cov.first / 10) * 10, d1 = Math.floor(+cov.through.slice(0, 4) / 10) * 10, out = [];
    for (var d = d0; d <= d1; d += 10) out.push({ dec: d, n: 0 });
    ring.list.forEach(function (e) { var i = (Math.floor(+e.date.slice(0, 4) / 10) * 10 - d0) / 10; if (out[i]) out[i].n++; });
    return out;
  }
  function decadeStrip(ring, cov) {
    var ds = decades(ring, cov);
    if (ds.length < 2 || !ring.n) return '';
    var peak = Math.max.apply(null, ds.map(function (d) { return d.n; })) || 1, last = ds[ds.length - 1].dec;
    var gaps = (cov.gaps || []).filter(function (g) { return g >= last; });
    return '<div class="hh-dec" role="img" aria-label="Reports per decade within ' + ring.mi + ' mi: ' +
      ds.map(function (d) { return d.dec + 's ' + d.n; }).join(', ') + '">' +
      ds.map(function (d) { return '<span style="height:' + (d.n ? Math.max(8, Math.round(d.n / peak * 100)) : 0) + '%" title="' + d.dec + 's: ' + d.n + '"></span>'; }).join('') +
      '</div><div class="hh-dec-l"><span>' + ds[0].dec + 's</span><span>' + last + 's</span></div>';
  }
  function decadeCap(ring, cov) {
    var ds = decades(ring, cov);
    if (ds.length < 2 || !ring.n) return '';
    var last = ds[ds.length - 1].dec, gaps = (cov.gaps || []).filter(function (g) { return g >= last; });
    return '<p class="hh-dec-c">Reports per decade within ' + ring.mi + ' mi (' + last + 's so far' + (gaps.length ? ', ' + yearList(gaps) + ' not on file' : '') + ')</p>';
  }

  var SHOW = 10;
  /* st: {list, cov, ring (1|5|10), all (bool), label} */
  function html(st) {
    var rs = rings(st.list, [1, 5, 10]), cur = rs.filter(function (r) { return r.mi === st.ring; })[0] || rs[2];
    var five = rs[1];
    var tiles = rs.map(function (r) {
      var b = r.largest;
      return '<button type="button" class="hh-ring" data-hh-ring="' + r.mi + '" aria-pressed="' + (r === cur) + '">' +
        '<span class="hh-ring-mi">Within ' + r.mi + ' mi</span>' +
        '<span class="hh-ring-n">' + r.n + ' <small>report' + (r.n === 1 ? '' : 's') + '</small></span>' +
        '<span class="hh-ring-b">' + (r.n ? (b ? 'largest ' + esc(fmtSize(b.size)) + ', ' + esc(fmtDate(b.date)) : 'no size given') : 'none on file') + '</span></button>';
    }).join('');
    var rows = cur.list.slice(0, st.all ? cur.list.length : SHOW).map(function (e) {
      return '<tr><td>' + esc(fmtDate(e.date)) + '<span class="hh-src-s">' + esc(SRC[e.src]) + '</span></td><td class="num">' + (e.size != null ? esc(fmtSize(e.size)) : 'no size') + '</td>' +
        '<td class="num">' + esc(fmtMi(e.mi)) + (e.approx ? ' <span class="hh-approx">county-level spot</span>' : '') + '</td>' +
        '<td class="hh-src">' + esc(SRC[e.src]) + '</td></tr>';
    }).join('');
    var table = cur.n
      ? '<div class="hh-tablewrap"><table class="hh-table"><caption>Every report on file within ' + cur.mi + ' mi, newest first</caption>' +
        '<thead><tr><th scope="col">Date</th><th scope="col" class="num">Size</th><th scope="col" class="num">Distance</th><th scope="col" class="hh-src-h">Source</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>' +
        (cur.n > SHOW && !st.all ? '<button type="button" class="hh-more" data-hh-all="1">Show all ' + cur.n + ' reports</button>' : '')
      : '<p class="hh-none">No report on file within ' + cur.mi + ' mi. None were reported, which is not proof that no hail fell.</p>';
    return '<h3 class="hh-h">Every hail report on file near this spot</h3>' +
      '<p class="hh-sum" data-hh-sum>' + esc(sentence(five, st.cov)) + '</p>' +
      '<div class="hh-rings" role="group" aria-label="Distance">' + tiles + '</div>' +
      decadeCap(cur, st.cov) + decadeStrip(cur, st.cov) +
      table +
      '<p class="hh-note">Reports are where someone saw hail and called it in, so they cover towns and roads better than open fields: a quiet record is not proof that no hail fell. Distances run from the spot to each report. Radar estimates are not counted here; use the radar check below.</p>' +
      '<p class="hh-srcline">Sources: ' + esc(srcLine(st.cov)) + '</p>';
  }

  /* A typed place, for the site's own place lookup (components/places.js): a ZIP anywhere in it
     (the last one, so a house number never wins), a "lat, lon" pair, else the town and the state
     from the last two comma parts ("123 Main St, Chetek, WI" -> Chetek, WI). */
  var ST = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN',
    'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV',
    'WI', 'WY', 'PR'];
  function parse(text, states) {
    var t = String(text == null ? '' : text).trim();
    if (!t) return { kind: 'empty' };
    var pt = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(t);
    if (pt && Math.abs(+pt[1]) <= 90 && Math.abs(+pt[2]) <= 180 && /\./.test(t)) return { kind: 'point', lat: +pt[1], lon: +pt[2] };
    var zips = t.match(/\b\d{5}(?=(?:-\d{4})?\b)/g);
    if (zips && (zips.length > 1 || /^\d{5}(-\d{4})?$/.test(t) || /,/.test(t) || /[A-Za-z]{2}\s+\d{5}/.test(t))) return { kind: 'zip', zip: zips[zips.length - 1] };
    var parts = t.split(',').map(function (s) { return s.trim(); }).filter(Boolean), st = '';
    var names = states || {};
    function stateOf(s) {
      var u = s.toUpperCase().replace(/\./g, '').replace(/\s+\d{5}(-\d{4})?$/, '').trim();
      if (ST.indexOf(u) >= 0) return u;
      for (var k in names) if (names.hasOwnProperty(k) && String(names[k]).toUpperCase() === u) return k;
      return '';
    }
    if (parts.length > 1 && (st = stateOf(parts[parts.length - 1]))) parts.pop();
    else if (parts.length === 1) {
      var m = /^(.*\S)\s+([A-Za-z]{2})$/.exec(parts[0]);
      if (m && stateOf(m[2])) { parts = [m[1]]; st = stateOf(m[2]); }
    }
    var town = parts.length ? parts[parts.length - 1] : '';
    if (!town) return { kind: 'empty' };
    return { kind: 'town', name: town, st: st, street: parts.length > 1 };
  }

  var api = { collect: collect, rings: rings, coverage: coverage, sentence: sentence, srcLine: srcLine, html: html, parse: parse,
    tileKeys: tileKeys, fmtDate: fmtDate, fmtSize: fmtSize, SRC: SRC };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AGSIST_HAIL_HISTORY = api;
})(typeof window !== 'undefined' ? window : this);
