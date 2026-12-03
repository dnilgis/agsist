/* Cattle profit or loss calculators (/cattle-profit-calculator): cow-calf, stocker or backgrounder, fed cattle.
 * The math is plain budget arithmetic on what the reader types; the pure functions below carry it and
 * test/cattle-pl.test.mjs checks them against the Iowa State budget's own breakevens. Prices are pre-filled
 * from two files the site already builds, never computed here:
 *   data/weight-slide.json  feeder steers and heifers by 50 lb class, by state and region (USDA AMS barn reports)
 *   data/cattle-cash.json   5-area weekly fed steers, live FOB, all grades (USDA AMS)
 * A missing, old or withheld price leaves the field empty for the reader to type; it is never guessed. */
(function (root) {
  'use strict';
  var DAY = 864e5;
  // Weekly figures older than this many days from the end of their week are not pre-filled: the same window
  // /cattle-futures-prices uses for the 5-area weekly fed steer price (its cashView, 16 days).
  var WEEKLY_WINDOW_DAYS = 16;
  var MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function num(v) { return typeof v === 'number' && isFinite(v); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function commas(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function money(v, dp) {
    if (!num(v)) return '-';
    var d = dp == null ? 2 : dp;
    return (v < 0 ? '-$' : '$') + commas(Math.abs(v).toFixed(d));
  }
  function int(v) { return num(v) ? commas(String(Math.round(v))) : '-'; }
  function dayMs(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; }
  function lab(s, year) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? MONS[+m[2] - 1] + ' ' + (+m[3]) + (year ? ', ' + m[1] : '') : ''; }
  function weekWords(w) {
    var a = /^(\d{4})-(\d{2})/.exec(w.start || ''), b = /^(\d{4})-(\d{2})/.exec(w.end || '');
    return lab(w.start) + ' to ' + (a && b && a[2] === b[2] ? String(+w.end.slice(8, 10)) : lab(w.end)) + ', ' + (b ? b[1] : '');
  }

  /* ---------- the arithmetic (pure) ---------- */

  /* Buy, feed, sell: the stocker and the fed cattle calculators. Inputs per head:
   * bw, bp: buy weight lb, buy price $/cwt; sw, sp: sell weight lb, sell price $/cwt (sp may be missing);
   * cog: cost of gain $ a lb, every cost but the animal, the interest on it and death loss;
   * mo: months owned; rate: interest % a year on the purchase; dl: death loss % of the purchase. */
  function feeding(i) {
    var need = ['bw', 'bp', 'sw', 'cog', 'mo', 'rate', 'dl'];
    for (var k = 0; k < need.length; k++) if (!num(i[need[k]]) || i[need[k]] < 0) return { err: need[k] };
    if (!(i.bw > 0) || !(i.sw > 0)) return { err: i.bw > 0 ? 'sw' : 'bw' };
    var gain = i.sw - i.bw;
    if (gain <= 0) return { err: 'gain' };
    var buy = i.bw * i.bp / 100, feed = gain * i.cog, interest = buy * i.rate / 100 * i.mo / 12, death = buy * i.dl / 100;
    var cost = buy + feed + interest + death;
    var o = { buy: buy, gain: gain, feed: feed, interest: interest, death: death, cost: cost, be: cost / i.sw * 100,
              perDay: i.mo > 0 ? gain / (i.mo * 365 / 12) : null };
    if (num(i.sp) && i.sp > 0) {
      o.income = i.sw * i.sp / 100;
      o.pl = o.income - cost;
      // the most a buyer could pay and still break even at this sale price, $/cwt on the buy weight
      o.maxBuy = (o.income - feed) / (1 + i.rate / 100 * i.mo / 12 + i.dl / 100) / i.bw * 100;
    }
    return o;
  }

  /* Cow-calf, per cow a year. sn, sw, sp: steer calves sold per cow, their weight lb, price $/cwt; hn, hw, hp the
   * same for heifer calves; cull: cull cow income $ per cow; cash: cash (variable) costs $ per cow; fixed: fixed
   * costs $ per cow. Breakeven is one price for every calf sold, steers and heifers alike. */
  function cowCalf(i) {
    var need = ['sn', 'sw', 'hn', 'hw', 'cull', 'cash', 'fixed'];
    for (var k = 0; k < need.length; k++) if (!num(i[need[k]]) || i[need[k]] < 0) return { err: need[k] };
    var cwt = (i.sn * i.sw + i.hn * i.hw) / 100;
    if (!(cwt > 0)) return { err: 'calves' };
    var cost = i.cash + i.fixed;
    var o = { cwt: cwt, cost: cost, be: (cost - i.cull) / cwt, beCash: (i.cash - i.cull) / cwt };
    var steersOk = i.sn === 0 || (num(i.sp) && i.sp > 0), heifersOk = i.hn === 0 || (num(i.hp) && i.hp > 0);
    if (steersOk && heifersOk) {
      o.calves = (i.sn ? i.sn * i.sw / 100 * i.sp : 0) + (i.hn ? i.hn * i.hw / 100 * i.hp : 0);
      o.income = o.calves + i.cull;
      o.pl = o.income - cost;
      o.plCash = o.income - i.cash;
    }
    return o;
  }

  /* ---------- the pre-filled prices (pure) ---------- */

  function classOf(doc, wt) {
    var step = doc.class_lb || 50, cls = doc.classes || [];
    if (!num(wt) || !cls.length) return null;
    var c = Math.floor(wt / step) * step;
    return cls.indexOf(c) >= 0 ? c : null;
  }
  function geoName(doc, id) {
    var g = (doc.geos || []).filter(function (x) { return x.id === id; })[0];
    return g ? (g.kind === 'us' ? 'all reporting barns' : g.kind === 'region' ? 'the ' + g.name : g.name) : '';
  }
  function regionOf(doc, st) {
    var g = (doc.geos || []).filter(function (x) { return x.kind === 'region' && (x.states || []).indexOf(st) >= 0; })[0];
    return g ? g.id : null;
  }

  /* The weight slide's price for one class: the place picked, else its region, else all barns, each named.
   * -> {p, head, barns, cls, geo, place, fell, week} or {p: null, why}. */
  function feederPrice(doc, geo, sex, wt, nowMs) {
    if (!doc || !doc.data || !doc.week || !doc.classes) return { p: null, why: 'missing' };
    var end = dayMs(doc.week.end);
    if (!isFinite(end) || (nowMs - end) / DAY > WEEKLY_WINDOW_DAYS) return { p: null, why: 'old', week: doc.week };
    var c = classOf(doc, wt);
    if (c === null) return { p: null, why: 'weight' };
    var idx = doc.classes.indexOf(c), chain = [geo];
    var g = (doc.geos || []).filter(function (x) { return x.id === geo; })[0];
    if (g && g.kind === 'state') { var r = regionOf(doc, g.st); if (r) chain.push(r); }
    if (geo !== 'us') chain.push('us');
    for (var k = 0; k < chain.length; k++) {
      var s = doc.data[chain[k]] && doc.data[chain[k]][sex], o = s && s.cells && s.cells[idx];
      if (o && num(o.p) && o.p > 0) {
        return { p: o.p, head: o.head, barns: o.barns, cls: c, step: doc.class_lb || 50, geo: chain[k],
                 place: geoName(doc, chain[k]), fell: k > 0 ? geoName(doc, geo) : '', week: doc.week, sex: sex };
      }
    }
    return { p: null, why: 'thin', cls: c, step: doc.class_lb || 50, place: geoName(doc, geo), week: doc.week, sex: sex };
  }

  /* The 5-area weekly fed steer price, live. -> {p, head, week_ending} or {p: null, why}. */
  function fedPrice(cash, nowMs) {
    var st = cash && cash.fed_steer;
    if (!st || !num(st.price) || !(st.price > 0)) return { p: null, why: 'missing' };
    var end = dayMs(st.week_ending);
    if (!isFinite(end) || (nowMs - end) / DAY > WEEKLY_WINDOW_DAYS) return { p: null, why: 'old', week_ending: st.week_ending };
    return { p: st.price, head: num(st.head) ? st.head : null, week_ending: st.week_ending };
  }

  /* The line under a pre-filled price field: what, where, when, how many head. */
  function feederNote(r) {
    if (r.p === null) {
      if (r.why === 'missing') return 'This week’s sale barn prices did not load. Type your price.';
      if (r.why === 'old') return 'The latest sale barn week on file is too old to fill in. Type your price.';
      if (r.why === 'weight') return 'Sale barn prices run 300 to 999 lb. Type your price.';
      return 'Too few sales of ' + r.cls + ' to ' + (r.cls + r.step - 1) + ' lb ' + r.sex + ' in ' + r.place + ' the week of ' + weekWords(r.week) + '. Type your price.';
    }
    return (r.fell ? r.fell + ' had too few sales at this weight, so this is ' + r.place : r.place.charAt(0).toUpperCase() + r.place.slice(1)) +
      ': ' + r.cls + ' to ' + (r.cls + r.step - 1) + ' lb ' + r.sex + ', week of ' + weekWords(r.week) + ', ' + int(r.head) + ' head at ' + r.barns +
      ' barns. USDA AMS barn reports. Change it to your own.';
  }
  function fedNote(r) {
    if (r.p === null) return r.why === 'old' ? 'The latest 5-area fed steer week on file is too old to fill in. Type your price.' : 'The 5-area fed steer price did not load. Type your price.';
    return '5-area weekly fed steers, live, all grades, week ending ' + lab(r.week_ending, true) + (r.head ? ', ' + int(r.head) + ' head' : '') + '. USDA AMS. Change it to your own.';
  }

  var API = { feeding: feeding, cowCalf: cowCalf, feederPrice: feederPrice, fedPrice: fedPrice, feederNote: feederNote, fedNote: fedNote,
              money: money, WEEKLY_WINDOW_DAYS: WEEKLY_WINDOW_DAYS };
  if (typeof module === 'object' && module.exports) { module.exports = API; return; }
  if (typeof document === 'undefined') return;

  /* ---------- the page ---------- */

  var S = { slide: null, cash: null, geo: 'us', tab: 'cow-calf', sex: 'steers' };
  var TABS = ['cow-calf', 'stocker', 'fed-cattle'];
  var KEY = 'agsist-cattle-pl';
  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); if (!e) return NaN; var s = String(e.value).replace(/[$,\s]/g, ''); return s === '' ? NaN : +s; }
  function set(id, html) { var e = $(id); if (e) e.innerHTML = html; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ geo: S.geo, sex: S.sex })); } catch (e) { } }
  function savedPlace() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { }
    if (o && typeof o === 'object') { if (o.sex === 'heifers') S.sex = 'heifers'; if (typeof o.geo === 'string') return o.geo; }
    var st = '';
    try { var w = JSON.parse(localStorage.getItem('agsist-wx-loc') || 'null'); if (w && /^[A-Z]{2}$/.test(w.state || '')) st = w.state; } catch (e) { }
    if (!st) try { var b = JSON.parse(localStorage.getItem('agsist-salebarn') || 'null'); if (b && /^[A-Z]{2}$/.test(b.state || '')) st = b.state; } catch (e) { }
    return st ? 'st-' + st : '';
  }

  // Price fields the reader has typed in keep the reader's number; the rest follow the place and weight.
  var typed = {};
  function fill(id, noteId, r, noteText) {
    var e = $(id); if (!e) return;
    if (!typed[id]) e.value = r.p === null ? '' : r.p.toFixed(2);
    set(noteId, esc(typed[id] ? (e.value === '' ? 'Type your price.' : 'Your price. Back to the barn price: the reset button.') : noteText));
  }
  function prefill() {
    var now = Date.now();
    var cs = feederPrice(S.slide, S.geo, 'steers', val('cc-sw'), now), ch = feederPrice(S.slide, S.geo, 'heifers', val('cc-hw'), now);
    fill('cc-sp', 'cc-sp-n', cs, feederNote(cs));
    fill('cc-hp', 'cc-hp-n', ch, feederNote(ch));
    var b = feederPrice(S.slide, S.geo, S.sex, val('st-bw'), now), s = feederPrice(S.slide, S.geo, S.sex, val('st-sw'), now);
    fill('st-bp', 'st-bp-n', b, feederNote(b));
    fill('st-sp', 'st-sp-n', s, feederNote(s));
    var f = feederPrice(S.slide, S.geo, 'steers', val('fd-bw'), now), fp = fedPrice(S.cash, now);
    fill('fd-bp', 'fd-bp-n', f, feederNote(f));
    fill('fd-sp', 'fd-sp-n', fp, fedNote(fp));
  }

  function verdict(pl, unit) {
    if (!num(pl)) return '';
    var r = Math.round(pl);
    if (r === 0) return '<span class="pl-even">About even</span> ' + unit + ' at these prices.';
    return '<span class="' + (r > 0 ? 'pl-up' : 'pl-dn') + '">' + (r > 0 ? 'Profit ' : 'Loss ') + money(Math.abs(r), 0) + '</span> ' + unit + ' at these prices.';
  }
  function row(k, v) { return '<div class="pl-row"><span>' + k + '</span><b>' + v + '</b></div>'; }
  var ASK = { bw: 'the buy weight', bp: 'the buy price', sw: 'the sell weight', cog: 'the cost of gain', mo: 'the months', rate: 'the interest rate',
              dl: 'the death loss', gain: 'a sell weight above the buy weight', sn: 'the steer calves per cow', sw_: 'the steer weight', hn: 'the heifer calves per cow',
              hw: 'the heifer weight', cull: 'the cull cow income', cash: 'the cash costs', fixed: 'the fixed costs', calves: 'calves to sell' };

  function drawFeeding(p, kind) {
    var i = { bw: val(p + '-bw'), bp: val(p + '-bp'), sw: val(p + '-sw'), sp: val(p + '-sp'), cog: val(p + '-cog'), mo: val(p + '-mo'), rate: val(p + '-int'), dl: val(p + '-dl') };
    var o = feeding(i);
    if (o.err) {
      set(p + '-ans', '<span class="pl-be">Breakeven: -</span><span class="pl-v">Type ' + ASK[o.err] + ' to see it.</span>');
      set(p + '-rows', '');
      return;
    }
    set(p + '-ans', '<span class="pl-be">Breakeven: ' + money(o.be) + ' a cwt</span>' +
      '<span class="pl-v">' + (num(o.pl) ? verdict(o.pl, 'a head') : 'Type a sell price to see profit or loss.') + '</span>');
    set(p + '-rows',
      row(kind === 'fed' ? 'Feeder cost' : 'Calf cost', money(o.buy, 0)) +
      row('Gain', int(o.gain) + ' lb' + (num(o.perDay) ? ' (' + o.perDay.toFixed(2) + ' lb a day)' : '')) +
      row('Cost of gain', money(o.feed, 0)) +
      row('Interest on the ' + (kind === 'fed' ? 'feeder' : 'calf'), money(o.interest, 0)) +
      row('Death loss', money(o.death, 0)) +
      row('Total cost a head', money(o.cost, 0)) +
      (num(o.income) ? row('Sale a head', money(o.income, 0)) + row('Most you could pay to break even', money(o.maxBuy) + ' a cwt') : ''));
  }
  function drawCowCalf() {
    var i = { sn: val('cc-sn'), sw: val('cc-sw'), sp: val('cc-sp'), hn: val('cc-hn'), hw: val('cc-hw'), hp: val('cc-hp'), cull: val('cc-cull'), cash: val('cc-var'), fixed: val('cc-fix') };
    var o = cowCalf(i);
    if (o.err) {
      set('cc-ans', '<span class="pl-be">Breakeven: -</span><span class="pl-v">Type ' + ASK[o.err === 'sw' ? 'sw_' : o.err] + ' to see it.</span>');
      set('cc-rows', '');
      return;
    }
    var beCash = o.beCash > 0 ? money(o.beCash) + ' a cwt' : 'covered by cull sales';
    set('cc-ans', '<span class="pl-be">Breakeven: ' + (o.be > 0 ? money(o.be) + ' a cwt' : 'covered by cull sales') + '</span>' +
      '<span class="pl-v">' + (num(o.pl) ? verdict(o.pl, 'a cow') : 'Type the calf prices to see profit or loss.') + '</span>');
    set('cc-rows',
      row('Calf weight sold a cow', int(o.cwt * 100) + ' lb') +
      row('Breakeven on cash costs only', beCash) +
      (num(o.income) ? row('Calf sales a cow', money(o.calves, 0)) + row('All income a cow', money(o.income, 0)) : '') +
      row('All costs a cow', money(o.cost, 0)) +
      (num(o.plCash) ? row('Over cash costs only', money(o.plCash, 0)) : ''));
  }
  function draw() { drawCowCalf(); drawFeeding('st', 'stocker'); drawFeeding('fd', 'fed'); }

  function showTab(t, focus) {
    if (TABS.indexOf(t) < 0) t = TABS[0];
    S.tab = t;
    TABS.forEach(function (x) {
      var b = $('tab-' + x), pn = $(x);
      if (b) { b.setAttribute('aria-selected', x === t ? 'true' : 'false'); b.tabIndex = x === t ? 0 : -1; }
      if (pn) pn.hidden = x !== t;
    });
    if (focus && $('tab-' + t)) $('tab-' + t).focus();
  }

  function places() {
    var sel = $('pl-geo'), d = S.slide;
    if (!sel || !d || !d.geos) return;
    function opt(g) { return '<option value="' + esc(g.id) + '"' + (g.id === S.geo ? ' selected' : '') + '>' + esc(g.name) + '</option>'; }
    var regs = d.geos.filter(function (g) { return g.kind !== 'state'; }), sts = d.geos.filter(function (g) { return g.kind === 'state'; });
    sel.innerHTML = '<optgroup label="Regions">' + regs.map(opt).join('') + '</optgroup><optgroup label="States">' + sts.map(opt).join('') + '</optgroup>';
    $('pl-where').hidden = false;
  }

  function wire() {
    Array.prototype.forEach.call(document.querySelectorAll('.pl-panel input'), function (e) {
      e.addEventListener('input', function () {
        // a price the reader touches stays theirs (even emptied) until the reset button; a weight moves the
        // untouched prices to that weight's class
        if (/-(sp|bp|hp)$/.test(e.id)) typed[e.id] = true;
        if (/-(sp|bp|hp|sw|hw|bw)$/.test(e.id)) prefill();
        draw();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-reset]'), function (b) {
      b.addEventListener('click', function () {
        var pn = $(b.getAttribute('data-reset'));
        Array.prototype.forEach.call(pn.querySelectorAll('input'), function (e) { e.value = e.defaultValue; delete typed[e.id]; });
        prefill(); draw();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-sex]'), function (b) {
      b.addEventListener('click', function () {
        S.sex = b.getAttribute('data-sex');
        Array.prototype.forEach.call(document.querySelectorAll('[data-sex]'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        save(); prefill(); draw();
      });
      b.setAttribute('aria-pressed', b.getAttribute('data-sex') === S.sex ? 'true' : 'false');
    });
    var sel = $('pl-geo');
    if (sel) sel.addEventListener('change', function () { S.geo = sel.value; save(); prefill(); draw(); });
    TABS.forEach(function (t, k) {
      var b = $('tab-' + t); if (!b) return;
      b.addEventListener('click', function () { showTab(t); try { history.replaceState(null, '', '#' + t); } catch (e) { } });
      b.addEventListener('keydown', function (ev) {
        var n = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (n) { ev.preventDefault(); var x = TABS[(k + n + TABS.length) % TABS.length]; showTab(x, true); try { history.replaceState(null, '', '#' + x); } catch (e) { } }
      });
    });
    window.addEventListener('hashchange', function () { showTab(location.hash.slice(1)); });
  }

  function getJson(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function start() {
    var want = savedPlace();
    showTab(location.hash.slice(1));
    wire();
    draw();
    Promise.all([getJson('/data/weight-slide.json'), getJson('/data/cattle-cash.json')]).then(function (r) {
      S.slide = r[0] && r[0].data && r[0].week ? r[0] : null;
      S.cash = r[1];
      if (S.slide && want && S.slide.data[want]) S.geo = want;
      places();
      prefill();
      draw();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(this);
