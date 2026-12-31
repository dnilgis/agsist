/**
 * AGSIST geo.js — Shared JS: weather, prices, ticker, geo, forecast
 * ─────────────────────────────────────────────────────────────────
 * Price sources (all free, no API keys, no trials):
 *   1. data/prices.json  — pre-fetched every 30min by GitHub Actions (yfinance)
 *      Includes all commodities, indices, AND crypto (BTC, XRP, KAS)
 *   2. National Weather Service forecast grid (components/nws.js) — weather
 *   3. Nominatim OSM      — reverse geocoding
 *
 * v18, 2026-10-19 (never ask for the reader's location on page load)
 *   The browser's location question is asked only when the reader taps
 *   "Use my location" (requestGeo, refreshLocation). Boot no longer calls
 *   geolocation at all: a saved place (agsist-wx-loc, any age) renders at
 *   once; no saved place waits for a tap or a ZIP. The v16 background
 *   "did you move?" fix and the 30-minute cache expiry are gone, since both
 *   asked on load.
 *
 * v17 — 2026-05-06
 *   FIX: Cash bids stuck at "Detecting your location…" on iPhone, requiring
 *   manual ZIP entry. Three paths into bids autolocation were leaking:
 *
 *   (a) CACHE PATH NEVER TRIGGERED BIDS DIRECTLY. Boot read lat/lon from
 *       localStorage and re-called fetchWeather → propagateLocation →
 *       Nominatim → loadHomepageBids. Five sequential network calls,
 *       any one of which can hang on flaky cell data, and bids never
 *       loaded because Nominatim was slow. Now: if cache contains a ZIP,
 *       boot calls loadHomepageBids() IMMEDIATELY before any network
 *       calls. Bids show up in <1s on warm cache.
 *
 *   (b) OPEN-METEO FAILURE KILLED THE WHOLE CHAIN. propagateLocation was
 *       inside fetchWeather's .then() block, so a weather API hiccup
 *       (5xx, timeout, network drop) prevented Nominatim from ever
 *       running, and bids never autoloaded. Now: propagateLocation runs
 *       in a separate then-chain that fires regardless of weather success.
 *
 *   (c) GEO PERMISSION DENIAL DIDN'T NOTIFY BIDS WIDGET. requestGeo's
 *       error callback called showZipEntry() for the weather card but
 *       left the bids widget showing its skeleton loader forever. Now:
 *       new _signalBidsGeoFailed() exposes the bids ZIP entry too.
 *
 *   Also: new public window.AGSIST_GEO_READY callback hook so other
 *   widgets that need refined geo (county/state/zip) can subscribe
 *   instead of polling.
 *
 * v16 — 2026-04-28
 *   FIX: Stale localStorage cache made the site stick to whatever location
 *   was first detected (e.g. office) even after the user had physically
 *   moved miles away. boot() used to read cache and `return` without ever
 *   verifying the current position. Now:
 *   (a) Cache entries are stamped with ts on save (fetchWeather)
 *   (b) Cache is treated as stale if older than WX_CACHE_TTL_MS (30 min)
 *      OR if no ts present (legacy entries from v15 and earlier)
 *   (c) On every page load, after rendering from cache instantly, a fresh
 *      navigator.geolocation fix is requested in the background. If the
 *      new coords are more than WX_REFRESH_DISTANCE_MI (3 miles) from
 *      cached, fetchWeather is called again with fresh coords, silently
 *      updating weather/cash bids/spray/urea/forecast for the new spot.
 *   (d) Public refreshLocation() exposed on window for manual refresh
 *      callers (e.g. a future "Update location" button).
 *
 * v15 — 2026-04-24
 *   propagateLocation() now extracts county separately from city and writes
 *   city/state/county/zip to window.AGSIST_STATE.weather (alongside lat/lon
 *   set by fetchWeather v13). Other pages (e.g. index.html RMA county-level
 *   planting dates lookup) can now read refined location without firing a
 *   second Nominatim round-trip.
 *
 * v14 — 2026-04-14
 *   FIX: loadWeatherZip() ZIP city label truncation.
 *   Open-Meteo geocoding returns the postal code itself as r.name (e.g. "61801")
 *   with the city name as r.admin1 (e.g. "Urbana"), causing labels like "61801, Ur"
 *   (admin1 truncated to 2 chars was interpreted as a state code).
 *   Fix: detect when r.name is all digits (postal code), use r.admin1 as city name.
 *
 * AUDIT v13 — 2026-04-13
 *   FIX: fetchWeather() now sets window.AGSIST_STATE.weather = {lat, lon}
 *   so that waitForGeo() in index.html can resolve soil temp and planting
 *   date logic. Previously only window.AGSIST_GEO was set, causing
 *   waitForGeo to exhaust all retries silently.
 *
 * v12 — 2026-04-09
 *   FIX: fetchKalshiMarkets() in boot() now checks for data-markets-handled="true"
 *   on #kalshi-grid before running. Pages that manage their own market display
 *   (e.g. index.html, ag-odds.html) must set this attribute to prevent geo.js
 *   from overwriting their rendering with the full markets.json category view.
 *
 * v11 — 2026-03-04
 *   Added prefix:'$' to cattle, feeders, hogs, milk, meal, crude, natgas.
 *   (v10: Calls window.loadHomepageBids() after ZIP resolves in propagateLocation())
 *   (v9: Daily Briefing v3 — overnight surprises, conviction, market mood)
 */

// ─────────────────────────────────────────────────────────────────
// WEATHER CONSTANTS
// ─────────────────────────────────────────────────────────────────
var WX_CODES = {
  0:'Clear Sky',1:'Mainly Clear',2:'Partly Cloudy',3:'Overcast',
  45:'Foggy',48:'Icy Fog',51:'Light Drizzle',53:'Drizzle',55:'Heavy Drizzle',
  61:'Light Rain',63:'Rain',65:'Heavy Rain',71:'Light Snow',73:'Snow',
  75:'Heavy Snow',80:'Rain Showers',81:'Showers',82:'Heavy Showers',
  95:'Thunderstorm',96:'T-Storm w/Hail',99:'Severe T-Storm'
};
var WX_ICONS = {}; // TYPE REWORK 2026-07-30: emoji weather icons retired — condition labels carry the meaning

// v17: Track whether we've already kicked off bids load this session, so
// cache-path + propagateLocation don't double-fire on the same coords.
var _bidsLoadedThisSession = false;

// v18: Helper used by both cache-path boot AND propagateLocation. Calls
// loadHomepageBids if the cash-bids module is present.
//
// v18 fix (2026-05-12): Nominatim does not always return a postcode even at
// zoom=18 — rural townships (Town of Sioux Creek, WI etc.) often resolve to
// city+county+state with no address.postcode. The old `if (!zip) return`
// silently aborted, leaving the skeleton bars up forever. Now: pass through
// to loadHomepageBids regardless — it renders its own "Enter your ZIP"
// prompt when zip is empty, which clears the skeleton and reveals the
// manual ZIP entry row. Only lock the idempotency guard when we had a real
// zip, so a later resolution (cache → Nominatim) can still succeed.
function _loadBidsOnce(lat, lon, name, zip) {
  /* 2026-10-05: both scripts are deferred; on a slow link geo.js can get
     here before bids-homepage.js has defined loadHomepageBids, and the card
     sat on its loading bars for good. Park the request; the bids script
     picks it up when it loads. A later, better request replaces it. */
  if (typeof window.loadHomepageBids !== 'function') {
    if (zip || !window.__agsistBidsPending) window.__agsistBidsPending = [lat, lon, name || '', zip || ''];
    return;
  }
  if (_bidsLoadedThisSession && zip) return;
  try { window.loadHomepageBids(lat, lon, name || '', zip || ''); } catch(e) {}
  if (zip) {
    _bidsLoadedThisSession = true;
  } else {
    // Reveal the manual ZIP entry row so the user has a path forward
    var zipRow = document.getElementById('bids-zip-row');
    if (zipRow) zipRow.style.display = 'block';
  }
}

// v17: When geolocation fails completely (permission denied or timeout AND
// no cache present), the bids widget should reveal its ZIP entry rather
// than sitting on the skeleton loader forever. Mirrors showZipEntry() but
// for bids-geo-bar / bids-zip-row.
function _signalBidsGeoFailed() {
  var bar = document.getElementById('bids-geo-bar');
  var row = document.getElementById('bids-zip-row');
  if (bar) bar.style.display = 'none';
  // 2026-10-19: the homepage has one ZIP box, in the hero band; the in-card
  // row opens only where that band is missing.
  if (row && typeof window.agsistOpenZip !== 'function') row.style.display = 'block';
  // Also clear the skeleton inside bids-list-area if it's still showing
  var listArea = document.getElementById('bids-list-area');
  if (listArea) {
    var skel = listArea.querySelector('.bids-skeleton');
    if (skel) {
      listArea.innerHTML = '<div style="font-size:.78rem;color:var(--text-muted);'
        + 'padding:1rem 0;text-align:center">Enter your ZIP above to find local cash bids.</div>';
    }
  }
}

// v16: Public force-refresh — always re-fetches weather using a fresh
// geolocation fix, regardless of cache. Useful for a manual "Update
// location" button or for callers that need to break out of cache.
function refreshLocation() {
  if (!navigator.geolocation) { showZipEntry(); return; }
  // v17: clear bids guard so a manual refresh re-fires bids autoload too
  _bidsLoadedThisSession = false;
  navigator.geolocation.getCurrentPosition(
    function(pos) { fetchWeather(pos.coords.latitude, pos.coords.longitude, null); },
    function() { /* silent — keep current view */ },
    { timeout: 8000, maximumAge: 0 }
  );
}
window.refreshLocation = refreshLocation;

// ─────────────────────────────────────────────────────────────────
// GEOLOCATION + WEATHER
// ─────────────────────────────────────────────────────────────────
function requestGeo() {
  if (!navigator.geolocation) {
    showZipEntry();
    _signalBidsGeoFailed(); // v17
    return;
  }
  var wl = document.getElementById('wx-loading');
  if (wl) wl.innerHTML = '<div style="font-size:1.5rem;margin-bottom:.5rem"></div>'
    + '<div style="font-size:.88rem;color:var(--text-dim)">Detecting location\u2026</div>';
  navigator.geolocation.getCurrentPosition(
    function(pos) { fetchWeather(pos.coords.latitude, pos.coords.longitude, null); },
    function() {
      showZipEntry();
      _signalBidsGeoFailed(); // v17: also reveal bids ZIP entry
      // 2026-10-19: said only after a tap that failed, never on a fresh visit.
      var h = document.querySelector('#bids-noloc .hn-h');
      if (h) h.textContent = 'Your location did not come through.';
      if (typeof window.agsistGeoFailed === 'function') { try { window.agsistGeoFailed(); } catch (e) {} }
    },
    { timeout: 8000, maximumAge: 0 }
  );
}

// v18 (2026-10-01): the Spray Advisory and Urea tiles are only ever written
// on the weather success path, so a denied location or a failed fetch left
// them saying "LOADING... Waiting for weather data" for the life of the page.
function _wspNoWeather() {
  [['wsp-spray-status', 'No weather'], ['wsp-spray-detail', 'Set a ZIP above to get a spray window'],
   ['wsp-urea-badge', 'No weather'], ['wsp-urea-rec', 'Set a ZIP above to get a volatilization read']].forEach(function(p) {
    var e = document.getElementById(p[0]);
    if (e && /Loading|Waiting for weather/.test(e.textContent || '')) { e.textContent = p[1]; e.style.color = 'var(--text-muted)'; }
  });
}

function showZipEntry() {
  var wl = document.getElementById('wx-loading');
  var ze = document.getElementById('wx-zip-entry');
  if (wl) wl.style.display = 'none';
  if (ze) ze.style.display = 'block';
  _wspNoWeather(); // v18
}

/* ONE ZIP FOR THE WHOLE PAGE.
   Every ZIP entry on the homepage -- the weather card, the cash-bids card and
   the band at the top -- calls this. It writes the value into every box so
   they never disagree, then runs the existing weather chain, which is what
   propagates the location and loads the bids. */
window.agsistSetZip = function(zip) {
  zip = String(zip == null ? '' : zip).trim();
  if (zip.length !== 5 || isNaN(zip)) return;
  ['wx-zip', 'bids-zip', 'tb-zip-in'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el && el.value !== zip) el.value = zip;
  });
  _bidsLoadedThisSession = false;
  loadWeatherZip(zip);
};

/* Put the remembered ZIP in every box, so nobody retypes what the page
   already knows. Called on load and again after a location resolves. */
window.agsistFillZip = function() {
  var zip = '';
  try {
    var raw = localStorage.getItem('agsist-wx-loc');
    if (raw) { var o = JSON.parse(raw); if (o && o.zip) zip = String(o.zip); }
  } catch (e) {}
  if (!zip && window.AGSIST_STATE && window.AGSIST_STATE.weather && window.AGSIST_STATE.weather.zip)
    zip = String(window.AGSIST_STATE.weather.zip);
  if (zip.length !== 5) return '';
  ['wx-zip', 'bids-zip', 'tb-zip-in'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el && !el.value) el.value = zip;
  });
  return zip;
};

/* WAVE3-I: full state name to postal code (a code passes through when it is a state). */
var _ST_CODE = {'alabama':'AL','alaska':'AK','arizona':'AZ','arkansas':'AR','california':'CA','colorado':'CO','connecticut':'CT','delaware':'DE','district of columbia':'DC','florida':'FL','georgia':'GA','hawaii':'HI','idaho':'ID','illinois':'IL','indiana':'IN','iowa':'IA','kansas':'KS','kentucky':'KY','louisiana':'LA','maine':'ME','maryland':'MD','massachusetts':'MA','michigan':'MI','minnesota':'MN','mississippi':'MS','missouri':'MO','montana':'MT','nebraska':'NE','nevada':'NV','new hampshire':'NH','new jersey':'NJ','new mexico':'NM','new york':'NY','north carolina':'NC','north dakota':'ND','ohio':'OH','oklahoma':'OK','oregon':'OR','pennsylvania':'PA','rhode island':'RI','south carolina':'SC','south dakota':'SD','tennessee':'TN','texas':'TX','utah':'UT','vermont':'VT','virginia':'VA','washington':'WA','west virginia':'WV','wisconsin':'WI','wyoming':'WY'};
function _stateCode(name) {
  var n = String(name || '').trim();
  if (/^[A-Za-z]{2}$/.test(n)) { var u = n.toUpperCase(); for (var k in _ST_CODE) { if (_ST_CODE[k] === u) return u; } return ''; }
  return _ST_CODE[n.toLowerCase()] || '';
}
window.agsistStateCode = _stateCode;

/* Nov 11, 2026: the ZIP is passed in (agsistSetZip); a page whose one ZIP box is not #wx-zip (home) still loads. */
function loadWeatherZip(z) {
  var zip = z || (document.getElementById('wx-zip') || {}).value;
  if (!zip || zip.length !== 5 || isNaN(zip)) return;
  // our own ZIP table, [lat, lon, town, state code, county] (2026-10-29: no outside geocoder)
  fetch('/data/places/zip/' + zip.slice(0, 2) + '.json')
    .then(function(r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function(t) {
      var r = t && t[zip];
      if (Array.isArray(r) && isFinite(+r[0]) && isFinite(+r[1])) {
        /* WAVE3-I: a state code not in the table prints no state rather than a wrong one. */
        var _state = _stateCode(r[3]);
        var _label = (r[2] || ('ZIP ' + zip)) + (r[2] && _state ? ', ' + _state : '');
        // v17: User-entered ZIP — clear guard so bids reload with new ZIP
        _bidsLoadedThisSession = false;
        /* WAVE3-I: the typed ZIP goes through to the bids and the saved
           location. Nominatim is asked only for the county. */
        fetchWeather(+r[0], +r[1], _label, { zip: zip, state: _state });
      }
    }).catch(function() {});
}

function degToCompass(d) {
  var dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(d / 22.5) % 16];
}

// ─────────────────────────────────────────────────────────────────
// UREA VOLATILIZATION RISK — TEMPERATURE-GATED SCORING
// ─────────────────────────────────────────────────────────────────
function calcUrea(tempF, humid, wind, popPct) {
  function uT(f) {
    if (f < 32)  return 0;
    if (f < 40)  return 3;
    if (f < 50)  return 15;
    if (f < 60)  return 30;
    if (f < 70)  return 50;
    if (f < 80)  return 72;
    if (f < 90)  return 88;
    return 98;
  }
  function uH(h){return h<30?25:h<50?45:h<70?75:h<85?60:35;}
  function uW(w){return w<2?15:w<5?35:w<10?60:w<15?78:90;}
  function uR(p){return p>=70?10:p>=50?25:p>=30?55:85;}

  var raw = Math.round(uT(tempF)*0.35 + uH(humid)*0.25 + uW(wind)*0.20 + uR(popPct)*0.20);
  var score;
  if (tempF < 32)      score = 0;
  else if (tempF < 40) score = Math.min(raw, 15);
  else if (tempF < 50) score = Math.min(raw, 38);
  else                 score = raw;

  var level;
  if (tempF < 32)       level = 'frozen';
  else if (score < 25)  level = 'low';
  else if (score < 50)  level = 'moderate';
  else if (score < 72)  level = 'high';
  else                  level = 'extreme';

  return { score: score, level: level, gated: tempF < 50 };
}

// ─────────────────────────────────────────────────────────────────
// SPRAY CONDITIONS RATING
// ─────────────────────────────────────────────────────────────────
function calcSprayRating(tempF, humid, wind) {
  if (wind > 15 || tempF > 90 || tempF < 32 || humid < 30) return 'poor';
  if (tempF < 40) return 'poor';
  if (wind > 10 || tempF < 50 || tempF > 85 || humid < 40 || humid > 90 || wind < 3) return 'caution';
  return 'good';
}

/* LIVE NWS ALERTS FOR THE READER'S OWN SPOT (2026-10-07).
   The owner, watching a wind he had "literally never seen before": the homepage
   showed the temperature and a spray rating and nothing about the warning in
   effect outside. api.weather.gov/alerts/active?point= returns every watch,
   warning and advisory covering that lat/lon, straight from NWS, CORS-open, no
   key. Drawn only where the homepage weather card is (#wx-data); refreshed
   every 5 minutes while the tab is visible. Nothing is invented: no alert in
   effect draws nothing, and a failed fetch draws nothing rather than "all clear". */
var _wxAlertTimer = null, _wxAlertAt = '';
function loadWxAlerts(lat, lon) {
  var host = document.getElementById('wx-data');
  if (!host || !isFinite(+lat) || !isFinite(+lon)) return;
  var pt = (+lat).toFixed(4) + ',' + (+lon).toFixed(4);
  _wxAlertAt = pt;
  var box = document.getElementById('wx-alerts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'wx-alerts'; box.setAttribute('aria-live', 'polite');
    host.insertBefore(box, host.firstChild);
  }
  var RANK = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function until(iso) {
    var d = iso ? new Date(iso) : null;
    if (!d || isNaN(d)) return '';
    return 'until ' + d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function draw(feats) {
    if (_wxAlertAt !== pt) return;                       // the reader moved; a newer call owns the box
    var now = Date.now();
    var list = (feats || []).map(function (f) { return f.properties || {}; })
      .filter(function (p) { var e = Date.parse(p.ends || p.expires || ''); return p.event && (!isFinite(e) || e > now) && p.status !== 'Test'; })
      .sort(function (a, b) { var ra = RANK[a.severity], rb = RANK[b.severity]; return (ra == null ? 4 : ra) - (rb == null ? 4 : rb); });
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = list.slice(0, 4).map(function (p) {
      var hot = p.severity === 'Extreme' || p.severity === 'Severe';
      var col = hot ? 'var(--red,#e0685f)' : p.severity === 'Moderate' ? 'var(--gold,#d4a23f)' : 'var(--text-muted)';
      var body = [p.description, p.instruction].filter(Boolean).join('\n\n');
      return '<details class="wx-alert" style="border:1px solid ' + col + ';border-left:6px solid ' + col + ';border-radius:var(--r-md);padding:.55rem .7rem;margin:0 0 .6rem;background:var(--surface2,rgba(255,255,255,.03))">'
        + '<summary style="cursor:pointer;list-style:none;font-weight:700;color:var(--text);line-height:1.35">'
        + '<span style="color:' + col + '">&#9888; ' + esc(p.event) + '</span> '
        + '<span style="font-weight:500;color:var(--text-muted)">' + esc(until(p.ends || p.expires)) + '</span></summary>'
        + (p.headline ? '<div style="margin:.45rem 0 0;font-size:.9rem;color:var(--text)">' + esc(p.headline) + '</div>' : '')
        + (body ? '<div style="margin:.45rem 0 0;font-size:.9rem;color:var(--text-muted);white-space:pre-line">' + esc(body) + '</div>' : '')
        + '<div style="margin:.45rem 0 0;font-size:.8rem;color:var(--text-muted)">National Weather Service' + (p.senderName ? ' · ' + esc(p.senderName.replace(/^NWS /, '')) : '') + '</div>'
        + '</details>';
    }).join('');
  }
  function go() {
    if (document.hidden || _wxAlertAt !== pt) return;
    fetch('https://api.weather.gov/alerts/active?point=' + pt, { headers: { 'Accept': 'application/geo+json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { draw(d && d.features); })
      .catch(function () { /* leave what is showing; never print an all-clear we did not get */ });
  }
  go();
  if (_wxAlertTimer) clearInterval(_wxAlertTimer);
  if (document.prerendering) {
    // not shown yet: start the five-minute alert poll on show, fresh read first
    document.addEventListener('prerenderingchange', function () {
      if (_wxAlertAt !== pt) return;
      go();
      if (_wxAlertTimer) clearInterval(_wxAlertTimer);
      _wxAlertTimer = setInterval(go, 5 * 60 * 1000);
    }, { once: true });
    return;
  }
  _wxAlertTimer = setInterval(go, 5 * 60 * 1000);
}

/* Oct 20, 2026 (panel A3): a ZIP saved here also goes in agsist_zip, the key
   /cash-bids, the Daily box and the price pages read, as loader.js does when
   the header chip saves one. A ZIP the reader typed always does; one found
   from the map only when no ZIP is saved yet, so it never replaces a typed one. */
function _shareZip(z, typed) {
  try {
    z = String(z || '');
    if (!/^\d{5}$/.test(z)) return;
    if (typed || !/^\d{5}$/.test(String(localStorage.getItem('agsist_zip') || ''))) localStorage.setItem('agsist_zip', z);
  } catch (e) {}
}

// components/nws.js, loaded once when a page asks for weather (pages that load it themselves skip this)
var _NWS_SRC = '/components/nws.js?v=1', _nwsP = null;
function _nwsReady() {
  if (window.AgNWS) return Promise.resolve(window.AgNWS);
  if (!_nwsP) _nwsP = new Promise(function(ok, no) {
    var s = document.createElement('script'); s.src = _NWS_SRC; s.async = true;
    s.onload = function() { window.AgNWS ? ok(window.AgNWS) : no(new Error('nws')); };
    s.onerror = function() { _nwsP = null; no(new Error('the forecast reader did not load')); };
    document.head.appendChild(s);
  });
  return _nwsP;
}
function fetchWeather(lat, lon, label, known) {
  // v16: stamp localStorage save with ts so boot() can detect stale cache.
  // v17 FIX: MERGE into cache instead of replacing it. Previously each
  // fetchWeather call wiped zip/state/county and waited for propagateLocation
  // to repopulate. If propagateLocation failed (Nominatim down, network drop),
  // the cache got stuck with empty fields and bids autoload was permanently
  // broken on subsequent loads. Now we preserve prior zip/state/county if
  // the coords haven't moved, and propagateLocation overwrites them only
  // when it has fresh values.
  var _cachedZip = '', _cachedState = '', _cachedCounty = '';
  try {
    var prior = JSON.parse(localStorage.getItem('agsist-wx-loc') || '{}');
    // Only inherit cached zip/state/county if coords match (close enough).
    // Float comparison with toFixed(4) avoids spurious mismatches from
    // browser geo precision drift on identical positions.
    if (prior && prior.lat != null && prior.lon != null &&
        Number(prior.lat).toFixed(4) === Number(lat).toFixed(4) &&
        Number(prior.lon).toFixed(4) === Number(lon).toFixed(4)) {
      _cachedZip = prior.zip || '';
      _cachedState = prior.state || '';
      _cachedCounty = prior.county || '';
      /* WAVE3-I: a ZIP the reader typed stays theirs at the same spot. */
      if (!known && prior.zipTyped && /^\d{5}$/.test(_cachedZip)) known = { zip: _cachedZip, state: _cachedState };
    }
  } catch(e) {}
  /* WAVE3-I: a typed ZIP wins over anything cached, at any coordinates. */
  var _typed = !!(known && /^\d{5}$/.test(known.zip || ''));
  if (!_typed) known = null;
  else if (known.zip !== _cachedZip) { _cachedZip = known.zip; _cachedState = known.state || ''; _cachedCounty = ''; }
  else if (known.state) _cachedState = known.state;
  try {
    var _rec = {
      lat: lat, lon: lon, label: label, ts: Date.now(),
      zip: _cachedZip, state: _cachedState, county: _cachedCounty
    };
    if (_typed) _rec.zipTyped = true;
    localStorage.setItem('agsist-wx-loc', JSON.stringify(_rec));
    _shareZip(_rec.zip, _typed);
  } catch(e) {}

  // v17 FIX: when initializing AGSIST_GEO, preload zip/state/county from
  // cache if same coords. Previously this was hardcoded to empty strings,
  // which clobbered the optimistic preload set by boot() before
  // fetchWeather ran. propagateLocation will overwrite these with fresh
  // values once Nominatim resolves, but until then any widget that reads
  // AGSIST_GEO.zip synchronously gets the cached value, not an empty string.
  window.AGSIST_GEO = {
    lat: lat, lng: lon,
    city: '', state: _cachedState, zip: _cachedZip, county: _cachedCounty
  };

  // FIX v13: Expose lat/lon on AGSIST_STATE.weather so that waitForGeo()
  // in index.html can resolve. Previously only AGSIST_GEO was set here,
  // causing soil temp and planting date logic to stall indefinitely.
  // v15: city/state/county/zip are filled in later by propagateLocation() once
  // Nominatim reverse-geocode resolves — pages that need them should poll.
  // v17: preload zip/state/county from cache if same coords.
  if (!window.AGSIST_STATE || typeof window.AGSIST_STATE !== 'object') window.AGSIST_STATE = {};
  window.AGSIST_STATE.weather = {
    lat: lat, lon: lon,
    state: _cachedState, county: _cachedCounty, zip: _cachedZip
  };

  var wl = document.getElementById('wx-loading');
  var ze = document.getElementById('wx-zip-entry');
  var wd = document.getElementById('wx-data');
  if (wl) wl.style.display = 'none';
  if (ze) ze.style.display = 'none';
  if (wd) wd.style.display = 'block';

  var wxLoc = document.getElementById('wx-loc');
  if (wxLoc) {
    wxLoc.textContent = '' + (label || 'Your Location');
    // v16: Make location label clickable as a manual "update my location" trigger.
    // Useful when the user has moved less than the 3-mile threshold but still
    // wants a forced refresh, or if they suspect the cache is wrong.
    wxLoc.style.cursor = 'pointer';
    wxLoc.title = 'Tap to update your location';
    wxLoc.onclick = function() { refreshLocation(); };
  }

  var frame = document.getElementById('windy-frame');
  if (frame) {
    var la = lat.toFixed(4), lo = lon.toFixed(4);
    var wurl = 'https://embed.windy.com/embed.html?type=map&location=coordinates'
      + '&metricRain=in&metricTemp=%C2%B0F&metricWind=mph'
      + '&zoom=7&overlay=radar&product=radar&level=surface'
      + '&lat='+la+'&lon='+lo+'&detailLat='+la+'&detailLon='+lo
      + '&detail=false&pressure=false&menu=false&message=false&marker=false'
      + '&calendar=now&thunder=false';
    /* 2026-10-06: a lazy frame (data-src and no src yet) keeps waiting for
       its on-screen loader; only the place it will load changes. */
    if (frame.hasAttribute('data-src') && !frame.getAttribute('src')) frame.setAttribute('data-src', wurl);
    else frame.src = wurl;
  }

  (function() {
    var h = new Date().getHours();
    var g = h<12?'Good Morning':h<17?'Good Afternoon':'Good Evening';
    var el = document.getElementById('site-greeting');
    if (el) el.textContent = g;
  })();

  // v17: FIX (b) — kick off propagateLocation IN PARALLEL with weather fetch,
  // not chained behind it. Previously, an Open-Meteo failure (5xx, timeout,
  // network drop) prevented Nominatim from running, which prevented bids
  // from autoloading. Now bids autoload even when the weather API is down.
  // Weather and reverse-geocode are independent network calls; treating
  // them as a sequence was a bug.
  propagateLocation(lat, lon, label, known);
  loadWxAlerts(lat, lon);

  // 2026-10-29: the National Weather Service forecast grid (components/nws.js), was Open-Meteo.
  // "Now" is the grid's forecast for this hour, not a station reading; the stamp is the NWS issue time.
  _nwsReady().then(function(N) { return N.forecast(lat, lon, { days: 4 }); })
    .then(function(d) {
      var c = d.current || {};
      if (!c.time) throw new Error('no forecast for this hour');
      /* A MISSING VALUE IS A DASH. Math.round(null) is 0, so a forecast with no
         temperature printed "0\u00B0F" and then "Do Not Spray \u2014 Frozen";
         an absent one became NaN and rated spraying "good". */
      function nr(v) { return (v == null || !isFinite(v)) ? null : Math.round(v); }
      function dsh(v, sfx) { return v == null ? '-' : v + sfx; }
      var code   = c.weather_code;
      var tempF  = nr(c.temperature_2m);
      var feelsF = nr(c.apparent_temperature);
      var wind   = nr(c.wind_speed_10m);
      var humid  = nr(c.relative_humidity_2m);
      var precip = nr(c.precipitation_probability);
      var dew    = nr(c.dew_point_2m);
      var rateable = tempF != null && humid != null && wind != null;

      var el;
      el = document.getElementById('wx-temp');  if(el) el.textContent = dsh(tempF, '\u00B0F');
      el = document.getElementById('wx-icon');  if(el) el.textContent = WX_ICONS[code] || '';
      el = document.getElementById('wx-desc');  if(el) el.textContent = (WX_CODES[code]||'Current Conditions') + (feelsF == null ? '' : ' \u00B7 Feels ' + feelsF + '\u00B0');
      el = document.getElementById('wx-wind');  if(el) el.textContent = wind == null ? '-' : degToCompass(c.wind_direction_10m) + ' ' + wind + ' mph';
      el = document.getElementById('wx-humid'); if(el) el.textContent = dsh(humid, '%');
      el = document.getElementById('wx-precip');if(el) el.textContent = dsh(precip, '%');
      el = document.getElementById('wx-dew');   if(el) el.textContent = dsh(dew, '\u00B0F');
      /* "Updated" stamp (components/asof.js) from the forecast's own time: the hour the NWS issued it. */
      if (window.AgAsOf) {
        var wt = d._nws && d._nws.updated ? Date.parse(d._nws.updated) : NaN;
        window.AgAsOf.set('wx-asof', isNaN(wt) ? null : new Date(wt), 'weather');
      }

      var spray = document.getElementById('wx-spray');
      if (spray && !rateable) {
        spray.className = 'spray-badge';
        spray.textContent = 'Spray rating: not in this forecast (temperature, humidity or wind missing) \u2192';
      } else if (spray) {
        var sprayR = calcSprayRating(tempF, humid, wind);
        var sprayMsg;
        if (sprayR === 'poor') {
          if (tempF < 32)       sprayMsg = 'Do not spray: below freezing (' + tempF + '\u00B0F) \u2192';
          else if (tempF < 40)  sprayMsg = 'Do not spray: too cold (' + tempF + '\u00B0F) \u2192';
          else if (wind > 15)   sprayMsg = 'Poor spray conditions: wind too high (' + wind + ' mph) \u2192';
          else if (tempF > 90)  sprayMsg = 'Poor spray conditions: too hot (' + tempF + '\u00B0F) \u2192';
          else                  sprayMsg = 'Poor spray conditions: humidity too low (' + humid + '%) \u2192';
        } else if (sprayR === 'caution') {
          sprayMsg = 'Marginal spray conditions: check the hourly forecast before you spray \u2192';
        } else {
          sprayMsg = '\u2713 Good spray conditions \u2192';
        }
        spray.className = 'spray-badge ' + sprayR;
        spray.textContent = sprayMsg;
      }

      var ureaWrap = document.getElementById('wx-urea');
      if (ureaWrap && rateable) {
        var u = calcUrea(tempF, humid, wind, precip);
        var uPalette = {frozen:'91,163,224', low:'62,207,110', moderate:'230,176,66', high:'240,145,58', extreme:'240,96,96'};
        var uLabels  = {frozen:'Below 32\u00B0F now', low:'Low', moderate:'Moderate', high:'High', extreme:'Extreme'};
        var uColors  = {frozen:'var(--blue)', low:'var(--green)', moderate:'var(--gold)', high:'var(--orange)', extreme:'var(--red)'};
        var sEl = document.getElementById('wx-urea-score');
        var bEl = document.getElementById('wx-urea-badge');
        if (sEl) { sEl.textContent = u.score; sEl.style.color = uColors[u.level]; }
        if (bEl) {
          bEl.textContent = uLabels[u.level];
          bEl.style.color = uColors[u.level];
          bEl.style.background = 'rgba('+uPalette[u.level]+',.12)';
          bEl.style.border = '1px solid rgba('+uPalette[u.level]+',.25)';
        }
        ureaWrap.style.display = 'block';
      }

      updateWidgetPreviews(tempF, humid, wind, precip);
      // v17: propagateLocation now runs in parallel above, not from here.
    })
    .catch(function() {
      if (wd) wd.style.display = 'none';
      var wl2 = document.getElementById('wx-loading');
      if (wl2) {
        wl2.innerHTML = '';
        var msg = document.createElement('div');
        msg.style.cssText = 'font-size:.88rem;color:var(--text-dim)';
        /* Nov 10: with a place already saved, "Try ZIP" sent the reader to
           type the ZIP the page already had; the forecast service failed, not the ZIP. */
        var _had = false; try { var _l = JSON.parse(localStorage.getItem('agsist-wx-loc') || 'null'); _had = !!(_l && _l.lat != null); } catch (e) {}
        msg.textContent = _had ? 'The weather service did not answer. Try again in a few minutes.' : 'Weather unavailable. ';
        if (_had) { wl2.appendChild(msg); wl2.style.display = 'block'; _wspNoWeather(); return; }
        var btn = document.createElement('button');
        btn.textContent = 'Try ZIP \u2192';
        btn.setAttribute('style','background:none;border:none;color:var(--gold);cursor:pointer;font-size:.88rem;font-family:inherit');
        btn.onclick = showZipEntry;
        msg.appendChild(btn);
        wl2.appendChild(msg);
        wl2.style.display = 'block';
      }
      // v17: weather failed but propagateLocation already kicked off above,
      // so bids autoload still happens once Nominatim resolves.
      _wspNoWeather(); // v18
    });

  renderForecast(lat, lon);
}

// v15: Reverse-geocode via Nominatim to get city/state/county/zip.
// Writes to BOTH window.AGSIST_GEO (legacy, used by bids-homepage.js) and
// window.AGSIST_STATE.weather (primary, read by homepage RMA date lookup
// and other pages that need refined location without another fetch).
/* Dec 15: the map service gets the place to 3 decimals (about 110 m), never the
   exact spot (test/geo-round-dec14). Zoom 18 stays: it still returns the ZIP and county. */
function geoRound(v) { return (Math.round(Number(v) * 1000) / 1000).toFixed(3); }
function propagateLocation(lat, lon, label, known) {
  fetch('https://nominatim.openstreetmap.org/reverse?lat='+geoRound(lat)+'&lon='+geoRound(lon)+'&format=json&zoom=18&addressdetails=1')
    .then(function(r) { return r.json(); })
    .then(function(geo) {
      var addr = (geo && geo.address) || {};
      // Extract county independently — do NOT fall back to county for city,
      // we want them as separate fields.
      var county = addr.county || '';
      // City: try named populated places first, then county as last-resort display label.
      // (Preserves pre-v15 display behavior for rural addresses with no village/town.)
      var city = addr.city || addr.town || addr.village || addr.hamlet || addr.municipality || county || '';
      // State 2-letter code. Nominatim usually returns address.state_code; fall back
      // to parsing ISO3166-2-lvl4 ("US-WI" -> "WI") if state_code is absent.
      var st = (addr.state_code || '').toUpperCase();
      if (!st && addr['ISO3166-2-lvl4']) {
        var iso = String(addr['ISO3166-2-lvl4']).split('-');
        if (iso.length > 1) st = iso[1].toUpperCase();
      }
      var zip = ((addr.postcode || '').toString().match(/\d{5}/) || [''])[0];
      var name = city + (st ? ', '+st : '');
      /* WAVE3-I: with a typed ZIP, the ZIP, the state and the label are the
         reader's and the geocoder's. A reverse lookup of the ZIP's centre
         can land in the next ZIP or a township; only its county is used. */
      if (known && known.zip) {
        zip = known.zip;
        if (known.state) st = known.state;
        if (label) { name = label; city = String(label).split(',')[0]; }
      }

      if (window.AGSIST_GEO) {
        window.AGSIST_GEO.city = city;
        window.AGSIST_GEO.state = st;
        window.AGSIST_GEO.zip = zip;
        window.AGSIST_GEO.county = county;
      }

      // v15: Expose refined location on AGSIST_STATE.weather. Other pages poll
      // for .state + .county appearing here to do follow-up lookups (e.g. RMA
      // planting dates by county FIPS) without a second reverse-geocode.
      if (window.AGSIST_STATE && window.AGSIST_STATE.weather) {
        window.AGSIST_STATE.weather.city = city;
        window.AGSIST_STATE.weather.state = st;
        window.AGSIST_STATE.weather.county = county;
        window.AGSIST_STATE.weather.zip = zip;
      }

      // v17: route through guarded helper so cache-path + Nominatim path
      // don't double-fire for the same coords.
      _loadBidsOnce(lat, lon, name, zip);

      var wxLoc = document.getElementById('wx-loc');
      if (wxLoc && name) wxLoc.textContent = '' + name;

      var radarLbl = document.getElementById('wx-loc-label');
      if (radarLbl && name) radarLbl.textContent = name;

      var bidsGeoTxt = document.getElementById('bids-geo-txt');
      if (bidsGeoTxt && name) {
        var cur = bidsGeoTxt.textContent || '';
        if (cur.indexOf('Location found') !== -1 || cur.indexOf('Detecting') !== -1) {
          bidsGeoTxt.textContent = '' + name;
        }
      }

      if (zip) {
        var bidsZip = document.getElementById('bids-zip');
        if (bidsZip && !bidsZip.value) bidsZip.value = zip;
      }

      try {
        var saved = JSON.parse(localStorage.getItem('agsist-wx-loc') || '{}');
        if (name) saved.label = name;
        if (zip)  saved.zip   = zip;
        if (st)   saved.state = st;
        if (county) saved.county = county;
        localStorage.setItem('agsist-wx-loc', JSON.stringify(saved));
        _shareZip(saved.zip, !!saved.zipTyped);
      } catch(e) {}

      // v17: fire AGSIST_GEO_READY callbacks so widgets that need refined
      // location can subscribe instead of polling.
      if (Array.isArray(window._AGSIST_GEO_CALLBACKS)) {
        var payload = { lat: lat, lon: lon, city: city, state: st, county: county, zip: zip, name: name };
        window._AGSIST_GEO_CALLBACKS.forEach(function(cb) {
          try { cb(payload); } catch(e) {}
        });
      }
    }).catch(function() {
      // v17: if Nominatim fails, we still have lat/lon. Try cache for last
      // known ZIP and fire bids with that. Better stale data than no bids.
      /* WAVE3-I: a typed ZIP needs no reverse lookup to load bids. */
      if (known && known.zip) {
        _loadBidsOnce(lat, lon, label || '', known.zip);
        if (Array.isArray(window._AGSIST_GEO_CALLBACKS)) {
          var kp = { lat: lat, lon: lon, city: String(label || '').split(',')[0], state: known.state || '', county: '', zip: known.zip, name: label || '' };
          window._AGSIST_GEO_CALLBACKS.forEach(function(cb) { try { cb(kp); } catch(e) {} });
        }
        return;
      }
      try {
        var saved = JSON.parse(localStorage.getItem('agsist-wx-loc') || '{}');
        if (saved.zip) {
          _loadBidsOnce(lat, lon, saved.label || '', saved.zip);
        }
      } catch(e) {}
    });
}

// v17: Public subscription API. Widgets that need refined geo (state, county,
// ZIP) can register a callback rather than polling AGSIST_STATE.weather.
window._AGSIST_GEO_CALLBACKS = window._AGSIST_GEO_CALLBACKS || [];
window.AGSIST_GEO_READY = function(cb) {
  if (typeof cb !== 'function') return;
  // Already resolved? Fire immediately.
  if (window.AGSIST_STATE && window.AGSIST_STATE.weather && window.AGSIST_STATE.weather.zip) {
    var w = window.AGSIST_STATE.weather;
    try { cb({ lat: w.lat, lon: w.lon, city: w.city, state: w.state, county: w.county, zip: w.zip }); } catch(e) {}
    return;
  }
  window._AGSIST_GEO_CALLBACKS.push(cb);
};

function updateWidgetPreviews(tempF, humid, wind, pop) {
  if (tempF == null || humid == null || wind == null || !isFinite(tempF) || !isFinite(humid) || !isFinite(wind)) {
    ['wsp-spray-status', 'wsp-urea-badge'].forEach(function (id) {
      var x = document.getElementById(id); if (x) x.textContent = 'not in this forecast';
    });
    var sd = document.getElementById('wsp-spray-detail'); if (sd) sd.textContent = 'Temperature, humidity or wind missing from the forecast';
    var us = document.getElementById('wsp-urea-score'); if (us) us.textContent = '-';
    return;
  }
  var sprayRating = calcSprayRating(tempF, humid, wind);
  var sprayDisplay = sprayRating === 'caution' ? 'marginal' : sprayRating;
  var sprayColors  = {good:'rgba(62,207,110,.08)',marginal:'rgba(230,176,66,.08)',poor:'rgba(240,96,96,.08)'};
  var sprayBorders = {good:'rgba(62,207,110,.2)',marginal:'rgba(230,176,66,.2)',poor:'rgba(240,96,96,.2)'};
  // Lucide sprite refs (symbols defined on the homepage, the only page with this widget)
  var sprayIcons   = {good:'<svg class="ic" aria-hidden="true"><use href="#i-circle-check"/></svg>',
                      marginal:'<svg class="ic" aria-hidden="true"><use href="#i-triangle-alert"/></svg>',
                      poor:'<svg class="ic" aria-hidden="true"><use href="#i-ban"/></svg>'};
  var sprayLabels  = {good:'Good: Apply Now',marginal:'Use Caution',poor:'Do Not Spray'};
  var sprayEl  = document.getElementById('wsp-spray-icon');
  var statusEl = document.getElementById('wsp-spray-status');
  var detailEl = document.getElementById('wsp-spray-detail');
  var wrapEl   = document.getElementById('wsp-spray');
  if (sprayEl) {
    sprayEl.innerHTML = sprayIcons[sprayDisplay];
    sprayEl.style.color = {good:'var(--green)',marginal:'var(--gold)',poor:'var(--red)'}[sprayDisplay];
  }
  if (statusEl) {
    statusEl.textContent = sprayLabels[sprayDisplay];
    statusEl.style.color = {good:'var(--green)',marginal:'var(--gold)',poor:'var(--red)'}[sprayDisplay];
  }
  if (detailEl) detailEl.textContent = 'Wind '+wind+' mph \u00B7 '+tempF+'\u00B0F \u00B7 Humidity '+humid+'%';
  if (wrapEl) {
    var inner = wrapEl.querySelector('div');
    if (inner) {
      inner.style.background = sprayColors[sprayDisplay];
      inner.style.borderColor = sprayBorders[sprayDisplay];
    }
  }

  var u = calcUrea(tempF, humid, wind, pop);
  var uPalette = {frozen:'91,163,224', low:'62,207,110', moderate:'230,176,66', high:'240,145,58', extreme:'240,96,96'};
  var uLbls    = {frozen:'Below freezing now: low risk', low:'Low Risk', moderate:'Moderate Risk', high:'High Risk', extreme:'Extreme Risk'};
  var uRecs    = {frozen:'Air below 32\u00B0F right now; risk rises as it warms', low:'Favorable for application', moderate:'Wait, or use a urease inhibitor (NBPT)', high:'Wait, work it in, or use NBPT', extreme:'Do not surface-apply today'};
  var uColors  = {frozen:'var(--blue)', low:'var(--green)', moderate:'var(--gold)', high:'var(--orange)', extreme:'var(--red)'};
  var uSc = document.getElementById('wsp-urea-score');
  var uBd = document.getElementById('wsp-urea-badge');
  var uRc = document.getElementById('wsp-urea-rec');
  if (uSc) { uSc.textContent = u.score; uSc.style.color = uColors[u.level]; }
  if (uBd) {
    uBd.textContent = uLbls[u.level];
    uBd.style.color = uColors[u.level];
    uBd.style.background = 'rgba('+uPalette[u.level]+',.12)';
    uBd.style.border = '1px solid rgba('+uPalette[u.level]+',.25)';
  }
  if (uRc) uRc.textContent = uRecs[u.level];
}

function _deg(v) { return (v == null || !isFinite(v)) ? '-' : Math.round(v); } // a missing high or low is a dash, never 0
function renderForecast(lat, lon) {
  // the same NWS forecast grid as the "now" numbers (components/nws.js reads it once per page)
  _nwsReady().then(function(N) { return N.forecast(lat, lon, { days: 4 }); })
    .then(function(d) {
      var days = d.daily;
      var dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
      var fc = document.getElementById('wx-forecast');
      var fcFull = document.getElementById('wx-forecast-full');
      var locLabel = document.getElementById('wx-loc-label');
      var wxLocEl  = document.getElementById('wx-loc');
      if (locLabel && wxLocEl) locLabel.textContent = wxLocEl.textContent.replace('','');

      if (fc) {
        fc.innerHTML = '';
        for (var i = 1; i < 4; i++) {
          var day = new Date(days.time[i] + 'T12:00:00');
          var dname = i===1 ? 'Tomorrow' : dayNames[day.getDay()];
          var el = document.createElement('div');
          el.style.cssText = 'flex:1;background:var(--surface2);border:1px solid var(--border);border-radius:var(--r-md);padding:.5rem .4rem;text-align:center';
          var pop = days.precipitation_probability_max[i];
          el.innerHTML = '<div style="font-size:.64rem;font-weight:700;letter-spacing:0;text-transform:none;color:var(--text-muted);margin-bottom:.2rem">'+dname+'</div>'
            + '<div style="font-size:1.3rem;line-height:1;margin-bottom:.2rem">'+(WX_ICONS[days.weather_code[i]]||'')+'</div>'
            + '<div style="font-size:.82rem;font-weight:700;color:var(--text)">'+_deg(days.temperature_2m_max[i])+'\u00B0</div>'
            + '<div style="font-size:.74rem;color:var(--text-muted)">'+_deg(days.temperature_2m_min[i])+'\u00B0</div>'
            + (pop>20?'<div style="font-size:.68rem;color:var(--blue);margin-top:.15rem">'+pop+'%</div>':'');
          fc.appendChild(el);
        }
      }

      if (fcFull) {
        fcFull.innerHTML = '';
        for (var j = 0; j < 4; j++) {
          var dj = new Date(days.time[j] + 'T12:00:00');
          var dnj = j===0 ? 'Today' : dayNames[dj.getDay()];
          var elj = document.createElement('div');
          elj.className = 'wx-day';
          var popj = days.precipitation_probability_max[j];
          elj.innerHTML = '<div class="wx-day-name">'+dnj+'</div>'
            + '<div class="wx-day-icon">'+(WX_ICONS[days.weather_code[j]]||'')+'</div>'
            + '<div class="wx-day-hi">'+_deg(days.temperature_2m_max[j])+'\u00B0</div>'
            + '<div class="wx-day-lo">'+_deg(days.temperature_2m_min[j])+'\u00B0</div>'
            + (popj>15?'<div class="wx-day-pop">'+popj+'%</div>':'');
          fcFull.appendChild(elj);
        }
      }
    }).catch(function() {});
}

// ─────────────────────────────────────────────────────────────────
// CASH BIDS — handled by bids-homepage.js
// ─────────────────────────────────────────────────────────────────
function lookupBids() {
  var zip = (document.getElementById('bids-zip') || {}).value;
  if (!zip || zip.length !== 5 || isNaN(zip)) return;
}

// ─────────────────────────────────────────────────────────────────
// PRICE CONFIGURATION
// ─────────────────────────────────────────────────────────────────
/* The markets whose quotes.<root> is swapped for quotes['<root>-nearby'] (fetchAllPrices). */
var NEARBY_ROOTS = ['corn', 'beans', 'wheat', 'cattle', 'kcwheat', 'oats', 'meal', 'soyoil', 'feeders', 'hogs', 'milk'];
/* quotes.<root> becomes the front month (quotes['<root>-nearby']) for every root above, and NB[root] its
   contract label. Mutates quotes and NB; test/home-numbers.test.mjs runs it on the Nov 12 file. */
function nearbySwap(quotes, nearby, NB) {
  NEARBY_ROOTS.forEach(function(c) {
    var nb = quotes[c + '-nearby'];
    if (nb && nb.close != null) {
      quotes[c] = nb;
      NB[c] = nb.contract || (nearby && nearby[c] && nearby[c].label) || 'nearby';
    } else if (nearby && nearby[c] && nearby[c].close != null) {
      // an older file kept cattle's front month only in the nearby block
      quotes[c] = nearby[c];
      NB[c] = nearby[c].label || 'nearby';
    }
  });
  return quotes;
}
var PRICE_MAP = {
  'corn':       { label:'Corn',          priceEl:'pcp-corn-near', chgEl:'pcc-corn-near', dec:2, grain:true  },
  'corn-dec':   { label:"Corn Dec'26",   priceEl:'pcp-corn-dec',  chgEl:'pcc-corn-dec',  dec:2, grain:true  },
  'beans':      { label:'Soybeans',      priceEl:'pcp-bean-near', chgEl:'pcc-bean-near', dec:2, grain:true  },
  'beans-nov':  { label:"Beans Nov'26",  priceEl:'pcp-bean-nov',  chgEl:'pcc-bean-nov',  dec:2, grain:true  },
  'wheat':      { label:'Wheat',         priceEl:'pcp-wheat',     chgEl:'pcc-wheat',     dec:2, grain:true  },
  'oats':       { label:'Oats',          priceEl:'pcp-oats',      chgEl:'pcc-oats',      dec:2, grain:true  },
  'cattle':     { label:'Live Cattle',   priceEl:'pcp-cattle',    chgEl:'pcc-cattle',    dec:2, grain:false, prefix:'$', tick:true },
  'feeders':    { label:'Feeder Cattle', priceEl:'pcp-feeders',   chgEl:'pcc-feeders',   dec:2, grain:false, prefix:'$', tick:true },
  'hogs':       { label:'Lean Hogs',     priceEl:'pcp-hogs',      chgEl:'pcc-hogs',      dec:2, grain:false, prefix:'$', tick:true },
  'milk':       { label:'Class III Milk',priceEl:'pcp-milk',      chgEl:'pcc-milk',      dec:2, grain:false, prefix:'$' },
  'meal':       { label:'Soy Meal',      priceEl:'pcp-meal',      chgEl:'pcc-meal',      dec:2, grain:false, prefix:'$' },
  'soyoil':     { label:'Soy Oil',       priceEl:'pcp-soyoil',    chgEl:'pcc-soyoil',    dec:2, grain:false },
  'crude':      { label:'Crude Oil',     priceEl:'pcp-crude',     chgEl:'pcc-crude',     dec:2, grain:false, prefix:'$' },
  'natgas':     { label:'Natural Gas',   priceEl:'pcp-natgas',    chgEl:'pcc-natgas',    dec:2, grain:false, prefix:'$' },
  'gold':       { label:'Gold',          priceEl:'pcp-gold',      chgEl:'pcc-gold',      dec:0, grain:false, prefix:'$', comma:true },
  'silver':     { label:'Silver',        priceEl:'pcp-silver',    chgEl:'pcc-silver',    dec:2, grain:false, prefix:'$' },
  'dollar':     { label:'Dollar Index',  priceEl:'pcp-dollar',    chgEl:'pcc-dollar',    dec:2, grain:false },
  'treasury10': { label:'10-Yr Treasury',priceEl:'pcp-treasury',  chgEl:'pcc-treasury',  dec:2, grain:false, suffix:'%' },
  'sp500':      { label:'S&P 500',       priceEl:'pcp-sp500',     chgEl:'pcc-sp500',     dec:2, grain:false },
  'bitcoin':    { label:'Bitcoin',        priceEl:'pc-btc',        chgEl:'pcc-btc',       dec:0, grain:false, prefix:'$', comma:true },
  'ripple':     { label:'XRP',            priceEl:'pc-xrp',        chgEl:'pcc-xrp',       dec:2, grain:false, prefix:'$' },
  'kaspa':      { label:'Kaspa',          priceEl:'pc-kas',        chgEl:'pcc-kas',       dec:2, grain:false, prefix:'$' },
};

// ─────────────────────────────────────────────────────────────────
// PRICE FORMATTING
// ─────────────────────────────────────────────────────────────────
// Livestock (tick: cattle, feeders, hogs) print to the board's tick, never rounded: toFixed(2) printed the Oct 16
// feeder settle 343.625 as $343.63 here and $343.62 in the page title. Since the owner's Dec 15 rule live and feeder
// cattle print the half cent as a fraction, as /markets does, written 1/2 in this mono type the way grains write 1/4
// ($326.72 1/2; a ½ glyph reads like %); hogs stay to the tick ($55.425). `tick` is the quote key (applyPriceResult passes it), or true for the plain tick (AG.px.futuresTick).
function tickNum(v, tick) { return AG.px.futuresTick(v, tick, {dollar: false, style: 'slash'}); }
function fmtPrice(val, dec, grain, suffix, prefix, comma, tick) {
  var p = parseFloat(val);
  if (isNaN(p)) return '--';
  if (tick) return (p < 0 ? '\u2212' : '') + (prefix || '') + tickNum(Math.abs(p), tick) + (suffix || '');
  // Grains: the site's one formatter (components/util.js), to the quarter
  // cent. toFixed(2) on dollars printed 480.5 as $4.80 or $4.81 by float luck.
  if (grain) { return AG.px.price(p, {style: 'slash'}); }
  var str = p.toFixed(dec);
  if (comma) str = Number(str).toLocaleString('en-US', {minimumFractionDigits: dec, maximumFractionDigits: dec});
  if (prefix) str = prefix + str;
  if (suffix) str = str + suffix;
  return str;
}

// Farmers read the move in cents first, percent second ("corn's down 16 and a
// quarter") — a reader called this out on 2026-07-20. Grains print quarter-cent
// fractions like the pit did; everything else prints the plain point move.
// FIX 2026-09-30: this used the single-character Unicode vulgar-fraction
// glyphs (¼ ½ ¾, U+00BC/BD/BE). Those are the right characters — the bug
// isn't the codepoint, it's how JetBrains Mono renders U+00BE at small
// sizes: "20¾¢" was visually reading as "20%¢" in the homepage ticker,
// confirmed by rendering it and looking at the actual pixels, not by
// reading the DOM text and assuming a correct codepoint means a legible
// glyph. A farmer skimming a price ticker in 90 seconds could misread a
// normal 4%-of-a-point move as "down 20%." Switched to a spelled-out
// slash fraction ("20 3/4¢") instead of a single glyph — same pit
// convention the comment above already asks for, unambiguous at any
// size because every character in it is an ordinary digit or slash.
function fmtCentsDiff(d){
  return AG.px.move(d, {style: 'slash'});
}
function fmtChange(close, open, grain, netChg, pctChg, tick) {
  var c = parseFloat(close), o = parseFloat(open);
  if (isNaN(c) || isNaN(o)) return {text:'--', cls:'nc'};
  var diff  = netChg !== undefined && netChg !== null ? parseFloat(netChg) : (c - o);
  var pct   = pctChg !== undefined && pctChg !== null ? parseFloat(pctChg) : (o !== 0 ? (diff/o)*100 : 0);
  var dir   = diff > 0 ? 'up' : diff < 0 ? 'dn' : 'nc';
  var arrow = diff > 0 ? '\u25B2' : diff < 0 ? '\u25BC' : '';
  var sign  = diff > 0 ? '+' : diff < 0 ? '\u2212' : '';
  var mv    = grain ? fmtCentsDiff(diff) : tick ? tickNum(Math.abs(diff), tick) : Math.abs(diff).toFixed(2);
  // one decimal on the homepage cards and the ticker: they are narrow, and a
  // second decimal pushed the corn card's line out of its column at 390px
  return {text: (arrow ? arrow + ' ' : '') + sign + mv + ' (' + AG.px.pct(pct, {dp: 1}) + ')', cls: dir};
}

function fmtTickerChange(close, open, grain, netChg, pctChg, prefix, tick) {
  var c = parseFloat(close), o = parseFloat(open);
  if (isNaN(c) || isNaN(o)) return {text:'--', cls:'nc'};
  var diff  = netChg !== undefined && netChg !== null ? parseFloat(netChg) : (c - o);
  var pct   = pctChg !== undefined && pctChg !== null ? parseFloat(pctChg) : (o !== 0 ? (diff/o)*100 : 0);
  var dir   = diff > 0 ? 'up' : diff < 0 ? 'dn' : 'nc';
  if (diff === 0) return {text: 'unch', cls: 'nc'};
  var arrow = diff > 0 ? '\u25B2' : '\u25BC';
  var sgn   = diff > 0 ? '+' : '\u2212';      // a true minus, as fmtChange uses
  // the board prints '+$3.83' for cattle; the ticker dropped the $ (prefix)
  var mv    = grain ? fmtCentsDiff(diff) : (prefix || '') + (tick ? tickNum(Math.abs(diff), tick) : Math.abs(diff).toFixed(2));
  return {text: arrow + ' ' + sgn + mv + ' \u00b7 ' + AG.px.pct(pct, {dp: 1}), cls: dir};
}

function fmtTickerPrice(val, grain, dec, prefix, comma, tick) {
  var p = parseFloat(val);
  if (isNaN(p)) return '--';
  if (tick) return (prefix || '') + tickNum(p, tick);
  if (grain) return AG.px.price(p, {style: 'slash'});
  var d = dec != null ? dec : 2;
  var str = p.toFixed(d);
  if (comma) str = Number(str).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
  if (prefix) str = prefix + str;
  return str;
}

function updatePriceEl(id, txt, cls) {
  var el = document.getElementById(id);
  if (!el) return;
  el.textContent = txt;
  if (cls) el.className = el.className.replace(/\b(up|dn|nc)\b/g,'').trim() + ' ' + cls;
}

function update52WeekRange(priceElId, price, wk52Lo, wk52Hi, isGrain, prefix) {
  if (!priceElId) return;
  var priceEl = document.getElementById(priceElId);
  if (!priceEl) return;
  var card = priceEl.closest ? priceEl.closest('.pc') : null;
  if (!card) return;
  var fill   = card.querySelector('.pc-range-fill');
  var dot    = card.querySelector('.pc-range-dot');
  var labels = card.querySelectorAll('.pc-range-labels span');
  if (!fill || labels.length < 3) return;
  var lo = parseFloat(wk52Lo), hi = parseFloat(wk52Hi);
  if (isNaN(lo) || isNaN(hi) || hi <= lo) return;
  var pfx = prefix || '';

  /* THE LOW ROUNDS DOWN AND THE HIGH ROUNDS UP.
     These two labels are the bottom and the top of the range that actually
     traded, and rounding them to the nearest moves them inside it. Corn's
     December low is 425.75 cents; .toFixed(2) printed $4.26, which is above
     a low that really happened. Class III milk printed a $15 low against
     $14.53 and feeders $300 against $299.52 before the same rule was applied
     in index.html -- where it was then overwritten by this function, because
     this one runs second. Rounding outward means the printed range always
     contains the real one. */
  function snapLo(v, d) { var f = Math.pow(10, d); return Math.floor(v * f) / f; }
  function snapHi(v, d) { var f = Math.pow(10, d); return Math.ceil(v * f) / f; }
  function fixed(v, d) { return v.toFixed(d); }
  function grouped(v, d) {
    return Number(v.toFixed(d)).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
  }
  if (isGrain) {
    // to the quarter cent, low down and high up (components/util.js)
    var gr = AG.px.range(lo, hi, {style: 'slash'});
    labels[0].textContent = gr.lo;
    labels[2].textContent = gr.hi;
  } else if (hi >= 10000) {
    labels[0].textContent = pfx + grouped(snapLo(lo, 0), 0);
    labels[2].textContent = pfx + grouped(snapHi(hi, 0), 0);
  } else if (hi >= 100) {
    labels[0].textContent = pfx + fixed(snapLo(lo, 2), 2);
    labels[2].textContent = pfx + fixed(snapHi(hi, 2), 2);
  } else {
    labels[0].textContent = pfx + (lo < 1 ? fixed(snapLo(lo, 4), 4) : fixed(snapLo(lo, 2), 2));
    labels[2].textContent = pfx + (hi < 1 ? fixed(snapHi(hi, 4), 4) : fixed(snapHi(hi, 2), 2));
  }
  var pct = Math.min(100, Math.max(0, ((price - lo) / (hi - lo)) * 100));
  fill.style.width = pct + '%';
  if (dot) dot.style.left = pct + '%';
}

/* 2026-11-02: fetch_prices.energy_roll_guard marks a quote whose day change
   crosses contracts near expiry (Oct 26-29 natural gas printed +13.9% to
   +16.0%, a Dec trade over a Nov close) with move_withheld and roll. The
   price stays; the change, arrow, color and percent go, the same words the
   futures and markets pages print for a roll. */
var ROLL_CHG = {text: 'contract roll', cls: 'nc'};
function moveWithheld(q) { return !!(q && (q.move_withheld || q.roll)); }
function applyPriceResult(key, q, close, open, netChg, pctChg) {
  var meta = PRICE_MAP[key];
  if (!meta) return;
  var held = moveWithheld(q);
  var tk = meta.tick && key;   /* livestock: the key picks the form (cattle half cent, hogs to the tick) */
  var priceTxt = fmtPrice(close, meta.dec, meta.grain, meta.suffix, meta.prefix, meta.comma, tk);
  var chgObj   = held ? ROLL_CHG : fmtChange(close, open, meta.grain, netChg, pctChg, tk);
  if (meta.priceEl) updatePriceEl(meta.priceEl, priceTxt);
  if (meta.chgEl)   updatePriceEl(meta.chgEl, chgObj.text, chgObj.cls);

  var prevElId = '';
  if (meta.priceEl) {
    if (meta.priceEl.indexOf('pcp-') === 0) {
      prevElId = 'pcprev-' + meta.priceEl.slice(4);
    } else if (meta.priceEl.indexOf('pc-') === 0) {
      prevElId = 'pcprev-' + meta.priceEl.slice(3);
    }
  }
  var prevEl = (prevElId && prevElId !== meta.priceEl) ? document.getElementById(prevElId) : null;
  /* a withheld move's previous close is another contract's: not printed beside this price */
  if (prevEl && held) prevEl.textContent = '';
  else if (prevEl && open != null) {
    var prevTxt = fmtPrice(open, meta.dec, meta.grain, meta.suffix, meta.prefix, meta.comma, tk);
    prevEl.textContent = 'prev: ' + prevTxt + ' ' + (q && q.ticker ? q.ticker : '');
  }
  /* 2026-10-20: a grain card shows the overnight electronic trade when
     the file has one, beside the settle (components/price-local.js overnight). */
  if (meta.grain && meta.priceEl && q && window.AgPxStamp && AgPxStamp.overnightHtml) {
    var __ope = document.getElementById(meta.priceEl), __oc = (__ope && __ope.closest) ? __ope.closest('.pc') : null;
    if (__oc) {
      var __oh = AgPxStamp.overnightHtml(q, function(v) { return AG.px.price(v, {style: 'slash'}); },
        function(n) { return AG.px.move(n, {style: 'slash', sign: true}); }, null, {short: true});
      var __oe = __oc.querySelector('.pc-ovn');
      if (!__oe && __oh) {
        __oe = document.createElement('div'); __oe.className = 'pc-ovn';
        var __ce = meta.chgEl ? document.getElementById(meta.chgEl) : null, __cw = __ce && __ce.closest ? __ce.closest('.pc-change') || __ce : null;
        if (__cw && __cw.parentNode) __cw.parentNode.insertBefore(__oe, __cw.nextSibling); else __oc.appendChild(__oe);
      }
      if (__oe) { __oe.innerHTML = __oh; __oe.hidden = !__oh; }
    }
  }
  if (meta.priceEl && q) {
    var wk52Hi = q.wk52_hi, wk52Lo = q.wk52_lo;
    if (wk52Hi != null && wk52Lo != null) {
      update52WeekRange(meta.priceEl, parseFloat(close), wk52Lo, wk52Hi, meta.grain, meta.prefix);
    }
  }
  var tickerPriceTxt = fmtTickerPrice(close, meta.grain, meta.dec, meta.prefix, meta.comma, tk);
  var tickerChgObj = held ? ROLL_CHG : fmtTickerChange(close, open, meta.grain, netChg, pctChg, meta.prefix, tk);
  document.querySelectorAll('[data-sym="' + key + '"]').forEach(function(el) {
    var pe = el.querySelector('.t-price');
    var ce = el.querySelector('.t-chg');
    if (pe) pe.textContent = tickerPriceTxt;
    if (ce) { ce.textContent = tickerChgObj.text; ce.className = 't-chg ' + tickerChgObj.cls; }
  });
  // per-contract staleness: dim card + ticker item when this quote is held (fetch_prices v3.2)
  var __stale = !!(q && q.stale);
  if (meta.priceEl) {
    var __pe = document.getElementById(meta.priceEl);
    var __card = (__pe && __pe.closest) ? __pe.closest('.pc') : null;
    if (__card) {
      __card.classList.toggle('stale-tile', __stale);
      if (__stale) __card.title = 'Last known value: did not refresh this cycle';
      else __card.removeAttribute('title');
    }
  }
  document.querySelectorAll('[data-sym="' + key + '"]').forEach(function(el) {
    el.classList.toggle('stale-tile', __stale);
    if (__stale) el.title = 'Last known value: did not refresh this cycle';
    else el.removeAttribute('title');
  });
  rebuildTickerLoop();
}

// ─────────────────────────────────────────────────────────────────
// PRIMARY PRICE SOURCE — data/prices.json
// ─────────────────────────────────────────────────────────────────
/* A file the page's other scripts also read comes through AG.json (util.js),
   which makes one request per file for the page. A page still on an older
   util.js has no AG.json and fetches as before. */
function pageJSON(u) {
  if (window.AG && typeof window.AG.json === 'function') return window.AG.json(u);
  return fetch(u, { cache: 'no-store' }).then(function(r) {
    if (!r.ok) throw new Error(u + ' ' + r.status);
    return r.json();
  });
}
/* The first read shares the page's request; the five-minute poll and a
   retry ask the server again. */
var _pricesFirst = true;
function fetchAllPrices() {
  var first = _pricesFirst;
  _pricesFirst = false;
  (first ? pageJSON('/data/prices.json') : fetch('/data/prices.json', { cache: 'no-store' })
    .then(function(r) {
      if (!r.ok) throw new Error('prices.json ' + r.status);
      return r.json();
    }))
    .then(function(data) {
      var quotes = data.quotes || {};
      /* chaos-1 (2026-10-17): contracts that expired since the file was
         written roll off (components/price-local.js roll, where loaded). */
      if (window.AgPxStamp && AgPxStamp.roll) data.quotes = quotes = AgPxStamp.roll(quotes);
      /* True front month. The continuous Yahoo series (ZC=F, ZS=F, LE=F) tracks
         the MOST-ACTIVE contract, not the nearby one — on the homepage that
         printed Dec corn under a "Front Month" label (22.75c off September) and
         October cattle under Live Cattle (~$6.35/cwt, about $89 a head).
         markets.html and the three grain pages were migrated to the -nearby
         alias on 2026-07-30; the homepage never was. Swap here so every
         consumer of `quotes.<crop>` on this page gets the real front month,
         and record the contract so labels can name it. */
      window.AGSIST_NEARBY = window.AGSIST_NEARBY || {};
      /* Nov 12: every market with a front-month alias, not the four grains and
         cattle only. KC wheat's continuous series (KE=F) traded Mar '27 at
         $6.29 1/2 on Nov 12 with a change of -10c against Dec '26's settle,
         while Dec '26 itself was $6.19, down 20 1/2c; oats, meal and soy oil
         roll the same way before their front month expires. */
      nearbySwap(quotes, data.nearby, window.AGSIST_NEARBY);
      // Name the contract on the card instead of the generic "Front Month",
      // so a reader can see WHICH month the number belongs to.
      [['corn','pcp-corn-near'],['beans','pcp-bean-near'],
       ['wheat','pcp-wheat'],['cattle','pcp-cattle']].forEach(function(pair) {
        var lbl = window.AGSIST_NEARBY && window.AGSIST_NEARBY[pair[0]];
        var el = document.getElementById(pair[1]);
        var card = el && el.closest ? el.closest('.pc') : null;
        var chip = card ? card.querySelector('.pc-contract') : null;
        if (chip) chip.textContent = lbl ? (lbl + ' \u00b7 nearby') : 'most-active';
      });
      Object.keys(quotes).forEach(function(key) {
        var q = quotes[key];
        if (!q || q.close === null || q.close === undefined) return;
        applyPriceResult(key, q, q.close, q.open, q.netChange, q.pctChange);
      });
      tickerReady();
    })
    .catch(function(e) { console.warn('prices.json fetch failed:', e); tickerReady(true); });
}

// ─────────────────────────────────────────────────────────────────
// TICKER
// ─────────────────────────────────────────────────────────────────
/* THE TICKER ROW SHOWS WHOLE (Nov 24, 2026). Its prices land after the first paint, and each one widens its item, so
   the row slid 270 px at 1280 when they came (0.008 to 0.011 of layout shift on the home page and /index1). The page
   holds the row unseen (.prices-strip without .t-ready, a style beside the strip, 5 s at most by CSS alone) and this
   shows it in the same task that writes the last price, so it never moves on screen. A page script that rewrites
   the row after the prices (home.js) sets window.__tickerHold before this runs and calls tickerReady when done.
   force: the price file did not come; show the row as it is. */
function tickerReady(force) {
  var s = document.querySelector('.prices-strip');
  if (!s || s.classList.contains('t-ready')) return;
  if (!force && window.__tickerHold) return;
  s.classList.add('t-ready');
}
window.tickerReady = tickerReady;

var _tickerRebuildTimer = null;
function rebuildTickerLoop() {
  if (_tickerRebuildTimer) clearTimeout(_tickerRebuildTimer);
  _tickerRebuildTimer = setTimeout(function() {
    var single = document.getElementById('ticker-items-single');
    var track  = document.getElementById('ticker-track');
    if (!single || !track) return;
    var old = document.getElementById('ticker-items-clone');
    if (old) old.remove();
    var c = single.cloneNode(true);
    c.id = 'ticker-items-clone';
    c.setAttribute('aria-hidden', 'true');
    c.inert = true;
    Array.prototype.forEach.call(c.querySelectorAll('a'), function(a){ a.tabIndex = -1; });
    track.appendChild(c);
    track.style.animation = 'none';
    track.offsetHeight;
    track.style.animation = '';
    var w = single.scrollWidth || single.offsetWidth;
    if (w > 200) {
      track.style.animationDuration = Math.max(20, Math.round(w / 20)) + 's';
    }
  }, 120);
}

// ─────────────────────────────────────────────────────────────────
// PREDICTION MARKETS v2
// ─────────────────────────────────────────────────────────────────

var MARKET_CATEGORIES = {
  'Commodities':       { icon: '', order: 1 },
  'Trade & Policy':    { icon: '', order: 2 },
  'Energy & Inputs':   { icon: '', order: 3 },
  'Weather & Climate': { icon: '', order: 4 },
  'Economy & Markets': { icon: '', order: 5 },
  'Infrastructure':    { icon: '', order: 6 },
  'Other':             { icon: '', order: 7 }
};

var RELEVANCE_TIERS = {
  100: { label: 'Direct Ag',      color: 'var(--green)', bg: 'rgba(62,207,110,.10)',  border: 'rgba(62,207,110,.25)' },
  70:  { label: 'Trade & Energy', color: 'var(--gold)',  bg: 'rgba(230,176,66,.10)',  border: 'rgba(230,176,66,.25)' },
  40:  { label: 'Macro Impact',   color: 'var(--blue)',  bg: 'rgba(91,163,224,.10)',  border: 'rgba(91,163,224,.25)' }
};

function getRelevanceTier(score) {
  if (score >= 100) return RELEVANCE_TIERS[100];
  if (score >= 70)  return RELEVANCE_TIERS[70];
  return RELEVANCE_TIERS[40];
}

function fetchKalshiMarkets() {
  var container = document.getElementById('kalshi-grid');
  var loading   = document.getElementById('kalshi-loading');
  if (!container) return;

  pageJSON('/data/markets.json')
    .then(function(data) {
      if (loading) loading.style.display = 'none';
      container.innerHTML = '';

      var markets = data.markets || [];
      var isV2    = data.version >= 2;

      if (!markets.length) {
        container.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:2rem 1rem">'
          + ''
          + '<div style="font-size:.88rem;font-weight:600;color:var(--text);margin-bottom:.35rem">No active prediction markets right now</div>'
          + '<div style="font-size:.78rem;color:var(--text-muted);line-height:1.5;max-width:32rem;margin:0 auto">'
          + 'Kalshi and Polymarket are checked once a day for markets on tariffs, weather, trade, energy and USDA reports.</div>'
          + '<div style="margin-top:.75rem;font-size:.78rem">'
          + '<a href="https://kalshi.com/markets" target="_blank" rel="noopener" style="color:var(--gold)">Browse Kalshi \u2192</a>'
          + '<span style="color:var(--text-muted);margin:0 .5rem">\u00B7</span>'
          + 'Browse Polymarket \u2192</div></div>';
        return;
      }

      if (isV2 && data.categories) {
        var catKeys = Object.keys(data.categories).sort(function(a, b) {
          return ((MARKET_CATEGORIES[a] || {}).order || 99) - ((MARKET_CATEGORIES[b] || {}).order || 99);
        });

        catKeys.forEach(function(catName) {
          var catMarkets = data.categories[catName];
          if (!catMarkets || !catMarkets.length) return;
          var catMeta = MARKET_CATEGORIES[catName] || { icon: '', order: 99 };

          var header = document.createElement('div');
          header.style.cssText = 'grid-column:1/-1;display:flex;align-items:center;gap:.45rem;'
            + 'padding:.65rem 0 .2rem;border-bottom:1px solid var(--border);margin-bottom:.2rem';
          header.innerHTML = '<span style="font-size:.9rem">' + catMeta.icon + '</span>'
            + '<span style="font-size:.72rem;font-weight:700;letter-spacing:.08em;'
            + 'text-transform:uppercase;color:var(--text-muted)">' + catName + '</span>'
            + '<span style="font-size:.6rem;color:var(--text-muted);margin-left:auto">'
            + catMarkets.length + ' market' + (catMarkets.length !== 1 ? 's' : '') + '</span>';
          container.appendChild(header);

          catMarkets.forEach(function(m) {
            container.appendChild(buildMarketCard(m, true));
          });
        });
      } else {
        markets.forEach(function(m) {
          container.appendChild(buildMarketCard(m, false));
        });
      }

      var footerParts = [];
      if (data.total_found) footerParts.push(data.total_found + ' markets scanned');
      if (data.tier_breakdown) {
        var tb = data.tier_breakdown;
        var bits = [];
        if (tb.direct_ag)     bits.push(tb.direct_ag + ' direct ag');
        if (tb.trade_energy)  bits.push(tb.trade_energy + ' trade/energy');
        if (tb.macro_weather) bits.push(tb.macro_weather + ' macro/weather');
        if (bits.length) footerParts.push(bits.join(', '));
      }
      if (data.fetched) {
        var mins = Math.round((Date.now() - new Date(data.fetched).getTime()) / 60000);
        var ageStr = mins < 2 ? 'Just updated' : mins < 60 ? mins + 'min ago' : mins < 2880 ? Math.round(mins / 60) + 'h ago' : Math.round(mins / 1440) + 'd ago';
        footerParts.push(ageStr);
      }

      var footer = document.createElement('div');
      footer.style.cssText = 'grid-column:1/-1;font-size:.62rem;color:var(--text-muted);'
        + 'text-align:center;padding:.5rem 0 .15rem;border-top:1px solid var(--border);'
        + 'margin-top:.25rem;line-height:1.6';
      footer.innerHTML = footerParts.join(' \u00B7 ');
      container.appendChild(footer);
    })
    .catch(function() {
      if (loading) {
        loading.innerHTML = ''
          + 'The prediction markets did not load. '
          + '<a href="https://kalshi.com/markets" target="_blank" rel="noopener" style="color:var(--gold)">Kalshi \u2192</a> \u00B7 '
          + 'Polymarket \u2192';
      }
    });
}

function buildMarketCard(m, showExtras) {
  var yes   = m.yes || 50;
  var title = (m.title || '').length > 100 ? m.title.slice(0, 97) + '\u2026' : (m.title || 'Market');

  var color, bgAlpha, borderC;
  if (yes >= 65)      { color = 'var(--green)'; bgAlpha = 'rgba(62,207,110,.05)';  borderC = 'rgba(62,207,110,.18)'; }
  else if (yes <= 35) { color = 'var(--red)';   bgAlpha = 'rgba(240,96,96,.05)';   borderC = 'rgba(240,96,96,.18)';  }
  else                { color = 'var(--gold)';  bgAlpha = 'rgba(230,176,66,.05)';  borderC = 'rgba(230,176,66,.18)'; }

  var platColor = m.platform === 'Kalshi' ? '#00b2ff' : '#9b59b6';
  var platLabel = m.platform || 'Market';

  var vol = m.volume_24h || 0;
  var volStr = vol >= 1e6  ? '$' + (vol / 1e6).toFixed(1) + 'M vol'
             : vol >= 1e3  ? '$' + (vol / 1e3).toFixed(0) + 'k vol'
             : vol > 0     ? '$' + Math.round(vol) + ' vol' : '';

  var tierHTML = '';
  if (showExtras && m.relevance) {
    var tier = getRelevanceTier(m.relevance);
    tierHTML = '<span style="font-size:.55rem;font-weight:700;letter-spacing:0;'
      + 'text-transform:none;color:' + tier.color + ';background:' + tier.bg
      + ';border:1px solid ' + tier.border + ';border-radius:3px;padding:.08rem .3rem;'
      + 'white-space:nowrap">' + tier.label + '</span>';
  }

  var whyHTML = '';
  if (showExtras && m.why_it_matters) {
    var whyText = m.why_it_matters.length > 150 ? m.why_it_matters.slice(0, 147) + '\u2026' : m.why_it_matters;
    whyHTML = '<div style="font-size:.7rem;line-height:1.55;color:var(--text-dim);'
      + 'padding:.45rem .55rem;background:var(--surface2);border-radius:var(--r-md);'
      + 'border:1px solid var(--border);margin-top:.1rem">'
      + '<span style="font-weight:700;color:var(--text-muted);font-size:.58rem;'
      + 'letter-spacing:0;text-transform:none;display:block;margin-bottom:.2rem">'
      + 'For farmers</span>' + whyText + '</div>';
  }

  var div = document.createElement('div');
  div.className = 'market-card';
  div.style.cssText = 'background:' + bgAlpha + ';border:1px solid ' + borderC
    + ';border-radius:var(--r-lg);padding:.8rem;display:flex;flex-direction:column;'
    + 'gap:.4rem;cursor:pointer;transition:border-color .15s,transform .1s';

  div.onmouseenter = function() { div.style.borderColor = color; div.style.transform = 'translateY(-1px)'; };
  div.onmouseleave = function() { div.style.borderColor = borderC; div.style.transform = 'none'; };
  div.onclick = function() { window.open(m.url, '_blank', 'noopener'); };

  div.innerHTML =
    '<div style="display:flex;align-items:center;gap:.35rem;flex-wrap:wrap">'
      + '<span style="font-size:.57rem;font-weight:700;letter-spacing:.08em;color:' + platColor
        + ';text-transform:uppercase;background:' + platColor + '12;border:1px solid '
        + platColor + '30;border-radius:4px;padding:.08rem .35rem">' + platLabel + '</span>'
      + tierHTML
      + '<span style="font-size:.6rem;color:var(--text-muted);margin-left:auto;white-space:nowrap">'
        + (m.time_left || '') + '</span>'
    + '</div>'
    + '<div style="font-size:.78rem;font-weight:600;color:var(--text);line-height:1.4">' + title + '</div>'
    + '<div>'
      + '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:.25rem">'
        + '<span style="font-size:1.5rem;font-weight:700;color:' + color
          + ';font-family:Inter,system-ui,sans-serif;line-height:1">' + yes + '%</span>'
        + '<span style="font-size:.68rem;color:var(--text-muted)">YES probability</span>'
      + '</div>'
      + '<div style="height:5px;background:var(--border);border-radius:3px;overflow:hidden">'
        + '<div style="height:100%;width:' + yes + '%;background:' + color
          + ';border-radius:3px;transition:width .4s ease"></div>'
      + '</div>'
    + '</div>'
    + whyHTML
    + '<div style="display:flex;justify-content:space-between;align-items:center;'
      + 'padding-top:.35rem;border-top:1px solid var(--border);margin-top:.1rem">'
      + '<span style="font-size:.66rem;color:var(--text-muted)">NO: '
        + (m.no || (100 - yes)) + '%' + (volStr ? ' \u00B7 ' + volStr : '') + '</span>'
      + '<span style="font-size:.64rem;color:var(--text-muted);white-space:nowrap">Polymarket</span>'
    + '</div>';

  return div;
}

// ─────────────────────────────────────────────────────────────────
// DAILY BRIEFING — v3 schema
// ─────────────────────────────────────────────────────────────────
function loadDailyBriefing() {
  pageJSON('/data/daily.json')
    .then(function(d) {
      if (typeof window.hydrateDaily === 'function') {
        window.hydrateDaily(d);
        return;
      }

      var el;
      el = document.getElementById('daily-headline');    if (el && d.headline)    el.textContent = d.headline;
      el = document.getElementById('daily-subheadline'); if (el && d.subheadline) el.textContent = d.subheadline;
      el = document.getElementById('daily-lead');        if (el && d.lead)        el.textContent = d.lead;
      el = document.getElementById('daily-date');        if (el && d.date)        el.textContent = d.date;
      el = document.getElementById('daily-teaser-text'); if (el && d.teaser)      el.textContent = d.teaser;
      el = document.getElementById('daily-teaser-date'); if (el && d.date)        el.textContent = 'AGSIST Daily \u00b7 ' + d.date;

      if (d.one_number) {
        el = document.getElementById('daily-number-value');   if (el) el.textContent = d.one_number.value;
        el = document.getElementById('daily-number-unit');    if (el) el.textContent = d.one_number.unit;
        el = document.getElementById('daily-number-context'); if (el) el.textContent = d.one_number.context;
      }

      var moodEl = document.getElementById('daily-mood');
      if (moodEl && d.meta && d.meta.market_mood) {
        var mood = d.meta.market_mood;
        var moodColors = {
          bullish:  { color: 'var(--green)', bg: 'rgba(58,139,60,.08)',  border: 'rgba(58,139,60,.22)' },
          bearish:  { color: 'var(--red)',   bg: 'rgba(184,76,42,.08)', border: 'rgba(184,76,42,.22)' },
          mixed:    { color: 'var(--gold)',  bg: 'rgba(218,165,32,.08)',border: 'rgba(218,165,32,.22)' },
          cautious: { color: 'var(--blue)',  bg: 'rgba(74,143,186,.08)',border: 'rgba(74,143,186,.22)' },
          volatile: { color: 'var(--orange)',bg: 'rgba(200,122,40,.08)',border: 'rgba(200,122,40,.22)' }
        };
        var mc = moodColors[mood] || moodColors.mixed;
        var moodIcons = { bullish:'\u25B2', bearish:'\u25BC', mixed:'\u2194', cautious:'', volatile:'~' };
        moodEl.textContent = (moodIcons[mood] || '\u2194') + ' ' + mood.charAt(0).toUpperCase() + mood.slice(1);
        moodEl.style.color = mc.color;
        moodEl.style.background = mc.bg;
        moodEl.style.border = '1px solid ' + mc.border;
        moodEl.style.display = 'inline-flex';
      }

      var surpriseBanner = document.getElementById('daily-surprise-banner');
      var surpriseCount = (d.meta && d.meta.overnight_surprises_count) || 0;
      /* a move the price run withheld (locked_changes[key].withheld, a contract roll) is never a surprise */
      var lc = d.locked_changes || {}, heldN = 0;
      var surprisesOk = (d.surprises || []).filter(function(s) {
        var w = s && s.key && lc[s.key] && lc[s.key].withheld;
        if (w) heldN++;
        return !w;
      });
      surpriseCount = Math.max(0, surpriseCount - heldN);
      if (surpriseBanner) {
        if (surpriseCount > 0) {
          var surpriseNames = [];
          if (surprisesOk.length) {
            surprisesOk.forEach(function(s) {
              var arrow = s.direction === 'up' ? '\u25B2' : '\u25BC';
              surpriseNames.push(s.commodity + ' ' + arrow + Math.abs(s.pct_change).toFixed(1) + '%');
            });
          }
          surpriseBanner.innerHTML = '<span class="surprise-text">'
            + '<strong>Overnight Surprise' + (surpriseCount > 1 ? 's' : '') + ':</strong> '
            + (surpriseNames.length ? surpriseNames.join(' \u00B7 ') : surpriseCount + ' unusual move' + (surpriseCount > 1 ? 's' : ''))
            + '</span>';
          surpriseBanner.style.display = 'flex';
        } else {
          surpriseBanner.style.display = 'none';
        }
      }

      var heatIdx = (d.meta && d.meta.heat_section != null) ? d.meta.heat_section : -1;

      if (d.sections && Array.isArray(d.sections)) {
        d.sections.forEach(function(sec, i) {
          var n = i + 1;
          el = document.getElementById('daily-section-' + n + '-title');
          if (el && sec.title) el.textContent = sec.title;
          el = document.getElementById('daily-section-' + n + '-icon');
          if (el && sec.icon) el.textContent = sec.icon;
          el = document.getElementById('daily-section-' + n + '-body');
          if (el && sec.body) el.innerHTML = sec.body;

          el = document.getElementById('daily-section-' + n + '-bottomline');
          var soWhat = sec.so_what || sec.bottom_line; // v5.1: so_what; bottom_line on old issues
          if (el && soWhat) { el.textContent = soWhat; el.style.display = 'block'; }

          el = document.getElementById('daily-section-' + n + '-conviction');
          if (el && sec.conviction_level) {
            var cvColors = {
              high:   { color: 'var(--green)', bg: 'rgba(58,139,60,.10)',  border: 'rgba(58,139,60,.25)' },
              medium: { color: 'var(--gold)',  bg: 'rgba(218,165,32,.10)', border: 'rgba(218,165,32,.25)' },
              low:    { color: 'var(--text-muted)', bg: 'var(--surface2)', border: 'var(--border)' }
            };
            var cv = cvColors[sec.conviction_level] || cvColors.medium;
            el.textContent = sec.conviction_level.toUpperCase() + ' CONVICTION';
            el.style.color = cv.color;
            el.style.background = cv.bg;
            el.style.border = '1px solid ' + cv.border;
            el.style.display = 'inline-block';
          }

          el = document.getElementById('daily-section-' + n + '-action');
          if (el && sec.farmer_action) { el.textContent = sec.farmer_action; el.style.display = 'block'; }

          var secEl = document.getElementById('daily-sec-' + n);
          if (secEl) {
            if (sec.overnight_surprise) secEl.classList.add('daily-sec--surprise');
            if (i === heatIdx) secEl.classList.add('daily-sec--heat');
          }
        });
      }

      if (d.the_more_you_know) {
        el = document.getElementById('daily-tmyk-title'); if (el && d.the_more_you_know.title) el.textContent = d.the_more_you_know.title;
        el = document.getElementById('daily-tmyk-body');  if (el && d.the_more_you_know.body)  el.textContent = d.the_more_you_know.body;
      }

      if (d.daily_quote) {
        el = document.getElementById('daily-quote-text');
        if (el && d.daily_quote.text) {
          var qt = d.daily_quote.text.replace(/^[\u201c""]|[\u201d""]$/g, '');
          el.textContent = '\u201c' + qt + '\u201d';
        }
        el = document.getElementById('daily-quote-attr');
        if (el && d.daily_quote.attribution) {
          var attr = d.daily_quote.attribution.replace(/^[\u2014\u2013-]\s*/, '');
          el.textContent = '' + attr;
        }
      }

      var wl = document.getElementById('daily-watch-list');
      if (wl && d.watch_list && d.watch_list.length) {
        wl.innerHTML = '';
        d.watch_list.forEach(function(item) {
          var li = document.createElement('li');
          li.className = 'watch-item';
          li.innerHTML = '<span class="watch-time">' + (item.time||'') + '</span><span class="watch-desc">' + (item.desc||'') + '</span>';
          wl.appendChild(li);
        });
      }

      el = document.getElementById('daily-source');  if (el) el.textContent = d.source_summary || d.source || 'USDA \u00B7 CME Group \u00B7 National Weather Service';
      el = document.getElementById('daily-loading'); if (el) el.style.display = 'none';
      el = document.getElementById('daily-content'); if (el) el.style.display = 'block';
    })
    .catch(function() {
      var loading = document.getElementById('daily-loading');
      var content = document.getElementById('daily-content');
      if (loading) loading.style.display = 'none';
      if (content) content.style.display = 'block';
    });
}

// ─────────────────────────────────────────────────────────────────
// BOOT
// ─────────────────────────────────────────────────────────────────
(function boot() {
  function init() {
    rebuildTickerLoop();
    fetchAllPrices();
    if (document.getElementById('dv3-headline') || document.getElementById('daily-headline')) loadDailyBriefing();

    var _kg = document.getElementById('kalshi-grid');
    if (_kg && _kg.getAttribute('data-markets-handled') !== 'true') {
      fetchKalshiMarkets();
    }

    // A page loaded ahead in the background (speculation rules) starts its
    // five-minute poll only once it is shown, and re-reads prices on show if
    // it sat unseen for more than a minute.
    function startPricePoll() {
      setInterval(function() {
        fetchAllPrices();
        }, 5 * 60 * 1000);
    }
    if (document.prerendering) {
      var _preAt = Date.now();
      document.addEventListener('prerenderingchange', function() {
        if (Date.now() - _preAt > 60 * 1000) fetchAllPrices();
        startPricePoll();
      }, { once: true });
    } else {
      startPricePoll();
    }

    // 2026-10-19: never ask for the location on load. A saved place,
    // of any age, renders at once; with none, nothing is asked until the
    // reader taps "Use my location" or types a ZIP.
    setTimeout(function() {
      var p = null;
      try { p = JSON.parse(localStorage.getItem('agsist-wx-loc') || 'null'); } catch(e) { p = null; }
      if (!p || typeof p !== 'object') return;
      var zip = /^\d{5}$/.test(String(p.zip || '')) ? String(p.zip) : '';
      if (p.lat && p.lon) {
        // v17 FIX (a): with a saved ZIP, bids load at once, before any
        // network call; propagateLocation is guarded so they load once.
        if (zip) {
          _loadBidsOnce(p.lat, p.lon, p.label || '', zip);
          window.AGSIST_GEO = {
            lat: p.lat, lng: p.lon,
            city: '', state: p.state || '', zip: zip, county: p.county || ''
          };
          if (!window.AGSIST_STATE || typeof window.AGSIST_STATE !== 'object') window.AGSIST_STATE = {};
          window.AGSIST_STATE.weather = {
            lat: p.lat, lon: p.lon,
            city: '', state: p.state || '', county: p.county || '', zip: zip
          };
          var bidsGeoTxt = document.getElementById('bids-geo-txt');
          if (bidsGeoTxt && p.label) bidsGeoTxt.textContent = '' + p.label;
        }
        fetchWeather(p.lat, p.lon, p.label);
      } else if (zip) {
        // A ZIP saved without coordinates: look it up, never the device.
        window.agsistSetZip(zip);
      }
    }, 400);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
