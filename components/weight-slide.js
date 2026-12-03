/* Feeder cattle weight slide (/feeder-cattle-weight-slide). Draws data/weight-slide.json, which
 * scripts/build_weight_slide.py computes from the USDA AMS single-barn auction reports: price by 50 lb
 * class for steers and heifers, by state and region, and the slide to the next class. Every number
 * comes from the file; the page only picks, words and draws. A withheld class shows '-' with why. */
(function (root) {
  'use strict';
  var MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(v, dp) {
    if (!num(v)) return '-';
    var d = dp == null ? 2 : dp, s = Math.abs(v).toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-$' : '$') + s;
  }
  function signed(v) { return !num(v) ? '' : (v > 0 ? '+' : v < 0 ? '-' : '') + money(Math.abs(v)); }
  function int(v) { return num(v) ? String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '-'; }
  function lab(s, year) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? MONS[+m[2] - 1] + ' ' + (+m[3]) + (year ? ', ' + m[1] : '') : ''; }
  function weekWords(w) {
    if (!w) return '';
    var a = /^(\d{4})-(\d{2})/.exec(w.start || ''), b = /^(\d{4})-(\d{2})/.exec(w.end || '');
    var same = a && b && a[2] === b[2];
    return lab(w.start) + ' to ' + (same ? String(+w.end.slice(8, 10)) : lab(w.end)) + ', ' + (b ? b[1] : '');
  }
  function classWords(c, step) { return c + ' to ' + (c + step - 1) + ' lb'; }

  /* One row per class for a place and sex: what the table and chart show. Pure. */
  function rows(doc, geo, sex) {
    var d = doc && doc.data && doc.data[geo], s = d && d[sex];
    if (!s) return [];
    var step = doc.class_lb || 50;
    return (doc.classes || []).map(function (c, i) {
      var o = s.cells[i] || {}, sl = s.slide[i] || null, shown = num(o.p);
      return {
        cls: c, label: classWords(c, step), shown: shown, p: shown ? o.p : null, wt: shown ? o.wt : null,
        perHead: shown && num(o.ph) ? o.ph : null, wtShow: shown && num(o.wt) ? Math.round(o.wt) : null,
        head: o.head || 0, barns: o.barns || 0, why: shown ? '' : (o.why || 'too few sales'),
        chg: num(o.chg) ? o.chg : null, prev: num(o.prev) ? o.prev : null, both: o.both || 0,
        slide: sl && num(sl.drop) ? { drop: sl.drop, vog: sl.vog, lb: sl.lb, barns: sl.barns, head: sl.head } : null,
        slideWhy: sl && !num(sl.drop) ? (sl.why || '') : (i === doc.classes.length - 1 ? 'heaviest class' : '')
      };
    });
  }

  /* The headline: the shown class with the most head, and its slide when there is one. Pure. */
  function headline(rs) {
    var best = null;
    rs.forEach(function (r) { if (r.shown && (!best || r.head > best.head)) best = r; });
    return best;
  }

  function placeName(doc, geo) {
    var g = (doc.geos || []).filter(function (x) { return x.id === geo; })[0];
    if (!g) return '';
    return g.kind === 'us' ? 'all reporting barns' : g.kind === 'region' ? 'the ' + g.name : g.name;
  }

  /* Chart: price by weight, steers and heifers, a gap where a class is withheld. Returns SVG text. */
  function chart(doc, geo, narrow) {
    var W = narrow ? 380 : 640, H = narrow ? 260 : 300, L = 44, R = narrow ? 58 : 74, T = 14, B = 34;
    var st = rows(doc, geo, 'steers'), hf = rows(doc, geo, 'heifers');
    var all = st.concat(hf).filter(function (r) { return r.shown; });
    if (all.length < 2) return '';
    var cls = doc.classes, step = doc.class_lb || 50;
    var x0 = cls[0], x1 = cls[cls.length - 1] + step;
    var lo = Math.min.apply(null, all.map(function (r) { return r.p; })), hi = Math.max.apply(null, all.map(function (r) { return r.p; }));
    var stepY = hi - lo > 200 ? 50 : hi - lo > 80 ? 25 : 10;
    lo = Math.floor(lo / stepY) * stepY; hi = Math.ceil(hi / stepY) * stepY; if (hi === lo) hi = lo + stepY;
    function X(w) { return L + (w - x0) / (x1 - x0) * (W - L - R); }
    function Y(p) { return T + (hi - p) / (hi - lo) * (H - T - B); }
    var g = '';
    for (var v = lo; v <= hi + 1e-9; v += stepY) {
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--chart-grid)" stroke-width="1"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" class="ws-ax">$' + v + '</text>';
    }
    for (var w = x0; w <= x1; w += narrow ? 200 : 100) g += '<text x="' + X(w).toFixed(1) + '" y="' + (H - B + 18) + '" text-anchor="middle" class="ws-ax">' + w + '</text>';
    g += '<text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end" class="ws-ax">weight a head, lb</text>';
    function series(rs, color, name, key) {
      var path = '', pen = false, dots = '', last = null;
      rs.forEach(function (r) {
        if (!r.shown) { pen = false; return; }
        var px = X(r.wt).toFixed(1), py = Y(r.p).toFixed(1);
        path += (pen ? 'L' : 'M') + px + ' ' + py; pen = true; last = { x: px, y: py, r: r };
        dots += '<circle cx="' + px + '" cy="' + py + '" r="4.5" fill="' + color + '" stroke="var(--surface)" stroke-width="2" data-k="' + key + '" data-c="' + r.cls + '"><title>' + name + ', ' + esc(r.label) + ': ' + money(r.p) + ' a cwt, ' + int(r.head) + ' head, ' + r.barns + ' barns</title></circle>';
      });
      return { svg: '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round"/>' + dots, last: last, name: name };
    }
    var a = series(st, 'var(--chart-1)', 'Steers', 's'), b = series(hf, 'var(--chart-2)', 'Heifers', 'h');
    var labs = [a, b].filter(function (s) { return s.last; });
    if (labs.length === 2 && Math.abs(labs[0].last.y - labs[1].last.y) < 14) {
      var up = +labs[0].last.y <= +labs[1].last.y ? 0 : 1;
      labs[up].ly = +labs[up].last.y - 8; labs[1 - up].ly = +labs[1 - up].last.y + 10;
    }
    var tags = labs.map(function (s) {
      return '<text x="' + (+s.last.x + 9) + '" y="' + ((s.ly || +s.last.y) + 4).toFixed(1) + '" class="ws-lab">' + s.name + '</text>';
    }).join('');
    return '<svg class="ws-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Price a hundredweight by weight, steers and heifers, ' + esc(placeName(doc, geo)) + ', week of ' + esc(weekWords(doc.week)) + '">' +
      g + b.svg + a.svg + tags + '</svg>';
  }

  var api = { rows: rows, headline: headline, money: money, signed: signed, weekWords: weekWords, classWords: classWords, chart: chart, placeName: placeName };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.AgWeightSlide = api;
  if (typeof document === 'undefined') return;

  /* ---------- page ---------- */
  var KEY = 'agsist-weight-slide';
  var S = { doc: null, sex: 'steers', geo: 'us' };
  function $(id) { return document.getElementById(id); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ sex: S.sex, geo: S.geo })); } catch (e) {} }
  function load() { try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v) { if (v.sex === 'heifers' || v.sex === 'steers') S.sex = v.sex; if (typeof v.geo === 'string') S.geo = v.geo; } } catch (e) {} }

  function answer() {
    var d = S.doc, rs = rows(d, S.geo, S.sex), h = headline(rs), wk = weekWords(d.week);
    var who = S.sex === 'steers' ? 'steers' : 'heifers', place = placeName(d, S.geo);
    var late = d.week.final ? '' : ' Late reports can still land until ' + lab(d.week.final_on) + '.';
    if (!h) return '<span class="asof">Week of ' + esc(wk) + ': too few ' + who + ' sold ' + (S.geo === 'us' ? 'at ' : 'in ') + esc(place) + ' to price any weight class.</span>' +
      '<p>A class shows when ' + d.gates.barns + ' or more barns sold ' + int(d.gates.head) + ' or more head in it. Try a region or all barns.</p>';
    var s = '<span class="asof">' + esc(h.label) + ' ' + who + ', ' + esc(place) + ': ' + money(h.p) + ' a cwt, ' + money(h.perHead, 0) + ' a head</span>' +
      '<p>Week of ' + esc(wk) + ', ' + int(h.head) + ' head at ' + h.barns + ' barns, ' + h.wtShow + ' lb a head.';
    if (h.slide) {
      s += ' The next 50 lb class sold ' + (h.slide.drop <= 0 ? money(-h.slide.drop) + ' a cwt less' : money(h.slide.drop) + ' a cwt more') +
        '; the added pounds brought ' + money(h.slide.vog) + ' a lb.';
    }
    return s + late + '</p>';
  }

  function table() {
    var d = S.doc, rs = rows(d, S.geo, S.sex);
    var h = '<div class="ws-tw"><table class="ws-t"><caption class="ws-cap">' + (S.sex === 'steers' ? 'Steers' : 'Heifers') + ', ' + esc(placeName(d, S.geo)) +
      ', week of ' + esc(weekWords(d.week)) + '</caption><thead><tr><th scope="col">Weight<small>head, barns</small></th><th scope="col" class="n">$ a cwt<small>$ a head</small></th>' +
      '<th scope="col" class="n">From prior week</th><th scope="col" class="n">Next 50 lb<small>$ a cwt; added lb</small></th></tr></thead><tbody>';
    rs.forEach(function (r) {
      var chg = r.chg != null ? signed(r.chg) + '<small>' + r.both + ' barns in both</small>' : r.shown ? '<small>' + (r.prev == null ? 'prior week too few' : 'too few barns in both') + '</small>' : '';
      var sl = r.slide ? signed(r.slide.drop) + '<small>' + money(r.slide.vog) + ' a lb; ' + r.slide.barns + ' barns, ' + int(r.slide.head) + ' hd</small>' : '<small>' + esc(r.slideWhy) + '</small>';
      h += '<tr' + (r.shown ? '' : ' class="ws-off"') + '><th scope="row">' + esc(r.label) + '<small>' + (r.shown ? r.wtShow + ' lb a head, ' : '') + int(r.head) + ' hd, ' + r.barns + ' barns</small></th>' +
        '<td class="n">' + (r.shown ? money(r.p) + '<small>' + money(r.perHead, 0) + '</small>' : '-<small>' + esc(r.why) + '</small>') + '</td>' +
        '<td class="n">' + chg + '</td><td class="n">' + sl + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function picker() {
    var d = S.doc, opt = function (g) { return '<option value="' + esc(g.id) + '"' + (g.id === S.geo ? ' selected' : '') + '>' + esc(g.name) + '</option>'; };
    var regs = d.geos.filter(function (g) { return g.kind !== 'state'; }), sts = d.geos.filter(function (g) { return g.kind === 'state'; });
    return '<div class="ws-pick"><div class="ws-seg" role="group" aria-label="Steers or heifers">' +
      ['steers', 'heifers'].map(function (x) { return '<button type="button" data-sex="' + x + '" aria-pressed="' + (S.sex === x) + '">' + (x === 'steers' ? 'Steers' : 'Heifers') + '</button>'; }).join('') +
      '</div><label class="ws-sel">Where <select id="ws-geo"><optgroup label="Regions">' + regs.map(opt).join('') + '</optgroup><optgroup label="States">' + sts.map(opt).join('') + '</optgroup></select></label></div>';
  }

  function render() {
    var d = S.doc;
    if (!d.data[S.geo]) S.geo = 'us';
    $('ws-answer').innerHTML = answer();
    var svg = chart(d, S.geo, (window.innerWidth || 1000) < 560);
    $('ws-app').innerHTML = picker() +
      (svg ? '<figure class="ws-fig">' + svg + '<figcaption class="ws-key"><span class="ws-k1"></span>Steers <span class="ws-k2"></span>Heifers. Each dot is one 50 lb class at its weight a head; a gap is a class with too few sales.</figcaption></figure>'
        : '<p class="ws-need">Too few classes priced here to draw. The table below says why.</p>') +
      table() +
      '<p class="ws-src">' + int(d.week.head) + ' feeder steers and heifers at ' + d.week.barns + ' barns in ' + d.week.states + ' states sold in the week. Source: USDA AMS Market News, single-barn auction reports, read ' + esc(lab((d.updated || '').slice(0, 10), true)) + '.</p>';
    $('ws-app').setAttribute('aria-busy', 'false');
    Array.prototype.forEach.call(document.querySelectorAll('[data-sex]'), function (b) {
      b.addEventListener('click', function () { S.sex = b.getAttribute('data-sex'); save(); render(); });
    });
    $('ws-geo').addEventListener('change', function () { S.geo = this.value; save(); render(); });
  }

  function start() {
    load();
    fetch('/data/weight-slide.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
      if (!d || !d.data || !d.week) {
        $('ws-app').innerHTML = '<p class="ws-need">The weight slide did not load. Sale barn prices by barn: <a href="/cattle-auction-prices">feeder cattle sale barn prices</a>.</p>';
        $('ws-app').setAttribute('aria-busy', 'false');
        return;
      }
      S.doc = d;
      render();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(this);
