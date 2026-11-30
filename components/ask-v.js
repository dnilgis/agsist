/* ask-v.js (2026-11-30, fx/sharper-asks): the county asks with new wording, and their own count.

   A page marks an ask it reworded with data-ask-v="ask-v2-<page type>". Three page types carry it: ARC/PLC county
   pages and Atlas county pages (the attribute), and county rain pages (no attribute: those pages sit at their size
   budget, so the file knows the ask by its topic, rain-month:<fips>, and counts it as ask-v2-rain). This file does
   two things for each such ask:

   1. Count it under its own tag, so the new wording can be read apart from the old. Two GA4 events, the tag
      in the event name (no custom dimension needed): <tag>_shown, once per page view when half the ask is on
      screen, and <tag>_signup, when the ask took an address. Both carry ask_id, the same id the older
      ask_shown / email_signup / notice_signup events use (components/signup-ask.js), so the two can be laid
      side by side. The older events and the sources the worker stores (by_source) are not touched.
   2. ARC/PLC county pages only (data-ask-county): write the county's line over the generic reminder before
      components/signup-ask.js draws it. It picks the deadline the way signup-ask.js does (the first one whose
      reminder day, a week before, is still ahead), and then gives the ask its topic arcplc:<date> and its words,
      as a plain topic ask. The reminder email for a signup made on a county page links that county's numbers
      and its one-page counter sheet (scripts/send_notice.py arcplc_parts), which is what the line says.
      Anything missing or late and signup-ask.js draws the generic reminder, so the ask never goes blank.

   A page without the mark loads none of this. No cookie, no storage, no network. */
(function () {
  var els = document.querySelectorAll('[data-ask-v],[data-signup-ask][data-topic^="rain-month:"]');
  if (!els.length) return;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function ev(name, p) { try { if (typeof window.gtag === 'function') window.gtag('event', name, p); } catch (e) {} }
  function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function md(d) { return MON[d.getMonth()] + ' ' + d.getDate(); }
  function slug() { return (location.pathname.replace(/\/+$/, '').replace(/^\//, '').replace(/\.html$/, '') || 'home').slice(0, 54); }

  /* the county's reminder: the first deadline whose reminder day is still ahead (signup-ask.js arcplc()) */
  function arc(el) {
    var county = el.getAttribute('data-ask-county');
    if (!county || !el.hasAttribute('data-deadlines') || el.getAttribute('data-sa-ready')) return;
    var ds = String(el.getAttribute('data-deadlines') || '').split(/\s+/), now = Date.now();
    for (var i = 0; i < ds.length; i++) {
      var d = day(ds[i]); if (!d) continue;
      var r = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7);
      if (r.getTime() <= now) continue;
      el.setAttribute('data-signup-ask', 'Email me a week before the ' + md(d) + ' signup deadline, with a link to ' + county + '’s ARC/PLC counter sheet.');
      el.setAttribute('data-topic', 'arcplc:' + ds[i]);
      el.setAttribute('data-btn', 'Email me');
      el.setAttribute('data-ok', 'Done. On ' + md(r) + ' I’ll email you the ' + md(d) + ' deadline, ' + county + '’s numbers and its one-page counter sheet to print.');
      el.setAttribute('data-note', 'One email, then nothing more about this deadline. Stop any time.');
      el.removeAttribute('data-deadlines');
      return;
    }
  }

  Array.prototype.forEach.call(els, function (el) {
    var tag = String(el.getAttribute('data-ask-v') || 'ask-v2-rain').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
    if (!tag) return;
    arc(el);
    var sentShown = false, sentDone = false, io = null;
    function id() { return el.getAttribute('data-sa-id') || (el.tagName === 'FORM' ? 'page:' + slug() + '|watch' : ''); }
    function shown() { var a = id(); if (sentShown || !a) return; sentShown = true; ev(tag + '_shown', { ask_id: a }); }
    function done() { var a = id(); if (sentDone || !a) return; sentDone = true; ev(tag + '_signup', { ask_id: a }); }
    function watchSeen() {
      if (io || sentShown || !id()) return;
      if (!('IntersectionObserver' in window)) { shown(); return; }
      io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); shown(); } });
      }, { threshold: 0.5 });
      io.observe(el);
    }
    watchSeen();
    if (!window.MutationObserver) return;
    new MutationObserver(function () {
      watchSeen();
      if (el.getAttribute('data-sa-done') || el.getAttribute('data-ask-done')) done();
    }).observe(el, { attributes: true, attributeFilter: ['data-sa-id', 'data-sa-done', 'data-ask-done'] });
  });
})();
