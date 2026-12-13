/* elevator-alert.js: one short dated line when many elevators in a state did the same thing on one day.
   Reads /data/elevator-alerts.json (scripts/elevator_alert.py, after each weekday's bid snapshot). On /cash-bids
   (data-elevator-alert="all") it lists every state's lines for the newest day; on a state page
   (data-elevator-alert="IA") only that state's. Lines older than MAX_AGE_DAYS are not shown, and nothing shows on a
   day with no line. The file never names an elevator; this script only places its sentences. */
(function () {
  'use strict';
  var MAX_AGE_DAYS = 4;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayCT() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function ageDays(day, today) {
    var a = Date.parse(day + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z');
    return isNaN(a) || isNaN(b) ? Infinity : Math.round((b - a) / 864e5);
  }
  function pick(doc, want, today) {
    if (!doc || !doc.day || !Array.isArray(doc.lines) || ageDays(doc.day, today) > MAX_AGE_DAYS) return [];
    return doc.lines.filter(function (l) { return l && l.line && (want === 'all' || l.state === want); });
  }
  function fill(el, lines) {
    if (!lines.length) return;
    var all = el.getAttribute('data-elevator-alert') === 'all';
    el.innerHTML = (all ? '<h2 class="ea-h">Across the elevator network</h2>' : '')
      + lines.map(function (l) { return '<p class="ea-line">' + esc(l.line) + '</p>'; }).join('')
      + '<p class="ea-how">Counted from the elevators AGSIST reads each weekday, each against its own bid at the '
      + 'reading before (Friday\'s on a Monday), same delivery and futures month. No elevator is named.</p>';
    el.hidden = false;
  }
  function css() {
    if (document.getElementById('ea-css')) return;
    var s = document.createElement('style');
    s.id = 'ea-css';
    s.textContent = '.ea-news{margin:1rem 0;padding:.7rem .9rem;border-left:3px solid var(--gold,#c9a227);'
      + 'background:var(--bg2,rgba(127,127,127,.08));border-radius:4px}.ea-h{font-size:1rem;margin:0 0 .4rem}'
      + '.ea-line{margin:.2rem 0;line-height:1.45}.ea-how{margin:.4rem 0 0;font-size:.82rem;opacity:.8}';
    document.head.appendChild(s);
  }
  function run() {
    var els = document.querySelectorAll('[data-elevator-alert]');
    if (!els.length || !window.fetch) return;
    fetch('/data/elevator-alerts.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        var today = todayCT();
        css();
        for (var i = 0; i < els.length; i++) fill(els[i], pick(doc, els[i].getAttribute('data-elevator-alert'), today));
      })
      .catch(function () { /* no file, no line */ });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { pick: pick, ageDays: ageDays, esc: esc };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  }
}());
