/* Instant report alerts: one line with the number that matters, the minute a report is out. 2026-12-10.

   A page asks with one tag (the reports ticked to start with, space separated):
     <div data-flash-alerts="wasde" data-source="flash:usda-calendar" style="min-height:clamp(280px,calc(467px - 26.8vw),363px)"></div>
   The reader picks any of WASDE, Funds (the CFTC COT report), Crop Progress and Export Sales, then either
     - Email me: POST /notice {email, topic: flash:<kind>, source} once per report ticked (subs worker v5.82),
       its own list per report, never the Daily;
     - Alert this phone: the browser's own push (the service worker, sw.js, shows the line), POST /push-subscribe
       {endpoint, topics}. Offered only when the worker has its keys (GET /push-key) and the browser can do it.
   Nothing is ticked that the page did not name; nothing goes to the Daily. No count, no timer.
   Remembered in this browser: agsist_flash {push: [kinds]} (only which reports this browser gets by push). */
(function () {
  'use strict';
  if (window.AgsistFlash) { window.AgsistFlash.scan(); return; }
  var API = 'https://agsist-api.dnilgis.workers.dev';
  var KINDS = [['wasde', 'WASDE'], ['cot', 'Funds (COT)'], ['crop-progress', 'Crop Progress'], ['export-sales', 'Export Sales']];
  var NAME = { wasde: 'WASDE', cot: 'Funds (COT)', 'crop-progress': 'Crop Progress', 'export-sales': 'Export Sales' };
  var KEY = 'agsist_flash';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var CSS = '.fa-box{border:1px solid var(--border);border-left:3px solid var(--gold);border-radius:var(--r-md,4px);padding:.8rem .95rem;margin:1rem 0;max-width:720px}' +
    '.fa-h{font-weight:700;font-size:1rem;margin:0 0 .35rem}' +
    '.fa-k{display:grid;grid-template-columns:repeat(auto-fill,minmax(7.5rem,1fr));gap:0 .9rem;margin:0 0 .4rem;padding:0;border:0}' +
    '.fa-k label{display:inline-flex;align-items:center;gap:.35rem;min-height:44px;font-size:.92rem;cursor:pointer}' +
    '.fa-k input{width:18px;height:18px;margin:0}' +
    '.fa-row{display:flex;gap:.5rem;align-items:center;flex-wrap:nowrap}' +
    '.fa-row input[type=email]{flex:1;min-width:0;min-height:44px;padding:0 .7rem;font:inherit;border:1px solid var(--border);border-radius:4px;background:transparent;color:inherit}' +
    '.fa-btn{min-height:44px;padding:0 .95rem;font:inherit;font-weight:600;border:1px solid var(--gold);border-radius:4px;background:transparent;color:inherit;cursor:pointer;white-space:nowrap}' +
    '.fa-push{display:flex;align-items:center;gap:.6rem;min-height:44px;margin-top:.45rem;font-size:.88rem}' +
    '.fa-note{font-size:.8rem;color:var(--text-muted);margin:.35rem 0 0;line-height:1.45}' +
    '.fa-msg{font-size:.85rem;min-height:1.2rem;margin:.25rem 0 0}';

  function store() { try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  function ga(name, p) { try { if (typeof window.gtag === 'function') window.gtag('event', name, p); } catch (e) {} }
  function names(t) { return t.map(function (k) { return NAME[k]; }).join(', '); }
  function picked(box) {
    return [].slice.call(box.querySelectorAll('.fa-k input:checked')).map(function (i) { return i.value; });
  }
  function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; }
  function b64u(s) {
    var t = s.replace(/-/g, '+').replace(/_/g, '/'); t += '==='.slice((t.length + 3) % 4);
    var raw = atob(t), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function post(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok && d && d.ok === true, d: d || {}, status: r.status }; }); });
  }
  var keyP = null;
  function pushKey() {
    if (!keyP) keyP = fetch(API + '/push-key').then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && d.ok && typeof d.key === 'string' ? d.key : null; }).catch(function () { return null; });
    return keyP;
  }
  function canPush() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function swReg() {
    return Promise.race([navigator.serviceWorker.ready, new Promise(function (_, no) { setTimeout(function () { no(new Error('sw')); }, 8000); })]);
  }

  function build(box) {
    if (box.getAttribute('data-fa-done')) return;
    box.setAttribute('data-fa-done', '1');
    var start = (box.getAttribute('data-flash-alerts') || '').split(/\s+/);
    var source = (box.getAttribute('data-source') || 'flash:' + location.pathname.replace(/[^a-z0-9-]/gi, '')).slice(0, 60);
    var wrap = el('div', 'fa-box');
    // inside a fold the fold's own heading names it (usda-calendar.html keeps the page short with it closed)
    if (!box.closest('details')) wrap.appendChild(el('p', 'fa-h', 'Instant alert when the report is out'));
    var fs = el('fieldset', 'fa-k');
    var lg = el('legend', '', 'Reports'); lg.style.cssText = 'position:absolute;left:-9999px';
    fs.appendChild(lg);
    KINDS.forEach(function (k) {
      var l = el('label'), i = el('input');
      i.type = 'checkbox'; i.value = k[0]; i.checked = start.indexOf(k[0]) >= 0;
      l.appendChild(i); l.appendChild(document.createTextNode(k[1]));
      fs.appendChild(l);
    });
    wrap.appendChild(fs);
    var form = el('form', 'fa-row');
    var em = el('input'); em.type = 'email'; em.placeholder = 'your@email.com'; em.autocomplete = 'email'; em.setAttribute('aria-label', 'Email address');
    var gotcha = el('input'); gotcha.type = 'text'; gotcha.tabIndex = -1; gotcha.autocomplete = 'off'; gotcha.setAttribute('aria-hidden', 'true');
    gotcha.style.cssText = 'position:absolute;left:-9999px';
    var go = el('button', 'fa-btn', 'Email me'); go.type = 'submit';
    form.appendChild(em); form.appendChild(gotcha); form.appendChild(go);
    wrap.appendChild(form);
    var pushRow = el('div', 'fa-push');
    var pb = el('button', 'fa-btn', 'Alert this phone'); pb.type = 'button'; pb.style.visibility = 'hidden';
    var ps = el('span', '', '');
    pushRow.appendChild(pb); pushRow.appendChild(ps);
    wrap.appendChild(pushRow);
    var msg = el('p', 'fa-msg'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    wrap.appendChild(msg);
    wrap.appendChild(el('p', 'fa-note', 'One line with the number that matters, against the trade guess where we have one, about a minute after the report is out. Free; stop any time.'));
    box.appendChild(wrap);

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var t = picked(wrap), e = String(em.value || '').trim();
      if (!t.length) { msg.textContent = 'Tick at least one report.'; return; }
      if (!EMAIL_RE.test(e)) { msg.textContent = 'That email does not look right.'; return; }
      go.disabled = true; msg.textContent = 'Sending...';
      var done = [], i = 0;
      (function next() {
        if (i >= t.length) {
          go.disabled = false;
          msg.textContent = done.length === t.length ? 'Done. You get one line the minute the next ' + names(done) + ' is out.'
            : done.length ? 'Saved for ' + names(done) + '. The rest did not go through; try again.' : 'That did not go through. Nothing was saved. Try again.';
          return;
        }
        var k = t[i++];
        post('/notice', { email: e, topic: 'flash:' + k, source: source, _gotcha: gotcha.value })
          .then(function (r) { if (r.ok) { done.push(k); ga('notice_signup', { topic: 'flash:' + k, source: source }); } })
          .catch(function () {}).then(next);
      })();
    });

    function showPush(on) {
      pb.style.visibility = 'visible';
      if (on && on.length) { pb.textContent = 'Stop phone alerts'; ps.textContent = 'On here for ' + names(on) + '.'; }
      else { pb.textContent = 'Alert this phone'; ps.textContent = ''; }
    }
    if (!canPush()) {
      pb.remove();
      ps.textContent = /iP(hone|ad)/.test(navigator.userAgent || '') ? 'Phone alerts on iPhone: add AGSIST to your Home Screen first, then open it from there.' : '';
      return;
    }
    pushKey().then(function (key) {
      if (!key) { pb.remove(); return; }
      var on = (store().push || []).filter(function (k) { return NAME[k]; });
      showPush(Notification.permission === 'granted' ? on : []);
      pb.addEventListener('click', function () {
        var cur = (store().push || []);
        pb.disabled = true;
        swReg().then(function (reg) {
          return reg.pushManager.getSubscription().then(function (sub) {
            if (cur.length && sub) {
              return post('/push-unsubscribe', { endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); })
                .then(function () { var o = store(); delete o.push; save(o); showPush([]); msg.textContent = 'Phone alerts stopped here.'; ga('flash_push_off', {}); });
            }
            var t = picked(wrap);
            if (!t.length) { msg.textContent = 'Tick at least one report.'; return null; }
            return Notification.requestPermission().then(function (perm) {
              if (perm !== 'granted') { msg.textContent = 'Alerts are blocked for this site in your browser settings.'; return null; }
              return (sub ? Promise.resolve(sub) : reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) }))
                .then(function (s) { return post('/push-subscribe', { endpoint: s.endpoint, topics: t }); })
                .then(function (r) {
                  if (!r.ok) { msg.textContent = 'That did not go through. Try again.'; return; }
                  var o = store(); o.push = t; save(o); showPush(t);
                  msg.textContent = 'Done. This phone gets one line the minute the next ' + names(t) + ' is out.';
                  ga('flash_push_on', { topics: t.join(' '), source: source });
                });
            });
          });
        }).catch(function () { msg.textContent = 'This browser could not turn alerts on.'; })
          .then(function () { pb.disabled = false; });
      });
    });
  }

  function scan() { [].forEach.call(document.querySelectorAll('[data-flash-alerts]'), build); }
  window.AgsistFlash = { scan: scan };
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
})();
