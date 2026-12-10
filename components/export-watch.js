/* AGSIST export sales watch, on /markets. 2026-12-10.

   USDA FAS Weekly Export Sales for corn, soybeans, wheat, sorghum, soybean
   meal and soybean oil: the week's net sales and shipments, the share of
   USDA's export estimate sold so far beside the 5-year average by the same
   week, and the big buyers. Every word is built by
   scripts/export_sales_watch.py into the "watch" block of
   data/export-sales.json (the same lines the AGSIST Daily gets the day after
   a week lands); this file only lays them out. No data, no block: it stays
   hidden. The source is named in plain text, never linked. */
(function () {
  'use strict';
  var box = document.getElementById('es-watch');
  if (!box || window.AgsistExportWatch) return;
  window.AgsistExportWatch = { _v: 1 };

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? MON[+m[2] - 1] + ' ' + (+m[3]) : '';
  }
  function released(iso) {
    /* released_at is UTC; the release is 8:30 am Eastern, so the Eastern date is the day */
    var t = Date.parse(iso || '');
    if (isNaN(t)) return '';
    try {
      return new Date(t).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' });
    } catch (e) { return ''; }
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  fetch('/data/export-sales.json')
    .then(function (r) { if (!r.ok) throw new Error('es'); return r.json(); })
    .then(function (doc) {
      var w = doc && doc.watch;
      if (!w || !w.rows || !w.rows.length || !w.lines || !w.lines.length) return;
      var rows = document.getElementById('es-rows'), notes = document.getElementById('es-notes');
      var sub = document.getElementById('es-sub'), src = document.getElementById('es-src');
      var shown = 0;
      w.rows.forEach(function (r) {
        if (r.withheld || (r.net == null && r.shipped == null)) return;
        var row = el('div', 'es-row');
        row.appendChild(el('b', 'es-crop', r.name));
        var bits = [];
        if (r.net != null) bits.push('Net sales ' + r.net);
        if (r.shipped != null) bits.push('shipped ' + r.shipped);
        row.appendChild(el('span', 'es-wk', bits.join(', ')));
        if (r.sold_pct != null) {
          var p = r.sold_pct + '% of USDA’s ' + (r.wasde || '') + ' estimate sold';
          if (r.avg5_pct != null) p += ' · 5-year average ' + r.avg5_pct + '%';
          row.appendChild(el('span', 'es-pace', p));
        }
        rows.appendChild(row);
        shown++;
      });
      if (!shown) return;
      (w.notes || []).forEach(function (n) { notes.appendChild(el('li', null, n)); });
      notes.hidden = !(w.notes && w.notes.length);
      var rel = released(w.released_at);
      sub.textContent = 'Week ending ' + day(w.week_ending) + (rel ? ', out ' + rel : '');
      src.textContent = 'Source: USDA FAS Weekly Export Sales, week ending ' + day(w.week_ending) + '. ' +
        'Sold so far counts sales shipped and not yet shipped; the pace uses USDA’s latest WASDE export ' +
        'estimate. Grain in bushels (39.368 a metric ton for corn and sorghum, 36.744 for soybeans and wheat); ' +
        'meal and oil in metric tons. Buyers are named when one week’s sale reaches 100,000 tons ' +
        '(20,000 for soybean oil).';
      box.hidden = false;
    })
    .catch(function () { /* nothing to show: the block stays hidden */ });
})();
