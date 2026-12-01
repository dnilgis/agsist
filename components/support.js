/* Support AGSIST. 2026-12-01. A27, A28 in notes/RULES.md.

   One config, data/support.json: a Stripe Payment Link per amount ($25, $50, $100 a year, one time), null until
   the owner pastes it. While no link is real, this file draws nothing at all: no box, no heading, no "coming soon".
   Where it shows (and nowhere else): the bottom of the tool pages listed in the config, and a section on /about.
   The Daily's footer line is the same switch on the email side (scripts/support_ask.py).
   Never beside a sponsor spot: a box that would sit within a screen of a filled sponsor spot is removed.
   Counts: GA4 support_click (amount: 25, 50, 100 or once; placement: tool or about) and support_landing, when a
   gift returns to /about?support=thanks (set that as each Payment Link's confirmation page in Stripe). */
(function () {
  'use strict';
  if (window.AgsistSupport) return;
  window.AgsistSupport = { _v: 1 };

  var doc = document;
  var path = location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
  if (path.length > 1) path = path.replace(/\/$/, '');
  var ABOUT = path === '/about';
  var NEVER = /rain-print|rain-gauge|gift|sponsor/;
  if (NEVER.test(path)) return;

  var AMOUNTS = [['25', '$25 a year'], ['50', '$50 a year'], ['100', '$100 a year'], ['once', 'Give once']];
  var STRIPE = /^(buy|donate|checkout)\.stripe\.com$/;

  function ga(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params); } catch (e) { /* counting never breaks a page */ }
  }
  function goodLink(u) {
    try {
      var a = new URL(String(u), location.href);
      return a.protocol === 'https:' && STRIPE.test(a.hostname) ? a : null;
    } catch (e) { return null; }
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* landing from Stripe: counted once per visit, even before the config is read */
  var thanks = ABOUT && /[?&]support=thanks(&|$)/.test(location.search);
  if (thanks) {
    var seen = false;
    try { seen = sessionStorage.getItem('ag_support_landing') === '1'; sessionStorage.setItem('ag_support_landing', '1'); } catch (e) { /* none */ }
    if (!seen) ga('support_landing', { placement: 'about' });
  }

  var CSS = '.ag-support{box-sizing:border-box;max-width:1100px;margin:2rem auto 1rem;padding:1rem 1.1rem;border:1px solid var(--border,#d8d3c4);border-radius:6px;color:var(--text,inherit);font-size:.95rem;line-height:1.6}' +
    '.ag-support.ag-support-about{max-width:none;margin:1.2rem 0}' +
    '.ag-support p{margin:0 0 .7rem}.ag-support p:last-child{margin-bottom:0}' +
    '.ag-support-row{display:flex;flex-wrap:wrap;gap:.5rem;margin:.2rem 0 .8rem}' +
    '.ag-support-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.4rem 1rem;border:1px solid var(--gold,#b8791b);border-radius:6px;color:var(--text,inherit);text-decoration:none;font-weight:600;background:transparent}' +
    '.ag-support-btn.ag-support-main{background:var(--gold,#b8791b);color:var(--on-gold,#111)}' +
    '.ag-support-btn:focus-visible{outline:2px solid var(--gold,#b8791b);outline-offset:2px}' +
    '.ag-support small{display:block;color:var(--text-muted,inherit);font-size:.82rem;line-height:1.5}' +
    '@media print{.ag-support{display:none!important}}';

  function buttons(live, placement) {
    var main = live[0][0] === '25' ? '25' : live[0][0];
    return '<div class="ag-support-row">' + live.map(function (x) {
      var u = x[2];
      u.searchParams.set('client_reference_id', 'sup_' + placement);
      return '<a class="ag-support-btn' + (x[0] === main ? ' ag-support-main' : '') + '" data-amount="' + x[0] +
        '" href="' + esc(u.href) + '" rel="noopener">' + esc(x[1]) + '</a>';
    }).join('') + '</div>';
  }
  function wire(root, placement) {
    root.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-amount]') : null;
      if (a) ga('support_click', { amount: a.getAttribute('data-amount'), placement: placement, page: path });
    });
  }
  function addCss() {
    if (doc.getElementById('ag-support-css')) return;
    var st = doc.createElement('style'); st.id = 'ag-support-css'; st.textContent = CSS; doc.head.appendChild(st);
  }

  function tool(live, cfg) {
    if (cfg.tool_pages === false) return;
    var pages = Array.isArray(cfg.pages) ? cfg.pages : [];
    if (pages.indexOf(path) < 0) return;
    var main = doc.querySelector('main');
    if (!main || doc.getElementById('support')) return;
    addCss();
    var box = doc.createElement('aside');
    box.className = 'ag-support'; box.id = 'support'; box.setAttribute('aria-label', 'Support AGSIST');
    box.innerHTML = '<p>AGSIST is free and has no ad networks. If this page saved you a phone call, you can help pay for it.</p>' +
      buttons(live, 'tool') +
      '<small>A yearly gift renews once a year. AGSIST is a business, not a charity, so a gift is not tax deductible. <a href="/about#support">What the money pays for</a>.</small>';
    main.appendChild(box);
    wire(box, 'tool');
    /* never beside a sponsor spot: a filled one within a screen above this box takes it off */
    var top = box.getBoundingClientRect().top;
    var sp = doc.querySelectorAll('.ag-sponsor-ribbon,[data-slot],.geo-sponsor,.ag-geo-spot');
    for (var i = 0; i < sp.length; i++) {
      var r = sp[i].getBoundingClientRect();
      if (sp[i] === box || !sp[i].textContent.trim() || r.height < 2) continue;
      if (top - r.bottom < Math.max(window.innerHeight, 700) && r.bottom <= top + 1) { box.remove(); return; }
    }
  }

  function about(live) {
    if (!ABOUT || doc.getElementById('support')) return;
    var hs = doc.querySelectorAll('main h2'), at = null;
    for (var i = 0; i < hs.length; i++) if (/^what.s new/i.test(hs[i].textContent.trim())) at = hs[i];
    if (!at) return;
    addCss();
    var s = doc.createElement('section');
    s.id = 'support'; s.className = 'ag-support ag-support-about'; s.setAttribute('aria-labelledby', 'support-h');
    s.innerHTML = '<h2 id="support-h" style="margin-top:0">Help pay for AGSIST</h2>' +
      (thanks ? '<p><b>Thank you.</b> It arrived, and I read every one.</p>' : '') +
      '<p>AGSIST is free and has no ad networks. The bills I can name: Claude, which helps me check the numbers and write the Daily, is about $200 a month. Brevo, which sends the Daily, is $9. Cloudflare is about $5. With a few smaller tools the total is near $500 a month, and right now the site brings in less than that.</p>' +
      '<p>If AGSIST has saved you time or money, you can chip in once or every year. You get the same site as everyone else, and nothing changes if you never do.</p>' +
      buttons(live, 'about') +
      '<small>A yearly gift renews once a year, and the receipt Stripe emails you has a link to stop it. AGSIST is a business, not a charity, so a gift is not tax deductible. Stripe takes the payment; I never see your card.</small>';
    at.parentNode.insertBefore(s, at);
    wire(s, 'about');
  }

  function go(cfg) {
    if (!cfg || typeof cfg !== 'object' || !cfg.links) return;
    var live = [];
    AMOUNTS.forEach(function (a) { var u = goodLink(cfg.links[a[0]]); if (u) live.push([a[0], a[1], u]); });
    if (!live.length) return;          /* nothing set: nothing shows */
    if (ABOUT) about(live); else tool(live, cfg);
  }

  function start() {
    try {
      fetch('/data/support.json', { credentials: 'omit', cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (c) { try { go(c); } catch (e) { /* a broken box is no box */ } })
        .catch(function () { /* offline or blocked: nothing shows */ });
    } catch (e) { /* no fetch: nothing shows */ }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
