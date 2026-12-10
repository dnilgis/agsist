/* Fast Facts, My place (Oct 21, 2026; was /here, Oct 18). components/place.js holds the
   numbers and the row builders; this file finds the place, fetches only what My place
   shows, draws it, and hands the printed sheet to components/print-sheet.js.

   The ZIP is asked once: a saved ZIP (the keys loader.js reads) opens the place with no
   question, and location is used only when "Use my location" is tapped. Once a place is
   open the box folds behind "Change place". The answers come first (Nov 11, 2026: the best corn
   bid, the state spot, rain this month with one drought line, cash rent, farmland sales; worded by
   components/place-top.js from the same objects as the rows below), then the week map in a closed
   fold that loads only when opened. Four cards follow, one dated, sourced row per
   number (#f-corn-bid ... #f-daily). "More about this county" (the year's rain drawn and
   ranked, state ranks, neighbors, the long view, elevators against their neighbors) loads
   only when it is opened or a report is printed. Print is a button beside Change place: the
   sheet carries only the rows on screen, each with its source and date. No buyer, seller,
   elevator or co-op name is drawn anywhere: the page is indexed.

   URL: ?q= &fips= &zip= &at=lat,lng &print=<parts>, and the short f z a p keys the printed
   QR carries. The tab is the #hash (the head script in fast-facts.html sets it before paint;
   old #state, #us and #print links open My place). */
(function () {
  'use strict';
  var P = window.AgPlace, L = window.AGLayers, PT = window.AgPlaceTop;
  if (!P) return;
  var LS_ZIP = 'agsist_user_zip';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var SALES_JS = '/components/atlas-sales.js?v=67622';
  var CL_JS = '/components/change-lines.js?v=6';
  var CM_JS = '/components/changemap.js?v=4';
  var S = { top: null, cmWant: null, seq: 0, where: null, prof: null, county: null, pct: null, sales: {}, depth: null, print: { parts: P.PRINT_PARTS.slice(), more: false, rain: false }, started: false, facts: {}, user: false };
  var memo = {};

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function track(n, p) { try { if (typeof gtag === 'function') gtag('event', n, p || {}); } catch (e) {} }
  function getJSON(u, ms) {
    if (memo[u]) return memo[u];
    var p = new Promise(function (ok) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; ok(null); } }, ms || 12000);
      fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
        .then(function (j) { if (!done) { done = true; clearTimeout(t); ok(j); } });
    });
    memo[u] = p.then(function (j) { if (j == null) delete memo[u]; return j; });
    return memo[u];
  }
  function getText(u) { return fetch(u).then(function (r) { return r.ok ? r.text() : null; }).catch(function () { return null; }); }
  function mdy(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : ''; }
  function say(msg, err) {
    var el = $('h-status'); if (!el) return;
    el.textContent = msg || ''; el.className = 'h-status' + (err ? ' err' : '');
    if (err) { unpend(); var q = $('h-q'); if (q) q.setAttribute('aria-invalid', 'true'); }
  }
  function unpend() { document.documentElement.classList.remove('fx-pend'); }
  function smooth() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; } catch (e) { return 'auto'; } }
  function na(why) { return '<p class="h-na">' + esc(cap(why)) + '.</p>'; }
  function px(c, mode) { return window.AG && AG.px ? AG.px.price(c, mode ? { mode: mode } : null) : '$' + (c / 100).toFixed(2); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function loadScript(src, ready) {
    if (ready()) return Promise.resolve(true);
    return new Promise(function (ok) {
      var el = document.createElement('script');
      el.src = src; el.async = true;
      el.onload = function () { ok(ready()); };
      el.onerror = function () { ok(false); };
      document.head.appendChild(el);
    });
  }
  /* The rain drawing's stylesheet (the county rain page's), fetched with the depth only. */
  function css(href) {
    if (document.querySelector('link[href="' + href + '"]')) return Promise.resolve();
    return new Promise(function (ok) {
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = function () { ok(); };
      document.head.appendChild(l);
      setTimeout(ok, 4000);
    });
  }
  function tab() { return document.documentElement.getAttribute('data-fx') || 'place'; }

  /* ── one row ─────────────────────────────────────────────────────── */
  /* A fact from place.js into its row: the value, one line of context, the date and its source. */
  function factHtml(f) {
    var d = /^\d{4}-\d{2}-\d{2}$/.test(f.date || '') ? mdy(f.date) : (f.date || '');
    var a = f.src ? (f.src[1] && /^\/(?!\/)/.test(f.src[1]) ? '<a href="' + esc(f.src[1]) + '">' + esc(f.src[0]) + '</a>' : esc(f.src[0])) : '';  // our own pages stay linked; an outside source is named, not linked
    var s = (d || a) ? '<span class="fx-s">' + [esc(d), a].filter(Boolean).join(' &middot; ') + '</span>' : '';
    if (f.value == null) return '<p class="fx-b"><span class="fx-v fx-na">Not available</span>. <span class="fx-c">' + esc(cap(f.why)) + '.</span></p>' + s;
    return '<p class="fx-b"><span class="fx-v' + (f.long ? ' fx-vl' : '') + '">' + esc(f.value) + '</span>' + (f.ctx ? (f.join || '. ') + '<span class="fx-c">' + esc(f.ctx) + '</span>' : '') + '</p>' + s;
  }
  function fill(id, f) {
    var el = $(id); if (!el || !f) return;
    S.facts[id] = f;
    el.hidden = !!f.hide;
    var l = el.querySelector('.fx-l'); if (l && f.label) l.textContent = f.label;
    var b = el.querySelector('.fx-w'); if (b) b.innerHTML = factHtml(f);
    el.classList.toggle('fx-off', f.value == null);
  }
  function waitRows(ids) { ids.forEach(function (id) { delete S.facts[id]; var el = $(id), b = el && el.querySelector('.fx-w'); if (b) b.innerHTML = '<p class="fx-b fx-wait">Reading&hellip;</p>'; }); }

  /* ── the shared files, one builder per number ─────────────────────── */
  function futures(prefix) {
    getJSON('/data/prices.json').then(function (f) {
      var nb = (f && f.nearby) || {}, q = (f && f.quotes) || {};
      [['corn', 'Corn', '/corn-futures-prices'], ['beans', 'Soybean', '/soybean-futures-prices'], ['wheat', 'Wheat', '/wheat-futures-prices']].forEach(function (c) {
        var k = nb[c[0]] || {};
        fill(prefix + (c[0] === 'beans' ? 'soy' : c[0]) + '-fut', P.factFutures(f ? q[k.key] || q[c[0]] : null, c[1], k.label || '', c[2], px));
      });
    });
  }
  /* local: a promise of the bids within 50 mi ({corn, soybeans} from P.bestBids), for the local middle basis */
  function basis(prefix, st, local, from) {
    Promise.all([getJSON('/data/basis-states.json'), getJSON('/data/transport/basis.json'), local || Promise.resolve(null)]).then(function (a) {
      var s = a[0] && a[0].states && a[0].states[st], href = s && s.path ? s.path : '/basis', b = a[2] || {};
      [['corn', 'Corn'], ['soybeans', 'Soybeans']].forEach(function (c) {
        var mine = b[c[0]] && b[c[0]].medianBasis != null ? { median: b[c[0]].medianBasis, n: b[c[0]].nBasis, when: b.when } : null;
        fill(prefix + (c[0] === 'corn' ? 'corn' : 'soy') + '-basis', P.factBasis(a[0] ? P.stateBasis(a[0], st, c[0]) : { status: 'none', why: 'the basis file did not load' }, a[1] ? P.basisVsNormal(a[1], st, c[1]) : null, c[0], st, href, mine, from));
      });
    });
  }
  function progress(id, st, crop) { getJSON('/data/crop-progress.json').then(function (f) { fill(id, P.factProgress(f, st, crop)); }); }
  function usda(id) {
    getText('/usda-calendar.ics').then(function (t) {
      var r = P.nextReport(t, new Date());
      fill(id, P.factUsda(r, r ? r.at.toLocaleString('en-US', { timeZone: 'America/Chicago', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''));
    });
  }
  function centralDay() { try { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  /* the place's own state's co-op sheets first (components/fert-pick.js, the one chooser) */
  /* and the USDA dealer survey for the state (data/production-costs.json): the newer of the two shows,
     with its own date and source; the same file gives the farm diesel and propane rows */
  function fert(id, st) {
    var pc = getJSON('/data/production-costs.json'), today = centralDay();
    var F = window.AgFertPick;
    (F ? F.load(st || null) : getJSON('/data/fertilizer-prices.json')).then(function (f) {
      pc.then(function (c) { fill(id, P.factFert(f, c ? P.usdaFert(c, st, today) : null)); });
    });
  }
  function fuel(st) {
    var today = centralDay();
    getJSON('/data/production-costs.json').then(function (c) { fill('f-diesel', P.factFuel(c, st, 'diesel', today)); fill('f-propane', P.factFuel(c, st, 'propane', today)); });
  }
  function daily(id) { getJSON('/data/daily.json').then(function (f) { fill(id, P.factDaily(f)); }); }

  /* ── finding the place ───────────────────────────────────────────── */
  /* Our own place lookup (components/places.js, data/places/), loaded the first time a place is typed
     (2026-10-29: Open-Meteo's geocoder is commercial-use only for an ad-supported site). */
  var PLACES_JS = '/components/places.js?v=1';
  function places() {
    if (window.AGSIST_PLACES) return Promise.resolve(window.AGSIST_PLACES);
    if (!places.p) places.p = new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = PLACES_JS; s.async = true;
      s.onload = function () { if (window.AGSIST_PLACES) ok(window.AGSIST_PLACES); else { places.p = null; no(new Error('places')); } };
      s.onerror = function () { places.p = null; no(new Error('places')); };
      document.head.appendChild(s);
    });
    return places.p;
  }
  function geocode(name) {
    return places().then(function (PL) { return PL.search(name, { country: 'US', count: 10 }); })
      .then(function (d) { return (d && d.results) || []; });
  }
  function stFile(st) { return getJSON('/data/atlas/pct/' + st + '.json'); }
  function geoFile() { return getJSON('/data/atlas/counties.geo.json', 30000); }
  function pointToCounty(lat, lng) { return geoFile().then(function (g) { return g ? P.countyAt(g, lat, lng) : null; }); }
  function rowToCounty(r) {
    var st = P.stateFromName(r.admin1);
    if (!st) return Promise.resolve(null);
    return stFile(st).then(function (pct) {
      var f = pct && r.admin2 ? P.countyInState(pct, r.admin2) : null;
      return f || pointToCounty(r.latitude, r.longitude);
    });
  }
  function go(text, how) {
    var c = P.classify(text), my = ++S.seq;
    $('h-choices').innerHTML = '';
    if (c.kind === 'empty') { say('Type a ZIP, a town and state, or a county.', true); return Promise.resolve(false); }
    S.user = how !== 'link';
    var q = $('h-q'); if (q) q.removeAttribute('aria-invalid');
    track('here_find', { by: how || c.kind });
    if (c.kind === 'zip') return byZip(c.zip, my);
    if (c.kind === 'point') return byPoint(c.at, my, null);
    if (c.kind === 'county') return byCounty(c.name, c.st, my);
    return byTown(c.name, c.st, my, text);
  }
  function byZip(zip, my) {
    say('Looking up ZIP ' + zip + '…');
    return geocode(zip).then(function (res) {
      if (my !== S.seq) return false;
      var r = res.filter(function (x) { return (x.postcodes || []).indexOf(zip) >= 0; })[0] || res[0];
      if (!r) throw new Error('no zip');
      return rowToCounty(r).then(function (f) {
        if (my !== S.seq) return false;
        if (!f) throw new Error('no county');
        return open(f, { zip: zip, lat: r.latitude, lng: r.longitude, label: r.name + ', ' + (P.stateFromName(r.admin1) || ''), how: 'zip' }, my);
      });
    }).catch(function () {
      if (my !== S.seq) return false;
      /* The place lookup did not answer: the ZIP table the cash bid search uses, then the county map. */
      var net = window.AGSIST_BIDS_NET;
      return (net && net.zipCoord ? net.zipCoord(zip) : Promise.resolve(null)).then(function (pt) {
        if (my !== S.seq) return false;
        if (!pt) {
          /* a ZIP missing from a table that loaded is not a ZIP; a table that did not answer says so */
          var st = net && net.status ? net.status(zip) : 'failed';
          say(st === 'failed' || !net ? 'The place lookup did not answer. Try again in a minute, type the county, or pick on the map.' : 'No ZIP ' + zip + ' in the place lookup. Try the town and state, or the county.', true);
          return false;
        }
        return pointToCounty(pt.lat, pt.lon).then(function (f) {
          if (my !== S.seq) return false;
          if (!f) { say('ZIP ' + zip + ' did not land in a county. Try the town and state.', true); return false; }
          return open(f, { zip: zip, lat: pt.lat, lng: pt.lon, label: 'ZIP ' + zip, how: 'zip' }, my);
        });
      });
    });
  }
  function byPoint(at, my, label) {
    say('Finding the county…');
    return pointToCounty(at.lat, at.lng).then(function (f) {
      if (my !== S.seq) return false;
      if (!f) { say('That point is not inside a US county. The county figures cover the 50 states.', true); return false; }
      return open(f, { lat: at.lat, lng: at.lng, point: true, label: label || (at.lat.toFixed(4) + ', ' + at.lng.toFixed(4)), how: 'point' }, my);
    });
  }
  function byCounty(name, st, my) {
    say('Looking up ' + name + (st ? ', ' + st : '') + '…');
    return getJSON('/data/atlas/pct/index.json').then(function (idx) {
      if (my !== S.seq) return false;
      if (!idx) { say('The county list did not load. Try again in a minute.', true); return false; }
      var hits = P.findCounty(idx, name, st);
      if (!hits.length) { say('No county called “' + name + '”' + (st ? ' in ' + P.STATES[st] : '') + '. Check the spelling, or type a town or ZIP.', true); return false; }
      if (hits.length === 1) return open(hits[0].fips, { label: hits[0].name + ', ' + hits[0].st, how: 'county' }, my);
      choose(hits.map(function (h) { return { text: h.name + ', ' + h.st, fips: h.fips }; }), 'More than one “' + name + '”. Pick yours:');
      return false;
    });
  }
  function byTown(name, st, my, typed) {
    say('Looking up ' + typed + '…');
    return geocode(name).then(function (res) {
      if (my !== S.seq) return false;
      if (st) res = res.filter(function (r) { return P.stateFromName(r.admin1) === st; });
      var seen = {}, uniq = [];
      res.forEach(function (r) { var k = r.admin1 + '|' + (r.admin2 || r.name); if (!seen[k] && P.stateFromName(r.admin1)) { seen[k] = 1; uniq.push(r); } });
      if (!uniq.length) { say('No place called “' + name + '”' + (st ? ' in ' + P.STATES[st] : '') + '. Try a ZIP, or the county.', true); return false; }
      if (uniq.length === 1) return townOpen(uniq[0], my);
      choose(uniq.slice(0, 8).map(function (r) { return { text: r.name + ', ' + (r.admin2 ? r.admin2 + ', ' : '') + P.stateFromName(r.admin1), row: r }; }), 'More than one “' + name + '”. Pick yours:');
      return false;
    }).catch(function () {
      if (my !== S.seq) return false;
      say('The place lookup did not answer. Type the county (“Barron County, WI”), or pick on the map.', true);
      return false;
    });
  }
  function townOpen(r, my) {
    return rowToCounty(r).then(function (f) {
      if (my !== S.seq) return false;
      if (!f) { say('That town did not land in a county.', true); return false; }
      return open(f, { lat: r.latitude, lng: r.longitude, label: r.name + ', ' + P.stateFromName(r.admin1), how: 'town' }, my);
    });
  }
  function choose(list, lead) {
    say(lead);
    var box = $('h-choices');
    box.innerHTML = list.map(function (c, i) { return '<button type="button" class="h-chip" data-i="' + i + '">' + esc(c.text) + '</button>'; }).join('');
    box.onclick = function (e) {
      var b = e.target.closest('button[data-i]'); if (!b) return;
      var c = list[+b.getAttribute('data-i')], my = ++S.seq;
      box.innerHTML = '';
      if (c.fips) open(c.fips, { label: c.text, how: 'county' }, my); else townOpen(c.row, my);
    };
  }
  /* The ZIP saved on this device, from the keys loader.js reads: agsist-wx-loc, then
     agsist_user_zip, then agsist_zip. */
  function savedZip() {
    var o = null;
    try { o = JSON.parse(lsGet('agsist-wx-loc') || 'null'); } catch (e) { o = null; }
    if (o && /^\d{5}$/.test(String(o.zip || ''))) return String(o.zip);
    var z = String(lsGet('agsist_user_zip') || lsGet('agsist_zip') || '');
    return /^\d{5}$/.test(z) ? z : null;
  }

  /* ── one county ──────────────────────────────────────────────────── */
  function open(fips, where, my) {
    var st = P.stateOf(fips);
    if (!st) { say('I don\u2019t know that county code. Try a ZIP or the county name.', true); return Promise.resolve(false); }
    say('Reading the county figures…');
    return Promise.all([stFile(st), getJSON(ATLAS_COUNTY_HOST + fips + '.json'), getJSON('/data/layers.json')]).then(function (a) {
      if (my != null && my !== S.seq) return false;
      var pct = a[0], county = a[1], reg = null;
      try { reg = a[2] && L ? L.load(a[2]) : null; } catch (e) { reg = null; }
      var prof = pct ? P.profile(pct, fips, reg) : null;
      if (!prof) { say('The county figures did not load. Refresh in a minute.', true); return false; }
      where = where || {};
      if (where.lat == null && prof.center) { where.lat = prof.center.lat; where.lng = prof.center.lng; where.center = true; }
      S.where = where; S.prof = prof; S.county = county; S.pct = pct; S.depth = null; S.fig = null; S.rank = null;
      if (where.zip) savePlace(where, prof);
      render();
      writeUrl();
      loadCards(fips);
      changeMap(fips);
      if ($('h-more') && $('h-more').open) loadDepth();
      /* a lookup the reader started: say where it landed and move focus there */
      say(S.user ? 'Showing ' + prof.name + ', ' + prof.stName + '.' : '');
      if (S.user) { var t = $('h-title'); if (t) { try { t.focus({ preventScroll: false }); } catch (e) { t.focus(); } } }
      S.user = false;
      return true;
    });
  }
  function writeUrl() {
    var w = S.where || {}, p = S.prof, q = [];
    if (!p) return;
    q.push('fips=' + p.fips);
    if (w.zip) q.push('zip=' + w.zip);
    else if (w.lat != null && !w.center) q.push('at=' + (+w.lat).toFixed(4) + ',' + (+w.lng).toFixed(4));
    if (w.how === 'town' && w.label) q.push('q=' + encodeURIComponent(w.label));
    var pr = P.printParam(S.print);
    if (pr) q.push('print=' + pr);
    try { history.replaceState(null, '', location.pathname + '?' + q.join('&') + location.hash); } catch (e) {}
  }
  /* The ZIP goes where the rest of the site reads it (components/loader.js), so the header's
     "Bids near" chip and every other page agree with this one. */
  function savePlace(w, p) {
    lsSet(LS_ZIP, w.zip); lsSet('agsist_zip', w.zip);
    var town = w.label && !/^ZIP /.test(w.label) ? String(w.label).split(',')[0].trim() : '';
    var prior = null;
    try { prior = JSON.parse(lsGet('agsist-wx-loc') || 'null'); } catch (e) { prior = null; }
    if (!(prior && prior.zip === w.zip && prior.lat != null) && w.lat != null && !w.center) {
      lsSet('agsist-wx-loc', JSON.stringify({ lat: +w.lat, lon: +w.lng, label: town ? town + ', ' + p.st : w.zip, ts: Date.now(), zip: w.zip, state: p.st, county: p.name, zipTyped: true }));
    } else if (prior && prior.zip !== w.zip) lsSet('agsist-wx-loc', null);
    try { window.dispatchEvent(new Event('focus')); } catch (e) {}
  }
  function fromWords(w) { return w.zip ? 'ZIP ' + w.zip : w.center ? 'the county center' : w.how === 'town' ? w.label : 'this spot'; }

  /* ── drawing ─────────────────────────────────────────────────────── */
  function hasSales(st) { var A = window.AtlasSales; return /^(IL|WI|FL)$/.test(st) || !!(A && A.STATES && A.STATES[st]); }
  /* Florida's county files and their index are on agsist-data (FSLand.LAND_HOST, Nov 5, 2026) */
  var LAND_HOST = { FL: 'https://dnilgis.github.io/agsist-data/land/fl/' };
  /* The county Atlas files (data/atlas/counties/<fips>.json) are on agsist-data too (Nov 26, 2026) */
  var ATLAS_COUNTY_HOST = 'https://dnilgis.github.io/agsist-data/data/atlas/counties/';
  function salesIn(st) {
    if (!hasSales(st)) return Promise.resolve(false);
    if (!(st in S.sales)) S.sales[st] = getJSON((LAND_HOST[st] || '/data/land/' + st.toLowerCase() + '/') + 'index.json', 10000).then(function (ix) { return !!(ix && ix.counties && ix.counties.length); });
    return S.sales[st];
  }
  function drawDeeper(sales) {
    var p = S.prof, w = S.where || {};
    if (!p) return;
    /* the reader's own saved Field Scout fields (this device only) give "Soil of your field" (P.fieldSoil) */
    var fields = null; try { fields = JSON.parse(lsGet('agsist-fs-fields') || 'null'); } catch (e) { fields = null; }
    var list = P.deeper({ fips: p.fips, st: p.st, slug: p.slug, flags: p.flags, lat: w.lat, lng: w.lng, zip: w.zip, point: !!w.point && !w.center, sales: !!sales, fields: fields });
    $('h-links').innerHTML = list.map(function (l) { return '<a href="' + esc(l.href) + '" data-k="' + l.id + '">' + esc(l.text) + '</a>'; }).join('');
  }
  function render() {
    var p = S.prof, w = S.where;
    document.documentElement.classList.add('h-has');
    $('h-title').textContent = p.name + ', ' + p.stName;
    var from = w.zip ? 'ZIP ' + w.zip + (w.label && w.label !== 'ZIP ' + w.zip ? ' (' + w.label + ')' : '') : w.how === 'town' ? w.label : w.point ? 'the point ' + w.label : null;
    var town = w.label && !/^ZIP /.test(w.label) ? String(w.label).split(',')[0].trim() : '';
    $('h-where').textContent = w.zip ? (town ? 'Near ' + town + ', ZIP code ' + w.zip + '.' : 'ZIP code ' + w.zip + '.') : w.how === 'town' ? 'Near ' + w.label + '.' : w.point ? 'From the point ' + w.label + '.' : '';
    $('h-cm-st').textContent = p.stName;
    topStart(p);
    $('h-sent').textContent = p.sentence;
    $('h-find').hidden = true;
    $('h-tools').hidden = false;
    $('h-change-l').textContent = from || (p.name + ', ' + p.st);
    $('h-keep-l').textContent = p.name;
    $('h-keep').hidden = true;
    unpend();
    drawDeeper(false);
    var fips = p.fips;
    salesIn(p.st).then(function (has) { if (has && S.prof && S.prof.fips === fips) drawDeeper(true); });
    var nb = p.neighbors.filter(function (n) { return n.name; });
    $('h-nb').innerHTML = nb.length ? 'Next door: ' + nb.map(function (n) { return '<a href="?fips=' + n.fips + '" data-fips="' + n.fips + '">' + esc(n.name) + '</a>'; }).join(' · ') : '';
    drawOdd(p);
    resetDepth();
    applyPrint();
    $('h-place').hidden = false;
    if ($('h-map-box').open) drawMap();
  }

  /* What stands out here against its own record: at most three lines from the county's own
     Atlas record, each with the years it was weighed against. Nothing shows when none passes. */
  function drawOdd(p) {
    var box = $('h-odd'), list = P.unusualHere(S.county, thisYear()).slice(0, 3);
    S.odd = list;
    if (!list.length) { box.hidden = true; $('h-odd-l').innerHTML = ''; return; }
    box.hidden = false;
    $('h-odd-l').innerHTML = list.map(function (l) {
      return '<li><span>' + esc(l.words) + '</span> <span class="h-src">' + esc(P.srcName(l.source, l.from + '-' + l.latest.year)) + '.</span></li>';
    }).join('');
  }

  /* ── the answers at the top (components/place-top.js words them) ─────────── */
  /* Cards come in as their files answer; a card whose numbers are missing stays hidden, so the top
     never says a file did not answer. The state spot sits under the first answer. */
  function topStart(p) {
    S.top = { st: p.st, stName: p.stName };
    ['pt-bid', 'pt-rain', 'pt-rent', 'pt-land'].forEach(function (id) { var el = $(id); if (el) { el.hidden = true; el.innerHTML = ''; } });
    var sp = $('pt-spot');
    if (sp && sp.getAttribute('data-state-spot') !== p.st) {
      var had = sp.getAttribute('data-state-spot');
      sp.innerHTML = ''; sp.setAttribute('data-state-spot', p.st);
      /* the state sponsor code already ran for another state (or before a place was open): ask it again */
      var G = window.AgsistGeo;
      if (G && G.run && window.__geoSponsor && (had || !document.querySelector('.geo-spon'))) { try { G.run(null); } catch (e) { /* no card */ } }
    }
  }
  function src(parts) { return '<p class="pt-src">' + parts.filter(Boolean).join(' &middot; ') + '</p>'; }
  function head(id, t) { return '<h3 class="pt-h" id="' + id + '-h">' + esc(t) + '</h3>'; }
  function big(v, unit) { return '<p class="pt-v"><span class="pt-n">' + esc(v) + '</span>' + (unit ? ' <span class="pt-u">' + esc(unit) + '</span>' : '') + '</p>'; }
  function topBid(t) {
    var h = head('pt-bid', 'Best corn cash bid near you') + big(t.price, 'a bushel') +
      '<p class="pt-t">' + esc(t.mi === 0 ? 'Less than a mile away' : t.mi === 1 ? '1 mile away' : t.mi + ' miles away') + (t.delivery ? ', for ' + esc(t.delivery) : '') + '.' +
      (t.partial ? ' From a short list; not every elevator near you is in it.' : '') + '</p>';
    if (t.soy) h += '<div class="pt-tiles"><p class="pt-tile"><b>' + esc(t.soy.price) + '</b><span>Best soybean bid, ' + esc(t.soy.mi === 1 ? '1 mile' : t.soy.mi + ' miles') + '</span></p></div>';
    return h + src([t.posted ? 'Cash bids, read ' + esc(t.posted) : '', '<a href="' + esc(S.top.bidHref || '/cash-bids') + '">See every bid near you</a>']);
  }
  function topRain(t, d) {
    var h = head('pt-rain', t ? 'Rain this month' : 'Drought');
    if (t) {
      h += big(t.inches.toFixed(2) + ' in', t.words || '');
      if (t.normal != null) {
        var max = Math.max(t.inches, t.normal) || 1;
        function bar(lbl, v, cls) { return '<div class="pt-bar"><span class="pt-bl">' + esc(lbl) + '</span><span class="pt-bt"><span class="pt-bf ' + cls + '" style="width:' + Math.max(1, Math.round(v / max * 100)) + '%"></span></span><span class="pt-bn">' + v.toFixed(2) + ' in</span></div>'; }
        h += '<div class="pt-bars" role="img" aria-label="' + esc(t.month + ' so far ' + t.inches.toFixed(2) + ' inches; normal for the same days ' + t.normal.toFixed(2) + ' inches') + '">' + bar(t.mon + ' so far', t.inches, 'pt-now') + bar('Normal', t.normal, 'pt-norm') + '</div>';
      }
      if (t.year != null) h += '<p class="pt-t">Since Jan 1: ' + t.year.toFixed(2) + ' inches' + (t.yearWords ? ', ' + esc(t.yearWords) : '') + '.</p>';
    }
    if (d) h += '<p class="pt-t pt-dr' + (d.change ? ' pt-' + d.change.split(' ')[0] : '') + '">Drought: ' + esc(d.line.charAt(0).toLowerCase() + d.line.slice(1)) + '</p>';
    var nm = t && t.normals ? 'Normal: the ' + String(t.normals).replace('-', ' to ') + ' average for the same days' : '';
    return h + src([t && t.station ? 'Station: ' + esc(t.station) + ', ' + (t.mi === 1 ? '1 mile' : t.mi + ' miles') : '', t ? 'NOAA, ' + esc(t.through) : '', esc(nm), d ? 'U.S. Drought Monitor, ' + esc(mdy(d.valid).replace(/, \d{4}$/, '')) : '']);
  }
  function topRent(t) {
    return head('pt-rent', 'Cash rent') + big(t.value, 'an acre a year') + (t.rank ? '<p class="pt-t">' + esc(t.rank) + '</p>' : '') +
      src(['Non-irrigated cropland', 'USDA NASS' + (t.year ? ' ' + t.year : '')]);
  }
  function topLand(t) {
    return head('pt-land', 'What farmland sells for') + big(t.price, 'an acre') +
      '<p class="pt-t">Median of ' + t.n + ' recorded bare farmland sale' + (t.n === 1 ? '' : 's') + ' of ' + t.acres + ' acres or more in this county, ' + esc(t.span) + '.</p>' +
      src([esc(S.top.stName) + ' deed records through ' + esc(t.thru), '<a href="' + esc(S.top.atlas || '/farmland-atlas') + '">See the sales</a>']);
  }
  function drawTop() {
    var T = S.top, box = $('h-top');
    if (!T || !box || !PT) return;
    var cards = { bid: T.bid, rain: T.rain || T.drought, rent: T.rent, land: T.land };
    var html = { bid: T.bid && topBid(T.bid), rain: cards.rain && topRain(T.rain, T.drought), rent: T.rent && topRent(T.rent), land: T.land && topLand(T.land) };
    Object.keys(html).forEach(function (k) {
      var el = $('pt-' + k); if (!el) return;
      el.hidden = !html[k];
      if (html[k] && el.innerHTML !== html[k]) el.innerHTML = html[k];
    });
    /* keep the page order (place-top.js order); the spot moves under the first answer */
    var want = PT.order(cards).map(function (k) { return $('pt-' + k); }).filter(Boolean);
    var now = [].slice.call(box.children).filter(function (el) { return !el.hidden; });
    if (want.join() !== now.join() || want.some(function (el, i) { return now[i] !== el; })) {
      want.forEach(function (el) { box.appendChild(el); });
      ['bid', 'rain', 'rent', 'land'].forEach(function (k) { var el = $('pt-' + k); if (el && el.hidden) box.appendChild(el); });
    }
  }

  /* The four cards. Every row is in the page already (an anchor a link can open); each fills
     in as its file answers, or says why not. */
  var PLACE_ROWS = ['f-corn-bid', 'f-soy-bid', 'f-corn-basis', 'f-soy-basis', 'f-corn-fut', 'f-soy-fut', 'f-wheat-fut', 'f-rain', 'f-drought', 'f-hail', 'f-progress', 'f-soy-progress',
    'f-rent', 'f-land', 'f-sales', 'f-loss', 'f-arcplc', 'f-custom', 'f-usda', 'f-fert', 'f-diesel', 'f-propane', 'f-daily'];
  var CARDS = [['Price', ['f-corn-bid', 'f-soy-bid', 'f-corn-basis', 'f-soy-basis', 'f-corn-fut', 'f-soy-fut', 'f-wheat-fut']], ['Field', ['f-rain', 'f-drought', 'f-hail', 'f-progress', 'f-soy-progress']],
    ['Land and programs', ['f-rent', 'f-land', 'f-sales', 'f-loss', 'f-arcplc', 'f-custom']], ['Today', ['f-usda', 'f-fert', 'f-diesel', 'f-propane']]];
  function loadCards(fips) {
    var p = S.prof, st = p.st, w = S.where, slug = P.stSlug(st);
    function mine() { return S.prof && S.prof.fips === fips; }
    waitRows(PLACE_ROWS);
    var by = {};
    p.cols.forEach(function (c) { by[c.id] = c; });
    var atlas = p.flags.indexOf('a') >= 0 ? '/farmland-atlas/' + slug + '/' + p.slug : '/farmland-atlas';
    S.top.rent = PT ? PT.rent(by.rent, p.stName, thisYear()) : null;
    fill('f-rent', P.factCol(by.rent, 'Cash rent', (' ' + P.NO_PAGE.rent + ' ').indexOf(' ' + st + ' ') < 0 ? '/rent/' + slug : atlas, 'Non-irrigated cropland.'));
    var lv = P.factCol(by.land_value, 'Farmland value', atlas, 'Farmer-reported land and buildings, ' + ((by.land_value && by.land_value.year) || 2022) + ' Census.');
    fill('f-land', lv);
    var lr = P.factCol(by.loss_ratio, 'Crop insurance paid out per $1 of total premium (farmer and federal shares)', atlas, by.loss_ratio && by.loss_ratio.years ? by.loss_ratio.years + ' together.' : '');
    var worst = by.loss_ratio && lr.value != null ? P.lossWorst(S.county, by.loss_ratio.years) : null;
    if (worst) lr.ctx += ' Worst single year: $' + worst.ratio.toFixed(2) + ' in ' + worst.year + '.';
    fill('f-loss', lr);
    var bids = loadBids(fips, w);
    basis('f-', st, bids, fromWords(w));
    futures('f-');
    progress('f-progress', st, 'corn');
    progress('f-soy-progress', st, 'soybeans');
    getJSON('/data/rain/' + st.toLowerCase() + '.json').then(function (f) {
      if (!mine()) return;
      var r = P.rainSoFar(f, fips);
      fill('f-rain', P.factRain(r, p.flags.indexOf('r') >= 0 ? '/rain/' + slug + '/' + p.slug : '/rain/' + slug));
      S.top.rain = PT ? PT.rain(r) : null; S.top.rainHref = p.flags.indexOf('r') >= 0 ? '/rain/' + slug + '/' + p.slug : '/rain/' + slug;
      drawTop();
    });
    /* one drought object for the top line and the row below it, so the two always say the same */
    getJSON('/data/drought/county-week.json').then(function (f) {
      if (!mine()) return;
      var t = PT && f ? PT.drought(f, fips) : null;
      S.top.drought = t;
      fill('f-drought', (t && PT.droughtRow(t)) || P.factDrought(P.droughtNow(f, fips)));
      drawTop();
    });
    getJSON('/data/hail/recent.json').then(function (f) {
      if (!mine()) return;
      fill('f-hail', P.factHail(P.hailNear(f, w.lat, w.lng), w.center ? 'the county center' : w.zip ? 'ZIP ' + w.zip : 'this spot', '/hail-map?lat=' + (+w.lat).toFixed(4) + '&lon=' + (+w.lng).toFixed(4)));
    });
    S.top.atlas = atlas;
    loadSales(fips, st, atlas, mine);
    drawTop();
    getJSON('/data/arc-plc.json').then(function (f) {
      if (!mine()) return;
      fill('f-arcplc', P.factArcPlc(f, centralDay(), p.flags.indexOf('c') >= 0 ? '/arc-plc/' + slug + '/' + p.slug : '/arc-plc'));
    });
    getJSON('/data/custom-rates/blend.json').then(function (f) { if (mine()) fill('f-custom', P.factCustom(f, st)); });
    usda('f-usda');
    fert('f-fert', st);
    fuel(st);
    daily('f-daily');
  }
  /* What changed here this week, with the state map (components/changemap.js), loaded only once a
     place is open. Its files are fetched by state; the reader's point stays in this browser. */
  function changeMap(fips) {
    var box = $('h-cm'), p = S.prof, w = S.where || {}, fold = $('h-cm-fold');
    if (!box || !p) return;
    /* drawn the first time the fold is opened for this place, never before (nothing loads while it is shut) */
    var old = box.querySelector('.cm-box');
    if (old && old.cmMap) { try { old.cmMap.remove(); } catch (e) { /* the old map is gone with its box */ } }
    var top = $('cm-top'); if (top) top.innerHTML = '';
    if (fold && !fold.open) { S.cmWant = fips; box.innerHTML = ''; box.hidden = true; box.classList.remove('cm-hold'); return; }
    S.cmWant = null;
    /* shown and held at once (here.css .cm-hold), so nothing under it moves when it fills */
    box.innerHTML = ''; box.classList.add('cm-hold'); box.hidden = false;
    function mine() { return S.prof && S.prof.fips === fips; }
    loadScript(CL_JS, function () { return !!window.AgChangeLines; }).then(function (ok) {
      return ok && loadScript(CM_JS, function () { return !!window.AgChangeMap; });
    }).then(function (ok) {
      if (!ok && mine()) { box.hidden = true; box.classList.remove('cm-hold'); }
      if (!ok || !mine()) return;
      /* a tapped county links its Farmland Atlas county home where that page exists */
      var cs = S.pct && S.pct.counties, sl = P.stSlug(p.st);
      function atlas(f) { var c = cs && cs[f]; return c && c.s && String(c.k || '').indexOf('a') >= 0 ? '/farmland-atlas/' + sl + '/' + c.s : null; }
      window.AgChangeMap.draw(box, { fips: fips, st: p.st, stName: p.stName, name: p.name, lat: +w.lat, lng: +w.lng, net: window.AGSIST_BIDS_NET, mine: mine, atlas: atlas });
    });
  }
  function loadSales(fips, st, href, mine) {
    /* no sales file for the state: no row and no fetch */
    if (!hasSales(st)) { var f = P.factSales(null, st); f.hide = true; fill('f-sales', f); return; }
    loadScript(SALES_JS, function () { return !!(window.AtlasSales && window.AtlasSales.tile); }).then(function (ok) {
      if (!mine()) return;
      if (!ok) { fill('f-sales', { label: 'Recorded farm sales', value: null, why: 'the sales summary is not in right now' }); return; }
      getJSON(window.AtlasSales.url(st)).then(function (sum) {
        if (!mine()) return;
        var fs = sum ? P.factSales(window.AtlasSales.tile(sum, fips), st, href) : { label: 'Recorded farm sales', value: null, why: 'the sales summary is not in right now' };
        /* a state whose files give sale months (Florida): the through date is a month, never a day */
        if (sum && sum.dates === 'month' && fs.date) fs.date = window.AtlasSales.month(sum.through);
        fill('f-sales', fs);
        S.top.land = PT && sum ? PT.land(sum, fips, window.AtlasSales) : null;
        drawTop();
      });
    });
  }
  /* The bid rows; resolves the bids within 50 mi (for the local basis), with the time they were read. */
  function loadBids(fips, w) {
    var net = window.AGSIST_BIDS_NET, lat = +w.lat, lng = +w.lng;
    var from = fromWords(w), href = w.zip ? '/cash-bids?zip=' + w.zip : '/cash-bids';
    function draw(snap, partial) {
      if (!S.prof || S.prof.fips !== fips) return null;
      var b = P.bestBids(snap, lat, lng, 50), when = snap && snap.fetched ? snap.fetched : '';
      fill('f-corn-bid', P.factBid(b.corn, 'corn', from, when, href, partial));
      fill('f-soy-bid', P.factBid(b.soybeans, 'soybeans', from, when, href, partial));
      /* the top card is worded from this same list of bids, never a second read */
      S.top.bid = PT ? PT.bid(b, when, partial) : null; S.top.bidHref = href;
      drawTop();
      if (partial) return { when: when, partial: true };   /* no local middle basis from a short list */
      b.when = when;
      return b;
    }
    /* Nov 4, 2026 (site panel): the network's index not in (slow or failed) means the short committed list
       stands in, labelled as such and counted (components/bids-fallback.js); an index that answered with
       nothing near is a real "none within 50 mi". The short list drawn then is labelled as one ('short', Dec 7,
       2026): it was drawn as the full list, "Best of 4 within 50 mi" with no word of it. */
    function short() {
      var st = net && net.status ? net.status() : 'failed';
      if (st === 'ok') return getJSON('/data/bids.json').then(function (s) { return draw(s, 'short'); });
      try { if (window.AgBidsFallback) window.AgBidsFallback.count('fast-facts', st === 'pending' ? 'slow' : 'failed'); } catch (e) {}
      return getJSON('/data/bids.json').then(function (s) { return draw(s, true); });
    }
    /* every place within 50 mi counts toward "Best of N", not only the 40 the price card keeps */
    var live = net && net.snapshot && isFinite(lat) && isFinite(lng) ? net.snapshot(lat, lng, { radiusMi: 50, maxPlaces: 100000 }) : Promise.resolve(null);
    return live.then(function (snap) {
      if (snap && snap.bids && snap.bids.length) return draw(snap, false);
      return short();
    }, short);
  }

  /* ── More about this county: loads on open, or for a printed report ───── */
  function resetDepth() {
    S.depth = null;
    ['h-rank', 'h-rank-sub', 'h-rp-box', 'h-fp', 'h-fp-t', 'h-un', 'h-long', 'h-elev-b'].forEach(function (id) { var el = $(id); if (el) el.innerHTML = ''; });
    var t = $('h-years'); if (t) t.hidden = true;
  }
  function loadDepth() {
    var p = S.prof;
    if (!p) return Promise.resolve(false);
    if (S.depth) return S.depth;
    track('here_more', {});
    drawFingerprint(p);
    drawUnusual(p);
    drawLong(S.county);
    S.depth = Promise.all([css('/components/rain-county.css?v=21'), drawFirst(p), loadElev(p.fips, S.where)]);
    return S.depth;
  }
  function drawFingerprint(p) {
    var cols = p.cols, have = cols.filter(function (c) { return c.pos != null; }).length;
    $('h-fp-h').textContent = 'How ' + p.name + ' ranks in ' + p.stName;
    $('h-fp').innerHTML = cols.map(function (c) {
      var h = c.pos == null ? 0 : Math.max(3, Math.round(c.pos * 100));
      var cls = 'fp-c' + (c.band ? ' fp-' + c.band : '') + (c.pos == null ? ' fp-na' : '');
      var tip = c.label + ': ' + (c.value == null ? 'not available' : P.fmt(c.value, c) + (c.words ? ', ' + c.words : ''));
      return '<button type="button" class="' + cls + '" data-i="' + c.i + '" aria-label="' + esc(tip) + '"><span class="fp-bar"><span class="fp-fill" style="height:' + h + '%"></span></span><span class="fp-l">' + esc(c.short) + '</span></button>';
    }).join('');
    $('h-fp').setAttribute('aria-label', 'Where ' + p.name + ' sits among ' + p.stName + ' counties on ' + have + ' figures, lowest county at the bottom, highest at the top. The same numbers are in the table below.');
    $('h-fp-d').textContent = 'Tap a column for its number. Gold: highest or lowest tenth of ' + p.stName + ' counties.';
    $('h-fp').onclick = function (e) {
      var b = e.target.closest('button[data-i]'); if (!b) return;
      var c = p.cols[+b.getAttribute('data-i')];
      $('h-fp-d').textContent = c.label + ': ' + (c.value == null ? 'not available. ' + (c.reason || '') : P.fmt(c.value, c) + (c.words ? ', ' + c.words : '') + '. ' + P.srcName(c.source, c.years) + '.');
    };
    $('h-fp-t').innerHTML = '<caption class="sr-only">Each figure, its value here, where it sits in the state, and its source</caption><thead><tr><th scope="col">Figure</th><th scope="col">Here</th><th scope="col">Where it sits in ' + esc(p.stName) + '</th><th scope="col">Source</th></tr></thead><tbody>' +
      cols.map(function (c) {
        var here = c.value == null ? '<span class="h-na">Not available</span>' + (c.other ? ' (' + esc(P.fmt(c.other.value, c)) + ' in ' + esc(c.other.year) + ')' : '') : esc(P.fmt(c.value, c));
        var where = c.value == null ? esc(c.reason || '') : esc(c.words || '') + (c.band ? ' <span class="h-flag">' + (c.band === 'top' ? 'highest tenth' : 'lowest tenth') + '</span>' : '');
        return '<tr><th scope="row">' + esc(c.label) + '</th><td>' + here + '</td><td>' + where + '</td><td>' + esc(P.srcName(c.source, c.years)) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  function drawUnusual(p) {
    var list = p.unusual, any = list.some(function (u) { return u.unusual; });
    var lead = !list.length ? 'Too few neighboring counties carry the same figures to compare.' :
      any ? 'The figures furthest from the counties next door (their middle value):' : 'Nothing here sits far from its neighbors. The three biggest gaps:';
    $('h-un').innerHTML = '<p>' + esc(lead) + '</p>' + (list.length ? '<ul class="h-un">' + list.map(function (u) {
      return '<li><b>' + esc(u.label) + '</b>: ' + esc(P.fmtShort(u.value, u.col)) + ' here, ' + esc(P.fmtShort(u.nb, u.col)) + ' across ' + u.nbN + ' neighboring counties' +
        (u.dir === 'same' ? '.' : ', ' + u.dir + ' than its neighbors.') + (u.unusual ? ' <span class="h-flag">unusual</span>' : '') + '</li>';
    }).join('') + '</ul>' : '');
  }
  function drawLong(county) {
    var rows = P.longView(county), box = $('h-long');
    if (!rows.length) { box.innerHTML = '<p class="h-na">Not available: the county record has too few years of yield, rent, drought or insurance figures to draw.</p>'; return; }
    var y0 = Infinity, y1 = -Infinity;
    rows.forEach(function (r) { r.pts.forEach(function (p) { if (p[0] < y0) y0 = p[0]; if (p[0] > y1) y1 = p[0]; }); });
    var W = 600, H = 46, span = Math.max(1, y1 - y0 + 1), bw = W / span;
    box.innerHTML = '<div class="lv-grid">' + rows.map(function (r) {
      var max = 0, min = Infinity, hi = null, lo = null;
      r.pts.forEach(function (p) { if (p[1] > max) { max = p[1]; hi = p; } if (p[1] < min) { min = p[1]; lo = p; } });
      var bars = r.pts.map(function (p) {
        var h = max > 0 ? Math.max(1, p[1] / max * H) : 1;
        return '<rect x="' + ((p[0] - y0) * bw + 0.5).toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + h.toFixed(1) + '"' + (p === hi ? ' class="hi"' : '') + '><title>' + p[0] + ': ' + p[1] + '</title></rect>';
      }).join('');
      var u = r.unit === '$/ac' ? function (v) { return '$' + Math.round(v); } : function (v) { return String(v); };
      return '<div class="lv-row"><div class="lv-h"><b>' + esc(r.label) + '</b> <span>' + esc(r.unit) + ', ' + r.pts[0][0] + '-' + r.pts[r.pts.length - 1][0] + '. High ' + esc(u(hi[1])) + ' (' + hi[0] + '), low ' + esc(u(lo[1])) + ' (' + lo[0] + '). ' + (r.partial ? r.partial + ' is the year so far. ' : '') + esc(r.source) + '.</span></div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="lv-svg" aria-hidden="true">' + bars + '</svg>' +
        '<div class="lv-ax" aria-hidden="true"><span>' + y0 + '</span><span>' + y1 + '</span></div></div>';
    }).join('') + '</div>' +
      '<details class="h-tbl"><summary>The years, as a table</summary><div class="h-tw"><table><thead><tr><th scope="col">Year</th>' + rows.map(function (r) { return '<th scope="col">' + esc(r.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      (function () { var out = ''; for (var y = y1; y >= y0; y--) { out += '<tr><th scope="row">' + y + '</th>' + rows.map(function (r) { var p = r.pts.filter(function (x) { return x[0] === y; })[0]; return '<td>' + (p ? esc(p[1]) : '') + '</td>'; }).join('') + '</tr>'; } return out; })() +
      '</tbody></table></div></details>';
  }

  /* The county station's year of rain, drawn by the county rain page's own Rain Print, and
     ranked against the same days of every earlier year the station kept in full (NOAA). */
  var ACIS = 'https://data.rcc-acis.org/StnData', RCP = '/components/rain-county-print.js?v=69';
  var porMemo = {};
  function porRows(sid) {
    if (porMemo[sid]) return porMemo[sid];
    var u = ACIS + '?' + new URLSearchParams({ sid: sid, sdate: 'por', edate: 'por', elems: 'pcpn' }).toString();
    var p = new Promise(function (ok) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; ok(null); } }, 20000);
      fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
        .then(function (j) { if (!done) { done = true; clearTimeout(t); ok(j && !j.error && Array.isArray(j.data) ? j.data : null); } });
    });
    porMemo[sid] = p.then(function (rows) { if (!rows) delete porMemo[sid]; return rows; });
    return porMemo[sid];
  }
  function thisYear() { try { return +new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' }); } catch (e) { return new Date().getFullYear(); } }
  function drawFirst(p) {
    var fips = p.fips, st = p.st;
    function mine() { return S.prof && S.prof.fips === fips; }
    $('h-rank').innerHTML = '<span class="h-wait">Reading this year&rsquo;s rain at the county station&hellip;</span>';
    $('h-rp-box').innerHTML = '<div class="h-rp-ph" aria-hidden="true"></div>';
    return getJSON('/data/rain/' + st.toLowerCase() + '.json').then(function (f) {
      if (!mine()) return;
      var fig = P.rainFigure(f, fips);
      if (!fig) {
        var r = P.rainSoFar(f, fips);
        $('h-rank').innerHTML = '<span class="h-na">No rain drawing for ' + esc(p.name) + ': ' + esc(r.why || 'no county rain record') + '.</span>';
        $('h-rp-box').innerHTML = '';
        return;
      }
      S.fig = fig;
      drawFigure(fig);
      var head = '<b>' + fig.year + ' at ' + esc(fig.station.name) + '</b>: ' + fig.total.toFixed(2) + ' in' + (fig.done ? '' : ' so far') + (fig.pct != null ? ', ' + fig.pct + '% of a usual year to date' : '') + ' (Jan 1 to ' + esc(mdy(fig.asOf).replace(/, \d{4}$/, '')) + ').';
      $('h-rank').innerHTML = head + ' <span class="h-wait">Ranking it against this station&rsquo;s own record&hellip;</span>';
      $('h-rank-sub').innerHTML = esc(fig.gauge) + '. NOAA daily records, as on the <a href="/rain/' + P.stSlug(st) + '/' + esc(p.slug) + '">county rain page</a>.';
      return rankIt(fig, head, mine);
    });
  }
  function rankIt(fig, head, mine) {
    return porRows(fig.station.sid).then(function (rows) {
      if (!mine()) return;
      if (!rows) {
        $('h-rank').innerHTML = head + ' <span class="h-na">Not ranked today.</span> <button type="button" class="h-lnk" id="h-rank-retry">Try again</button>';
        var b = $('h-rank-retry'); if (b) b.onclick = function () { $('h-rank').innerHTML = head + ' <span class="h-wait">Ranking it&hellip;</span>'; rankIt(fig, head, mine); };
        return;
      }
      var r = P.rankSoFar(rows, fig);
      S.rank = r;
      if (r.status !== 'ok') { $('h-rank').innerHTML = head + ' <span class="h-na">Not ranked: ' + esc(r.why) + '.</span>'; years(r, fig); return; }
      track('here_rank', { n: r.n });
      $('h-rank').innerHTML = '<span class="h-rank-l">' + esc(P.rankWordsRain(r, fig)) + '</span> <span class="h-rank-t">' + fig.total.toFixed(2) + ' in' + (fig.pct != null ? ', ' + fig.pct + '% of a usual year to date' : '') + '. ' + r.n + ' years with every day reported.</span>';
      years(r, fig);
    });
  }
  /* Every year at the station, wettest first, built when a reader opens it. */
  function years(r, fig) {
    var d = $('h-years'); if (!d) return;
    var rows = (r.years || []).concat([[fig.year, r.total]]).sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; });
    d.hidden = rows.length < 2;
    d.open = false;
    var b = d.querySelector('.h-math-b'); b.innerHTML = '';
    d.ontoggle = function () {
      if (!d.open || b.firstChild) return;
      b.innerHTML = '<p class="h-src">Rain from ' + esc(r.span) + ', NOAA daily records via RCC-ACIS, ' + esc(fig.noun) + ' ' + esc(String(fig.station.sid).split(' ')[0]) + '.</p><div class="h-tw"><table><caption class="sr-only">Each year, wettest first</caption><thead><tr><th scope="col">Year</th><th scope="col">Inches, ' + esc(r.span) + '</th></tr></thead><tbody>' +
        rows.map(function (y) { var me = y[0] === fig.year; return '<tr' + (me ? ' class="h-me"' : '') + '><th scope="row">' + y[0] + (me ? ' (this year)' : '') + '</th><td>' + y[1].toFixed(2) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    };
  }
  /* The buy link under the print (2026-10-23), built the way a county rain page builds its own
     (scripts/build_county_rain.py rain_print_href): the station's town and state, the year,
     this station unless it missed more days than a print allows (RP_MISS_BLOCK, 31), and the
     station's lat,lon so a town name Rain Print cannot find never blocks the map. The town is
     the station's plain name with its offset and airport words dropped. */
  // RP_PRICE: data/rain-print.json print12x18, the print's price (test/rp-line.test.mjs keeps them the same)
  var RP_MISS_BLOCK = 31, RP_PRICE = 45, AIR_W =/^(airport|international|regional|municipal|field|industrial|intl|ap|muni)$/i;
  function rpTown(name) {
    var w = String(name || '').split(',')[0].trim().split(/\s+/);
    while (w.length > 1 && AIR_W.test(w[w.length - 1])) w.pop();
    return w.join(' ');
  }
  // view: the style the print opens on here (Roots on a phone, Staircase wider), as the county page's links carry theirs
  // (Dec 6, 2026); components/rain-county-print.js moves it when the reader taps the other style
  function rpHref(fig, view) {
    var st = String(fig.st || '').toUpperCase(), town = rpTown(fig.station && fig.station.name);
    var q = new URLSearchParams();
    q.set('place', town ? town.slice(0, 32 - st.length - 2).replace(/\s+$/, '') + ', ' + st : fig.place);
    q.set('year', String(fig.year));
    if ((fig.missing || 0) <= RP_MISS_BLOCK && fig.station && fig.station.sid) q.set('station', String(fig.station.sid).replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 16));
    var ll = fig.station && fig.station.ll;
    if (ll && isFinite(ll[0]) && isFinite(ll[1])) q.set('ll', (+ll[1]).toFixed(4) + ',' + (+ll[0]).toFixed(4));
    if (/^r[12]$/.test(view || '')) q.set('view', view);
    q.set('src', 'fast-facts');   // the source tag, for the counts (Nov 20, 2026; rain-print.html reports it)
    return '/rain-print?' + q.toString();
  }
  function drawFigure(fig) {
    var cap = 'Inches of rain added up day by day from Jan 1' + (fig.usual != null ? ', solid line, against the normal year at this ' + fig.noun + ' (dashed), counted on the same days' : '') + '. Days with no report add nothing.';
    var pcap = 'Every day of ' + fig.year + (fig.done ? '' : ' so far') + ' at this ' + fig.noun + ', drawn by Rain Print. A gap is a day with no report.' + (fig.done ? '' : ' The empty months are still to come.') +
      (fig.mn ? ' The dashed line is the normal year: NOAA&rsquo;s ' + (fig.norm === '1991-2020' ? '1991 to 2020' : '30-year') + ' normals for this ' + fig.noun + ', added up over the days it reported.' : '');
    // Nov 13 2026 (the owner: on a phone the enhanced chart first, the Rain Print right below; wider, the print first). Up to 560 px (here.css's
    // phone layout) the chart is a block above the print with its own caption; wider it is the print's placeholder, drawn in the print's
    // box at once (never an empty box) and replaced when the print has drawn, as the plain chart was. On a phone the print opens in Roots, not
    // Staircase, so the running-total picture is not shown twice (the owner, Nov 13).
    var phone = !!(window.matchMedia && window.matchMedia('(max-width: 560px)').matches), chartBox = P.rainChartBox(fig);
    $('h-rp-box').innerHTML = (phone ? '<figure class="rc-chart h-rce" id="h-rce">' + chartBox + '<figcaption>' + esc(cap) + '</figcaption></figure>' : '') +
      '<figure class="rc-chart rc-print h-rp" id="h-rp" data-st="' + esc(fig.st) + '" data-fips="' + esc(fig.fips) + '" data-year="' + fig.year + '" data-days="' + fig.days + '" data-total="' + fig.total.toFixed(2) + '" data-place="' + esc(fig.place) + '" data-gauge="' + esc(fig.gauge) + '"' +
      (fig.mn ? ' data-mn="' + esc(fig.mn) + '" data-usual="' + fig.usual.toFixed(2) + '" data-norm="' + esc(fig.norm) + '"' : '') + '>' +
      '<div class="rc-print-styles" role="group" aria-label="Print style" hidden><button type="button" data-style="r1" aria-pressed="' + (phone ? 'false' : 'true') + '">Staircase</button><button type="button" data-style="r2" aria-pressed="' + (phone ? 'true' : 'false') + '">Roots</button><button type="button" class="rc-zoom" aria-pressed="false">Up close</button></div>' +
      '<div class="rc-print-art">' + (phone ? '' : chartBox) + '</div><figcaption>' + (phone ? '' : '<span class="rc-cap-chart">' + esc(cap) + '</span>') + '<span class="rc-cap-print" hidden>' + pcap + '</span></figcaption></figure>' +
      '<p class="h-rp-buy"><a href="' + esc(rpHref(fig, phone ? 'r2' : 'r1')) + '" data-placement="fast-facts">Make this one with your name, from $' + RP_PRICE + ' &rarr;</a></p>';
    var el = $('h-rp'), buy = document.querySelector('.h-rp-buy a');
    if (buy) buy.addEventListener('click', function () { track('rain_print_promo_click', { placement: 'fast-facts', page: location.pathname }); });
    // the chart draws at once (components/rain-chart.js is loaded with the page; loaded here if it is not)
    var cb = document.querySelector('#h-rp-box .rce');
    if (cb) loadScript('/components/rain-chart.js?v=2', function () { return !!(window.AgRainChart && window.AgRainChart.mount); }).then(function (ok) { if (ok && cb.isConnected) window.AgRainChart.mount(cb); });
    loadScript(RCP, function () { return !!(window.AgRainCountyPrint && window.AgRainCountyPrint.mount); }).then(function (ok) {
      if (ok && el.isConnected) return window.AgRainCountyPrint.mount(el);
    });
  }

  /* Elevators near the place against their neighbors (place.js basisNeighbors), from the bids
     network's live index, and against their own history joined on the permanent id. Each is
     described by miles and delivery, never by name. */
  var CROPN = { corn: 'Corn', soybeans: 'Soybeans' };
  function basisTxt(c) { if (c == null) return ''; var a = Math.round(Math.abs(c) * 2) / 2; return (a === 0 ? '' : c < 0 ? '−' : '+') + (a % 1 ? a.toFixed(1) : a) + '¢'; }
  function loadElev(fips, w) {
    var net = window.AGSIST_BIDS_NET, lat = +w.lat, lng = +w.lng, box = $('h-elev-b');
    if (!box) return Promise.resolve();
    function mine() { return S.prof && S.prof.fips === fips; }
    box.innerHTML = '<span class="wk-wait">Reading the elevator bids&hellip;</span>';
    var ask = net && net.index && isFinite(lat) && isFinite(lng) ? net.index() : Promise.resolve(null);
    return ask.then(function (idx) {
      if (!mine()) return;
      var from = fromWords(w);
      if (!idx || !idx.places) { box.innerHTML = na('elevator bids are not in right now'); return; }
      var by = P.basisNeighbors(idx.places, lat, lng), rows = [].concat(by.corn || [], by.soybeans || []);
      if (!rows.length) { box.innerHTML = na('no elevator within ' + P.EL.NEAR + ' miles of ' + from + ' posts a usable corn or soybean bid'); return; }
      box.innerHTML = '<ul class="h-el">' + rows.map(function (r, i) {
        var head = '<b>' + CROPN[r.crop] + '</b>, ' + r.mi + ' mi from ' + esc(from) + ': basis ' + basisTxt(r.basis) + (r.delivery ? ' (delivery ' + esc(r.delivery) + ')' : '');
        var vs = r.status === 'ok' ? ', ' + (r.gap === 0 ? 'the same as' : Math.abs(r.gap) + '¢ ' + (r.gap > 0 ? 'stronger than' : 'weaker than')) + ' the middle of ' + r.nbN + ' elevators within ' + r.radius + ' miles posting the same delivery (' + basisTxt(r.nbMedian) + ').'
          : '. Against its neighbors: not yet.';
        return '<li id="h-el-' + i + '">' + head + vs + ' <span class="h-el-h" id="h-el-h' + i + '"></span></li>';
      }).join('') + '</ul><p class="h-src" id="h-el-thin" hidden></p><p class="h-src">Posted bids' + (idx.generated ? ', ' + esc(mdy(idx.generated)) : '') + '. Basis history starts Oct 12, 2026. <a href="' + (w.zip ? '/cash-bids?zip=' + w.zip : '/cash-bids') + '">See the bids near here</a></p>';
      elevHistory(rows, mine);
    }, function () { if (mine()) box.innerHTML = na('elevator bids are not in right now'); });
  }
  function thinNote(rows) {
    var t = rows.filter(function (r) { return r.hist && r.hist.status === 'thin'; }), el = $('h-el-thin');
    if (!el || !t.length) return;
    var f = t.map(function (r) { return r.hist.first; }).filter(Boolean).sort(), d = function (x) { return mdy(x).replace(/, \d{4}$/, ''); };
    el.hidden = false;
    el.textContent = 'Against its own history: too new to compare yet' + (t.length === rows.length ? '' : ' for ' + t.length + ' of these') + '.';
  }
  function elevHistory(rows, mine) {
    var net = window.AGSIST_BIDS_NET, today = centralDay(), sts = {};   // the reader's Central day, as the ARC or PLC row (Oct 22: not the UTC date)
    rows.forEach(function (r) { if (r.st) sts[r.st] = 1; });
    Object.keys(sts).forEach(function (st) {
      if (!/^[A-Z]{2}$/.test(st)) return;
      Promise.all([getJSON('/data/ids/basis-join/' + st + '.json', 8000), getJSON('/data/basis/' + st + '.json', 8000)]).then(function (a) {
        if (!mine()) return;
        var join = a[0], map = P.basisHistMap(a[1]);
        rows.forEach(function (r, i) {
          if (r.st !== st) return;
          var el = $('h-el-h' + i); if (!el) return;
          var key = join && r.elevId ? (join.s && join.s[r.elevId]) || (join.k && join.k[r.elevId]) || null : null;   // s: own key + folded boards' keys (Oct 27)
          if (!key) { el.textContent = ''; return; }
          if (!map || !net || !net.shard || !r.shard) return;
          net.shard(r.shard).then(function (sh) {
            if (!mine() || !sh || !Array.isArray(sh.bids)) return;
            var row = null;
            sh.bids.forEach(function (b) { if (!row && b && b.crop === r.crop && String(b.period || '') === r.period && String(b.delivery || '') === r.delivery && typeof b.cash === 'number' && Math.abs(b.cash - r.cash) < 0.0001) row = b; });
            if (!row) return;
            var h = P.basisHistory(map, key, r.crop, row.futuresMonth || '', row.delivery || '', r.basis, today);
            r.hist = h;
            if (h.status === 'thin') thinNote(rows);
            else if (h.status === 'ok') el.textContent = 'Its own history (since ' + mdy(h.first).replace(/, 2026$/, '') + '): ' +
              (h.kind === 'same' ? 'no change since then.' : h.kind === 'moved' ? 'changed ' + mdy(h.date).replace(/, 2026$/, '') + ', was ' + basisTxt(h.from) + '.' : 'was ' + basisTxt(h.from) + ' when last seen ' + mdy(h.date).replace(/, 2026$/, '') + '; it moved since.');
          }, function () {});
        });
      });
    });
  }

  /* ── print ───────────────────────────────────────────────────────── */
  /* Print is a button beside Change place. The options pick the parts (all but the rain drawing
     and the table of years by default) and live in the link. The sheet is the site's one printed
     format (components/print-sheet.js): only rows that show on screen, each with its source and
     date, the sources listed with their dates, a QR code back to this report. Never a link word,
     a button or a "not in right now" note on paper; The Daily stays off (it is a morning letter). */
  function applyPrint() {
    var box = $('h-pr-box'), c = S.print;
    if (!box) return;
    [].forEach.call(box.querySelectorAll('input[name=part]'), function (i) { i.checked = c.parts.indexOf(i.value) >= 0; });
    $('h-pr-more').checked = !!c.more;
    $('h-pr-rain').checked = !!c.rain;
  }
  function readPanel() {
    var parts = [].filter.call($('h-pr-box').querySelectorAll('input[name=part]'), function (i) { return i.checked; }).map(function (i) { return i.value; });
    S.print = { parts: P.PRINT_PARTS.filter(function (k) { return parts.indexOf(k) >= 0; }), more: $('h-pr-more').checked, rain: $('h-pr-rain').checked };
    writeUrl();
  }
  /* the dates one source is printed with: year spans fold into one span ("1991-2026"), days into
     "first to last" */
  function dateSpan(list) {
    var d = list.slice().sort();
    var yrs = d.filter(function (x) { return /^\d{4}(-\d{4}| to date)?$/.test(x); }), days = d.filter(function (x) { return yrs.indexOf(x) < 0; });
    if (yrs.length && days.length) return dateSpan(yrs) + '; ' + days[days.length - 1];
    if (d.length && d.every(function (x) { return /^\d{4}(-\d{4}| to date)?$/.test(x); })) {
      var lo = Math.min.apply(null, d.map(function (x) { return +x.slice(0, 4); })), td = d.some(function (x) { return / to date$/.test(x); });
      var hi = Math.max.apply(null, d.map(function (x) { var m = x.match(/(\d{4})$/); return m ? +m[1] : +x.slice(0, 4); }));
      return td ? lo + ' to date' : lo === hi ? String(lo) : lo + '-' + hi;
    }
    return d.length > 2 ? d[0] + ' to ' + d[d.length - 1] : d.join(', ');
  }
  function shortDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? mdy(d) : String(d || ''); }
  function sheet() {
    var p = S.prof, w = S.where || {}, c = S.print, on = function (k) { return c.parts.indexOf(k) >= 0; };
    if (!p) return null;
    var secs = [], srcs = {}, order = [];
    function src(name, date) {
      if (!name) return;
      if (!srcs[name]) { srcs[name] = []; order.push(name); }
      if (date && srcs[name].indexOf(date) < 0) srcs[name].push(date);
    }
    if (on('week')) CARDS.forEach(function (card) {
      var rows = [];
      card[1].forEach(function (id) {
        var f = S.facts[id], el = $(id);
        if (!f || f.value == null || f.hide || (el && el.hidden)) return;
        var d = shortDate(f.date), name = f.paper || (f.src && f.src[0]) || '';
        rows.push({ label: f.label, value: f.value, note: f.ctx || '', date: d, src: name });
        String(name).split('; ').forEach(function (n) { src(n, d); });
      });
      if (rows.length) secs.push({ h: card[0], rows: rows, cols: 2 });
    });
    if (on('fingerprint')) {
      /* a figure already printed in the cards (rent, land value, insurance) is not printed twice */
      var inCards = on('week') ? { rent: S.facts['f-rent'], land_value: S.facts['f-land'], loss_ratio: S.facts['f-loss'] } : {};
      var fp = p.cols.filter(function (x) { return x.value != null && !(inCards[x.id] && inCards[x.id].value != null); }).map(function (x) {
        var nm = P.srcName(x.source, x.years), yrs = (nm.match(/, ([\d-]+(?: to date)?)$/) || [])[1] || '';
        src(nm.replace(/, [\d-]+(?: to date)?$/, ''), yrs);
        return { label: x.label, value: P.fmtShort(x.value, x), note: cap((x.words || '').replace(new RegExp(' ' + p.stName + ' counties'), '')) + (x.band ? ' (' + (x.band === 'top' ? 'highest' : 'lowest') + ' tenth)' : '') + '.', date: yrs };
      });
      if (fp.length) secs.push({ h: 'How it ranks among ' + p.stName + ' counties', rows: fp, cols: 2 });
    }
    if (on('unusual') && p.unusual.length) secs.push({ h: 'Against its neighbors', cols: 2, rows: p.unusual.map(function (u) {
      return { label: u.label, value: P.fmtShort(u.value, u.col) + ' here', note: P.fmtShort(u.nb, u.col) + ' across ' + u.nbN + ' neighboring counties' + (u.dir === 'same' ? '.' : ', ' + u.dir + ' than its neighbors.') };
    }) });
    if (on('long')) {
      var lv = P.longView(S.county).map(function (r) {
        var hi = null, lo = null;
        r.pts.forEach(function (q) { if (!hi || q[1] > hi[1]) hi = q; if (!lo || q[1] < lo[1]) lo = q; });
        var u = r.unit === '$/ac' ? function (v) { return '$' + Math.round(v); } : function (v) { return String(v); };
        src(P.srcName(r.source, ''), r.pts[0][0] + '-' + r.pts[r.pts.length - 1][0]);
        return { label: r.label, value: 'High ' + u(hi[1]) + ' (' + hi[0] + '), low ' + u(lo[1]) + ' (' + lo[0] + ')', note: r.unit + ', ' + r.pts[0][0] + '-' + r.pts[r.pts.length - 1][0] + (r.partial ? '; ' + r.partial + ' is the year so far' : '') + '.' };
      });
      if (lv.length) secs.push({ h: 'The long view', rows: lv, cols: 2 });
      if (c.more && lv.length) {
        var rows = P.longView(S.county), y0 = Infinity, y1 = -Infinity;
        rows.forEach(function (r) { r.pts.forEach(function (q) { y0 = Math.min(y0, q[0]); y1 = Math.max(y1, q[0]); }); });
        var t = [];
        for (var y = y1; y >= y0; y--) t.push([String(y)].concat(rows.map(function (r) { var q = r.pts.filter(function (x) { return x[0] === y; })[0]; return q ? String(q[1]) : ''; })));
        secs.push({ h: 'The years, as a table', table: { head: ['Year'].concat(rows.map(function (r) { return r.label; })), rows: t } });
      }
    }
    if (c.rain && S.fig) {
      var fig = S.fig;
      secs.push({ h: 'This year’s rain at ' + fig.station.name, cls: 'agps-rain', html: P.rainChart(fig) + '<p class="agps-note">' + esc(fig.year + ': ' + fig.total.toFixed(2) + ' in from Jan 1 to ' + mdy(fig.asOf).replace(/, \d{4}$/, '') + (fig.usual != null ? ', against ' + fig.usual.toFixed(2) + ' in on a usual year (dashed)' : '') + '. ' + fig.gauge + '.') + '</p>' });
      src('NOAA daily station record', mdy(fig.asOf));
    }
    var qr = P.qrLink({ fips: p.fips, zip: w.zip, at: w.lat != null && !w.center && !w.zip ? { lat: w.lat, lng: w.lng } : null, print: S.print });
    var from = w.zip ? 'ZIP ' + w.zip + (w.label && w.label !== 'ZIP ' + w.zip ? ' (' + w.label + ')' : '') : w.how === 'town' ? w.label : w.point ? 'the point ' + w.label : '';
    return {
      kicker: 'Fast Facts, county report', title: p.name + ', ' + p.stName, page: p.name + ', ' + p.st,
      sub: (from ? 'From ' + from + '. ' : '') + 'County figures; ranks are among ' + p.stName + ' counties.',
      intro: on('sentence') ? p.sentence : '',
      sections: secs,
      sources: on('sources') ? order.map(function (n) { return { name: n, date: dateSpan(srcs[n]) }; }) : [],
      url: 'https://agsist.com/fast-facts' + location.search, qr: qr, shown: qr.replace(/^HTTPS:\/\/AGSIST\.COM/, 'agsist.com'),
      foot: 'Public records for ' + p.name + ', each with its source and date. Bids and prices move every day; check before you sell or buy. For information, not financial advice.'
    };
  }
  function wirePrint() {
    var box = $('h-pr-box');
    if (!box) return;
    box.addEventListener('change', readPanel);
    if (window.AgPrintSheet) window.AgPrintSheet.attach(sheet);
    $('h-pr-go').addEventListener('click', function () {
      readPanel();
      track('here_print', { parts: S.print.parts.length, more: S.print.more ? 1 : 0, rain: S.print.rain ? 1 : 0 });
      var btn = $('h-pr-go');
      btn.disabled = true;
      /* the rain drawing comes with the depth; a slow source gets six seconds */
      var wait = S.print.rain ? Promise.race([loadDepth(), new Promise(function (ok) { setTimeout(ok, 6000); })]) : Promise.resolve();
      wait.then(function () {
        btn.disabled = false;
        var spec = sheet();
        if (spec && window.AgPrintSheet) window.AgPrintSheet.print(spec); else { try { window.print(); } catch (e) {} }
      });
    });
  }

  /* ── the map ─────────────────────────────────────────────────────── */
  function proj(features) {
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    function each(g, fn) { (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).forEach(function (poly) { poly.forEach(function (ring) { ring.forEach(fn); }); }); }
    features.forEach(function (f) { each(f.geometry, function (p) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }); });
    var k = Math.cos((y0 + y1) / 2 * Math.PI / 180), W = 600, sx = W / Math.max(1e-6, (x1 - x0) * k), H = Math.round((y1 - y0) * sx);
    function path(g) {
      return (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map(function (poly) {
        return poly.map(function (ring) { return 'M' + ring.map(function (p) { return ((p[0] - x0) * k * sx).toFixed(1) + ',' + ((y1 - p[1]) * sx).toFixed(1); }).join('L') + 'Z'; }).join('');
      }).join('');
    }
    return { W: W, H: Math.max(1, H), path: path };
  }
  function drawMap(st) {
    var box = $('h-map');
    if (st === undefined) st = S.prof && S.prof.st;
    if (!st) {
      box.innerHTML = '<p class="h-src">Loading the state map…</p>';
      getJSON('/data/us-states.geo.json').then(function (g) {
        if (!g) { box.innerHTML = na('the state map did not load'); return; }
        var fs = g.features.filter(function (f) { var s = f.properties && f.properties.postal; return f.properties.iso_a2 === 'US' && P.STATES[s] && s !== 'AK' && s !== 'HI'; });
        var pr = proj(fs);
        box.innerHTML = '<p class="h-src">Tap a state, then a county. Alaska and Hawaii: type the county.</p><svg viewBox="0 0 ' + pr.W + ' ' + pr.H + '" class="h-svg" role="group" aria-label="US states">' +
          fs.map(function (f) { var s = f.properties.postal; return '<path d="' + pr.path(f.geometry) + '" data-st="' + s + '" tabindex="0" role="button" aria-label="' + esc(P.STATES[s]) + '"><title>' + esc(P.STATES[s]) + '</title></path>'; }).join('') + '</svg>';
        box.onclick = function (e) { var t = e.target.closest('[data-st]'); if (t) drawMap(t.getAttribute('data-st')); };
        box.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { var t = e.target.closest('[data-st]'); if (t) { e.preventDefault(); drawMap(t.getAttribute('data-st')); } } };
      });
      return;
    }
    box.innerHTML = '<p class="h-src">Loading the ' + esc(P.STATES[st]) + ' county map…</p>';
    geoFile().then(function (g) {
      if (!g) { box.innerHTML = na('the county map did not load'); return; }
      var fs = g.features.filter(function (f) { return f.properties && f.properties.st === st; });
      var pr = proj(fs), cur = S.prof && S.prof.fips;
      box.innerHTML = '<p class="h-src">' + esc(P.STATES[st]) + ': tap a county. <button type="button" class="h-lnk" data-us="1">All states</button></p><svg viewBox="0 0 ' + pr.W + ' ' + pr.H + '" class="h-svg" role="group" aria-label="' + esc(P.STATES[st]) + ' counties">' +
        fs.map(function (f) { return '<path d="' + pr.path(f.geometry) + '" data-fips="' + f.id + '" tabindex="0" role="button"' + (f.id === cur ? ' class="cur"' : '') + ' aria-label="' + esc(f.properties.name) + '"><title>' + esc(f.properties.name) + '</title></path>'; }).join('') + '</svg>';
      function pick(t) { track('here_find', { by: 'map' }); open(t.getAttribute('data-fips'), { how: 'county' }, ++S.seq); }
      box.onclick = function (e) {
        if (e.target.closest('[data-us]')) { drawMap(null); return; }
        var t = e.target.closest('[data-fips]'); if (t) pick(t);
      };
      box.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { var t = e.target.closest('[data-fips]'); if (t) { e.preventDefault(); pick(t); } } };
    });
  }

  /* ── start ───────────────────────────────────────────────────────── */
  /* The place loads when My place opens, not on the reference tables, so a reader there pays for
     nothing they did not open. An old #print link (or #h-pr-...) opens My place with the print
     options open. */
  function begin() {
    if (S.started) return;
    S.started = true;
    var q = P.parseQuery(location.search), my = ++S.seq;
    if (q.print) { S.print = q.print; applyPrint(); }
    if (/^#(print|h-pr)/.test(location.hash)) { var bx = $('h-pr-box'); if (bx) bx.open = true; }
    if (q.fips) {
      var w = { how: q.q ? 'town' : 'county', label: q.q || null };
      if (q.zip) { w.zip = q.zip; w.how = 'zip'; }
      if (q.at) { w.lat = q.at.lat; w.lng = q.at.lng; w.point = !q.q; if (!q.q) w.label = q.at.lat.toFixed(4) + ', ' + q.at.lng.toFixed(4); }
      if (q.zip && !q.at) {
        /* a ZIP link: the county is in the link; the ZIP's own point comes from the bid search's ZIP table when it answers */
        var net = window.AGSIST_BIDS_NET;
        $('h-q').value = q.zip;
        (net && net.zipCoord ? net.zipCoord(q.zip) : Promise.resolve(null)).then(function (pt) {
          if (pt) { w.lat = pt.lat; w.lng = pt.lon; }
          open(q.fips, w, my);
        }, function () { open(q.fips, w, my); });
        return;
      }
      if (q.q) $('h-q').value = q.q;
      open(q.fips, w, my);
    } else if (q.zip) { $('h-q').value = q.zip; byZip(q.zip, my); }
    else if (q.at) byPoint(q.at, my, null);
    else if (q.q) { $('h-q').value = q.q; go(q.q, 'link'); }
    else { var z = savedZip(); if (z) { $('h-q').value = z; byZip(z, my); } else unpend(); }
  }
  function onTab(t) { if (t === 'place') begin(); }
  /* Change place, and the way back to the place that was open */
  function changing(on) {
    var has = !!S.prof;
    $('h-find').hidden = !on && has;
    $('h-tools').hidden = on || !has;
    $('h-keep').hidden = !(on && has);
    $('h-ask').textContent = on && has ? 'Type the new ZIP, town or county.' : 'Your ZIP, once. It stays on this device.';
    if (on) { $('h-q').value = ''; $('h-q').focus(); } else if (has) $('h-change').focus();
  }
  function start() {
    wirePrint();
    $('h-form').addEventListener('submit', function (e) { e.preventDefault(); go($('h-q').value); });
    $('h-locate').addEventListener('click', function () {
      if (!navigator.geolocation) { say('This browser does not share a location. Type a ZIP or town.', true); return; }
      say('Asking the browser for your location…');
      var my = ++S.seq;
      S.user = true;
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (my !== S.seq) return;
        track('here_find', { by: 'location' });
        byPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude }, my, 'your location');
      }, function () { if (my === S.seq) say('The browser did not share a location. Type a ZIP or town.', true); }, { timeout: 12000, maximumAge: 600000 });
    });
    $('h-change').addEventListener('click', function () { changing(true); });
    $('h-keep').addEventListener('click', function () { say(''); changing(false); });
    $('h-find').addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.prof && !$('h-find').hidden) { e.preventDefault(); say(''); changing(false); } });
    $('h-map-box').addEventListener('toggle', function () { if ($('h-map-box').open && !$('h-map').firstChild) drawMap(); });
    var more = $('h-more');
    if (more) more.addEventListener('toggle', function () { if (more.open) loadDepth(); });
    var cmf = $('h-cm-fold');
    if (cmf) cmf.addEventListener('toggle', function () { if (cmf.open && S.cmWant && S.prof && S.prof.fips === S.cmWant) { track('here_map', {}); changeMap(S.cmWant); } });
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-fips]');
      if (!a) return;
      e.preventDefault();
      open(a.getAttribute('data-fips'), { how: 'county' }, ++S.seq);
      var t = $('h-title'); if (t) window.scrollTo({ top: Math.max(0, t.getBoundingClientRect().top + window.scrollY - 80), behavior: smooth() });
    });
    document.documentElement.addEventListener('fx-tab', function (e) { onTab(e.detail); });
    onTab(tab());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.AgHere = { go: go, open: open, state: S, sheet: sheet, loadDepth: loadDepth };
})();
