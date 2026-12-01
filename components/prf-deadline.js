/* components/prf-deadline.js: the one dated line at the top of /prf (Dec 1, 2026 order).

   "PRF signup for 2027 closes tomorrow, Dec 1, 2026." / "closes today, ..." / "closed Dec 1, 2026." and, once closed,
   the next date the data has (premium billing). Plain text, no timer.

   scripts/stamp_prf.py writes the same line into the page at build time (deadline_line). This twin recomputes it in the
   browser from data/prf/meta.json, on the calendar in America/Chicago (the calendar RMA's closing date is read on), so
   the line is right the day it turns without a rebuild. If meta.json cannot be read the stamped line stays.
   test/prf-deadline.test.mjs holds both to the same words on Nov 30, Dec 1 and Dec 2. No em dashes. */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; }
  function longDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return MON[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1]; }
  function chicagoToday(now) {
    var d = now || new Date();
    try {
      var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    } catch (e) { /* fall through */ }
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  /* cy: crop year; salesIso, billingIso, today: YYYY-MM-DD. Same words as stamp_prf.deadline_line. */
  function line(cy, salesIso, today, billingIso) {
    var gap = day(salesIso) - day(today);
    if (isNaN(gap) || !cy) return '';
    var when = longDate(salesIso), s;
    if (gap > 1) s = 'PRF signup for ' + cy + ' closes ' + when + '.';
    else if (gap === 1) s = 'PRF signup for ' + cy + ' closes tomorrow, ' + when + '.';
    else if (gap === 0) s = 'PRF signup for ' + cy + ' closes today, ' + when + '.';
    else {
      s = 'PRF signup for ' + cy + ' closed ' + when + '.';
      if (billingIso && billingIso > today) s += ' Premium is billed no earlier than ' + longDate(billingIso) + '.';
    }
    return s;
  }
  function start() {
    var el = document.querySelector('[data-prf-deadline]');
    if (!el) return;
    fetch('/data/prf/meta.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.dates) return;
      var t = line(m.crop_year, m.dates.sales_closing, chicagoToday(), m.dates.premium_billing);
      if (t) el.textContent = t;
    }).catch(function () { /* the stamped line stays */ });
  }
  root.AgPrfDeadline = { line: line, chicagoToday: chicagoToday };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
