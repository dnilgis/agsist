/* The Today list's arithmetic (desk/today.html), kept apart so it can be tested
 * against a real dnilgis/bids index. scripts/morning_report.py does the same
 * sums in Python for the email's Today block; test/today-core.test.mjs checks
 * both against one fixture.
 *
 * Works in a browser (window.AgsistToday) and in node (module.exports). */
(function (root) {
  'use strict';

  var LIVE_H = 14;        // dnilgis/bids lib/freshness.mjs WITHDRAW_H
  var PASTED_H = 168;     // PASTED_WITHDRAW_H: a board the owner pasted by hand
  var STALE_H = 6;        // LATE_H: older than this and a blocked board needs a person

  var STATES = { IA: 'Iowa', IL: 'Illinois', IN: 'Indiana', KS: 'Kansas', MN: 'Minnesota', MO: 'Missouri', NE: 'Nebraska',
    ND: 'North Dakota', SD: 'South Dakota', WI: 'Wisconsin', OH: 'Ohio', MI: 'Michigan', KY: 'Kentucky', TN: 'Tennessee',
    OK: 'Oklahoma', TX: 'Texas', CO: 'Colorado', MT: 'Montana', AR: 'Arkansas', GA: 'Georgia', AL: 'Alabama', MS: 'Mississippi',
    LA: 'Louisiana', PA: 'Pennsylvania', NY: 'New York', ID: 'Idaho', WA: 'Washington', OR: 'Oregon', WY: 'Wyoming',
    NC: 'North Carolina', SC: 'South Carolina', VA: 'Virginia', MD: 'Maryland', DE: 'Delaware', NJ: 'New Jersey',
    CA: 'California', AZ: 'Arizona', NM: 'New Mexico', UT: 'Utah', NV: 'Nevada', FL: 'Florida', WV: 'West Virginia',
    ON: 'Ontario', MB: 'Manitoba', SK: 'Saskatchewan', AB: 'Alberta' };

  function t(iso) { var x = Date.parse(iso || ''); return isFinite(x) ? x : null; }
  function host(s) {
    var u = s.website || s.url || '';
    try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; }
  }
  function botCheck(s) { return /bot check|Cloudflare challenge/i.test(s.error || ''); }
  function refused(s) { return s.health === 'refused' && !s.emptyBoard; }

  /* FOUR READS A TRADING DAY (dnilgis/bids #63, Dec 21, 2026; lib/schedule.mjs). The commercial platforms are
     read at 08:35, 10:30, 12:30 and 13:25 Central on CBOT session days only, so a 13:25 read is 19 hours old at
     the next open and 67 on a Monday, with nothing wrong. Their line counts reads, not hours: the price stands
     while it is newer than the fourth most recent slot whose 50 minute read window has closed (less five
     minutes), and never goes sooner than the 14 hours every other board gets. scripts/bid_schedule.py is the
     same rule in Python. Session days: AgPxStamp.isTradingDay when the page has it, else weekdays less
     bids' CBOT_CLOSED (test/today-core.test.mjs pins it to scripts/contract_calendar.py). */
  var SCHEDULED = { 'agricharts': 1, 'agricharts-cashgrid': 1, 'agricharts-cashgrid-browser': 1, 'dtn-cs': 1, 'bushel': 1,
    'stonehedge': 1, 'graindesk': 1, 'cih': 1, 'qtmarket': 1, 'andersons': 1, 'bungeag': 1 };
  var SCHEDULE_FROM = Date.parse('2026-12-21T15:53:35Z');   // bids #63 merged: older indexes keep the 14 hour line
  var SLOTS = [[8, 35], [10, 30], [12, 30], [13, 25]], WINDOW_MIN = 50, SLOTS_BEFORE_WITHDRAWAL = 4;
  var CBOT_CLOSED = { '2026-11-26': 1, '2026-12-25': 1, '2027-01-01': 1, '2027-01-18': 1, '2027-02-15': 1, '2027-03-26': 1,
    '2027-05-31': 1, '2027-06-18': 1, '2027-07-05': 1, '2027-09-06': 1, '2027-11-25': 1, '2027-12-24': 1 };
  function sessionDay(ymd) {
    if (root && root.AgPxStamp && typeof root.AgPxStamp.isTradingDay === 'function') return !!root.AgPxStamp.isTradingDay(ymd);
    var w = new Date(ymd + 'T12:00:00Z').getUTCDay();
    return w !== 0 && w !== 6 && !CBOT_CLOSED[ymd];
  }
  /* The instant of a Central wall time on a Central date: the UTC offset is searched (5 or 6 hours). */
  function ctInstant(ymd, h, m) {
    var p = ymd.split('-').map(Number);
    for (var off = 5; off <= 6; off++) {
      var u = Date.UTC(p[0], p[1] - 1, p[2], h + off, m);
      var back = new Date(u).toLocaleString('en-US', { timeZone: 'America/Chicago', hour12: false, hour: '2-digit', minute: '2-digit' });
      if (back.replace(/^24/, '00') === (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m) return u;
    }
    return Date.UTC(p[0], p[1] - 1, p[2], h + 6, m);
  }
  function slotsBefore(now, n) {
    var out = [], ymd = ctDay(now);
    for (var i = 0; i < 40 && out.length < n; i++) {
      if (sessionDay(ymd)) for (var j = SLOTS.length - 1; j >= 0 && out.length < n; j--) {
        var u = ctInstant(ymd, SLOTS[j][0], SLOTS[j][1]);
        if (u <= now) out.push(u);
      }
      ymd = new Date(Date.parse(ymd + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    }
    return out;
  }
  function scheduled(s, now) { return now >= SCHEDULE_FROM && s.pasted !== true && SCHEDULED[s.platform] === 1; }

  /* A board with a price on the site right now: last good read inside its line. */
  function current(s, now) {
    var c = t(s.checkedAt);
    if (c == null || !(s.rows > 0)) return false;
    var line = s.pasted === true ? PASTED_H : LIVE_H;
    if ((now - c) / 36e5 < line) return true;
    if (!scheduled(s, now)) return false;
    var sl = slotsBefore(now - WINDOW_MIN * 6e4, SLOTS_BEFORE_WITHDRAWAL);
    return sl.length < SLOTS_BEFORE_WITHDRAWAL || c >= sl[SLOTS_BEFORE_WITHDRAWAL - 1] - 5 * 6e4;
  }

  function health(index, now) {
    var src = (index && index.sources) || [];
    var n = 0;
    src.forEach(function (s) { if (current(s, now)) n++; });
    return { current: n, total: src.length, pct: src.length ? Math.round(100 * n / src.length) : 0 };
  }

  /* Sites a person has to deal with by hand: a host where a board was blocked by
     a bot check or refused, and whose boards have had no good read for STALE_H.
     For a bot check the whole page is blocked, so every stale board on that host
     counts; for a refusal only the refused boards do. Biggest town count first. */
  function handPaste(index, now, readers) {
    var by = {};
    ((index && index.sources) || []).forEach(function (s) {
      var h = host(s); if (!h) return;
      (by[h] = by[h] || []).push(s);
    });
    var out = [];
    Object.keys(by).forEach(function (h) {
      var rows = by[h];
      var bot = rows.some(botCheck);
      var stale = function (s) { var c = t(s.checkedAt); return c == null || (now - c) / 36e5 >= STALE_H; };
      var hit = rows.filter(function (s) { return (bot || refused(s)) && stale(s); });
      var pasted = rows.filter(function (s) { return s.pasted === true; });
      if (!hit.length && !(pasted.length && bot)) return;
      var boards = hit.length ? hit : pasted;
      var towns = {}, states = {};
      boards.forEach(function (s) { towns[(s.location || '') + '|' + (s.usState || '')] = 1; states[s.usState || ''] = 1; });
      var last = null;
      boards.forEach(function (s) { var c = t(s.checkedAt); if (c != null && (last == null || c > last)) last = c; });
      var ops = {};
      rows.forEach(function (s) { if (s.operator) ops[s.operator] = (ops[s.operator] || 0) + 1; });
      var op = Object.keys(ops).sort(function (a, b) { return ops[b] - ops[a] || (a < b ? -1 : 1); })[0] || h;
      var reader = readers ? readers(h) : null;
      var why = bot ? 'bot check' : 'refused';
      var sample = (boards.filter(bot ? botCheck : refused)[0] || boards[0] || {}).error || '';
      var newestPaste = null;
      pasted.forEach(function (s) { var c = t(s.pastedAt || s.checkedAt); if (c != null && (newestPaste == null || c > newestPaste)) newestPaste = c; });
      out.push({ host: h, operator: op, why: why, reason: sample.replace(/\s+/g, ' ').slice(0, 140),
        boards: boards.length, towns: Object.keys(towns).length, states: Object.keys(states).filter(Boolean).sort(),
        lastGood: last == null ? null : new Date(last).toISOString(),
        pastedAt: newestPaste == null ? null : new Date(newestPaste).toISOString(),
        site: reader, platform: rows[0].platform || '', page: (rows[0].website || rows[0].url || '') });
    });
    out.sort(function (a, b) { return b.towns - a.towns || b.boards - a.boards || (a.host < b.host ? -1 : 1); });
    return out;
  }

  /* "59 Iowa towns" / "16 towns in Minnesota and Iowa" / "1 town" */
  function townsText(p) {
    var n = p.towns, w = n === 1 ? 'town' : 'towns';
    if (p.states.length === 1 && STATES[p.states[0]]) return n + ' ' + STATES[p.states[0]] + ' ' + w;
    if (p.states.length > 1 && p.states.length <= 3) return n + ' ' + w + ' in ' + p.states.map(function (s) { return STATES[s] || s; }).join(', ');
    return n + ' ' + w;
  }

  function ct(iso, opts) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleString('en-US', Object.assign({ timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, opts || {})) + ' CT';
  }
  function ctDay(ms) {
    return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });   // 2026-10-20
  }

  var api = { LIVE_H: LIVE_H, PASTED_H: PASTED_H, STALE_H: STALE_H, STATES: STATES, host: host, current: current,
              health: health, handPaste: handPaste, townsText: townsText, ct: ct, ctDay: ctDay,
              slotsBefore: slotsBefore, sessionDay: sessionDay, CBOT_CLOSED: CBOT_CLOSED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgsistToday = api;
})(typeof window !== 'undefined' ? window : this);
