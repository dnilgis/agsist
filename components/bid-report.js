/* Got a bid here? Report it (Dec 3, 2026; subs worker v5.76, kind bid-report).
 *
 * A town page carries one small button per elevator:
 *   <button type="button" class="brp-open" data-bid-report="<elevId or dir_id>" data-name="<elevator>"
 *     aria-expanded="false">Got a bid here? Report it</button>
 * data-name is optional: without it the form names the card's heading or the list row's first words (cardName).
 * This script (loaded once, deferred) opens one shared form under the button pressed: crop, a cash price or a basis
 * with its futures month, delivery, the day it was offered (today or up to 2 days back, Central time) and an
 * optional ZIP. No name and no email. It posts through components/form-post.js (agsistFormPost, loaded here on the
 * first open), where bid-report is WORKER_ONLY: never to the backup form. The checks match the worker's
 * (workers/subs-worker.js brClean); the worker checks again. Each report is checked by hand on the owner's desk
 * before it shows, and it shows only as a farmer's report, for 3 days.
 * Styles: components/bid-report.css. Nothing here changes the page until a button is pressed.
 */
(function () {
  'use strict';
  var FORM_POST = '/components/form-post.js?v=10';
  // [id, label, futures months, lowest cash, highest cash, lowest basis cents, highest basis cents]: the worker's BR_COMMODITY
  var CROPS = [['corn', 'Corn', [3, 5, 7, 9, 12], 1.5, 12, -250, 150], ['soybeans', 'Soybeans', [1, 3, 5, 7, 8, 9, 11], 4, 30, -300, 200],
    ['wheat', 'Wheat', [3, 5, 7, 9, 12], 2, 20, -300, 300], ['sorghum', 'Sorghum', [3, 5, 7, 9, 12], 1, 12, -300, 150],
    ['oats', 'Oats', [3, 5, 7, 9, 12], 1, 10, -300, 300]];
  var BACK_DAYS = 2, DELIVERY_AHEAD = 12, CONTRACT_AHEAD = 24;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function crop(id) { for (var i = 0; i < CROPS.length; i++) if (CROPS[i][0] === id) return CROPS[i]; return null; }
  function ctDay(ms) {
    var p = '';
    try { p = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { p = ''; }
    return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : new Date(ms).toISOString().slice(0, 10);
  }
  function addDays(day, n) { var d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function ym(y, m) { return y + '-' + (m < 10 ? '0' : '') + m; }
  function label(v) { var m = /^(\d{4})-(\d{2})$/.exec(v); return m ? MON[+m[2] - 1] + ' ' + m[1] : v; }
  /* months from this one, n ahead, keeping only the listed calendar months (all when none) */
  function months(today, n, only) {
    var y = +today.slice(0, 4), m = +today.slice(5, 7), out = [];
    for (var i = 0; i <= n; i++) {
      if (!only || only.indexOf(m) >= 0) out.push(ym(y, m));
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }
  /* The same rules as the worker. Returns {data} or {error: plain words}. */
  function check(f, today) {
    var c = crop(f.commodity);
    if (!c) return { error: 'Pick the crop.' };
    var d = { elevator: f.elevator, commodity: c[0], delivery: f.delivery, offered: f.offered };
    if (!f.elevator) return { error: 'Pick the elevator again.' };
    if (f.what === 'basis') {
      var b = String(f.basis || '').replace(/−/g, '-').replace(/\s/g, '');
      if (!/^[+-]?\d{1,3}$/.test(b)) return { error: 'Type the basis in whole cents, like -35.' };
      if (+b < c[5] || +b > c[6]) return { error: 'That basis looks off for ' + c[1].toLowerCase() + ' (' + c[5] + ' to +' + c[6] + ' cents). Check it.' };
      if (months(today, CONTRACT_AHEAD, c[2]).indexOf(f.contract) < 0) return { error: 'Pick the futures month the basis is against.' };
      d.basis = String(+b); d.contract = f.contract;
    } else {
      var p = String(f.cash || '').replace(/^\$\s*/, '').trim();
      if (!/^\d{1,2}(\.\d{1,4})?$/.test(p)) return { error: 'Type the cash price in dollars a bushel, like 4.25.' };
      if (+p < c[3] || +p > c[4]) return { error: 'That price looks off for ' + c[1].toLowerCase() + ' ($' + c[3].toFixed(2) + ' to $' + c[4].toFixed(2) + '). Check it.' };
      d.cash = p;
    }
    if (f.delivery !== 'now' && months(today, DELIVERY_AHEAD).indexOf(f.delivery) < 0) return { error: 'Pick the delivery month.' };
    var back = [];
    for (var i = 0; i <= BACK_DAYS; i++) back.push(addDays(today, -i));
    if (back.indexOf(f.offered) < 0) return { error: 'Pick the day it was offered.' };
    var z = String(f.zip || '').trim();
    if (z) { if (!/^\d{5}$/.test(z)) return { error: 'A ZIP is 5 digits, or leave it empty.' }; d.zip = z; }
    return { data: d };
  }
  window.AgBidReport = { check: check, months: months, ctDay: ctDay, crops: CROPS };
  if (typeof document === 'undefined' || !document.addEventListener) return;

  var form = null, owner = null, n = 0;
  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (html) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }[c]; }); }
  function opts(list) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); }
  function build() {
    n++;
    var id = function (s) { return 'brp-' + s + '-' + n; };
    var f = el('form', { 'class': 'brp-form', novalidate: '', id: id('form') });
    f.innerHTML =
      '<p class="brp-head"></p>' +
      '<div class="brp-row"><label for="' + id('crop') + '">Crop</label><select id="' + id('crop') + '" name="commodity">' +
        opts(CROPS.map(function (c) { return [c[0], c[1]]; })) + '</select></div>' +
      '<fieldset class="brp-what"><legend>What they offered</legend>' +
        '<label><input type="radio" name="what" value="cash" checked> Cash price</label>' +
        '<label><input type="radio" name="what" value="basis"> Basis</label></fieldset>' +
      '<div class="brp-row" data-for="cash"><label for="' + id('cash') + '">Cash price, $ a bushel</label>' +
        '<input id="' + id('cash') + '" name="cash" inputmode="decimal" autocomplete="off" placeholder="4.25"></div>' +
      '<div class="brp-row brp-two" data-for="basis" hidden><div><label for="' + id('basis') + '">Basis, cents</label>' +
        '<input id="' + id('basis') + '" name="basis" inputmode="text" autocomplete="off" placeholder="-35"></div>' +
        '<div><label for="' + id('contract') + '">Against futures</label><select id="' + id('contract') + '" name="contract"></select></div></div>' +
      '<div class="brp-row brp-two"><div><label for="' + id('delivery') + '">Delivery</label><select id="' + id('delivery') + '" name="delivery"></select></div>' +
        '<div><label for="' + id('offered') + '">Day offered</label><select id="' + id('offered') + '" name="offered"></select></div></div>' +
      '<div class="brp-row"><label for="' + id('zip') + '">Your ZIP (optional)</label>' +
        '<input id="' + id('zip') + '" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="5"></div>' +
      '<div class="brp-hp" aria-hidden="true"><label>Leave this empty <input name="_gotcha" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="brp-note">AGSIST checks each report by hand before it shows. It shows as a farmer’s report, never as the elevator’s bid, ' +
        'and comes down 3 days after the day it was offered. No name or email needed.</p>' +
      '<div class="brp-acts"><button type="submit" class="brp-send">Send the report</button>' +
        '<button type="button" class="brp-cancel">Cancel</button></div>' +
      '<p class="brp-out" role="status" aria-live="polite"></p>';
    f.querySelector('select[name=commodity]').addEventListener('change', fillContracts);
    [].forEach.call(f.querySelectorAll('input[name=what]'), function (r) { r.addEventListener('change', what); });
    f.querySelector('.brp-cancel').addEventListener('click', close);
    f.addEventListener('submit', send);
    f.addEventListener('input', function () { var o = f.querySelector('.brp-out'); if (/brp-bad/.test(o.className)) { o.textContent = ''; o.className = 'brp-out'; } });
    return f;
  }
  function today() { return ctDay(Date.now()); }
  function fillContracts() {
    var c = crop(form.commodity.value), t = today();
    form.contract.innerHTML = opts(months(t, CONTRACT_AHEAD, c[2]).map(function (v) { return [v, label(v)]; }));
  }
  function fillDays() {
    var t = today(), names = ['Today', 'Yesterday', '2 days ago'], list = [];
    for (var i = 0; i <= BACK_DAYS; i++) { var d = addDays(t, -i); list.push([d, names[i] + ' (' + MON[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10)) + ')']); }
    form.offered.innerHTML = opts(list);
    form.delivery.innerHTML = opts([['now', 'Now (spot)']].concat(months(t, DELIVERY_AHEAD).map(function (v) { return [v, label(v)]; })));
  }
  function what() {
    var basis = form.querySelector('input[name=what]:checked').value === 'basis';
    form.querySelector('[data-for=cash]').hidden = basis;
    form.querySelector('[data-for=basis]').hidden = !basis;
  }
  function out(msg, kind) { var o = form.querySelector('.brp-out'); o.textContent = msg; o.className = 'brp-out' + (kind ? ' brp-' + kind : ''); }
  function close() {
    if (!form || !owner) return;
    owner.setAttribute('aria-expanded', 'false');
    if (form.parentNode) form.parentNode.removeChild(form);
    var b = owner; owner = null;
    try { b.focus(); } catch (e) {}
  }
  /* The town pages leave data-name off (the name is already on the card): the card's heading, else the list row's
     own first words, up to a colon. */
  function cardName(btn) {
    var sec = btn.closest && btn.closest('section'), li = btn.closest && btn.closest('li'), h = sec && sec.querySelector('h2');
    if (li) { var n = li.firstChild; return n && n.nodeType === 3 ? String(n.nodeValue).split(':')[0].trim().slice(0, 120) : ''; }
    return h ? String(h.textContent).trim().slice(0, 120) : '';
  }
  function open(btn) {
    if (owner === btn) { close(); return; }
    if (owner) owner.setAttribute('aria-expanded', 'false');
    if (!form) form = build();
    owner = btn;
    form.reset();
    form.querySelector('.brp-head').textContent = 'Report a bid you were offered at ' + (btn.getAttribute('data-name') || cardName(btn) || 'this elevator') + '.';
    form.querySelector('.brp-send').disabled = false;
    fillContracts(); fillDays(); what(); out('');
    var at = btn.closest ? (btn.closest('p,div') || btn) : btn;
    at.parentNode.insertBefore(form, at.nextSibling);
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', form.id);
    try { form.commodity.focus(); } catch (e) {}
    loadPost();
  }
  var postP = null;
  function loadPost() {
    if (window.agsistFormPost) return Promise.resolve(window.agsistFormPost);
    if (postP) return postP;
    postP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = FORM_POST; s.async = true;
      s.onload = function () { window.agsistFormPost ? resolve(window.agsistFormPost) : reject(new Error('no form')); };
      s.onerror = function () { postP = null; reject(new Error('no form')); };
      document.head.appendChild(s);
    });
    return postP;
  }
  function send(e) {
    e.preventDefault();
    if (form._gotcha.value) { out('Thank you.', 'good'); return; }
    var r = check({ elevator: owner && owner.getAttribute('data-bid-report'), commodity: form.commodity.value,
      what: form.querySelector('input[name=what]:checked').value, cash: form.cash.value, basis: form.basis.value,
      contract: form.contract.value, delivery: form.delivery.value, offered: form.offered.value, zip: form.zip.value }, today());
    if (r.error) { out(r.error, 'bad'); return; }
    var btn = form.querySelector('.brp-send');
    btn.disabled = true;
    out('Sending...');
    loadPost().then(function (post) { return post('bid-report', r.data); }).then(function (x) {
      if (x && x.queued) out('Kept on this device: the site’s form did not answer, so it goes the next time you open AGSIST. Nothing shows until it is checked.', 'good');
      else out('Thank you. It shows here once it is checked, for 3 days from the day it was offered.', 'good');
    }, function () {
      btn.disabled = false;
      out('Not sent. Check the numbers and try again in a few minutes.', 'bad');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button[data-bid-report]') : null;
    if (b) { e.preventDefault(); open(b); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && owner && form && form.contains(document.activeElement)) close(); });
})();
