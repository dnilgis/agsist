/* grain-move.js: "Grain movement" on /cash-bids/<state>/, loaded when the reader asks for it.
   The numbers live in /data/transport/state/<ST>.json (written weekly by the transport job). The file holds every
   figure, week, sample size and the claim sentence; this script only lays them out and formats dates and numbers.
   Each block is judged on its own week: one whose week is too old (over 14 days for barge and basis, over 28 for the
   railcar tables, which post about two weeks late) is held back with a plain note, and one the weekly job could not
   refresh says when it was last read. The sections sit side by side; no
   sentence links them and none says one moved the other. A missing file prints a plain note. */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* days a week may be old before its block is held back: the railcar tables post about two weeks after the week
     ends (orders 14 days, carloads 13), so they get that lag plus a week; barge and basis post within days */
  var STALE_DAYS = 14, STALE_RAIL_DAYS = 28;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function day(iso, withYear) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '';
    return MON[+m[2] - 1] + ' ' + (+m[3]) + (withYear ? ', ' + m[1] : '');
  }
  function num(v) { return v == null ? 'n/a' : Number(v).toLocaleString('en-US'); }
  function cents(c) {
    if (c == null) return 'n/a';
    if (window.AG && AG.px && AG.px.basis) return AG.px.basis(c);
    return c === 0 ? 'even' : (c > 0 ? '+' : '−') + Math.abs(c) + '¢';
  }
  function stale(week, limit) { return age(week) > (limit || STALE_DAYS); }
  function held(title, week) {
    return '<h3>' + title + '</h3><p class="cbt-sub">The latest week we have is ' + day(week, true)
      + ', too old to show. It is held back until the next weekly read.</p>';
  }
  function carried(b) {
    return b && b.not_read_since
      ? '<p class="cbt-sub"><b>Last read ' + day(b.not_read_since, true) + '.</b> It could not be refreshed since; the week it describes is shown.</p>'
      : '';
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function age(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return 9999;
    return (Date.now() - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 864e5;
  }

  function railOrders(o, name) {
    var title = 'Railcars: manifest (single-car) grain car orders in ' + esc(name);
    if (stale(o.week, STALE_RAIL_DAYS)) return held(title, o.week);
    var h = '<h3>' + title + '</h3>' + carried(o);
    var who = o.railroads && o.railroads.length ? o.railroads.join(', ') : 'no railroad';
    h += '<p class="cbt-sub">Week ending ' + day(o.week, true) + (o.published ? ', filed ' + day(o.published) : '')
      + '. Filed by ' + esc(who) + ' (n = ' + plural((o.railroads || []).length, 'railroad') + '). '
      + 'Cars ordered, cars filled, and orders past due that week. Manifest means single cars: shuttle and unit trains are not included.</p>';
    h += '<div class="cbt-scroll"><table class="cbt-t"><thead><tr><th>Week ending</th><th class="n">Ordered</th>'
      + '<th class="n">Filled</th><th class="n">Past due</th></tr></thead><tbody>';
    h += '<tr><td><b>' + day(o.week, true) + '</b></td><td class="n">' + num(o.placed) + '</td><td class="n">'
      + num(o.filled) + '</td><td class="n">' + num(o.past_due) + '</td></tr>';
    (o.prior || []).forEach(function (p) {
      h += '<tr><td>' + day(p.week, true) + '</td><td class="n">' + num(p.placed) + '</td><td class="n">'
        + num(p.filled) + '</td><td class="n">' + num(p.past_due) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="cbt-sub">Earlier rows are the same week of earlier years, n = ' + plural(o.n_prior || 0, 'year')
      + (o.left_out ? '; ' + plural(o.left_out, 'year') + ' left out because other railroads filed' : '')
      + (o.n_prior ? '' : ', so no comparison is shown') + '. Of this week’s past-due orders, '
      + num(o.past_due_over10) + ' were 11 or more days late.</p>';
    return h;
  }
  function carloads(c) {
    var title = 'Railcars: grain carloads, whole country';
    if (stale(c.week, STALE_RAIL_DAYS)) return held(title, c.week);
    var h = '<h3>' + title + '</h3>' + carried(c);
    h += '<p class="cbt-sub">Week ending ' + day(c.week, true) + ': <b>' + num(c.value) + '</b> cars loaded with grain. '
      + 'This table has no state, so it is the U.S. total for the big railroads, not this state.</p>';
    if (c.prior && c.prior.length) {
      h += '<p class="cbt-sub">Same week of earlier years (n = ' + plural(c.n_prior, 'year') + '): '
        + c.prior.map(function (p) { return p.year + ' ' + num(p.value); }).join(', ')
        + (c.lo != null ? '. Range ' + num(c.lo) + ' to ' + num(c.hi) + '.' : '. Too few years for a range.') + '</p>';
    } else {
      h += '<p class="cbt-sub">No earlier year on file for this week, so no comparison is shown.</p>';
    }
    return h;
  }
  function barge(b, name) {
    var title = 'Barges: downbound river rate near ' + esc(name);
    var segs = b.segments.filter(function (s) { return !stale(s.week); });
    if (!segs.length) return held(title, b.segments[0].week);
    var h = '<h3>' + title + '</h3>' + carried(b);
    h += '<p class="cbt-sub">Rate as a percent of the 1976 tariff. A higher number is a dearer barge.</p><ul class="cbt-list">';
    segs.forEach(function (s) {
      var line = '<b>' + esc(s.name) + '</b>: ' + num(s.value) + '% for the week of ' + day(s.week, true);
      if (s.prev) line += ' (' + num(s.prev.value) + '% the week of ' + day(s.prev.week) + ')';
      line += '. ';
      if (s.lo != null) {
        line += 'The same week ' + (s.n_prior >= (s.of || 5) ? 'in the ' + (s.of || 5) + ' years before' : 'in ' + s.n_prior + ' of the ' + (s.of || 5) + ' years before')
          + ' ran ' + num(s.lo) + '% to ' + num(s.hi)
          + '%; this week is ' + (s.where === 'inside' ? 'inside that range' : s.where + ' it') + '. ';
      } else {
        line += 'No range shown: ' + esc(s.why || 'too few earlier years') + '. ';
      }
      if (s.prior && s.prior.length) {
        line += '<span class="mut">Earlier years: ' + s.prior.map(function (p) { return p.year + ' ' + num(p.value) + '%'; }).join(', ') + '.</span>';
      }
      h += '<li>' + line + '</li>';
    });
    return h + '</ul>';
  }
  function basis(b, name) {
    var crops = b.crops || {}, all = Object.keys(crops), h = '<h3>Our basis in ' + esc(name) + '</h3>';
    var keys = all.filter(function (k) { return !stale(crops[k].to); });
    if (all.length && !keys.length) {
      return h + '<p class="cbt-sub">The newest weekly line we have ends ' + day(crops[all[0]].to, true)
        + ', too old to show. It is held back until a current one forms.</p>';
    }
    if (!keys.length) return h + '<p class="cbt-sub">' + esc(b.why || 'No weekly basis line yet.') + '</p>';
    h += '<p class="cbt-sub">The middle basis (cash minus futures) of the elevators in our network, one futures month at a time, weekly.</p><ul class="cbt-list">';
    keys.forEach(function (k) {
      var c = crops[k], label = k === 'corn' ? 'Corn' : 'Soybeans';
      var line = '<b>' + label + '</b> against ' + esc(c.contract_label) + ': ' + cents(c.last) + ' for the week ending '
        + day(c.to, true) + ' (n = ' + plural(c.n_last, 'elevator') + '). ';
      if (c.change != null) {
        line += 'It was ' + cents(c.first) + ' the week ending ' + day(c.from, true) + ' (n = ' + plural(c.n_first, 'elevator')
          + '), ' + (c.change === 0 ? 'no change' : 'a change of ' + cents(c.change)) + ' over ' + plural(c.weeks - 1, 'week') + ' on this futures month.';
      } else {
        line += 'One week on this futures month so far, so no change is shown.';
      }
      h += '<li>' + line + '</li>';
    });
    h += '</ul><p class="cbt-sub">The weekly line shown here is the public one: it starts ' + day(b.public_from, true) + ' and keeps the last '
      + (b.window_days || 90) + ' days. Our full record began ' + day(b.record_began, true) + '.</p>';
    return h;
  }
  function render(doc) {
    var name = doc.name || doc.state, out = '';
    var r = doc.rail || {};
    if (r.orders) out += railOrders(r.orders, name);
    else if (r.orders_why) out += '<h3>Railcars: grain car orders in ' + esc(name) + '</h3><p class="cbt-sub">' + esc(r.orders_why) + '</p>';
    if (r.carloads) out += carloads(r.carloads);
    if (doc.barge && doc.barge.segments && doc.barge.segments.length) out += barge(doc.barge, name);
    else if (doc.barge_why) out += '<h3>Barges</h3><p class="cbt-sub">' + esc(doc.barge_why) + '</p>';
    if (doc.basis) out += basis(doc.basis, name);
    out += '<div class="cbt-note"><b>What this does not say.</b> These numbers sit side by side. We do not say railcars or barges '
      + 'moved basis, or the other way round. ' + esc(doc.claim || '') + '</div>';
    out += '<p class="cbt-sub">Sources: ' + (doc.credits || []).map(function (c) { return esc(c.who); }).join('; ') + '. File read '
      + day(doc.generated, true) + '.</p>';
    return out;
  }
  function open(btn) {
    var st = btn.getAttribute('data-grain-move');
    var box = document.getElementById(btn.getAttribute('aria-controls'));
    if (!st || !box) return;
    if (btn.getAttribute('aria-expanded') === 'true') {
      box.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = btn.getAttribute('data-label');
      return;
    }
    if (!btn.getAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
    if (box.getAttribute('data-done')) {
      box.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      btn.textContent = 'Hide grain movement';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Loading grain movement';
    fetch('/data/transport/state/' + encodeURIComponent(st) + '.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (doc) {
        box.innerHTML = render(doc);
        box.setAttribute('data-done', '1');
        box.hidden = false;
        btn.disabled = false;
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = 'Hide grain movement';
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = btn.getAttribute('data-label');
        box.hidden = false;
        box.innerHTML = '<p class="cbt-sub">No grain movement numbers for this state yet. Try again later.</p>';
      });
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-grain-move]');
    if (b) open(b);
  });
})();
