/* components/cb-basis-weekly.js -- "Basis history" on a cash-bids town page (Dec 14, 2026).
 *
 * The town page (scripts/build_basis_weekly.py box_html) carries only a closed
 * <details data-wk="WI" data-sn="Wisconsin" data-boards='[[board id, name, relay of?], ...]'>.
 * Nothing of the history is in the page: the first time the box is opened this fetches
 * data/basis-weekly/<ST>.json and draws, per crop (corn, soybeans):
 *   - every elevator on the page with minWeeks (4) or more weekly values: its own line;
 *   - when none has that many, the state median, labelled as the state median, never as a bid here.
 * Every elevator on the page is named: a line, or a plain reason it has none. A weekly value is the
 * basis on the last weekday of that week the board passed the broken, stale and duplicate gates,
 * dated, with its delivery month and futures contract. Where the month or the contract changes the
 * line breaks (a new reference, not only a new price). Nothing is filled in.
 * The chart is the shared kit (components/ag-chart.js), loaded on the same tap.
 */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CODES = 'FGHJKMNQUVXZ';
  /* [key, heading word, adjective, futures word]: "soybean basis", "vs Jan '27 soybeans" */
  var CROPS = [['corn', 'Corn', 'corn', 'corn'], ['soybeans', 'Soybeans', 'soybean', 'soybeans']];
  var MIN_WEEKS = 4;   /* twin of scripts/build_basis_weekly.py MIN_WEEKS; the file's minWeeks wins */
  var LINES_MAX = 5;
  var PAL = ['#d4a23f', '#5fc28a', '#6f9fc2', '#d9774f', '#a7b6bd'];
  var DASH = ['', '14 6', '7 4', '14 4 3 4', '4 3 12 3'];
  var cache = {};

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function dayText(d) { return MON[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10)); }
  function fullDay(d) { return dayText(d) + ', ' + d.slice(0, 4); }
  function basisText(c) { return c === 0 ? 'even' : (c < 0 ? '−' : '+') + String(Math.abs(c)).replace(/\.5$/, '½').replace(/\.25$/, '¼').replace(/\.75$/, '¾') + '¢'; }
  /* "ZCH27" -> "Mar '27" */
  function conText(code) { var m = /^[A-Z]+([FGHJKMNQUVXZ])(\d{2})$/.exec(code || ''); return m ? MON[CODES.indexOf(m[1])] + " '" + m[2] : ''; }
  function monText(ym) { return ym ? MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : ''; }
  /* "Dec 2026 delivery vs Mar '27 corn" (a median has no delivery month: "vs Mar '27 corn") */
  function refText(key, cropWord) {
    var p = String(key || '').split('|'), con = conText(p[0]);
    return (p[1] ? monText(p[1]) + ' delivery ' : '') + (con ? 'vs ' + con + ' ' + cropWord : '');
  }

  /* One crop's plan for the town: { lines: [{ id, name, pts }], median: pts|null, notes: [text] }.
     pts: [{ d, v, key, n }] in week order. boards: [[id, name, relayOf]] as the page lists them. */
  function plan(data, boards, crop, sn) {
    var min = +data.minWeeks || MIN_WEEKS, days = data.days || [], keys = data.keys || [], b = data.b || {}, nc = (data.nc || {})[crop] || [];
    var lines = [], notes = [], weak = [];
    boards.forEach(function (bd) {
      var id = bd[0], name = bd[1] || id, relay = bd[2];
      if (relay) { notes.push(name + ': same bids as ' + relay + ', not drawn twice.'); return; }
      var raw = (b[id] || {})[crop] || [];
      var pts = raw.map(function (p) { return { d: days[p[0]], v: p[1], key: keys[p[2]] }; });
      if (pts.length >= min) lines.push({ id: id, name: name, pts: pts });
      else if (pts.length) weak.push({ name: name, n: pts.length });
      else if (nc.indexOf(id) >= 0) notes.push(name + ': its board names no futures month for ' + crop + ', so its basis is not compared week to week.');
      else notes.push(name + ': no ' + crop + ' basis on record that passed our checks in this window.');
    });
    weak.forEach(function (w) { notes.push(w.name + ': ' + w.n + (w.n === 1 ? ' week' : ' weeks') + ' on record, fewer than ' + min + ', so no line yet.'); });
    var med = null;
    if (!lines.length) {
      var m = (data.m || {})[crop] || [];
      med = m.map(function (p) { return { d: days[p[0]], v: p[1], key: keys[p[2]], n: p[3] }; });
      if (med.length < 2) med = null;
    }
    return { lines: lines, median: med, notes: notes, sn: sn };
  }

  /* weekly points for the kit: a point whose delivery month or contract differs from the one before starts
     a new stretch (b: nothing joins it to the earlier point) */
  function kitPoints(pts) {
    return pts.map(function (p, i) {
      var q = { d: p.d, v: p.v };
      if (i && pts[i - 1].key !== p.key) q.b = new Date(Date.parse(pts[i - 1].d) + 864e5).toISOString().slice(0, 10);
      return q;
    });
  }
  /* the latest stretch on one delivery month and contract: a change is only ever counted inside it */
  function stretch(pts) { var k = pts.length - 1; while (k > 0 && pts[k - 1].key === pts[k].key) k--; return [pts[k], pts[pts.length - 1]]; }
  function since(a, z, fw) {
    return a === z ? basisText(z.v) + ' on ' + dayText(z.d) + ' (' + refText(z.key, fw) + '), the first week on that month and contract'
      : basisText(z.v) + ' on ' + dayText(z.d) + ', from ' + basisText(a.v) + ' on ' + dayText(a.d) + ', both ' + refText(z.key, fw);
  }
  function story(pl, c, town) {
    var fw = c[3], s;
    if (pl.median) {
      s = stretch(pl.median);
      return { head: pl.sn + ' median ' + c[2] + ' basis, week by week',
        take: since(s[0], s[1], fw) + '. Median of ' + s[1].n + ' elevators. This is the state median, not a bid at ' + (town || 'this town') + '.' };
    }
    if (pl.lines.length === 1) {
      var l = pl.lines[0]; s = stretch(l.pts);
      return { head: c[1] + ' basis at ' + l.name + ', week by week', take: since(s[0], s[1], fw) + '.' };
    }
    /* a range only when every line ends on the same day, delivery month and contract; else each line's own value */
    var ends = pl.lines.map(function (x) { return x.pts[x.pts.length - 1]; }), e0 = ends[0];
    var same = ends.every(function (p) { return p.d === e0.d && p.key === e0.key; });
    if (same) {
      var vs = ends.map(function (p) { return p.v; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
      return { head: c[1] + ' basis in ' + (town || 'town') + ', week by week',
        take: pl.lines.length + ' elevators on ' + dayText(e0.d) + ', ' + (lo === hi ? 'all at ' + basisText(lo) : 'from ' + basisText(lo) + ' to ' + basisText(hi)) + ', all ' + refText(e0.key, fw) + '.' };
    }
    return { head: c[1] + ' basis in ' + (town || 'town') + ', week by week',
      take: 'Latest for each elevator: ' + pl.lines.map(function (l, i) { var p = ends[i]; return l.name + ' ' + basisText(p.v) + ' on ' + dayText(p.d) + ' (' + refText(p.key, fw) + ')'; }).join('; ') + '.' };
  }
  function table(name, pts, cw, med) {
    var rows = pts.slice().reverse().map(function (p) {
      return '<tr><td>' + dayText(p.d) + '</td><td class="n">' + basisText(p.v) + '</td><td>' + esc(refText(p.key, cw)) + '</td>' + (med ? '<td class="n">' + p.n + '</td>' : '') + '</tr>';
    }).join('');
    return '<h4 class="cbw-h4">' + esc(name) + '</h4><div class="cbw-scroll"><table class="cbw-t"><thead><tr><th>Week, day read</th><th class="n">Basis</th><th>Delivery and futures</th>' +
      (med ? '<th class="n">Elevators</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function blockOf(pl, c, town, i) {
    var st = story(pl, c, town), tabs = pl.median ? table(pl.sn + ' median', pl.median, c[3], true)
      : pl.lines.map(function (l) { return table(l.name, l.pts, c[3], false); }).join('');
    return '<div class="cbw-crop" data-crop="' + i + '"><h3 class="cbw-h">' + esc(st.head) + '</h3><p class="cbw-l">' + esc(st.take) + '</p>' +
      '<div class="cbw-kit"></div><details class="cbw-more"><summary>Every week in a table</summary>' + tabs + '</details>' +
      (pl.notes.length || pl.lines.length > LINES_MAX ? '<p class="cbt-sub">' + pl.lines.slice(LINES_MAX).map(function (l) { return esc(l.name) + ': not drawn, the chart shows ' + LINES_MAX + ' lines; see the table.'; }).concat(pl.notes.map(esc)).join(' ') + '</p>' : '') + '</div>';
  }
  function config(pl, c) {
    var series = pl.median ? [{ key: 'm', name: pl.sn + ' median', points: kitPoints(pl.median), color: 'var(--cbw1)', card: PAL[0] }]
      : pl.lines.slice(0, LINES_MAX).map(function (l, i) { return { key: 'e' + i, name: l.name, points: kitPoints(l.pts), dash: DASH[i % 5], color: 'var(--cbw' + (i % 5 + 1) + ')', card: PAL[i % 5] }; });
    return { series: series, gaps: 10, minPoints: 1, pad: 2, unit: '¢/bu', axisTitle: 'Basis vs futures, ¢/bu', fmt: basisText, tick: basisText,
      legend: series.length > 1, intTicks: true, weekly: true, height: { phone: 220, wide: 260 },
      foot: function () {
        var br = series.some(function (x) { return x.points.some(function (p) { return p.b; }); });
        return 'One value a week, from the last weekday it was read.' + (br ? ' A dotted stretch: the delivery month or futures contract changed there, so that step is not only a price move.' : '');
      } };
  }

  var kitReady = null;
  function needKit() {
    if (window.AgChart) return Promise.resolve(window.AgChart);
    if (!kitReady) kitReady = new Promise(function (ok) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/components/ag-chart.css?v=4'; document.head.appendChild(l);
      var sc = document.createElement('script'); sc.src = '/components/ag-chart.js?v=5';
      sc.onload = function () { ok(window.AgChart || null); }; sc.onerror = function () { ok(null); };
      document.head.appendChild(sc);
    });
    return kitReady;
  }

  function townOf(box) { var h = box.ownerDocument && box.ownerDocument.querySelector('h1'); var m = h && /\bbids in (.+?)(?: today)?$/.exec((h.textContent || '').trim()); return m ? m[1].replace(/,.*$/, '') : ''; }
  /* -> the HTML of the box body and the plans drawn (also run under node by the tests) */
  function body(data, boards, sn, town) {
    if (data && data.missing) return { html: '<p class="cbt-sub">No weekly basis on record for ' + esc(sn) + ' yet.</p>', plans: [] };
    if (!data || !data.days) return { html: '<p class="cbt-sub">Basis history could not be loaded. Try again later.</p>', plans: [] };
    var plans = CROPS.map(function (c) { return { c: c, pl: plan(data, boards, c[0], sn) }; });
    var html = '<p class="cbt-sub">Weekly basis since ' + esc(fullDay(data.from || data.days[0])) + ', through ' + esc(fullDay(data.through || data.days[data.days.length - 1])) +
      '. Only readings that passed our checks: board live and read on time, no misread or repeated bid. An elevator needs ' + (+data.minWeeks || MIN_WEEKS) +
      ' weeks for its own line; until one in town has that, the state median is shown and named.</p>';
    if (!boards.length) html += '<p class="cbt-sub">None of the elevators listed here posts bids we read, so only the state median can be shown.</p>';
    var drawn = [];
    plans.forEach(function (x, i) {
      if (x.pl.lines.length || x.pl.median) { html += blockOf(x.pl, x.c, town, i); drawn.push(x); }
      else html += '<p class="cbt-sub"><b>' + x.c[1] + ':</b> no weekly basis to show. ' + x.pl.notes.map(esc).join(' ') + '</p>';
    });
    html += '<p class="cbt-sub">Source: each elevator&rsquo;s own posted bids, read every weekday by AGSIST. State median: the same method as the state basis table.</p>';
    return { html: html, plans: drawn };
  }
  function open(box) {
    if (box.getAttribute('data-loaded')) return;
    box.setAttribute('data-loaded', '1');
    var st = String(box.getAttribute('data-wk') || '').toUpperCase(), el = box.querySelector('.cbt-wk-body');
    if (!/^[A-Z]{2}$/.test(st) || !el) return;
    var boards = [];
    try { boards = JSON.parse(box.getAttribute('data-boards') || '[]'); } catch (e) { boards = []; }
    el.innerHTML = '<p class="cbt-sub">Loading basis history&hellip;</p>';
    if (!cache[st]) cache[st] = fetch('/data/basis-weekly/' + st + '.json').then(function (r) { return r.ok ? r.json() : r.status === 404 ? { missing: true } : null; }).catch(function () { return null; });
    cache[st].then(function (data) {
      var out = body(data, boards, box.getAttribute('data-sn') || st, townOf(box));
      el.innerHTML = out.html;
      if (!out.plans.length) return;
      needKit().then(function (K) {
        if (!K) return;
        out.plans.forEach(function (x, i) {
          var kit = el.querySelectorAll('.cbw-kit')[i];
          if (kit) K.mount(kit, config(x.pl, x.c));
        });
      });
    });
  }

  var css = '.cbt-wk>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--gold,#d4a23f);font-weight:600}' +
    '.cbw-crop{margin:12px 0 4px;padding-top:10px;border-top:1px solid var(--border);--cbw1:#d4a23f;--cbw2:#5fc28a;--cbw3:#6f9fc2;--cbw4:#d9774f;--cbw5:#a7b6bd}' +
    '[data-theme="light"] .cbw-crop{--cbw1:#8a6514;--cbw2:#2e7d4f;--cbw3:#2a6390;--cbw4:#a8431f;--cbw5:#4f5f68}' +
    '.cbw-kit{min-height:300px}.cbw-h{margin:0 0 2px;font-size:1.02rem;font-weight:800;line-height:1.3}.cbw-l{margin:0 0 6px;font-size:.88rem;line-height:1.5;color:var(--text)}' +
    '.cbw-more summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--gold,#d4a23f);font-weight:600;font-size:.86rem}.cbw-h4{margin:10px 0 2px;font-size:.86rem}' +
    '.cbw-scroll{overflow-x:auto}.cbw-t{width:100%;border-collapse:collapse;font-size:.82rem}' +
    '.cbw-t th{text-align:left;color:var(--text-muted);font-size:.68rem;letter-spacing:.06em;text-transform:uppercase;padding:4px 6px;border-bottom:1px solid var(--border)}' +
    '.cbw-t td{padding:4px 6px;border-bottom:1px solid var(--border);color:var(--text);white-space:nowrap}.cbw-t .n{text-align:right;font-variant-numeric:tabular-nums}';

  function init() {
    var boxes = document.querySelectorAll('details[data-wk]');
    if (!boxes.length) return;
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    Array.prototype.forEach.call(boxes, function (box) {
      if (box.open) open(box);
      box.addEventListener('toggle', function () { if (box.open) open(box); });
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { LINES_MAX: LINES_MAX, stretch: stretch, plan: plan, body: body, story: story, kitPoints: kitPoints, basisText: basisText, refText: refText, config: config, MIN_WEEKS: MIN_WEEKS };
  } else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
