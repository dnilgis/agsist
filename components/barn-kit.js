/* The sale report kit (Dec 4, 2026): on each sale barn page (/cattle-auction/<state>/<barn>, written by
   scripts/build_barn_pages.py share_row), a "Save picture" (1080 x 1350, for a phone) and a "Print sale report"
   (one page, US Letter, fits A4), in the family of the town bid sheet (components/bids-kit.js) on the share kit core
   (components/share-kit.js): the gold bar, agsist.com, the barn, the sale date, the head on the report and a QR code
   back to the page.

   NOTHING HERE WORKS OUT A PRICE. Every word and figure comes from the page's own data (<script id="bk-data">,
   kit_data in the builder: the class tables, the answer and the last sales exactly as the page prints them). Every
   price is printed beside the head it covers, under the sale date. The picture takes the builder's own pick of
   classes (kit_pic: the 5 to 6 cwt steers first, then the classes with the most head). Past the data's "until"
   (the sale date plus the builder's STALE_DAYS) nothing is drawn or printed: the buttons say the report is too old.
   The source is named in plain text: "USDA AMS Market News auction report, <sale date>".

   Links: the page with utm_source print|share, utm_medium qr|picture, utm_campaign barn-<date> (share-kit.js
   tags; the page is in the address itself, and the longest barn address with its page in the campaign too would
   not fit the QR code's size). GA4 (share-kit.js EV): share_open at each tap, share_done when the share sheet resolves,
   picture_download, sheet_print at the print itself. Any browser print (Ctrl+P) gives the sale report.
   Fail soft: without share-kit.js the page works as ever and the two buttons say they are unavailable.
   Exports window.AgBarnKit (module.exports for the tests: model, html, image). */
(function (root) {
  'use strict';
  function SK() { return root.AgShareKit || (typeof require === 'function' ? require('./share-kit.js') : null); }
  var QR_CAP = "Scan for this barn's sales";
  var CSS = '/components/barn-kit.css?v=1', QR_JS = '/components/qr.js?v=11';
  var SK_CSS = '/components/share-kit.css?v=1', SK_JS = '/components/share-kit.js?v=1';
  var COUNTED = 'Feeder steers and heifers, Medium and Large frame, muscle grades 1 and 1-2, priced a hundredweight on actual weight; '
    + 'each class price is weighted by the pounds sold. Noted lots and other frames and grades are left out. A class with only a few head shows its count and no price.';

  function esc(s) { return SK().esc(s); }
  function link(url, src, med, campaign) { return url + (String(url).indexOf('?') < 0 ? '?' : '&') + SK().tags(src, med, campaign); }

  /* d: the page's data; now: ms -> the sheet and picture model, or null when there is nothing honest to show */
  function model(d, now) {
    if (!d || !d.barn || !d.sale) return null;
    now = now == null ? Date.now() : now;
    var K = SK(), asof = K.isoDay(now), camp = 'barn-' + asof, url = d.url || '';
    var until = Date.parse(d.until || '');
    return {
      barn: d.barn, where: d.town + ', ' + d.st, title: d.barn, sale: d.sale, iso: d.date, r: d.r || '', w: d.w || 50,
      prelim: !!d.prelim, noted: d.noted || '', lead: d.lead || '',
      steers: d.steers || [], heifers: d.heifers || [], steersNone: d.steers_none || '', heifersNone: d.heifers_none || '',
      hist: d.hist || [], pic: d.pic || [], src: d.src || '', date: K.dateLine(now), asof: asof,
      old: !isFinite(until) || now > until,
      url: url, shown: url.replace(/^https?:\/\//, ''), qr: link(url, 'print', 'qr', camp), picUrl: link(url, 'share', 'picture', camp),
      campaign: camp, page: d.page || ''
    };
  }
  function saleLine(m) { return 'Sale of ' + m.sale + (m.r ? ', ' + m.r + ' head on the report' : '') + (m.prelim ? ' (USDA marked it preliminary)' : ''); }

  /* ---------------------------------------------------------------- the sheet, as HTML */
  function table(label, rows, none, m) {
    if (!rows.length) return '<section class="bks-sex"><h2 class="bks-h">' + esc(label) + '</h2><p class="bks-none">' + esc(none) + '</p></section>';
    var trs = rows.map(function (r) {
      return '<tr' + (r[3] ? '' : ' class="bks-off"') + '><th scope="row">' + esc(r[0]) + '</th><td class="bks-n">' + esc(r[1]) + '</td><td class="bks-n">' + esc(r[2]) + '</td>'
        + (r[3] ? '<td class="bks-n bks-p">' + esc(r[3]) + '</td><td class="bks-n">' + esc(r[4]) + '</td>' : '<td colspan="2" class="bks-few">' + esc(r[4]) + '</td>') + '</tr>';
    }).join('');
    return '<section class="bks-sex"><h2 class="bks-h">' + esc(label) + ', sale of ' + esc(m.sale) + '</h2><table class="bks-t"><thead><tr><th>Weight, lb</th><th class="bks-n">Head</th>'
      + '<th class="bks-n">Avg wt</th><th class="bks-n">$ a cwt</th><th class="bks-n">Range</th></tr></thead><tbody>' + trs + '</tbody></table></section>';
  }
  function html(m, qr, chart) {
    if (!m) return '';
    var side = qr ? '<div class="bks-side"><div class="bks-qr">' + qr + '</div><p class="bks-scan">' + esc(QR_CAP) + '</p></div>' : '';
    var hs = m.hist.slice().reverse();
    var hist = hs.length ? '<section class="bks-hist"><h2 class="bks-h">Steers 500 to 599 lb, last ' + hs.length + ' sales, oldest first</h2>'
      + (chart ? '<div class="bks-chart">' + chart + '</div>' : '')
      /* oldest first, as the page's chart runs left to right */
      + '<table class="bks-ht"><tbody><tr><th scope="row">Sale</th>' + hs.map(function (h) { return '<td>' + esc(h[0]) + '</td>'; }).join('') + '</tr>'
      + '<tr><th scope="row">$ a cwt</th>' + hs.map(function (h) { return '<td class="' + (/^\$/.test(h[1]) ? 'bks-p' : 'bks-few') + '">' + esc(h[1]) + '</td>'; }).join('') + '</tr>'
      + '<tr><th scope="row">Head</th>' + hs.map(function (h) { return '<td>' + esc(h[2]) + '</td>'; }).join('') + '</tr></tbody></table></section>' : '';
    return '<div class="bks-bar"></div><header class="bks-top"><div class="bks-ttl"><p class="bks-kick">Sale report</p><h1 class="bks-h1">' + esc(m.title) + '</h1>'
      + '<p class="bks-date">' + esc(m.where) + ' · ' + esc(saleLine(m)) + '</p></div>'
      + '<div class="bks-brand"><img class="bks-logo" src="/img/logo-agsist-onlight.svg" alt="AGSIST" width="86" height="40"><p class="bks-url">agsist.com</p></div>' + side + '</header>'
      + (m.lead ? '<p class="bks-lead">' + esc(m.lead) + '</p>' : '')
      + '<p class="bks-cls">' + esc(m.w + ' lb classes. Each price is USDA\'s rows in the class weighted by the pounds sold, beside the head it covers.'
        + (m.noted ? ' ' + m.noted + ' head with a note on the report are left out.' : '')) + '</p>'
      + '<div class="bks-two">' + table('Steers', m.steers, m.steersNone, m) + table('Heifers', m.heifers, m.heifersNone, m) + '</div>'
      + hist
      + '<p class="bks-live">This barn\'s sales, live, and the free morning email: <b>' + esc(m.shown).replace(/\//g, '/<wbr>') + '</b></p>'
      + '<p class="bks-src">' + esc(m.src) + '. Prices as USDA reported them, not reported by the barn. ' + esc(COUNTED) + '</p>'
      + '<p class="bks-na">Made ' + esc(m.date) + '. Past sales; the next sale can bring different prices.</p>';
  }

  /* ---------------------------------------------------------------- the picture
     The dark card, 1080 x 1350: agsist.com and the sale date, the barn, its town and the head on the report, then the
     picked classes (label and price, under it the head and the average weight), the QR code, the address and the
     source. Every word 20 px or more. o.qr: the QR matrix of m.picUrl. -> {canvas, texts, sizes} */
  function image(m, doc, o) {
    o = o || {};
    var K = SK(), W = 1080, H = 1350, P = 60;
    var c = K.canvas(doc, W, H), ctx = c.getContext('2d'), p = K.pen(ctx), INK = K.INK, DIM = K.DIM, GOLD = K.GOLD;
    K.frame(ctx, W, H, 12);
    function one(s, x, y, size, min, weight, ink, width, al) {
      var sz = p.fit(s, size, min, weight, width);
      p.font(sz, weight);
      while (s.length > 4 && ctx.measureText(s).width > width) s = s.slice(0, -2).replace(/\s+$/, '') + '…';
      p.text(s, al === 'right' ? x + width : x, y, sz, weight, ink, al);
      return sz;
    }
    K.head(p, P, 'agsist.com', 'Sale barn report, sale of ' + m.sale);
    var y = p.lines(m.title, P, 220, 62, 800, INK, 72, 2, W - 2 * P);
    one(m.where + (m.r ? ' · ' + m.r + ' head on the report' : ''), P, y - 18, 30, 22, 600, DIM, W - 2 * P);
    y += 40;
    var q = o.qr, qn = q ? q.length + 8 : 0, mod = q ? Math.max(3, Math.floor(200 / qn)) : 0, qs = qn * mod, LW = W - 2 * P - (q ? qs + 30 : 0);
    ctx.font = '400 20px ' + K.FONT;
    var srcL = p.wrap(m.src + '. Prices as USDA reported them, weighted by the pounds sold.', LW).slice(0, 3);
    var foot = H - 36 - (srcL.length - 1) * 26, footTop = Math.min(foot - 26 - 34 - 40, q ? H - 36 - qs : 1e9) - 30;
    var n = Math.max(1, m.pic.length), rh = Math.max(96, Math.min(150, Math.floor((footTop - y - 50) / n)));
    one('Price a cwt, with the head it covers', P, y, 30, 22, 800, GOLD, W - 2 * P);
    y += 22;
    if (!m.pic.length) one('No class at this sale had enough head for a price.', P, y + 50, 30, 22, 600, DIM, W - 2 * P);
    m.pic.forEach(function (r, k) {
      if (k) { ctx.fillStyle = 'rgba(233,237,235,.14)'; ctx.fillRect(P, y + 10, W - 2 * P, 1); }
      var by = y + 62;
      p.font(58, 800);
      var cw = ctx.measureText(r[1]).width;
      p.text(r[1], W - P, by, 58, 800, INK, 'right');
      one(r[0], P, by, 40, 26, 700, INK, W - 2 * P - cw - 24);
      one(r[2] + ' head · avg ' + r[3] + ' lb', P, by + 40, 28, 22, 500, DIM, W - 2 * P);
      y += rh;
    });
    /* the address whole: on two lines, split after its last slash, when it will not fit one at 20 px */
    p.font(20, 700);
    var two = ctx.measureText(m.shown).width > LW, cut = m.shown.lastIndexOf('/') + 1, up = two ? 28 : 0;
    if (q) { K.qr(ctx, q, W - P - qs, H - 36 - qs, mod); p.text(QR_CAP, P, foot - 26 - 34 - 8 - up, 28, 700, GOLD); }
    if (two) { one(m.shown.slice(0, cut), P, foot - 26 - 2 - up, 24, 20, 700, INK, LW); one(m.shown.slice(cut), P, foot - 26 - 2, 24, 20, 700, INK, LW); }
    else one(m.shown, P, foot - 26 - 2, 26, 20, 700, INK, LW);
    srcL.forEach(function (l, i) { p.text(l, P, foot + i * 26, 20, 400, DIM); });
    return { canvas: c, texts: p.texts, sizes: p.sizes };
  }

  var api = { model: model, html: html, image: image, QR_CAP: QR_CAP };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.AgBarnKit = api;

  /* ---------------------------------------------------------------- the page */
  var doc = root.document, dataEl = doc && doc.getElementById('bk-data');
  if (!doc || !dataEl) return;
  var DATA = null;
  try { DATA = JSON.parse(dataEl.textContent); } catch (e) { DATA = null; }
  var $ = function (id) { return doc.getElementById(id); };
  var K = null;
  /* the printed area with half-inch margins: Letter 7.5 x 10 in, A4 7.27 x 10.69 in; the sheet must fit both */
  var PAPERS = [[7.5, 10], [7.27, 10.69]];
  function load(tag, attrs) { var el = doc.createElement(tag); Object.keys(attrs).forEach(function (k) { el[k] = attrs[k]; }); doc.head.appendChild(el); return el; }
  function current() { return model(DATA, Date.now()); }
  function qrSvg(m) { try { return root.AgQR ? root.AgQR.svg(m.qr, QR_CAP + ': ' + m.shown, 10) : ''; } catch (e) { return ''; } }
  /* the page's own 8-sale chart, drawn by the builder; the sheet's CSS inks it black */
  function chartSvg() { var s = doc.querySelector('.bp-fig svg.bp-chart'); return s ? s.outerHTML : ''; }
  function fit(el) {
    var r = K.measure(el, function () { return Math.max.apply(null, PAPERS.map(function (pp) { el.style.width = pp[0] + 'in'; return el.offsetHeight / (pp[1] * 96 - 8); })); });
    el.style.width = '';
    return r;
  }
  function build() {
    var m = current(), el = K.sheet(doc, 'bks', 'bks');
    el.style.zoom = '';
    el.innerHTML = html(m, qrSvg(m), chartSvg());
    var r = fit(el);
    if (r > 1) { var z = Math.floor(100 / r) / 100; el.style.zoom = String(z); el.setAttribute('data-zoom', String(z)); } else el.removeAttribute('data-zoom');
    el.setAttribute('data-fit', r <= 1 ? '1' : '0');
    api.last = m;
    return { el: el, m: m };
  }
  api.build = function () { return K ? build() : null; };
  api.current = current;
  var stEl = doc.querySelector('.bp-share .skb-st');
  function say(btn, words, back) {
    if (stEl) stEl.textContent = words;
    if (btn && back) { btn.textContent = words.replace(/\.$/, ''); setTimeout(function () { btn.textContent = back; }, 2400); }
  }
  var OLD = 'This report is too old to print. Reload the page for the newest sale.';
  function start() {
    if (K || !(K = root.AgShareKit)) return;
    if (!root.AgQR) load('script', { src: QR_JS, async: true });
    var ga = K.ga, EV = K.EV;
    K.arrival(root, 'agsist_barn_from');
    var printing = false;
    function on() {
      if (printing) return;
      var m = current();
      if (!m || m.old) return;
      build();
      printing = true;
      K.show(doc, 'bks-on', true);
      ga(EV.print, { asset: 'sheet', page: m.page });
    }
    function off() { printing = false; K.show(doc, 'bks-on', false); }
    K.printHook(root, on, off);
    var pb = $('bk-print');
    if (pb) pb.addEventListener('click', function () {
      var m = current();
      ga(EV.open, { asset: 'sheet', page: m ? m.page : '' });
      if (!m || m.old) { say(pb, OLD, 'Print sale report'); return; }
      on();
      K.printNow(root, off);
    });
    var pic = $('bk-pic');
    if (pic) pic.addEventListener('click', function () {
      var m = current();
      ga(EV.open, { asset: 'picture', page: m ? m.page : '' });
      if (!m || m.old) { say(pic, OLD, 'Save picture'); return; }
      var ready = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
      ready.then(function () {
        var q = null;
        try { q = root.AgQR ? root.AgQR.matrix(m.picUrl, null, null, 10) : null; } catch (e) { q = null; }
        var im = image(m, doc, { qr: q });
        api.lastImage = { w: im.canvas.width, h: im.canvas.height, texts: im.texts, sizes: im.sizes, qr: q ? m.picUrl : null };
        im.canvas.toBlob(function (blob) {
          if (!blob) { say(pic, 'Could not draw the picture here.', 'Save picture'); return; }
          var name = 'agsist-' + (m.page || 'cattle-auction') + '-' + m.iso + '.png';
          var file = K.file(blob, name);
          function saved() { K.download(doc, blob, name); ga(EV.download, { page: m.page }); say(pic, 'Picture saved.', 'Save picture'); }
          if (K.canShareFile(root, file)) {
            K.share(root, { files: [file], title: m.title, text: m.title + ', sale of ' + m.sale + ': ' + m.picUrl }, function () { ga(EV.done, { asset: 'picture', page: m.page }); }, saved);
            return;
          }
          saved();
        }, 'image/png');
      });
    });
  }
  function noKit() {
    if (K) return;
    ['bk-pic', 'bk-print'].forEach(function (id) {
      var b = $(id); if (!b) return;
      b.disabled = true; b.setAttribute('aria-disabled', 'true'); b.title = 'Not available right now. Reload the page to try again.';
    });
    if (stEl) stEl.textContent = 'Save picture and Print sale report are not available right now.';
  }
  if (!doc.querySelector('link[href^="/components/share-kit.css"]')) load('link', { rel: 'stylesheet', href: SK_CSS });
  if (!doc.querySelector('link[href^="/components/barn-kit.css"]')) load('link', { rel: 'stylesheet', href: CSS });
  if (root.AgShareKit) start(); else { var sk = load('script', { src: SK_JS, async: true }); sk.onload = function () { start(); if (!K) noKit(); }; sk.onerror = noKit; }
})(typeof window !== 'undefined' ? window : this);
