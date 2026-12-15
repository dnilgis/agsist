/* components/home-signup.js: the home page's one email ask, a slim one-line bar (Dec 2, 2026).
   Same form, route and list as the town page box (components/cb-signup.js): AGSIST Daily with the saved ZIP,
   POST /subscribe through window.AgsistSignup.subscribe. Source "home-local" with a saved place (the words name the
   town, or the ZIP when no town is saved); "home-plain" without one (the words ask for the top local bid).
   It draws synchronously from the saved place in the page's own parse, so nothing moves after paint, and the CSS
   (css/home.css, .hsu) holds its height by width and by wording. It replaces the old hero ask (#hb-ask), which is
   taken out while the bar shows: one ask on the page. A reader already subscribed gets no bar, and the old ask
   keeps its own rule for that case. No address goes to analytics.
   Phone (520 px and under): the bar sits right above the Farmland sales card, inside the jobs, so it is not far down
   the page. Wider: under the first dashboard row, right after the sitewide sponsor line's slot, which keeps its place under the jobs. */
(function () {
  'use strict';
  var slot = document.getElementById('hsu');
  if (!slot) return;
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var subbed = false;
  try { subbed = /(^|;\s*)agsist_subscribed=/.test(document.cookie) || localStorage.getItem('agsist_subscribed') === '1'; } catch (e) {}
  if (subbed) { slot.hidden = true; return; }
  var p = null;
  try { p = window.AgSavedPlace && window.AgSavedPlace.read(); } catch (e) {}
  var zip = p && /^\d{5}$/.test(p.zip || '') ? p.zip : '';
  var town = p && p.town ? p.town : '';
  var where = town || (zip ? 'ZIP ' + zip : '');
  var local = !!where;
  var head = local ? 'Get ' + where + ' bids by email.' : 'Get your top local bid by email every morning.';
  var sub = local ? 'Every morning: the top corn and soybean bids within 50 mi of ' + where + '.' : '';
  slot.className = 'hsu-slot ' + (local ? 'hsu-local' : 'hsu-plain');
  slot.innerHTML = '<form class="hsu" novalidate aria-label="Email signup">'
    + '<p class="hsu-t"><b>' + esc(head) + '</b>' + (sub ? ' <span class="hsu-s">' + esc(sub) + '</span>' : '') + '</p>'
    + '<div class="hsu-r">'
    + '<input type="email" class="hsu-e" autocomplete="email" inputmode="email" placeholder="your@email.com" aria-label="Email address">'
    + '<button type="submit" class="hsu-b">Email me</button></div>'
    + '<p class="hsu-m" role="status"></p></form>';
  /* phone: above the Farmland sales card (the jobs hold it); wider: where the slot sits, under the first row */
  var home = slot.parentNode, nextSib = slot.nextSibling, land = document.getElementById('job-land');
  var mq = window.matchMedia ? window.matchMedia('(max-width:520px)') : null;
  function place() {
    if (!land || !land.parentNode) return;
    if (mq && mq.matches) { if (slot.nextSibling !== land) land.parentNode.insertBefore(slot, land); }
    else if (slot.parentNode !== home) home.insertBefore(slot, nextSib && nextSib.parentNode === home ? nextSib : null);
  }
  place();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', place); else if (mq.addListener) mq.addListener(place); }
  /* the old ask is parsed after this script: a class hides it from the first paint, and it is taken out once parsed */
  document.documentElement.classList.add('hsu-on');
  function dropOld() { var old = document.getElementById('hb-ask'); if (old && old.parentNode) old.parentNode.removeChild(old); }
  dropOld();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dropOld);
  var f = slot.firstChild, em = f.querySelector('.hsu-e'), msg = f.querySelector('.hsu-m'), btn = f.querySelector('.hsu-b');
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var source = local ? 'home-local' : 'home-plain';
  function ga(n, o) { try { if (window.gaEvent) window.gaEvent(n, o); } catch (e) {} }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var email = em.value.trim();
    msg.className = 'hsu-m';
    if (!EMAIL_RE.test(email)) { msg.textContent = 'Check the email address and try again.'; em.setAttribute('aria-invalid', 'true'); return; }
    em.removeAttribute('aria-invalid'); msg.textContent = ''; btn.disabled = true;
    var S = window.AgsistSignup;
    var req = S && S.subscribe ? S.subscribe({ email: email, source: source, zip: zip, zipField: true })
      : fetch('https://agsist-api.dnilgis.workers.dev/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, source: source, reports: true, zip: zip }) })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: !!(r.ok && d && d.ok === true), status: r.status, data: d }; }); }, function () { return { ok: false, status: 0 }; });
    req.then(function (res) {
      btn.disabled = false;
      if (res && res.ok) { msg.className = 'hsu-m ok'; msg.textContent = S && S.okText ? S.okText() : 'Check your email to confirm.'; f.querySelector('.hsu-r').hidden = true; ga('home_local_ok', { source: source }); }
      else msg.textContent = S && S.errText ? S.errText(res) : 'That did not go through. Nothing was saved. Try again in a minute.';
    });
  });
})();
