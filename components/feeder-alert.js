/* Cash feeder cattle price alert (Dec 4, 2026): one box on /feeder-cattle-weight-slide and /cattle-profit-calculator,
 * and on each sale barn page (/cattle-auction/<state>/..., data-page="barn" data-geo="st-<ST>": the box starts on the state).
 *   <div data-feeder-alert data-source="page:feeder-cattle-weight-slide" data-page="slide"></div>
 * It is the site's price alert, not a new list: POST /price-watch-subscribe (subs worker v5.77) with the symbol
 * fc-<s|h><class>-<place>, double opt-in, sent by scripts/send_price_watch.py at most once a week, for the newest
 * week of data/weight-slide.json, only when that class passed the slide's gates. The box starts on what the page
 * shows (steers or heifers, the place, and on the calculator the weight in the open tab) and follows it until the
 * reader changes the box. The price box starts on this week's price for that class when the slide shows one.
 * "Also add" puts the weekly cattle line in the AGSIST Daily (POST /subscribe cattle:true, no reports field, so a new
 * reader is not put on the report-day email); it is never pre-ticked; unticked, nothing goes to /subscribe.
 * data-source is the source tag kept with the alert and the Daily signup. */
(function () {
  'use strict';
  var API = 'https://agsist-api.dnilgis.workers.dev';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var REGIONS = { us: 1, midwest: 1, nplains: 1, splains: 1, southeast: 1, west: 1 };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  var MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function lab(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? MONS[+m[2] - 1] + ' ' + (+m[3]) : ''; }
  function weekWords(w) {
    var a = lab(w.start), b = lab(w.end);
    return a && b ? a + ' to ' + (a.split(' ')[0] === b.split(' ')[0] ? b.split(' ')[1] : b) : '';
  }
  // FNV-1a 32-bit, the homepage's paId: the worker only stores the id the page made
  function pid(s) {
    s = String(s).toUpperCase();
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function symbol(sex, cls, geo) {
    var place = REGIONS[geo] ? geo : String(geo || '').replace(/^st-/, '').toLowerCase();
    return 'fc-' + (sex === 'heifers' ? 'h' : 's') + cls + '-' + place;
  }
  var CSS = '.fa{margin:22px 0;padding:14px 12px;border:1px solid var(--border,#d8d2c4);border-radius:4px;font-family:var(--font-body,Inter,system-ui,sans-serif)}' +
    '.fa h2{font-size:1.05rem;margin:0 0 6px}.fa p{margin:6px 0;font-size:.9rem}.fa-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}' +
    '.fa select,.fa input{font:inherit;font-size:16px;padding:8px;border:1px solid var(--border,#c9c2b3);border-radius:4px;background:var(--bg,#fff);color:var(--text,#14100a);min-height:44px;max-width:100%}' +
    '.fa-p{width:6.5em}.fa-pr{display:inline-flex;gap:6px;align-items:center;white-space:nowrap}.fa-e{flex:1 1 14em;min-width:0}.fa button{font:inherit;min-height:44px;padding:8px 18px;cursor:pointer;border-radius:4px;border:1px solid var(--green,#2f6b3a);background:var(--green,#2f6b3a);color:#fff}' +
    '.fa-now,.fa-m{color:var(--text-muted,#5b5546);font-size:.85rem}.fa-d{display:flex;gap:8px;align-items:flex-start;font-size:.88rem;margin:6px 0}.fa-d input{min-height:auto;margin-top:3px}' +
    '.fa-ok{color:var(--green,#2f6b3a)}@media(max-width:480px){.fa{padding:12px}.fa-row select{flex:1 1 40%}}';

  function mount(el, doc) {
    if (!el || el.getAttribute('data-fa')) return;
    el.setAttribute('data-fa', '1');
    el.style.minHeight = '';   // the page held the box's room until now
    var page = el.getAttribute('data-page') || 'slide', source = String(el.getAttribute('data-source') || 'page:' + location.pathname.replace(/^\/|\.html$/g, '')).slice(0, 60);
    var step = doc.class_lb || 50, classes = doc.classes || [];
    var geos = (doc.geos || []).filter(function (g) { return g && g.id; });
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + '</option>'; };
    var n = Math.floor(Math.random() * 1e6);
    el.className = (el.className ? el.className + ' ' : '') + 'fa';
    el.innerHTML = '<h2>Email me when the sale barn price reaches my number</h2>' +
      '<p>' + (page === 'calc' ? 'The weekly sale barn price this page fills in' : page === 'barn' ? 'The weekly cash price for the state, from all its USDA sale barn reports' : 'The weekly cash price from the slide above') + ', for one class and place. At most one email a week while it is there, until you stop it.</p>' +
      '<form novalidate><div class="fa-row">' +
      '<select id="fa-s' + n + '" class="fa-s" aria-label="Steers or heifers">' + opt('steers', 'Steers') + opt('heifers', 'Heifers') + '</select>' +
      '<select id="fa-c' + n + '" class="fa-c" aria-label="Weight class">' + classes.map(function (c) { return opt(c, c + ' to ' + (c + step - 1) + ' lb'); }).join('') + '</select>' +
      '<select id="fa-g' + n + '" class="fa-g" aria-label="Where">' + geos.map(function (g) { return opt(g.id, g.name); }).join('') + '</select></div>' +
      '<div class="fa-row"><select id="fa-dir' + n + '" class="fa-dir" aria-label="At or above, or at or below">' + opt('above', 'At or above') + opt('below', 'At or below') + '</select>' +
      '<span class="fa-pr"><label for="fa-p' + n + '">$</label><input id="fa-p' + n + '" class="fa-p" type="text" inputmode="decimal" autocomplete="off"><span>a cwt</span></span></div>' +
      '<p class="fa-now" aria-live="polite"></p>' +
      '<div class="fa-row"><input id="fa-e' + n + '" class="fa-e" aria-label="Email" type="email" autocomplete="email" inputmode="email" placeholder="your@email.com">' +
      '<button type="submit">Set alert</button></div>' +
      '<label class="fa-d"><input type="checkbox" class="fa-daily"> Also put the weekly feeder steer price in my free AGSIST Daily email</label>' +
      '<p class="fa-m" role="status" aria-live="polite"></p></form>';
    var S = el.querySelector('.fa-s'), C = el.querySelector('.fa-c'), G = el.querySelector('.fa-g'), D = el.querySelector('.fa-dir'),
      P = el.querySelector('.fa-p'), E = el.querySelector('.fa-e'), M = el.querySelector('.fa-m'), NOW = el.querySelector('.fa-now'), form = el.querySelector('form');
    var touched = { box: false, price: false };

    function cell() {
      var d = doc.data && doc.data[G.value], s = d && d[S.value], i = classes.indexOf(+C.value);
      return s && s.cells && i >= 0 ? s.cells[i] : null;
    }
    function showNow() {
      var c = cell(), wk = doc.week || {};
      if (c && num(c.p)) {
        NOW.textContent = 'This class sold for $' + c.p.toFixed(2) + ' a cwt the week of ' + weekWords(wk) + ', ' + (c.head || 0).toLocaleString('en-US') + ' head at ' + c.barns + ' barns (USDA auction reports).';
        if (!touched.price) P.value = c.p.toFixed(2);
      } else {
        NOW.textContent = 'No price for this class and place this week: too few sales. The alert waits for a week that has one.';
        if (!touched.price) P.value = '';
      }
    }
    function classOf(wt) {
      if (!num(wt) || wt < classes[0] || wt >= classes[classes.length - 1] + step) return null;
      return Math.floor(wt / step) * step;
    }
    // what the page shows: steers or heifers, the place, and on the calculator the weight in the open tab
    function follow() {
      if (touched.box) return;
      var on = document.querySelector('[data-sex][aria-pressed="true"]'), sel = $('ws-geo') || $('pl-geo');
      var sex = 'steers', wt = null, dir = 'above';
      if (page === 'calc') {
        var tab = document.querySelector('[role="tab"][aria-selected="true"]'), t = tab ? tab.getAttribute('aria-controls') : 'cow-calf';
        if (t === 'stocker') { sex = on && on.getAttribute('data-sex') === 'heifers' ? 'heifers' : 'steers'; wt = parseFloat(($('st-sw') || {}).value); }
        else if (t === 'fed-cattle') { wt = parseFloat(($('fd-bw') || {}).value); dir = 'below'; }   // buying feeders: a price at or under
        else wt = parseFloat(($('cc-sw') || {}).value);
      } else if (on) sex = on.getAttribute('data-sex') === 'heifers' ? 'heifers' : 'steers';
      S.value = sex;
      D.value = dir;
      var fixed = el.getAttribute('data-geo');   // a barn page: its state
      if (sel && sel.value && doc.data && doc.data[sel.value]) G.value = sel.value;
      else if (fixed && doc.data && doc.data[fixed]) G.value = fixed;
      var c = page === 'calc' ? classOf(wt) : null;
      if (c === null) c = classes.indexOf(550) >= 0 ? 550 : classes[0];
      C.value = String(c);
      showNow();
    }
    [S, C, G, D].forEach(function (x) { x.addEventListener('change', function () { touched.box = true; touched.price = false; showNow(); }); });
    P.addEventListener('input', function () { touched.price = true; });
    document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-sex],[role="tab"]')) setTimeout(follow, 0); });
    document.addEventListener('change', function (e) { if (e.target && e.target.id && /^(ws-geo|pl-geo|st-sw|fd-bw|cc-sw)$/.test(e.target.id)) setTimeout(follow, 0); });
    document.addEventListener('input', function (e) { if (e.target && e.target.id && /^(st-sw|fd-bw|cc-sw)$/.test(e.target.id)) setTimeout(follow, 0); });
    follow();

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var dollars = parseFloat(String(P.value).replace(/[$,\s]/g, '')), email = (E.value || '').trim();
      if (!(dollars >= 1 && dollars <= 1000)) { M.textContent = 'Enter a price between $1 and $1,000 a cwt.'; P.setAttribute('aria-invalid', 'true'); P.focus(); return; }
      if (!EMAIL_RE.test(email)) { M.textContent = 'Enter a real email address.'; E.setAttribute('aria-invalid', 'true'); E.focus(); return; }
      P.removeAttribute('aria-invalid'); E.removeAttribute('aria-invalid');
      var sym = symbol(S.value, +C.value, G.value), cents = Math.round(dollars * 100), dir = D.value === 'below' ? 'below' : 'above';
      var gname = (G.options[G.selectedIndex] || {}).text || '';
      var label = 'Feeder ' + S.value + ' ' + C.value + ' to ' + (+C.value + step - 1) + ' lb, ' + gname + ' at or ' + dir + ' $' + dollars.toFixed(2);
      var daily = el.querySelector('.fa-daily').checked;
      var btn = form.querySelector('button');
      btn.disabled = true; btn.textContent = 'Sending...'; M.textContent = '';
      post('/price-watch-subscribe', { email: email, pid: pid(sym + '|' + dir + '|' + cents), symbol: sym, direction: dir, target_cents: cents, label: label, source: source }).then(function (res) {
        if (!res.ok) {
          btn.disabled = false; btn.textContent = 'Set alert';
          M.textContent = res.data && res.data.error === 'limit' ? 'This address already has 5 price alerts set, the most one address can hold.'
            : res.status === 0 ? 'Could not reach the alert service. Try again in a minute.' : 'That alert was not accepted. Nothing was saved. Try again in a minute.';
          return;
        }
        var done = function (extra) {
          var q = res.data && res.data.queued === true ? String(res.data.message || '') : '';
          form.innerHTML = '<p class="fa-ok" tabindex="-1">' + esc(q || 'Check your email to confirm the alert. Nothing is sent until you press that link.') + (extra ? ' ' + esc(extra) : '') + '</p>';
          var ok = form.querySelector('.fa-ok'); try { ok.focus({ preventScroll: true }); } catch (x) { ok.focus(); }
        };
        if (!daily) return done('');
        var body = { email: email, source: source, cattle: true };   // only what the box says: the Daily and its cattle line
        var z = window.AgsistSignup && window.AgsistSignup.zip ? String(window.AgsistSignup.zip() || '') : '';
        if (/^\d{5}$/.test(z)) body.zip = z;
        post('/subscribe', body).then(function (r2) {
          if (r2.ok && window.AgsistSignup && window.AgsistSignup.setSignedUp) window.AgsistSignup.setSignedUp();
          done(r2.ok ? 'Check your email to confirm AGSIST Daily. Once you press the link, it carries the weekly cattle line.' : 'The Daily signup did not go through; the alert did.');
        });
      });
    });
  }
  function post(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: !!(r.ok && d && d.ok === true), status: r.status, data: d }; }); },
        function () { return { ok: false, status: 0, data: null }; });
  }
  function start() {
    var els = document.querySelectorAll('[data-feeder-alert]');
    if (!els.length) return;
    if (!document.getElementById('fa-css')) { var st = document.createElement('style'); st.id = 'fa-css'; st.textContent = CSS; document.head.appendChild(st); }
    fetch('/data/weight-slide.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
      if (!d || !d.classes || !d.geos) { Array.prototype.forEach.call(els, function (el) { el.hidden = true; }); return; }
      Array.prototype.forEach.call(els, function (el) { mount(el, d); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
