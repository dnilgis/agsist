/* components/rp-line.js -- one Rain Print line for the place on the page,
   through Christmas (Nov 20, 2026, the owner: put the print in front of the
   people already here). It names the page's own place and year, the price,
   and the approved Christmas answer for this year's print: a gift card under
   the tree now, the print in January (the county rain pages' own words).

   WIRING: one plain (not deferred) script tag where the line goes, after the
   page's answer, never above it:
     <script src="/components/rp-line.js?v=3" data-src="town" data-name="Ackley" data-place="Ackley, IA"></script>
   data-src   the source tag the link carries (src=<tag>), for the counts
   data-name  the place in the words ("Ackley's 2026 rain"); none = "Your farm's"
   data-place the place Rain Print draws; none = the reader's saved ZIP, if any
   data-ll    "lat,lon" the page's own center (the town pages), sent as ll= so /rain-print
              searches for stations there, as the county rain pages' links do
   From data/rain-print.json, written into the tag by the builder (Dec 6, 2026: the
   town line offers last year's print for the town through the framed order-by date):
   data-price print12x18   data-framed framed12x18   data-framed-until framed_christmas_cutoff
   data-print-until print_christmas_cutoff   data-late-until late_until
   data-last cash_bids_line_last_day (the print's last day, #954)
   It writes the line just before itself while the page is still being read,
   so the line is there at the first paint and nothing moves (no fetch, no
   late fill). Outside FROM..UNTIL nothing is written and no space is taken.

   PAGES: the cash bid town pages (scripts/build_cash_bid_pages.py) and
   /field-rain. The county rain pages carry their own sell block and Fast
   Facts its own link; test/rp-line.test.mjs holds the list.

   WORDS BY DAY (America/Chicago, dates compared as text):
     Nov 1 through data-framed-until: last year's print framed for Christmas,
       "Ackley's 2025 rain, framed for the wall: $89, shipping included. Order by
       Dec 9 and it arrives for Christmas." (link year= last year);
     data-print-until's own day, when it is after the framed date: last year's
       print and the last-day words from the data;
     then through data-late-until (FROM..UNTIL without the data): this year's
       print as a gift card now, the print in January (the late words);
     any other day: the plain year-round line for last year's print.
   The year offered is always the last complete year, from the clock. PRICE is
   print12x18, used only when the tag carries no data-price (a page built
   before Dec 6, 2026).

   One Rain Print line a page: while this line shows, the page's own
   after-content gift line ([data-rain-print-promo], not the gauge line)
   stays hidden. No countdown, no badge, no pop-up. Pure helpers on
   window.AgsistRpLine. */
(function (root) {
  'use strict';
  var FROM = '2026-11-01', UNTIL = '2026-12-24', PRICE = 45;
  var ISO = /^\d{4}-\d{2}-\d{2}$/, SRC = /^[a-z0-9-]{1,24}$/, LL = /^-?\d{1,2}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?$/;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function chicagoToday(now) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now || new Date()); }
    catch (e) { return (now || new Date()).toISOString().slice(0, 10); }
  }
  // the gift season the late words belong to (the hidden gift line's season too)
  function inWindow(today) { return ISO.test(today || '') && today >= FROM && today <= UNTIL; }
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  // the line's own apostrophe is the curly one (Albany’s), so words from the tag take it too: never a straight and a curly in one line
  var curly = function (s) { return String(s).replace(/'/g, '\u2019'); };
  var iso = function (d) { return ISO.test(d || '') ? d : ''; };
  var money = function (n) { n = +n; return n > 0 && n < 1000 && Math.round(n) === n ? n : 0; };
  // which words today: 'framed', 'last', 'late' or 'plain'
  function phase(o, today) {
    if (!ISO.test(today || '')) return '';
    var y = today.slice(0, 4), fu = iso(o.framedUntil), pu = iso(o.printUntil), lu = iso(o.lateUntil);
    var season = today >= y + '-11-01';
    if (fu && season && fu.slice(0, 4) === y && today <= fu && money(o.framed)) return 'framed';
    if (fu && pu && pu > fu && today === pu && String(o.last || '').trim() && pu.slice(0, 4) === y) return 'last';
    if (fu || pu || lu) {
      var after = pu > fu ? pu : fu, end = lu && lu <= y + '-12-24' ? lu : y + '-12-24';
      if (season && (!after || after.slice(0, 4) !== y || today > after) && today <= end) return 'late';
      return 'plain';
    }
    return inWindow(today) ? 'late' : 'plain';
  }
  // the year the line offers: this year's print in the late words, else the last complete year
  function yearFor(o, today) { return phase(o, today) === 'late' ? +today.slice(0, 4) : +today.slice(0, 4) - 1; }
  // the link: the place (or a saved ZIP), the year, the page's center and the source tag
  function href(o, today) {
    var q = [], place = String(o.place || o.zip || '').trim().slice(0, 40);
    if (place) q.push('place=' + encodeURIComponent(place).replace(/%20/g, '+'));
    if (place && ISO.test(today || '')) q.push('year=' + yearFor(o, today));
    if (place && o.place && LL.test(o.ll || '')) q.push('ll=' + o.ll);
    if (SRC.test(o.src || '')) q.push('src=' + o.src);
    return '/rain-print' + (q.length ? '?' + q.join('&') : '');
  }
  function day(d) { return MON[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10)); }
  // the line's html, or '' with no good date
  function html(o, today) {
    var ph = phase(o, today);
    if (!ph) return '';
    var name = curly(String(o.name || '').trim().slice(0, 40)), year = yearFor(o, today), price = money(o.price) || PRICE;
    var who = (name ? esc(name) : 'Your farm') + '’s ' + year + ' rain';
    var a = '<a href="' + esc(href(o, today)) + '" data-placement="line-' + esc(SRC.test(o.src || '') ? o.src : 'page') + '">';
    if (ph === 'framed') return a + who + ', framed for the wall</a>: $' + money(o.framed) + ', shipping included. Order by ' + day(o.framedUntil) + ' and it arrives for Christmas.';
    if (ph === 'last') return a + who + ' as a Rain Print</a>, $' + price + '. ' + esc(curly(String(o.last).trim()));
    if (ph === 'late') return a + who + ' as a Rain Print</a>, from $' + price + '. Give it for Christmas: a card to give now, the print in January.';
    return a + who + ', drawn as a print for the wall</a>, from $' + price + '.';
  }
  var CSS = '.rpl{margin:1.2rem 0 .8rem;font-size:.9rem;line-height:1.5;color:var(--text-dim)}' +
    '.rpl a{color:var(--brand);text-decoration:underline;text-underline-offset:2px}' +
    'html.rpl-on [data-rain-print-promo]:not([data-rain-print-promo="gauge"]){display:none!important}';
  // the tap is counted as every Rain Print placement counts it (components/rain-print-click.js): one
  // rain_print_promo_click with the placement, the source tag and the page's own path, sent as a beacon
  function track(a, o) {
    var go = function () {
      try {
        if (typeof root.gtag === 'function') root.gtag('event', 'rain_print_promo_click', {
          placement: a.getAttribute('data-placement') || '', src: SRC.test(o.src || '') ? o.src : '', page: root.location.pathname, transport_type: 'beacon' });
      } catch (e) {}
    };
    a.addEventListener('click', go);
    a.addEventListener('auxclick', go);
  }

  var api = { FROM: FROM, UNTIL: UNTIL, PRICE: PRICE, chicagoToday: chicagoToday, inWindow: inWindow, phase: phase, yearFor: yearFor, href: href, html: html };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AgsistRpLine = api;

  var doc = root.document, me = doc && doc.currentScript;
  // window.AGSIST_TODAY ("YYYY-MM-DD"): set only by tests (an init script), to run a page on a given day
  var today = typeof root.AGSIST_TODAY === 'string' && ISO.test(root.AGSIST_TODAY) ? root.AGSIST_TODAY : chicagoToday();
  if (!me || !me.parentNode) return;
  var at = function (k) { return me.getAttribute('data-' + k) || ''; };
  var o = { src: at('src'), name: at('name'), place: at('place'), ll: at('ll'), price: at('price'), framed: at('framed'),
    framedUntil: at('framed-until'), printUntil: at('print-until'), lateUntil: at('late-until'), last: at('last') };
  if (!o.place) {
    try { var s = JSON.parse(root.localStorage.getItem('agsist-wx-loc') || 'null'); if (s && /^\d{5}$/.test(s.zip || '')) o.zip = s.zip; } catch (e) {}
  }
  var h = html(o, today);
  if (!h) return;
  if (!doc.getElementById('rpl-css')) {
    var st = doc.createElement('style'); st.id = 'rpl-css'; st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }
  var p = doc.createElement('p');
  p.className = 'rpl';
  p.innerHTML = h;
  me.parentNode.insertBefore(p, me);
  doc.documentElement.classList.add('rpl-on');
  var a = p.querySelector('a');
  if (a) track(a, o);
})(typeof window !== 'undefined' ? window : this);
