/* components/rain-print-click.js: counts the click on the one plain link to /rain-print on a state rain page (/rain/<state>) and on
 * the /rain hub (2026-12-01). The link is bare on purpose (robots.txt has "Disallow: /rain-print?", so a ?src= link passes nothing
 * to crawlers); the click is counted here instead, the same way components/rain-county-print.js counts the county pages' links:
 * one rain_print_promo_click with a placement, the source tag and the page's own path, sent as a beacon. A link opts in with
 * data-rp-count="<placement>"; the tag is rain-state or rain. No ZIP, name or place beyond the path. */
(function (root) {
  'use strict';
  var doc = root.document;
  if (!doc || !doc.addEventListener) return;
  var TAGS = { 'state-byline': 'rain-state', 'hub-line': 'rain' };
  function go(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-rp-count]') : null;
    if (!a) return;
    var place = a.getAttribute('data-rp-count');
    if (!TAGS.hasOwnProperty(place) || !/^\/rain-print(?:[?#]|$)/.test(a.getAttribute('href') || '')) return;
    try {
      if (typeof root.gtag === 'function') root.gtag('event', 'rain_print_promo_click', {
        placement: place, src: TAGS[place], page: root.location.pathname, transport_type: 'beacon' });
    } catch (x) {}
  }
  doc.addEventListener('click', go, true);
  doc.addEventListener('auxclick', go, true);
})(typeof window !== 'undefined' ? window : this);
