/* AGSIST /cash-bids page script: the code that ran from the one large inline
   <script> at the end of cash-bids.html, moved here on 2026-10-12 so a
   returning reader's phone keeps it (sw.js serves ?v= files from its cache)
   instead of pulling ~155 KB inside the page on every visit. cash-bids.html
   loads it as a plain (not deferred) script where the inline block stood, so
   it runs in the same place and order: after the page is parsed, before the
   deferred components (loader, geo, cb-alerts, cb-myelev). The code below is
   the former block unchanged. The checkers in scripts/*-checks.mjs lift
   functions from this file. Bump ?v= in cash-bids.html when it changes. */
(function(){
'use strict';
var currentBids=[],currentElevators=[],currentFilter='all',currentSort='distance',currentDelivery='all',pinnedKeys=[],wtdComm='corn';
/* WHAT THE PAGE ASKS FOR BEFORE THE FARMER'S ANSWER, IT ASKS FOR SECOND.
   The national basis map and the "where do I take this load" block each fetch
   a file of their own (basis-map.json, elevator-coverage.json) and both sit
   below the fold. On a 1.6 Mbps phone they were downloading in the same second
   as merged-index.json and pushing it past its deadline. They now wait for the
   first results (or the first error) to be drawn; with no search under way
   they start once the page has loaded, and never later than 20 s. */
var cbFirstDone=false,cbFirstQ=[],cbSearchStarted=false,cbAnnTimer=null;
function cbFirstResultsDone(){
  if(cbFirstDone)return;cbFirstDone=true;
  var q=cbFirstQ;cbFirstQ=[];
  setTimeout(function(){q.forEach(function(fn){try{fn();}catch(e){}});},0);
}
window.cbAfterFirstResults=function(fn){if(cbFirstDone)setTimeout(fn,0);else cbFirstQ.push(fn);};
window.addEventListener('load',function(){setTimeout(function(){if(!cbSearchStarted)cbFirstResultsDone();},400);});
setTimeout(cbFirstResultsDone,20000);
var hasSearched=false,detectedLabel='',detectedZip='',preFilter='all',lastFetchTime=null;
var radiusTimer=null;

var $=function(id){return document.getElementById(id);};
var zipInput=$('cb-zip'),goBtn=$('cb-go'),radiusSel=$('cb-radius'),results=$('cb-results');
var statusBar=$('cb-status'),statusLbl=$('cb-status-label'),elevCount=$('cb-elev-count');
var toolbar=$('cb-toolbar'),sortSel=$('cb-sort-select'),geoTxt=$('cb-geo-txt'),geoUseBtn=$('cb-use-detect');
var bestSec=$('best-bids-section'),bestGrid=$('best-bids-grid');
var wtdBu=$('wtd-bushels'),wtdFuel=$('wtd-fuel'),wtdTbody=$('wtd-tbody'),wtdWinner=$('wtd-winner-banner');
var earningsCallout=$('earnings-callout'),earningsHead=$('earnings-headline'),earningsDetail=$('earnings-detail');
var compareBar=$('compare-bar'),compareChips=$('compare-chips'),compareOverlay=$('compare-overlay'),compareTable=$('compare-table');
var compareGoBtn=$('compare-go');
var shareBtn=$('share-btn'),internalLinks=$('internal-links-block');
var toastEl=$('cb-toast');
var bttBtn=$('back-to-top');
var wtdToggleBtn=$('wtd-toggle-btn'),wtdBodyEl=$('wtd-body');
/* ═══════════════════════════════════════════════════════════════════════════
 * THE MARKET CLOCK — what session the board is in, and when the next one opens.
 *
 * HOURS, FROM CME, NOT FROM MEMORY. CME's own grain and oilseed fact card:
 *
 *     "7:00 p.m. - 7:45 a.m. CT, Sun - Fri and 8:30 a.m. - 1:20 p.m. CT, Mon - Fri"
 *
 * for Corn, Wheat, Soybeans, Soybean Oil, Soybean Meal, Oats and Rough Rice.
 * So there are three states in a weekday and they are not symmetric:
 *
 *     19:00 -> 07:45   overnight, and it starts the night BEFORE
 *     07:45 -> 08:30   the 45-minute pause; nothing trades
 *     08:30 -> 13:20   the day session
 *     13:20 -> 19:00   closed, Mon-Thu; on Friday it stays closed to Sunday 19:00
 *
 * WHY THIS IS ON A CASH BIDS PAGE. A cash bid is a futures price plus a basis.
 * When the board says something a farmer has not seen before, the first
 * question is whether the futures leg is still moving. And it answers the
 * complaint underneath the stale badge: an elevator's board that has not moved
 * since Friday is not broken on a Sunday -- the market has been shut.
 *
 * CENTRAL TIME, THROUGH THE CLOCK CHANGE. Everything below reasons in Chicago
 * wall time via Intl, never in a fixed offset, because a hard-coded -5 or -6
 * walks the whole schedule an hour out twice a year.
 * ═══════════════════════════════════════════════════════════════════════════ */
var MKT_TZ = 'America/Chicago';

/* Exchange holidays: the full-closure list of scripts/contract_calendar.py
 * market_holidays() (computed, not typed in; components/price-local.js carries
 * the same rule). Two uses only:
 * 1. marketSession names the day, to SAY the schedule differs and point at CME;
 *    it never invents an open or a close (CME finalises holiday hours about two
 *    weeks ahead and grains do not all follow one pattern). Rule 1.
 * 2. mktSessionsClosedSince does not count a closed day as a session, the same
 *    as scripts/build_state_basis_pages.py fresh_until (test/session-fresh-twin.test.mjs
 *    runs both on one table of cases).
 * iso 'YYYY-MM-DD' -> the closure's name, or null. */
function mktHolidayName(iso) {
  var DAY = 864e5, y0 = +String(iso).slice(0, 4);
  function U(y, m, d) { return Date.UTC(y, m - 1, d); }
  function wd(t) { return new Date(t).getUTCDay(); }
  function nthW(y, m, w, n) { var t = U(y, m, 1); return t + ((w - wd(t) + 7) % 7) * DAY + (n - 1) * 7 * DAY; }
  function lastW(y, m, w) { var t = Date.UTC(y, m, 0); return t - ((wd(t) - w + 7) % 7) * DAY; }
  function obs(t) { var x = wd(t); return x === 6 ? t - DAY : x === 0 ? t + DAY : t; }
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451);
    return U(y, Math.floor((h + l - 7 * mm + 114) / 31), ((h + l - 7 * mm + 114) % 31) + 1);
  }
  for (var y = y0 - 1; y <= y0 + 1; y++) {
    var L = [[obs(U(y, 1, 1)), "New Year's Day"], [nthW(y, 1, 1, 3), 'MLK Day'], [nthW(y, 2, 1, 3), 'Presidents Day'],
      [easter(y) - 2 * DAY, 'Good Friday'], [lastW(y, 5, 1), 'Memorial Day'], [obs(U(y, 6, 19)), 'Juneteenth'],
      [obs(U(y, 7, 4)), 'Independence Day'], [nthW(y, 9, 1, 1), 'Labor Day'], [nthW(y, 11, 4, 4), 'Thanksgiving'],
      [obs(U(y, 12, 25)), 'Christmas Day']];
    for (var j = 0; j < L.length; j++) if (new Date(L[j][0]).toISOString().slice(0, 10) === iso) return L[j][1];
  }
  return null;
}

/* The Chicago wall-clock parts of an instant. */
var _mktFmt = null;
function mktParts(d) {
  if (!_mktFmt) _mktFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: MKT_TZ, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short'
  });
  var o = {};
  _mktFmt.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
  var h = parseInt(o.hour, 10);
  if (h === 24) h = 0;                       /* some engines say 24 for midnight */
  var DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    y: +o.year, m: +o.month, d: +o.day, h: h, mi: +o.minute,
    dow: DOW[o.weekday],
    date: o.year + '-' + o.month + '-' + o.day,
    minutes: h * 60 + parseInt(o.minute, 10)
  };
}

/* An instant for a given Chicago wall time. The offset is SEARCHED, not
   assumed: try each plausible UTC offset and keep the one that formats back to
   the wall time asked for. That is correct on both sides of the clock change,
   and on the spring-forward hour that does not exist it falls through to the
   nearest real instant rather than silently returning a wrong one. */
function mktInstant(y, m, d, h, mi) {
  for (var off = 4; off <= 7; off++) {
    var guess = new Date(Date.UTC(y, m - 1, d, h + off, mi, 0, 0));
    var p = mktParts(guess);
    if (p.y === y && p.m === m && p.d === d && p.h === h && p.mi === mi) return guess;
  }
  return new Date(Date.UTC(y, m - 1, d, h + 5, mi, 0, 0));
}

var MKT_OPEN_EVE = 19 * 60;      /* 19:00 overnight open       */
var MKT_PAUSE = 7 * 60 + 45;     /* 07:45 overnight close      */
var MKT_DAY_OPEN = 8 * 60 + 30;  /* 08:30 day session open     */
var MKT_DAY_CLOSE = 13 * 60 + 20;/* 13:20 day session close    */

function mktAddDays(p, n) {
  var t = mktInstant(p.y, p.m, p.d, 12, 0);          /* midday: never a DST edge */
  return mktParts(new Date(t.getTime() + n * 86400e3));
}

/* The next Chicago 19:00 that actually opens a session: Sunday through
   Thursday evenings. Friday and Saturday evenings do not. */
function mktNextEveningOpen(p) {
  var q = p;
  for (var i = 0; i < 8; i++) {
    var isTonight = (i === 0 && p.minutes < MKT_OPEN_EVE);
    if ((q.dow >= 0 && q.dow <= 4) && (i > 0 || isTonight))
      return mktInstant(q.y, q.m, q.d, 19, 0);
    q = mktAddDays(q, 1);
  }
  return null;
}

/* What is happening right now, and what happens next. */
function marketSession(now) {
  var p = mktParts(now);
  var mins = p.minutes, dow = p.dow;
  var holiday = mktHolidayName(p.date);

  /* A weekday-shaped session only exists Mon-Fri; the overnight that runs into
     Saturday morning belongs to Friday and does not exist. */
  var weekdayMorning = dow >= 1 && dow <= 5;

  function at(y, m, d, h, mi) { return mktInstant(y, m, d, h, mi); }

  if (weekdayMorning && mins < MKT_PAUSE) {
    return { state: 'overnight', label: 'Overnight session',
             until: at(p.y, p.m, p.d, 7, 45), untilLabel: 'pauses',
             holiday: holiday };
  }
  if (weekdayMorning && mins < MKT_DAY_OPEN) {
    return { state: 'pause', label: 'Pre-open pause',
             until: at(p.y, p.m, p.d, 8, 30), untilLabel: 'day session opens',
             holiday: holiday };
  }
  if (weekdayMorning && mins < MKT_DAY_CLOSE) {
    return { state: 'day', label: 'Day session',
             until: at(p.y, p.m, p.d, 13, 20), untilLabel: 'closes',
             holiday: holiday };
  }
  /* THE OTHER HALF OF THE OVERNIGHT SESSION.
     CME's "7:00 p.m. - 7:45 a.m. CT, Sun - Fri" is ONE session that starts the
     evening before and ends the next morning. The morning half is handled
     above; this is the evening half, and leaving it out reported the market
     closed from 19:00 to midnight five nights a week.
     Sunday through Thursday evenings open. Friday's does not — that is the
     weekend gap. */
  if (mins >= MKT_OPEN_EVE && dow >= 0 && dow <= 4) {
    var tom = mktAddDays(p, 1);
    return { state: 'overnight', label: 'Overnight session',
             until: at(tom.y, tom.m, tom.d, 7, 45), untilLabel: 'pauses',
             holiday: holiday };
  }

  /* Closed. The next thing to happen is an evening open. */
  var next = mktNextEveningOpen(p);
  var nextP = next ? mktParts(next) : null;
  var tonight = nextP && nextP.date === p.date;
  return {
    state: 'closed',
    label: (dow === 6 || dow === 0 || (dow === 5 && mins >= MKT_DAY_CLOSE))
      ? 'Closed for the weekend' : 'Closed',
    until: next, untilLabel: tonight ? 'overnight opens' : 'reopens',
    holiday: holiday
  };
}

/* "2h 14m", "46m", "3d 4h" — the largest two units, never a bare number. */
function mktCountdown(ms) {
  if (ms == null || !isFinite(ms) || ms < 0) return '';
  var s = Math.floor(ms / 1000), d = Math.floor(s / 86400);
  var h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return d + 'd ' + h + 'h';
  if (h) return h + 'h ' + (m < 10 ? '0' : '') + m + 'm';
  if (m) return m + 'm';
  return 'under a minute';
}

/* ── HOW OLD A DIRECT BOARD IS, JUDGED AGAINST THE MARKET ──────────────────
 *
 * The page flags an elevator stale when its timestamp is over 18 hours old.
 * That is right for a feed that updates continuously and wrong for an
 * elevator's board, which is posted once a day and not at all at weekends:
 * every direct row would carry a stale badge all weekend and on Monday
 * morning, beside a badge claiming it was read straight from the elevator.
 *
 * The honest question is not "how many hours" but "how many day sessions have
 * closed since this board last moved". Nothing closed = this IS the board.
 * One = it has not been touched since the last close. Two or more = say so
 * plainly. A market holiday (mktHolidayName) is not a session: a Wednesday
 * board is still current on Thanksgiving afternoon.
 */
function mktSessionsClosedSince(pricedAt, now) {
  if (!pricedAt) return null;
  var t = (typeof pricedAt === 'number') ? pricedAt : Date.parse(pricedAt);
  if (!isFinite(t)) return null;
  if (t > +now) return 0;
  var n = 0, p = mktParts(new Date(t));
  for (var i = 0; i < 30; i++) {
    var close = mktInstant(p.y, p.m, p.d, 13, 20);
    if (p.dow >= 1 && p.dow <= 5 && !mktHolidayName(p.date) && +close > t && +close <= +now) n++;
    if (+close > +now) break;
    p = mktAddDays(p, 1);
  }
  return n;
}
/* A BOARD READ ON A SCHEDULE IS NOT OLD OVERNIGHT (Dec 21, 2026). The bids
   network reads every board on a schedule of a few slots a trading day, on
   CBOT session days only (components/bid-schedule.js holds the slots; change
   them there). The last read of a day is the newest read there will be until
   the first slot of the next session day: it stands overnight, all weekend and
   over a holiday. A board not asked on a pass (paced, not reached, held) is
   carried by the network with its last read and is current too, the same as
   the network's own merge: a price is old by its READ only once the schedule's
   withdrawal line has passed (AgBidSchedule.publishes: two slots, read window
   and all, with nothing newer). One missed slot only makes the card say when
   the board was read. A board the network could not read is flagged by the
   feed (stale) as before. Without the schedule script the page marks nothing
   by read time. */
function bidSchedule(){return typeof window!=='undefined'&&window.AgBidSchedule||null;}
function lastClosedReadSlot(nowMs){
  var S=bidSchedule();return S?S.lastClosedSlot(nowMs):null;
}
/* Is the board read on the schedule? `x` is the card or the row: its platform
   (carried from the shard) and pasted flag, the same test as the Python checks
   (AgBidSchedule.applies, scripts/bid_schedule.py is_scheduled). Partner feeds
   and emailed boards (offSchedulePlatforms) are read every pass or when a file
   comes, so they keep the withdrawH hour line and never miss a slot. The
   schedule's start date (CONFIG.from) is for an index from before it; this
   page judges by the platform alone. */
function readScheduled(x,nowMs){
  var S=bidSchedule();if(!S)return false;if(!S.applies)return true;
  var f=Date.parse(S.CONFIG.from);return !!S.applies(x||{},isFinite(f)?Math.max(nowMs,f):nowMs);
}
function readMissedSlot(readMs,nowMs,x){
  var S=bidSchedule();return !!(S&&readScheduled(x,nowMs)&&S.missedSlot(readMs,nowMs));
}
/* Past the withdrawal line: the price is old by its read. Off the schedule:
   withdrawH hours after the read. */
function readPastLine(readMs,nowMs,x){
  var S=bidSchedule();
  if(!S||readMs==null||!isFinite(readMs))return false;
  if(!readScheduled(x,nowMs))return (nowMs-readMs)/36e5>=S.CONFIG.withdrawH;
  return !S.publishes(readMs,nowMs);
}
/* When the next read is due, for the card's title: today when a slot is still
   to come today (before 09:00 CT, yesterday's read is read again today). */
function readAgainWords(x,nowMs){
  var S=bidSchedule();
  if(!S||!readScheduled(x,nowMs))return '';
  var n=S.nextSlot?S.nextSlot(nowMs):null,day=function(t){return new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Chicago'});};
  return (n!=null&&day(n)===day(nowMs))?' It is read again today':' It is read again on the next trading day';
}
/* "1:45 pm Fri" in Central time: the time alone on the same day, a weekday
   inside six days, the date past that. */
function readWhen(ms,nowMs){
  var tz='America/Chicago',d=new Date(ms);
  var t=d.toLocaleTimeString('en-US',{timeZone:tz,hour:'numeric',minute:'2-digit'}).replace(/\s*AM$/,' am').replace(/\s*PM$/,' pm');
  var day=function(x){return new Date(x).toLocaleDateString('en-CA',{timeZone:tz});};
  if(day(ms)===day(nowMs))return t;
  return t+' '+((nowMs-ms<6*864e5)?d.toLocaleDateString('en-US',{timeZone:tz,weekday:'short'})
                                  :d.toLocaleDateString('en-US',{timeZone:tz,month:'short',day:'numeric'}));
}
/* The card head's read line: when the board was last read, if not today or if a
   slot has passed since. '' otherwise, and for a board that is posted or pasted
   rather than read. */
function readLine(elev,nowMs){
  if(!elev||elev.readT==null||elev.fromPortal||elev.pasted)return '';
  var tz='America/Chicago',day=function(x){return new Date(x).toLocaleDateString('en-CA',{timeZone:tz});};
  var late=readPastLine(elev.readT,nowMs,elev);
  if(!late&&!readMissedSlot(elev.readT,nowMs,elev)&&day(elev.readT)===day(nowMs))return '';
  return '<span class="elev-read'+(late?' elev-read-late':'')+'" title="'+(late?'AGSIST has not read this board since then. Call to confirm before hauling':'The newest read of this board.'+readAgainWords(elev,nowMs))+'">read '+escH(readWhen(elev.readT,nowMs))+'</span>';
}
/* A POSTED DATE BESIDE THE PRICE (benchmark review, Oct 29, 2026). The card's
   head says when the board last moved, but a row the board did not move with it
   (a held row with its own older time) or a whole board past its normal update
   gets the date right under its own price. Fresh rows stay clean.
   -> '' or a <span> for the row's grade line. Old: the same line the card head
   uses (two closed day sessions for a board, 18 hours for a feed, a board not
   reached on the latest run). */
function rowPostedMark(bid,elev,nowMs){
  var t=bid&&bid.asOf?Date.parse(bid.asOf):NaN;
  if(!isFinite(t)&&elev&&elev.asOfT!=null)t=elev.asOfT;
  if(!isFinite(t))return '';
  var now=new Date(nowMs!=null?nowMs:Date.now());
  var board=!!(elev&&(elev.via==='direct'||elev.fromPortal));
  var old=!!(elev&&elev.unread)||bid.stale===true||(board?mktSessionsClosedSince(t,now)>=2:(+now-t)>18*3600e3);
  /* read: when this row's board was last read (its own time for a held row) */
  var r=bid&&bid.readAt?Date.parse(bid.readAt):NaN;
  if(!isFinite(r)&&elev&&elev.readT!=null)r=elev.readT;
  var late=!!(elev&&elev.via==='direct'&&!elev.fromPortal&&!elev.pasted&&!bid.held)&&readPastLine(r,+now,{platform:bid.platform||elev.platform||''});
  var behind=elev&&elev.asOfT!=null&&t<elev.asOfT&&mktSessionsClosedSince(t,new Date(elev.asOfT))>=1;
  if(late&&!old)return '<span class="bid-grade bid-posted bid-posted-old" title="AGSIST has not read this board since then. Call to confirm before hauling">old price, read '+escH(readWhen(r,+now))+'</span>';
  if(!old&&!behind)return '';
  var d=new Date(t),lbl=(+now-t<6*864e5)?d.toLocaleDateString('en-US',{weekday:'short',timeZone:'America/Chicago'})
                                         :d.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'America/Chicago'});
  return '<span class="bid-grade bid-posted'+(old?' bid-posted-old':'')+'" title="'+(old?'This price is older than this board normally updates. Call to confirm before hauling':'Posted earlier than the rest of this board')+'">'+(old?'old price, posted ':'posted ')+escH(lbl)+'</span>';
}

var marketBadge=$('market-badge');
var geoDot=$('cb-geo-dot');

/* Kept for anything else that asks the simple question. The session clock
   above is the authority; this just reads off it. */
function isMarketOpen(){
  var st=marketSession(new Date()).state;
  return st==='day'||st==='overnight';
}
var _mktTick=null;
function updateMarketBadge(){
  if(!marketBadge)return;
  var now=new Date(), s=marketSession(now);
  var left=s.until?mktCountdown(s.until-now):'';
  marketBadge.className='market-badge '+s.state;
  /* THE COUNTDOWN IS THE POINT. "Market closed" tells a farmer nothing he
     cannot see out of the window; "opens in 4h 00m" tells him when to look
     again. The session name comes first because it is the fact, and the
     countdown second because it is the consequence. */
  var txt='\u25CF '+s.label.toUpperCase();
  if(left)txt+=' \u00B7 '+s.untilLabel+' in '+left;
  marketBadge.textContent=txt;
  marketBadge.title=s.holiday
    ? s.holiday+'. CME publishes a modified schedule for holidays and finalises it about two weeks ahead. Check CME before relying on these times today.'
    : 'CBOT grains: 7:00pm\u20137:45am CT Sun\u2013Fri, and 8:30am\u20131:20pm CT Mon\u2013Fri (CME).';
  if(s.holiday)marketBadge.textContent+=' \u00B7 '+s.holiday;
  /* One timer, re-armed on the minute rather than every second: nothing here
     changes faster than that, and a page left open on a phone in a tractor
     should not spin. */
  if(_mktTick)clearTimeout(_mktTick);
  _mktTick=setTimeout(updateMarketBadge,60000-(now.getSeconds()*1000+now.getMilliseconds())+50);
}

if(wtdToggleBtn&&wtdBodyEl){
  wtdToggleBtn.addEventListener('click',function(){
    var isOpen=wtdBodyEl.classList.toggle('wtd-open');
    wtdToggleBtn.classList.toggle('open',isOpen);
    wtdToggleBtn.setAttribute('aria-expanded',isOpen?'true':'false');
    if(isOpen)renderWTD();
  });
}

if(bttBtn){
  window.addEventListener('scroll',function(){bttBtn.classList.toggle('visible',window.scrollY>400);},{passive:true});
  bttBtn.addEventListener('click',function(){zipInput.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(function(){zipInput.focus();},400);});
}

function syncFilterBar(f){
  document.querySelectorAll('.cb-filt').forEach(function(b){
    var a=b.getAttribute('data-filter')===f;
    b.classList.toggle('active',a);
    b.setAttribute('aria-pressed',a?'true':'false');
  });
  /* Worth the Drive follows the crop control: one crop state for the page.
     "All" and "Other" name no single crop, so it keeps the last one named. */
  if(f==='corn'||f==='soybeans'||f==='wheat')wtdComm=f;
}

function showGeoDot(){if(geoDot)geoDot.style.display='inline-block';}

var useLocationBtn=$('cb-use-location-btn');
if(useLocationBtn){
  /* The button stays in the DOM for every outcome; only its label and the
     status text beside it change, so keyboard focus is never dropped to <body>
     and the same button is the retry. Each outcome is announced. */
  useLocationBtn.addEventListener('click',function(){
    if(useLocationBtn.getAttribute('aria-busy')==='true')return;
    useLocationBtn.setAttribute('aria-busy','true');
    showGeoDot();
    setGeoLabel('Finding your location\u2026');
    geoTxt.textContent='';
    announce('Finding your location');
    doGeo();
  });
}
function setGeoLabel(t){var l=$('cb-use-location-lbl');if(l)l.textContent=t;}
function geoDone(label,status,msg,focusZip){
  if(useLocationBtn)useLocationBtn.removeAttribute('aria-busy');
  setGeoLabel(label);
  geoTxt.textContent=status;
  announce(msg||status);
  if(focusZip&&zipInput)zipInput.focus();
}

function showToast(msg,ms){toastEl.textContent=msg;toastEl.classList.add('show');clearTimeout(toastEl._t);toastEl._t=setTimeout(function(){toastEl.classList.remove('show');},ms||2400);}
function escH(s){return s?String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'):''}
/* $4,610 rather than $4.61k. The k form was rounding the Total Net column to
   three significant figures -- ten dollars of resolution -- while the column
   beside it printed the difference to the dollar, so the table disagreed with
   itself about how precisely it knew the answer. It is also the same six
   characters wide, so nothing was bought with the precision that was lost. */
function fmtMoney(n){if(n==null||isNaN(n))return'-';return(n<0?'&minus;':'')+'$'+Math.round(Math.abs(n)).toLocaleString('en-US');}
function truncName(name,max){return name&&name.length>max?name.slice(0,max-1)+'\u2026':name;}
/* MEAL, HULLS, PELLETS AND OIL ARE NOT THE GRAIN. They are priced PER TON,
   and matching on the substring 'soy' filed 37 live rows -- Soybean Meal,
   Soybean Hull Pellets -- into the soybeans bucket beside per-bushel bids.
   They go to 'other', where a per-ton price is not compared against a
   per-bushel one. */
function classify(name){var n=(name||'').toLowerCase();if(/\b(meal|hull|pellet|oil|flour|ddg|distillers|gluten)\b/.test(n))return'other';if(n.indexOf('corn')>=0)return'corn';if(n.indexOf('soy')>=0||n.indexOf('bean')>=0)return'soybeans';if(n.indexOf('wheat')>=0||n.indexOf('hrw')>=0||n.indexOf('srw')>=0||n.indexOf('hrs')>=0)return'wheat';return'other';}
/* WHICH UNIT A BASIS IS IN, READ FROM THE ROW'S OWN CASH PRICE (2026-10-06).
   The rule used to be magnitude alone: |b| under 5 is dollars, anything else
   cents. Ritzville Warehouse Co, WA posts spring wheat at $13.40 with a basis
   of 6.23 DOLLARS (37 other MWZ26 rows imply futures $7.17), and that rule
   printed "+6c" and derived futures of $13.34. Now the unit is the one that
   puts cash minus basis inside the crop's own price band. Where BOTH readings
   land in the band (a -20c bean basis on $10.30 cash reads as $30.30 futures
   in dollars, also inside 6-32), a value finer than a quarter cent cannot be
   a cents quote, so it is dollars (6.23 -> 6.23c is not a price anyone
   posts); otherwise the old magnitude rule decides, so every row it read
   correctly is read the same way. Neither reading in band: the unit is
   unclear and the basis is not shown ('?'). With no row to read from (or no
   band for the crop) the old rule stands. */
function basisUnit(b,bid){
  if(b==null||!isFinite(b))return null;
  var band=bid&&PPU_BAND[bid.category],c=bid?ppu(bid.cashPrice):null;
  if(!band||c==null)return Math.abs(b)<5?'d':'c';
  var fd=c-b,fc=c-b/100,inD=fd>=band[0]&&fd<=band[1],inC=fc>=band[0]&&fc<=band[1];
  if(inD&&!inC)return'd';
  if(inC&&!inD)return'c';
  if(!inD&&!inC)return'?';
  if(Math.abs(b*4-Math.round(b*4))>1e-6)return'd';
  return Math.abs(b)<5?'d':'c';
}
function basisCents(b,bid){
  if(b==null)return null;
  var u=basisUnit(b,bid);
  if(u==='?')return null;
  return u==='d'?Math.round(b*10000)/100:b;
}
/* A BASIS THIS FAR FROM FUTURES IS NOT AN ORDINARY BID. Beyond $2.50 for corn
   and soybeans, $3.00 for wheat -- the same SANITY rule the state basis pages
   use (scripts/build_state_basis_pages.py). The row is still shown, flagged
   "unusual basis -- check with the elevator", and it never sets a best bid, a
   best basis or a median. */
var BASIS_SANE={corn:2.5,soybeans:2.5,wheat:3};
/* AND A BASIS FAR FROM ITS NEIGHBORS IS NOT ONE EITHER. markBidOutliers()
   sets bid._odd when the basis sits more than 5 robust standard deviations
   (never under 75c) from the middle of the other elevators in this search for
   the same crop and futures contract: scripts/basis_method.py's rule, ported
   in components/cb-rank.js. Riceville IA soybeans at +$1.40 against neighbors
   near -$0.70 (2026-10-15) was Best soybeans before this. */
function basisUnusual(bid){
  if(!bid||bid.basis==null)return false;
  if(bid._odd||bid.basisOdd===true)return true;
  var cap=BASIS_SANE[bid.category],c=basisCents(bid.basis,bid);
  return cap!=null&&c!=null&&Math.abs(c)>cap*100;
}
/* "Basis 210c over the middle of 9 other elevators here (-70c)" */
function oddTitle(o){
  var where=o.via==='state'?'the state middle':'the middle of '+o.n+' other elevators in this search';
  return 'Basis '+Math.round(Math.abs(o.dist))+'\u00a2 '+(o.dist>0?'over':'under')+' '+where+' ('+AG.px.basis(Math.round(o.median*4)/4)+'). It may be a special contract (food grade, non-GMO).';
}
function basisUnclear(bid){return !!bid&&bid.basis!=null&&isFinite(bid.basis)&&basisUnit(bid.basis,bid)==='?';}
/* A TRUE MINUS, not a hyphen. toFixed() on a negative gives U+002D, which is
   a word-joining hyphen: it is narrower than the plus it alternates with, so a
   column of +48c and -52c never sat straight, and it sat next to money and
   basis-change lines that were already using U+2212. Three glyphs for one
   arithmetic sign on one card. */
function formatBasis(b,bid){
  if(bid&&b!=null&&basisUnit(b,bid)==='?')return{str:'<span title="basis unit unclear">-</span>',cls:'flat'};
  var c=basisCents(b,bid);if(c==null)return{str:'-',cls:'flat'};
  var cls=c>0?'pos':c<0?'neg':'flat';
  /* An unusual basis is printed in dollars, as the board means it, and says so. */
  if(bid&&basisUnusual(bid))return{str:'<span class="basis-odd" title="unusual basis, check with the elevator">'+(c>0?'+':'&minus;')+'$'+fmtPx(Math.abs(c)/100)+'</span>',cls:cls,odd:true};
  /* Cents as posted, one style site-wide (AG.px.basis): -12.5 -> "−12½¢", 0 -> "even". */
  return{str:AG.px.basis(c),cls:cls};
}
/* A PRICE THAT CANNOT BE A BUSHEL PRICE IS NOT SHOWN AS ONE.
   ppu() divides anything over 30 by 100 because some feeds quote cents. That is
   a reasonable rule for a cents-quoted bushel and a silent disaster for a
   per-ton price: FJ Krob of Walker, Iowa posts SOYBEANS at 120.083 with a basis
   of 11995.62 -- a per-ton row -- and the page rescaled it to $1.20, called it
   soybeans, and made it the BEST SOYBEANS bid on the board. The sort ranked on
   the raw 120.083 while the card printed $1.20, so it sorted by a number it did
   not show.
   The bands are the ones the AGSIST bid reader already uses to decide whether a
   scraped number is a plausible price for its commodity. A row outside its own
   band is withheld and COUNTED, never rescaled into looking sensible. */
var PPU_BAND={corn:[2,12],soybeans:[6,32],wheat:[3,20]};
function ppu(raw){if(raw==null)return null;return raw>30?raw/100:raw;}
/* A PRICE IS PRINTED AS THE ELEVATOR POSTED IT. toFixed(2) rounds 12.475 to
   "12.47" -- the binary value is 12.47499... -- so 635 half-cent network rows
   read a cent low, and a quarter-cent board (ADM posts 4.2125) lost its last
   two digits. Two decimals, more only when the board wrote more, never more
   than four. Every cash, implied-futures and dollar basis figure on the cards,
   the best-bid tiles, the calculator and the compare table goes through here. */
function fmtPx(v){return AG.px.cash(v,{dollar:false});}   /* the rule lives in components/util.js */
function plausible(bid){
  var band=PPU_BAND[bid.category];
  if(!band)return true;                       /* no band for it: not our call */
  var p=ppu(bid.cashPrice);
  return p!=null&&p>=band[0]&&p<=band[1];
}
/* PER-TON AND NON-GRAIN PRODUCTS ARE NEVER PRINTED AS BUSHEL PRICES.
   Soybean meal, hulls, pellets, oil, canola and peas are not quoted per bushel,
   and a meal row carried "cash 3.81, basis +10.0" that the card drew under
   "Cash/bu" as $3.81 +10c. The word list is the one classify() already uses,
   plus canola and peas, which are named in the feed. Such a row keeps its
   place on the card but its price cell is an em dash and it says why. */
var NOT_PER_BUSHEL=/\b(meal|hulls?|pellets?|oil|flour|ddg|distillers|gluten|canola|peas?)\b/i;
function notPerBushel(bid){return NOT_PER_BUSHEL.test(String(bid&&bid.commodity||''));}
/* SPECIAL GRADES DO NOT SET "BEST" OR "NEAREST". White corn, non-GMO and
   organic beans, feed, durum, white and spring wheat are different products
   from the commodity the futures price. Real rows: Jackson TN white corn $5.86
   beside yellow $5.34; Lester IA NON-GMO SOYBEANS $15.04 beside $14.29 yellow;
   Ritzville WA spring wheat +643c. The words below are the ones the feed
   actually carries (read from data/bids.json), nothing invented. If an
   elevator posts ONLY special grades for a crop it still gets a row, and the
   grade name is printed on it. */
var SPECIAL_GRADE=/non[- ]?gmo|nongmo|organic|plenish|\bip\b|identity[- ]?pres|high[- ]?oleic|food[- ]?grade|\bfood\b|waxy|popcorn|conventional|vistive|clear hilum|tofu|natto|\bwhite\b|\bfeed\b|durum|\bsww\b|spring|\bhrs\b|\bdns\b|dark northern|mgex/i;
function isSpecialGrade(bid){return SPECIAL_GRADE.test(String(bid&&bid.commodity||''));}
/* ══ THE FUTURES REFERENCE ═════════════════════════════════════════════════
   Kolton Jackson asked for this first: "every row already knows which contract
   its basis is against, and the page throws it away." It did -- flatten()
   dropped `symbol` and `basismonth` on the floor.

   THE PRICE IS DERIVED FROM THE ELEVATOR'S OWN TWO NUMBERS AND NOTHING ELSE.
   cash minus basis, in dollars per bushel. No quote feed is called and none
   could be: a direct CME feed is licensed under an ILA with no free tier, and
   the reason every source file in the bid reader carries the futures quote at
   all is so a consumer can re-check cash - basis. This is that same check,
   run in the reader's browser, on the board he is already looking at.

   MEASURED BEFORE IT WAS WRITTEN, 2026-08-26, zip 54725 radius 15 -- four
   independent boards, 25 rows:
     Big River Boyceville  12 rows  ZCU26 5.14  ZCZ26 5.37  ZCH27 5.51
                                    ZCK27 5.57  ZCN27 5.59
     Wheaton Grain          4 rows  ZCU26 5.14  ZCZ26 5.37  ZSX26 12.66
     ALCIVIA Menomonie      7 rows  ZCU26 5.14  ZCZ26 5.37  ZCH27 5.51
     Badger Grain Supply    2 rows  ZCU26 5.14  ZCZ26 5.36
   Twenty-four of twenty-five agree to the cent across four boards that have
   never spoken to each other. The twenty-fifth is Badger's ZCZ26 at 5.36
   against everyone else's 5.37 -- a one-cent rounding on their own board, not
   an error here. That is why the strip is built PER ELEVATOR and never
   averaged across them: this page must never print a number no single board
   actually implies.

   AND IT IS OMITTED RATHER THAN GUESSED. Where two rows of one elevator on
   one contract disagree by so much as a cent, that contract is left out of
   the strip entirely. A board whose cash cell is floored or rounded cannot
   have one implied futures price, and the honest answer is silence, not an
   average. Same rule as the bid reader's probes: when the evidence does not
   state a rule, do not state one. */
function futuresOf(bid){
  var band=PPU_BAND[bid.category];
  if(!band)return null;                      /* corn, soybeans and wheat only: a
                                                per-ton meal row has no bushel
                                                futures and never gets one */
  if(!plausible(bid))return null;            /* FJ Krob's 120.083 stops here */
  if(bid.cashPrice==null||bid.basis==null)return null;
  var c=ppu(bid.cashPrice),b=basisCents(bid.basis,bid);
  if(c==null||b==null)return null;
  var f=c-b/100;
  return(f>=band[0]&&f<=band[1])?f:null;     /* a derived price outside its own
                                                commodity's band is evidence the
                                                inputs disagree, not a price */
}
/* One contract label site-wide: "Dec '26" (AG.px.contract in components/util.js).
   The bids network writes the month as boards do: "December 2026", "Dec 26",
   and "Dec 26 KCBT Red Wheat", whose exchange is kept because KC and Chicago
   December are two different prices. Only a real month name is shortened;
   anything else is passed through as written. */
/* "KC" / "Chicago" / "MIAX" for a wheat row's contract, '' when the row does
   not say (a bare month on a board that names no class). */
function wheatExch(bid){
  var sym=String(bid&&bid.symbol||'').toUpperCase();
  var at=/^@(KW|MW|W)\d[FGHJKMNQUVXZ]$/.exec(sym);
  var root=at?{KW:'KE',MW:'MW',W:'ZW'}[at[1]]:(window.cbRank?cbRank.contractKey(bid).slice(0,2):'');
  if(!root&&/^(KE|ZW|MW)/.test(sym))root=sym.slice(0,2);
  return {KE:'KC',ZW:'Chicago',MW:'MIAX'}[root]||'';
}
function contractLabel(bid){
  var m=String(bid.basisMonth||'').trim();
  /* Barchart sends no month name, only the ticker (ZCZ26). Spell the month
     from the ticker's own month code and year; nothing else is assumed. */
  if(!m){
    var sym=normSym(bid.symbol);
    return /^[A-Z]{1,3}[FGHJKMNQUVXZ]\d{2}$/.test(sym)?AG.px.contract(sym):'';
  }
  return AG.px.contract(m);
}
/* One entry per contract, in delivery order, only where every row of this
   elevator on that contract implies the same price to the cent. */
/* ONE CONTRACT, ONE KEY. Boards write the same contract as ZSX26 and as ZSX6
   (ZSF7 for ZSF27); keyed on the raw text the strip split one contract in two
   and showed a single-digit ticker. A one-digit year is read as 202x. A symbol
   that is not root + month letter + year (a bare "27", "Z26") is left exactly
   as the board wrote it. */
function normSym(sym){
  var t=String(sym||'').trim().toUpperCase();
  var m=/^([A-Z]{1,3}[FGHJKMNQUVXZ])(\d{1,2})$/.exec(t);
  if(!m)return t;
  return m[1]+(m[2].length===1?'2'+m[2]:m[2]);
}
function contractStrip(bids){
  var order=[],by={};
  bids.forEach(function(b){
    var sym=normSym(b.symbol);if(!sym)return;
    var f=futuresOf(b);if(f==null)return;
    if(!by[sym]){by[sym]={sym:sym,label:contractLabel(b)||sym,lo:f,hi:f};order.push(sym);}
    else{if(f<by[sym].lo)by[sym].lo=f;if(f>by[sym].hi)by[sym].hi=f;}
  });
  var out=[];
  order.forEach(function(s){
    var e=by[s];
    if(Math.round(e.lo*100)!==Math.round(e.hi*100))return;   /* disagrees: omit */
    out.push({sym:e.sym,label:e.label,price:e.lo});
  });
  return out;
}
/* ══ THE BASIS HISTORY ══════════════════════════════════════════════════════
   Kolton's second item, and the one he said he would miss most: what the basis
   was before, and when it moved.

   IT IS NOT A TIME SERIES AND IT IS NOT FETCHED FROM THE BOARD. A basis is
   sticky -- on the four boards captured on 2026-08-26, nineteen rows of
   nineteen were unchanged over the previous week -- so a number a day would be
   the same number a day. What ships instead is three facts per row: the basis
   now, the basis before it, and the day it changed. They are baked from this
   repository's own history of data/bids.json by scripts/build_basis_history.py
   and split ONE FILE PER STATE, because the page knows which states are on
   screen only after the bids land, and Wisconsin is 8 KB gzipped where the
   whole country is sixty-five.

   IT DEGRADES TO NOTHING. Before the shards are uploaded, and in any state
   with no file, the fetch fails and no row says anything. Nothing else on the
   page waits for it or depends on it. */
var _bhFetch={},_bhMap={};
function bhNorm(v){return String(v==null?'':v).trim().toUpperCase().replace(/\s+/g,' ');}
/* The facility is keyed by the one name key (elevNames.basisName, components/elev-names.js):
   an archived copy ("zFarmers Cooperative Elevator Co.OLD") finds the elevator's history. */
function bhKeyOf(fac,city,st,cat,sym,month){
  return [window.elevNames.basisName(fac),bhNorm(city),bhNorm(st),bhNorm(cat),bhNorm(sym),bhNorm(month)].join('|');
}
function bhLoadState(st){
  if(_bhFetch[st])return _bhFetch[st];
  _bhFetch[st]=fetch('/data/basis/'+encodeURIComponent(st)+'.json',{cache:'no-store'})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(sh){
      if(!sh||!sh.r)return null;
      var m={},f=sh.f||[],d=sh.d||[],c=sh.c||['corn','soybeans','wheat','other'];
      var when=function(i){return(i==null||i>=d.length)?null:d[i];};
      sh.r.forEach(function(r){
        var fc=String(f[r[0]]||'').split('|');
        m[bhKeyOf(fc[0],fc[1],sh.state,c[r[1]],r[2],r[3])]=
          {cur:r[4],prev:r[5],since:when(r[6]),first:when(r[7]),last:when(r[8])};
      });
      _bhMap[st]=m;return m;
    })
    .catch(function(){return null;});
  return _bhFetch[st];
}
function bhLook(b,elev){
  var st=bhNorm(elev.state);if(!st||!_bhMap[st])return null;
  return _bhMap[st][bhKeyOf(elev.facility,elev.city,st,b.category,bhSym(b),b.deliveryMonth)]||null;
}
/* THE SYMBOL AS THE BAKER KEYED IT. scripts/fetch_bids.py writes a network
   row's symbol as its raw futuresMonth ("ZCZ6", "December 2026") and
   build_basis_history.py keys on that, so the lookup must use the raw text,
   not the cleaned contract the card prints (ZCZ6 -> ZCZ26). */
function bhSym(b){return b.futRaw!=null?b.futRaw:b.symbol;}
/* "2026-08-03" -> "Aug 3", and "Jun 9 '26" only when it is not this year. */
var BH_MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function bhDate(iso){
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||''));if(!m)return'';
  var lab=BH_MON[+m[2]-1]+' '+(+m[3]);
  return (+m[1]===new Date().getFullYear())?lab:(lab+' \u2019'+m[1].slice(2));
}
/* A basis outside this is not a basis we will narrate. Three dollars a bushel
   either way covers every real board in the feed and excludes the per-ton rows
   that arrive filed under a bushel crop -- ADM Grain of Decatur posts a
   soybean row at +392c, which is a meal price wearing a bean's label. The row
   itself is still shown, exactly as the board posts it; what is withheld is a
   sentence about how it moved. */
function bhSane(c){return c!=null&&Math.abs(c)<=300;}
/* AND NOT THE SIZE BOUND ALONE (2026-10-29 data check). The old feed stored a
   1 to 4 CENT basis as 1 to 4 DOLLARS, so the record holds +100 and -300 where
   the board meant +1 and -3, and both pass the bound. Two checks before a
   sentence about a move:
   1. The bid on the board agrees with that day's futures: its cash minus its
      basis is within 25 cents of the middle of what the other elevators in this
      search imply for the same contract (3 or more of them, one value each,
      only where an elevator's own rows agree to the cent). With fewer than 3
      there is no middle to check against, and the row's own price band
      (futuresOf) is the check.
   2. The move is not the old feed's unit error itself: 90 cents or more
      between a round quarter-dollar value of 100 or more and one under 100
      (-300 to -7). The same rule as scripts/build_basis_history.py
      unit_error_step, which leaves those rows out of the shards; this is the
      second guard for a row the shard rule cannot see.
   The bid itself is still shown exactly as posted; what is withheld is the
   line about how it moved. */
var _bhFut={};
function bhSetFutures(bids){
  var per={};
  (bids||[]).forEach(function(b){
    var sym=normSym(b.symbol),f=futuresOf(b);if(!sym||f==null)return;
    var ek=(b.facility||'')+'||'+(b.branch||'')+'||'+(b.city||'');
    var k=sym+'##'+ek,c=Math.round(f*100);
    if(!per[k])per[k]={sym:sym,c:c,ok:true};else if(per[k].c!==c)per[k].ok=false;
  });
  var by={};
  Object.keys(per).forEach(function(k){var e=per[k];if(!e.ok)return;(by[e.sym]=by[e.sym]||[]).push(e.c);});
  _bhFut={};
  Object.keys(by).forEach(function(sym){
    var v=by[sym].sort(function(a,b){return a-b;}),n=v.length,m=n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2;
    _bhFut[sym]={c:m,n:n};
  });
  return _bhFut;
}
function bhLiveOk(b){
  var f=futuresOf(b);if(f==null)return false;
  var r=_bhFut[normSym(b.symbol)];
  return !(r&&r.n>=3&&Math.abs(f*100-r.c)>25);
}
function bhUnitStep(a,b){
  if(a==null||b==null)return false;
  var lo=Math.min(Math.abs(a),Math.abs(b)),hi=Math.max(Math.abs(a),Math.abs(b));
  return hi>=100&&hi%25===0&&lo<100&&Math.abs(a-b)>=90;
}
function bhOk(b,from,live){return bhSane(live)&&bhSane(from)&&!bhUnitStep(from,live)&&bhLiveOk(b);}
function bhLine(b,elev){
  var h=bhLook(b,elev);if(!h)return'';
  var live=basisCents(b.basis,b);if(live==null)return'';
  live=Math.round(live);
  if(!bhSane(live)||!bhSane(h.cur)||!bhLiveOk(b))return'';
  var from,when,bounded=false;
  if(h.cur===live){
    if(h.prev==null){
      var f=bhDate(h.first);
      return f?'<div class="bid-chg bh-quiet">no change since '+f+'</div>':'';
    }
    from=h.prev;when=bhDate(h.since);
  }else{
    /* We hold a value and it is not the one on the board, so it moved after
       the last day we wrote this row down -- and we know that day, which is
       why lastSeen is in the shard. Bounded, not guessed. */
    from=h.cur;when=bhDate(h.last);bounded=true;
  }
  if(!when||!bhOk(b,from,live))return'';
  /* A basis that rises is a basis that got STRONGER for the person selling. */
  var up=live>from,arrow=up?'\u25b2':'\u25bc',cls=up?'bh-up':'bh-dn';
  var prev=(from>=0?'+':'\u2212')+Math.abs(from).toFixed(0)+'&#162;';
  return '<div class="bid-chg"><span class="'+cls+'">'+arrow+'</span> from '+prev+
         ' <span class="bh-when">\u00b7 '+(bounded?'moved since ':'')+when+'</span></div>';
}
function applyBasisHistory(){
  var sts={};currentElevators.forEach(function(e){var s=bhNorm(e.state);if(s)sts[s]=1;});
  var list=Object.keys(sts);if(!list.length)return;
  bhSetFutures(cbLastBids||currentBids);   /* the rows this render drew (cb-glance passes the same) */
  Promise.all(list.map(bhLoadState)).then(function(){
    if(!results)return;
    results.querySelectorAll('.bid-row[data-bh-i]').forEach(function(row){
      if(row.querySelector('.bid-chg'))return;
      var ref=_bhRows[row.getAttribute('data-bh-i')];
      if(!ref)return;
      var line=bhLine(ref.bid,ref.elev);
      if(line)row.insertAdjacentHTML('beforeend',line);
    });
  });
}
var _bhRows=[];
/* One board hands back "515-555-0101", the next "5155550101" and the next
   "515.555.0101 x3", and all three were printed exactly as given, one under
   the other. The tel: link has always been digits only and is untouched; this
   is the label. A number that is not a ten-digit North American one is printed
   as the elevator gave it rather than forced into a shape it is not. */
function fmtPhone(p){
  var v=String(p==null?'':p).trim();if(!v)return'';
  var m=/^\+?1?[^\d]*(\d{3})[^\d]*(\d{3})[^\d]*(\d{4})([\s\S]*)$/.exec(v);
  if(!m)return v;
  var ext=m[4].replace(/[^0-9xX#]+/g,' ').trim();
  return m[1]+'-'+m[2]+'-'+m[3]+(ext?' '+ext:'');
}
/* ALL CAPS is how some boards store a branch. Next to "Boyceville" and
   "Connorsville" it reads as shouting, and MENOMONIE FEED MILL is a town and a
   description, not an acronym. Only the BRANCH is touched and only when the
   whole string is upper case: a facility called ALCIVIA is a brand. */
function tidyBranch(v){
  var t=String(v==null?'':v);
  if(!t||t!==t.toUpperCase()||!/[A-Z]{4}/.test(t))return t;
  return t.toLowerCase().replace(/(^|[\s\-\/&(])([a-z])/g,function(_,a,c){return a+c.toUpperCase();});
}
/* THE NAME TO SEARCH A MAP FOR. A network branch is the facility's own name
   ("Lincoln Premium Poultry", "Holyoke Shuttle"), and without it the three
   ADM cards at Fremont NE all opened the same "ADM Fremont NE" search.
   Second-feed branches are not added: they are address strings
   ("Aztalan Jefferson, WI") that only muddy the search. */
function dirName(e){
  var n=String((e&&e.facility)||''),b=String((e&&e.branch)||'').trim();
  if(e&&e.via==='direct'&&b&&netPlain(b)!==netPlain(n)&&netPlain(b)!==netPlain(townOf(e)))n+=' '+tidyBranch(b);
  return n;
}
function mapsUrl(name,city,state){return'https://maps.apple.com/?q='+encodeURIComponent((name||'')+(city?' '+city:'')+(state?' '+state:''));}
function isSpotDelivery(del,b){
  if(!/(spot|cash|immediate)/i.test(String(del||''))&&del)return false;
  /* THE WORD IS NOT ENOUGH. "Cash (2026-12)" is a December contract an
     elevator happens to call Cash, and one board writes
     "CASH (30 Jun 2026 to 31 Jul 2026)" -- a window that closed in July. Where
     the feed states a month, the month decides. */
  var p=String(b&&b.deliveryPeriod||'');
  if(/^\d{4}-\d{2}/.test(p))return false;
  return true;
}

/* THE MONTH A PERSON CAN HAUL INTO, AS ONE SORTABLE STRING.
   '0'+key  a month at or ahead of this one, ascending -- the sellable rows
   '2'      no month this page will claim to know ("Fall 26", "2026-10/2026-11")
   '9'+key  a month already gone, last
   Three prefixes rather than a number so the comparator is a total order on
   strings and can never be inconsistent. */
function monthFloorKey(){
  var n=new Date();
  return n.getFullYear()+'-'+('0'+(n.getMonth()+1)).slice(-2);
}
/* ONE RULE FOR "HAS THIS DELIVERY MONTH GONE", AND THE FEED'S ANSWER WINS.
   dnilgis/bids works this out when it builds the row and publishes it as
   `periodPast`, against the clock of the machine that read the board. Deriving
   it again here from the key is a second implementation that can disagree with
   the first -- and did, in three places on three pages. Where the field is
   present it is used; where it is not, the key is read as before, so this is
   correct both before and after the merge starts publishing it. */
function bidPeriodPast(b){
  /* ONE-WAY ON PURPOSE. The feed knows things this page cannot -- it read the
     board -- so `true` is taken on trust. `false` is not: it was decided by
     the clock of the machine that built the file, which may be a day or a
     week behind the person reading this page, and believing it would let a
     closed month be ranked as the nearest one. Where the feed says false the
     page checks for itself. */
  /* A HARVEST-YEAR ROW ("Harvest 2026", newcrop-2026) IS A WINDOW, NOT A
     MONTH. Keyed on October it read as closed from November on, so a Harvest
     2027 forward became "soonest delivery" (54728, Nov 12). components/
     bid-period.js holds the one rule: periodPast:true is taken on trust, false
     is not (the feed sets it false on every season row), so the crop's harvest
     window decides (Sep-Dec corn and soybeans, Jun-Sep wheat). */
  var BP=typeof window!=='undefined'&&window.AgBidPeriod,ss=BP?BP.rowSeason(b,new Date()):null;
  if(ss)return !ss.open;
  if(b&&b.periodPast===true)return true;
  /* A TWO-MONTH WINDOW HAS GONE WHEN ITS LAST MONTH HAS, not its first.
     "Sep-Oct 26" is still open in October; keyed on September it read as
     closed, and getNearestBid() no longer ranks a closed month at all. */
  var pe=/^\d{4}-\d{2}\/(\d{4}-\d{2})$/.exec(String(b&&b.deliveryPeriod||''));
  if(pe&&!delKey(b))return pe[1]<monthFloorKey();
  var k=delKey(b)||periodFallbackKey(b);
  return k?(k<monthFloorKey()):false;
}
function deliveryRank(b){
  var k=delKey(b)||periodFallbackKey(b);
  if(!k)return '2';
  return (bidPeriodPast(b)?'9':'0')+k;
}
/* THE FEED'S OWN WORD FOR A ROW THAT NAMES NO MONTH. delKey() refuses to guess
   a month out of "Fall 26" and it is right to; but dnilgis/bids already
   classified that label when it built the row, and this page carries the
   answer across as deliveryPeriod. Reading it is not a guess.
     spot            -> this month. It is grain the elevator will take now.
     newcrop-YYYY    -> its harvest window (components/bid-period.js): this month
                        while the window is open, its first month before it.
     YYYY-MM/YYYY-MM -> the first month of the pair, the soonest it can be hauled.
   Anything else still returns '' and still sorts last, which is the only
   honest place for a row whose delivery nobody can read. */
function periodFallbackKey(b){
  var p=String(b&&b.deliveryPeriod||'');
  if(p==='spot')return monthFloorKey();
  var BP=typeof window!=='undefined'&&window.AgBidPeriod,ss=BP?BP.rowSeason(b,new Date()):null;
  if(ss)return ss.key;
  var pair=/^(\d{4})-(\d{2})\//.exec(p);
  if(pair)return pair[1]+'-'+pair[2];
  return '';
}
/* WAS: new Date(deliveryStart||deliveryMonth).
   netRowsFrom sets deliveryStart to '' for every row read from an elevator's
   own board, so this parsed the PRINTED LABEL. new Date("Jan 27") is the 27th
   of January 2001, and new Date("Sep 26") is the 26th of September 2001, so
   January 2027 sorted ahead of September 2026 and the nearest bid sorted last.
   Measured 2026-09-22 on the live feed: 1,662 of 12,336 rows parsed to a
   pre-2020 date, 1,668 more to NaN; 313 of 919 corn places showed the wrong
   nearest price, median 12 cents a bushel. Heartland Co-op Cambridge posts
   Sep 26 at $4.96 and Jan 27 at $5.06, and six of the twelve visible Worth the
   Drive rows were Heartland branches priced at January 2027 under a footnote
   promising the nearest month.
   delKey() reads deliveryPeriod, which is on every row, and was already right.
   It was never called from here. */
function deliverySort(a,b){
  var ra=deliveryRank(a),rb=deliveryRank(b);
  if(ra!==rb)return ra<rb?-1:1;
  /* SAME MONTH, SO NOW PRICE DECIDES -- and it has to, because rows in one
     month usually share a label and the tie was falling through to whatever
     order the feed happened to arrive in. Tri-Cities Grain posts soft white
     at $6.07 and hard red winter at $7.49 under one label; this page showed
     $6.07. Taking the best price inside a single delivery month is the one
     thing the old getBest() got right. */
  var pa=(a&&a.cashPrice!=null)?a.cashPrice:-Infinity,pb=(b&&b.cashPrice!=null)?b.cashPrice:-Infinity;
  if(pa!==pb)return pb-pa;
  var la=String(a.deliveryMonth||''),lb=String(b.deliveryMonth||'');
  return la<lb?-1:la>lb?1:0;
}
/* ACROSS ELEVATORS, PLAIN GRADES RANK AMONG THEMSELVES. A special grade (white
   corn, non-GMO, spring wheat) is ranked only when no elevator in the list has
   a plain-grade bid for the crop, and its grade name is printed either way. */
function preferPlain(list,bidOf){
  /* An unusual basis is never ranked across elevators, not even as a fallback. */
  list=list.filter(function(x){var b=bidOf(x);return !b||!basisUnusual(b);});
  var plain=list.filter(function(x){return !isSpecialGrade(bidOf(x));});
  return plain.length?plain:list;
}
/* A MONTH THAT HAS GONE IS NOT THE NEAREST BID -- IT IS NO BID. deliveryRank()
   only sorted it last, so an elevator whose one soybean row was a closed
   September contract still offered it as its nearest: at ZIP 64770 the banner
   compared ADM against Montrose Grain's expired September $12.32. Such rows are
   left out here and an elevator with nothing else has no nearest bid.
   `keep`, when given, narrows further (ranking: one wheat class, no board
   unread for over a day). */
function getNearestBid(elev,comm,keep){
  var bids=(elev.commodities[comm]||[]).filter(function(b){return b.cashPrice!=null&&!notPerBushel(b)&&!bidPeriodPast(b)&&(!keep||keep(b));});
  if(!bids.length)return null;
  var usual=bids.filter(function(b){return !basisUnusual(b);});
  if(usual.length)bids=usual;               /* an unusual basis only when nothing else */
  var plain=bids.filter(function(b){return !isSpecialGrade(b);});
  if(plain.length)bids=plain;               /* special grades only when nothing else */
  bids.sort(deliverySort);
  return bids[0];
}
/* WHICH DELIVERY PERIOD A BID IS FOR, as a sortable YYYY-MM key.
   Two shapes arrive from Barchart and both are handled: deliveryStart, which is
   "2026-10-01 00:00:00", and deliveryMonth, which is "Oct26" or "Oct 26".
   Anything else returns '' and is treated as unknown rather than guessed at --
   a bid filed under the wrong month is worse than a bid filed under none. */
function delKey(b){
  /* THE CONTRACT MONTH WINS, NOT THE DELIVERY WINDOW'S FIRST DAY.
     Written the other way round on 2026-08-26 and it was wrong within hours.
     55 of 345 live rows have a deliveryStart in a DIFFERENT month from the
     label printed on the card -- Heartland Coop, Council Bluffs, posts a
     Nov26 bean contract whose delivery window opens 2026-10-01, which is
     ordinary and every elevator does it. Keying on the window meant asking for
     November HID a real November bid from a co-op thirty miles from the man
     who asked for this filter, and asking for October SHOWED him November
     cards. The label is the number he says on the phone and the number the
     elevator says back, so the label is what the filter must mean.
     deliveryStart is kept as the fallback for a row whose label is unusable. */
  var mm=/^([A-Za-z]{3})[A-Za-z]*\s*'?(\d{2}|\d{4})$/.exec(String(b.deliveryMonth||'').trim());
  var i=mm?['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
            .indexOf(mm[1].toLowerCase()):-1;
  if(i>=0){
    var yr=mm[2].length===2?('20'+mm[2]):mm[2];
    return yr+'-'+('0'+(i+1)).slice(-2);
  }
  /* MONTH, DAY, YEAR -- "Sep 01, 2026". CDR Farms of Bloomer, Wisconsin posts
     every row that way, and the pattern above wants month-then-year with
     nothing in between, so it matched nothing. A row read straight from a
     board has no deliveryStart to fall back on either, so that elevator
     dropped out of EVERY delivery filter, including harvest, while still
     appearing under "Any delivery" — sixteen miles from ZIP 54771. Nothing is
     guessed here: the month and the year are both printed on the row. The day
     is discarded, because this key is a month. */
  var md=/^([A-Za-z]{3})[A-Za-z]*\s+\d{1,2},\s*(\d{4})$/
    .exec(String(b.deliveryMonth||'').trim());
  var j=md?['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
           .indexOf(md[1].toLowerCase()):-1;
  if(j>=0)return md[2]+'-'+('0'+(j+1)).slice(-2);
  /* THE FEED'S OWN ANSWER, WHEN THE LABEL IS NOT A MONTH THIS PAGE CAN READ.
     Every AgriCharts mobile board writes its delivery as "09/01/2026", and
     none of the patterns above is a date parser. dnilgis/bids already reads
     that shape — lib/delivery.mjs, which knows every shape those boards use —
     and writes the answer into the shard as `period`. Where that period is a
     month it IS this key, and re-deriving it here from the printed label would
     be doing the same work a second time and worse. A season ("newcrop-2026")
     and a month pair ("2026-10/2026-11") do not match this shape and are
     rightly left unkeyed: neither is one month. */
  var p=/^(\d{4})-(\d{2})$/.exec(String(b.deliveryPeriod||''));
  if(p)return p[1]+'-'+p[2];
  var m=/^(\d{4})-(\d{2})/.exec(String(b.deliveryStart||''));
  return m?m[1]+'-'+m[2]:'';
}
var MONTHNAME=['January','February','March','April','May','June','July',
               'August','September','October','November','December'];
function delLabel(k){
  var p=k.split('-');
  return MONTHNAME[parseInt(p[1],10)-1].slice(0,3)+' '+p[0];
}
/* WHAT THE DELIVERY CELL PRINTS. cbRank.deliveryText(), the same words the
   town pages print for the same board ("HAR 27" is "Harvest 2027" on both),
   so "September (2026-11)" (board text with the pipeline's period bolted on)
   can no longer read as two months. A licensed-feed row that only carries a
   window start falls back to the filter's month. The board's own words go in
   title=. */
function delShow(bid){
  var t=window.cbRank?cbRank.deliveryText(bid.deliveryMonth,bid.deliveryPeriod):'';
  if(t)return t;
  var k=delKey(bid);
  if(k)return delLabel(k);
  if(isHarvestSeason(bid))return 'Fall '+harvestYear();
  return String(bid.deliveryMonth||bid.deliveryStart||'').replace(/\s*\(\d{4}-\d{2}\)\s*$/,'');
}
/* HARVEST IS OFFERED ONLY WHEN THE DATA HAS IT. October, November and December
   of the nearest crop year at or ahead of today -- which is the window Kolton
   described and the one a pre-harvest seller means. It is not called "new crop":
   that phrase means different months to different desks, and this control should
   say exactly which months it is showing rather than a word people read two
   ways. */
function harvestYear(){
  var now=new Date(), y=now.getFullYear();
  if(now.getMonth()>11)y++;
  return y;
}
function harvestKeys(keys){
  var y=harvestYear();
  var want=[y+'-10',y+'-11',y+'-12'];
  var have=want.filter(function(k){return keys.indexOf(k)!==-1;});
  return have.length?have:[];
}
/* A ROW THAT NAMES A SEASON INSTEAD OF A MONTH, AND WHETHER IT IS THIS HARVEST.
   Read straight from the feed's own classification -- never inferred here from
   the printed label, which is the mistake delKey() exists to refuse. */
function isHarvestSeason(b){
  var m=/^newcrop-(\d{4})$/.exec(String(b&&b.deliveryPeriod||''));
  return !!m&&Number(m[1])===harvestYear();
}
function syncDeliveryOptions(bids){
  var sel=document.getElementById('cb-delivery');
  if(!sel)return;
  /* ONLY PERIODS A PERSON CAN STILL SELL INTO ARE OFFERED. The live file on
     2026-08-26 carried eight rows dated FEBRUARY AND MAY 2012 -- fourteen years
     in the past, plainly wrong somewhere upstream at Barchart or at the
     elevator. Listed in the dropdown they would read as "Feb 2012" and make the
     whole control look broken.
     The rows are NOT hidden: they still appear under "Any delivery", because
     dropping somebody's posted bid on our own judgement is a bigger sin than
     showing an odd date. What is withheld is the OFFER to filter to a month
     that has already gone, which nobody can haul into. */
  var floorKey=monthFloorKey();
  var seen={},keys=[];
  (bids||[]).forEach(function(b){var k=delKey(b);if(k&&k>=floorKey&&!seen[k]){seen[k]=1;keys.push(k);}
    /* each month of a two-month window ("Oct-Nov 26") is a month on offer */
    if(!k)windowMonths(b).forEach(function(w){if(w>=floorKey&&!seen[w]){seen[w]=1;keys.push(w);}});});
  keys.sort();
  var hk=harvestKeys(keys);
  /* AND OFFERED WHEN A SEASONAL LABEL IS THE ONLY THING THAT CAN ANSWER IT.
     Boards read straight from the elevator often post "Fall 26" and no month at
     all. Keying this control on month keys alone meant that where OUR feed was
     the only feed nearby, the Harvest option was not offered — the one place it
     was most wanted. */
  var seasonal=(bids||[]).some(isHarvestSeason);
  var html='<option value="all">Any delivery</option>';
  if(hk.length||seasonal)
    html+='<option value="harvest">Harvest: '+
          (hk.length?hk.map(delLabel).join(', '):'fall '+harvestYear())+'</option>';
  keys.forEach(function(k){html+='<option value="'+k+'">'+delLabel(k)+'</option>';});
  sel.innerHTML=html;
  /* Keep the chosen period across a new search if that period still exists;
     a grower who picked November does not want it silently reset to Any when
     he changes ZIP. */
  var opts=Array.prototype.map.call(sel.options,function(o){return o.value;});
  /* REMEMBERED ACROSS A RELOAD, because the ZIP already is and landing a
     new-crop seller back on August spot is the exact thing he wrote in to
     escape. Restored only if the period is still on offer. */
  var saved=currentDelivery;
  if(saved==='all'){try{saved=localStorage.getItem('agsist_delivery')||'all';}catch(e){}}
  sel.value=opts.indexOf(saved)!==-1?saved:'all';
  currentDelivery=sel.value;
}
function inDelivery(b){
  if(currentDelivery==='all')return true;
  var k=delKey(b);
  /* HARVEST IS A WINDOW, AND A SEASONAL LABEL NAMES THE SAME WINDOW.
     Written as `if(!k)return false;` above everything else, this filter threw
     away every bid whose label is a season rather than a month -- which is most
     of what the boards we read ourselves actually post. Flash Grain, Thorp WI,
     four miles from a reader in 54771, posts Fall 26 / Fall 27 / Fall 28: he
     was on the page under "Any delivery" and gone under "Harvest", while
     Barchart's copy of a neighbouring board stayed. The one feed that is ours
     was the one the filter silently emptied.

     A SEASON ANSWERS HARVEST AND NOTHING ELSE. "Fall 26" is the 2026 harvest
     window; it is NOT October and it is not November, and the elevator never
     said which. So a chosen MONTH still drops it -- inventing a month to keep
     a card on the page is the same sin delKey() refuses -- and renderBids()
     says out loud how many were withheld rather than letting them vanish. */
  /* A TWO-MONTH WINDOW NAMES BOTH ITS MONTHS. "Oct-Nov 26" (period
     2026-10/2026-11) is an October bid and a November bid: the elevator said
     so. Keyed on nothing, every Heartland Co-op branch near Ames vanished the
     moment October was chosen. */
  var wm=k?[]:windowMonths(b);
  if(currentDelivery==='harvest'){
    if(k)return harvestKeys([k]).length>0;
    if(wm.length)return wm.some(function(w){return harvestKeys([w]).length>0;});
    return isHarvestSeason(b);
  }
  if(!k)return wm.indexOf(currentDelivery)!==-1;
  return k===currentDelivery;
}
function windowMonths(b){var R=typeof window!=='undefined'&&window.cbRank;return R?R.pairMonths(b&&b.deliveryPeriod):[];}

/* getBest() USED TO LIVE HERE and is deliberately gone. It returned the
   highest cash price among ALL of an elevator's rows for a commodity, with no
   regard for delivery month, so an elevator's 2027 forward beat its own
   September spot and beat a neighbour's spot too. On the merged feed of
   2026-09-23, 1,428 of the 1,844 elevator+crop groups quoting more than one
   month had a highest-priced row that was not the nearest one -- a median of
   six months further out.
   Every caller now uses getNearestBid(), which is what the Worth the Drive
   table and the elevator cards have used since 2026-09-22. If you want "the
   most this elevator will pay for anything, any month", write it under a name
   that says so and do not rank two elevators with it. */

/* The feed sends "N/A" for boards with no phone. Not a number: no Call button. */
function hasPhone(p){return String(p||'').replace(/\D/g,'').length>=7;}
/* ── AN ELEVATOR'S OWN LISTING (agsist.com/post) ──────────────────────────
   Elevators that post through the portal carry `info` on their shard:
   { listingId, name, contactName, hours, harvestHours, note, closedUntil,
   infoUpdatedAt }. Every one of those is typed by the elevator, so each is
   cut to a plain one-line string here and escaped where it is drawn. A shard
   without `info` gives null and the card is exactly what it was before. */
function portalInfo(x){
  if(!x||typeof x!=='object'||Array.isArray(x))return null;
  var t=function(v,max){
    if(typeof v!=='string')return'';
    v=v.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();
    return v.length>max?v.slice(0,max-1)+'…':v;
  };
  var c=typeof x.closedUntil==='string'?Date.parse(x.closedUntil):NaN;
  var o={contactName:t(x.contactName,40),hours:t(x.hours,120),harvestHours:t(x.harvestHours,120),
         note:t(x.note,140),closedUntil:isFinite(c)?c:null};
  if(!o.contactName&&!o.hours&&!o.harvestHours&&!o.note&&o.closedUntil==null)return null;
  return o;
}
/* "Closed today" only while closedUntil is still ahead. The portal sets it to
   the end of that day in Central time; anything further out says the date. */
function portalClosedLabel(info,nowMs){
  if(!info||info.closedUntil==null||!(info.closedUntil>nowMs))return'';
  var day=function(ms){return new Date(ms).toLocaleDateString('en-US',{timeZone:'America/Chicago',year:'numeric',month:'short',day:'numeric'});};
  if(day(info.closedUntil)===day(nowMs))return'Closed today';
  return'Closed until '+new Date(info.closedUntil).toLocaleDateString('en-US',{timeZone:'America/Chicago',weekday:'short',month:'short',day:'numeric'});
}
/* "6:10 AM Wed" in Central time; past six days, "6:10 AM Oct 14" (a weekday alone could mean this week). */
function portalWhen(ms,nowMs){
  var tz={timeZone:'America/Chicago'};
  var t=new Date(ms).toLocaleTimeString('en-US',Object.assign({hour:'numeric',minute:'2-digit'},tz));
  var d=(nowMs-ms<6*864e5)?new Date(ms).toLocaleDateString('en-US',Object.assign({weekday:'short'},tz))
                          :new Date(ms).toLocaleDateString('en-US',Object.assign({month:'short',day:'numeric'},tz));
  return t+' '+d;
}
function portalBadge(info,nowMs){
  var l=portalClosedLabel(info,nowMs);
  return l?'<div class="elev-closed" data-portal-until="'+info.closedUntil+'" title="The elevator marked itself closed. Its last bids still show; call before you haul.">'+escH(l)+'</div>':'';
}
/* Hours, harvest hours and the elevator's note, under the card's title row.
   The contact name sits on the Call button; it is listed here only when the
   card has no phone to put it on. */
function portalLines(info,withPhone){
  if(!info)return'';
  var h='';
  if(info.hours)h+='<div class="elev-pl"><span class="elev-pk">Hours</span> '+escH(info.hours)+'</div>';
  if(info.harvestHours)h+='<div class="elev-pl"><span class="elev-pk">Harvest</span> '+escH(info.harvestHours)+'</div>';
  if(info.contactName&&!withPhone)h+='<div class="elev-pl"><span class="elev-pk">Ask for</span> '+escH(info.contactName)+'</div>';
  if(info.note)h+='<div class="elev-pnote">'+escH(info.note)+'</div>';
  return h?'<div class="elev-portal">'+h+'</div>':'';
}
/* A page left open overnight must not keep saying "Closed today": each badge
   is removed when its own closedUntil passes. */
var _portalT=null;
function portalExpire(root){
  clearTimeout(_portalT);
  var next=Infinity;
  root.querySelectorAll('[data-portal-until]').forEach(function(el){
    var u=+el.getAttribute('data-portal-until');
    if(!(u>Date.now()))el.parentNode.removeChild(el);else if(u<next)next=u;
  });
  if(next<Infinity)_portalT=setTimeout(function(){portalExpire(root);},Math.min(next-Date.now()+1000,2147483647));
}
/* What a card prints for the town: the feed's display town when the place's
   `city` is an elevator's name, else the city. Keys still use `city`. */
function townOf(x){var t=String((x&&(x.town||x.city))||'');return window.cbRank&&cbRank.cleanPlace?cbRank.cleanPlace(t):t;}
function groupElevators(bids){
  var map={};
  bids.forEach(function(b){
    var key=(b.facility||'')+'||'+(b.branch||'')+'||'+(b.city||'');
    if(!map[key])map[key]={key:key,facility:window.cbRank&&cbRank.displayName?(cbRank.displayName(b.facility)||townOf(b)+' elevator'):b.facility,branch:b.branch,city:b.city,town:b.town||'',state:b.state,distance:b.distance,phone:hasPhone(b.phone)?b.phone:'',commodities:{},bestCash:null,bestBasis:null,asOfT:null,via:null,portal:null};
    /* One row read straight from the board makes the elevator a direct read. */
    if(b.via==='direct')map[key].via='direct';
    /* AND ONE ROW WHOSE READ FAILED MAKES THE CARD SAY SO. Flagged, never
       dropped: the price is the last one this elevator really posted and it is
       still inside the feed's withdrawal window. What was wrong was showing it
       with nothing to distinguish it from a board read ten minutes ago. */
    if(b.stale===true)map[key].unread=true;
    if(b.pasted&&(!map[key].pasted||b.pasted>map[key].pasted))map[key].pasted=b.pasted;
    if(b.asOf){var _t=Date.parse(b.asOf);if(!isNaN(_t)&&(map[key].asOfT==null||_t>map[key].asOfT))map[key].asOfT=_t;}
    if(b.platform&&!map[key].platform)map[key].platform=b.platform;
    if(b.readAt&&!b.held){var _r=Date.parse(b.readAt);if(!isNaN(_r)&&(map[key].readT==null||_r>map[key].readT))map[key].readT=_r;}
    var e=map[key],cat=b.category||'other';
    /* The elevator's own listing (hours, contact, note), from its shard. */
    if(!e.portal&&b.portal)e.portal=b.portal;
    if(b.fromPortal)e.fromPortal=true;
    if(!hasPhone(e.phone)&&hasPhone(b.phone))e.phone=b.phone;
    if(!e.commodities[cat])e.commodities[cat]=[];
    e.commodities[cat].push(b);
    /* An unusual or unit-unclear basis never sets the elevator's best cash or best basis. */
    if(basisUnusual(b)||basisUnclear(b))return;
    if(b.cashPrice!=null&&(e.bestCash==null||b.cashPrice>e.bestCash))e.bestCash=b.cashPrice;
    var c=basisCents(b.basis,b);if(c!=null&&(e.bestBasis==null||c>e.bestBasis))e.bestBasis=c;
  });
  return Object.keys(map).map(function(k){return map[k];});
}

/* ══ WHAT MAY BE RANKED, AND ON WHAT NUMBER ═══════════════════════════════
   components/cb-rank.js answers it; these lines connect it to this page's
   own readings of cash and basis. Used by the banner, the Best cards and the
   Worth the Drive table, so the three can never rank by different rules. */
function rankOf(b){
  var cash=ppu(b.cashPrice);
  var bc=(b.basis!=null&&!basisUnusual(b))?basisCents(b.basis,b):null;
  if(!window.cbRank)return{exclude:false,tier:0,fresh:b.stale===true?2:0,price:cash,posted:cash,remark:null,old:false,unread:b.stale===true};
  return cbRank.assess(b,{cash:cash,basisC:bc,band:PPU_BAND[b.category]});
}
function rankable(b){return !rankOf(b).exclude;}
/* Every row on the card is too old to re-price (cb-rank assess tooOld). */
function boardTooOld(elev){
  if(!window.cbRank||!elev||!elev.commodities)return false;
  var n=0,old=0;
  Object.keys(elev.commodities).forEach(function(k){(elev.commodities[k]||[]).forEach(function(b){n++;if(rankOf(b).tooOld)old++;});});
  return n>0&&old===n;
}
function wheatCls(b){return window.cbRank?cbRank.wheatClass(b&&b.commodity):'';}
function rankCmp(a,b){return window.cbRank?cbRank.compare(a,b):(b.rk.price-a.rk.price);}
/* One candidate per elevator for corn and soybeans; for wheat one per class
   the elevator posts, because HRW, SRW and a wheat that names no class are
   never ranked against each other. */
/* ONE RULE FOR "BEST" (Nov 20, 2026; components/bid-filter.js, scripts/bid_rule.py).
   A ranked candidate is a PLAIN bid: a special grade (Plenish, IP, white corn,
   non-GMO ...) never ranks, not even as a fallback; a wheat class word (HRS,
   SWW, durum) is not a grade here, because each class is ranked on its own.
   With "Any delivery" it is also a CURRENT bid (AG.bidFilter.isCurrent): Adell
   WI's Harvest 2027 corn was Best corn beside $3.70 to $3.80 for now. With one
   delivery chosen, every candidate is already that delivery. */
function bidRule(){return window.AG&&window.AG.bidFilter&&window.AG.bidFilter.windowKey?window.AG.bidFilter:null;}
function rankGradeOk(b,comm){
  if(!isSpecialGrade(b))return true;
  var BR=bidRule();
  return !!BR&&comm==='wheat'&&BR.gradeOk({commodity:b&&b.commodity,category:'wheat'},{wheatClasses:true});
}
function rankCurrentOk(b,now){
  if(currentDelivery!=='all')return true;
  var BR=bidRule();
  return !!BR&&BR.isCurrent(b,now);
}
function rankCands(elevs,comm){
  var out=[],now=new Date();
  elevs.forEach(function(elev){
    var classes=[''];
    if(comm==='wheat'){
      classes=[];
      (elev.commodities.wheat||[]).forEach(function(b){var c=wheatCls(b);if(classes.indexOf(c)<0)classes.push(c);});
    }
    classes.forEach(function(c){
      var b=getNearestBid(elev,comm,function(x){return rankable(x)&&!basisUnusual(x)&&rankGradeOk(x,comm)&&rankCurrentOk(x,now)&&(comm!=='wheat'||wheatCls(x)===c);});
      if(b&&b.cashPrice!=null)out.push({elev:elev,bid:b,dist:elev.distance,rk:rankOf(b),cls:comm==='wheat'?c:'',
        wk:currentDelivery==='all'&&bidRule()?bidRule().windowKey(b,now):''});
    });
  });
  return out;
}
/* {hrw:[...], srw:[...], '':[...]} -- the plain-grade rule applied inside each,
   and with "Any delivery" one window only: the earliest any candidate has
   ("now" before a month 1-2 out), so a December bid never outranks spot. */
function classGroups(cands){
  var g={};
  cands.forEach(function(x){(g[x.cls]=g[x.cls]||[]).push(x);});
  Object.keys(g).forEach(function(k){
    var l=preferPlain(g[k],function(x){return x.bid;});
    var mk=l.reduce(function(m,x){return !m||x.wk==='now'||(m!=='now'&&x.wk&&x.wk<m)?x.wk:m;},'');
    if(mk)l=l.filter(function(x){return x.wk===mk;});
    g[k]=l;if(!g[k].length)delete g[k];
  });
  return g;
}
/* Which wheat a single-answer panel shows: the class most elevators here post;
   on a tie, the class of the nearest of them. */
function pickClass(g){
  var ks=Object.keys(g);if(!ks.length)return null;
  ks.sort(function(a,b){
    if(g[b].length!==g[a].length)return g[b].length-g[a].length;
    var da=Math.min.apply(null,g[a].map(function(x){return x.dist!=null?x.dist:999;}));
    var db=Math.min.apply(null,g[b].map(function(x){return x.dist!=null?x.dist:999;}));
    return da-db;
  });
  return ks[0];
}
function clsName(c){return window.cbRank?cbRank.classLabel(c):c;}
/* The town to print, and a delivery point's town where the network knows it. */
function placeOf(elev){
  var t=townOf(elev);
  if(!window.cbRank||!cbRank.looksLikePoint(t))return t;
  var z='';
  Object.keys(elev.commodities||{}).some(function(k){return(elev.commodities[k]||[]).some(function(b){if(b.zip){z=b.zip;return true;}return false;});});
  return cbRank.placeTown(t,z);
}
/* "Mid-Iowa Cooperative Des Moines (28 mi)" */
function bannerName(elev){
  var t=placeOf(elev);
  return elev.facility+(t?', '+t:'')+(elev.distance!=null?' ('+elev.distance.toFixed(0)+' mi)':'');
}
window.cbRankRedraw=function(){
  if(!currentElevators||!currentElevators.length)return;
  renderBestBids(currentElevators);renderEarnings();renderWTD();
};

// Blank falls back to the field's own default; a typed 0 (or any real number) is honoured.
function _num(el,dflt){var v=parseFloat(el&&el.value);return isFinite(v)&&v>=0?v:dflt;}
/* THE BEST AFTER THE DRIVE, AS ONE LINE UNDER THE BEST-PRICE CARDS. win:
   {name, net, crop} when an elevator past the closest one nets more than
   EARN_MIN on the load after round-trip fuel, else null. compared: the crops
   with two or more same-day boards to weigh. With no winner and something
   compared the line says the closest one is as good, within EARN_MIN; with
   nothing compared there is no line (''). */
var EARN_MIN=50;
/* ROAD MILES, NOT CROW MILES. Every distance on this page is straight line
   from the ZIP to the elevator's pin. Roads run about a quarter farther, so
   fuel charged on straight-line miles flattered the far elevator: 30 extra
   straight miles for 11c more on 1,000 bu showed +$5, and at road distance it
   is -$21. Fuel is charged on straight line x ROAD_FACTOR and labeled
   "estimated road miles". */
var ROAD_FACTOR=1.25;
function roadMi(d){return d*ROAD_FACTOR;}
var ROAD_NOTE='estimated road miles (straight line x 1.25)';
var EARN_CROP={corn:'corn',soybeans:'soybeans',wheat:'wheat'};
var EARN_NONE='Best after the drive: not enough boards read today to compare here.';
function earningsLine(win,compared,bu,money){
  var load=Number(bu).toLocaleString('en-US')+' bu';
  if(win)return 'Best after the drive on '+load+' of '+win.crop+': '+win.name+', '+money(win.net)+' more than your closest elevator.';
  if(!compared||!compared.length)return '';
  var cs=compared.map(function(c){return EARN_CROP[c]||c;});
  var list=cs.length>1?cs.slice(0,-1).join(', ')+' or '+cs[cs.length-1]:cs[0];
  return 'Best after the drive on '+load+': your closest elevator. No other nets '+money(EARN_MIN)+' more on '+list+' after round-trip fuel.';
}
function renderEarnings(){
  // A farmer who owns his truck types 0 here on purpose. 0 is falsy, so this used to
  // charge him $1.75/mi anyway and flip the haul recommendation, with 1.75 shown nowhere.
  var bu=_num(wtdBu,1000),fpm=_num(wtdFuel,1.75);
  var best=null,compared=[];
  ['corn','soybeans','wheat'].forEach(function(cat){
    /* THE BANNER NAMES ONLY BOARDS READ TODAY OR RE-MARKED TO TODAY'S FUTURES.
       An elevator whose board was not reached is kept off it entirely, as the
       winner and as the reference: the headline is a dollar figure, and a
       dollar figure built on a price nobody could confirm is not one to print
       in large type. Day-old rows with no settle to re-mark against stay off
       it too. They are all still in the table below, flagged. */
    var all=rankCands(currentElevators.filter(function(e){return !e.unread&&e.distance!=null;}),cat)
      .filter(function(x){return x.rk.tier===0&&!x.rk.unread;});
    var groups=classGroups(all);
    Object.keys(groups).forEach(function(cls){
      var elevRows=groups[cls].map(function(x){return{elev:x.elev,bid:x.bid,rk:x.rk,dist:x.dist,p:x.rk.price};});
      if(elevRows.length<2)return;
      if(compared.indexOf(cat)<0)compared.push(cat);
      /* distance is never null here, and 0 is a distance: `||999` sent the
         elevator AT the reader's ZIP to the back of this list (68025, Scoular
         at 0 mi was compared against a co-op 29 mi out). */
      var byDist=elevRows.slice().sort(function(a,b){return a.elev.distance-b.elev.distance;});
      var closest=byDist[0];
      /* RANK ON NET, NOT ON PRICE. This took the single highest-price elevator
         and then subtracted fuel from it, which answers a different question from
         the one the panel below it answers -- and the two disagreed on screen.
         Measured 2026-08-26, 1,000 bu at $1.75: this banner named Cargill US at
         48 miles, $12.69, +$635. The Worth The Drive table directly beneath it
         named CHS Ag Terminals at 19 miles, $12.68 -- one cent LESS per bushel
         and $727 net, ninety-two dollars better and twenty-nine miles nearer.
         The calculator was right. A page that answers its own headline question
         two ways in one scroll is worse than a page that does not ask it.
         On an equal net the fresher board wins, then the nearer. */
      var scored=elevRows.map(function(r){
        var extra=roadMi(r.elev.distance-closest.elev.distance);
        return{r:r,extraMi:extra,net:((r.p-closest.p)*bu)-(2*extra*fpm)};
      }).sort(function(a,b){
        var d=Math.round(b.net)-Math.round(a.net);if(d)return d;
        if(a.r.rk.fresh!==b.r.rk.fresh)return a.r.rk.fresh-b.r.rk.fresh;
        return a.r.elev.distance-b.r.elev.distance;
      });
      var win=scored[0];
      var top=win.r;
      if(top.elev.key===closest.elev.key)return;
      var gross=(top.p-closest.p)*bu;
      if(win.net>EARN_MIN&&(!best||win.net>best.net))best={cat:cat,cls:cls,top:top,close:closest,gross:gross,net:win.net,extraMi:win.extraMi};
    });
  });
  var crop=best?(best.cat==='wheat'?(best.cls?clsName(best.cls)+' wheat':'wheat (class not stated)'):EARN_CROP[best.cat]):'';
  var line=earningsLine(best?{name:truncName(best.top.elev.facility,24),net:best.net,crop:crop}:null,compared,bu,fmtMoney);
  earningsCallout.classList.toggle('muted',!line);
  earningsCallout.classList.toggle('flat',!!line&&!best);
  /* NEVER LEAVE THE PAGE'S "Working out the best bid..." ON SCREEN (2026-11-09 panel). With no board to compare
     (none read today, or a single elevator) there is no line to write; say so, and clear a line left by an earlier search. */
  if(!line){earningsHead.textContent=EARN_NONE;earningsDetail.innerHTML='';return;}
  earningsHead.textContent=line;
  if(!best){earningsDetail.innerHTML='';return;}
  /* A re-marked price says so where it is printed. */
  function priceHtml(r){
    var s=(window.cbRank?cbRank.priceText(r.rk,fmtPx):'$'+fmtPx(r.p))+'/bu';
    var n=window.cbRank?cbRank.note(r.rk,fmtPx):'';
    return s+(n?' ('+escH(n)+')':'');
  }
  earningsDetail.innerHTML='<strong>'+escH(bannerName(best.top.elev))+'</strong> pays '+priceHtml(best.top)+' vs <strong>'+escH(bannerName(best.close.elev))+'</strong> at '+priceHtml(best.close)+'. On '+bu.toLocaleString()+' bu: '+fmtMoney(best.gross)+' gross'+(best.extraMi>0?', minus '+fmtMoney(2*best.extraMi*fpm)+' round-trip fuel':best.extraMi<0?', plus '+fmtMoney(-2*best.extraMi*fpm)+' round-trip fuel saved':'')+' = <strong>'+fmtMoney(best.net)+' net gain</strong>. Fuel on '+ROAD_NOTE+'.';
  gaEvent('earnings_shown',{commodity:best.cat,net_gain:Math.round(best.net)});
}

/* THE BASIS TONE IS NOT COLOR ALONE (a11y 2026-10-19). In light theme the
   green and the red are the same lightness, and a screen reader hears no
   color at all, so a toned basis also carries an arrow and the words. Both
   writers use it: the bid rows in renderResults and the Best cards. */
function basisMark(cls){
  if(/\bbz-up\b/.test(cls||''))return '<span class="bz-mk" aria-hidden="true">\u25B2</span><span class="sr-only"> stronger than the middle of this search</span>';
  if(/\bbz-dn\b/.test(cls||''))return '<span class="bz-mk" aria-hidden="true">\u25BC</span><span class="sr-only"> weaker than the middle of this search</span>';
  return '';
}

/* THE BASIS COLOURS GET A KEY ON THE PAGE, not only behind the BASIS button.
   Green and red are not the sign of the basis: cb-glance.js toneFn colours a
   basis against the middle of the boards in this search for the same crop and
   month. One line, drawn only when a card on screen is coloured. */
function basisKey(html){
  if(!/bid-basis[^"]*\bbz-(up|dn)\b/.test(html))return '';
  var band=window.CBGlance&&CBGlance.TONE_BAND_CENTS!=null?CBGlance.TONE_BAND_CENTS:2;
  return '<p class="cb-basis-key">Basis color: <span class="bz-up">green</span> is stronger than the middle of the elevators in this search for the same crop and month, <span class="bz-dn">red</span> is weaker, grey is within '+band+'\u00a2 of it or too few to compare.</p>';
}

/* True when a board's time is only when it was read: no pricedAt, or a
   pricedAt that is the read itself. */
function readTimeOnly(pricedAt,checkedAt){
  if(!pricedAt)return true;
  var p=Date.parse(pricedAt),c=Date.parse(checkedAt||'');
  return !isFinite(p)||(isFinite(c)&&p===c);
}
/* "3h ago" from a row's posted time; nothing when the board posted no time. */
/* "Last updated Oct 20, 2:05 PM CT" on a board the owner pasted by hand, once it is
   older than the 14-hour line every live board is held to. Empty before then. */
var PASTE_MARK_H=14;
function pastedMark(iso,cls){
  var t=Date.parse(iso||'');
  if(isNaN(t)||Date.now()-t<PASTE_MARK_H*36e5)return'';
  var d=new Date(t);
  var day=d.toLocaleDateString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric'});
  var hm=d.toLocaleTimeString('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit'});
  return'<span class="'+cls+'" title="Copied by hand from the elevator\u2019s public bid page. Call to confirm before hauling.">Last updated '+escH(day+', '+hm)+' CT</span>';
}
function bbcAgo(asOf){
  var t=Date.parse(asOf||'');if(isNaN(t))return'';
  var m=Math.round((Date.now()-t)/60000);if(m<0)return'';
  if(m<60)return(m<1?'just now':m+'m ago');
  if(m<24*60)return Math.floor(m/60)+'h ago';
  return new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric'});
}
/* THE BEST PRICE TAG SAYS WHICH DELIVERY (vision panel Oct 25, fix 1). It said
   "soonest delivery, months differ" even with Delivery set to one month, when
   every card is on that month. [text, title] for a Delivery value. */
function bestTag(del){
  if(del==='all')return['soonest delivery, months differ','Each elevator is ranked on the soonest delivery it will take. Those months are not the same at every elevator; set Delivery to one month to compare like with like.'];
  return[(del==='harvest'?'harvest':delLabel(del))+' delivery','Every elevator here is ranked on this delivery only.'];
}
function renderBestBids(elevators){
  var tg=$('bbc-tag');
  if(tg){var bt=bestTag(currentDelivery);tg.textContent=bt[0];tg.title=bt[1];}
  var COMMS=[{key:'corn',label:'Corn',emoji:'<svg class="ic" aria-hidden="true"><use href="#i-sprout"/></svg>',cls:'corn-t'},{key:'soybeans',label:'Soybeans',emoji:'<svg class="ic" aria-hidden="true"><use href="#i-bean"/></svg>',cls:'beans-t'},{key:'wheat',label:'Wheat',emoji:'<svg class="ic" aria-hidden="true"><use href="#i-wheat"/></svg>',cls:'wheat-t'}];
  var html='';
  /* One crop chosen at the top: only its row. */
  if(currentFilter!=='all')COMMS=COMMS.filter(function(c){return c.key===currentFilter;});
  /* THE BASIS ON A BEST CARD FOLLOWS THE COLOR KEY. It was coloured by its
     sign (formatBasis().cls), so every negative basis was red: at ZIP 54728
     the best corn, soybean and wheat basis all showed red under a key that
     says red is weaker than the middle of this search. Same rule as the list
     (cb-glance.js toneFn over every board here); grey when it cannot say. */
  var _btone=null;
  if(window.CBGlance&&typeof CBGlance.toneFn==='function'){
    var _all=[];
    (elevators||[]).forEach(function(e){var cm=e&&e.commodities||{};Object.keys(cm).forEach(function(k){(cm[k]||[]).forEach(function(b){_all.push(b);});});});
    _btone=CBGlance.toneFn(_all);
  }
  COMMS.forEach(function(c){
    var cands=[];
    /* THE NEAREST MONTH AT EACH ELEVATOR, NOT THE HIGHEST NUMBER IT POSTS.
       Ranking on the highest price across every month compares an elevator's
       2027 forward against its neighbour's spot and calls the forward a
       better bid. The rest of this page settled that in getNearestBid(); this
       call site was missed. */
    /* RANKED BY cb-rank.js: a closed month, or a board unread for over a day,
       is not a candidate; a day-old board is ranked on today's futures where
       it can be and below same-day boards where it cannot; on an equal price
       the fresher board wins, then the nearer. Wheat is ranked within one
       class -- the class most elevators here post -- and the best of any
       other class is named underneath, not compared. */
    var groups=classGroups(rankCands(elevators,c.key)),cls=null,others=[];
    if(c.key==='wheat'){
      cls=pickClass(groups);
      cands=cls!=null?groups[cls]:[];
      Object.keys(groups).forEach(function(k){if(k!==cls){var g=groups[k].slice().sort(rankCmp);others.push({cls:k,top:g[0],n:g.length});}});
    }else cands=groups['']||[];
    cands.sort(rankCmp);
    var top=cands[0],best=top?top.bid:null,pp=best?ppu(best.cashPrice):null,topElev=top?top.elev:null;
    /* ONE COMPACT ROW PER CROP, STACKED. The three were a sideways swipe of
       tall cards on a phone, and the third crop was off-screen. Price first,
       then who, where, how far, which month and how old the board is, then
       Call and Directions. Every qualifier the ranking attaches -- the "≈"
       re-mark, the other wheat class, "board not reached" -- is still drawn. */
    html+='<div class="best-bid-card '+c.cls+(best?' has-bid':'')+'" role="listitem" tabindex="0" '+(topElev?'data-bfac="'+escH(topElev.key)+'"':'')+' aria-label="Best '+c.label+(topElev?' at '+topElev.facility:'')+'">';
    var commTxt='Best '+c.label+(c.key==='wheat'&&cls!=null&&top?' \u00b7 '+escH(clsName(cls)):'');
    if(best&&pp!=null&&topElev){
      var bf=formatBasis(best.basis,best);
      var cs=placeOf(topElev)+(placeOf(topElev)&&topElev.state?', ':'')+(topElev.state||''); /* precedence bug swallowed the state — printed 'Clayton,' (fixed 2026-07-20) */
      var del=delShow(best);
      var isSpot=isSpotDelivery(best.deliveryMonth||best.deliveryStart||'',best);
      /* A re-marked price is printed with its "≈" and says what it is and
         what the elevator actually posted; it is never the posted price. */
      var rkN=window.cbRank?cbRank.note(top.rk,fmtPx):'';
      var ago=bbcAgo(best.asOf);
      html+='<div class="bbc-pricecol"><div class="bbc-comm">'+commTxt+'</div>';
      html+='<div class="bbc-price">'+(top.rk.remark?escH(cbRank.priceText(top.rk,fmtPx)):'$'+fmtPx(pp))+'</div>';
      html+='<div class="bbc-basis '+((_btone&&_btone(best))||'flat')+'">basis '+bf.str+basisMark(_btone&&_btone(best))+'</div></div>';
      html+='<div class="bbc-body">';
      html+='<div class="bbc-name" title="'+escH(topElev.facility)+'">'+escH(topElev.facility)+'</div>';
      if(cs||topElev.distance!=null)html+='<span class="bbc-city bbc-where">'+escH(cs)+(topElev.distance!=null?(cs?'\u00a0\u00b7 ':'')+'<span class="bbc-dist">'+topElev.distance.toFixed(0)+' mi</span>':'')+'</span>';
      var bfut=futuresOf(best),blab=contractLabel(best),l2=[];
      if(del)l2.push('<span class="bbc-delivery'+(isSpot?' bbc-delivery-spot':'')+'">'+escH(isSpot?'Spot':del)+'</span>');
      var agoSt=window.AgAsOf?AgAsOf.html(best.asOf,'bids',{prefix:best.asOfRead?'Read':'Posted'}):'';
      if(agoSt)l2.push(agoSt);else if(ago)l2.push((best.asOfRead?'read ':'posted ')+escH(ago));
      if(best.pasted){var _pm=pastedMark(best.pasted,'bbc-pasted');if(_pm)l2.push(_pm);}
      if(bfut!=null&&blab)l2.push('<span class="bbc-fut" title="Implied by this board: cash minus basis">vs '+escH(blab)+' $'+fmtPx(bfut)+'</span>');
      if(l2.length)html+='<div class="bbc-city">'+l2.join(' \u00b7 ')+'</div>';
      if(rkN)html+='<div class="bbc-note'+(top.rk.old?' bbc-warn':'')+'">'+escH(rkN)+'</div>';
      /* The grade only when it says more than the crop's own name. */
      var grade=String(best.commodity||'').trim();
      if(grade&&!new RegExp('^(#?\\s*\\d\\s*)?(yellow\\s+)?'+c.label.replace(/s$/,'')+'s?$','i').test(grade))html+='<div class="bbc-note">'+escH(grade)+'</div>';
      if(cands.length===1)html+='<div class="bbc-note">Only '+(cls?escH(clsName(cls))+' ':'')+c.label.toLowerCase()+' bid in this search</div>';
      others.forEach(function(o){
        if(!o.top)return;
        html+='<div class="bbc-note">'+(o.cls?escH(clsName(o.cls)):'Class not stated')+': '+escH((o.top.rk.remark?cbRank.priceText(o.top.rk,fmtPx):'$'+fmtPx(ppu(o.top.bid.cashPrice))))+' at '+escH(o.top.elev.facility)+(placeOf(o.top.elev)?', '+escH(placeOf(o.top.elev)):'')+' (different wheat, not compared)</div>';
      });
      if(topElev.unread)html+='<div class="bbc-note bbc-warn">board not reached, call before you load</div>';
      /* A best bid at an elevator that said it is closed today says so. */
      var _cl=portalClosedLabel(topElev.portal,Date.now());
      if(_cl)html+='<div class="bbc-note bbc-warn" data-portal-until="'+topElev.portal.closedUntil+'">'+escH(_cl)+', call before you haul</div>';
      html+='</div><div class="bbc-actions">';
      if(topElev.phone)html+='<a class="bbc-call-btn" href="tel:'+topElev.phone.replace(/[^\d]/g,'')+'" aria-label="Call '+escH(topElev.facility)+' on '+escH(fmtPhone(topElev.phone))+'"><svg class="ic" aria-hidden="true"><use href="#i-phone"/></svg> Call</a>';
      html+='<a class="bbc-dir-btn" href="'+mapsUrl(dirName(topElev),townOf(topElev),topElev.state)+'" target="_blank" rel="noopener" aria-label="Directions to '+escH(topElev.facility)+'"><svg class="ic" aria-hidden="true"><use href="#i-map-pin"/></svg> Directions</a>';
      html+='</div>';
    }else{html+='<div class="bbc-pricecol"><div class="bbc-comm">'+commTxt+'</div></div><div class="bbc-body"><div class="bbc-none">No '+c.label.toLowerCase()+' bids in this search</div></div>';}
    html+='</div>';
  });
  if(!html)html='<p class="bbc-none">Best prices cover corn, soybeans and wheat. Other grains are in the list below.</p>';
  bestGrid.innerHTML=html;
  bestSec.style.display='block';
  bestGrid.querySelectorAll('.best-bid-card.has-bid').forEach(function(card){
    function doScroll(){
      var fac=card.getAttribute('data-bfac');if(!fac)return;
      var cards=document.querySelectorAll('.elev-card[data-elev-key]');
      for(var i=0;i<cards.length;i++){if(cards[i].getAttribute('data-elev-key')===fac){cards[i].scrollIntoView({behavior:'smooth',block:'center'});cards[i].style.boxShadow='0 0 0 3px var(--gold)';setTimeout(function(el){el.style.boxShadow='';},2000,cards[i]);gaEvent('best_bid_tap',{commodity:card.querySelector('.bbc-comm').textContent});break;}}
    }
    card.addEventListener('click',function(e){if(!e.target.closest('a'))doScroll();});
    card.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();doScroll();}});
  });
}

/* THE BIDS NEAR KIT (components/bids-kit.js, Nov 7, 2026): the corn and soybean bids of the search on screen, one
   row per elevator (the Best price pick: rankCands, classGroups), for its picture and bid sheet; the kit orders them
   by the price it prints. Each row is the price as the elevator posted it, to the cent as the town pages print it
   (kitCash: half up, scripts/build_cash_bid_pages.py cash_c), with its posted time and the moment it stops counting
   (kitUntil). A board not reached, or a read time with no posted time, is left out, never filled in. */
function kitCash(v){var r=Math.round(Math.abs(v)*100+1e-7)/100;return '$'+fmtPx(v<0?-r:r);}
/* The town builder's share_until(), for a row here: the earliest of the freshness window from its posted time (72 h,
   a hand-pasted board 168 h), the end of its delivery month, the 15th for a first-half bid and a day its label names,
   each to the end of that day in Central time (taken as 05:00 UTC the next day: never later than the Central day's end).
   -> ISO, or '' with no posted time. */
var KIT_MON=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function kitUntil(b){
  var t=Date.parse(b.asOf||'');if(!isFinite(t))return '';
  var ends=[t+(b.pasted?168:72)*36e5],pm=/^(\d{4})-(\d{2})/.exec(String(b.deliveryPeriod||''));
  function dayEnd(y,m,d){return Date.UTC(y,m-1,d+1,5);}
  if(pm){
    var y=+pm[1],m=+pm[2],lab=String(b.deliveryMonth||'');
    ends.push(dayEnd(y,m,new Date(Date.UTC(y,m,0)).getUTCDate()));
    if(/\b(?:fh|1h|first\s+half)\b/i.test(lab))ends.push(dayEnd(y,m,15));
    var re=/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:-|–|to|thru|through)\s*(\d{1,2})(?:st|nd|rd|th)?)?/gi,h,last=null;
    while((h=re.exec(lab)))if(!/\w/.test(lab.charAt(h.index+h[0].length)))last=h;
    if(last){var mm=KIT_MON.indexOf(last[1].toLowerCase())+1,dd=+(last[3]||last[2]);if(dd>=1&&dd<=31)ends.push(dayEnd(y+(mm<m-6?1:0),mm,dd));}
  }
  return new Date(Math.min.apply(null,ends)).toISOString();
}
window.cbKitData=function(){
  var zip=((($('cb-zip')||{}).value)||'').trim(),r=parseInt((radiusSel||{}).value,10)||50,rows={};
  if(!/^\d{5}$/.test(zip)||!currentElevators||!currentElevators.length)return null;
  ['corn','soybeans'].forEach(function(c){
    var g=classGroups(rankCands(currentElevators,c)),cands=(g['']||[]).slice().sort(rankCmp);
    rows[c]=cands.filter(function(x){return !x.elev.unread&&!x.bid.asOfRead&&x.bid.asOf&&ppu(x.bid.cashPrice)!=null;}).map(function(x){
      var b=x.bid,bc=b.basis!=null&&!basisUnusual(b)&&basisUnit(b.basis,b)!=='?'?basisCents(b.basis,b):null,del=delShow(b)||'',px=ppu(b.cashPrice);
      if(isSpotDelivery(b.deliveryMonth||b.deliveryStart||'',b))del='Spot';
      return{n:x.elev.facility,t:placeOf(x.elev),s:x.elev.state||'',mi:x.elev.distance!=null?Math.round(x.elev.distance*10)/10:null,
        c:kitCash(px),v:px,d:del,dl:del,b:bc!=null?AG.px.basis(bc):null,k:bc!=null?contractLabel(b):'',p:b.asOf,u:kitUntil(b)};
    });
  });
  return{place:'ZIP '+zip,town:'',url:'https://agsist.com/cash-bids?zip='+zip+'&r='+r,page:'cash-bids',n:5,from:'the center of ZIP '+zip,rows:rows};
};

/* UNDER THIS, AFTER HAULING, THE "WINNER" IS NOT ONE. Three cents a bushel is
   inside the rounding of a fuel estimate and a scale ticket; naming a winner on
   it sends a truck the long way for nothing. */
var WTD_TOSSUP_CENTS=3;
function renderWTD(){
  var bu=_num(wtdBu,1000),fpm=_num(wtdFuel,1.75),comm=wtdComm;
  /* It says which crop it is on, because the crop is chosen at the top. */
  var wc=$('wtd-crop');
  if(wc)wc.textContent='Comparing '+(comm==='soybeans'?'soybeans':comm)+'.'+(comm===currentFilter?'':' Choose Corn, Soy or Wheat at the top to change it.');
  var rows=[];
  /* NO DISTANCE, NO ROW. A missing distance used to become 0 miles: the row
     turned into the "closest" reference with $0 of fuel.
     Candidates and the number each is ranked on come from rankCands()/cb-rank.js:
     a day-old board is ranked on today's futures where it can be, and below
     every same-day board where it cannot. Wheat is one class at a time. */
  var groups=classGroups(rankCands(currentElevators.filter(function(e){return e.distance!=null;}),comm));
  var cls=comm==='wheat'?pickClass(groups):'',others=[];
  if(comm==='wheat')Object.keys(groups).forEach(function(k){if(k!==cls)others.push(clsName(k)+' ('+groups[k].length+')');});
  (cls!=null?(groups[cls]||[]):[]).forEach(function(x){
    var p=x.rk.price,d=x.elev.distance;
    var rd=roadMi(d);
    rows.push({elev:x.elev,bid:x.bid,rk:x.rk,dist:d,road:rd,ppu:p,gross:p*bu,fuel:2*rd*fpm,net:(p*bu)-(2*rd*fpm),delivery:delShow(x.bid)});
  });
  if(!rows.length){wtdTbody.innerHTML='<tr><td colspan="7" class="wtd-empty">No '+comm+' bids in results. Switch commodity or try a larger radius.</td></tr>';wtdWinner.style.display='none';$('wtd-delivery-note').style.display='none';return;}
  rows.sort(function(a,b){
    if(a.rk.tier!==b.rk.tier)return a.rk.tier-b.rk.tier;
    var d=Math.round(b.net)-Math.round(a.net);if(d)return d;
    if(a.rk.fresh!==b.rk.fresh)return a.rk.fresh-b.rk.fresh;
    return a.dist-b.dist;
  });
  /* The reference is the nearest SAME-DAY board where there is one. */
  var refPool=rows.filter(function(r){return r.rk.tier===0;});
  var refRow=(refPool.length?refPool:rows).slice().sort(function(a,b){return a.dist-b.dist;})[0];
  var refNet=refRow.net,winner=rows[0];
  if(winner&&winner.elev.key!==refRow.elev.key){
    var gain=winner.net-refNet;
    /* block, not flex: as a flex row every word became its own item and
       "+$727" was crushed into a vertical column of five characters on a
       375px phone. The inline style used to override the stylesheet fix. */
    wtdWinner.style.display='block';
    var tossup=bu>0&&(gain/bu)*100<WTD_TOSSUP_CENTS;
    wtdWinner.classList.toggle('wtd-tossup',tossup);
    if(tossup){
      wtdWinner.innerHTML='<strong>Toss-up.</strong> After hauling, '+escH(bannerName(winner.elev))+' nets '+(gain>0?'+':'')+fmtMoney(gain)+' on this '+bu.toLocaleString()+'-bu load, '+(Math.round(gain/bu*1000)/10)+'\u00a2/bu over your closest elevator: under '+WTD_TOSSUP_CENTS+'\u00a2/bu, so neither is the clear pick. Fuel on '+ROAD_NOTE+'.';
    }else
    wtdWinner.innerHTML='<svg class="ic" aria-hidden="true"><use href="#i-trophy"/></svg> <strong>'+escH(bannerName(winner.elev))+'</strong> nets you <strong style="color:var(--green)">'+(gain>0?'+':'')+fmtMoney(gain)+'</strong> more than your closest elevator on this '+bu.toLocaleString()+'-bu load, after round-trip hauling at the $'+fpm.toFixed(2)+' a mile you entered, on '+ROAD_NOTE+'. Discounts, shrink and delivery terms are not counted: call to confirm before you haul.';
    gaEvent('wtd_calc',{commodity:comm,bushels:bu,fpm:fpm,winner:winner.elev.facility,gain:Math.round(gain)});
  }else{wtdWinner.style.display='none';wtdWinner.classList.remove('wtd-tossup');}
  var _toss=wtdWinner.classList.contains('wtd-tossup')&&wtdWinner.style.display!=='none';
  var html='';
  for(var i=0;i<Math.min(rows.length,12);i++){
    var r=rows[i];
    var delta=r.net-refNet;
    var dcls=delta>5?'pos':delta<-5?'neg':'flat';
    var dstr=refRow.elev.key===r.elev.key?'<span style="font-size:0.763rem;color:var(--text-muted)">reference</span>':(delta>=0?'+':'')+fmtMoney(delta);
    var cs=placeOf(r.elev)+(placeOf(r.elev)&&r.elev.state?', ':'')+(r.elev.state||''); /* same precedence bug fixed at renderBestBids 2026-07-20; this copy was missed */
    var rn=window.cbRank?cbRank.note(r.rk,fmtPx):'';
    var subTxt=escH(cs)+(r.delivery?(cs?' &middot; ':'')+escH(r.delivery):'')
      +(comm==='wheat'?' &middot; '+escH(clsName(cls)):'')
      +(rn?' &middot; <span'+(r.rk.old?' class="bbc-warn"':'')+'>'+escH(rn)+'</span>':'')
      +(r.elev.unread?' &middot; <span style="color:var(--warn,#e0a83a)">board not reached</span>':'');
    html+='<tr class="'+(i===0&&!_toss?'wtd-w':'')+'">';
    /* 1 2 3 4, not 1 2 3 4. -- the first three came from a medal list that no
       longer holds medals, and only the fourth onwards got a full stop. */
    html+='<td class="wt-rank">'+(i+1)+'</td>';
    html+='<td><div class="wt-name">'+escH(r.elev.facility)+'</div><div class="wt-sub">'+subTxt+'</div></td>';
    html+='<td data-l="Cash/bu" class="wt-cash r">'+(r.rk.remark?escH(cbRank.priceText(r.rk,fmtPx)):'$'+fmtPx(r.ppu))+'</td>';
    html+='<td data-l="Road miles (est.)" class="wt-dist r" title="'+r.dist.toFixed(0)+' mi straight line x '+ROAD_FACTOR+'">'+r.road.toFixed(0)+' mi</td>';
    html+='<td data-l="Round-trip hauling" class="wt-fuel r">&minus;'+fmtMoney(r.fuel)+'</td>';
    html+='<td data-l="Net after hauling" class="wt-net r'+(i===0&&!_toss?' best':'')+'">'+fmtMoney(r.net)+'</td>';
    html+='<td data-l="vs closest" class="wt-delta '+dcls+'">'+dstr+'</td></tr>';
  }
  if(others.length)html+='<tr><td colspan="7" class="wtd-empty">Comparing '+escH(clsName(cls))+' wheat only. Also posted nearby, a different wheat and not compared: '+escH(others.join(', '))+'.</td></tr>';
  html+='<tr><td colspan="7" class="wtd-empty">Miles are '+ROAD_NOTE+'; fuel is round trip on them.</td></tr>';
  wtdTbody.innerHTML=html;
  $('wtd-delivery-note').style.display='block';
}

wtdBu.addEventListener('input',function(){renderWTD();renderEarnings();});
wtdFuel.addEventListener('input',function(){renderWTD();renderEarnings();});
/* Worth the Drive has no crop buttons of its own any more: it reads the one
   crop control at the top (syncFilterBar). The earnings line under the best
   prices opens it. */
var wtdPanel=$('wtd-panel');
function openWTD(){
  if(!wtdBodyEl||!wtdToggleBtn)return;
  if(!wtdBodyEl.classList.contains('wtd-open'))wtdToggleBtn.click();
  if(wtdPanel)wtdPanel.scrollIntoView({behavior:'smooth',block:'start'});
}
var earnMore=$('earnings-more');
if(earnMore)earnMore.addEventListener('click',function(e){e.preventDefault();openWTD();});

results.addEventListener('click',function(e){
  if(e.target.classList.contains('basis-q')){
    e.stopPropagation();
    showToast('Basis = cash price minus nearby CME futures. \u221230\u00a2 means 30\u00a2 below futures. A line under a row shows what the basis was before it last moved, and when. Green or red means stronger or weaker than the middle of the boards in this search for the same crop and month; grey is within '+(window.CBGlance?CBGlance.TONE_BAND_CENTS:2)+'\u00a2 of it, or too few boards to compare.',7000);
    return;
  }
  /* THE STRIP HAS TO EXPLAIN ITSELF ON A PHONE. The title attribute covers a
     mouse and nothing else, and two cards side by side can legitimately show
     Dec26 a cent apart -- Badger Grain floors its cash where its neighbours do
     not -- which looks like our arithmetic failing unless the page says whose
     arithmetic it is. Same toast affordance the basis "?" already uses. */
  if(e.target.closest('.comm-fut')){
    e.stopPropagation();
    showToast('Futures reference: this elevator\u2019s own cash minus its own basis, per contract. Nothing is averaged between elevators, so two boards can differ by a cent.',6000);
  }
});

function updateCompareBar(){
  var canCompare=pinnedKeys.length>=2;
  compareGoBtn.disabled=!canCompare;
  compareGoBtn.style.opacity=canCompare?'1':'.45';
  compareGoBtn.style.cursor=canCompare?'pointer':'not-allowed';
  if(!pinnedKeys.length||cbPinsQuiet){compareBar.classList.remove('visible');return;}
  var html='';
  pinnedKeys.forEach(function(key){var e=currentElevators.find(function(e){return e.key===key;});var name=e?e.facility:key;html+='<span class="compare-chip"><span class="compare-chip-name" title="'+escH(name)+'">'+escH(name.length>20?name.slice(0,18)+'\u2026':name)+'</span><span class="compare-chip-x" data-key="'+escH(key)+'" role="button" tabindex="0"><svg class="ic" aria-hidden="true"><use href="#i-x"/></svg></span></span>';});
  compareChips.innerHTML=html;compareBar.classList.add('visible');
  compareChips.querySelectorAll('.compare-chip-x').forEach(function(x){function rm(){var k=x.getAttribute('data-key');cbPinsDropped[k]=1;pinnedKeys=pinnedKeys.filter(function(pk){return pk!==k;});var card=document.querySelector('.elev-card[data-elev-key="'+CSS.escape(k)+'"]');if(card){card.classList.remove('pinned');var pb=card.querySelector('.pin-btn');if(pb&&!pb.classList.contains('mye-save')){pb.classList.remove('pinned');pb.innerHTML='&#43; Compare';}}updateCompareBar();}x.addEventListener('click',rm);x.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();rm();}});});
}
document.getElementById('compare-clear').addEventListener('click',function(){pinnedKeys=[];cbPinsHidden=true;document.querySelectorAll('.elev-card.pinned').forEach(function(c){c.classList.remove('pinned');var pb=c.querySelector('.pin-btn');if(pb&&!pb.classList.contains('mye-save')){pb.classList.remove('pinned');pb.innerHTML='&#43; Compare';}});updateCompareBar();});
/* ── MY ELEVATORS (components/cb-myelev.js) ───────────────────────────────
   Save on a card keeps the elevator on this phone and pins it for Compare.
   Clear above only stops comparing for this search; it does not unsave. */
var cbPinsHidden=false,cbPinsDropped={},cbPinsQuiet=true;   /* quiet: pins restored from saves open no bar; My elevators has its own Compare */
function myElevPick(e,cat){var b=getNearestBid(e,cat);return(b&&!notPerBushel(b)&&b.cashPrice!=null)?{cash:ppu(b.cashPrice),del:delShow(b)}:null;}
function myElevToggle(key,btn,card){
  var elev=currentElevators.find(function(x){return x.key===key;});if(!elev)return;
  cbPinsQuiet=false;
  var r=CBMyElev.toggle(elev,zipInput.value);
  if(r==='full'){showToast('Up to '+CBMyElev.MAX+' can be saved. Remove one first.',4000);return;}
  if(r==='error'){showToast('This browser would not save it.',4000);return;}
  gaEvent(r==='saved'?'myelev_save':'myelev_remove',{count:CBMyElev.list().length});
}
document.addEventListener('agsist-myelev',function(ev){
  var k=ev.detail&&ev.detail.key;if(!k||!window.CBMyElev)return;
  currentElevators.forEach(function(e){
    if(CBMyElev.keyOf(e)!==k)return;
    var on=!!ev.detail.saved;
    if(on){if(pinnedKeys.indexOf(e.key)<0)pinnedKeys.push(e.key);cbPinsHidden=false;delete cbPinsDropped[e.key];}
    else pinnedKeys=pinnedKeys.filter(function(pk){return pk!==e.key;});
    var card=document.querySelector('.elev-card[data-elev-key="'+CSS.escape(e.key)+'"]');
    if(card){card.classList.toggle('pinned',on);CBMyElev.syncBtn(card.querySelector('.mye-save'),on);}
  });
  updateCompareBar();
});
compareGoBtn.addEventListener('click',openCompareModal);
document.getElementById('compare-modal-close').addEventListener('click',function(){compareOverlay.classList.remove('open');});
compareOverlay.addEventListener('click',function(e){if(e.target===compareOverlay)compareOverlay.classList.remove('open');});
document.addEventListener('keydown',function(e){if(e.key==='Escape')compareOverlay.classList.remove('open');});

function openCompareModal(){
  if(pinnedKeys.length<2)return;
  gaEvent('compare_open',{count:pinnedKeys.length});
  var elevs=pinnedKeys.map(function(k){return currentElevators.find(function(e){return e.key===k;});}).filter(Boolean);
  var COMMS=['corn','soybeans','wheat','other'];
  var COMM_LABELS={corn:'<svg class="ic" aria-hidden="true"><use href="#i-sprout"/></svg> Corn',soybeans:'<svg class="ic" aria-hidden="true"><use href="#i-bean"/></svg> Soybeans',wheat:'<svg class="ic" aria-hidden="true"><use href="#i-wheat"/></svg> Wheat',other:'<svg class="ic" aria-hidden="true"><use href="#i-leaf"/></svg> Other Grains'};
  var html='<thead><tr><th>Row</th>';
  elevs.forEach(function(e){html+='<th>'+escH(e.facility)+'<br><span style="font-size:0.755rem;color:var(--text-muted);font-weight:400">'+escH(townOf(e)+(e.state?', '+e.state:''))+'</span></th>';});
  html+='</tr></thead><tbody>';
  html+='<tr><td class="compare-rl">Distance</td>';
  elevs.forEach(function(e){html+='<td>'+(e.distance!=null?e.distance.toFixed(0)+' mi':'n/a')+'</td>';});html+='</tr>';
  /* OTHER GRAINS ARE COMPARED PRODUCT BY PRODUCT, NEVER ACROSS PRODUCTS.
     The 'other' bucket holds sunflowers at $24 a hundredweight beside sorghum
     at $4 a bushel; taking the nearest row of each elevator put one against
     the other under "Cash/bu" and ticked the sunflowers as the better bid.
     Each product the pinned elevators post gets its own group, named as the
     board names it, and its cash row does not claim a unit it may not have. */
  var groups=[];
  COMMS.forEach(function(cat){
    if(cat!=='other'){groups.push({cat:cat,label:COMM_LABELS[cat],pick:function(e){return getNearestBid(e,cat);}});return;}
    var seen={},names=[];
    elevs.forEach(function(e){(e.commodities.other||[]).forEach(function(b){
      var nm=String(b.commodity||'').trim(),k=nm.toLowerCase();
      if(nm&&!seen[k]){seen[k]=1;names.push(nm);}
    });});
    names.forEach(function(nm){
      var k=nm.toLowerCase();
      groups.push({cat:'other',label:COMM_LABELS.other+' \u00b7 '+escH(nm),pick:function(e){
        var only=(e.commodities.other||[]).filter(function(b){return String(b.commodity||'').trim().toLowerCase()===k;});
        return only.length?getNearestBid({commodities:{other:only}},'other'):null;
      }});
    });
  });
  groups.forEach(function(g){
    var cat=g.cat;
    var picked=elevs.map(g.pick);
    if(!picked.some(function(b){return b;}))return;
    html+='<tr style="background:var(--surface2)"><td class="compare-rl" colspan="'+(elevs.length+1)+'">'+g.label+'</td></tr>';
    /* WHICH MONTH EACH COLUMN IS. Without it the tick above compares two
       elevators on two different deliveries and says one of them won. No
       winner mark: this is context, not a contest -- the same reason the
       Futures ref row below carries none. */
    var delVals=picked.map(function(b){return b?delShow(b):null;});
    if(delVals.some(function(v){return v;})){
      html+='<tr><td class="compare-rl" style="padding-left:1.1rem">Delivery</td>';
      delVals.forEach(function(v){html+=v?('<td>'+escH(v)+'</td>'):'<td class="compare-na">n/a</td>';});
      html+='</tr>';
    }
    var cashVals=picked.map(function(b){return b?ppu(b.cashPrice):null;});
    /* A winner needs a contest: one price beside dashes is not "best". */
    var nCash=cashVals.filter(function(v){return v!=null;}).length;
    var maxCash=nCash<2?null:cashVals.reduce(function(m,v){return v!=null&&v>m?v:m;},-Infinity);
    html+='<tr><td class="compare-rl" style="padding-left:1.1rem">'+(cat==='other'?'Cash':'Cash/bu')+' (soonest delivery)</td>';
    cashVals.forEach(function(v){if(v==null){html+='<td class="compare-na">n/a</td>';return;}html+='<td class="compare-price'+(v===maxCash?' compare-win':'')+'">$'+fmtPx(v)+'</td>';});html+='</tr>';
    var bRows=picked;
    var cVals=bRows.map(function(b){return b?basisCents(b.basis,b):null;});
    var maxB=cVals.filter(function(v){return v!=null;}).length<2?null:cVals.reduce(function(m,v,i){return v!=null&&v>m&&!basisUnusual(bRows[i])?v:m;},-Infinity);
    html+='<tr><td class="compare-rl" style="padding-left:1.1rem">Basis (soonest delivery)</td>';
    cVals.forEach(function(c,i){if(c==null){html+='<td class="compare-na">n/a</td>';return;}var f=formatBasis(bRows[i].basis,bRows[i]);html+='<td class="compare-basis '+f.cls+(c===maxB?' compare-win':'')+'">'+f.str+'</td>';});html+='</tr>';
    /* WHICH CONTRACT EACH BASIS IS AGAINST. Two elevators quoting -55 and -45
       are not comparable if one is against December and the other against
       March, and until this row existed the table invited exactly that
       mistake. No winner tick: this is context, not a contest. */
    var fRows=picked.map(function(b){return b?{f:futuresOf(b),l:contractLabel(b)}:null;});
    if(fRows.some(function(r){return r&&r.f!=null&&r.l;})){
      html+='<tr><td class="compare-rl" style="padding-left:1.1rem">Futures ref</td>';
      fRows.forEach(function(r){
        if(!r||r.f==null||!r.l){html+='<td class="compare-na">n/a</td>';return;}
        html+='<td style="font-family:\'JetBrains Mono\',monospace;font-size:0.78rem;color:var(--text-muted)">'+escH(r.l)+' $'+fmtPx(r.f)+'</td>';
      });
      html+='</tr>';
    }
  });
  html+='</tbody>';compareTable.innerHTML=html;
  compareOverlay.classList.add('open');
  /* AUDIT FIX: move focus to close button for keyboard/screen reader users */
  var closeBtn=document.getElementById('compare-modal-close');
  if(closeBtn)setTimeout(function(){closeBtn.focus();},50);
}

var COMM_ORDER=['corn','soybeans','wheat','other'];
var COMM_ICONS={corn:'<svg class="ic" aria-hidden="true"><use href="#i-sprout"/></svg>',soybeans:'<svg class="ic" aria-hidden="true"><use href="#i-bean"/></svg>',wheat:'<svg class="ic" aria-hidden="true"><use href="#i-wheat"/></svg>',other:'<svg class="ic" aria-hidden="true"><use href="#i-leaf"/></svg>'};
var COMM_LABEL_MAP={corn:'Corn',soybeans:'Soybeans',wheat:'Wheat',other:'Other Grains'};

var CB_PAGE_FIRST=10,CB_PAGE_STEP=20,cbVisibleLimit=CB_PAGE_FIRST,cbLastBids=null;
/* ONE LINE, ONLY WHEN A CARD WAS HELD BACK, AND IT NAMES WHO.
   The alternative is an elevator four miles away that is on the page under one
   setting and gone under another with nothing said — which is how this was
   reported: "i do see it when i default to all delivery months, but not when i
   select the harvest months which is weird." */
function renderSeasonNote(names){
  var el=document.getElementById('cb-season-note');
  if(!el)return;
  if(!names||!names.length){el.style.display='none';el.textContent='';return;}
  var lab=delLabel(currentDelivery), one=names.length===1;
  el.textContent=names[0]+(one?'':' and '+(names.length-1)+' other'+(names.length>2?'s':''))+
    ' post'+(one?'s':'')+' by season (\u201Cfall '+harvestYear()+'\u201D) rather than by '+
    'month, so '+(one?'it is':'they are')+' not shown under '+lab+
    '. Choose \u201CHarvest\u201D or \u201CAny delivery\u201D.';
  el.style.display='';
}
/* One elevator key per board, the same one groupElevators() uses. */
function markBidOutliers(bids){
  if(!window.cbRank||!cbRank.markOutliers||!bids)return;
  var items=bids.map(function(b){
    b._odd=null;
    if(b.basis==null||!plausible(b)||notPerBushel(b)||bidPeriodPast(b))return null;
    var con=cbRank.contractKey(b),c=basisCents(b.basis,b);
    if(!con||c==null)return null;
    return{key:(b.facility||'')+'||'+(b.branch||'')+'||'+(b.city||''),group:b.category+'|'+con,c:c,state:b.state};
  });
  var res=cbRank.markOutliers(items);
  bids.forEach(function(b,i){b._odd=res[i]||null;});
}
/* The state medians arrive after the first draw: mark and draw again. */
window.cbOutlierRedraw=function(){if(cbLastBids&&cbLastBids.length)renderBids(cbLastBids,true);};
function renderBids(bids,keepLimit){
  if(!keepLimit)cbVisibleLimit=CB_PAGE_FIRST;
  if(window.CBGlance)CBGlance.clear();
  cbLastBids=bids;
  markBidOutliers(bids);
  if(!bids||!bids.length){results.innerHTML='<div class="cb-empty"><div class="cb-empty-icon" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><h2>No bids found</h2><p>Try a larger search radius or a different ZIP code.</p></div>';elevCount.textContent='0 elevators';currentElevators=[];return;}
  renderSeasonNote([]);
  var filtered=currentFilter==='all'?bids:bids.filter(function(b){return b.category===currentFilter;});
  /* The delivery filter is applied HERE, beside the commodity one, on purpose:
     everything downstream -- groupElevators, getNearestBid, the best-bid cards, the
     what-that-drive-is-worth calculator and the compare bar -- reads the set
     this function builds. Filtering once means the sort, the cards and the
     headline prices can never disagree about which delivery they are showing. */
  /* Withheld before anything ranks, previews or headlines them. */
  var implausible=filtered.filter(function(b){return !plausible(b);});
  if(implausible.length)filtered=filtered.filter(plausible);
  if(currentDelivery!=='all'){
    /* WHAT A MONTH FILTER CANNOT PLACE, IT SAYS OUT LOUD.
       A board posting "Fall 26" has not named October or November, so asking
       for October must not show it -- and must not make it disappear without a
       word either. Counted BEFORE the filter runs, named after it. */
    var seasonHeld=(currentDelivery==='harvest')?[]:filtered.filter(function(b){
      return !delKey(b)&&isHarvestSeason(b);
    });
    var seasonNames=[];
    seasonHeld.forEach(function(b){
      var n=(b.facility||'')+(townOf(b)?', '+townOf(b):'');
      if(n&&seasonNames.indexOf(n)<0)seasonNames.push(n);
    });
    filtered=filtered.filter(inDelivery);
    renderSeasonNote(seasonNames);
    if(!filtered.length){
      var lab=currentDelivery==='harvest'?'harvest delivery':delLabel(currentDelivery)+' delivery';
      results.innerHTML='<div class="cb-empty"><div class="cb-empty-icon" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><h2>No bids for '+escH(lab)+'</h2><p>Nobody within this radius is posting that delivery period yet. Try &#8220;Any delivery&#8221;, a wider radius, or check back closer to harvest.</p></div>';
      elevCount.textContent='0 elevators';currentElevators=[];return;
    }
  }
  if(!filtered.length){results.innerHTML='<div class="cb-empty"><div class="cb-empty-icon" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-search"/></svg></div><h2>No '+escH(currentFilter)+' bids found</h2><p>Pick All at the top, or try a different area.</p></div>';elevCount.textContent='0 elevators';currentElevators=[];return;}
  var elevators=groupElevators(filtered);
  elevators.sort(function(a,b){switch(currentSort){case 'best-cash':return(b.bestCash||0)-(a.bestCash||0);case 'best-basis':return((b.bestBasis!=null?b.bestBasis:-9999))-((a.bestBasis!=null?a.bestBasis:-9999));case 'name':return(a.facility||'').localeCompare(b.facility||'');default:return(a.distance!=null?a.distance:999)-(b.distance!=null?b.distance:999);}});  /* 0 mi is a distance: ||999 sent the elevator AT the ZIP to the end of the list (Riceville, 50466) */
  currentElevators=elevators;
  /* Saved elevators on screen are the compare pins (components/cb-myelev.js). */
  if(window.CBMyElev){if(!cbPinsHidden)pinnedKeys=CBMyElev.pinKeys(elevators,pinnedKeys).filter(function(k){return !cbPinsDropped[k];});CBMyElev.feed(elevators,myElevPick,function(){cbVisibleLimit=1e4;renderBids(cbLastBids,true);},function(){cbPinsHidden=false;pinnedKeys=CBMyElev.pinKeys(currentElevators,[]);openCompareModal();});}
  /* This search's middle basis vs the ZIP's state middle (components/cb-vs-state.js). */
  if(window.CBVsState&&window.cbRank)CBVsState.draw(elevators,{nearest:getNearestBid,cents:basisCents,contract:cbRank.contractKey,zip:(($('cb-zip')||{}).value||'').trim(),crop:currentFilter,delivery:currentDelivery});
  elevCount.textContent=elevators.length+' elevator'+(elevators.length!==1?'s':'');
  /* Per-elevator "as of" line removed — freshness is surfaced once
     in the status bar timer (cb-status-timer) so it doesn't repeat
     on every card. */
  /* cb-glance: the freshness scoreboard can narrow which cards are paged. */
  var pool=window.CBGlance?CBGlance.cardPool(elevators):elevators;
  var shown=pool.slice(0,cbVisibleLimit);
  /* cb-glance: basis coloured against this search's median, not by its sign. */
  var _tone=window.CBGlance?CBGlance.toneFn(filtered):null;
  _bhRows=[];                       /* rebuilt every render; indices are into THIS pass */
  var allDirect=shown.length>0&&shown.every(function(e){return e.via==='direct';});
  var html='<div class="cb-grid">';
  shown.forEach(function(elev){
    var cs=townOf(elev)+(townOf(elev)&&elev.state?', ':'')+(elev.state||''); /* precedence bug swallowed the state — printed 'Clayton,' (fixed 2026-07-20) */
    var isPinned=pinnedKeys.indexOf(elev.key)>=0;
    var murl=mapsUrl(dirName(elev),townOf(elev),elev.state);
    /* COMPACT CARD, 2026-10-07: name, town and miles in the title row with
       Call and Directions beside them; one column header per card; the crop
       named once per section, not on every row. */
    html+='<article class="elev-card'+(isPinned?' pinned':'')+'" data-elev-key="'+escH(elev.key)+'" aria-label="'+escH(elev.facility)+'">';
    html+='<div class="elev-head"><div class="elev-info"><div class="elev-name" title="'+escH(elev.facility)+'">'+escH(elev.facility)+'</div>';
    html+='<div class="elev-loc">'+escH(cs)+(elev.distance!=null?(cs?'\u00a0\u00b7 ':'')+'<span class="elev-dist">'+elev.distance.toFixed(0)+' mi</span>':'')+
      (elev.branch&&elev.branch!==elev.facility?' <span class="elev-branch">'+escH(tidyBranch(elev.branch))+'</span>':'')+'</div>';
    /* READ STRAIGHT FROM THIS ELEVATOR'S OWN BOARD, not licensed from a feed.
       The badge is a claim about provenance, so it is drawn only when a row on
       this card actually came from the elevator's own posting -- and not at
       all when every card on screen carries it, where it says nothing. */
    if(!allDirect)if(elev.via==='direct')html+='<div class="elev-direct" title="AGSIST reads this elevator\u2019s own posted bid board">direct from the elevator</div>';
    /* THE BOARD COULD NOT BE READ THIS RUN. Drawn under the provenance badge
       because it qualifies exactly that claim: the row did come from this
       elevator's own board, just not today's. */
    /* The elevator said it is closed. Its bids still show (the network has no
       closed state), so the card says so plainly, and only until closedUntil. */
    html+=portalBadge(elev.portal,Date.now());
    if(elev.unread)html+='<div class="elev-stale" title="AGSIST could not reach this elevator\u2019s board on the latest run. This is the last price it posted, confirm before hauling.">board not reached, call before you load</div>';
    /* chaos-2: a board read fine but not changed in over REMARK_SESSIONS trading days is not ranked; the card says so */
    else if(boardTooOld(elev))html+='<div class="elev-stale" title="This elevator\u2019s board has not changed in over '+cbRank.REMARK_SESSIONS+' trading days. Its basis is not carried onto today\u2019s futures and it is left out of Best and Worth the Drive.">board not updated in over '+cbRank.REMARK_SESSIONS+' trading days, call before you load</div>';
    /* Per-elevator stale flag: renders ONLY when the feed carries a real
       timestamp for this elevator AND it's >18h old — fresh or timestamp-less
       bids stay clean (the status-bar timer covers those). */
    /* A BOARD THAT HAS NOT MOVED SINCE FRIDAY IS NOT BROKEN ON A SUNDAY.
       The 18-hour rule is right for a feed that updates continuously and
       wrong for an elevator's board, which is posted once a day and not at
       all at weekends: every direct row would have carried this badge all
       weekend and on Monday morning, sitting beside a badge claiming it was
       read straight from the elevator.
       The honest question is not how many hours have passed but how many DAY
       SESSIONS have closed since the board last moved. None means this IS the
       board. One means it has not been touched since the last close, which is
       worth saying plainly rather than as a warning. Two or more is a warning. */
    /* AN ELEVATOR THAT POSTS ITS OWN BIDS (agsist.com/post) always says when it
       last saved them, in its own words of time: "Updated 6:10 AM Wed" (Oct 22).
       That time is when the manager pressed Save, even for a save that reached us
       late (subs worker v5.50), so an old price is plain to see. */
    if(elev.fromPortal&&elev.asOfT!=null){
      html+='<div class="elev-posted'+(mktSessionsClosedSince(elev.asOfT,new Date())>=2?' elev-stale':'')+'" title="When this elevator last saved its bids on AGSIST">Updated '+escH(portalWhen(elev.asOfT,Date.now()))+'</div>';
    }else if(elev.asOfT!=null){
      if(elev.via==='direct'){
        var _cl=mktSessionsClosedSince(elev.asOfT,new Date());
        if(_cl>=1){
          var _dd=new Date(elev.asOfT);
          /* A weekday only while it cannot mean two days: "Wed" for a board
             three weeks old reads as this Wednesday. Six days or more gets
             the date ("Sep 30"). */
          var _lbl=(Date.now()-elev.asOfT<6*864e5)?_dd.toLocaleDateString('en-US',{weekday:'short'})
                                                  :_dd.toLocaleDateString('en-US',{month:'short',day:'numeric'});
          html+='<div class="elev-posted'+(_cl>=2?' elev-stale':'')+'" title="'+
            (_cl>=2?'This board has not moved through '+_cl+' day sessions. Confirm before hauling'
                   :'The last board this elevator posted. The market has closed once since.')+
            '">'+(window.AgAsOf?AgAsOf.html(new Date(elev.asOfT),'bids'):'last posted '+_lbl)+'</div>';
        }
      }else{
        var _age=Date.now()-elev.asOfT;
        if(_age>18*3600e3){var _d=new Date(elev.asOfT);html+='<div class="elev-stale" title="This elevator\u2019s bid feed hasn\u2019t updated recently, confirm before hauling">'+(window.AgAsOf?AgAsOf.html(_d,'bids'):'bids quoted '+_d.toLocaleDateString('en-US',{month:'short',day:'numeric'}))+'</div>';}
      }
    }
    /* When the board was last read, once that is not today (a 13:45 read on a
       Monday morning) or a read slot has passed since (readLine). */
    if(elev.via==='direct'&&!elev.unread){var _rl=readLine(elev,Date.now());if(_rl)html+='<div class="elev-posted'+(_rl.indexOf('elev-read-late')>0?' elev-stale':'')+'">'+_rl+'</div>';}
    if(elev.pasted)html+=pastedMark(elev.pasted,'elev-stale');
    html+='</div><div class="elev-meta">';
    if(elev.phone)html+='<a class="elev-call-btn" href="tel:'+elev.phone.replace(/[^\d]/g,'')+'" aria-label="Call '+(elev.portal&&elev.portal.contactName?escH(elev.portal.contactName)+' at ':'')+escH(elev.facility)+' on '+escH(fmtPhone(elev.phone))+'" title="'+escH(fmtPhone(elev.phone))+'"><svg class="ic" aria-hidden="true"><use href="#i-phone"/></svg> Call'+(elev.portal&&elev.portal.contactName?' <span class="elev-who">'+escH(truncName(elev.portal.contactName,14))+'</span>':'')+'</a>';
    html+='<a class="elev-dir-btn" href="'+murl+'" target="_blank" rel="noopener" aria-label="Directions to '+escH(elev.facility)+'" title="Directions"><svg class="ic" aria-hidden="true"><use href="#i-map-pin"/></svg><span class="elev-btn-t"> Directions</span></a>';
    if(!window.CBMyElev)html+='<button class="pin-btn'+(isPinned?' pinned':'')+'" data-key="'+escH(elev.key)+'" aria-pressed="'+(isPinned?'true':'false')+'" aria-label="'+(isPinned?'Remove '+escH(elev.facility)+' from':'Add '+escH(elev.facility)+' to')+' comparison" title="Compare side by side">'+(isPinned?'&#10003;<span class="elev-btn-t"> Added</span>':'&#43;<span class="elev-btn-t"> Compare</span>')+'</button>';
    html+='</div></div>';
    html+=portalLines(elev.portal,!!elev.phone);
    /* Save (My elevators, components/cb-myelev.js; saved = compared) and the
       alert bell (components/cb-alerts.js owns the button, the form and the
       post). Keep both calls in any card rebuild. */
    html+='<div class="elev-acts">'+(window.CBMyElev?CBMyElev.saveBtn(elev):'')+(window.CBAlerts?CBAlerts.bell(elev):'')+'</div>';
    var firstSec=true;
    COMM_ORDER.forEach(function(cat){
      var catBids=elev.commodities[cat];if(!catBids||!catBids.length)return;
      catBids.sort(deliverySort);
      /* The grade most rows here carry is said once, in the section header;
         a row names its grade only when it differs from that. */
      var gc={},mainGrade='';
      catBids.forEach(function(b){var g=String(b.commodity||'').trim();gc[g]=(gc[g]||0)+1;if(!mainGrade||gc[g]>gc[mainGrade])mainGrade=g;});
      var plainName=new RegExp('^'+COMM_LABEL_MAP[cat].replace(/s$/,'')+'s?$','i').test(mainGrade);
      html+='<div class="comm-section">';
      /* One column header per card, above the first crop. */
      if(firstSec)html+='<div class="bid-row-labels"><span>Delivery</span><span>'+(cat==='other'?'Cash':'Cash/bu')+'</span><span><button class="basis-q" type="button" aria-label="What is basis? Select for an explanation.">Basis</button></span></div>';
      firstSec=false;
      html+='<div class="comm-header '+cat+'"><span class="comm-name">'+COMM_LABEL_MAP[cat]+(mainGrade&&!plainName?' <span class="comm-grade">'+escH(mainGrade)+'</span>':'')+'</span>';
      var strip=contractStrip(catBids);
      if(strip.length){
        html+='<span class="comm-fut" title="The futures each basis is quoted against, implied by this elevator&#39;s own cash minus its own basis. Not a quote feed.">';
        html+='<span class="comm-fut-l">Futures</span>';
        strip.forEach(function(e){html+='<span class="comm-fut-c" title="'+escH(e.sym)+'"><b>'+escH(e.label)+'</b> $'+fmtPx(e.price)+'</span>';});
        html+='</span>';
      }
      html+='</div>';
      html+='<div class="bid-rows">';
      catBids.forEach(function(bid,bi){
        var perTon=notPerBushel(bid);
        var p=perTon?null:ppu(bid.cashPrice);
        var cs2=p!=null?'$'+fmtPx(p):'-';
        var bf=perTon?{str:'-',cls:'flat'}:formatBasis(bid.basis,bid);
        var del=bid.deliveryMonth||bid.deliveryStart||'';
        var spot=isSpotDelivery(del,bid);
        var delHtml=spot?'<span class="bid-del-spot">SPOT</span>':'<span class="bid-del-fwd" title="'+escH(del)+'">'+escH(delShow(bid))+'</span>';
        var gradeTxt=String(bid.commodity||'').trim();
        var showGrade=gradeTxt&&gradeTxt!==mainGrade;
        var gradeHtml=(showGrade||perTon)?'<span class="bid-grade">'+(showGrade?escH(gradeTxt):'')+(perTon?(showGrade?' \u00B7 ':'')+'per ton, not per bushel':'')+'</span>':'';
        /* The tag says which contract this row's basis is against, and it is
           SUPPRESSED when it would only repeat the delivery month back at the
           reader -- a December delivery against December corn needs no note. */
        var ctag='';
        if(bid.symbol&&futuresOf(bid)!=null){
          /* "Nov '26 Soybeans" under the Soybeans heading says the crop twice;
             the crop word goes (a wheat class, "KCBT Red Wheat", stays). */
          var cl=contractLabel(bid).replace(/\s+(corn|soybeans?|beans)$/i,'');
          /* Wheat says which exchange: Dec wheat is KC, Chicago or MIAX, and
             a -50c HRW basis against Chicago is a different bid. */
          var wx=bid.category==='wheat'?wheatExch(bid):'';
          if(wx&&cl&&!/\b(kc|kcbt|chicago|cbot|miax|mgex|spring|red wheat)\b/i.test(cl))cl=wx+' '+cl;
          if(cl&&(wx||cl.toLowerCase()!==String(del).toLowerCase()))ctag='<span class="bid-fut-tag" title="Basis quoted against '+escH(bid.symbol)+'">&rarr; '+escH(cl)+'</span>';
        }
        var bhi='';
        if(bhSym(bid)&&bid.deliveryMonth){_bhRows.push({bid:bid,elev:elev});bhi=' data-bh-i="'+(_bhRows.length-1)+'"';}
        gradeHtml+=rowPostedMark(bid,elev);
        if(bf.odd)gradeHtml+='<span class="bid-grade bid-odd"'+(bid._odd?' title="'+escH(oddTitle(bid._odd))+'"':'')+'>Unusual basis, call before you haul</span>';
        html+='<div class="bid-row'+(bi>=3?' bid-xtra':'')+'"'+bhi+'><span class="bid-del-cell">'+delHtml+ctag+'</span><span class="bid-cash">'+cs2+'</span><span class="bid-basis '+((!perTon&&_tone&&_tone(bid))||bf.cls)+'">'+bf.str+basisMark(!perTon&&_tone&&_tone(bid))+'</span>'+gradeHtml+'</div>';
      });
      if(catBids.length>3)html+='<button class="bid-more" type="button" aria-expanded="false">+'+(catBids.length-3)+' more months &#9662;</button>';
      html+='</div></div>';
    });
    html+='</article>';
  });
  html+='</div>';
  /* The rest stay behind one honest button — 108 full cards made an 80,000px page. */
  if(pool.length>shown.length){
    html+='<div class="cb-more-wrap"><button class="cb-more-btn" id="cb-more-btn">Show '+Math.min(CB_PAGE_STEP,pool.length-shown.length)+' more elevators <span class="cb-more-n">('+shown.length+' of '+pool.length+' shown · sorted by '+(currentSort==='best-cash'?'best cash price':currentSort==='best-basis'?'best basis':currentSort==='name'?'name':'distance')+')</span></button></div>';
  }
  results.innerHTML=basisKey(html)+html;
  portalExpire(document);
  results.querySelectorAll('.bid-more').forEach(function(btn){btn.addEventListener('click',function(){var box=btn.closest('.bid-rows');var open=box.classList.toggle('bids-open');btn.setAttribute('aria-expanded',open?'true':'false');btn.innerHTML=open?'Show fewer &#9652;':btn.getAttribute('data-label')||btn.innerHTML;if(open)btn.setAttribute('data-label',btn.innerHTML);});});
  var moreBtn=document.getElementById('cb-more-btn');
  if(moreBtn)moreBtn.addEventListener('click',function(){cbVisibleLimit+=CB_PAGE_STEP;renderBids(cbLastBids,true);if(window.gaEvent)gaEvent('bids_show_more',{limit:cbVisibleLimit});});
  results.querySelectorAll('.pin-btn').forEach(function(btn){
    btn.addEventListener('click',function(e){e.stopPropagation();var key=btn.getAttribute('data-key');var card=btn.closest('.elev-card');if(window.CBMyElev){myElevToggle(key,btn,card);return;}if(pinnedKeys.indexOf(key)>=0){pinnedKeys=pinnedKeys.filter(function(k){return k!==key;});btn.classList.remove('pinned');btn.innerHTML='&#43;<span class="elev-btn-t"> Compare</span>';btn.setAttribute('aria-pressed','false');if(card)card.classList.remove('pinned');}else{if(pinnedKeys.length>=3){showToast('Up to 3 elevators can be compared at once.');return;}pinnedKeys.push(key);btn.classList.add('pinned');btn.innerHTML='&#10003;<span class="elev-btn-t"> Added</span>';btn.setAttribute('aria-pressed','true');if(card)card.classList.add('pinned');gaEvent('compare_pin',{count:pinnedKeys.length});}updateCompareBar();});
  });
  renderWTD();
  applyBasisHistory();
  if(window.CBGlance)CBGlance.update({bids:cbLastBids,elevators:elevators,crop:glanceCrop(),zip:zipInput.value,radius:parseInt(radiusSel.value,10)||50,snap:!!(cbLastBids[0]&&cbLastBids[0].snap)});
  syncGlanceBox();
}
/* The folded glance box is shown only when cb-glance.js drew something in it. */
function syncGlanceBox(){
  var box=$('cb-glance-box'),g=$('cb-glance');
  if(box)box.hidden=!g||g.style.display==='none'||!g.textContent.trim();
}
/* cb-glance: the crop the panels show -- the chip if it names one, else the drive calculator's. */
function glanceCrop(){return(currentFilter==='corn'||currentFilter==='soybeans'||currentFilter==='wheat')?currentFilter:wtdComm;}
if(window.CBGlance)CBGlance.init({delKey:delKey,bidPeriodPast:bidPeriodPast,isSpotDelivery:isSpotDelivery,monthFloorKey:monthFloorKey,harvestYear:harvestYear,
  ppu:ppu,plausible:plausible,notPerBushel:notPerBushel,isSpecialGrade:isSpecialGrade,basisUnusual:basisUnusual,basisUnclear:basisUnclear,basisCents:basisCents,
  groupElevators:groupElevators,townOf:townOf,bhLoadState:bhLoadState,bhLook:bhLook,bhSane:bhSane,bhOk:bhOk,bhSetFutures:bhSetFutures,
  rerender:function(){renderBids(cbLastBids);}});

/* ═══════════════════════════════════════════════════════════════════════════
 * THE BID NETWORK — elevators read straight from their own posted boards.
 *
 * WHY THIS EXISTS. Every bid on this page used to come from Barchart, which
 * collects bids by hosting the elevator's website: its coverage is bounded by
 * its client list, not by what elevators actually publish. dnilgis/bids reads
 * the boards themselves — 650-odd of them across eight platforms — and
 * publishes one merged feed on GitHub Pages with CORS already open.
 *
 * WHAT IT DOES NOT DO. It does not replace Barchart. It is merged in FRONT of
 * it, and on a duplicate OURS WINS, because ours is the elevator's own posting
 * and Barchart's is a copy of it. Everything else Barchart returns is kept.
 *
 * IT MUST NEVER BREAK THE PAGE. Every fetch below resolves to an empty set on
 * any failure — a 404, a timeout, a malformed shard, no network at all. If the
 * whole feed is down the page is exactly what it was before this block
 * existed. That is why fetchNetwork never rejects.
 * ═══════════════════════════════════════════════════════════════════════════ */
/* ── THE OFF SWITCH ────────────────────────────────────────────────────────
   Set this to false and the page is EXACTLY what it was before the bid network
   existed: Barchart only, no extra requests, no badge, no counter. One word,
   one file, no merge to unpick. It is here at the top where it can be found in
   a hurry rather than buried in a function.
   ?nonetwork=1 does the same thing for one page load, so the two can be
   compared side by side without deploying anything. */
var NET_ON = true;
var NET_DEBUG = false;
try {
  if (/[?&]nonetwork=1/.test(location.search)) NET_ON = false;
  /* ?netdebug=1 — the network says what it did and how long it took. The
     design fails soft on purpose, so without this a real failure (a CORS
     refusal, a 404, a hung host) is indistinguishable from "no elevators near
     you". This is the ten-second answer to "is it actually working". */
  if (/[?&]netdebug=1/.test(location.search)) NET_DEBUG = true;
} catch (e) {}
function netLog(){
  if(!NET_DEBUG||typeof console==='undefined')return;
  var a=['%c[bid network]','color:var(--gold);font-weight:700'];
  for(var i=0;i<arguments.length;i++)a.push(arguments[i]);
  console.log.apply(console,a);
}
var NET_BASE='https://dnilgis.github.io/bids/';
var NET_MAX_PLACES=60;      /* shards fetched per lookup; 60 covers 250 miles */
var NET_TIMEOUT_MS=2500;    /* one request */
/* THE WHOLE ATTEMPT, END TO END. fetchNetwork chains three requests, so
   per-request timeouts alone allowed a stalled feed to hold the page for
   3 x 6s = 18 seconds while Barchart's answer sat finished and unused.
   Whatever has arrived by this deadline is used; the rest is abandoned and
   the page renders. Measured worst case with this in place: ~3.5s, and the
   page is identical to today's either way. */
var NET_DEADLINE_MS=3500;

/* A fetch that gives up rather than hanging the page behind it.
   `ms` overrides the per-request limit. The search chain passes the long one:
   the page no longer waits on it (NET_DEADLINE_MS decides the first render),
   so the only thing a short limit did was throw away an index that was 80%
   downloaded on a slow phone -- after which the elevators it would have found
   never appeared at all. */
var NET_LATE_TIMEOUT_MS=20000;
function netGet(path,ms){
  var lim=ms||NET_TIMEOUT_MS;
  return new Promise(function(resolve){
    var done=false,t0=Date.now();
    var t=setTimeout(function(){
      if(!done){done=true;netLog('TIMED OUT after '+lim+'ms:',path);resolve(null);}
    },lim);
    fetch(NET_BASE+path,{cache:'default'}).then(function(r){
      if(!r.ok)netLog('HTTP '+r.status+' ('+(Date.now()-t0)+'ms):',path);
      return r.ok?r.json():null;
    }).then(function(j){
      if(!done){done=true;clearTimeout(t);
        if(j)netLog('ok ('+(Date.now()-t0)+'ms):',path);
        resolve(j);}
    }).catch(function(err){
      if(!done){done=true;clearTimeout(t);
        /* A CORS refusal arrives here as a TypeError with no status, and is
           the single most likely reason for this to do nothing on a real
           browser while every test passes. Name it. */
        netLog('FAILED ('+(Date.now()-t0)+'ms):',path,'-',String(err&&err.message||err),
               'if this says "Failed to fetch", the browser was not allowed to read it (CORS) or the host is unreachable');
        resolve(null);}
    });
  });
}

/* A ZIP TO A COORDINATE, WITHOUT SHIPPING THE WHOLE TABLE.
   41,917 centroids is 334 KB gzipped. Down a phone on a gravel road that is
   the wrong trade to answer one question, so the table is sharded on the first
   two digits: 54728 asks for zips/54.json, which is 4 KB. */
function netZipCoord(zip,ms){
  var z=String(zip||'').trim().slice(0,5);
  if(!/^\d{5}$/.test(z))return Promise.resolve(null);
  return netGet('data/zips/'+z.slice(0,2)+'.json',ms).then(function(tbl){
    if(!tbl)return null;
    var p=tbl[z];
    /* THE TABLE ARRIVED AND THIS ZIP IS NOT IN IT. That is an answer, not a
       failure: 00000 used to fall through to "No Bids Found" (or, with the
       other feed down, "the bids network had nothing near this ZIP"). */
    if(p==null)return{unknownZip:true};
    if(!Array.isArray(p)||p.length<2)return null;
    var lat=Number(p[0]),lon=Number(p[1]);
    if(!isFinite(lat)||!isFinite(lon))return null;
    /* 0,0 IS THE ATLANTIC. The builder drops these, but a coordinate that
       means "we did not know" must never travel as one that means Ghana. */
    if(lat===0&&lon===0)return null;
    return [lat,lon];
  });
}

/* Miles, because this page is in miles and the radius control says miles. */
function netDistanceMi(a,b){
  var R=3958.7613,rad=Math.PI/180;
  var dLat=(b[0]-a[0])*rad,dLon=(b[1]-a[1])*rad;
  var s=Math.sin(dLat/2)*Math.sin(dLat/2)+
        Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dLon/2)*Math.sin(dLon/2);
  return 2*R*Math.asin(Math.min(1,Math.sqrt(s)));
}

/* The nearest mappable places inside the radius, closest first. A place with
   no coordinate is not "at 0 miles"; it is not returned at all. */
function netPlacesWithin(index,coord,radiusMi,cap){
  if(!index||!Array.isArray(index.places)||!coord)return [];
  var out=[];
  index.places.forEach(function(p){
    if(!p||p.mappable===false)return;
    var lat=Number(p.lat),lon=Number(p.lon);
    if(!isFinite(lat)||!isFinite(lon))return;
    if(lat===0&&lon===0)return;
    if(!p.shard)return;
    var d=netDistanceMi(coord,[lat,lon]);
    if(d>radiusMi)return;
    out.push({shard:p.shard,distance:d,operator:p.operator,city:p.city,state:p.state,
              now:p.now||null,best:p.best||null,usd:!p.currency||p.currency==='USD'});
  });
  out.sort(function(x,y){return x.distance-y.distance;});
  return netRankPlaces(out,cap||NET_MAX_PLACES);
}
/* THE NEAREST SIXTY WAS THE WRONG SIXTY. Ames IA at 100 miles has 103 places
   in range; cutting by distance alone dropped POET Gowrie at 40 miles, the
   best corn bid in reach ($4.92), for sixty closer and weaker ones. The index
   already carries each place's nearest-delivery bid (`now`) and its top bid
   (`best`) per crop, so the budget is spent in two passes WITHOUT fetching
   anything extra: first the top NET_TOP_PER_CROP places per crop on either
   number, then the nearest, until the budget is used. Same request count as
   before; only which sixty changes. `list` must be sorted nearest first. */
var NET_TOP_PER_CROP=5;
function netRankPlaces(list,cap){
  if(list.length<=cap)return list;
  var pick={},n=0,crops={};
  list.forEach(function(p){
    if(!p.usd)return;
    ['now','best'].forEach(function(f){
      var o=p[f];if(!o)return;
      Object.keys(o).forEach(function(c){
        var v=o[c]&&o[c].cash;
        if(typeof v==='number'&&isFinite(v))(crops[f+'|'+c]=crops[f+'|'+c]||[]).push({p:p,v:v});
      });
    });
  });
  Object.keys(crops).forEach(function(k){
    /* Stable on ties, so the nearer of two equal bids wins the slot. */
    crops[k].sort(function(a,b){return b.v-a.v;}).slice(0,NET_TOP_PER_CROP).forEach(function(e){
      if(!pick[e.p.shard]&&n<cap){pick[e.p.shard]=true;n++;}
    });
  });
  list.forEach(function(p){if(!pick[p.shard]&&n<cap){pick[p.shard]=true;n++;}});
  return list.filter(function(p){return pick[p.shard];});
}

/* A MERGED BID BECOMES A ROW THIS PAGE ALREADY KNOWS HOW TO DRAW.
   The shapes differ in three ways that matter and nowhere else: our `crop` is
   already bucketed but is re-derived through classify() anyway so one rule
   governs both feeds; our basis is per-bushel dollars, which is what the page
   expects; and our distance is computed here because the feed does not know
   where the reader is standing. */
/* A STATE THAT IS NOT A US STATE IS NOT A US BID. A blank state is kept (the
   feed does not always carry one); "ON" is not. */
var US_STATES_OK='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
function usScope(st){var t=String(st||'').trim().toUpperCase();return !t||US_STATES_OK.indexOf(t)>=0;}
/* THE CONTRACT A NETWORK ROW'S BASIS IS AGAINST, from futuresMonth.
   22,043 network rows, none with futuresSymbol; futuresMonth carries a ticker
   (ZCZ26, ZCZ6, KEZ26, MWEZ26), a DTN ticker (@C6Z, @KW6Z), or a month
   ("December 2026", "Dec 26", "Dec 26 KCBT Red Wheat"). A ticker becomes the
   symbol and its month is spelled out for the label; a month name is both.
   A bare number (a few boards put the futures PRICE in this field) is not a
   contract and gives nothing. contractStrip() keys on the symbol per
   elevator, so one board's rows group on one contract however it is written.
   The basis history (scripts/build_basis_history.py) is baked from the
   licensed feed only, so these symbols never meet a key written another way. */
function netContract(b){
  var MON={F:'Jan',G:'Feb',H:'Mar',J:'Apr',K:'May',M:'Jun',N:'Jul',Q:'Aug',U:'Sep',V:'Oct',X:'Nov',Z:'Dec'};
  var raw=String(b&&(b.futuresSymbol||b.futuresMonth)||'').trim();
  if(!raw||!/[A-Za-z]/.test(raw)||/^\d/.test(raw))return{symbol:'',month:''};
  var t=raw.toUpperCase(),m;
  if((m=/^([A-Z]{1,3})([FGHJKMNQUVXZ])(\d{1,2})$/.exec(t))){
    var yy=m[3].length===1?'2'+m[3]:m[3];     /* ZCZ6 is ZCZ26, as normSym() reads it */
    return{symbol:m[1]+m[2]+yy,month:MON[m[2]]+' 20'+yy};
  }
  if((m=/^@([A-Z]{1,3})(\d)([FGHJKMNQUVXZ])$/.exec(t)))
    return{symbol:t,month:MON[m[3]]+' 202'+m[2]};
  return{symbol:raw,month:raw};
}
/* A PASS NOT ASKED IS NOT A FAILED READ (2026-10-17). The bids
   repo flags a row stale whenever its board was not read on the latest pass:
   "refused" or "broken" (the read failed) or "skipped" (not asked: Landus is
   read 5 boards a pass, NEW Cooperative answers most passes with a bot check).
   A skipped row whose board was last read successfully within HELD_SKIP_H
   counts as read, and shows its own times, never the page's. Refused and
   broken never do. The same rule as scripts/fetch_bids.py held_skip_row(),
   measured here from the reader's clock, which is never earlier than the
   snapshot, so it is the stricter of the two. */
var HELD_SKIP_H=6;
function heldSkip(b,now){
  if(!b||b.sourceStatus!=='skipped')return false;
  var c=Date.parse(String(b.checkedAt||''));
  if(!isFinite(c))return false;
  var h=((now!=null?now:Date.now())-c)/36e5;
  return h>=-0.25&&h<=HELD_SKIP_H;
}
function netRowsFrom(shard,distanceMi){
  if(!shard||!Array.isArray(shard.bids))return [];
  var rows=[],nonUsd=0;
  shard.bids.forEach(function(b){
    if(!b)return;
    var cash=(typeof b.cash==='number'&&isFinite(b.cash))?b.cash:null;
    /* NOT `parseFloat(x)||null`. A FLAT basis is zero and zero is falsy, and
       that bug already shipped once on this page: it published the strongest
       basis on a board as "unknown" and sorted it below minus eighty cents. */
    var basis=(typeof b.basis==='number'&&isFinite(b.basis))?b.basis:null;
    if(cash===null&&basis===null)return;
    var held=heldSkip(b);
    /* A PRICE IN ANOTHER CURRENCY IS NOT A PRICE THIS PAGE CAN DRAW.
       The feed declares it; this function did not read it, and the render is
       '$'+price. Sixteen Ontario rows in Canadian dollars were reaching US ZIP
       searches: at 48161 Monroe MI, default radius, ADM Maidstone showed as
       BEST WHEAT at $8.85 against ADM Toledo at $7.13, and the banner offered
       $2,019 of net gain that was entirely the exchange rate. Dropped rather
       than converted: there is no rate on this page and inventing one is
       worse than leaving the elevator out of a US ZIP search. */
    if((b.currency||'USD')!=='USD'||!usScope(b.state||shard.state)){nonUsd++;return;}
    rows.push({
      facility:b.operator||shard.operator||'Unknown',
      /* The shard header carries the branch too (2026-10-07), so a facility
         split off a shared town key keeps its own card even if a row lacks it. */
      branch:b.branch||shard.branch||'',
      city:b.city||shard.city||'',
      /* 2026-10-06: the town to PRINT when `city` is an elevator's name
         ("Walsh Grain"). Published on the shard header by dnilgis/bids, only
         from a ZIP or geocode table; empty otherwise. `city` stays the key. */
      town:shard.town||'',
      state:b.state||shard.state||'',
      /* The place's ZIP, so a delivery-point label ("ADM DSM") can be given
         its town by cbRank.placeTown(). Never printed. */
      zip:String(b.zip||'').slice(0,5),
      distance:(typeof distanceMi==='number'&&isFinite(distanceMi))?distanceMi:null,
      /* The elevator's own number from its source file, published on the
         shard header by dnilgis/bids. Empty when the source has none. */
      phone:String(shard.phone||b.phone||''),
      /* Hours, contact name, note and closed-until, only on shards of
         elevators that post through agsist.com/post. Null for every other. */
      portal:portalInfo(shard.info),
      /* Posted through agsist.com/post at all (even with no hours or note): the card says when it last saved. */
      fromPortal:!!(shard.info&&typeof shard.info==='object'&&!Array.isArray(shard.info)),
      commodity:b.commodity||'',
      cashPrice:cash,
      basis:basis,
      deliveryMonth:b.delivery||'',
      deliveryStart:'',
      /* WHICH CONTRACT. The network has never published futuresSymbol; the
         contract is in futuresMonth, written however the board wrote it. */
      symbol:netContract(b).symbol,
      basisMonth:netContract(b).month,
      futRaw:String(b.futuresMonth||''),
      /* a held row carries its own board's times (heldSkip) */
      asOf:(held?(b.pricedAt||b.checkedAt):(shard.pricedAt||shard.checkedAt))||'',
      /* NO ELEVATOR-SIDE TIME, NO "POSTED". The network stamps pricedAt with
         the read that first saw a price, unless the board states when it
         posted; when pricedAt is the read itself (equal to checkedAt) or is
         missing, the time is when AGSIST read the board, and the card says
         "Read 8:40 pm". 1,985 of 2,094 boards carried no posted time on
         2026-10-15. */
      asOfRead:held?readTimeOnly(b.pricedAt,b.checkedAt):readTimeOnly(shard.pricedAt,shard.checkedAt),
      /* When AGSIST last read this board (a held row: its own last read). The
         card says it when that is not today, and marks the price old once the
         schedule's withdrawal line has passed (readPastLine). */
      readAt:(held?b.checkedAt:shard.checkedAt)||'',
      /* The board's platform, when the shard names it: partner feeds and
         emailed boards are not read on the schedule (readScheduled). */
      platform:String(b.platform||shard.platform||''),
      category:classify(b.commodity||b.crop||''),
      /* THE SEASON THE FEED ALREADY WORKED OUT, CARRIED RATHER THAN REDERIVED.
         An elevator's delivery label is often a season, not a month: Flash
         Grain of Thorp, Wisconsin posts "Fall 26", "Fall 27", "Fall 28" and
         nothing else. delKey() rightly refuses to guess a month out of that,
         and this field was not carried, so those rows had no month key AND no
         season -- and inDelivery() dropped every one of them the moment a
         delivery period was chosen. dnilgis/bids classifies the label when it
         builds the shard (period "newcrop-2026", periodVia "season"), so the
         answer is in the bytes already and only had to be brought across. */
      deliveryPeriod:b.period||'',
      /* WHETHER THIS ROW'S BOARD WAS ACTUALLY READ THIS RUN. The feed has
         published both fields all along and this page read neither, so 122
         rows whose read had failed were drawn as ordinary live prices under a
         badge claiming they came straight from the elevator. */
      stale:b.stale===true&&!held,
      /* The feed's own flag that this board's basis sits far from the other boards on its contract
         (data/bids.json basisOdd; Riceville IA soybeans +$1.40 against an Iowa middle near -$0.65).
         Marked, never ranked: the Best cards and the day's best basis skip it (basisUnusual). */
      basisOdd:b.basisOdd===true,
      held:held,
      sourceStatus:b.sourceStatus||'',
      /* THE FEED'S OWN ANSWER TO "HAS THIS MONTH GONE", WHEN IT HAS ONE.
         Published by dnilgis/bids from 2026-09-23. Null until the merge next
         runs, and deliveryRank() derives it from the key meanwhile -- a field
         that is only sometimes there must never be the only thing consulted. */
      periodPast:(b.periodPast===true||b.periodPast===false)?b.periodPast:null,
      via:'direct',
      /* A BOARD PASTED BY HAND (dnilgis/bids rows with pasted: true, 2026-10-20): the
         site will not let the reader in, so the owner pastes their public page. Held
         up to 7 days and stamped "Last updated" once older than 14 hours. */
      pasted:b.pasted===true?(b.pastedAt||b.checkedAt||''):''
    });
  });
  if(nonUsd)netLog('withheld',nonUsd,'row(s) not priced in USD at',shard.operator||shard.place||'(unnamed board)');
  return rows;
}

function netPlain(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');}

/* Never rejects. Resolves to an empty result on any failure at all.
   `late` (optional) is a holder: the inner chain records its own answer on it
   (late.done, late.result) and calls late.onSettle(result) if that is set. */
function fetchNetwork(zip,radiusMi,late){
  var empty={rows:[],places:0,duplicatesResolved:0,nationalPlaces:null,failed:true};
  /* Off means off: no request is made at all, not merely ignored. */
  if(!NET_ON)return Promise.resolve(empty);
  /* THE DEADLINE DECIDES THE FIRST RENDER, NOT WHAT THE PAGE EVER SHOWS.
     Whichever settles first is what the page draws first. The inner chain is
     KEPT: it used to be dropped here forever, so on a 1.6 Mbps phone the
     177 KB index finished a second after the deadline and the elevators it
     named never appeared. Now the caller is told when it lands. */
  var inner=_fetchNetworkInner(zip,radiusMi,empty);
  if(late)inner.then(function(r){
    late.done=true;late.result=r;
    if(typeof late.onSettle==='function')late.onSettle(r);
  });
  return Promise.race([
    new Promise(function(res){setTimeout(function(){res(empty);},NET_DEADLINE_MS);}),
    inner
  ]);
}
function _fetchNetworkInner(zip,radiusMi,empty){
  var T=NET_LATE_TIMEOUT_MS;
  return netZipCoord(zip,T).then(function(coord){
    if(!coord)return empty;
    if(coord.unknownZip)return {rows:[],places:0,duplicatesResolved:0,nationalPlaces:null,unknownZip:true};
    return netGet('data/merged-index.json',T).then(function(index){
      if(!index)return empty;
      if(window.cbRank)cbRank.learnTowns(index);
      var national=(index.counts&&index.counts.places)||null;
      var near=netPlacesWithin(index,coord,radiusMi||50,NET_MAX_PLACES);
      if(!near.length)return {rows:[],places:0,duplicatesResolved:0,nationalPlaces:national};
      /* A SHARD THAT DID NOT LOAD IS NOT AN ELEVATOR WITH NO BIDS (chaos-7).
         A 404, a cut-off file or an empty {} comes back here as null or with
         no bids list. When most of the places the index lists in range fail
         like that, the page says it could not load the bids (with Retry),
         not that the area has none. */
      var bad=0;
      return Promise.all(near.map(function(p){
        return netGet('data/'+p.shard,T).then(function(s){
          if(!s||!Array.isArray(s.bids)){bad++;return [];}
          return netRowsFrom(s,p.distance);
        });
      })).then(function(lists){
        var rows=[],places=0;
        lists.forEach(function(l){if(l.length){places++;rows=rows.concat(l);}});
        var out={rows:rows,places:places,duplicatesResolved:0,nationalPlaces:national,shardsBad:bad,shardsAsked:near.length};
        if(bad*2>near.length)out.failed=true;
        return out;
      });
    });
  }).catch(function(){return empty;});
}

/* THE NETWORK IS THE ONLY SOURCE, AND IT CANNOT BREAK THE PAGE: it
   contributes whatever it has, including nothing. */
var cbNetStats={places:0,rows:0,duplicatesResolved:0,nationalPlaces:null};
/* SAY HOW MANY OF THESE CAME STRAIGHT FROM THE ELEVATOR.
   This was computed on every search and rendered nowhere — dead from the day
   it was written, and invisible to every check that was not a real browser.
   It is the one line on the page that explains what makes it different from
   the five elevators AgWeb will show for free, so it should be on it. */
function renderNetStats(){
  renderNetworkNote();
  var el=document.getElementById('cb-net-stats');
  if(!el)return;
  if(!cbNetStats.places){el.style.display='none';el.textContent='';return;}
  /* One short phrase on the one status line. The detail is in the title. */
  /* Every elevator on screen is read direct, and "25 elevators \u00b7 25 read
     direct" read as a second count. */
  el.textContent='each read from its own board';
  /* Dec 6: no national places tally in the title; the site prints one elevator count, from the one counts file. */
  el.title='AGSIST reads these elevators\u2019 own posted bid boards, rather than licensing them from a feed.';
  el.style.display='';
}

/* ONE SENTENCE, AND ONLY WHEN IT IS TRUE OF THIS SEARCH.
   A banner that appears whether or not the reader can see the thing it
   announces is an advert. This is drawn only when at least one elevator on
   the page was read from its own board, and it names how many. */
function renderNetworkNote(){
  var p=document.getElementById('cb-network-note'),
      t=document.getElementById('cb-network-note-text');
  if(!p||!t)return;
  if(!cbNetStats.places){p.style.display='none';return;}
  t.textContent=cbNetStats.places+' of the elevators below '+
    (cbNetStats.places===1?'is':'are')+
    ' read straight from their own posted board, marked '+
    '\u201Cdirect from the elevator\u201D. ';
  p.style.display='';
}
/* netFailed is not needed any more: the only two reasons a search ends with
   no rows are an unknown ZIP and a network that could not be read. */
function feedHuman(err){
  var msg=String(err);
  return msg.indexOf('zip unknown')>=0?'ZIP not recognized. Check the number.':
         msg.indexOf('network unreachable')>=0?'Couldn’t reach the elevator boards just now. Try again shortly.':
         'Could not load bids. Try again.';
}
/* callback may be called a SECOND time, with a fourth argument {late:true},
   when the bids network answers after the first render (see fetchNetwork). */
var cbSearchSeq=0;
function fetchBids(zip,radius,callback){
  var seq=++cbSearchSeq,late={};
  var net=fetchNetwork(zip,radius||50,late);
  net.then(function(n){
    n=n||{rows:[],places:0,nationalPlaces:null};
    /* The network can finish after the deadline won the race, but the real
       answer is already here. Use it. */
    if(late.done&&late.result&&!late.result.failed&&late.result.rows.length>=n.rows.length)n=late.result;
    var shown=false;
    var deliver=function(n,isLate){
      if(seq!==cbSearchSeq)return;
      var rows=n.rows.slice();
      cbNetStats={places:n.places,rows:n.rows.length,duplicatesResolved:0,nationalPlaces:n.nationalPlaces};
      netLog(isLate?'LATE result:':'result:',n.places+' places, '+n.rows.length+' rows; the page will draw '+rows.length,
             NET_ON?'':'(NETWORK IS SWITCHED OFF)');
      if(!rows.length){
        if(isLate)return;
        cbNetStats={places:0,rows:0,duplicatesResolved:0,nationalPlaces:null};
        /* Nothing came back AND the only source did not answer: say so.
           "No bids found" would tell the reader there are none near them. */
        var bad=n.unknownZip?'zip unknown':(n.failed?'network unreachable':null);
        shown=true;
        callback(bad?new Error(feedHuman(bad)):null,[]);
        return;
      }
      renderNetStats();
      var wasShown=shown;shown=true;
      callback(null,rows,
        (n.failed&&n.shardsBad?n.shardsBad+' of the '+n.shardsAsked+' elevator boards near you did not load. Showing the ones that did; Retry for the rest.':null),
        (isLate&&wasShown)?{late:true}:undefined);
    };
    if(!late.done&&NET_ON){
      /* THE NETWORK IS STILL DOWNLOADING. "No Bids Found" now would be a
         claim the page cannot make yet, so the search waits for it -- up to
         8 s more -- before saying so (and still draws it if it lands after
         that). */
      var hold=null;
      late.onSettle=function(r){
        if(hold){clearTimeout(hold);hold=null;}
        if(r&&r.rows&&r.rows.length)deliver(r,true);
        /* r, not n: an unknown ZIP or an unreachable network is said as soon
           as the chain knows it, never after the 8 s hold. */
        else if(!shown)deliver(r||n,false);
      };
      /* With a saved snapshot for this search the error path draws it, dated,
         so there is nothing false to avoid and no reason to make anyone wait. */
      var snap=false;
      try{snap=!!(window.CBGlance&&CBGlance.snapshot(zip,radius||50));}catch(e){}
      if(!snap){
        hold=setTimeout(function(){hold=null;if(!shown)deliver(n,false);},8000);
        return;
      }
    }
    deliver(n,false);
  });
}

function renderDegraded(msg){
  var el=document.getElementById('cb-degraded');
  if(!el)return;
  if(!msg){el.style.display='none';el.textContent='';return;}
  el.textContent=msg;
  el.style.display='block';
}

var _annEl=null;
function announce(txt){
  // v2 (panel): results/errors/empty states were silent to screen readers —
  // one persistent live region, in the DOM from load, announces every state.
  if(!_annEl)_annEl=document.getElementById('cb-live');
  if(!_annEl){_annEl=document.createElement('div');_annEl.setAttribute('aria-live','polite');_annEl.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';document.body.appendChild(_annEl);}
  _annEl.textContent=txt;
}
function doSearch(zip){
  zip=(zip||zipInput.value||'').trim().replace(/\D/g,'');
  if(zip.length<5){zipInput.style.borderColor='var(--red,#ef4444)';setTimeout(function(){zipInput.style.borderColor='';},1500);zipInput.focus();announce('Enter a 5-digit ZIP code.');return;}
  zipInput.value=zip;zipInput.style.borderColor='';
  cbSearchStarted=true;
  goBtn.disabled=true;goBtn.textContent='Searching\u2026';
  bestSec.style.display='none';internalLinks.style.display='none';
  /* aria-busy, because the skeleton is four empty divs: a screen reader
     navigating into the results region during a search found nothing at all
     and no way to tell a slow search from a finished empty one. */
  results.setAttribute('aria-busy','true');
  /* A SAVED ZIP HOLDS ITS ROOM FROM THE FIRST PAINT (Nov 19, 2026): #cb-wait, shown by the head's cb-zip class, sits
     where the bids appear and runs past the fold, so the first answer moves nothing on screen. A second skeleton
     under it would only push the page around. */
  var held=document.getElementById('cb-wait');
  results.innerHTML=(held&&!hasSearched&&document.documentElement.classList.contains('cb-zip'))?'':
    '<div class="cb-skeleton"><div class="cb-skel"></div><div class="cb-skel"></div><div class="cb-skel"></div><div class="cb-skel"></div></div>';
  var radius=parseInt(radiusSel.value,10)||50;
  gaEvent('bids_search',{zip:zip,radius:radius});
  announce('Searching for bids near '+zip+'\u2026');
  var onBids=function(err,bids,warn,lateInfo){
    var isLate=!!(lateInfo&&lateInfo.late),elevBefore=isLate?currentElevators.length:0,pinsBefore=pinnedKeys.slice();
    /* first: this phone's last look at this ZIP, drawn while the live read runs (below) */
    var isFirst=!!(lateInfo&&lateInfo.first);
    if(!isFirst)liveShown=true;
    var hw=document.getElementById('cb-wait');if(hw&&hw.parentNode)hw.parentNode.removeChild(hw);
    if(!isFirst){goBtn.disabled=false;results.removeAttribute('aria-busy');}
    /* the live answer after a last look takes the same room: what the last look drew keeps its height (held below) */
    if(!isFirst&&lookShown)holdLookRoom();
    renderDegraded(null);
    /* cb-glance: the network failed -- fall back to the last network snapshot this phone saved, dated. */
    if(err&&!bids.length&&window.CBGlance){var _sn=CBGlance.snapshot(zip,radius);if(_sn){err=null;bids=_sn.rows;warn=_sn.note;}}
    if(err&&!bids.length){
      goBtn.textContent=hasSearched?'\u21BB Refresh':'Search';
      /* THE HEADER CANNOT KEEP CLAIMING ELEVATORS THE PAGE IS NOT SHOWING.
         This branch used to return before touching the status bar, so a
         failed Refresh left “59 elevators · 59 read direct” sitting directly
         above “Unable to Load Bids”, with every filter still enabled. */
      statusBar.style.display='none';
      toolbar.style.display='none';
      if(wtdPanel)wtdPanel.hidden=true;
      syncGlanceBox();
      cbNetStats={places:0,rows:0,duplicatesResolved:0,nationalPlaces:null};
      renderNetStats();
      results.innerHTML='<div class="cb-empty"><div class="cb-empty-icon" aria-hidden="true"><svg class="ic" aria-hidden="true"><use href="#i-triangle-alert"/></svg></div><h2>'+(/^ZIP not recognized/.test(err.message)?'ZIP Not Recognized':'Unable to Load Bids')+'</h2><p>'+escH(err.message)+'</p><p><button type="button" class="cb-go" id="cb-retry" style="min-height:44px;padding:.5rem 1.4rem">Retry</button></p></div>';
      /* NOT an inline onclick. doSearch lives inside this file’s IIFE under
         ‘use strict’ and is not on window, so onclick="doSearch()" threw
         ReferenceError and the only way out of the error state did nothing. */
      var rb=document.getElementById('cb-retry');
      if(rb){rb.addEventListener('click',function(){doSearch();});rb.focus();}
      /* Nov 4, 2026 (site panel): the one failure path (components/bids-fallback.js). Counted, and the
         nearest baked town page is linked with its time, so the page is not a dead end. */
      if(!/^ZIP not recognized/.test(err.message)&&window.AgBidsFallback){
        var bk=document.createElement('p');bk.className='cb-baked';bk.hidden=true;
        var ce=results.querySelector('.cb-empty');if(ce)ce.appendChild(bk);
        try{AgBidsFallback.line(bk,zip,'cash-bids','failed');}catch(x){}
      }
      cbFirstResultsDone();
      announce('Error: unable to load bids. '+err.message);return;
    }
    if(warn)renderDegraded(warn);
    else if(!isFirst&&lookShown&&!err){var dg=document.getElementById('cb-degraded');
      if(dg){dg.textContent='Live bids loaded '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Chicago'}).replace(/\s(AM|PM)$/,function(m,x){return ' '+x.toLowerCase();})+' CT. Each card says when its elevator posted.';dg.style.display='block';}}
    hasSearched=true;
    lastFetchTime=new Date();
    /* A late answer can land inside these 400 ms; its own line then replaces
       this one rather than being overwritten by a count that is already old. */
    clearTimeout(cbAnnTimer);
    if(!isLate)cbAnnTimer=setTimeout(function(){ announce((bids.length||0)+' elevator listings loaded. Results below.'); }, 400);
    /* Nov 4, 2026: both saved-place keys at once (components/saved-place.js), so home, rent and ARC/PLC start at this ZIP too. */
    try{if(window.AgSavedPlace){AgSavedPlace.save(zip);AgSavedPlace.full();}else localStorage.setItem('agsist_zip',zip);}catch(e){}
    if(!isFirst)goBtn.textContent='\u21BB Refresh';
    currentBids=bids;pinnedKeys=isLate?pinsBefore:[];if(!isLate){cbPinsHidden=false;cbPinsDropped={};cbPinsQuiet=true;}
    if(window.CBGlance&&!isLate)CBGlance.newSearch();
    /* Built from the bids that just arrived, not from a hardcoded list of
       months: a radius with no new-crop bids in it must not offer a
       new-crop option that returns nothing. */
    syncDeliveryOptions(bids);
    /* NOTHING IN RANGE. The page used to draw "0 elevators", a Watch button,
       three empty Best cards, Delivery and Sort over "No Bids Found". More ZIPs land here, so it says
       what was searched, what the network is, and offers the wider radius in
       one tap. */
    if(!bids.length){
      statusBar.style.display='none';toolbar.style.display='none';bestSec.style.display='none';
      if(wtdPanel)wtdPanel.hidden=true;
      if(window.CBAlerts)CBAlerts.zipPanel('',0);
      currentElevators=[];
      syncGlanceBox();
      internalLinks.style.display='block';
      var wider=[100,250].filter(function(r){return r>radius;});
      results.innerHTML='<div class="cb-empty"><h2>No current bids within '+radius+' mi of '+escH(zip)+'</h2>'+
        '<p>None of the elevators the AGSIST network reads has a bid posted in that range right now. The network reads only elevators that post their bids online, so some areas have few or none.</p>'+
        (wider.length?'<p class="cb-empty-acts">'+wider.map(function(r){return '<button type="button" class="cb-go cb-wider" data-r="'+r+'" style="min-height:44px;padding:.5rem 1.1rem;margin:.25rem">Search '+r+' mi</button>';}).join('')+'</p>':'')+
        '<p><a href="#internal-links-block">Browse bids by state</a></p></div>';
      Array.prototype.forEach.call(results.querySelectorAll('.cb-wider'),function(b){
        b.addEventListener('click',function(){radiusSel.value=b.getAttribute('data-r');doSearch(zip);});
      });
      cbFirstResultsDone();
      announce('No current bids within '+radius+' miles of '+zip+'.');
      try{var p0=new URLSearchParams(window.location.search);p0.set('zip',zip);p0.set('r',radius);history.replaceState(null,'','?'+p0.toString());}catch(e){}
      return;
    }
    statusBar.style.display='flex';var _cn=document.getElementById('cb-confirm-note');if(_cn)_cn.style.display='block';toolbar.style.display='flex';internalLinks.style.display='block';
    if(wtdPanel)wtdPanel.hidden=false;
    statusLbl.textContent='within '+radius+' mi of '+zip;
    if(window.CBAlerts)CBAlerts.zipPanel(zip,radius); /* ZIP price alert, components/cb-alerts.js */
    /* Wire the freshness timer to lastFetchTime — ticks every 30s.
       Falls back gracefully if loader.js timer module didn't load. */
    var srcEl=document.getElementById('cb-status-source');
    var tmrEl=document.getElementById('cb-status-timer');
    /* FRESHNESS IS THE AGE OF THE BOARDS, NOT OF THIS FETCH. The timer used to
       be set to the moment the browser asked, so "Bids pulled just now" sat
       above a board that could be days old. It now counts from the OLDEST
       posted time on any row on screen, and says so. Rows with no posted time
       are not counted; if none has one, no age is claimed at all. */
    var oldestT=null;
    bids.forEach(function(b){var t=Date.parse(b.asOf||'');if(!isNaN(t)&&(oldestT==null||t<oldestT))oldestT=t;});
    if(window.AgAsOf&&tmrEl&&srcEl&&oldestT!=null){
      /* One stamp, the same as every page's: the OLDEST board on screen. */
      tmrEl.innerHTML=AgAsOf.html(new Date(oldestT),'bids',{prefix:'Oldest board updated'});
      tmrEl.style.display='inline-flex';
      srcEl.style.display='none';
    }else if(window.agsistTimer&&tmrEl&&srcEl&&oldestT!=null){
      window.agsistTimer.set(tmrEl,{mode:'since',target:new Date(oldestT).toISOString(),label:'oldest board'});
      tmrEl.style.display='inline-flex';
      srcEl.style.display='none';
    }else if(tmrEl&&srcEl){
      tmrEl.style.display='none';
      srcEl.textContent='Board times not posted';
      srcEl.style.display='';
    }
    updateMarketBadge();
    netZipCoord(zip).then(function(c){
      if(!c)return;
      window.__agsistZipCoord={lat:c[0],lon:c[1],zip:zip};
      try{window.dispatchEvent(new CustomEvent('agsist-zip',{detail:window.__agsistZipCoord}));}catch(e){}
    });
    /* THE TITLE NAMES THE PLACE THE READER SEARCHED, never the nearest row's
       city: a network row's "city" is often a board label ("ADM Mankato",
       "TCG Bids") and that was printed in the title and the h1. */
    var titleLoc=(detectedLabel&&detectedZip===zip)?detectedLabel:('ZIP '+zip);
    document.title='Cash Bids Near '+titleLoc+' | AGSIST';
    currentFilter=preFilter;
    syncFilterBar(currentFilter);
    renderBids(currentBids);
    renderBestBids(currentElevators);
    if(!isFirst&&lookShown)applyLookCards();
    renderEarnings();
    updateCompareBar();
    cbFirstResultsDone();
    if(isLate){
      /* THE SAME LIVE REGION, ONE SHORT LINE. Only when it added something. */
      var added=currentElevators.length-elevBefore;
      if(added>0)announce(added+' more elevator'+(added===1?'':'s')+' added. '+bids.length+' elevator listings in all.');
      else announce('Live bids loaded. '+bids.length+' elevator listings.');
      return;
    }
    if(isFirst)return;
    gaEvent('bids_loaded',{zip:zip,radius:radius,elevators:currentElevators.length,bids:bids.length});
    try{var p=new URLSearchParams(window.location.search);p.set('zip',zip);p.set('r',radius);history.replaceState(null,'','?'+p.toString());}catch(e){}
  };
  /* THE LAST LOOK FIRST (Nov 19, 2026). A returning reader's first screen used to be an empty skeleton for the seconds
     the live read takes. When this phone holds its last network read for this ZIP (CBGlance.snapshot: at most a week
     old, network rows only), those bids are drawn at once, each card with its own posted time, under one line that
     says when they were saved; the live read replaces them when it lands. Only on the first search of the visit. */
  /* Nov 19, 2026 (review): only a last look from the last FIRST_LOOK_MAX_MS draws first; an older one could be read as
     today's price. It is not drawn: the held room and the live read cover it (the failure path still offers it, dated). */
  var lookShown=false,liveShown=false;
  releaseLookRoom();
  if(!hasSearched&&window.CBGlance){
    var first=null;try{first=CBGlance.snapshot(zip,radius);}catch(e){first=null;}
    var age=first?Date.now()-(+first.savedAt||0):-1;
    if(first&&first.rows&&first.rows.length&&age>=0&&age<=FIRST_LOOK_MAX_MS){
      /* drawn once the page's other parts (the deferred Watch button, cb-alerts.js) are in, so the status line is the
         size the live one will be; the held room shows until then. Never over a live answer that came first. */
      var paintLook=function(){
        if(liveShown||cbSearchSeq>seq0)return;
        var fr=first.rows.map(function(b){var o={};for(var k in b)o[k]=b[k];o.stale=false;return o;});
        /* the status line says what the live one will (every row is a board the network read itself) */
        var pl={};fr.forEach(function(b){pl[(b.facility||'')+'|'+(b.city||b.town||'')]=1;});
        cbNetStats={places:Object.keys(pl).length,rows:fr.length,duplicatesResolved:0,nationalPlaces:null};renderNetStats();
        onBids(null,fr,lastLookNote(first.savedAt,zip),{first:true});
        lookShown=true;
      };
      var seq0=cbSearchSeq+1;   /* fetchBids below takes the next number */
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',paintLook);else paintLook();
    }
  }
  fetchBids(zip,radius,onBids);
}
var FIRST_LOOK_MAX_MS=12*3600e3;
/* THE ROOM THE LAST LOOK TOOK. When the live bids replace it, the status line, the note under it and the best-price
   cards keep at least the height they had, so the swap moves nothing on screen (site standard: layout shift under
   0.01). Released when the reader starts the next search (a tap, so any shift then is theirs). */
var LOOK_ROOM=['cb-status','cb-degraded','best-bids-section'];
function holdLookRoom(){
  LOOK_ROOM.forEach(function(id){var e=document.getElementById(id);if(e&&e.offsetHeight)e.style.minHeight=e.offsetHeight+'px';});
  LOOK_CARDS=Array.prototype.map.call(document.querySelectorAll('#best-bids-grid > *'),function(c){return c.offsetHeight;});
}
var LOOK_CARDS=[];
function applyLookCards(){
  Array.prototype.forEach.call(document.querySelectorAll('#best-bids-grid > *'),function(c,i){if(LOOK_CARDS[i])c.style.minHeight=LOOK_CARDS[i]+'px';});
}
function releaseLookRoom(){
  LOOK_ROOM.forEach(function(id){var e=document.getElementById(id);if(e)e.style.minHeight='';});
  LOOK_CARDS=[];
}
/* 'Your last look at 51250, saved 9:10 am yesterday. Checking each elevator for newer bids.' */
function lastLookNote(savedAt,zip){
  var d=new Date(+savedAt),now=new Date();
  var t=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).replace(' AM',' am').replace(' PM',' pm');
  var y=new Date(now);y.setDate(now.getDate()-1);
  var day=d.toDateString()===now.toDateString()?'today':d.toDateString()===y.toDateString()?'yesterday':d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  return 'Your last look at '+zip+', saved on this phone '+t+' '+day+'. Checking each elevator for newer bids\u2026';
}

goBtn.addEventListener('click',function(){doSearch();});
zipInput.addEventListener('keydown',function(e){if(e.key==='Enter')doSearch();});
radiusSel.addEventListener('change',function(){
  clearTimeout(radiusTimer);
  radiusTimer=setTimeout(function(){if(zipInput.value.trim().length===5)doSearch();},300);
});
document.querySelectorAll('.cb-filt').forEach(function(btn){
  btn.addEventListener('click',function(){
    currentFilter=btn.getAttribute('data-filter');
    preFilter=currentFilter;
    syncFilterBar(currentFilter);
    /* Chosen before any search: remembered for it, nothing to redraw. */
    if(!currentBids.length){gaEvent('bids_filter',{filter:currentFilter});return;}
    /* THE DRIVE CALCULATOR FOLLOWS THE CHIP. Clicking Soybeans used to leave it
       on Corn, so a board of twenty-five live soybean elevators sat under a
       panel reading "No corn bids in results. Switch commodity or try a larger
       radius." -- an alarming empty box directly beneath the answer, and a
       click the reader should never have had to make. It already follows the
       delivery filter; this makes the two consistent. "All Grains" and "Other"
       name no single commodity, so the calculator is left where it is rather
       than guessing which one was meant. */
    gaEvent('bids_filter',{filter:currentFilter});
    renderBids(currentBids);
    renderBestBids(currentElevators);
    renderEarnings();
    renderWTD();
  });
});
document.getElementById('cb-delivery').addEventListener('change',function(){
  currentDelivery=this.value;
  try{localStorage.setItem('agsist_delivery',currentDelivery);}catch(e){}
  gaEvent('bids_delivery',{delivery:currentDelivery});
  renderBids(currentBids);
  renderBestBids(currentElevators);
  renderEarnings();
  renderWTD();
});
sortSel.addEventListener('change',function(){
  currentSort=sortSel.value;
  gaEvent('bids_sort',{sort:currentSort});
  renderBids(currentBids);
  renderBestBids(currentElevators);
  renderEarnings();
});

shareBtn.addEventListener('click',function(){var url=window.location.href,text='Live cash grain bids near ZIP '+zipInput.value+' via AGSIST';if(navigator.share){navigator.share({title:'Cash Grain Bids | AGSIST',text:text,url:url});}else{navigator.clipboard.writeText(url).then(function(){shareBtn.setAttribute('title','Copied!');setTimeout(function(){shareBtn.setAttribute('title','Share results');},2000);});}gaEvent('bids_share',{zip:zipInput.value});});

/* The FAQ is native <details>: keyboard and screen-reader behaviour come from
   the browser. Only the analytics event is ours. */
document.querySelectorAll('.faq-item details').forEach(function(d){d.addEventListener('toggle',function(){if(d.open){var q=d.querySelector('.faq-q-text');gaEvent('faq_open',{q:q?q.textContent.slice(0,60):''});}});});

/* Dec 15: the map service gets the place to 3 decimals (about 110 m), never the exact spot (test/geo-round-dec14). */
function geoRound(v) { return (Math.round(Number(v) * 1000) / 1000).toFixed(3); }
function latLngToZip(lat,lng,cb){fetch('https://nominatim.openstreetmap.org/reverse?lat='+geoRound(lat)+'&lon='+geoRound(lng)+'&format=json&zoom=10&addressdetails=1').then(function(r){if(!r.ok)throw new Error('reverse geocode '+r.status);return r.json();}).then(function(d){var zip=d&&d.address&&d.address.postcode?d.address.postcode.split('-')[0]:null;var label=d.address?(d.address.city||d.address.town||d.address.village||'')+(d.address.state?', '+d.address.state:''):'';cb(zip,label);}).catch(function(){cb(null,'');});}

function doGeo(){
  if(!navigator.geolocation){
    if(geoDot)geoDot.style.display='none';
    geoDone('Use my location','Location not available. Enter ZIP above','Location is not available on this device. Enter your ZIP code.',true);
    return;
  }
  navigator.geolocation.getCurrentPosition(function(pos){
    latLngToZip(pos.coords.latitude,pos.coords.longitude,function(zip,label){
      if(zip){
        detectedLabel=label||('ZIP '+zip);detectedZip=String(zip);
        showGeoDot();
        /* textContent, not innerHTML: this string is built from a
           third-party reverse-geocode response. */
        geoDone('Use my location',(label||'ZIP '+zip),'Location found: '+(label?label+', ':'')+'ZIP '+zip+'.',false);
        geoUseBtn.style.display='inline';
        geoUseBtn.textContent='Use '+zip;
        geoUseBtn.onclick=function(){zipInput.value=zip;gaEvent('geo_used');doSearch(zip);};
        if(!zipInput.value.trim()){zipInput.value=zip;doSearch(zip);}
      }else{
        if(geoDot)geoDot.style.display='none';
        geoDone('Try location again','Located you, but could not find the ZIP. Enter it above.','Located you, but could not find your ZIP code. Enter your ZIP code, or try location again.',true);
      }
    });
  },function(){
    if(geoDot)geoDot.style.display='none';
    geoDone('Try location again','Location unavailable. Enter ZIP above','Could not get your location. Enter your ZIP code.',true);
  },{timeout:8000,maximumAge:300000});
}

/* AGSIST_STATE auto-populate */
if(window.AGSIST_STATE&&window.AGSIST_STATE.lat&&window.AGSIST_STATE.zip){
  var gz=String(window.AGSIST_STATE.zip).slice(0,5);
  var gl=(window.AGSIST_STATE.city||'')+', '+(window.AGSIST_STATE.state||'');
  detectedLabel=gl;detectedZip=gz;
  showGeoDot();
  geoTxt.textContent=gl;
  geoUseBtn.style.display='inline';
  geoUseBtn.textContent='Use '+gz;
  geoUseBtn.onclick=function(){zipInput.value=gz;gaEvent('geo_used');doSearch(gz);};
  if(!zipInput.value.trim()){zipInput.value=gz;doSearch(gz);}
}

(function(){
  var p=new URLSearchParams(window.location.search);
  var z=p.get('zip');var r=p.get('r');
  if(z&&/^\d{5}$/.test(z)){
    zipInput.value=z;
    if(r&&['25','50','100','150','250'].indexOf(r)>=0)radiusSel.value=r;
    setTimeout(function(){doSearch(z);},0);
  } else {
    try{
      var saved=localStorage.getItem('agsist_zip');
      /* a place saved by geo.js before it wrote agsist_zip (Oct 20, 2026) */
      if(!(saved&&/^\d{5}$/.test(saved))){try{saved=String((JSON.parse(localStorage.getItem('agsist-wx-loc')||'null')||{}).zip||'');}catch(x){saved='';}}
      if(saved&&/^\d{5}$/.test(saved)&&!zipInput.value.trim()){
        zipInput.value=saved;
        setTimeout(function(){ doSearch(saved); }, 0); // auto-run for returning farmers, at once: the head held its room (cb-zip)
      }
    }catch(e){}
  }
})();
})();
