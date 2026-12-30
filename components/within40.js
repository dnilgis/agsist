/* components/within40.js -- the rest of a "Within 40 miles" list, loaded when the reader opens it (Dec 29, 2026).
 *
 * A cash-bids town page carries one closed
 * <details data-w40="/cash-bids/near40/<st>.json" data-w40-c="fips:miles,..." data-w40-n="i"> (miles to the
 * county line as the page was built, "in" for the county the elevators sit in; i picks the file's sources line,
 * "n"). An Atlas county page carries one closed <details data-w40=... data-w40-e="<fips>">. No rows are baked
 * (Dec 29, 2026: the folder budgets), so every row and the closing line are drawn here.
 * The first open fetches the state file once (scripts/within40.py writes it in the same run as the town pages) and
 * lists the rows as the build worked them out: the county's figure line is the file's own, the elevators come in
 * the file's order. Nothing is worked out here. If the file cannot be read the box says so and the next open tries
 * again.
 */
(function () {
  'use strict';
  var files = {};
  var PREC = { town: 'town point', county: 'county point', unknown: 'point not checked' };
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function get(url) {
    if (!files[url]) {
      files[url] = fetch(url, { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .catch(function (e) { delete files[url]; throw e; });
    }
    return files[url];
  }
  function milesWords(m, inside) {
    if (inside) return 'in the county';
    var r = Math.floor(+m + 0.5);   /* half up, as scripts/within40.py whole_miles */
    return r < 1 ? 'under 1 mi' : r + ' mi';
  }
  function countyLi(c, m) {
    var inside = m === 'in', name = c[1] ? '<a href="' + esc(c[1]) + '"><b>' + esc(c[0]) + '</b></a>' : '<b>' + esc(c[0]) + '</b>';
    /* c[2] is the build's own line of figures (already escaped there) */
    return '<li>' + name + ' <span class="cbt-mut">' + milesWords(m, inside) + '</span><br>' +
      (c[2] || 'No county figures on file.') + '</li>';
  }
  function elevatorLi(f, m) {
    var bits = [milesWords(m, m === -1)];
    if (f[3]) bits.push(PREC[f[3]] || 'point not checked');
    return '<li><a href="' + esc(f[2]) + '"><b>' + esc(f[0]) + '</b>, ' + esc(f[1]) + '</a> <span class="cbt-mut">' +
      bits.map(esc).join(' \u00b7 ') + '</span></li>';
  }
  var EL_NOTE = 'Miles to the county line.';   /* scripts/within40.py EL_NOTE and EL_NOTE_POINT */
  var EL_NOTE_POINT = ' A town point or county point is the middle of its town or county, not its own site.';
  function foot(el, j) {
    if (el.getAttribute('data-w40-c')) {
      var n = (j.n || [])[+el.getAttribute('data-w40-n')];
      return n ? '<p class="cbt-sub">' + n + '</p>' : '';   /* the build's own line (already escaped there) */
    }
    var seq = (j.e && j.e[el.getAttribute('data-w40-e')]) || [], F = j.f || [], marked = false, i;
    for (i = 0; i + 1 < seq.length; i += 2) if (F[seq[i]] && F[seq[i]][3]) marked = true;
    return '<p class="note">' + EL_NOTE + (marked ? EL_NOTE_POINT : '') + '</p>';
  }
  function rows(el, j) {
    var out = [], i;
    var cs = el.getAttribute('data-w40-c');
    if (cs) {
      cs.split(',').forEach(function (x) {
        var a = x.split(':'), c = j.c && j.c[a[0]];
        if (c) out.push(countyLi(c, a[1] === 'in' ? 'in' : +a[1]));
      });
      return out;
    }
    var seq = (j.e && j.e[el.getAttribute('data-w40-e')]) || [], F = j.f || [];
    for (i = 2 * (+el.getAttribute('data-w40-skip') || 0); i + 1 < seq.length; i += 2) {
      if (F[seq[i]]) out.push(elevatorLi(F[seq[i]], seq[i + 1]));
    }
    return out;
  }
  function draw(el) {
    var box = el.querySelector('.w40-list');
    if (!box || el.getAttribute('data-drawn')) return;
    get(el.getAttribute('data-w40')).then(function (j) {
      var out = rows(el, j);
      box.innerHTML = out.length ? '<ul class="cbt-nl w40">' + out.join('') + '</ul>' + foot(el, j)
        : 'The list changed since this page was built. Reload the page to see it.';
      el.setAttribute('data-drawn', '1');
    }).catch(function () {
      box.textContent = 'The list could not be loaded right now. Close and open this again to retry.';
    });
  }
  function init() {
    var els = document.querySelectorAll('details[data-w40]');
    for (var i = 0; i < els.length; i++) {
      (function (el) {
        el.addEventListener('toggle', function () { if (el.open) draw(el); });
        if (el.open) draw(el);
      })(els[i]);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
