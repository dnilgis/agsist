/* The booking page (/sponsor), Nov 11, 2026: two spots, one business in each.
 *
 * Everything a buyer sees here is read, not typed:
 *   prices, terms               data/rate-card.json (sponsors pay by check or bank wire only, Nov 13, 2026:
 *                               nothing on this page takes a card or links to a payment)
 *   numbers                     data/sponsor-spots.json (proof.states: each state's own engaged visits, GA4's own window, updated each day)
 *   sitewide taken              data/sponsor.json (the sitewide sponsor, active)
 *   states taken                data/geo-sponsors.json (a live entry for that state)
 *   cattle taken                data/cattle-sponsor.json (a live entry: one business on every cattle page, $29 a month, Dec 3, 2026)
 *
 * The form ("Book this spot") goes to the subs worker (/sponsor-apply), which stores
 * tier page|daily: the Sitewide Sponsor travels as tier "daily", a State Sponsor as tier "page"
 * with the slot state-<xx>, and the Cattle Sponsor as tier "page" with the slot "cattle" (scripts/sponsor_apply.py card_tier reads all back). Nothing
 * is published from here: the applicant confirms by email, every ad is checked by hand, and it
 * goes live the day the check or wire arrives (live on receipt). If the worker cannot take it, the form offers the same
 * details as an email instead of losing them.
 *
 * Nov 30, 2026: the page is checked again at the moment of sending (a page left open for an hour may show a spot that
 * has since been sold), and a State Sponsor may add a second line for its card; it rides in the note after "Card line:"
 * (scripts/sponsor_book.py reads it back). The job re-checks the spot before it mails the confirm link, before the
 * invoice and before the ad goes live, so this check only saves a buyer the wait.
 *
 * ?sponsor-preview=1 shows the sitewide spot as taken (a picture of a sold spot) and sends nothing.
 */
(function () {
  'use strict';
  var WORKER = 'https://agsist-api.dnilgis.workers.dev';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('spa-form');
  if (!form) return;
  var SLUGS = 'alabama:AL alaska:AK arizona:AZ arkansas:AR california:CA colorado:CO connecticut:CT delaware:DE florida:FL georgia:GA hawaii:HI idaho:ID illinois:IL indiana:IN iowa:IA kansas:KS kentucky:KY louisiana:LA maine:ME maryland:MD massachusetts:MA michigan:MI minnesota:MN mississippi:MS missouri:MO montana:MT nebraska:NE nevada:NV new-hampshire:NH new-jersey:NJ new-mexico:NM new-york:NY north-carolina:NC north-dakota:ND ohio:OH oklahoma:OK oregon:OR pennsylvania:PA rhode-island:RI south-carolina:SC south-dakota:SD tennessee:TN texas:TX utah:UT vermont:VT virginia:VA washington:WA west-virginia:WV wisconsin:WI wyoming:WY';
  var STATES = SLUGS.split(' ').map(function (p) {
    var kv = p.split(':');
    return { code: kv[1], slug: kv[0], name: kv[0].split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ') };
  }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  var S = { card: null, spots: null, swTaken: false, ctTaken: false, taken: {} };
  var preview = /[?&]sponsor-preview=1(?:&|$)/.test(location.search);
  /* ?ref=<slug> from an outreach link (lower case letters, digits and dashes, at most 40; anything else is
     ignored, nothing is stored): it rides on every email link's subject and in the form's note. */
  var REF = (/[?&]ref=([a-z0-9-]{1,40})(?:&|$)/.exec(location.search) || [])[1] || '';
  function refMail(scope) {
    if (!REF || !scope) return;
    [].forEach.call(scope.querySelectorAll('a[href^="mailto:sig@agsist.com?subject="]'), function (a) {
      if (a.hasAttribute('data-ref')) return;
      var m = /^(mailto:sig@agsist\.com\?subject=)([^&]*)(.*)$/.exec(a.getAttribute('href'));
      a.setAttribute('href', m[1] + m[2] + encodeURIComponent(': ' + REF) + m[3]);
      a.setAttribute('data-ref', '1');
    });
  }
  refMail(document);

  function get(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return null; }); }
  function tier(id) { return S.card && (S.card.tiers || []).filter(function (t) { return t.id === id; })[0]; }
  function months() { return (S.card && S.card.year_months) || 10; }
  function n(x) { return Number(x).toLocaleString('en-US'); }
  function byCode(c) { return STATES.filter(function (s) { return s.code === c; })[0]; }
  function topic(id) { return S.card && (S.card.topics || []).filter(function (t) { return t.id === id; })[0]; }
  function statePrice(c) { var t = tier('state'); return t ? ((t.price_by_state && t.price_by_state[c]) || t.price_month) : 0; }
  function soon(c) { var t = tier('state'); return !!(t && (t.opens_soon || []).indexOf(c) >= 0); }
  function stateOpen(c) { return !!c && !soon(c) && !S.taken[c]; }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayTxt(x) { var p = String(x || '').split('-'); return p.length === 3 ? MON[+p[1] - 1] + ' ' + (+p[2]) : ''; }
  function val(id) { return ($(id).value || '').trim(); }
  function today() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }

  function fillSelect(sel, withBlank) {
    var html = withBlank ? '<option value="">Pick a state</option>' : '';
    STATES.forEach(function (s) {
      var p = statePrice(s.code);
      var note = soon(s.code) ? 'opens soon' : S.taken[s.code] ? 'taken' : (p ? '$' + p + ' a month' : '');
      html += '<option value="' + s.code + '"' + (soon(s.code) || S.taken[s.code] ? (withBlank ? '' : ' disabled') : '') + '>' +
        s.name + (note ? ' · ' + note : '') + '</option>';
    });
    sel.innerHTML = html;
  }

  function stateLine(c) {
    var s = byCode(c), el = $('sp-state-live');
    if (!s) { el.textContent = 'Pick a state to see its numbers and price.'; return; }
    /* the state's own engaged visits over GA4's own window, updated each day (data/sponsor-spots.json proof.states); state-level only */
    var ps = (S.spots && S.spots.proof && S.spots.proof.states) || {};
    var e = ps.engaged && ps.engaged[c];
    var nums = typeof e === 'number' && e > 0 && ps.start && ps.end
      ? n(e) + ' engaged visits from ' + s.name + ' readers, ' + dayTxt(ps.start) + ' to ' + dayTxt(ps.end) + ' (' + n(Math.round(e / (ps.days || 30))) + ' a day). '
      : '';
    var p = statePrice(c);
    el.innerHTML = '<b>' + s.name + ':</b> ' + nums +
      (soon(c) ? 'This state opens soon' + (p ? ', at $' + n(p) + ' a month or $' + n(p * months()) + ' a year.' : '.') : S.taken[c] ? 'Taken right now.' : p ? '$' + n(p) + ' a month or $' + n(p * months()) + ' a year.' : '');
  }

  function setButtons(spot, open, c) {
    var box = document.querySelector('[data-btns="' + spot + '"]'), st = document.querySelector('[data-status="' + spot + '"]');
    if (!box) return;
    box.hidden = !open;
    if (st) {
      st.hidden = open;
      st.innerHTML = open ? '' : spot === 'cattle'
        ? 'Taken right now. <a href="mailto:sig@agsist.com?subject=AGSIST%20cattle%20spot">Ask to be next.</a>'
        : spot === 'sitewide'
        ? 'Taken right now. <a href="mailto:sig@agsist.com?subject=AGSIST%20sitewide%20spot">Ask to be next.</a>'
        : (c && soon(c) ? 'This state opens soon.' : 'Taken right now.') + ' <a href="mailto:sig@agsist.com?subject=AGSIST%20state%20spot">Ask to be next.</a>';
      refMail(st);
    }
  }

  function syncState() {
    var c = $('sp-state').value;
    stateLine(c);
    setButtons('state', !c || stateOpen(c), c);
  }

  function pick(spot, c) {
    var r = form.querySelector('input[name=tier][value="' + spot + '"]');
    if (r) r.checked = true;
    if (c && stateOpen(c)) $('spa-state').value = c;
    syncForm();
  }

  function syncForm() {
    var t = (form.querySelector('input[name=tier]:checked') || {}).value;
    $('spa-state-row').hidden = t !== 'state';
    var l2 = $('spa-line2-row');
    if (l2) l2.hidden = t !== 'state' && t !== 'cattle';
  }

  /* the cattle spot is sold: a switched-on entry that has not ended (a start day ahead still counts, like a state) */
  function cattleSold(d, day) {
    return !!(d && (d.sponsors || []).some(function (e) { return e && e.active === true && !(e.end && e.end < day); }));
  }

  /* what is sold right now, read fresh (no cache) at the moment of sending: {sw: bool, ct: bool, taken: {XX: true}} or null */
  function fresh() {
    return Promise.all([get('/data/sponsor.json?_=' + Date.now()), get('/data/geo-sponsors.json?_=' + Date.now()), get('/data/cattle-sponsor.json?_=' + Date.now())]).then(function (r) {
      if (!r[0] || !r[1] || !r[2]) return null;
      var day = today(), taken = {};
      (r[1].sponsors || []).forEach(function (e) {
        if (!e || e.active !== true || !Array.isArray(e.states)) return;
        if (e.end && e.end < day) return;
        e.states.forEach(function (c) { taken[c] = true; });
      });
      var sp = r[0];
      return { sw: !!(sp && sp.active === true && !sp.is_house_ad && sp.advertiser && !(sp.end && sp.end < day)), ct: cattleSold(r[2], day), taken: taken };
    });
  }

  Promise.all([get('/data/rate-card.json'), get('/data/sponsor-spots.json'), get('/data/sponsor.json'), get('/data/geo-sponsors.json'), get('/data/cattle-sponsor.json')]).then(function (r) {
    S.card = r[0]; S.spots = r[1];
    var sp = r[2];
    S.swTaken = preview || !!(sp && sp.active === true && !sp.is_house_ad && sp.advertiser);
    var day = today();
    S.ctTaken = cattleSold(r[4], day);
    ((r[3] && r[3].sponsors) || []).forEach(function (e) {
      if (!e || e.active !== true || !Array.isArray(e.states)) return;
      if (e.start && e.start > day) return;
      if (e.end && e.end < day) return;
      e.states.forEach(function (c) { S.taken[c] = true; });
    });
    fillSelect($('sp-state'), true);
    fillSelect($('spa-state'), false);
    var q = new URLSearchParams(location.search);
    var want = String(q.get('state') || '').toUpperCase();
    var slot = q.get('slot') || '';
    var m = /^(?:cash-bids|rent)-([a-z-]+)$/.exec(slot);
    if (!byCode(want) && m) { var bs = STATES.filter(function (s) { return s.slug === m[1] || s.code.toLowerCase() === m[1]; })[0]; if (bs) want = bs.code; }
    if (byCode(want)) $('sp-state').value = want;
    var first = $('spa-state').querySelector('option:not([disabled])');
    if (first) $('spa-state').value = first.value;
    setButtons('sitewide', !S.swTaken, '');
    setButtons('cattle', !S.ctTaken, '');
    syncState();
    var t = q.get('tier');
    if (t === 'sitewide' || t === 'daily') pick('sitewide');
    else if (t === 'cattle' && !S.ctTaken) pick('cattle');
    else pick('state', byCode(want) ? want : '');
    if (S.swTaken) { var sr = form.querySelector('input[name=tier][value="sitewide"]'); if (sr) { sr.disabled = true; if (sr.checked) pick('state'); } }
    if (S.ctTaken) { var cr = form.querySelector('input[name=tier][value="cattle"]'); if (cr) { cr.disabled = true; if (cr.checked) pick('state'); } }
  });

  $('sp-state').addEventListener('change', syncState);
  form.addEventListener('change', syncForm);
  [].forEach.call(document.querySelectorAll('[data-invoice]'), function (a) {
    a.addEventListener('click', function () {
      var spot = a.getAttribute('data-invoice');
      pick(spot, spot === 'state' ? $('sp-state').value : '');
    });
  });

  function msg(t, err) { var m = $('spa-msg'); m.textContent = t; m.className = 'sp-msg full' + (err ? ' err' : ''); }

  function fallbackMail(p, what) {
    var lines = ['Spot: ' + what, 'How I pay: ' + p.pay, 'Business: ' + p.company, 'Link: ' + p.url, 'Ad line: ' + p.headline,
      'Second line: ' + ((/Card line:\s*(.+)$/.exec(p.body) || [])[1] || ''),
      'Name: ' + p.contact, 'Phone: ' + (p.phone || ''), 'Email: ' + p.email];
    if (REF) lines.push('Ref: ' + REF);
    return 'mailto:sig@agsist.com?subject=' + encodeURIComponent('AGSIST sponsor spot: ' + p.company + (REF ? ': ' + REF : '')) +
      '&body=' + encodeURIComponent(lines.join('\n'));
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var t = (form.querySelector('input[name=tier]:checked') || {}).value || '';
    var c = t === 'state' ? $('spa-state').value : '';
    var s = byCode(c);
    /* check or bank wire only (Nov 13, 2026): the one choice is how often we invoice */
    var pay = (form.querySelector('input[name=pay]:checked') || {}).value === 'year' ? 'yearly invoice, check or bank wire' : 'monthly invoice, check or bank wire';
    var line2 = (t === 'state' || t === 'cattle') && $('spa-line2') ? val('spa-line2').replace(/\s+/g, ' ').slice(0, 160) : '';
    var p = { tier: t === 'sitewide' ? 'daily' : 'page', slot: t === 'cattle' ? 'cattle' : t === 'state' && s ? 'state-' + s.code.toLowerCase() : '',
      company: val('spa-company'), url: val('spa-url'), headline: val('spa-headline'),
      body: 'How I pay: ' + pay + (REF ? '. Ref: ' + REF : '') + (line2 ? ' Card line: ' + line2 : ''),
      contact: val('spa-contact'), phone: val('spa-phone'), email: val('spa-email'), logo: '',
      terms: $('spa-terms').checked, _gotcha: (form.querySelector('[name=_gotcha]') || {}).value || '', pay: pay };
    var miss = [];
    if (t !== 'sitewide' && t !== 'state' && t !== 'cattle') miss.push('a spot');
    if (t === 'sitewide' && S.swTaken) miss.push('a spot that is open');
    if (t === 'cattle' && S.ctTaken) miss.push('a spot that is open');
    if (t === 'state' && !stateOpen(c)) miss.push('an open state');
    if (p.company.length < 2) miss.push('your business name');
    if (!p.contact) miss.push('your name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.email)) miss.push('a working email');
    if (p.headline.length < 3) miss.push('an ad line');
    if (!p.url) miss.push('your link');
    if (!p.terms) miss.push('a tick in the box');
    if (miss.length) { msg('Almost there. Please add ' + miss.join(', ') + '.', true); return; }
    if (preview) { msg('Preview: nothing was sent.'); return; }
    var what = t === 'sitewide' ? 'Sitewide Sponsor' : t === 'cattle' ? 'Cattle Sponsor' : 'State Sponsor, ' + (s ? s.name : '');
    var go = $('spa-go');
    go.disabled = true; msg('Sending...');
    var body = {}; for (var k in p) if (k !== 'pay') body[k] = p[k];
    fresh().then(function (now) {
      /* sold since this page loaded: say so now and send nothing (a null answer, the data not readable, sends: the job checks again) */
      if (now && ((t === 'sitewide' && now.sw) || (t === 'cattle' && now.ct) || (t === 'state' && now.taken[c]))) {
        if (t === 'sitewide') S.swTaken = true; else if (t === 'cattle') S.ctTaken = true; else S.taken[c] = true;
        go.disabled = false;
        fillSelect($('sp-state'), true); fillSelect($('spa-state'), false);
        var nx = $('spa-state').querySelector('option:not([disabled])'); if (nx) $('spa-state').value = nx.value;
        if (t === 'sitewide') { setButtons('sitewide', false, ''); } else if (t === 'cattle') { setButtons('cattle', false, ''); } else { syncState(); }
        msg((t === 'sitewide' ? 'The sitewide spot' : t === 'cattle' ? 'The cattle spot' : (s ? s.name : 'That state')) + ' was taken while this page was open. Nothing was sent.', true);
        return null;
      }
      return fetch(WORKER + '/sponsor-apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    })
      .then(function (r) { return r === null ? null : r.json().catch(function () { return { ok: false, http: r.status }; }).then(function (j) { j.http = r.status; return j; }); })
      .then(function (j) {
        if (j === null) return;
        if (j && j.ok === true) {
          form.hidden = true; $('spa-done-email').textContent = p.email; $('spa-done').hidden = false;
          try { if (typeof gtag === 'function') gtag('event', 'sponsor_apply', { tier: t, slot: p.slot || t }); } catch (x) {}
          $('book').scrollIntoView({ behavior: 'smooth' });
          return;
        }
        if (j && j.error && j.http !== 404) { go.disabled = false; msg(j.error.charAt(0).toUpperCase() + j.error.slice(1) + '.', true); return; }
        throw 0;
      })
      .catch(function () {
        go.disabled = false;
        var m = $('spa-msg');
        m.className = 'sp-msg full err';
        m.innerHTML = 'The form could not reach our server just now. Nothing is lost: <a href="' +
          fallbackMail(p, what).replace(/"/g, '&quot;') + '">send these details by email</a> instead, or call 715-797-2428.';
      });
  });
})();
