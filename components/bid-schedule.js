/* WHEN THE BIDS NETWORK READS A BOARD: the one place agsist keeps the read schedule (components/bid-schedule.js).
 *
 * Boards read off the elevators' own pages are read at the slots in slotsCT (Central time), on CBOT session days
 * only; partner feeds, posted and emailed boards are not (offSchedulePlatforms). A 13:45 Friday read is the newest
 * read there will be until Monday's 09:00 read, so it is current overnight, all weekend and over a holiday. A price
 * is behind its reads once a slot has come and gone, read window and all, with no newer read; it leaves the site
 * once SLOTS_BEFORE_WITHDRAWAL slots have passed that way (never sooner than withdrawH hours).
 *
 * To change the schedule, change the JSON below and nothing else: /cash-bids (components/cash-bids.js), the desk
 * Today list (components/today-core.js) and the Python checks (scripts/bid_schedule.py reads this JSON) all
 * follow it. Session days: AgPxStamp.isTradingDay when the page has it, else weekdays less CBOT_CLOSED
 * (test/bid-schedule.test.mjs pins that list to scripts/contract_calendar.py).
 *
 * Works in a browser (window.AgBidSchedule) and in node (module.exports). Pure: the clock is an argument. */
(function (root) {
  'use strict';

  var CONFIG = /*bid-schedule*/{
    "slotsCT": ["09:00", "13:45"],
    "windowMin": 120,
    "slackMin": 5,
    "slotsBeforeWithdrawal": 2,
    "withdrawH": 14,
    "from": "2026-12-22T02:23:46Z",
    "offSchedulePlatforms": ["emmert-cash-bids", "agsist-portal", "first-party", "bunge-email"]
  }/*end-bid-schedule*/;

  var CBOT_CLOSED = { '2026-11-26': 1, '2026-12-25': 1, '2027-01-01': 1, '2027-01-18': 1, '2027-02-15': 1, '2027-03-26': 1,
    '2027-05-31': 1, '2027-06-18': 1, '2027-07-05': 1, '2027-09-06': 1, '2027-11-25': 1, '2027-12-24': 1 };
  var SLOTS = CONFIG.slotsCT.map(function (s) { var p = s.split(':'); return [+p[0], +p[1]]; });
  var FROM = Date.parse(CONFIG.from);
  var MIN = 6e4;

  function ctDay(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); }
  function sessionDay(ymd) {
    if (root && root.AgPxStamp && typeof root.AgPxStamp.isTradingDay === 'function') return !!root.AgPxStamp.isTradingDay(ymd);
    var w = new Date(ymd + 'T12:00:00Z').getUTCDay();
    return w !== 0 && w !== 6 && !CBOT_CLOSED[ymd];
  }
  /* The instant of a Central wall time on a Central date: the UTC offset (5 or 6 hours) is searched. */
  function ctInstant(ymd, h, m) {
    var p = ymd.split('-').map(Number);
    var want = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    for (var off = 5; off <= 6; off++) {
      var u = Date.UTC(p[0], p[1] - 1, p[2], h + off, m);
      var back = new Date(u).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour12: false, hour: '2-digit', minute: '2-digit' });
      if (back.replace(/^24/, '00') === want) return u;
    }
    return Date.UTC(p[0], p[1] - 1, p[2], h + 6, m);
  }
  /* The n most recent slot instants (ms) at or before nowMs, newest first. */
  function slotsBefore(nowMs, n) {
    var out = [], ymd = ctDay(nowMs);
    for (var i = 0; i < 40 && out.length < n; i++) {
      if (sessionDay(ymd)) for (var j = SLOTS.length - 1; j >= 0 && out.length < n; j--) {
        var u = ctInstant(ymd, SLOTS[j][0], SLOTS[j][1]);
        if (u <= nowMs) out.push(u);
      }
      ymd = new Date(Date.parse(ymd + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    }
    return out;
  }
  /* The next slot instant (ms) after nowMs, or null. */
  function nextSlot(nowMs) {
    var ymd = ctDay(nowMs);
    for (var i = 0; i < 40; i++) {
      if (sessionDay(ymd)) for (var j = 0; j < SLOTS.length; j++) {
        var u = ctInstant(ymd, SLOTS[j][0], SLOTS[j][1]);
        if (u > nowMs) return u;
      }
      ymd = new Date(Date.parse(ymd + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
    }
    return null;
  }
  /* The newest slot whose read window had closed by nowMs, or null. */
  function lastClosedSlot(nowMs) { var s = slotsBefore(nowMs - CONFIG.windowMin * MIN, 1); return s.length ? s[0] : null; }
  /* Has a slot passed, window and all, since the read at readMs? A read a few minutes before a slot is that slot's. */
  function missedSlot(readMs, nowMs) {
    if (readMs == null || !isFinite(readMs)) return false;
    var s = lastClosedSlot(nowMs);
    return s != null && readMs < s - CONFIG.slackMin * MIN;
  }
  /* Is a price read at readMs still on the site at nowMs? Under withdrawH hours always; past it, while the read is
     newer than the SLOTS_BEFORE_WITHDRAWAL-th closed slot. */
  function publishes(readMs, nowMs, lineH) {
    if (readMs == null || !isFinite(readMs)) return false;
    if ((nowMs - readMs) / 36e5 < (lineH != null ? lineH : CONFIG.withdrawH)) return true;
    var n = CONFIG.slotsBeforeWithdrawal, s = slotsBefore(nowMs - CONFIG.windowMin * MIN, n);
    return s.length < n || readMs >= s[n - 1] - CONFIG.slackMin * MIN;
  }
  /* Does the schedule govern this index row at nowMs? Every board read by the network, from CONFIG.from on, except
     partner feeds, the elevators' own posting page, first-party files and emailed boards (offSchedulePlatforms: read
     every pass or when a file comes) and a board pasted by hand (its own seven-day line). */
  function applies(s, nowMs) {
    return nowMs >= FROM && !(s && s.pasted === true) && CONFIG.offSchedulePlatforms.indexOf(String((s && s.platform) || '')) < 0;
  }

  var api = { CONFIG: CONFIG, CBOT_CLOSED: CBOT_CLOSED, sessionDay: sessionDay, slotsBefore: slotsBefore,
              lastClosedSlot: lastClosedSlot, nextSlot: nextSlot, missedSlot: missedSlot, publishes: publishes, applies: applies };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgBidSchedule = api;
})(typeof window !== 'undefined' ? window : this);
