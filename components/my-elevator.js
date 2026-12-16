/* components/my-elevator.js -- "Is today a good bid at my elevator?" on a town page (Dec 14, 2026).

   Each elevator card carries <div class="mye-t" data-mye="<8 hex>" data-mye-key data-mye-name data-mye-town
   data-mye-st> with a "Save as my elevator" button (scripts/build_cash_bid_pages.py mye_slot). A tap keeps the
   elevator in the phone's saved list, the same one My elevators on /cash-bids uses (components/cb-myelev.js:
   'agsist-my-elevators', {v:1, items:[{key, name, town, state}]}, at most 6). Nothing leaves the phone.

   For a saved elevator, under the button:
     1. per crop, today's basis against the elevator's own 6-month record: /data/my-elevator/<ST>.json
        (scripts/my_elevator.py), {e: {id: {crop: [basis, better, level, of, month, contract]}}}. Withheld (better
        null) under the file's `min` days: the count only. Nothing shown when the file is over MAX_AGE days old.
     2. the best posted bid within the reader's haul distance, from this page's own bid rows (<script id="skb-data">,
        the elevators on this page and within 40 miles, each with the moment it stops counting).
     3. "Tell me when it moves": the bell on its card on /cash-bids, the existing elevator alert.
   A save sends one analytics event (elevator_save). */
(function () {
  'use strict';
  var KEY = 'agsist-my-elevators', MAX = 6, HAUL_KEY = 'agsist-haul-mi', HAULS = [10, 25, 40], MAX_AGE = 4;
  var CROP = { corn: 'Corn', soybeans: 'Soybeans', wheat: 'Wheat' };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var FUT = { F: 0, G: 1, H: 2, J: 3, K: 4, M: 5, N: 6, Q: 7, U: 8, V: 9, X: 10, Z: 11 };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function read() {
    try {
      var d = JSON.parse(window.localStorage.getItem(KEY) || 'null');
      return d && d.v === 1 && Array.isArray(d.items) ? d.items.filter(function (i) { return i && typeof i.key === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function write(items) {
    try { window.localStorage.setItem(KEY, JSON.stringify({ v: 1, items: items.slice(0, MAX) })); return true; } catch (e) { return false; }
  }
  function has(k) { return read().some(function (i) { return i.key === k; }); }
  function haul() {
    try { var n = +window.localStorage.getItem(HAUL_KEY); return HAULS.indexOf(n) >= 0 ? n : 25; } catch (e) { return 25; }
  }
  function setHaul(n) { try { window.localStorage.setItem(HAUL_KEY, String(n)); } catch (e) {} }
  function ga(n, p) { try { if (typeof window.gtag === 'function') window.gtag('event', n, p || {}); } catch (e) {} }

  function todayCT() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function ageDays(day, today) {
    var a = Date.parse(day + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z');
    return isNaN(a) || isNaN(b) ? Infinity : Math.round((b - a) / 864e5);
  }
  function md(ds) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); return m ? MON[+m[2] - 1] + ' ' + (+m[3]) : ''; }
  function cents(c) { return c === 0 ? 'even' : (c < 0 ? '−' : '+') + Math.abs(c) + '¢'; }
  function monthWord(m) { var x = /^(\d{4})-(\d{2})$/.exec(m || ''); return x ? MON[+x[2] - 1] : ''; }
  /* ZCH27 -> Mar '27 */
  function contractWord(k) {
    var x = /^[A-Z]{2,3}([FGHJKMNQUVXZ])(\d{2})$/.exec(k || '');
    return x ? MON[FUT[x[1]]] + ' ’' + x[2] : '';
  }

  /* 1. the record lines */
  var files = {};
  function stateFile(st) {
    if (!files[st]) files[st] = fetch('/data/my-elevator/' + st + '.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return files[st];
  }
  function recordLines(doc, id, today) {
    if (!doc || !doc.e || !doc.day || ageDays(doc.day, today) > MAX_AGE) return [];
    var e = doc.e[id];
    if (!e) return [];
    var isToday = doc.day === today, out = [];
    ['corn', 'soybeans', 'wheat'].forEach(function (c) {
      var v = e[c];
      if (!Array.isArray(v) || typeof v[0] !== 'number' || typeof v[3] !== 'number') return;
      var mw = monthWord(v[4]), kw = contractWord(v[5]);
      var head = '<b>' + CROP[c] + (mw ? ', ' + mw + ' delivery' : '') + (kw ? ' vs ' + kw : '') + ':</b> ';
      if (typeof v[1] === 'number' && v[3] >= (doc.min || 60)) {
        out.push(head + (isToday ? 'today’s basis, ' : 'the ' + md(doc.day) + ' basis, ') + cents(v[0])
          + (isToday ? ', is' : ', was') + ' better than ' + v[1] + ' of ' + v[3] + ' posted days in its 6-month record'
          + (v[2] ? ', level with ' + v[2] : '') + '.');
      } else {
        out.push(head + 'basis ' + cents(v[0]) + '. Its record for this delivery has ' + v[3] + ' posted day'
          + (v[3] === 1 ? '' : 's') + ' so far. We compare from ' + (doc.min || 60) + '.');
      }
    });
    return out;
  }

  /* When a row was posted, as the cards say it (Central time): "posted 2:10 pm CT" today, "posted Fri 2:10 pm CT"
     within the week, "posted Dec 4" before that; '' when the time is missing. */
  function postedWords(iso, now) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    try {
      var day = function (x) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(x)); };
      var d = day(t), today = day(now), age = ageDays(d, today);
      var hm = new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }).replace(/\s?([AP])M$/, function (m, a) { return ' ' + a.toLowerCase() + 'm'; });
      if (age < 0) return '';
      if (age === 0) return 'posted ' + hm + ' CT';
      if (age <= 6) return 'posted ' + new Date(t).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Chicago' }) + ' ' + hm + ' CT';
      return 'posted ' + md(d);
    } catch (e) { return ''; }
  }

  /* 2. the best posted bid within the haul */
  function kitRows() {
    try { var el = document.getElementById('skb-data'); return el ? JSON.parse(el.textContent).rows || {} : {}; } catch (e) { return {}; }
  }
  function bestWithin(rows, mi, now) {
    var out = [];
    ['corn', 'soybeans'].forEach(function (c) {
      var best = null;
      (rows[c] || []).forEach(function (r) {
        var d = r.mi == null ? 0 : r.mi, until = Date.parse(r.u);
        if (typeof r.v !== 'number' || d > mi || !(until > now)) return;
        if (!best || r.v > best.v || (r.v === best.v && d < (best.mi || 0))) best = r;
      });
      if (best) out.push('Best posted ' + CROP[c].toLowerCase() + ' bid within ' + mi + ' mi: <b>' + esc(best.c) + '</b> at '
        + esc(best.n) + ', ' + esc(best.t) + (best.mi == null ? '' : ' (' + Math.round(best.mi) + ' mi)')
        + (best.dl ? ', ' + esc(best.dl) : '') + (postedWords(best.p, now) ? ', ' + postedWords(best.p, now) : '') + '.');
    });
    return out;
  }

  function draw(slot) {
    var k = slot.getAttribute('data-mye-key'), on = has(k), btn = slot.querySelector('.mye-sv');
    if (btn) {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.textContent = on ? 'Saved as my elevator' : 'Save as my elevator';
    }
    var box = slot.querySelector('.mye-out');
    if (!on) { if (box) box.parentNode.removeChild(box); return; }
    if (!box) { box = document.createElement('div'); box.className = 'mye-out'; slot.appendChild(box); }
    var st = slot.getAttribute('data-mye-st'), id = slot.getAttribute('data-mye'), mi = haul(), today = todayCT();
    stateFile(st).then(function (doc) {
      var lines = recordLines(doc, id, today), best = bestWithin(kitRows(), mi, Date.now());
      var sel = '<label class="mye-m">Haul distance <select class="mye-h" aria-label="Haul distance in miles">'
        + HAULS.map(function (n) { return '<option value="' + n + '"' + (n === mi ? ' selected' : '') + '>' + n + ' mi</option>'; }).join('')
        + '</select></label>';
      box.innerHTML = (lines.length ? lines.map(function (l) { return '<p class="mye-l">' + l + '</p>'; }).join('')
          : '<p class="mye-l">No record line for this elevator today.</p>')
        + (best.length ? best.map(function (l) { return '<p class="mye-l">' + l + '</p>'; }).join('') : '<p class="mye-l">No posted bid within ' + mi + ' mi on this page now.</p>')
        + '<p class="mye-m">' + sel + '</p>'
        + '<p class="mye-m">Tell me when it moves: tap the bell on <a href="/cash-bids?elev=' + encodeURIComponent(k) + '">its card</a>.</p>'
        + '<p class="mye-m">The record is this elevator’s own posted bids, read by AGSIST each weekday. Saved on this phone only.</p>';
    });
  }

  function toggle(slot) {
    var k = slot.getAttribute('data-mye-key'), items = read(), st = slot.querySelector('.mye-st');
    if (!st) { st = document.createElement('span'); st.className = 'mye-st'; st.setAttribute('role', 'status'); slot.insertBefore(st, slot.querySelector('.mye-out')); }
    st.textContent = '';
    if (items.some(function (i) { return i.key === k; })) {
      write(items.filter(function (i) { return i.key !== k; }));
    } else if (items.length >= MAX) {
      st.innerHTML = 'Your list holds ' + MAX + '. Remove one on <a href="/cash-bids">Cash bids</a> first.';
      return;
    } else {
      items.push({ key: k, name: slot.getAttribute('data-mye-name') || '', town: slot.getAttribute('data-mye-town') || '',
                   state: slot.getAttribute('data-mye-st') || '' });
      if (!write(items)) { st.textContent = 'This browser would not save it.'; return; }
      ga('elevator_save', { page: 'town' });
    }
    document.querySelectorAll('.mye-t').forEach(draw);
  }

  function boot() {
    document.querySelectorAll('.mye-t').forEach(draw);
    document.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('.mye-sv');
      if (b) toggle(b.closest('.mye-t'));
    });
    document.addEventListener('change', function (ev) {
      var s = ev.target;
      if (s && s.classList && s.classList.contains('mye-h')) { setHaul(+s.value); document.querySelectorAll('.mye-t').forEach(draw); }
    });
  }
  window.MyElevator = { recordLines: recordLines, bestWithin: bestWithin, postedWords: postedWords, contractWord: contractWord, cents: cents };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
