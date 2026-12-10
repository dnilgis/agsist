/* components/rp-gift-up.js -- the Rain Print gift card just under the answer, through the framed order-by date.
   Only /custom-rates still carries the card (by hand, with its date check and components/rp-gift-up.css;
   test/rp-gift-up.test.mjs); it hides itself after data-until. This file only checks the page's card against
   data/rain-print.json and counts clicks:
   - promote off, or today outside promote_from..promote_until (America/Chicago): the card is hidden again and the
     page's own deeper Rain Print line comes back (html.rpg-on is removed);
   - the framed price and the order-by date in the card are made to match the data;
   - a click sends rain_print_promo_click, placement gift-up, with the page's source tag.
   No timer, no count, no pop-up. Nothing here moves a box: the card's room is reserved. */
(function (root) {
  'use strict';
  var ISO = /^\d{4}-\d{2}-\d{2}$/, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function chicagoToday(now) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now || new Date()); }
    catch (e) { return (now || new Date()).toISOString().slice(0, 10); }
  }
  function shortDate(iso) { var p = iso.split('-').map(Number); return MON[p[1] - 1] + ' ' + p[2]; }
  // true while the card should show
  function isOn(cfg, today) {
    return !!(cfg && cfg.promote === true && ISO.test(cfg.promote_from || '') && ISO.test(cfg.promote_until || '') &&
      ISO.test(today || '') && today >= cfg.promote_from && today <= cfg.promote_until);
  }
  var api = { isOn: isOn, shortDate: shortDate, chicagoToday: chicagoToday };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AgsistRpGiftUp = api;
  var doc = root.document;
  if (!doc || !doc.querySelector) return;
  var box = doc.querySelector('[data-rpg]');
  if (!box) return;
  var a = box.querySelector('a');
  if (a) a.addEventListener('click', function () {
    try { if (typeof root.gtag === 'function') root.gtag('event', 'rain_print_promo_click', { placement: 'gift-up', from: 'gift-up', source: a.getAttribute('data-src') || '', page: root.location.pathname, transport_type: 'beacon' }); } catch (e) {}
  });
  var today = typeof root.AGSIST_TODAY === 'string' && ISO.test(root.AGSIST_TODAY) ? root.AGSIST_TODAY : chicagoToday();
  function off() { box.hidden = true; doc.documentElement.classList.remove('rpg-on'); }
  fetch('/data/rain-print.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (cfg) {
      if (!cfg) return;   // no data file: the page's own check stands
      if (!isOn(cfg, today)) { off(); return; }
      var p = box.querySelector('.rpg-p'), d = box.querySelector('.rpg-d');
      if (p && typeof cfg.framed12x18 === 'number' && cfg.framed12x18 > 0) p.textContent = '$' + cfg.framed12x18;
      if (d && ISO.test(cfg.framed_christmas_cutoff || '')) d.textContent = shortDate(cfg.framed_christmas_cutoff);
    })
    .catch(function () {});
})(typeof window !== 'undefined' ? window : this);
