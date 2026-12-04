/* Is this your barn? (Dec 4, 2026; subs worker v5.79, kind barn-listing).
 *
 * Each sale barn page (scripts/build_barn_pages.py, scripts/barn_listings.py) carries one link:
 *   <a href="mailto:..." data-barn-listing="<barn id>" data-name="<barn name>">Is this your barn? ...</a>
 * Without this script the link is a plain email to the owner. With it (loaded once, deferred) a tap opens a short
 * form under the link: the regular sale days and time, phone, website, consignment or hauling notes, and a contact
 * email for the owner only. Free. It posts straight to AGSIST's own worker (POST /form), never to the backup form:
 * the owner checks each one on the desk before it shows, and only the worker holds the desk. The checks match the
 * worker's (workers/subs-worker.js FORM_KINDS["barn-listing"]); the worker checks again. An approved listing shows
 * on the page as "Added by the barn on <date>" from the next page build. Nothing here changes the page until the
 * link is pressed, and nothing is stored in the browser.
 */
(function () {
  'use strict';
  var API = 'https://agsist-api.dnilgis.workers.dev/form';
  var MAX = { sale: 120, phone: 30, website: 200, notes: 280 };
  // a barn's id on the site, the worker's BL_BARN_RE (the state may sit in the middle: bowling-green-ky-united)
  var BARN_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
  var form = null, opener = null;

  function strip(v) { return String(v || '').replace(/<[^<>]*>/g, ' ').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function phoneOk(p) { return /^[0-9+().\-\s]+$/.test(p) && p.replace(/\D/g, '').length >= 10; }
  function siteOk(w) {
    if (/["'`\\\s]/.test(w)) return false;
    var u = /^https?:\/\//i.test(w) ? w : 'https://' + w;
    try { var x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.indexOf('.') > 0 && !x.username && !x.password; } catch (e) { return false; }
  }
  function emailOk(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254; }

  function field(id, label, hint, attrs, area) {
    return '<label for="bl-' + id + '">' + label + (hint ? ' <small>' + hint + '</small>' : '') + '</label>' +
      (area ? '<textarea id="bl-' + id + '" name="' + id + '"' + attrs + '></textarea>' : '<input id="bl-' + id + '" name="' + id + '"' + attrs + '>');
  }
  function build(name) {
    var f = document.createElement('form');
    f.className = 'bl-form';
    f.noValidate = true;
    f.setAttribute('aria-label', 'Add your barn’s details');
    f.innerHTML = '<p>Free. Add what a buyer or seller needs to know about <b class="bl-name"></b>. We check each one before it shows, ' +
      'and it shows as added by the barn. It never changes a price or a head count on this page.</p>' +
      field('sale', 'Regular sale day and time', 'e.g. Tuesdays, 11 am', ' maxlength="' + MAX.sale + '" autocomplete="off"') +
      field('phone', 'Phone', '', ' type="tel" maxlength="' + MAX.phone + '" autocomplete="tel"') +
      field('website', 'Website', 'shown as text', ' maxlength="' + MAX.website + '" inputmode="url" autocomplete="url" spellcheck="false"') +
      field('notes', 'Consigning or hauling', '280 characters at most', ' maxlength="' + MAX.notes + '" rows="3"', true) +
      field('email', 'Your email', 'for AGSIST only, never shown', ' type="email" maxlength="254" autocomplete="email" required') +
      '<div class="bl-hp" aria-hidden="true"><label for="bl-gotcha">Leave this empty</label><input id="bl-gotcha" name="_gotcha" tabindex="-1" autocomplete="off"></div>' +
      '<div class="bl-row"><button type="submit">Send for checking</button><button type="button" data-bl-close>Close</button></div>' +
      '<p class="bl-st" role="status" aria-live="polite"></p>';
    f.querySelector('.bl-name').textContent = name || 'your barn';
    f.addEventListener('submit', send);
    f.querySelector('[data-bl-close]').addEventListener('click', close);
    return f;
  }
  function say(t, bad) {
    var s = form.querySelector('.bl-st');
    s.textContent = t;
    s.className = 'bl-st' + (bad ? ' bad' : '');
  }
  function close() {
    if (form && form.parentNode) form.parentNode.removeChild(form);
    if (opener) { opener.setAttribute('aria-expanded', 'false'); opener.focus(); }
    form = null;
  }
  function open(a) {
    if (form && opener === a) { close(); return; }
    if (form) close();
    opener = a;
    form = build(a.getAttribute('data-name'));
    form.setAttribute('data-barn', a.getAttribute('data-barn-listing') || '');
    var host = a.closest('p') || a;
    host.parentNode.insertBefore(form, host.nextSibling);
    a.setAttribute('aria-expanded', 'true');
    form.querySelector('#bl-sale').focus();
  }
  // the post, or the first problem in words (the worker's own rules)
  function check(f) {
    var v = function (n) { return strip(f.elements[n].value); };
    var d = { kind: 'barn-listing', barn: f.getAttribute('data-barn'), sale: v('sale'), phone: v('phone'), website: v('website'),
      notes: v('notes'), email: v('email').toLowerCase(), page: location.pathname.slice(0, 60), _gotcha: f.elements._gotcha.value };
    if (!BARN_RE.test(d.barn)) return 'This page has no barn to add to.';
    if (!d.sale && !d.phone && !d.website && !d.notes) return 'Add a sale day, a phone, a website or a note.';
    for (var k in MAX) if (d[k].length > MAX[k]) return 'That ' + (k === 'sale' ? 'sale day' : k) + ' is too long.';
    if (d.phone && !phoneOk(d.phone)) return 'Check the phone number: 10 digits with the area code.';
    if (d.website && !siteOk(d.website)) return 'Check the website: just the address, like yourbarn.com.';
    if (!emailOk(d.email)) return 'Add your email so we can reach you. It is never shown.';
    ['sale', 'phone', 'website', 'notes'].forEach(function (k) { if (!d[k]) delete d[k]; });
    return d;
  }
  function send(e) {
    e.preventDefault();
    var f = form, d = check(f);
    if (typeof d === 'string') { say(d, true); return; }
    var btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    say('Sending...');
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), signal: ctl ? ctl.signal : undefined,
      referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; });
      })
      .then(function (x) {
        clearTimeout(timer);
        if (form !== f) return;
        if (x.status === 200 && x.j && x.j.ok) {
          f.reset();
          [].forEach.call(f.querySelectorAll('input,textarea,button[type=submit]'), function (el) { el.disabled = true; });
          say('Thank you. We check it by hand, and it shows on this page as added by the barn once it passes.');
          return;
        }
        btn.disabled = false;
        say((x.status === 429 || x.status === 400) && x.j && x.j.error ? 'That did not go through: ' + x.j.error + '.' :
          'That did not go through. Try again later, or email sig@agsist.com.', true);
      }, function () {
        clearTimeout(timer);
        if (form !== f) return;
        btn.disabled = false;
        say('That did not go through. Try again later, or email sig@agsist.com.', true);
      });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-barn-listing]');
    if (!a) return;
    e.preventDefault();
    open(a);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && form) close(); });
})();
