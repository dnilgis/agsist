/* components/rain-county-print.js: the county's year so far, drawn as a Rain
 * Print, on every county rain page (/rain/<state>/<county>), 2026-10-15.
 *
 * 
 * The page ships only a small placeholder: the plain running-total chart
 * (inline SVG, a few KB) inside <figure id="rc-print" data-...>. Nothing more
 * loads until that figure comes near the screen; then, once:
 *   /data/rain/daily/<st>.json          the chosen stations' days, one file a
 *                                       state (scripts/fetch_county_rain.py)
 *   /components/rain-print-art.js       the art itself (the same file /rain-print draws with)
 *   /components/rain-print.js           the engine's year numbers (RainPrint.derive);
 *                                       its page code runs only on /rain-print
 *   the print's two fonts                /fonts/rp-*.woff2
 * Each is shared and cached, so the second county costs one state file at most.
 * No NOAA call from here: the days are the ones this page was built from.
 *
 * HONEST: the print is drawn only when the days match this page: the same
 * number of days and the same total as the page says (data-days, data-total),
 * no more than 31 unrecorded days (the engine's MISS_BLOCK) and at least 60
 * days in (GIFT_MIN_DAYS). Anything else, or any failure, leaves the plain
 * chart where it is. A year still going is drawn as /rain-print draws it: a
 * PREVIEW band through the last reported day, the rest of the calendar empty.
 * Missing days are gaps; snow is drawn only where the station kept a snowfall
 * record (the engine's rule). No QR, no name: it shows what the print looks
 * like for this county; the button under it makes the reader's own.
 */
(function (root) {
  'use strict';
  var doc = root.document;
  /* mount(fig): the same drawing for any figure carrying these data- fields (2026-10-19:
     /here draws the nearest county station's year with it). It resolves true once the
     print is drawn, false when it is not (the enhanced chart stays). The county page's own
     #rc-print mounts itself, as before. */
  root.AgRainCountyPrint = { unpack: unpack, daysOf: daysOf, usualOf: usualOf, mount: mount, fitDays: fitDays, withStyle: withStyle, clauseState: clauseState };   // for test/rain-county-print.test.mjs
  var ART = '/components/rain-print-art.js?v=25', ENGINE = '/components/rain-print.js?v=107';
  // "Watch it draw" (2026-10-20): loaded only when a reader taps it
  var DRAW = '/components/rain-print-draw.js?v=5';
  var MISS_BLOCK = 31, MIN_DAYS = 60;
  var FONTS = [
    ['Fraunces', '/fonts/rp-fraunces-opsz.woff2', { weight: '300 600' }],
    ['IBM Plex Sans', '/fonts/rp-plex-sans-var.woff2', { weight: '300 600' }],
    ['Fraunces', '/fonts/rp-fraunces-opsz-400i.woff2', { weight: '400', style: 'italic' }],
    ['IBM Plex Sans', '/fonts/rp-plex-sans-400i.woff2', { weight: '400', style: 'italic' }]
  ];

  function script(src, ready) {
    if (ready()) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = doc.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { ready() ? res() : rej(new Error(src)); };
      s.onerror = function () { rej(new Error(src)); };
      doc.head.appendChild(s);
    });
  }
  function fonts() {
    if (!root.FontFace || !doc.fonts) return Promise.resolve();
    return Promise.all(FONTS.map(function (f) {
      try {
        var ff = new root.FontFace(f[0], 'url(' + f[1] + ') format("woff2")', Object.assign({ display: 'swap' }, f[2]));
        doc.fonts.add(ff);
        return ff.load().then(null, function () {});
      } catch (e) { return null; }
    }));
  }

  /* data/rain/daily packing (scripts/county_rain.py pack_days): one token a
     day, M, T, S, or hundredths of an inch with A for a several-day total; a
     token repeated runs as tok*count. Back to ACIS's own strings. */
  function unpack(s) {
    var out = [];
    String(s || '').split(',').forEach(function (t) {
      if (!t) return;
      var k = 1, i = t.indexOf('*');
      if (i > 0) { k = +t.slice(i + 1); t = t.slice(0, i); }
      if (t !== 'M' && t !== 'T' && t !== 'S') {
        var a = /A$/.test(t);
        t = (parseInt(t, 10) / 100).toFixed(2) + (a ? 'A' : '');
      }
      for (var j = 0; j < k; j++) out.push(t);
    });
    return out;
  }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  /* The engine's days, built the way RainPrint's own daily() builds them. */
  function daysOf(RP, year, rec) {
    var p = unpack(rec.p), s = rec.s ? unpack(rec.s) : null, out = [];
    for (var i = 0; i < p.length; i++) {
      var dt = new Date(Date.UTC(year, 0, 1 + i));
      var iso = dt.toISOString().slice(0, 10), x = RP.parsePcpn(p[i]);
      var dy = { date: iso, v: x.v, flag: x.flag, t: null, s: s && s[i] !== undefined ? RP.parsePcpn(s[i]).v : null,
        m: dt.getUTCMonth(), d: dt.getUTCDate(), doy: i };
      // a snowfall trace (T): marked on the print, never counted (2026-10-20, as daily() does)
      if (s && RP.snowTraceRaw && RP.snowTraceRaw(s[i], iso)) dy.sT = true;
      out.push(dy);
    }
    out = out.slice(0, RP.lastRecorded(out) + 1);
    return RP.closeOpenS(out);
  }

  /* The usual-year line (2026-10-16). data-mn is NOAA's normal for each month, summed over the
     days this station reported (the page's own month table), data-usual their sum. Each month's
     figure is spread over that month's reported days, so the month and year usuals the print
     shows are NOAA's own sums; a day with no report adds nothing, as on the page. Null (no line)
     when anything fails to match: a month with a usual but no reported day, a sum that is not the
     page's usual, or no data at all. */
  function usualOf(days, mnText, usual) {
    if (!mnText) return null;
    var mn = String(mnText).split(',').map(Number);
    if (!mn.length || mn.some(function (v) { return !isFinite(v) || v < 0; })) return null;
    var rep = mn.map(function () { return 0; });
    days.forEach(function (x) { if (x.v !== null && x.v !== undefined && x.m < mn.length) rep[x.m]++; });
    for (var m = 0; m < mn.length; m++) if (mn[m] > 0 && !rep[m]) return null;
    var daily = days.map(function (x) {
      return x.v === null || x.v === undefined || x.m >= mn.length || !rep[x.m] ? 0 : mn[x.m] / rep[x.m];
    });
    var cum = [], run = 0;
    daily.forEach(function (v) { run += v; cum.push(run); });
    if (Math.abs(run - (+usual)) > 0.02) return null;
    return { normal: daily.slice(), daily: daily, cum: cum, total: run };
  }

  /* The days file and the page a day apart (Dec 6, 2026): the page is rebuilt after the day's data run while a browser
     can still hold yesterday's days file, or the other way round, and the print (and the buy line under it) used to give
     up on any difference. fitDays(RP, days, D) gives the days to draw, or null:
       - the same count: the same total as the page, as before;
       - the file 1 or 2 days ahead: its first data-days days, which are the page's own days, so every number the page
         prints (total, months, normals) is the print's too; their total must be the page's;
       - the file 1 or 2 days behind (the case seen: a Dec 5 file under a Dec 6 page): the file's days, drawn as the year
         so far through its own last day, with no total above the page's; behind: true, and the caller draws no normal
         (the page's month normals cover days the file lacks, so they cannot be split honestly);
       - anything more apart: null. */
  var DAY_SLACK = 2;
  function fitDays(RP, days, D) {
    var want = +D.days, total = +D.total, gap = days.length - want;
    if (!(want > 0) || !isFinite(total) || Math.abs(gap) > DAY_SLACK) return null;
    if (gap > 0) days = RP.closeOpenS ? RP.closeOpenS(days.slice(0, want)) : days.slice(0, want);
    var d = RP.derive(days);
    if (gap >= 0 ? Math.abs(d.total - total) > 0.011 : d.total > total + 0.011) return null;
    return { days: days, d: d, behind: gap < 0 };
  }

  /* The style the reader sees goes with the Rain Print links on the county page (Dec 6, 2026): the page opens on Roots, so
     its links carry view=r2, and a tap on Staircase or Roots moves every link to that style. /rain-print opens on it, and the
     review sheet names it (components/rain-print.js fromParams: view= sets the style and keeps a hand link's defaults). */
  function withStyle(href, style) {
    if (!/^r[12]$/.test(style || '') || !/^\/rain-print(?:[?#]|$)/.test(href || '')) return href;
    var at = href.indexOf('#'), hash = at < 0 ? '' : href.slice(at), base = at < 0 ? href : href.slice(0, at);
    if (/[?&]view=[^&]*/.test(base)) return base.replace(/([?&])view=[^&]*/, '$1view=' + style) + hash;
    return base + (base.indexOf('?') < 0 ? '?' : '&') + 'view=' + style + hash;
  }
  function styleLinks(style) {
    doc.querySelectorAll('.rc-buy a, .rc-sell a, .h-rp-buy a').forEach(function (a) {
      // only the links that name this print carry a view (the builder writes it); the bare "any year" link stays bare
      var h = a.getAttribute('href') || '';
      if (!/[?&]view=/.test(h)) return;
      var n = withStyle(h, style);
      if (n !== h) a.setAttribute('href', n);
    });
  }

  function mount(fig) {
    if (!fig || !fig.dataset) return Promise.resolve(false);
    var D = fig.dataset;
    var state = null;   // {RP, days, d, preview, ov}
    var lastInput = null, lastStyle = 'r1';
    function draw(style) {
      var A = root.AgRainArt, S = state, year = +D.year;
      if (root.AgRainDraw && root.AgRainDraw.current()) root.AgRainDraw.close();
      lastStyle = style;
      var svg = A.render(lastInput = {
        style: style, year: year, place: D.place, name: '', dedication: '',
        days: S.days, D: S.d, showDry: S.RP.showDry(S.d), axisLen: S.preview ? (isLeap(year) ? 366 : 365) : S.d.n,
        ov: S.ov, ovNote: S.ov ? (D.norm === '1991-2020' ? 'Normal: NOAA 1991 to 2020, on the days reported' : 'Normal: NOAA 30-year, on the days reported') : '',
        showNormals: !!S.ov, loc: { word: 'normal' }, markers: [], records: [], qr: null,
        preview: S.preview ? { last: S.days[S.days.length - 1].date } : null,
        gauge: D.gauge || '', logo: null, watermark: false, bleed: 0, idPrefix: 'rc'
      });
      lastInput = Object.assign({}, lastInput);
      var box = fig.querySelector('.rc-print-art');
      box.innerHTML = svg;
      var el = box.querySelector('svg');
      if (el) { el.removeAttribute('width'); el.removeAttribute('height'); }
      fig.querySelectorAll('button[data-style]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-style') === style ? 'true' : 'false'); });
      if (fig.id === 'rc-print' || fig.id === 'h-rp') styleLinks(style);   // the county page, and Fast Facts' print (its .h-rp-buy link)
    }

    function getDays(reload) {
      return fetch('/data/rain/daily/' + D.st + '.json', reload ? { cache: 'reload' } : undefined).then(function (r) { if (!r.ok) throw new Error('no days'); return r.json(); });
    }
    function go() {
      return Promise.all([
        getDays(false),
        script(ART, function () { return !!root.AgRainArt; }).then(function () { return script(ENGINE, function () { return !!root.RainPrint; }); }),
        fonts()
      ]).then(function (res) {
        var RP = root.RainPrint, year = +D.year;
        var read = function (j) {
          var rec = j && j.counties && j.counties[D.fips];
          return rec && +j.year === year ? daysOf(RP, year, rec) : null;
        };
        var days = read(res[0]);
        // a days file behind the page (a copy held from before the day's run): ask the server once more for today's
        var again = days && days.length < +D.days ? getDays(true).then(read, function () { return null; }) : Promise.resolve(null);
        return again.then(function (fresh) { return fresh && fresh.length > days.length ? fresh : days; });
      }).then(function (days) {
        var RP = root.RainPrint, year = +D.year;
        if (!days) return false;
        // the print must be this page's year: the page's days and total, or a day or two either side (fitDays)
        var fit = fitDays(RP, days, D);
        if (!fit) return false;
        days = fit.days;
        var d = fit.d;
        if (d.missing > MISS_BLOCK || days.length < MIN_DAYS) return false;
        state = { RP: RP, days: days, d: d, preview: days.length < (isLeap(year) ? 366 : 365), ov: fit.behind ? null : usualOf(days, D.mn, D.usual) };
        /* the style the page ships pressed opens first: Roots on county pages (Oct 28 2026),
           Staircase where a figure presses it (/here) or presses none */
        var pre = fig.querySelector('.rc-print-styles [data-style][aria-pressed="true"]');
        draw(pre && pre.getAttribute('data-style') === 'r2' ? 'r2' : 'r1');
        fig.classList.add('rc-print-on');
        fig.hidden = false;   // a figure shipped hidden (Oct 20 to 27 county pages) shows; since Oct 28 the county one ships shown, the chart in it
        var cap = fig.querySelector('.rc-cap-print'), old = fig.querySelector('.rc-cap-chart');
        if (cap) {
          // drawn from a days file behind the page: no normal on the print, so the caption leaves out its sentence about it
          if (fit.behind) { var gi = cap.innerHTML.indexOf(' The gray number'); if (gi > 0) cap.innerHTML = cap.innerHTML.slice(0, gi); }
          cap.hidden = false;
        }
        if (old) old.hidden = true;
        var tg = fig.querySelector('.rc-print-styles');
        if (tg) {
          tg.hidden = false;
          /* Watch it draw: the same print, drawing itself day by day, and a video of it
             (components/rain-print-draw.js). No hail or wind here: the page has no town point. */
          /* the county page ships this button in its (held, invisible) picker row so the row is its
             full height from the first paint (Oct 28: the print moved up under the figures); /here
             gets it made here, as before. Bound once either way. */
          var wb = tg.querySelector('.rc-watch');
          if (!wb) {
            wb = doc.createElement('button');
            wb.type = 'button'; wb.className = 'rc-watch'; wb.textContent = 'Watch it draw';
            wb.setAttribute('aria-label', 'Watch this year draw itself, and make a video of it');
            tg.appendChild(wb);
          }
          if (!wb.getAttribute('data-bound')) {
            wb.setAttribute('data-bound', '1');
            wb.addEventListener('click', function () {
              script(DRAW, function () { return !!root.AgRainDraw; }).then(function () {
                var box = fig.querySelector('.rc-print-art');
                root.AgRainDraw.open({ input: lastInput, place: D.place, year: +D.year, name: '', url: 'https://agsist.com/rain-print', style: lastStyle, from: 'county' },
                  { host: box, after: box, from: 'county' });
              }, function () {});
            });
          }
          tg.addEventListener('click', function (e) {
            var b = e.target.closest('[data-style]');
            if (b) draw(b.getAttribute('data-style'));
            var z = e.target.closest('.rc-zoom');
            if (z) {
              var on = fig.classList.toggle('rc-print-zoom');
              z.setAttribute('aria-pressed', on ? 'true' : 'false');
              z.textContent = on ? 'Fit to screen' : 'Up close';
            }
          });
        }
        var lead = doc.getElementById('rc-sell-lead'), plain = doc.querySelector('.rc-sell-plain');
        if (lead) { lead.hidden = false; if (plain) plain.hidden = true; }
        return true;
      }).catch(function () { return false; /* the enhanced chart stays */ });
    }
    return new Promise(function (done) {
      /* not drawn (no days file, a mismatch, a failure): the enhanced chart stays, and on the county page the
         room held for the print, its picker and its caption is let go on a phone and held wider (rain-county.css .rc-print-off) */
      function off() { fig.classList.add('rc-print-off'); return false; }
      function run() { go().then(function (ok) { done(ok || off()); }, function () { done(off()); }); }
      if ('IntersectionObserver' in root) {
        var io = new root.IntersectionObserver(function (es) {
          if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); run(); }
        }, { rootMargin: '400px 0px' });
        // a hidden shell has no box to scroll into view: watch the line under it (county pages)
        io.observe(fig.hidden ? (fig.nextElementSibling || fig.parentNode) : fig);
      } else {
        run();
      }
    });
  }

  /* Clicks on the county page's two Rain Print offers (the line under the print, .rc-buy, and the block under the month table,
     .rc-sell) are counted as rain_print_promo_click with a placement and the source tag (2026-11-26; the block's links were not
     counted before). No ZIP, name or place beyond the page's own path. Beacon transport: the click leaves the page. */
  function track() {
    var go = function (e) {
      var a = e.target && e.target.closest ? e.target.closest('.rc-buy a, .rc-sell a') : null;
      if (!a || !/^\/rain-print(?:[?#]|$)/.test(a.getAttribute('href') || '')) return;
      try {
        if (typeof root.gtag === 'function') root.gtag('event', 'rain_print_promo_click', {
          placement: a.classList.contains('rc-ly') ? 'county-preview-lastyear' : a.closest('.rc-buy') ? 'county-preview' : 'county-sell', src: 'rain-county', page: root.location.pathname, transport_type: 'beacon' });
      } catch (x) {}
    };
    doc.addEventListener('click', go, true);
    doc.addEventListener('auxclick', go, true);
  }

  /* Last year's dated clause in the line under the print (2026-11-26): the page was built with it through the framed cutoff
     (data-framed-until, from data/rain-print.json; never data-until, the site's date gate in loader.js, which would hide the
     whole line the day after); once the Chicago date is past that day, the plain text shows in its place and the clause
     and its button go unseen, in place (rain-county.css .rc-buy-late), so nothing moves. window.AGSIST_TODAY ("YYYY-MM-DD") is
     set only by tests. */
  /* '' (through the framed cutoff), 'last' (the print cutoff's own day, when it falls after the framed one, on a page that
     carries the last-day text: "Last day" is true that day alone) or 'late' (any other day past the framed cutoff).
     Dates are YYYY-MM-DD, compared as text. */
  function clauseState(t, until, printUntil, hasLast) {
    var iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!(iso.test(t || '') && iso.test(until || '')) || t <= until) return '';
    return hasLast && iso.test(printUntil || '') && printUntil > until && t === printUntil ? 'last' : 'late';
  }
  function dateClause() {
    var b = doc.querySelector('.rc-buy[data-framed-until]');
    if (!b) return;
    var t = typeof root.AGSIST_TODAY === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(root.AGSIST_TODAY) ? root.AGSIST_TODAY : '';
    if (!t) {
      try { t = new root.Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { t = ''; }
    }
    var st = clauseState(t, b.getAttribute('data-framed-until'), b.getAttribute('data-print-until'), !!b.querySelector('.rc-b-c'));
    if (!st) return;
    /* Dec 6, 2026: the day after the framed cutoff is still the print's last day (print_christmas_cutoff, data-print-until):
       that day alone the line says so and last year's button stays first and gold; the day after, the late line below. */
    if (st === 'last') { b.classList.add('rc-buy-last'); return; }
    b.classList.add('rc-buy-late');
    /* Dec 4, 2026: through the cutoff last year's button leads (first, gold); past it that button leaves the row and this
       year's becomes the gold one. The line is still held unseen when this runs (before the print draws), so nothing moves. */
    var ly = b.querySelector('.rc-ly'), mk = b.querySelector('.rc-mk');
    if (ly) ly.style.display = 'none';
    if (mk) { mk.classList.remove('btn-secondary'); mk.classList.add('btn-primary'); }
  }
  if (doc && doc.getElementById('rc-print')) { track(); dateClause(); }
  var own = doc && doc.getElementById('rc-print');
  if (own) mount(own);
})(typeof window !== 'undefined' ? window : this);
