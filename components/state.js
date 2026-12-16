/**
 * AGSIST State Detection Module
 * ─────────────────────────────────────────────────────────────────────────────
 * Lightweight US state detection via browser geolocation + reverse geocoding.
 * Used by: fastfacts, cash-bids, usda-calendar, and any state-aware page.
 *
 * NOTE: Renamed from AGSIST_GEO → AGSIST_STATE (v2) to avoid namespace
 * collision with geo.js which also sets window.AGSIST_GEO as a plain
 * data object inside fetchWeather(). Update all callers accordingly.
 *
 * API:
 *   AGSIST_STATE.getState()              → 'WI' (from localStorage or default)
 *   AGSIST_STATE.setState(abbr)          → saves to localStorage, fires event
 *   AGSIST_STATE.detectLocation(ok, fail) → browser geo → state abbr callback
 *
 * Event:
 *   window.dispatchEvent(new CustomEvent('agsist-state-change', {detail: 'MN'}))
 */

window.AGSIST_STATE = (function () {
  'use strict';

  var DEFAULT_STATE = 'WI';
  var STORAGE_KEY   = 'agsist_state';

  function getState() {
    try { return localStorage.getItem(STORAGE_KEY) || DEFAULT_STATE; } catch (e) { return DEFAULT_STATE; }
  }

  function setState(abbr) {
    if (!abbr || abbr.length !== 2) return;
    abbr = abbr.toUpperCase();
    try { localStorage.setItem(STORAGE_KEY, abbr); } catch (e) {}
    window.dispatchEvent(new CustomEvent('agsist-state-change', { detail: abbr }));
  }

  // Lat/lng → US state abbreviation via reverse geocode
/* Dec 15: the map service gets the place to 3 decimals (about 110 m), never the exact spot (test/geo-round-dec14). */
function geoRound(v) { return (Math.round(Number(v) * 1000) / 1000).toFixed(3); }
  function latLngToState(lat, lng, cb) {
    var nominatimUrl = 'https://nominatim.openstreetmap.org/reverse?lat=' +
                       geoRound(lat) + '&lon=' + geoRound(lng) + '&format=json&zoom=5&addressdetails=1';
    fetch(nominatimUrl, { headers: { 'Accept-Language': 'en-US' } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var state = d && d.address && d.address.state;
        if (!state) { cb(DEFAULT_STATE); return; }
        var abbr = STATE_NAME_TO_ABBR[state] || DEFAULT_STATE;
        cb(abbr);
      })
      .catch(function () { cb(DEFAULT_STATE); });
  }

  function detectLocation(onSuccess, onFail) {
    if (!navigator.geolocation) { onFail && onFail(); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        latLngToState(pos.coords.latitude, pos.coords.longitude, function (abbr) {
          setState(abbr);
          onSuccess && onSuccess(abbr);
        });
      },
      function () { onFail && onFail(); },
      { timeout: 6000, maximumAge: 300000 }
    );
  }

  var STATE_NAME_TO_ABBR = {
    'Alabama':'AL','Alaska':'AK','Arizona':'AZ','Arkansas':'AR','California':'CA',
    'Colorado':'CO','Connecticut':'CT','Delaware':'DE','Florida':'FL','Georgia':'GA',
    'Hawaii':'HI','Idaho':'ID','Illinois':'IL','Indiana':'IN','Iowa':'IA',
    'Kansas':'KS','Kentucky':'KY','Louisiana':'LA','Maine':'ME','Maryland':'MD',
    'Massachusetts':'MA','Michigan':'MI','Minnesota':'MN','Mississippi':'MS',
    'Missouri':'MO','Montana':'MT','Nebraska':'NE','Nevada':'NV','New Hampshire':'NH',
    'New Jersey':'NJ','New Mexico':'NM','New York':'NY','North Carolina':'NC',
    'North Dakota':'ND','Ohio':'OH','Oklahoma':'OK','Oregon':'OR','Pennsylvania':'PA',
    'Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD','Tennessee':'TN',
    'Texas':'TX','Utah':'UT','Vermont':'VT','Virginia':'VA','Washington':'WA',
    'West Virginia':'WV','Wisconsin':'WI','Wyoming':'WY'
  };

  return { getState: getState, setState: setState, detectLocation: detectLocation };

})();
