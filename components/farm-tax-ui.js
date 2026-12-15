/* farm-tax-ui.js: the /farm-tax page (Dec 13, 2026). Reads the form, runs components/farm-tax.js with the
 * figures in data/farm-tax-2026.json, and writes the answer, the choices table and the math.
 *
 * Nothing typed leaves the browser. The numbers are kept on this device only when the reader ticks
 * "Remember these numbers on this device" (off by default); unticking deletes them.
 * The grain price starts from the reader's saved state (saved-place.js) and that state's median bid
 * (grain-shrink.js defaultBid: futures plus the state's median basis), else the nearby futures, and says
 * which. A price the reader types is never replaced.
 */
(function () {
  'use strict';
  var T = window.AgFarmTax, SH = window.AgShrink, SP = window.AgSavedPlace;
  var KEY = 'agsist-farm-tax';
  var F = null, st = { priceTyped: false, prices: null, basis: null };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function val(id) { var el = $(id); if (!el || el.value === '') return null; var v = +el.value; return isFinite(v) ? v : null; }
  function money(v) { var a = Math.abs(T.c2(v)); return (v < -0.004 ? '-' : '') + '$' + a.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
  function cents(v) { var a = Math.abs(T.c2(v)); return (v < -0.004 ? '-' : '') + '$' + a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function signed(v) { return (v > 0.004 ? '+' : '') + money(v); }
  function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso)); if (!m) return String(iso); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + (+m[3]); }
  function pct(r) { return Math.round(r * 100) + '%'; }
  var TICKS = ['ft-old1', 'ft-old2'];
  var FIELDS = ['ft-status', 'ft-profit', 'ft-wages', 'ft-other', 'ft-crop', 'ft-bu', 'ft-price', 'ft-prepay', 'ft-exp', 'ft-equip', 'ft-kind', 'ft-b1', 'ft-b2', 'ft-b3'];

  function lsGet() { try { return window.localStorage.getItem(KEY); } catch (e) { return null; } }
  function lsSet(v) { try { if (v == null) window.localStorage.removeItem(KEY); else window.localStorage.setItem(KEY, v); } catch (e) {} }
  function restore() {
    var s = null;
    try { s = JSON.parse(lsGet() || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') return;
    $('ft-keep').checked = true;
    FIELDS.forEach(function (id) { if (s[id] != null && $(id)) $(id).value = s[id]; });
    TICKS.forEach(function (id) { if (typeof s[id] === 'boolean' && $(id)) $(id).checked = s[id]; });
    if (s['ft-price'] != null && s['ft-price'] !== '') st.priceTyped = true;
    if (s.ck) ckSet(s.ck);
  }
  function keep() {
    if (!$('ft-keep').checked) { lsSet(null); return; }
    var o = {};
    FIELDS.forEach(function (id) { if ($(id)) o[id] = $(id).value; });
    TICKS.forEach(function (id) { if ($(id)) o[id] = $(id).checked; });
    o.ck = ckGet();
    lsSet(JSON.stringify(o));
  }

  /* ---- the year-end checklist: picks, Applies? answers and notes, kept only with the tick above ---- */
  function q(sel) { var w = $('ck-sec'); return w ? Array.prototype.slice.call(w.querySelectorAll(sel)) : []; }
  function ckGet() {
    var o = { picks: [], ans: {}, notes: {} };
    q('#ck-pick input:checked').forEach(function (b) { o.picks.push(b.value); });
    q('.ck-a input:checked').forEach(function (r) { o.ans[r.name] = r.value; });
    q('textarea[data-ck]').forEach(function (t) { if (t.value) o.notes[t.getAttribute('data-ck')] = t.value.slice(0, 2000); });
    return o;
  }
  function ckSet(o) {
    q('#ck-pick input').forEach(function (b) { b.checked = (o.picks || []).indexOf(b.value) >= 0; });
    q('.ck-a input').forEach(function (r) { r.checked = o.ans && o.ans[r.name] === r.value; });
    q('textarea[data-ck]').forEach(function (t) { var v = o.notes && o.notes[t.getAttribute('data-ck')]; if (typeof v === 'string') t.value = v; });
    ckShow();
  }
  /* nothing ticked: every item shows; otherwise the every-farm items and those for what is ticked */
  function ckShow() {
    var on = q('#ck-pick input:checked'), picks = on.map(function (b) { return b.value; });
    var pk = $('ck-chosen');
    if (pk) pk.textContent = on.length ? 'Picked: ' + on.map(function (b) { return b.parentNode.textContent.trim(); }).join(', ') + '.' : 'Picked: none, so every item is listed.';
    q('.ck-i').forEach(function (el) {
      var f = (el.getAttribute('data-for') || '').split(' ');
      el.hidden = picks.length > 0 && f.indexOf('all') < 0 && !f.some(function (x) { return picks.indexOf(x) >= 0; });
    });
  }
  function ckInit() {
    var w = $('ck-sec');
    if (!w) return;
    w.addEventListener('change', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('#ck-pick')) ckShow(); keep(); });
    w.addEventListener('input', function (ev) { if (ev.target && ev.target.tagName === 'TEXTAREA') keep(); });
    var b = $('ck-print'), root = document.documentElement;
    if (b) b.addEventListener('click', function () { root.classList.add('ck-printing'); window.print(); });
    window.addEventListener('afterprint', function () { root.classList.remove('ck-printing'); });
    ckShow();
  }

  /* ---- the price ---- */
  var NEAR = { corn: 'corn', soybeans: 'beans', wheat: 'wheat' };
  function setPrice(v, line) {
    if (st.priceTyped) return;
    if (v != null) $('ft-price').value = (Math.round(v * 100) / 100).toFixed(2);
    $('ft-pricesrc').innerHTML = line;
    render();
  }
  function pickPrice() {
    var crop = $('ft-crop').value, place = null;
    try { place = SP && SP.read ? SP.read() : null; } catch (e) { place = null; }
    var stc = place && place.state, d = stc && SH && st.prices && st.basis ? SH.defaultBid(st.prices, st.basis, stc, crop) : null;
    if (d && d.bid > 0) {
      setPrice(d.bid, 'Starting price: the median ' + esc(crop) + ' bid in ' + esc(d.stateName) + ', ' + esc(d.label) +
        ' futures plus the state median basis. Not your elevator; type your own.');
      return;
    }
    var n = st.prices && st.prices.nearby && st.prices.nearby[NEAR[crop]], q = n && st.prices.quotes && st.prices.quotes[n.key];
    if (q && q.close > 0) {
      setPrice(q.close / 100, 'Starting price: ' + esc(n.label) + ' ' + esc(crop) + ' futures' + (q.close_date ? ', close of ' + esc(day(q.close_date)) : '') +
        '. That is futures, not a local bid; type your own.');
      return;
    }
    setPrice(null, 'No price on file right now. The price shown is a round example; type your own.');
  }
  function loadPrices() {
    function get(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
    Promise.all([get('/data/prices.json'), get('/data/basis-states.json')]).then(function (a) {
      st.prices = a[0]; st.basis = a[1]; pickPrice();
    });
  }

  /* ---- the answer ---- */
  function cell(tr, txt) { var td = document.createElement('td'); td.textContent = txt; tr.appendChild(td); }
  function row(tb, name, a, b, c) {
    var tr = document.createElement('tr'), th = document.createElement('th');
    th.scope = 'row'; th.textContent = name; tr.appendChild(th);
    cell(tr, a); cell(tr, b); cell(tr, c); tb.appendChild(tr);
  }
  /* the 65-or-over ticks: the spouse box counts only on a joint return, and is greyed out on the others */
  function oldTicks(status) {
    var you = $('ft-old1'), sp = $('ft-old2'), joint = status === 'mfj';
    if (sp) sp.disabled = !joint;
    return (you && you.checked ? 1 : 0) + (joint && sp && sp.checked ? 1 : 0);
  }
  function render() {
    if (!F || !T) return;
    var status = $('ft-status').value;
    var p = { status: status, profit: val('ft-profit') || 0, wages: Math.max(0, val('ft-wages') || 0), other: val('ft-other') || 0, old: oldTicks(status) };
    var e = T.estimate(F, p), k = T.per1000(F, p), edge = T.toNextEdge(F, p);
    var price = val('ft-price'), bu = val('ft-bu');
    $('ft-total').textContent = 'About ' + money(e.total) + ' of 2026 federal income and self-employment tax under the plan as it stands.';
    var kv = [[money(e.incomeTax), 'Income tax'], [money(e.se.total), 'Self-employment tax']];
    if (e.addlMedicare > 0.004) kv.push([money(e.addlMedicare), 'Additional Medicare Tax']);
    kv.push([money(k), 'Each $1,000 more farm profit adds']);
    kv.push([e.qbiLeftOut ? 'left out' : money(e.qbi), e.qbiLeftOut ? 'QBI deduction (over the threshold)' : 'QBI deduction']);
    $('ft-kv').innerHTML = kv.map(function (x) { return '<div><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></div>'; }).join('');
    var et = 'Taxable income ' + money(e.ti) + ', in the ' + pct(e.bracket) + ' bracket.';
    if (edge) {
      et += ' The ' + pct(edge.rate) + ' bracket starts ' + money(edge.tiAway) + ' higher: about ' + money(edge.profitAway) + ' more farm profit';
      if (price > 0) et += ', or ' + Math.floor(edge.profitAway / price).toLocaleString('en-US') + ' bushels at ' + cents(price);
      et += '.';
    } else et += ' That is the top bracket.';
    if (e.qbiLeftOut) et += ' Over the QBI threshold the page leaves that deduction out. Between ' + money(F.qbi.threshold[e.status]) + ' and ' + money(F.qbi.phase_in_end[e.status]) +
      ' of taxable income a partial deduction can apply, and above that the wage and property limits decide, so the tax shown is on the high side.';
    $('ft-edge').textContent = et;

    var tb = $('ft-rows'), warn = [], math = [];
    tb.innerHTML = '';
    if (bu > 0 && price > 0) {
      var s = T.sellNow(F, p, bu, price);
      row(tb, 'Sell ' + bu.toLocaleString('en-US') + ' bu now or in January', money(s.taxIfSold), money(s.taxIfJanuary), signed(s.change) + ' (' + money(s.per1000bu) + ' per 1,000 bu)');
      math.push('sell now: ' + bu + ' bu x ' + cents(price) + ' = ' + cents(s.revenue) + ' more 2026 farm profit; tax ' + cents(s.taxIfJanuary) + ' -> ' + cents(s.taxIfSold));
    } else row(tb, 'Sell now or in January', 'Enter bushels and a price', '', '');
    var pp = val('ft-prepay');
    if (pp > 0) {
      var r = T.prepay(F, p, pp, val('ft-exp'), false);
      row(tb, 'Prepay ' + money(pp) + ' of inputs', money(e.total + r.change), money(e.total), signed(r.change));
      if (!r.checked) warn.push('Enter other farm expenses to check the 50% limit on prepaid supplies.');
      else if (r.over) warn.push('Prepaid inputs are over 50% of your other farm expenses (' + money(r.limit) + '). Unless an exception fits, ' + money(r.carried) + ' waits for the year you use it; the row counts ' + money(r.deductNow) + '.');
      math.push('prepay: deduct ' + cents(r.deductNow) + ' now' + (r.limit != null ? ' (limit ' + cents(r.limit) + ')' : ''));
    } else row(tb, 'Prepay inputs', 'Enter an amount', '', '');
    var eq = val('ft-equip');
    if (eq > 0) {
      var yrs = +$('ft-kind').value, q = T.equipment(F, p, eq, yrs);
      row(tb, 'Equipment, Section 179', money(e.total + q.s179.change), money(e.total), signed(q.s179.change));
      row(tb, 'Equipment, bonus', money(e.total + q.bonus.change) + (q.bonus.loss > 0.004 ? ', and a ' + money(q.bonus.loss) + ' loss to carry forward' : ''), money(e.total), signed(q.bonus.change));
      if (q.bonus.loss > 0.004) warn.push('Bonus here is more than all your 2026 income. About ' + money(q.bonus.loss) + ' is left over and becomes a net operating loss you carry forward, so 2026 tax stops at ' + money(e.total + q.bonus.change) + '.');
      warn.push('Section 179 here counts only this purchase toward the ' + money(F.section_179.phase_out_start) + ' phase-out, not your other 2026 purchases.');
      row(tb, 'Equipment, regular ' + yrs + '-year', money(e.total + q.macrs.change), money(e.total), signed(q.macrs.change));
      if (q.s179.carryover > 0.004) warn.push('Section 179 stops at your business income here; ' + money(q.s179.carryover) + ' carries to next year. Bonus has no such cap.');
      math.push('equipment ' + cents(eq) + ': 179 ' + cents(q.s179.deduct) + ', bonus ' + cents(q.bonus.deduct) + ', regular year one ' + cents(q.macrs.deduct) + ' (mid-quarter ' + cents(q.macrs.mq4) + ')');
    } else row(tb, 'Equipment', 'Enter a cost', '', '');
    var b = [val('ft-b1'), val('ft-b2'), val('ft-b3')];
    if (b[0] != null && b[1] != null && b[2] != null) {
      var j = T.bestJ(F, e.status, e.ti, Math.max(0, p.profit), b);
      if (j.saving > 0.004) {
        row(tb, 'Income averaging, ' + money(j.efi) + ' elected', money(e.total - j.saving), money(e.total), signed(-j.saving));
        math.push('Schedule J: elect ' + cents(j.efi) + '; income tax ' + cents(j.without) + ' -> ' + cents(j.withJ));
      } else row(tb, 'Income averaging', 'No saving at these numbers', '', '$0');
    } else row(tb, 'Income averaging', 'Enter all three years', '', '');
    if (e.status === 'mfs' && e.old > 0) warn.push('The ' + money(F.senior_deduction.amount) + ' deduction for those 65 or over needs a joint return if you are married, so it is left out here.');
    else if (e.old > 0 && e.seniorEach < F.senior_deduction.amount) warn.push('Adjusted gross income over ' + money(F.senior_deduction.magi_over[e.status]) + ' cuts the ' + money(F.senior_deduction.amount) + ' deduction for those 65 or over to ' + money(e.seniorEach) + ' each.');
    $('ft-warn').textContent = warn.join(' ');
    math.unshift(
      'net earnings from self-employment = ' + cents(Math.max(0, p.profit)) + ' x 0.9235 = ' + cents(e.se.ne),
      'SE tax = ' + cents(e.se.ss) + ' Social Security + ' + cents(e.se.medicare) + ' Medicare = ' + cents(e.se.total),
      'AGI = ' + cents(p.profit) + ' + ' + cents(p.wages) + ' + ' + cents(p.other) + ' - ' + cents(e.se.half) + ' = ' + cents(e.agi),
      'taxable income = ' + cents(e.agi) + ' - ' + cents(e.std) + ' standard deduction' + (e.aged > 0 ? ' - ' + cents(e.aged) + ' more for 65 or over' : '') +
        (e.senior > 0 ? ' - ' + cents(e.senior) + ' deduction for seniors' : '') + ' - ' + cents(e.qbi) + ' QBI = ' + cents(e.ti),
      'income tax on ' + cents(e.ti) + ' (2026 rate schedule) = ' + cents(e.incomeTax),
      'total = ' + cents(e.incomeTax) + ' + ' + cents(e.se.total) + (e.addlMedicare > 0.004 ? ' + ' + cents(e.addlMedicare) : '') + ' = ' + cents(e.total));
    $('ft-math').textContent = math.join('\n');
    keep();
  }

  /* after Dec 31 of the tax year (Chicago date) the year-end moves are past: say what the figures are now for */
  function chicagoDay() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { return null; }
  }
  function rollover() {
    var el = $('ft-lede'), y = el && +el.getAttribute('data-tax-year'), d = chicagoDay();
    if (!y || !d || d <= y + '-12-31') return;
    el.innerHTML = '<b>These are ' + y + ' figures, for filing your ' + y + ' return.</b> Dec 31, ' + y + ' has passed, so a sale or a purchase now lands in ' +
      (y + 1) + '. ' + (y + 1) + ' figures arrive when the IRS posts them.';
  }

  function init() {
    rollover();
    if (!T || !$('ft-form')) return;
    ckInit();
    restore();
    $('ft-form').addEventListener('input', function (ev) {
      if (ev.target && ev.target.id === 'ft-price') { st.priceTyped = ev.target.value !== ''; if (!st.priceTyped) pickPrice(); }
      render();
    });
    $('ft-form').addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'ft-crop') pickPrice();
      if (ev.target && ev.target.id === 'ft-keep') keep();
      render();
    });
    fetch('/data/farm-tax-2026.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
      if (!d || !d.brackets) { $('ft-total').textContent = 'Could not read the 2026 tax figures just now. The rules and worked examples below still apply.'; return; }
      F = d; render(); loadPrices();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
