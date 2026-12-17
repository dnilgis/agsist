/* components/rain-county-xmas.js -- the Christmas words in the Rain Print sell block of every county rain page
   (Dec 11, 2026). The pages are a generated set built from the day their numbers run to, so a page built on Dec 10 still
   said "Last year's print (2025) comes by Christmas if you order it as a print by Dec 10" on Dec 11 and after. The words
   are now chosen at view time, by the Chicago date, from the Christmas order-by days in data/rain-print.json:
     - Oct 1 of the cutoffs' year through the later cutoff: last year's print comes by Christmas if ordered by the dates
       still ahead, with two buttons (Last year, by Christmas; This year, in January);
     - the day after, through Dec 25: what still works leads (Dec 17, 2026, owner: "Give it today: a card by email now, the
       print in January."), then past years ordered now arrive after Christmas (as /rain-print says), one button;
     - any other day, or dates for another year: the normal words, one button.
   The page bakes words that are true after the cutoff (scripts/build_county_rain.py, never the Christmas promise) and the
   two dates as data-framed-until and data-print-until on .rc-sell, written from data/rain-print.json when it was built.

   WIRING: one plain (not deferred) script tag right after the .rc-sell block, so the words are set while the page is
   still being read, before the first paint (nothing moves):
     <script src="/components/rain-county-xmas.js?v=4"></script>
   It then reads data/rain-print.json itself and sets the words again only when the file's dates differ from the page's
   (a page built before the dates changed); a cutoff the file no longer holds counts as none, so the normal words show.
   A failed read keeps the page's dates.
   window.AGSIST_TODAY ("YYYY-MM-DD") is set only by tests. Pure helpers on window.AgsistRcXmas (and module.exports). */
(function (root) {
  'use strict';
  var ISO = /^\d{4}-\d{2}-\d{2}$/, Q = '’';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDate(iso) { return MON[+iso.slice(5, 7) - 1] + ' ' + (+iso.slice(8, 10)); }
  // 'xmas', 'late' or '' for the day t, the page's year and the two cutoffs (framed, print); the same rule as
  // build_county_rain.xmas_sell_state
  function state(t, year, f, p) {
    year = String(year);
    if (![t, f, p].every(function (x) { return ISO.test(x || ''); }) || f.slice(0, 4) !== year || p.slice(0, 4) !== year) return '';
    if (t < year + '-10-01' || t > year + '-12-25') return '';
    return t <= (f > p ? f : p) ? 'xmas' : 'late';
  }
  // the order-by words for the dates still ahead (build_county_rain.xmas_last_by)
  function by(t, f, p) {
    var fo = t <= f, po = t <= p;
    return fo && po ? 'framed by ' + shortDate(f) + ', or as a print by ' + shortDate(p)
      : po ? 'as a print by ' + shortDate(p) : fo ? 'framed by ' + shortDate(f) : '';
  }
  function words(st, t, year, f, p) {
    var y = +year, card = 'This year' + Q + 's (' + y + ') is a card to give now, the print in January.';
    if (st === 'xmas') return 'Last year' + Q + 's print (' + (y - 1) + ') comes by Christmas if you order it ' + by(t, f, p) + '. ' + card;
    if (st === 'late') return 'Give it today: a card by email now, the print in January. Past years ordered now arrive after Christmas.';
    return 'Prints of ' + y + ' ship in January, once the full year is in.';
  }
  function chicagoToday() {
    var t = typeof root.AGSIST_TODAY === 'string' && ISO.test(root.AGSIST_TODAY) ? root.AGSIST_TODAY : '';
    if (t) return t;
    try { return new root.Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return ''; }
  }

  /* Sets the block for the day t. Idempotent: it can run again with other dates. */
  function apply(box, t, f, p) {
    var doc = box.ownerDocument, year = box.getAttribute('data-year'), st = state(t, year, f, p);
    var p1 = box.querySelector('p'), ship = box.querySelector('.rc-ship'), sy = box.querySelector('.rc-sy');
    var two = box.querySelector('.rc-two'), mk = (two || p1).querySelector('a.btn:not(.rc-sl)'), ly = box.querySelector('a.rc-sl');
    if (!p1 || !mk) return st;
    if (ship) ship.textContent = words(st, t, year, f, p);
    if (sy) sy.hidden = st === 'xmas';
    if (st === 'xmas') {
      if (!two) {
        two = doc.createElement('p'); two.className = 'rc-two';
        p1.parentNode.insertBefore(two, p1.nextSibling);
        if (mk.previousSibling && mk.previousSibling.nodeType === 3) mk.parentNode.removeChild(mk.previousSibling);
      }
      if (!ly) {   // rc-sl, not rc-ly: rain-county-print.js counts an rc-ly tap as the line under the print's, this one is county-sell
        ly = doc.createElement('a'); ly.className = 'btn btn-primary rc-sl'; ly.href = box.getAttribute('data-ly');
        ly.textContent = 'Last year, by Christmas';
      }
      two.appendChild(ly); two.appendChild(doc.createTextNode(' ')); two.appendChild(mk);
      mk.className = 'btn btn-secondary'; mk.textContent = 'This year, in January';
    } else if (two) {
      p1.appendChild(doc.createTextNode(' ')); p1.appendChild(mk);
      two.parentNode.removeChild(two);
      mk.className = 'btn btn-primary'; mk.textContent = 'Make yours';
    }
    return st;
  }

  var api = { state: state, by: by, words: words, apply: apply, chicagoToday: chicagoToday };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AgsistRcXmas = api;

  var doc = root.document, me = doc && doc.currentScript, box = me && me.previousElementSibling;
  if (!box || !box.classList || !box.classList.contains('rc-sell') || !box.hasAttribute('data-print-until')) return;
  var f0 = box.getAttribute('data-framed-until'), p0 = box.getAttribute('data-print-until'), t = chicagoToday();
  try { apply(box, t, f0, p0); } catch (e) { /* the baked words stay */ }
  if (typeof root.fetch !== 'function') return;
  root.fetch('/data/rain-print.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || typeof j !== 'object') return;   // a failed read keeps the page's dates
    /* Dec 12, 2026: a cutoff the file no longer holds (null, blank, not a date) means the offer was withdrawn: it counts as
       empty, so state() gives '' and the normal words show (as /rain-print's own words do), never the page's baked dates */
    var f = ISO.test(j.framed_christmas_cutoff || '') ? j.framed_christmas_cutoff : '';
    var p = ISO.test(j.print_christmas_cutoff || '') ? j.print_christmas_cutoff : '';
    if (f === f0 && p === p0) return;
    box.setAttribute('data-framed-until', f); box.setAttribute('data-print-until', p);
    apply(box, t, f, p);
  }).catch(function () {});
})(typeof window !== 'undefined' ? window : this);
