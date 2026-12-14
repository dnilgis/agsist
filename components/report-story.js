/* AGSIST "Just out": the pre-written report story, on the report's own page. 2026-12-13.

   A box marked data-report-story="crop-progress" (or "export-sales flash-sales eia-ethanol",
   "cattle-on-feed hogs-and-pigs", or "wasde crop-production grain-stocks") shows today's story for
   those reports: a headline and two or three plain lines, picked and filled from the numbers by
   scripts/report_story.py when the report is read. Nothing is written here; this file only lays out
   the words.

   Two places, in this order:
     1. data/report-stories/<kind>.json, committed by the release job with the data (the page's own copy);
     2. before the site has redeployed (minutes), the same story's instant line from our alert server
        (/flash/latest: the headline and the lines that fit), for Crop Progress and Export Sales, with
        "The rest of this page is updating."
   Only a story dated today (Eastern time, the day USDA releases by) shows. On a release morning or
   afternoon the box asks again every 15 seconds for up to 20 minutes, then stops. No story, no box.
   The source is named in plain text, never linked. */
(function () {
  'use strict';
  if (window.AgsistReportStory) return;
  window.AgsistReportStory = { _v: 1 };
  var API = 'https://agsist-api.dnilgis.workers.dev';
  var WORKER_KINDS = { 'crop-progress': 1, 'export-sales': 1 };
  /* when each report comes out (Eastern): [weekdays, first minute, last minute] of the window to keep asking in */
  var WINDOWS = {
    'crop-progress': [[1, 2], 15 * 60 + 59, 16 * 60 + 25],
    'export-sales': [[4, 5], 8 * 60 + 29, 8 * 60 + 55],
    'flash-sales': [[1, 2, 3, 4, 5], 8 * 60, 9 * 60 + 40],
    /* EIA's weekly ethanol file lands between about 10:35 a.m. and 12:35 p.m. ET (Wednesday; Thursday after a holiday) */
    'eia-ethanol': [[3, 4], 10 * 60 + 29, 12 * 60 + 45],
    /* NASS's livestock reports, 3:00 p.m. ET on their release day (any weekday) */
    'cattle-on-feed': [[1, 2, 3, 4, 5], 14 * 60 + 59, 15 * 60 + 45],
    'hogs-and-pigs': [[1, 2, 3, 4, 5], 14 * 60 + 59, 15 * 60 + 45],
    /* USDA's noon reports: WASDE, the January Crop Production summary, Grain Stocks (noon ET on their release day) */
    'wasde': [[1, 2, 3, 4, 5], 11 * 60 + 59, 12 * 60 + 45],
    'crop-production': [[1, 2, 3, 4, 5], 11 * 60 + 59, 12 * 60 + 45],
    'grain-stocks': [[1, 2, 3, 4, 5], 11 * 60 + 59, 12 * 60 + 45]
  };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function etParts(ms) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
    var o = {};
    f.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return { day: o.year + '-' + o.month + '-' + o.day, min: (+o.hour % 24) * 60 + (+o.minute),
      wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
  }
  function inWindow(kind, ms) {
    var w = WINDOWS[kind], t = etParts(ms);
    return !!w && w[0].indexOf(t.wd) >= 0 && t.min >= w[1] && t.min <= w[2];
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function today() { return etParts(Date.now()).day; }

  function getJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function draw(box, kind, s, fromAlert) {
    var card = box.querySelector('[data-rs-kind="' + kind + '"]');
    if (!card) {
      card = el('div', 'rs-card');
      card.setAttribute('data-rs-kind', kind);
      box.appendChild(card);
    }
    if (card.getAttribute('data-rs-id') === s.id && card.getAttribute('data-rs-full') === (fromAlert ? '0' : '1')) return;
    card.textContent = '';
    card.setAttribute('data-rs-id', s.id);
    card.setAttribute('data-rs-full', fromAlert ? '0' : '1');
    card.appendChild(el('p', 'rs-kicker', 'Just out'));
    card.appendChild(el('h2', 'rs-h', s.headline));
    if (fromAlert) {
      card.appendChild(el('p', 'rs-line', s.text + ' The rest of this page is updating.'));
    } else {
      var ul = el('ul', 'rs-lines');
      s.lines.forEach(function (ln) { ul.appendChild(el('li', null, ln)); });
      card.appendChild(ul);
    }
    if (s.source) card.appendChild(el('p', 'rs-src', s.source + '.'));
    box.hidden = false;
  }

  function fromFile(kind) {
    return getJson('/data/report-stories/' + kind + '.json').then(function (d) {
      var s = d && d.stories && d.stories[kind];
      if (!s || s.day !== today() || typeof s.headline !== 'string' || !Array.isArray(s.lines)) return null;
      return { id: s.release_id, headline: s.headline, lines: s.lines.filter(function (x) { return typeof x === 'string'; }),
        source: typeof s.source === 'string' ? s.source : '' };
    });
  }
  var alertAsk = null;
  function fromAlert(kind) {
    if (!WORKER_KINDS[kind]) return Promise.resolve(null);
    alertAsk = alertAsk || getJson(API + '/flash/latest').then(function (d) { alertAsk = null; return d; });
    return alertAsk.then(function (d) {
      var f = d && d.flashes && d.flashes.filter(function (v) {
        return v && v.kind === kind && v.day === today() && typeof v.title === 'string' && typeof v.text === 'string';
      })[0];
      return f ? { id: kind + ':' + f.day, headline: f.title, text: f.text.replace(/\.?\s*$/, '.'), source: '' } : null;
    });
  }

  function load(box, kind) {
    return fromFile(kind).then(function (s) {
      if (s) { draw(box, kind, s, false); return true; }
      return fromAlert(kind).then(function (a) { if (a) draw(box, kind, a, true); return false; });
    });
  }

  function start(box) {
    var kinds = String(box.getAttribute('data-report-story') || '').split(/\s+/).filter(function (k) { return WINDOWS[k]; });
    kinds.forEach(function (kind) {
      var t0 = Date.now();
      var go = function () {
        load(box, kind).then(function (full) {
          if (!full && inWindow(kind, Date.now()) && Date.now() - t0 < 20 * 60000) setTimeout(go, 15000);
        });
      };
      go();
    });
  }

  var boxes = document.querySelectorAll('[data-report-story]');
  if (boxes.length && !document.getElementById('rs-css')) {
    var css = el('style');
    css.id = 'rs-css';
    css.textContent = '.rs-news{margin-top:1.4rem;background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--gold);' +
      'border-radius:var(--r-lg);padding:10px 16px 12px}.rs-news[hidden]{display:none}' +
      '.rs-kicker{margin:0;font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--gold)}' +
      '.rs-h{margin:2px 0 4px;font-size:1rem;line-height:1.3}.rs-lines{margin:0;padding-left:1.1rem;font-size:.88rem;line-height:1.45}' +
      '.rs-line{margin:0;font-size:.88rem;line-height:1.45}.rs-src{margin:6px 0 0;font-size:.75rem;color:var(--text-muted)}' +
      '.rs-card+.rs-card{border-top:1px solid var(--border);margin-top:10px;padding-top:8px}';
    document.head.appendChild(css);
  }
  for (var i = 0; i < boxes.length; i++) start(boxes[i]);
  window.AgsistReportStory.inWindow = inWindow;
  window.AgsistReportStory.etParts = etParts;
})();
