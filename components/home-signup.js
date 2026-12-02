/* components/home-signup.js: MOCKUP of the home page local email ask (Dec 2, 2026). Not shipped.
   Two variants, picked by ?hs=a (card) or ?hs=b (one-line bar); with no ?hs= it does nothing and the page is unchanged.
   Same form, route and list as the town page box (components/cb-signup.js): AGSIST Daily with the saved ZIP,
   POST /subscribe through window.AgsistSignup.subscribe, source "home-local"; no saved place gets the plain ask
   (source "home-plain"). It draws synchronously from the saved place, so nothing moves after paint.
   The hero ask it replaces (#hb-ask) is hidden while this one shows. No address goes to analytics. */
(function () {
  'use strict';
  var m = /[?&]hs=(a|b)\b/.exec(location.search);
  var slot = document.getElementById('hsu');
  if (!m || !slot) return;
  var V = m[1];
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var subbed = false;
  try { subbed = /(^|;\s*)agsist_subscribed=/.test(document.cookie) || localStorage.getItem('agsist_subscribed') === '1'; } catch (e) {}
  if (subbed) return;
  var p = null;
  try { p = window.AgSavedPlace && window.AgSavedPlace.read(); } catch (e) {}
  var zip = p && /^\d{5}$/.test(p.zip || '') ? p.zip : '';
  var town = p && p.town ? p.town : '';
  var where = town || (zip ? 'ZIP ' + zip : '');
  var local = !!where;
  var head = local ? 'Get ' + where + ' bids by email.' : 'Get your top local bid by email every morning.';
  var sub = local ? 'Every morning: the top corn and soybean bids within 50 mi' + (town ? ' of ' + town : ' of ' + where) + '.' : '';
  var h = '<form class="hsu hsu--' + V + '" novalidate aria-label="Email signup">'
    + '<p class="hsu-t"><b>' + esc(head) + '</b>' + (sub ? ' <span class="hsu-s">' + esc(sub) + '</span>' : '') + '</p>'
    + '<div class="hsu-r">'
    + (local || V === 'b' ? '' : '<input type="tel" class="hsu-z" inputmode="numeric" maxlength="5" autocomplete="postal-code" placeholder="ZIP (optional)" aria-label="ZIP, for your top local bid in the email">')
    + '<input type="email" class="hsu-e" autocomplete="email" inputmode="email" placeholder="your@email.com" aria-label="Email address">'
    + '<button type="submit" class="hsu-b">Email me</button></div>'
    + '<p class="hsu-n">Free. Every email has an unsubscribe link.</p>'
    + '<p class="hsu-m" role="status"></p></form>';
  var css = '.hsu-slot{margin:0}'
    + '.hsu{margin:12px 0 0;font-family:var(--font-body,Inter,system-ui,sans-serif);color:var(--text)}'
    + '.hsu p{margin:0}.hsu-t{font-size:.9375rem;line-height:1.35}.hsu-s{color:var(--text-muted)}'
    + '.hsu-r{display:flex;gap:8px;align-items:stretch}'
    + '.hsu-e,.hsu-z{min-width:0;box-sizing:border-box;min-height:44px;padding:.5rem .7rem;font:inherit;font-size:1rem;color:var(--text);background:var(--surface,#fff);border:1px solid var(--border-2,var(--border));border-radius:var(--r-md,6px)}'
    + '.hsu-e{flex:1 1 auto}.hsu-z{flex:0 0 8.5rem}'
    + '.hsu-e::placeholder,.hsu-z::placeholder{color:var(--text-muted);opacity:1}'
    + '.hsu-e:focus,.hsu-z:focus{outline:2px solid var(--gold);outline-offset:1px;border-color:var(--gold)}'
    + '.hsu-b{flex:none;min-height:44px;padding:.5rem .9rem;font:inherit;font-size:.9375rem;font-weight:700;color:#0a0c0d;background:#d4a23f;border:0;border-radius:var(--r-md,6px);cursor:pointer;white-space:nowrap}'
    + '.hsu-b[disabled]{opacity:.75;cursor:default}'
    + '.hsu-n{font-size:.8125rem;color:var(--text-muted);min-height:1.2em}'
    + '.hsu-m{font-size:.875rem;line-height:1.4;color:var(--red);min-height:1.4em}.hsu-m.ok{color:var(--green);font-weight:700}'
    /* A: a card, two text lines over the form */
    + '.hsu--a{padding:14px 16px;background:var(--surface2,var(--surface));border:1px solid var(--border-2,var(--border));border-left:3px solid var(--gold);border-radius:var(--r-md,6px)}'
    + '.hsu--a .hsu-t{font-size:1.0625rem;margin-bottom:8px}.hsu--a .hsu-t b{display:block;font-size:1.125rem}'
    + '.hsu--a .hsu-r{max-width:34rem}.hsu--a .hsu-m{min-height:0}.hsu--a .hsu-m:empty{display:none}'
    /* B: one line at desktop: words left, form right */
    + '.hsu--b{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;align-items:center;padding:6px 0;border-top:1px solid var(--border-2);border-bottom:1px solid var(--border-2)}'
    + '.hsu--b .hsu-t{grid-column:1;grid-row:1}.hsu--b .hsu-r{grid-column:2;grid-row:1;width:26rem}'
    + '.hsu--b .hsu-n{display:none}.hsu--b .hsu-m{grid-column:1/-1;min-height:0}.hsu--b .hsu-m:empty{display:none}'
    + '@media (max-width:759px){.hsu--b{display:block}.hsu--b .hsu-t{margin-bottom:6px}.hsu--b .hsu-r{width:auto}.hsu-z{flex-basis:6.5rem}}'
    + '@media (max-width:420px){.hsu--a .hsu-r{flex-wrap:wrap}.hsu--a .hsu-e{flex-basis:100%}.hsu--a .hsu-z{flex:1 1 6rem}.hsu--a .hsu-b{flex:1 1 6rem}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  slot.innerHTML = h;
  var old = document.getElementById('hb-ask'); if (old) old.hidden = true, old.style.display = 'none';
  var f = slot.firstChild, em = f.querySelector('.hsu-e'), zi = f.querySelector('.hsu-z'), msg = f.querySelector('.hsu-m'), btn = f.querySelector('.hsu-b');
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var source = local ? 'home-local' : 'home-plain';
  function ga(n, o) { try { if (window.gaEvent) window.gaEvent(n, o); } catch (e) {} }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var email = em.value.trim(), z = zip || (zi ? zi.value.trim() : '');
    msg.className = 'hsu-m';
    if (!EMAIL_RE.test(email)) { msg.textContent = 'Check the email address and try again.'; em.setAttribute('aria-invalid', 'true'); return; }
    if (zi && z && !/^\d{5}$/.test(z)) { msg.textContent = 'ZIP is five digits, or leave it blank.'; return; }
    em.removeAttribute('aria-invalid'); msg.textContent = ''; btn.disabled = true;
    var S = window.AgsistSignup;
    var req = S && S.subscribe ? S.subscribe({ email: email, source: source, zip: z, zipField: true })
      : fetch('https://agsist-api.dnilgis.workers.dev/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, source: source, reports: true, zip: z }) })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: !!(r.ok && d && d.ok === true), status: r.status, data: d }; }); }, function () { return { ok: false, status: 0 }; });
    req.then(function (res) {
      btn.disabled = false;
      if (res && res.ok) { msg.className = 'hsu-m ok'; msg.textContent = S && S.okText ? S.okText() : 'Done. Check your email.'; f.querySelector('.hsu-r').hidden = true; ga('home_local_ok', { variant: V }); }
      else msg.textContent = S && S.errText ? S.errText(res) : 'That did not go through. Nothing was saved. Try again in a minute.';
    });
  });
})();
