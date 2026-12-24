/**
 * UNSUB_SECRET MUST BE SET on this Worker in Cloudflare (Settings -> Variables
 *   and Secrets), the same value the Actions jobs sign links with. Check it:
 *   GET /count?token=... answers "secret": true or false (never the value).
 *   Without it, confirm links answer 503; unsubscribe links still work, unchecked.
 * Deploys from GitHub: Cloudflare Workers Builds runs wrangler.api.toml (agsist-api, the live host; wrangler.subs.toml
 *   is only the old agsist-subs Worker) on every push to main that touches this file. No more pasting into the dashboard.
 * v5.87 (2026-12-21): FARM SALE NAMES MOVE BEHIND THE WORKER (owner decision, Dec 15: "Land buyer and seller names move
 *   behind the worker (both stores)"). The buyer and seller names of recorded farm sales are no longer files on
 *   agsist.com or in the public repo. The one copy is the private repo's raw branch (scripts/land_names_private.py);
 *   the land data job posts each changed names file here, and the pages read one county's file on the reader's tap.
 *     GET  /land-names?f=/data/land/<st>/names/<fips>.json (Field Scout, the comp report) or
 *          /data/land/names/<st>/<fips>.json | /data/land/names/<YYYY-MM>.json (the farm sale pages): that one file
 *          from KV (lnm:<path under data/land>), CORS for agsist.com, X-Robots-Tag noindex, private max-age 600.
 *          Any other f answers 400; a file not on hand 404. Per isolate, in memory only: a network and place
 *          (the GA burst key: cf.asn plus city, no address) gets LN_BURST_MAX files in LN_BURST_WINDOW_MS, then 429
 *          until the window ends. Nothing is stored about who asked and nothing is logged.
 *     Bearer LIST_TOKEN only (a ?token= is refused): GET /land-names/list[?cursor=] {files: {path: h}, cursor}
 *          (h: the first 16 hex of the file's SHA-256, kept as the key's metadata), POST /land-names/put
 *          {files: [{f, body}]} (at most LN_PUT_MAX files and LN_PUT_BYTES in one call; each f the same shape as
 *          above without /data/land/, each body JSON; the worker hashes it itself), POST /land-names/drop {files: [f]}.
 *   No new binding and no new secret. Every other route answers exactly as before.
 * v5.86 (2026-12-22): THE FRAME COMES FIRST IN THE OWNER'S ORDER ALERT. No code change here. The owner's new-order
 *   alert (scripts/rp_buyer_email.py, which reads /rp-order/list) now leads with the frame_color this Worker answers
 *   (v5.63): the subject ends " - oak frame" or " - black frame" and the first line reads "FRAME: OAK", "FRAME: BLACK"
 *   or "FRAME: NOT RECORDED - ask the buyer" (frame_color ""). Every route answers as before.
 * v5.85 (2026-12-18): RAIN PRINT SHIPPED (owner, Dec 18: "yes build it"). The owner marks a paid print or framed print
 *   shipped on the desk (desk/ship.html, the Ship prints tab) and the buyer gets one "Your Rain Print is on its way"
 *   email with the carrier's tracking link (scripts/rp_buyer_email.py, the same job as the proof).
 *     GET  /desk/rp-shipped   the paid prints and framed prints of the last 120 days: key, serial, product, frame
 *                             color, place, year, paid and approved times, shipped, ship_mailed. No name, dedication,
 *                             design link or buyer detail.
 *     POST /desk/rp-shipped   {key, carrier, tracking}: carrier ups, usps or fedex; tracking checked for that carrier
 *                             (spaces and dashes dropped, upper case): UPS 1Z and 16 letters or digits; USPS 20 to 22,
 *                             26, 30 or 34 digits, or two letters, 9 digits and US; FedEx 12, 15, 20, 22 or 34 digits.
 *                             Writes shipped {at, carrier, tracking} on the order record and starts rp-buyer-email.yml
 *                             the way /rp-order/approve does (dispatch {at, job} kept). 400 for a bad key, carrier or
 *                             number; 404 for no such order; 409 for an unpaid order, a digital file, a support
 *                             payment, the same number again, or once the buyer's email has gone. A different carrier
 *                             or number before the email goes is a correction (corrected: true).
 *     POST /rp-order/ship-mailed {key, tracking}  the sender marks the email BEFORE it sends, once; 409 when the order
 *                             is not shipped or its number is not the one the sender holds (the owner corrected it:
 *                             the next run sends the new one).
 *   Bearer LIST_TOKEN only; a ?token= in the address is refused on /desk/rp-shipped. /rp-order/list adds shipped and
 *   ship_mailed; GET /desk adds orders.to_ship and orders.ship_unmailed (counts only). No new binding or secret.
 * v5.84 (2026-12-14): PROJECTED PRICE NOTICE. /notice takes one more topic, projprice:<YYYY>: one email when
 *   February sets that crop year's crop insurance projected prices, before the Mar 15 sales closing (the one ask
 *   on the ARC/PLC pages once the 2026 signup closed Dec 18). scripts/send_notice.py mails it on Mar 1 from the
 *   same reminder job as arcplc:. The year is this one or the next, and the ask is taken only before Mar 5 of
 *   that year. Same record as every notice: note:<email>.t[topic] = {ts, src}; no ZIP or place. No new binding
 *   or secret. Every other route and topic answers as before.
 * WATCHDOG (2026-12-14, Sig approved Dec 14): a Cloudflare schedule (wrangler.api.toml [triggers], every 30 minutes)
 *   runs wdRun: published prices age, boards read OK and bids commits against their own 7-day medians, the newest
 *   cron-health run, and paid Rain Print orders with no buyer email after 2 hours. A problem is mailed to the owner at
 *   most once in 12 hours through a form:watchdog record and the form digest (counts only). GET /watchdog (Bearer
 *   only) answers the last run. No new binding or secret. Every other route answers as before.
 * v5.83 (2026-12-10): EXPORT SALES, A THIRD STANDING LIST (Sig, Dec 10: "yes to an export email"). /notice takes one
 *   more standing topic, exports: one email after each USDA Weekly Export Sales release (scripts/send_export_sales.py
 *   from export_sales.yml, right after the week is read), from the box on the /markets Export Sales block. Its own
 *   list, the same as cot in every way: note:<email>.t.exports = {ts, src}, single opt-in, no Daily unless the reader
 *   ticks the box; the sender reads GET /notice-list?topic=exports and dedupes with /flag (exports:<week ending>);
 *   /notice-unsubscribe with &topic=exports asks "Stop the export sales email for this address?" and stops only it,
 *   writing unsx:exports:<reader|cleanup>:<ms>:<rand> (no address); GET /count lists adds exports {n, by_source,
 *   unsubs}. No new binding or secret. Every other route and topic answers as before.
 * v5.82 (2026-12-10): INSTANT RELEASE ALERTS (Sig, Dec 10: "be the first source, never late"). The release jobs
 *   (scripts/send_flash.py from report-day-live, cot-release-watch and crop_progress; no new schedule line) hand this
 *   Worker one line per report and day, and it pushes that line to every browser that asked for that report.
 *   POST /flash   {v:1, kind, day, title, text, url}, signed like /report-live with its own key (HMAC of UNSUB_SECRET
 *                 and "flash|v1", headers X-Flash-Ts and X-Flash-Sig, 5 minutes of skew): kind is wasde, cot,
 *                 crop-progress or export-sales; day is that release's date, today or yesterday by UTC (the job
 *                 sends only on the release day, Eastern); title and text are plain text (60 and 220 characters);
 *                 url is that kind's own page, nothing else. NEVER TWICE: the first take writes flash:sent:<kind>:<day>
 *                 (3 days); a second POST for that report and day answers {ok, dup:true} and pushes nothing. The line is
 *                 kept as flash:last:<kind> (3 days) and pushed to the first batch of browsers; {more, cursor} says
 *                 whether the job calls POST /flash/more {v:1, kind, day, cursor} (signed the same way) for the next
 *                 batch (40 a call, so one call stays inside the Worker's subrequest limit). A push is an empty
 *                 message with a VAPID signature (no payload to encrypt): the service worker (sw.js) asks
 *                 GET /flash/latest?s=<id> for the line and shows it. 404 and 410 from the push service delete that
 *                 browser. Without VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (Worker secrets, base64url, the pair
 *                 `npx web-push generate-vapid-keys` prints) the line is still kept and the answer says push:"off".
 *   GET  /push-key         {ok, key}: the public key the page subscribes with; 503 when the keys are not set, so the
 *                          page offers email only.
 *   POST /push-subscribe   {endpoint, topics}: endpoint is an https push service URL (Google, Mozilla, Apple, Microsoft
 *                          hosts only, 600 characters at most); topics is one or more of the four kinds. Kept as
 *                          push:<first 32 hex of SHA-256 of the endpoint> with the endpoint and topics in its metadata
 *                          (no address, no IP, no browser keys). A public POST behind publicGate (an AGSIST Origin,
 *                          JSON only) and rate limited like /notice. Answers {ok, id}.
 *   POST /push-unsubscribe {endpoint}: deletes that browser's record. Same gate, its own rate limit.
 *   GET  /flash/latest[?s=<id>]  the newest kept line for that browser's topics from the last 6 hours ({ok, flash}),
 *                          or every kind's newest line from the last day without s ({ok, flashes}). Never cached.
 *   /notice takes four more topics, flash:wasde, flash:cot, flash:crop-progress and flash:export-sales: the email
 *   twin of the same line (scripts/send_flash.py reads GET /notice-list?topic=flash:<kind>, dedupes with /flag
 *   flash:<kind>:<day>). Same record as every notice; /notice-unsubscribe with &topic=flash:<kind> stops only it.
 *   A line's day must be today in Eastern time (the release day the sender reads), never yesterday.
 *   POST /flag?k=..&claim=1 also answers claimed: whether this call set the flag, so a sender can claim a send
 *   before its first mail (scripts/send_flash.py); without claim=1 /flag answers as before.
 *   GET /count adds push {n, by_kind}. Two new secrets, both optional: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
 *   Every other route answers as before.
 * v5.81 (2026-12-08): A SUPPORT PAYMENT IS NEVER A RAIN PRINT ORDER (the real case, Dec 8: a $100 a year Support AGSIST
 *   subscription on the same Stripe account came in by the webhook and was kept as a Rain Print order with no design,
 *   so the owner got "Rain Print order ... unknown product ... waiting for approval"). One place decides, rpoKindOf, from
 *   what Stripe says about the session: a Rain Print design ref is always an order; else a subscription-mode session,
 *   or one whose confirmation page is the Support thank-you (agsist.com/about?support=thanks, data/support.json), or
 *   one made from a Support Payment Link (its payment_link plink_ id; the ids are read once from Stripe's payment
 *   links by matching their urls to RPO_SUP_LINK_URLS and kept in KV, rpo-sup-links), is kind "support".
 *   The webhook and the poll both ask it. A support session is kept as an rpo: record with kind
 *   "support" (the amount, currency, interval read from the session's line items with STRIPE_READ_KEY: "year",
 *   "month", "once" or "" when it cannot be read; never anything about the buyer), takes no serial, starts the email
 *   job (the owner's "New supporter" alert, scripts/rp_buyer_email.py, marked alerted first) and is never in
 *   /rp-order/list's orders: the list answers it under supporters, so the Today page, the desk counts, the hourly
 *   guard and the buyer email never see it. A record already kept as an order for a session Stripe now shows as
 *   support is turned into a support record by the poll, its alerted mark kept (no second alert). The poll makes
 *   support records only for sessions from Dec 8 on (RPO_SUP_SINCE_MS), so older supporters raise no alert now.
 *   Renewals make no checkout session and no webhook here: no alert for a renewal. No new binding or secret.
 * v5.80 (2026-12-04): BARN LISTINGS TAKE REAL BARNS ONLY (the checker on v5.79). The worker holds the site's barn list
 *   (BL_BARNS, id to page, written by scripts/barn_listings.py worker-ids; test/barn-listing-worker.test.mjs holds it equal
 *   to the barns the page builder makes pages for): a barn id not on it is refused with 400 before any limit or count,
 *   so made-up ids can no longer fill the queue. The id rule takes ids with the state in the middle
 *   (bowling-green-ky-united). A pending listing now lives 30 days (an approved one still has no expiry). Status and
 *   barn ride in each key's metadata, so a post counts the queue with one list() and no get per listing. The desk
 *   rows add barn_page and known from that list; POST /desk/barn-listings {action: "reject-unknown"} deletes every
 *   pending listing of a barn not on the list and every pending one a newer pending listing of the same barn replaces.
 *   GET /barn-listings/live answers 503 when any approved listing cannot be read, so the job keeps the committed file
 *   rather than drop a listing. No new binding or secret.
 * v5.79 (2026-12-04): A SALE BARN ADDS ITS OWN DETAILS, FREE (Sig, Dec 4: "Is this your barn?" on every sale barn page;
 *   no paid per-barn slot, no outreach). POST /form takes one more kind, barn-listing (components/barn-listing.js on
 *   /cattle-auction/<state>/<barn>): barn (the barn's id on the site, letters, digits and dashes ending in its state,
 *   e.g. ozark-ar; the worker cannot see the barn list, so the builder, scripts/barn_listings.py, drops any id that is
 *   not a barn with a page), sale (the regular sale days and time, 120), phone (10 digits or more, 30), website (200,
 *   shown on the page as plain text, never a link), notes (consignment or hauling, 280), email (required: for the owner
 *   only, never shown or listed publicly) and page. At least one of sale, phone, website or notes. Every field has HTML
 *   tags stripped and is one line. Stored like every form (form:barn-listing:<ms>:<rand>, so the form digest mails the
 *   owner) with status pending. Limits: the /form per-address limits, 3 posts per barn per Central day from everyone
 *   together (blrq:<day>:<hmac of the id>:..., 2 days), at most 100 pending in all (429 above). Nothing shows until the
 *   owner approves it. New routes, Bearer LIST_TOKEN only (a ?token= is refused), CORS for agsist.com:
 *     GET  /desk/barn-listings   every barn listing with its key and status (desk/barn-listings.html)
 *     POST /desk/barn-listings   {key, action: approve|reject}: approve only a pending one (409 otherwise); it is then
 *                                kept with no expiry, and an older approved listing of the same barn is deleted (one per
 *                                barn). reject deletes a pending or approved one (takes it down; 404 once gone).
 *     GET  /barn-listings/live   approved listings, public fields only (id, barn, sale, phone, website, notes, added: the
 *                                Central day it was sent): never the email or the page. The cattle auction job writes
 *                                them to data/barn-listings.json for the barn pages.
 *   GET /desk adds barn_listings {pending, live} (counts only). No new binding or secret.
 * v5.78 (2026-12-04): THE MONDAY COUNTY LINES HAVE AN OFF SWITCH (Sig, Dec 4: "My county this week" rides the Monday
 *   Daily for every reader with a ZIP, scripts/send_daily.py load_county_monday). The smallest change, no new route,
 *   binding or secret: the county lines turned off are now remembered. /daily-cw POST cw=0 stores cw:false (it used to
 *   drop the field, so "turned off" read the same as "never chose"); /subscribe always keeps a stored false (an unsigned
 *   post never turns the lines back on; only the signed /daily-cw link does); a /daily-elev save keeps it; /list?format=json adds cw:false to
 *   those rows. The /daily-cw page names both days; the Monday section's own link adds &w=monday (unsigned, it only
 *   picks the page: GET still changes nothing), which asks "Turn off the Monday county lines?" with one button. /count's daily_county_week still counts cw true only; it adds
 *   daily_county_off (a count). Every record without cw:false is byte-for-byte what it was.
 * v5.77 (2026-12-04): CASH FEEDER CATTLE ALERTS AND THE DAILY CATTLE LINE (Sig, Dec 2: cattle tools). Two small changes,
 *   one new emailed route (3 below), no new binding, secret or email type.
 *   1. POST /price-watch-subscribe takes one more kind of symbol beside the futures list: a cash feeder class from
 *   /feeder-cattle-weight-slide, fc-<s|h><class>-<place>: s steers or h heifers, class one of the 50 lb classes
 *   300 to 950, place us, a region id (midwest, nplains, splains, southeast, west) or a lowercase state code, e.g.
 *   fc-s550-ia. An optional source (60 characters, the page that asked) is kept on the alert as src. Such an alert
 *   is not one-shot: scripts/send_price_watch.py mails it at most once a week, for the newest week of the slide,
 *   and records that week with POST /price-watch-mark {email, pid, week: YYYY-MM-DD} (kept on the alert as wk, never
 *   moved back to an older week; a futures alert refuses a week mark). The confirm page's last line says so. Futures alerts answer as before.
 *   2. POST /subscribe (JSON or form) takes one more optional Daily choice, cattle, read like cw: the reader asked
 *   for the cash feeder cattle line in the Daily. Kept on sub:<email> only when true; not given = left as it was;
 *   a NEW record with cattle:true and no reports field gets reports:false (the box offers the Daily and the cattle
 *   line, never the report-day email; an existing record keeps its reports as stored);
 *   /list?format=json adds cattle:true to those rows, /count adds daily_cattle (a count), a /daily-elev save keeps it.
 *   3. The Daily's "Turn off the cattle line" link: /daily-cattle, signed like /daily-cw, ?k=<link id>&t=hmac16(id +
 *   "|ct") (old style ?e=&t= with the address + "|ct" also checks), through the front door (FD_ROUTES,
 *   agsist.com/e?a=daily-cattle). GET changes nothing: it asks with one button. POST with cattle=0, or with no
 *   field, removes cattle from sub:<email>; cattle=1 puts it back (the off page offers that). Every other field and
 *   its order are kept as stored. /fd/daily-cattle passes its POST body (256 bytes at most) through, as
 *   /fd/daily-cw does, so the front door's button sends the page's hidden cattle field. Rate limited. Nothing logged.
 * v5.76 (2026-12-03): BIDS A FARMER REPORTS (Sig, Dec 3). POST /form takes one more kind, bid-report, from the town
 *   pages (components/bid-report.js): elevator (a directory elevId, e plus 9 of 0-9a-z, or a dir_id of the directory's
 *   shapes: reg:ST|slug|town, known:<digits> or known:<company>|<name>|<town>|ST, 120 characters at most; the worker
 *   cannot see the directory, so the cap below bounds made-up ids), commodity (corn, soybeans, wheat, sorghum, oats), a cash price and/or a basis in cents
 *   with its futures month (YYYY-MM, a month that commodity trades, this month to 24 ahead), each checked against a sane
 *   range for that commodity, delivery ("now" or YYYY-MM, up to 12 months ahead, as the form offers), offered (YYYY-MM-DD, today or up to 2
 *   days back, Central time) and an optional 5-digit ZIP. No name; an email, if sent, is dropped before anything is
 *   stored. It is kept under bidr:<ms>:<rand>, status pending, never under form:, so the form digest never mails one.
 *   Every field also rides in the key's metadata, so the desk and live reads are list() pages with no per-record get
 *   (at most 5 pages and 20 gets for a record without metadata). A pending or approved record lives until 2 days after
 *   it expires; a reject deletes it. Limits: the /form per-address limits, 5 reports per elevator per Central day from
 *   everyone together (bidrq:<day>:<hmac of the id>:..., 2 days), and at most 200 pending reports in all (429 above). New routes, Bearer LIST_TOKEN only (a ?token= is refused), CORS for
 *   agsist.com:
 *     GET  /desk/bid-reports   every stored report with its key, status, expires and expired (desk/bid-reports.html)
 *     POST /desk/bid-reports   {key, action: approve|reject}: approve only a pending, unexpired report (409
 *                              otherwise); reject deletes a pending or approved one (takes it down; 404 once gone). {action: "seen", keys}: the
 *                              form digest marks the reports it has told the owner about (n: 1), so each is told once.
 *     GET  /bid-reports/live   approved, unexpired reports, public fields only (id, status, elev, commodity, cash, basis,
 *                              contract, delivery, offered, expires): never the ZIP. The town-page builder reads it.
 *   A report expires 3 days after the day offered (shown that day and the 2 after); the builder applies the same rule.
 *   GET /desk adds bid_reports {pending, live, new_24h} (counts only). No new binding or secret.
 * v5.75 (2026-12-01): A TOWN OR COUNTY CARD SIGNUP ADDS THAT ELEVATOR TO THE NEW READER'S DAILY. POST /subscribe
 *   (JSON or form) takes one more optional field, elevator: one elevator id, exactly 8 lowercase hex characters, the whole
 *   raw string (the same id as /daily-elev/set; no trimming, no upper case; the worker holds no list of the network, so a well-formed id nobody uses just
 *   finds no board in send_daily.py and prints nothing). A malformed one is dropped without a word; the signup itself
 *   still goes through. It is used ONLY when the address has no sub:<email> record, so a NEW Daily reader's record
 *   is written with el: [id] exactly as a /daily-elev/set save would write it, and the first Daily carries that
 *   elevator's bids. The Daily has no confirm step (a /subscribe is the whole opt-in), so there is nothing to apply
 *   at a confirmation. An address already on the Daily is never changed by this field: anyone can type anyone's
 *   address into a box, so only the reader's own key (the Daily footer link, /daily-elev) may change el. The answer
 *   is the same {ok:true} either way, so it never says whether an address is subscribed. A record whose read fails,
 *   or whose stored value is not a JSON object, is left exactly as it is (before, /subscribe rewrote it from nothing and
 *   dropped the reader's elevators, ZIP and county line) and gets no elevator. No new email, route, binding or secret.
 * v5.74 (2026-11-30): A KEPT SIGNUP IS STAMPED ON THE WORKER'S CLOCK. components/outbox.js now sends queued_age_ms (how long
 *   ago the reader signed up, by the reader's own clock) beside queued_at; the Worker takes now minus that age as the
 *   time of the signup, so a reader's clock that is hours off no longer lets a stale retry through or drops a fresh
 *   one. queued_at (the reader's clock) is read only when no usable age comes. No new binding, no new secret.
 * v5.73 (2026-11-26): A KEPT SIGNUP NEVER PUTS BACK A READER WHO STOPPED. A signup the reader's browser kept while
 *   this Worker did not answer (components/outbox.js) is sent later with queued_at, the time of the signup. Every stop
 *   link (Daily, hail alerts, notices, county watches, elevator and price alerts) writes usm:<kind>:<item>:<email>
 *   with an 8-day life (item "*" when it stops all of that kind). /subscribe, /notice, /alert-subscribe and the three
 *   watch routes answer {ok:true} and write nothing when queued_at is older than such a mark, or older than the record
 *   it would write (sub ts, the hail pin's ts, a notice topic's last write lw[topic], else ts), so an older kept hail
 *   pin, gauge ZIP or note never replaces a newer one. note:<email> gains lw {topic: time of its last write}, beside
 *   t, so the topic rows and /notice-list read the same. A request without queued_at (every live form) is answered
 *   and stored as before, apart from that lw. No new binding, no new secret.
 * v5.72 (2026-11-25): RAIN GAUGE WAITLIST KEEPS WHERE AND HOW MANY. /notice with topic rain-gauge also takes
 *   fips (a state FIPS of 2 digits or a county FIPS of 5, state code real, else dropped), n ("1", "2-5" or "6+")
 *   and biz (true: "for my customers"), kept on note:<email>.t["rain-gauge"] next to zip and note; src (the
 *   page kind: rain-county, rain-hub, rain-print, else rain-gauge; kept only from that list) is the existing source field, 60 chars.
 *   Asked again, n, biz and fips are taken when given. /notice-list returns fips, n, biz on those rows. /count
 *   gains gauge {total, gauges_min, customers, with_zip, n:<1|2-5|6+|unsaid>, st:<state FIPS>, src:<source>},
 *   flat counts only (no address, no ZIP, no county), read by scripts/stats_ingest.py and scripts/gauge_count.py.
 *   No price field, no new binding, no new secret. Every other route answers exactly as before.
 * v5.71 (2026-11-24): LEASE NOTICE REMINDER. /notice takes one more topic, lease:<st>:<YYYY-MM-DD>:
 *   one email about two weeks before that state's farm lease termination notice deadline (the ask on
 *   /cash-lease). Iowa, Kansas and Ohio only, and the date must be that state's deadline: September 1
 *   for Iowa and Ohio, 30 days before March 1 for Kansas (January 30, January 31 in a leap year), still
 *   ahead and within about 13 months. Each season is its own topic, so a reader is mailed once a season
 *   and asks again for the next. Same record as every notice: note:<email>.t[topic] = {ts, src}; no
 *   ZIP or place. GET /notice-list?topic=lease: lists them for scripts/send_lease_notice.py.
 *   No new binding or secret. Every other route and topic answers as before.
 * v5.70 (2026-11-13): GA BURST DAMPING, A BACKSTOP. GET /ga-ok also answers {"ok":false} for an
 *   hour to a network and place (request.cf.asn plus request.cf.city, else region, else country;
 *   never an address) that sends more than GA_BURST_MAX fresh calls in one minute. The main cuts
 *   are the cloud check here and the reading bar in components/ga-gate.js (2026-11-13); this only
 *   catches a burst bunched in one minute, one network and one place, which the stats on file
 *   (daily, no hour) can neither show nor rule out. The count lives in this isolate's memory only,
 *   so it is approximate: Cloudflare runs many isolates and they share nothing, so a spread burst
 *   counts lower than it is, and a restart forgets it. One fixed log line per trip, when its hold
 *   ends, with the number of calls refused in the hold. No new binding or secret. Every other
 *   route answers as before.
 * v5.69 (2026-11-13): HARVEST FUEL RELIEF NOTICE. /notice takes one more topic, hfr: one email when
 *   USDA posts Harvest Fuel Relief payment rates or sign-up dates (the ask on /harvest-fuel-relief). Same
 *   record as every notice: note:<email>.t.hfr = {ts, src}, no Daily unless the reader ticks the box. The
 *   topic is a fixed word, validated like rain-gauge and milk-month; a made-up variant (hfr:x) is refused.
 *   GET /notice-list?topic=hfr lists it for whoever mails it; /count notices {hfr: n} counts it; no
 *   address leaves the Worker. /notice-unsubscribe with &topic=hfr names the list and stops only it.
 *   No new binding or secret. Every other route and topic answers as before.
 * v5.68 (2026-11-13): SPONSORS PAY BY CHECK OR BANK WIRE. The sponsor confirm pages no longer
 *   promise a free first month (no free months, Nov 13): they say the ad is paid by check or bank
 *   wire from the invoice we email at booking, and that the ad goes live the day payment arrives
 *   (live on receipt). GET /count also answers people: the addresses on each list on the day it is
 *   asked (the Daily, hail alerts, a watch with a confirmed entry, a notice topic), each once, as one
 *   number; a watch address still waiting to confirm is not counted, and no address is sent.
 *   No new binding or secret. Every other route answers as before.
 * v5.67 (2026-11-10): REPORT-DAY RESULT. POST /report-live takes the graded result of a USDA
 *   report from the report-day job (.github/workflows/report-day-live.yml, scripts/report_live.py)
 *   in one fixed shape (rows of USDA's figure against the trade, counts, the WASDE balance lines,
 *   whether the result is complete) and nothing else; a rehearsal writes a separate test record. GET
 *   /report-live (?test=1 for the rehearsal's) answers {ok, live} for /usda-calendar, the homepage
 *   card and the report-day email, so they show the result before the commit reaches the site.
 *   No new binding or secret. Every other route answers as before.
 * v5.66 (2026-11-09): A FAILED EMAIL JOB START IS KEPT ON THE ORDER. The Stripe webhook and
 *   /rp-order/approve write dispatch {at, job} on the order record after starting
 *   rp-buyer-email.yml ("started", "no token", "HTTP 401", "failed"), and /rp-order/list
 *   carries it. Before, the result went only into the 200 answer: an expired GH_DISPATCH_TOKEN
 *   lost every order's email with no trace. The hourly rp-design-email run now starts the job
 *   for a paid order unmailed after 60 minutes, or emails the owner, once per order: POST
 *   /rp-order/guarded {key} marks the order (guarded {at, session}) before it acts, like
 *   /rp-order/alerted, and /rp-order/list carries it. Every other route answers as before.
 * v5.65 (2026-11-04): PRIVATE SPONSOR REPORTS (Nov 4).
 *   GET /sponsor-report?r=<slug>-<token> answers that sponsor's report from KV
 *   (spr:<slug>), compared in constant time; a retired token answers 410
 *   {changed: true}, anything else a bare 404; always Cache-Control no-store.
 *   Bearer LIST_TOKEN only (?token= refused): POST /sponsor-report/put {slug, token,
 *   retired, report} (sponsor-report.yml through scripts/sponsor_publish.py),
 *   GET /sponsor-report/list (desk.html), POST /sponsor-report/drop {slug}. The
 *   tokens and reports are no longer in the public repo or on agsist.com. A sponsor
 *   approval (/form kind sponsor-feedback) now also needs r's token to be live: a
 *   retired link's k is refused. BACKUPS: GET /export (and so the monthly SSD backup
 *   and private-data kv-backup/) now carries the spr:* records, each sponsor's live
 *   token and report; keep those copies private like the rest of the export. Every
 *   other route answers as before.
 * v5.64 (2026-11-04): GIFT CARD PREPAID IS STORED, NOT GUESSED FROM THE CLOCK. Every
 *   /rp-gift/issue path (the owner's card, already_redeemed, a paid order's card, a void reissue)
 *   writes prepaid true or false on the record, and that key alone decides "already paid
 *   for". The old rule (redeemed_ts === issued_ts) now reads only a card with no prepaid key,
 *   one issued before v5.40. A card a reader redeemed in the millisecond it was issued (a fast
 *   test runner, Nov 4) answers "This card was used on <date>." as it should. Every route
 *   answers as before otherwise.
 * v5.63 (2026-11-04): FRAME COLOR (Nov 4: oak or black, oak picked first, same price).
 *   POST /rp-order and kind rain-print-order (so /rp-gift/redeem too) take an optional
 *   frame_color, "oak" or "black", kept on a framed12x18 order only (dropped for the
 *   others, and a bad value is dropped, never an error). /rp-order/list answers
 *   frame_color for a framed order: the one on record, else "black" (every framed print
 *   sold before Nov 4 was black, and a page without the choice still says black), or ""
 *   for a framed order made from Stripe alone after Nov 4 (no press came, so the color is
 * not known: the owner asks the buyer). fulfill_url carries &frame=<color> (before &serial) for a
 *   framed order. A client without the field works exactly as before.
 * v5.62 (2026-11-03): RP_DESIGN_EMAIL_LIVE and RP_BUYER_EMAIL_LIVE now come from the
 *   [vars] in wrangler.api.toml and wrangler.subs.toml ("1"), not the dashboard. No code change.
 * v5.61 (2026-11-03): CUSTOM RATES NEW-SURVEY ASK. Topic customrates:<st> (a state's
 *   two-letter code) on the notice list: one email when that state's next custom rate
 *   survey is on /custom-rates (scripts/send_custom_rates_notice.py, cash-rent.yml,
 *   repo variable CUSTOMRATES_NOTICE_LIVE). Asked again after it was sent, it starts over,
 *   as rent: does.
 * v5.60 (2026-10-29): NO OPEN-METEO GEOCODER (Oct 29: its terms count an
 * ad-supported site as commercial use). The hay board's ZIP point comes from the
 *   bids repo's ZIP table, then the same points on agsist.com/data/places/zip/
 *   (scripts/build_places.py); a ZIP in neither is no point, as before.
 * v5.59 (2026-10-28): SIG'S DESK (desk.html, Oct 28). Two routes, Bearer LIST_TOKEN only (a ?token= in the
 *   address is refused), CORS for agsist.com as the other desks:
 *     GET  /desk         counts the worker already holds, in one answer: the
 *          Daily (total, joined in 7 days and 24 h, unsubscribes, where they
 *          signed up), notice sign-ups summed by topic family (rent, prf,
 *          landsales, rain-gauge...: never a topic with its ZIP, grid or
 *          county), the alert and watch lists, the Daily's briefed:<day>
 *          flags for yesterday, today and tomorrow (UTC), Rain Print orders on
 *          record (the same pass as /rp-order/list: counts, paid, revenue,
 *          waiting on a proof answer), gift cards by status, listing requests
 *          and sponsor applications by status, form counts, and the ledger.
 *          No address, name, town, ZIP, message or design ever goes in it.
 *          Each part fails on its own as {error}.
 *     GET  /desk/ledger  the sponsor payment ledger, {rows: [{slug, period,
 *          amount, paid_on, at}]}. POST {action: "mark", slug, period
 *          "YYYY-MM", amount (dollars), paid_on "YYYY-MM-DD"} keeps one row
 *          under led:<slug>:<period> (marking again replaces it); POST
 *          {action: "unmark", slug, period} removes it. It is the only record
 *          of who paid: it lives here, never in the public repo, and is in
 *          the monthly /export like every other key. 400 rows at most.
 *   Every other route answers exactly as before. No new binding or secret.
 * v5.58 (2026-10-28): MILK PRICE DAY (Oct 28: dairy board build 5, the
 * list, the sender and the switch). /notice takes one more topic, milk-month,
 *   asked on /milk-prices: one email when USDA announces the month's Class
 *   prices (scripts/send_milk_month.py,.github/workflows/dairy.yml). One list,
 *   no place in the topic. It recurs, so it keeps mo like rain-month:
 *     mo   "YYYY-MM", the class month mailed, written by POST /notice-mark
 *          {email, topic, month}. A milk-month mark needs month there (a real
 *          month, 2000 to next year); mo never moves back.
 *   /notice-unsubscribe with &topic=milk-month asks "Stop the milk price day
 *   email for this address?" and stops that one list. Every other topic and
 *   route answers exactly as before. No new binding and no new secret.
 * v5.57 (2026-10-27): A DAILY READER CAN TURN ON "YOUR COUNTY THIS WEEK" (the
 *   Daily ask hides once a browser is signed up, so readers already on the
 *   list had no way in). One new emailed route, /daily-cw, signed like
 *   /daily-elev: ?k=<link id>&t=hmac16(id + "|cw") (old style ?e=&t= with
 *   the address + "|cw" also checks), through the front door (FD_ROUTES,
 *   agsist.com/e?a=daily-cw). GET changes nothing: it asks "Add what changed
 *   in your county on Thursdays?" with one button, never pre-pressed; a
 *   reader with no ZIP on file gets a ZIP box (the ZIP tells us the county).
 *   POST with the button sets cw:true on sub:<email>; cw=0 turns it off; a
 *   5-digit ZIP is stored only when the record has none. Nothing else on the
 *   record changes: every other field and its order are kept as stored, and
 *   every other record is untouched. The ZIP rides in the POST body, never a
 *   link: /fd/daily-cw passes a POST body of up to 256 bytes through to the
 *   route (no other route gets one), and the JSON it answers carries the
 *   form's fields ({name, type, value, label}) when the page has any (no
 *   other route's page has, so their JSON is as before). Rate limited.
 *   Nothing logged. No new binding or secret.
 * v5.56 (2026-10-27): YOUR COUNTY THIS WEEK (Oct 27: lines inside the existing
 * Daily, no new list, sender or cron). POST /subscribe (JSON or form) and /notice
 *   with daily:true take one more optional field, cw, read like reports (a boolean
 *   or the words a form sends): the reader ticked "Thursdays, what changed in my
 *   county" in the Daily ask. The box is never pre-ticked. Not given = the stored
 *   value is left alone. Kept on sub:<email> only when true, so every other record
 *   is byte-for-byte what it was; /list?format=json adds cw:true to those rows and
 *   /count adds daily_county_week (a count). A /daily-elev save keeps it.
 * v5.55 (2026-10-23): MONTHLY LAND SALE EMAIL (Oct 23: new list, sender
 * and schedule approved). /notice takes one more topic, landsales:<ZIP>:
 *   <miles>, a 5-digit ZIP (not 00000) and a radius of 10, 25 or 50, asked
 *   beside the recorded sales (Field Scout, the comp report, Fast Facts, the
 *   Atlas county pages): one email on the 3rd of each month with the farm
 *   sales recorded the month before within that radius
 *   (scripts/send_land_alert.py,.github/workflows/land-alert.yml). A reader
 *   may keep more than one ZIP or radius (each its own topic, NOTE_MAX caps).
 *   It recurs, so it keeps one more field:
 *     mo   "YYYY-MM", the newest month mailed, written by POST /notice-mark
 *          {email, topic, month}. A landsales topic needs month there (a real
 *          month, 2000 to next year); mo never moves back.
 *   /notice-list returns mo on the rows that have it. The stop link carries
 *   no ZIP (build rule 10): /notice-unsubscribe with &topic=landsales asks
 *   "Stop the monthly land sale email for this address?" and stops every
 *   landsales topic of that address, nothing else. Every other topic and
 *   route answers exactly as before. No new binding and no new secret.
 * v5.54 (2026-10-23): MONTHLY COUNTY RAIN (Oct 23: new list, sender
 * and schedule approved). /notice takes one more topic, rain-month:<county
 *   FIPS> (5 digits with a real state code, as rainyear), asked on the county
 *   rain pages: one email on the 2nd of each month with that county's month
 *   just ended (scripts/send_rain_month.py,.github/workflows/rain-monthly.yml).
 *   It recurs, so it keeps one more field:
 *     mo   "YYYY-MM", the newest month mailed, written by POST /notice-mark
 *          {email, topic, month}. A rain-month topic needs month there (a
 *          real month, 2000 to next year); mo never moves back.
 *   /notice-list returns mo on the rows that have it. /notice-unsubscribe with
 *   &topic=rain-month:<fips> asks "Stop the monthly rain email for this
 *   county?" and stops that one county. Every other topic and route answers
 *   exactly as before. No new binding and no new secret.
 * v5.53 (2026-10-22): AGSIST.COM ADDRESSES (Oct 22). The void gift card
 *   answer says write to sig@agsist.com; no farmers1st.com address is left.
 * v5.52 (2026-10-22): NEW HOME, agsist-api.dnilgis.workers.dev (Oct 22,
 * after Cloudflare support said a new Worker on the account is his call).
 *   The same code deploys as the new Worker agsist-api (workers/wrangler.api
 *.toml, the same KV) and, until it is retired, as agsist-subs
 *   (wrangler.subs.toml). Every page now calls the new host. The owner sets fresh
 *   UNSUB_SECRET and LIST_TOKEN values on the new Worker, so a stop link
 *   signed with the old secret no longer checks out: every stop route
 *   (/unsubscribe, /alert-, /notice-, /watch-, /elevator-watch- and
 *   /price-watch-unsubscribe, /rp-remind/stop, with e= or k=) now answers
 *   "That unsubscribe link no longer works." with the way to stop anyway:
 *   email news@agsist.com with the word unsubscribe (a mailto on the page;
 *   the agsist.com front door adds its own stop line). Nothing is changed
 *   and each status stays as it was (a k= stop link 403, an e= one 200). Confirm
 *   links still answer "That link isn't valid." No new binding, no new secret.
 * v5.51 (2026-10-22): LONGER RAIN PRINT SHORT LINKS (Oct 22). A new
 *   POST /rp-short id is the first 8 letters of the code's hash, not 5: the
 *   sealed QR copies on agsist.com (scripts/build_rp_sealed.mjs) can only be
 *   opened by guessing an id, and 32^8 = 1.1e12 guesses is years where 32^5
 *   was an hour. A code that already has a 5, 6 or 7 letter id gets that id
 *   back (it may be printed); GET /rp-short/<id> reads 5 to 8 letters as
 *   before. An 8-letter id that holds another code is a 409 (no growth past
 *   8). No new binding, no new secret.
 * v5.50 (2026-10-22): A LATE ELEVATOR SAVE KEEPS ITS OWN TIME (Oct 22).
 *   POST /elev/save takes entered_at (ISO or ms): when the manager pressed
 *   Save on agsist.com/post. A save kept on the phone while this worker was
 *   blocked arrives later; it is stored with that time (bids_updated_at,
 *   info_updated_at, closed today = that day), not the time it arrived, so
 *   the board's "Updated 6:10 AM Wed" shows its real age. A save typed
 *   before the listing's newest change is a 409 {newer:true} and stores
 *   nothing. More than 31 days old, or not a time: 400. Without entered_at:
 *   now, as before. No new binding, no new secret.
 * v5.48 (2026-10-22): FRONT DOOR ON AGSIST.COM (Oct 22; build rule 11).
 *   No emailed link points at this host any more: every link goes to
 *   https://agsist.com/e?a=<route>&<the same signed params> (e.html, GitHub
 *   Pages), and that page asks this worker from the reader's browser.
 *   New: GET and POST /fd/<route> for the routes an email links to
 *   (FD_ROUTES: the ten k= routes, /rp-remind/stop, /sponsor-confirm,
 *   /sponsor-decide). Each runs the route exactly as its old link did and
 *   answers JSON instead of the page: {ok, title, lines, button, go}, CORS for
 *   agsist.com, no caching. GET changes nothing (a scanner that runs the
 *   page's script presses nothing); the page's button POSTs the same params.
 *   A line holding an address is left out of the JSON. A link that is not
 *   valid answers ok:false. No secret is set: a 503 in JSON. Old worker links
 *   (already in inboxes) work exactly as before. No new binding or secret.
 * v5.47 (2026-10-22): RAIN PRINT TAKES ORDERS THROUGH AN OUTAGE (the build rules
 *   14, after the Oct 21 block). The page now goes to Stripe whatever this
 *   worker does; this version makes the records from Stripe afterward and
 *   keeps them right under a burst. No new route, binding or secret.
 *   - A paid session with no press on record (the press post failed) gets
 *     its record from Stripe's own: the key comes from the session id
 *     (rpo:<created ms>:<8 hex of SHA-256(session)>), so a webhook, its
 *     retries (Stripe signs each retry anew, so a late one passes the 5
 *     minute check) and the poll all land on one record. A design code ref
 *     fills design_url, place, year, style and name (no_press only when
 *     there is no design; from_stripe true). The poll in /rp-order/list now
 *     does the same for a paid session with a design ref and no press, and
 *     reads Stripe for at least the whole days window, so payments made
 *     while this worker was out are found even after Stripe stops retrying.
 *   - Refs take RPH-<10> and GIFT-RPH-<10>: the page's hash of a long
 *     design's code when no short link could be had; the design went to the owner
 *     by the backup form (design_by "backup form").
 *   - Serials: /rp-order/list settles them across every record in the order
 *     paid: a serial held by an earlier record is taken off a later one, and
 *     each paid print without one gets the next after the highest in use or
 *     the counter. The webhook's own first pick starts past the highest on
 *     record too, and a counter write KV refuses (one write a second to a
 *     key) no longer fails the webhook. /rp-order/list answers one record per
 *     paid session.
 *   - POST /rp-logo?id=<id>: a logo the page kept in the browser while this
 *     worker was out goes up under the id its design already carries, taken
 *     only when the id is the PNG's own (12 letters from SHA-256 of the
 *     bytes, the same letters as before). Without ?id= nothing changes.
 * v5.46 (2026-10-21): NO ADDRESS IN ANY EMAILED LINK (Oct 21: a Daily link
 *   with ?e=<address> on a workers.dev host was reported as phishing and the
 *   host was blocked). Each address gets one link id: 16 letters of
 *   DK_B32 from HMAC-SHA256(UNSUB_SECRET, "lid|" + address), so it is the
 *   same id every time with no lookup and reveals nothing. lid:<id> =
 *   the address (no expiration) lets the routes find it again. The list
 *   routes the senders read (/list?format=json, /alert-list, /notice-list,
 *   /watch-list, /elevator-watch-list, /price-watch-list) add lid to each
 *   row, writing lid:<id> the first time (one KV list of lid: per call, then
 *   at most LID_NEW_MAX new writes a call; a row past that has no lid this
 *   call and the sender skips it until the next run). Every route that took
 *   ?e=&t= (unsubscribe, alert-unsubscribe, notice-unsubscribe, daily-elev,
 *   watch-, elevator-watch- and price-watch- confirm and unsubscribe) also
 *   takes ?k=<id>&t= with the same extra params, t = hmac16(id + the same
 *   suffix as before, e.g. "|de", "|c|" + f, "|pw"). A bad t, a bad id or an
 *   id with no lid: record answers "That link isn't valid." with a 403. A
 *   good one finds the address and runs exactly the old logic; the page's
 *   button posts back with k= and t=, never the address. Old ?e=&t= links
 *   (already in inboxes) work exactly as before. Nothing is logged. No new
 *   binding and no new secret. scripts/email_links.py builds the links and
 *   refuses a message with an address in any link.
 * v5.45 (2026-10-21): READER COUNTS BY AREA (Oct 21: the insight
 * machine's collection jobs, "counts only"). New route GET /count-area
 *   ?part=<daily|alerts|watch|ewatch|pwatch|notices|rp_designs|rp_orders>
 *   [&cursor=][&limit=] (Bearer LIST_TOKEN only; 403 otherwise and whenever
 *   ?token= is in the address; no-store). Read-only. One page of one list,
 *   at most 400 records a call (1 list + 400 reads stays under the 1,000 KV
 *   operations a call), answered as counts: {ok, part, n, counts: {dim:
 *   {value: n}}, cursor} ("" on the last page). Never an address, a full
 *   ZIP, a place name or a design: daily by ZIP3 (first three digits) and
 *   sign-up page; alerts and Rain Print designs and orders by the two-letter
 *   state at the end of their place ("?" when there is none); county
 *   watches by the state FIPS of each watched county; notices by topic kind,
 *   rent state, rain-year state FIPS and the gauge list's ZIP3; elevator and
 *   price watches as totals (price watches also by symbol). Designs also by
 *   year, orders also by product and paid. The job that reads it
 *   (scripts/reader_area_counts.py, in morning-report.yml) adds the pages up
 *   and withholds every cell under 3 before anything is saved. Every other
 *   route answers as before. No new secret.
 * v5.44 (2026-10-21): TWO STANDING LISTS ON /notice (Oct 21). /notice
 *   takes two more topics, both recurring and both their own list, apart from
 *   the Daily (a reader can have either without AGSIST Daily):
 *     reports  the report-day email alone ("USDA vs the trade", the WASDE
 *              summary), from the WASDE ask on /usda-calendar, /whats-priced-in
 *              and the report pages. scripts/send_report_day.py mails these
 *              readers beside the Daily readers with report days on, once
 *              each.
 *     cot      "Funds this week", one email after each CFTC Commitments of
 *              Traders release (scripts/send_cot_weekly.py from
 *              cot-release-watch.yml), from /cot and the futures and cattle
 *              pages.
 *   Same record as every notice: note:<email>.t[topic] = {ts, src}; the
 *   senders read GET /notice-list?topic=reports|cot and never mark them sent
 *   (they dedupe with /flag, as the Daily does). Single opt-in, like the
 *   Daily, the hail alerts and the other notices. /notice-unsubscribe with
 *   &topic= names the list on its page, and a POST that removed one of these
 *   writes unsx:<reports|cot>:<reader|cleanup>:<ms>:<rand> (no address).
 *   GET /count adds lists {reports, cot}: {n, by_source {src: n}, unsubs
 *   {h24, d7, cleanup_h24, cleanup_d7}}. unsubs {daily, alerts} is unchanged.
 *   Every other route and topic answers exactly as before. No new binding and
 *   no new secret.
 * v5.43 (2026-10-20): EMAIL ME THIS DESIGN. New routes only;
 *   every other route answers as before. No new binding and no new secret;
 *   one new optional variable, RP_DESIGN_EMAIL_LIVE.
 *   POST /rp-remind (public, publicGate, RATE 5 an hour, 20 a day per
 *     address, 300 for everyone) {email, code (the design code, as /rp-short
 *     takes it), ref (optional: the Stripe ref when it differs, RPS-<id>),
 *     daily (true only when the reader ticked it), source}. Kept as
 *     rpr:<hmac16(email)>:<hmac16(email|code)> = {email, code, ref, ts, src,
 *     sent, reminded, done}, 7 days. The same email and design again changes
 *     nothing (dup). At most 5 designs an address at a time. A new one starts
 *.github/workflows/rp-design-email.yml (GH_DISPATCH_TOKEN; a dry run,
 * every email to the owner, unless RP_DESIGN_EMAIL_LIVE is "1"). daily:true
 *     also joins AGSIST Daily as /subscribe does.
 *   GET /rp-remind/list (Bearer LIST_TOKEN only): the live ones, with
 *     stop_t = hmac16("rp-remind-stop|" + key) for the stop link.
 *   POST /rp-remind/mark {key, stage: sent|reminded|done, why?} (Bearer
 *     LIST_TOKEN only): each stage once (again: already), so each address gets
 *     the link once and at most one reminder. done = no reminder will go
 *     (a paid order matched, too late, or stopped).
 *   GET /rp-remind/stop?k=&t= asks; POST to it marks done (why "stopped").
 *   scripts/rp_design_email.py sends both emails; the log prints counts only.
 * v5.42 (2026-10-20): YOUR ELEVATORS IN AGSIST DAILY. New routes only;
 *   every existing route answers as before. No new binding and no new secret.
 *   A Daily record (sub:<email>) may carry el: up to 6 elevator ids, each the
 *   8-hex FNV-1a of the bids network's place key ("operator|branch|city|state",
 *   components/cb-myelev.js placeId). scripts/send_daily.py puts those
 *   elevators in that reader's Daily. /list?format=json adds el only to a
 *   record that has one (every other record is byte-for-byte as before);
 *   /count adds daily_with_elevators (a count).
 *   GET  /daily-elev?e&t   t = hmac16(e + "|de") with UNSUB_SECRET, the link in
 *     the Daily's footer. A page with one button; nothing changes on GET.
 *   POST /daily-elev?e&t   only for an address on the Daily: a new random
 *     24-character key, dk:<key> = {e, ts (the Daily record's ts)}, kept 400
 *     days; the page links to agsist.com/cash-bids#dk=<key> (a fragment: it
 *     never reaches a server or analytics). The page stores the key and drops
 *     the fragment. A re-subscribe (new ts) or an unsubscribe ends every key.
 *   POST /daily-elev/me  {k}             -> {ok, ids, max}   (publicGate, RATE)
 *   POST /daily-elev/set {k, ids, forget} -> {ok, n}: ids replace el (6 at
 *     most, 8 hex each, no repeats); forget:true also deletes the key. The
 *     address never leaves the worker on these routes.
 * v5.41 (2026-10-20): UNSUBSCRIBE COUNTS for the owner's morning email. A POST to
 *   /unsubscribe or /alert-unsubscribe that removed a real record also writes
 *   unsx:<daily|alerts>:<reader|cleanup>:<ms>:<rand> ("" value, no address,
 *   kept 8 days); cleanup is scripts/list_hygiene.py (its User-Agent) removing
 *   a bounced address. GET /count adds unsubs {daily, alerts: {h24, d7,
 *   cleanup_h24, cleanup_d7}}. Every other route answers as before.
 * v5.40 (2026-10-20): GIFT CARDS GO OUT BY EMAIL (no more card links sent by hand). POST /rp-gift/issue
 *   (Bearer LIST_TOKEN, as before) also takes {order_key, to, message}: the
 *   paid record of a this-year gift (rpo:..., ref GIFT-...) gets its card,
 *   locked to the record's design (a GIFT-RPS-<id> is looked up in rps),
 *   product from the record, order_ref the Stripe session id, ships January,
 *   status redeemed with prepaid true (the address was given at Stripe
 *   checkout, so the receiver has nothing to fill in). The record keeps
 *   gift_card {code, no, last4, key, at, session}; a second call answers the
 *   same card (already: true), so one card per paid order. Refused for an
 *   unpaid record (409), a record that is not a gift (409) or a design that
 *   can't be read (409). POST /rp-order/gift-mailed {key} marks the buyer's
 *   gift card email sent, once, like /rp-order/mailed (409 before the card).
 *   /rp-order/list adds gift_card {no, last4, at} (never the code) and
 *   gift_mailed. /rp-gift/check and /rp-gift/card add prepaid (also true for a
 * card the owner issued as already redeemed); /rp-gift/redeem answers a prepaid
 *   card 409 "This gift is already paid for and on its way. There is nothing
 *   to fill in." Every other route answers as before. No new secret.
 * v5.39 (2026-10-20): MONTHLY BACKUP. New route GET /export (Bearer
 *   LIST_TOKEN only; 403 otherwise, and 403 whenever ?token= is in the
 *   address, so the token never sits in a URL). Read-only: every key in the
 *   SUBS namespace with its value, metadata and expiration where present, one
 *   page at a time: {ok, keys: [{name, value | value_b64, metadata?,
 *   expiration?}], count, cursor, done}. Pass ?cursor= from the last answer
 *   until done is true. A value that is not UTF-8 text (a logo PNG) comes as
 *   value_b64. ?limit= 1..900 keys a page (default 500), so one call stays
 *   under 1,000 KV operations; values are read 50 at a time and a page stops
 *   early past 8 MB of values (the cursor then resumes inside the KV page).
 *   no-store, never cached. scripts/backup/backup-agsist.ps1 reads it once a
 *   month to the owner's SSD. No new binding and no new secret; every other route
 *   answers as before.
 * v5.38 (2026-10-20): THE DIGITAL FILES GO OUT ON APPROVAL. POST
 *   /rp-order/delivered {key, how} (Bearer LIST_TOKEN only): the files email
 *   for an approved, paid digital file went out (scripts/rp_buyer_email.py,
 *   how "email"), or the files were too big to attach and the owner sends them
 *   (how "hand"). Kept as delivered {at, session, how}, never the address it
 *   went to; once per record (again: already). Refused for a print (409 "not
 *   a digital file") or a record not approved (409). /rp-order/list adds
 *   delivered. No new secret, binding or variable.
 * v5.37 (2026-10-20): THE PROOF IS THE EMAIL. POST /rp-order/approve {k, t}
 *   (public, publicGate, RATE): k is the record key, t = hmac16("rp-approve|" + k)
 *   with UNSUB_SECRET; a right pair on a paid record sets approved {at} once
 *   (again: already, same time) and starts the email job for 
 *   alert. Wrong or missing t: 403. /rp-order/list adds approved, approve_t,
 *   approved_alerted and approval_overdue (proof mailed 3 business days ago,
 *   Mon to Fri, no answer; never approved for the buyer). POST
 *   /rp-order/approved-alerted {key} marks the owner's approval alert. No new secret.
 * v5.36 (2026-10-20), part 2: ORDER ALERTS. POST /rp-order/stripe is Stripe's webhook
 *   (checkout.session.completed when paid, checkout.session.async_payment_succeeded),
 *   checked with the new secret STRIPE_WEBHOOK_SECRET (Stripe-Signature, HMAC
 *   SHA-256, 5 minutes' tolerance; 400 otherwise). It marks the press paid
 *   (paid.via "webhook"), hands a print its serial, keeps a paid session with
 *   no press as its own record (no_press), once per session (rpo-ev:<id>),
 *   and starts.github/workflows/rp-buyer-email.yml when GH_DISPATCH_TOKEN is
 *   set (RP_BUYER_EMAIL_LIVE = "1" lets the buyer email reach buyers; else a
 *   dry run). POST /rp-order/alerted {key} marks the owner's alert sent, like
 *   /rp-order/mailed. The poll in /rp-order/list stays as the backup.
 *   New optional secrets STRIPE_WEBHOOK_SECRET, GH_DISPATCH_TOKEN; variable
 *   RP_BUYER_EMAIL_LIVE. Every other route answers as before.
 * v5.36 (2026-10-20): RAIN PRINT ORDER RECORDS. A $19 Stripe payment showed
 *   no design (Stripe keeps client_reference_id on the Checkout Session, not
 *   on the payment page). New routes only; every other route answers as before.
 *   POST /rp-order (public, publicGate, RATE["/rp-order"]): one record per press
 *     of Pay on /rain-print, sent before the page opens Stripe: {ref (the same
 *     client_reference_id Stripe gets: a design code, GIFT-<code>, RPS-<id> or
 *     GIFT-RPS-<id>), product, price shown, design_url, place, year, style,
 *     name, markers, dedication, gift}. rpo:<ts>:<rand>, kept 120 days. Never an
 *     email, a buyer name or an address: unknown fields are dropped.
 *   GET /rp-order/list?days=N (Bearer LIST_TOKEN only; default 14, at most 120):
 *     the records, newest first. With the optional secret STRIPE_READ_KEY (a
 *     restricted key, read on Checkout Sessions), each record a completed,
 *     paid Checkout Session's client_reference_id matches is marked paid
 *     (amount, time, session id; never the customer); the rest say "pay
 *     pressed". A paid print or framed print gets the next serial (rpo-serial
 * counter, never 0; 0 is the owner's test print; with no counter stored the first is
 * No. 0002, as No. 0001 is his wife's print) and keeps it. fulfill_url is
 *     the design link with maker=1 (and serial=N for a print).
 *   POST /rp-order/mailed {key} (Bearer LIST_TOKEN only): the buyer's email
 *     for this paid record went out (scripts/rp_buyer_email.py); kept as
 *     mailed {at, session}, never the address. A second call changes nothing,
 *     so each paid session gets one email.
 *   GET /rp-order/buyer?key= (Bearer LIST_TOKEN only): for the buyer email,
 *     the paid record's session read from Stripe now: {livemode, email}.
 *     Nothing stored. The one place the read key lives is this worker.
 *   POST /rp-order/serial {last} (Bearer LIST_TOKEN only): the last serial
 *     already used, so the next one handed out is last + 1.
 *   New optional secret STRIPE_READ_KEY; no new binding.
 * v5.35 (2026-10-20): BUSINESS LISTS OF 100 WITH ADDRESSES. kind
 *   rain-print-business takes towns up to 20,000 characters (was 8,000), so
 *   100 ship-to-each customers with mailing addresses fit; POST /form takes a
 *   body up to 48 KB (was 16 KB). Every field cap of every other kind is
 *   unchanged. No new route, binding or secret.
 * v5.34 (2026-10-20): A BOARD SIG PASTES BY HAND. New routes only; every
 *   existing route answers exactly as before. No new binding and no new secret.
 *   NEW Cooperative's site puts a Cloudflare bot check in front of the bids
 *   reader, which does not try to get past it. The owner opens their public bid page
 *   in his own browser and pastes it into elev-admin.html; the page reads the
 *   table and sends the rows as printed.
 *   POST /elev/admin/paste  Bearer LIST_TOKEN {site, locations: [{name, rows:
 *     [{commodity, delivery, cash, basis, future, change}]}]}: every cell is
 *     checked against the shape the site prints ("10/1/2026 - 10/31/2026",
 *     "$4.26", "-35", "461-4", "-5-4"); nothing is stored unless all pass and
 *     there is at least one row. Stored as paste:<site> = {site, name, page,
 *     source, pastedAt (this Worker's clock when it was saved, the price's
 *     "as of"), locations, rows}. 256 KB at most.
 *   GET /elev/paste/<site>: that record, public (the elevator's own posted
 *     numbers, nothing private), max-age 60. dnilgis/bids reads it.
 *   GET /elev/paste-status: {site: {pastedAt, rows, locations}} for each site.
 *   Sites: PASTE_SITES (newcoop only for now).
 *   GET /sponsor-apps answers with CORS for agsist.com (elev-today.html lists
 *   the open applications by company and tier); same token, same body.
 * v5.33 (2026-10-20): GA GATE. New route GET /ga-ok answers {"ok":true} or
 *   {"ok":false}: false when Cloudflare puts the request on a cloud, hosting
 *   or data center network (request.cf.asn in CLOUD_ASNS, or a hosting word
 *   in request.cf.asOrganization). components/ga-gate.js loads Google
 *   Analytics only on true (Oct 20: readers anywhere count, data centers
 * do not). Nothing is logged or stored, no IP is read. Private, max-age
 *   3600; CORS for agsist.com only. Every other route answers as before.
 *   No new binding and no new secret.
 * v5.32 (2026-10-20): RENT NOTICE, EVERY YEAR. POST /notice with a rent:<st>
 *   topic this address already had mailed (sent set) starts it over: {ts:
 *   now, src}, no sent. scripts/send_rent_notice.py reads it unchanged (the
 *   first release after ts). The page remembers rent:<st>:<year> and asks
 *   again the next year. Every other route and topic answers as before.
 * v5.31 (2026-10-19): the Daily sponsor tier id is "daily" (never the old
 * name). POST /sponsor-apply takes tier page|supporter|daily; every other
 *   route answers exactly as before. No new binding and no new secret.
 * v5.30 (2026-10-18): THE HAY BOARD (agsist.com/haymow). New routes only;
 *   every existing route answers exactly as before. No new binding and no new
 *   secret. Readers post hay or forage for sale or wanted; buyers and sellers
 *   call each other. AGSIST takes no cut and ranks nothing by payment.
 *   hay:<id> = {id, kind sale|wanted, zip, place, lat, lng (ZIP centroid, 2
 *     decimals; from the bids ZIP table, then Open-Meteo, when the page sends
 *     none), product, cutting, bale, count, price, unit bale|ton, weight,
 *     rfv, rfq, cp, delivery no|yes|miles, note (300), name (60), phone,
 *     email, ts, updated, exp, status live|held|hidden, why_hidden, reports
 *     [{who (IP hmac), why, ts}], n, hn, kh}, stored with a KV expiration at
 *     exp (30 days). kh = hmac16("hay|" + key); the key is never stored.
 *   POST /hay/post    publicGate, 4 KB, honeypot, RATE 3 an hour, 10 a day
 *     per address, 300 for everyone. Tags stripped; a link, or a phone or
 *     email in the note or name, is refused. Repeated text or all caps is
 *     stored as held (not shown) until the owner clears it. -> {id, key, status, exp}
 *   POST /hay/mine, /hay/edit, /hay/renew, /hay/delete {id, key,...}: the
 *     poster's own post. edit checks every field again; renew adds 30 days,
 *     at most 60 days ahead.
 *   GET  /hay/feed?lat&lng&mi&kind  live posts WITHOUT phone or email
 *     (has_phone, has_email instead), nearest first with mi when lat/lng are
 *     given, else newest first. public, max-age=60.
 *   POST /hay/contact {id}  the name, phone and email of one live post (RATE
 *     20 an hour, 60 a day per address), so contacts are never in the feed.
 *   POST /hay/report {id, why}  one report per address; 3 from different
 *     addresses hide the post until the owner clears it.
 *   GET  /hay/admin/list[?new=1], POST /hay/admin/hide {id},
 *     /hay/admin/clear {id}, /hay/admin/mark {ids}: Bearer LIST_TOKEN only.
 *     scripts/form_digest.py mails the owner the new and newly hidden posts (public
 *     text only) and marks them.
 * v5.29 (2026-10-17): PRF GRID INDEX NOTICE. /notice takes one more topic,
 *   prf:<grid id> (an email each time USDA RMA posts a final PRF index for a
 *   pair of months on that grid, from /prf and the PRF county pages). The id
 *   is a whole number, no leading zero, 6196 to 34941, on RMA's quarter-degree
 *   lattice over the 48 states (row 20 to 116, column 21 to 251 of 300).
 *   This topic recurs, so it keeps two more fields:
 *     after  "YYYY-II" (II = 01 Jan-Feb.. 11 Nov-Dec), the newest final
 *            interval the page showed when the reader asked; optional, kept
 *            from the first ask only;
 *     iv     the newest interval mailed (or skipped as already out),
 *            written by POST /notice-mark {email, topic, interval, quiet?}.
 *            A prf topic needs interval there; iv never moves back. quiet:true
 *            records iv without setting sent (nothing was mailed).
 *   /notice-list returns after and iv on the rows that have them.
 *   scripts/send_prf_notice.py mails it from prf.yml. Every other topic and
 *   route answers exactly as before. No new binding and no new secret.
 * v5.28 (2026-10-17): RAIN YEAR NOTICE. /notice takes one more topic,
 *   rainyear:<YYYY>:<county FIPS> (one email in January with that county's
 *   full-year rain, from the county rain pages, /rain/<state>/<county>). The
 *   year must be this year (or last year during January); the FIPS is 5
 *   digits with a real state code. /notice-mark and /notice-unsubscribe take
 *   any year. scripts/send_rain_year.py mails it from county-rain.yml.
 *   Every other topic and route answers exactly as before. No new binding
 *   and no new secret.
 * v5.27 (2026-10-17): RAIN PRINT OPTIONS IN SHORT LINKS. POST /rp-short takes a design
 *   code whose key field carries the units-and-language letter (A to H, 2026-10-16)
 *   and the 2026-10-17 options after a ~ (crop and its two days, plant drawings,
 *   a usual year, history, frost, hottest and coldest, the temperature band); both
 *   were refused before, so those designs had no short link. Every other route
 *   answers as before.
 * v5.26 (2026-10-15): RAIN PRINT GIFT CARDS. POST /rp-gift/redeem compares a
 *   locked card's design with the design the buyer sends after expanding an
 *   RPS-<id> reference (a design past 300 letters goes as its short id) from
 *   its rps:<id> record; before, every long design was refused as "not the
 *   giver's design". The order also takes the logo from that full code.
 *   order_ref (issue) takes underscores and up to 80 characters, so a Stripe
 *   id (pi_..., cs_...) fits. Every other route answers as before.
 * v5.25 (2026-10-14): /rp-short allows 200 new ids an hour and 600 a day per
 *   address (was 60 and 200); the daily total for everyone stays 600.
 * v5.24 (2026-10-14): THREE SMALL FIXES (panel 3). Every route answers as
 *   before except:
 *   - a public POST over the day's cap for EVERYONE answers 429 with
 *     error "busy today" (the per-address caps keep the old body), so a page
 *     can say "lots of people today" instead of "from here";
 *   - /notice topic rain-gauge asked again takes the new ZIP and note when
 *     given (the first ts and src stay);
 *   - POST /rp-logo refuses a PNG with text chunks (tEXt, zTXt, iTXt) or more
 *     than 64 KB of chunks other than IHDR, PLTE, IDAT and IEND (an ICC
 *     profile still fits): 400 "not a plain PNG".
 *   No new binding and no new secret.
 * v5.23 (2026-10-14): RAIN PRINT LOGOS. New routes, one new optional field on
 *   two form kinds, and a longer key field in a design code; every existing
 *   route answers exactly as before. No new binding and no new secret: the
 *   logos live in the SUBS KV (a value may be up to 25 MiB; these are 2 MB at
 *   most).
 *   POST /rp-logo  body = the PNG bytes the page made (components/rp-logo.js
 *     reads the buyer's PNG, JPG, WebP or SVG in the browser, trims it, caps
 *     the longest side at 1600 px and draws it out as a PNG; an SVG is never
 *     sent or stored, only its pixels). Origin agsist.com or www and
 *     Content-Type image/png (403 / 415 otherwise), 2 MB at most (413). The
 *     bytes must be a whole PNG: the signature, an IHDR of 1 to 1600 px each
 *     way, every chunk inside the body, an IDAT and IEND last (400
 *     otherwise). RATE["/rp-logo"]: 10 an hour, 20 a day per address, 100 for
 *     everyone a day. Answers {ok:true, id, w, h}. The id is 12 random
 *     characters of lowercase Crockford base32 (0-9 a-z without i l o u, 60
 *     bits from crypto.getRandomValues), so nobody can guess another buyer's.
 *     Stored as rpl:<id> = the bytes, metadata {w, h, ts}, for 400 days.
 *   GET  /rp-logo/<id>  the PNG (image/png, nosniff, a sandbox CSP, public,
 *     a year, immutable; CORS for agsist.com so the page can read it into a
 *     canvas), or 404. Uppercase and the look-alikes (I L -> 1, O -> 0) read
 *     as the id. The same per-isolate brake as /rp-short/<id>: 30 unknown ids
 *     an hour per address, then 429.
 *   An order keeps its logo for good: kind rain-print-order and
 *   rain-print-business take logo (the id, optional), rain-print-order also
 *   reads it from its design code (and so does a gift card redeem), and a
 *   stored order, quote or locked gift card rewrites rpl:<id> without its
 *   expiry. The forms digest prints "Logo: <link>".
 *   /rp-short and the gift card lock take a v2 design code whose key field is
 *   5 letters, or 18 with a logo: "LPCSX" + i (one ink color) or c (its own
 *   colors) + the 12-character id.
 * v5.22 (2026-10-13): PRF STATE SPONSOR INQUIRIES. One new form kind on
 *   POST /form; every existing route answers exactly as before. No new
 *   binding and no new secret.
 *   kind prf-sponsor (agsist.com/prf-sponsor) takes business (120), name
 *     (80), email, phone (optional; at least 10 digits when given, 30),
 *     states (the PRF state codes asked about, at least one, as an array or
 *     "IA, NE"; known PRF states only, each once, stored A to Z as "IA, NE"),
 *     line (the one line they tried in the preview, 120, optional), website
 *     (320, optional, http(s) only), message (1000, keeps line breaks,
 *     optional) and page. Same publicGate, 16 KB cap, rate limits, honeypot,
 *     year-long storage and digest as the other kinds; /count forms gains
 *     prf-sponsor. Nothing is published from an inquiry and no price is
 *     sent: the owner replies, and a sale is a line in data/prf-sponsors.json.
 * v5.21 (2026-10-13): AN ELEVATOR ASKS TO POST ITS OWN BIDS. One new form
 *   kind on POST /form and two new admin routes; every existing route answers
 *   exactly as before. No new binding and no new secret.
 *   kind elevator-listing (agsist.com/list-your-elevator) takes elevator
 *     (120), town (80), state, zip (5 digits), name (80), role (80), phone (at
 *     least 10 digits, 30), email, crops (corn, soybeans, wheat, sorghum,
 *     oats, other; at least one, stored as "corn, soybeans"), how (email |
 *     phone | not-sure), note (600, keeps line breaks, optional), dir_id (the
 *     bids network directory id the link came from, known:... or reg:...,
 *     200, optional) and page. Same origin check, 16 KB cap, rate limits,
 *     honeypot, year-long storage and digest as the other kinds; /count forms
 *     gains elevator-listing. Nothing is published from a request: the owner calls
 *     the elevator, then makes the listing on elev-admin.html.
 *   GET  /elev/admin/requests  Bearer LIST_TOKEN: every elevator-listing post
 *     with its key and status (pending | created | dismissed), newest first.
 *   POST /elev/admin/request   Bearer LIST_TOKEN {key, status, id?}: marks
 *     one request; id (the listing made from it) only with created. The
 *     record keeps its one-year expiry.
 * v5.20 (2026-10-13): THE ELEVATOR PORTAL. New routes only; every existing
 *   route answers exactly as before. No new binding and no new secret. An
 *   elevator keeps its own listing from a private phone link
 *   https://agsist.com/post?k=<key> (post.html, components/elev-post.js);
 *   The owner adds elevators from elev-admin.html.
 *   elev:<id> = {id, name, town, state, zip, lat, lon, active, contact
 *     {name, phone}, email (private, never in the feed), hours {text,
 *     harvest}, closed_until, note (140 at most), bids [{crop, period, start,
 *     end, futures, basis}] (12 rows at most), bids_updated_at,
 *     info_updated_at, created_at}.
 *   elevkey:<hmac16(UNSUB_SECRET, "elev|" + key)> = id, with {id} as list
 *     metadata. The key (24 random base32 characters) is never stored.
 *   POST /elev/admin/create, /elev/admin/rekey, /elev/admin/active and
 *     GET /elev/admin/list take "Authorization: Bearer LIST_TOKEN" only.
 *     create refuses an id that exists; rekey makes a new link and the old
 *     one stops working at once.
 *   POST /elev/me {k} and POST /elev/save {k, bids?, hours?, contact?, note?,
 *     closed_today?, no_change?} go through publicGate and rateLimit. save
 *     checks every field before it stores anything; unknown fields are
 *     ignored. bids_updated_at moves when the bids change or on no_change;
 *     info_updated_at when hours, contact, note or closed change.
 *   GET /elev/feed: every listing that is on, minus email, public max-age=60.
 * v5.19 (2026-10-13): GET /where, for the Rain Print page's first print.
 *   Answers with the town Cloudflare already puts on the request (req.cf:
 *   country, region, regionCode, city, latitude, longitude), so the page can
 *   draw the reader's own area with no location prompt. Nothing is stored or
 *   logged, no KV is touched, Cache-Control: private, no-store. Only the
 *   agsist.com origins get CORS. Outside the US, or with no city, it answers
 *   {ok:false} and the page draws its usual sample. Every other route answers
 *   exactly as before. No new binding and no new secret.
 * v5.18 (2026-10-13): RAIN GAUGE WAITING LIST. /notice takes one more topic,
 *   "rain-gauge" (updates on the rain gauge the owner is designing, from
 * /rain-gauge). With that topic only, an optional 5-digit zip and an
 *   optional one-line note (what the reader wants the gauge to do, control
 *   characters stripped, 280 characters at most) are kept on the topic:
 *   note:<email>.t["rain-gauge"] = {ts, src, zip?, note?}. /notice-list
 *   (token only) returns zip and note on rows that have them. Every other
 *   topic and route answers exactly as before; /count's notices {topic: n}
 *   counts it. scripts/send_notice.py has no template for it, so nothing
 *   is mailed. No new binding and no new secret.
 * v5.17 (2026-10-13): RAIN PRINT BUSINESS MINIMUM 5. kind rain-print-business
 *   takes quantity 5 to 500 (was 10 to 500), a product decision; nothing else
 *   changes. 4 and under still answer "invalid quantity".
 * v5.16 (2026-10-13): RAIN PRINT GIFT CARDS. New routes only; every existing
 *   route answers exactly as before. No new binding and no new secret: the
 *   records live in the SUBS KV, signed with UNSUB_SECRET, and the owner's routes
 *   take LIST_TOKEN. A card is only issued after the giver has paid.
 *   Code: RP-XXXX-XXXX-XXXX, 11 random Crockford base32 characters (0-9 A-Z
 *     without I L O U, from crypto.getRandomValues) and a mod-37 check
 *     character (a draw needing one of the 5 symbols past V is thrown away, so
 *     the card shows letters and digits only). Typed any case, spaces and
 *     dashes ignored, I L read as 1, O as 0. No expiry.
 *   Stored as rpg:<hmac16("rp-gift|" + CODE)> (never the code itself) =
 *     {v, kind open|locked, product, status issued|pending|redeemed|void,
 *     issued_ts, no, last4, order_ref, giver {name, email}, to, from_line,
 *     message (240), lock null|{design_code, edit none|name}, ships
 *     now|january, prepaid (v5.40; always written since v5.64), redeemed_ts, redeem_key, form_key, void_reason, void_ts,
 *     replaces, replaced_by}. Indexes rpg-ref:<order_ref> and
 *     rpg-by:<hmac16("rp-gift-by|" + email)> list record keys; rpg-n counts
 *     cards for "No. 0007".
 *   POST /rp-gift/issue   the owner only: "Authorization: Bearer <LIST_TOKEN>"
 *     (?token= is refused on these routes). JSON {product, order_ref, kind,
 *     giver {name, email}, to, from_line, message, lock {design_code, edit},
 *     ships, already_redeemed}. Answers {code, card_url, no, last4, key};
 *     card_url = https://agsist.com/rp-gift?c=CODE&k=hmac16("rp-gift-card|"
 *     + CODE). A locked card for this year or later ships "january" unless
 *     ships is given.
 *   POST /rp-gift/void    the owner only. {code | key, reason, force, reissue}.
 *     A used card needs force:true. reissue:true issues a new code with the
 *     same giver, words and order (lost codes) and answers its card_url.
 *   GET  /rp-gift/find?order_ref= | ?email=   the owner only. The cards on file
 *     (last4, status, dates), never a code.
 *   GET  /rp-gift/card?c=&k=   the printable card's fields, message included;
 *     404 without the right k. no-store.
 *   POST /rp-gift/check {code}   public: publicGate, 1 KB, RATE 20 an hour,
 *     60 a day, 1000 for everyone a day, and 10 unknown codes an hour per
 *     address per isolate (then 429 for every code). Answers kind, product,
 *     to, from_line, lock, ships, status, redeemed_on; never the giver's email
 *     or message.
 *   POST /rp-gift/redeem   public: publicGate, 8 KB, RATE 5 / 10 / 100, the
 *     same miss cap. {code, choice, name, email, address, notes, design_url,
 *     design_code}, checked by the rain-print-order rules. A locked card takes
 *     only its design (edit "name": the name line may differ). Single use:
 *     status pending with a fresh redeem_key, read back, then a normal
 *     form:rain-print-order post with gift_card "RP-...-X2F4 (No. 7)",
 *     gift_card_paid, gift_card_order, gift_card_from (gift_card_upgrade when
 *     the choice is above what was paid; gift_january for a January card),
 *     so the hourly digest mails the owner, then status redeemed. Each redeem also
 *     writes rpg-used:<record id>:<ts>:<key>; a second one sets
 *     gift_card_twice "yes" on the order. 409 when used
 *     ("This card was used on Dec 28, 2026."), 410 when void. KV has no
 *     compare-and-swap: two redeems at different edges inside about a minute
 *     could both pass; the digest flags the same card twice and the owner honours
 *     the first. A redeem that dies while pending frees the card after 2 min.
 * v5.15 (2026-10-13): /rp-short also takes a v2 Rain Print design code
 *   ("2|place|station|year|LPCSX|name[|day|label]...[|dedication]": the style
 *   and two switches in a fifth key letter, an optional dedication last). v1
 *   codes are checked exactly as before. Nothing else changed.
 * v5.14 (2026-10-13): RAIN PRINT SHORT LINKS. New routes only; every existing
 *   route answers exactly as before. The print's QR used to carry
 *   agsist.com/rain-print?d=<design code> (QR version 6 to 10); it can now
 *   carry HTTPS://AGSIST.COM/R?<id>, a 5-character id (26 bytes in byte mode,
 *   exactly what version 2 holds at level M: 25 x 25 modules). /R (R.html,
 *   r.html) looks the id up here and opens /rain-print?d=<code>.
 *   POST /rp-short  JSON {code}. A public POST: publicGate (Origin agsist.com
 *     or www, Content-Type application/json) and RATE["/rp-short"] (60 new
 *     ids per address an hour, 200 a day, 600 for everyone a day; a repeat of
 *     a known code is not counted and writes nothing). code is a plain Rain
 *     Print design code, checked against the v1 rules of decodeCode in
 *     components/rain-print.js (base64url, 8 to 400 characters; a GIFT- code
 *     is refused). Only a design code is stored, never a URL: /R always builds
 *     /rain-print?d=<code> itself. Body at most 1 KB. Answers {ok:true, id}.
 *     The id is the first 5 characters of Crockford base32 (0-9 A-Z without
 *     I L O U) of SHA-256(code); if that id already holds a different code it
 *     grows to 6, 7, then 8 characters (409 past 8). Stored as rps:<id> =
 *     code, no expiry. Idempotent: the same code always gets the same id.
 *   GET  /rp-short/<id>  {ok:true, code} (Cache-Control public, a week,
 *     immutable), or 404 (not cached). Only rps:<id> keys for a well-formed id
 *     are ever read. Lowercase and the Crockford look-alikes (I L -> 1, O -> 0)
 *     are read as the id. CORS for agsist.com. Per isolate, 30 unknown ids
 *     an hour per address, then 429 (walking the 33.5 million 5-letter ids).
 *   No new binding and no new secret (rps: keys live in the SUBS KV).
 * v5.13 (2026-10-13): HARDENING. Every existing route answers as before for a
 *   real AGSIST page and for the jobs. No new binding and no new secret.
 *   - Public POSTs (/subscribe, /notice, /alert-subscribe, /watch-subscribe,
 *     /elevator-watch-subscribe, /price-watch-subscribe, /sponsor-apply,
 *     /form) need Origin https://agsist.com or www and Content-Type
 *     application/json (403 / 415 otherwise), so another site cannot post
 *     through its visitors' browsers. /subscribe still takes a form body from
 *     an AGSIST page (daily.html's no-script form, cached older pages).
 *   - One rate limit for all of them (RATE): per client IP (IPv6 by /64, kept
 *     only as an HMAC) an hour and a day, and a daily total per route that
 *     guards the Gmail sending cap. One KV key per accepted post under
 *     rlq:<route>:<day>:, counted with one list; the hourly number is also
 *     held exactly inside each isolate. 429 when over. /form keeps its v5.8
 *     counter (8 an hour) as well.
 *   - /list?format=json and /count read the daily list from KV key metadata
 *     (written with every sub: record from now on) with get only for older
 *     records. &limit= / &cursor= give one page and X-Next-Cursor; without
 *     them the answer is byte-for-byte what it was.
 *   - /sponsor-apply counts open applications from sapp-by:<email>, not by
 *     reading every application; the logo's bytes must be PNG, JPEG or WebP.
 *     Tier and decision lookups ignore Object.prototype names.
 *   - Label, place, company and contact lose CR, LF and control characters.
 *   - Every token check is constant-time; the token may also come as
 *     "Authorization: Bearer <token>" (?token= still works).
 *   - No fallback secret: without UNSUB_SECRET a signed link or an IP hash is
 *     refused with a 503 and a logged reason, never made with a constant.
 *   - The HTML pages send CSP default-src 'none' (inline styles, form-action
 *     'self', frame-ancestors 'none'), nosniff, X-Frame-Options DENY,
 *     Referrer-Policy no-referrer and Cache-Control no-store.
 *   - /form kind sponsor-feedback: an Approval needs k = hmac16("sponsor-portal|"
 *     + r) for its portal link r (sponsor-report.html?r=<slug>-<token>&k=...),
 *     or it is refused (400) and the page falls back to its written email.
 *     Other requests are kept with verified yes/no and r. The Subject is
 *     built here. Make k for a link with:
 *       python3 -c "import hmac,hashlib,sys;print(hmac.new(sys.argv[1].encode,('sponsor-portal|'+sys.argv[2]).lower.encode,hashlib.sha256).hexdigest[:16])" "$UNSUB_SECRET" <slug>-<token>
 * v5.12 (2026-10-12): RAIN PRINT BUSINESS QUOTES AND GIFT NOTES. One new form
 *   kind on POST /form and one new optional field on rain-print-order; every
 *   existing route answers exactly as before. kind rain-print-business (the
 *   "For businesses" form on rain-print.html) takes business (120), name (80),
 *   email, phone (30, optional), quantity (whole number 10 to 500; fewer than
 *   10 order the regular way), product (print | framed | digital | not-sure),
 *   towns (8000, keeps line breaks), ship (one | each | not-sure), note_all
 *   (300, keeps line breaks, optional: the note card for every print shipped
 *   to each customer), notes (2000, optional) and page. Same origin check,
 *   16 KB cap, rate limit (shared with every other kind), year-long storage
 *   and digest; /count forms gains rain-print-business.
 *   rain-print-order gains gift (flag): an ordinary order given as a gift,
 *   with a note card in the box. The gift_ fields are now kept when gift OR
 *   gift_january is set, under the same rules; an order with neither flag
 *   still drops them, exactly as before. No new binding and no new secret.
 * v5.11 (2026-10-11): ONE-TIME NOTICES. New routes only, plus one line in
 *   POST /unsubscribe; every other route answers exactly as before.
 *   POST /notice  JSON {email, topic, source, daily?, zip?, reports?, _gotcha}.
 *     topic = rent:<state> (one email when NASS puts out that state's next
 *     county cash rents) | arcplc:<YYYY-MM-DD> (one reminder a week before
 *     that ARC/PLC signup deadline; the date must be ahead, within 400 days).
 *     Stored under note:<email> = {ts, t:{topic:{ts, src, sent?}}}, apart from
 *     the daily list: a notice alone never puts anyone on AGSIST Daily or on
 *     /list. daily:true (the page's "Also send AGSIST Daily" box)
 *     also writes sub:<email> exactly as /subscribe does, zip and reports
 *     included. Answers {ok:true, topic, daily}. At most 20 topics an address.
 *   GET/POST /notice-unsubscribe?e=&t=[&topic=]  same HMAC as /unsubscribe;
 *     GET asks, POST removes every notice, or the one topic.
 *   GET  /notice-list?token=[&topic=rent:wi | rent: | arcplc:][&unsent=1]
 *     [{email, topic, ts, src, sent}] for the job that mails a notice.
 *   POST /notice-mark?token=  {email, topic}: records the notice as sent (v5.29: a prf
 *     topic also takes interval and quiet; see v5.29).
 *   GET  /count gains notice (addresses) and notices {topic: n}.
 *   POST /unsubscribe (the daily) also removes note:<email>, so its "No more
 *   emails" stays true. No new binding and no new secret.
 * v5.10 (2026-10-11): RAIN PRINT PRODUCTS AND GIFTS. kind rain-print-order's
 *   choice is now digital | print12x18 | framed12x18 (the owner prints and frames
 * 12 x 18 himself; the 18 x 24 poster, print18x24, is no longer accepted).
 *   address is required for the print and the framed print. It also takes a
 *   gift order: this year's print, ordered now and made after January 1 once
 *   NOAA's December numbers are in. New optional fields: gift_january (true,
 *   stored as "yes"; absent on an ordinary order), gift_to (who it is for, 80),
 *   gift_deliver (buyer | recipient), gift_email (the recipient's address for
 *   a digital file sent straight to them) and gift_message (the card message,
 *   240, keeps line breaks). The gift_ fields are dropped unless gift_january
 *   is set. design_code may start with GIFT-. Every other route and field
 *   answers exactly as before. No new binding and no new secret.
 * v5.9 (2026-10-11): RAIN PRINT ORDERS. One new form kind on POST /form;
 *   every route answers exactly as before. kind rain-print-order (rain-print.html)
 *   takes name, email, choice (digital | print12x18 | print18x24), address
 *   (required for either poster, dropped for the digital file), notes,
 *   design_url (must be https://agsist.com/rain-print?...), design_code
 *   (A-Z a-z 0-9 - _) and page. Same origin check, 16 KB cap, rate limit,
 *   year-long storage and digest as the other kinds; /count forms gains
 *   rain-print-order. No new binding and no new secret.
 * v5.8 (2026-10-11): SITE FORMS MOVE OFF FORMSPREE. New routes only; every
 *   existing route answers exactly as before. Three forms used to post to
 *   Formspree: the elevator claim form (elevators.html), the approval and
 *   requests box on sponsor proofs (sponsor-report.html) and the Parcel Report
 *   waitlist (farmland-atlas.html). They now post here first. A page that
 *   gets 403/404/405/5xx or no answer from this route sends to Formspree
 *   instead (components/form-post.js), so the pages work the same before this
 *   is deployed.
 *   POST /form  JSON {kind,...fields, _gotcha}. kind = claim |
 *     sponsor-feedback | atlas-feedback; each has its own field list, lengths
 *     and required fields (FORM_KINDS). Unknown fields are dropped. Body at
 *     most 16 KB. Origin must be agsist.com. At most 8 posts per IP an hour
 *     across all three (the IP is kept only as an HMAC, for two hours).
 *     Stored under form:<kind>:<ms>:<rand> for a year. Nothing is sent from
 *     here; scripts/form_digest.py mails the owner.
 *   GET  /form-list?token=[&kind=][&new=1]  the stored posts, newest last.
 *   POST /form-mark?token=  {keys:[...]} the digest job marks posts it mailed.
 *   GET  /count gains forms:{claim, sponsor-feedback, atlas-feedback}: counts.
 *   No new binding and no new secret.
 */
/**
 * v5.7 (2026-10-09): the confirm/unsubscribe pages carry a viewport meta, so
 *   they read at full size on a phone. No route, field or token changes.
 */
/**
 * v5.6 (2026-10-07): ONE SENTENCE. The confirm page for a ZIP-wide cash alert
 *   (an ordinary kind=cash elevator alert whose ewid is "ab" + ZIP + 3-digit
 *   miles, sent by components/cb-alerts.js and mailed by
 *   scripts/send_zip_alert.py) says it re-arms, instead of "the alert clears
 *   itself". No route, field, key or validation changes: v5.3 already stores
 *   these records, so the alert works before this is deployed.
 */
/**
 * v5.5 (2026-10-07): SELF-SERVE SPONSOR SIGN-UP. New routes only; every
 *   existing route answers exactly as before. The sponsor-apply page posts an
 *   application; nothing goes public until the owner approves it.
 *   POST /sponsor-apply  JSON {tier: page|supporter|daily, slot, company,
 *     contact, email, phone, headline, body, url, logo (data:image/png|jpeg|
 *     webp;base64, <= 250 KB decoded), terms:true}. Stored pending under
 *     sapp:<id>, the logo apart under sapp-logo:<id>. At most 3 open
 *     applications per address. Nothing is sent from here.
 *   GET/POST /sponsor-confirm?i=&t=   the applicant's double opt-in; GET shows a
 *     button and changes nothing, POST confirms. 14 days, like the watches.
 *   GET/POST /sponsor-decide?i=&d=&t=  the owner's links: d = approve | decline | end.
 *     The token is HMAC(id|sd|d), so only the email the owner receives can act.
 *   GET  /sponsor-apps?token=          every application, no logo bytes, for
 *     scripts/sponsor_apply.py.
 *   GET  /sponsor-logo?token=&i=       one application's logo data URL.
 *   POST /sponsor-mark?token=          the job records a mail sent, a go-live
 *     (status live + start), an invoice reminder, or a take-down (ended).
 *   No new binding and no new secret.
 */
/**
 * v5.4 (2026-10-06): ZIP AND REPORT-DAY OPT-IN ON THE DAILY LIST. Every
 *   existing route answers exactly as before; only these change or are new.
 *   POST /subscribe (JSON or form) takes three optional fields beside email:
 *     zip      5 digits. Anything else is dropped, never rejected: the reader
 *              is still subscribed, just without a ZIP.
 *     reports  boolean (also "true"/"false", "1"/"0", "on"/"off" from a form),
 *              default true. Opts into the report-day "USDA vs the trade" email.
 *     source   as before, up to 60 chars (hero, bid-row, watch-optin,
 *              page:<slug>, bar, footer, email-forward, signup-band).
 *   A re-subscribe MERGES: the original `ts` is kept; zip, reports and src are
 *   updated only when the new request carries them. The record under
 *   sub:<email> becomes {ts, src, zip?, reports}. Records written by v5.3 and
 *   earlier ({ts, src}) read as reports:true with no zip.
 *   GET /list?token=&format=json   [{email, zip, src, ts, reports}] for
 *     scripts/send_daily.py and scripts/send_report_day.py. Without `format`
 *     the plain-text list is byte-for-byte what it was, so a sender that has
 *     not been upgraded keeps working.
 *   GET /count?token=   {ok, daily, daily_with_zip, alerts, ewatch, pwatch,
 *     watch, by_source:{src:n}} for the private dashboard (open CORS like
 *     /alert-list; token-gated). Never shown on the public site.
 *   No new binding and no new secret.
 *
 * v5.3 (2026-10-03): ALERT OPTIONS ON A WATCHED ELEVATOR. Same ewatch: keys,
 *   same routes, same cap of 5 per address. A subscribe may now carry `kind`:
 *     any    the posted corn basis changes (the v5.1 watch; also what a body
 *            with no `kind` means, so the older page keeps working unchanged)
 *     cash   a cash price reaches a target: {ewid, crop, period, plabel,
 *            direction above|below, target_cents 100..3200}
 *     basis  a basis reaches a target: same fields, target_cents -300..300
 *     move   a basis moves at least move_cents (1..100) from the last email
 *   `wid` stays the alert's own id (the key under pend/w); `ewid` is the
 *   elevator+crop hash the sender looks up (same FNV-1a as the v5.1 wid).
 *   cash and basis are one-shot: the sender marks {fired:true} and the alert
 *   is removed. move and any re-arm: the sender records the new level.
 *   GET /elevator-watch-options   {ok, kinds, crops, max}. The page asks this
 *     first and offers only "any change" when it fails, so the page works the
 *     same before and after this worker is deployed.
 *   /elevator-watch-mark keeps every option field when it records a level.
 *
 * v5.2 (2026-10-01): WATCH A PRICE TARGET (futures). Double opt-in, same
 *   shape as WATCH AN ELEVATOR and WATCH A COUNTY below -- a third parallel
 *   system, not merged into either, for the same reason: the other two
 *   already work and must not be put at risk by this one. Different
 *   lifecycle, though: a price target is a ONE-SHOT alert (like a resting
 *   limit order), not a recurring "tell me every time this changes" watch --
 *   it fires once and removes itself, it does not keep mailing every move
 *   after the target is hit.
 *   POST /price-watch-subscribe {email, pid, symbol, direction, target_cents, label}
 *     pending only; nothing is sent from here. pid is a short hex id the
 *     homepage derives client-side from symbol|direction|target_cents (same
 *     FNV-1a scheme as the elevator wid) -- the worker never has to parse or
 *     validate what the alert means, only store what the homepage already
 *     computed and labeled, exactly like the elevator watch.
 *   GET/POST /price-watch-confirm?e=&p=&t=      GET shows a button, changes nothing.
 *   GET/POST /price-watch-unsubscribe?e=&t=[&p=]  all alerts, or one.
 *   GET  /price-watch-list?token=     for scripts/send_price_watch.py.
 *   POST /price-watch-mark?token=     sender records a confirm-mail send, or
 *     removes the alert once fired ({fired:true}) -- never re-arms itself.
 *   KV key pwatch:<email> = {pend:{pid:{ts,m,symbol,direction,target_cents,label}},
 *                            w:{pid:{symbol,direction,target_cents,label}}}.
 *   At most 5 price alerts per address, same cap as the other two watches.
 *
 * v5.1 (2026-09-30): WATCH AN ELEVATOR (cash bids). Double opt-in, same shape
 *   as WATCH A COUNTY below, kept as a parallel system rather than merged into
 *   it -- the county watch already works and this must not risk it.
 *   POST /elevator-watch-subscribe {email, wid, label}   pending only.
 *   GET/POST /elevator-watch-confirm?e=&w=&t=            GET shows a button,
 *                                                         changes nothing.
 *   GET/POST /elevator-watch-unsubscribe?e=&t=[&w=]       all watches, or one.
 *   GET  /elevator-watch-list?token=     for scripts/send_elevator_watch.py.
 *   POST /elevator-watch-mark?token=     sender records what it mailed / basis.
 *   KV key ewatch:<email> = {pend:{wid:{ts,m,label}}, w:{wid:{label,k,s}|null}}.
 *   wid is a short hex id the homepage derives from
 *   state|facility|city|commodity -- there is no natural 5-digit id for an
 *   elevator the way a county has a FIPS code, so this worker never parses a
 *   facility name out of a URL; it only ever sees the hash and the label the
 *   subscribe call sent along with it. At most 5 elevators per address.
 *
 * v5.0 (2026-09-25): WATCH A COUNTY (Farmland Atlas). Double opt-in.
 *   POST /watch-subscribe {email, fips}      pending only; nothing is sent from here.
 *   GET/POST /watch-confirm?e=&f=&t=         GET shows a button and changes nothing;
 *                                            POST confirms (same scanner-safe split as unsubscribe).
 *   GET/POST /watch-unsubscribe?e=&t=[&f=]   all watches, or one county with &f=.
 *   GET  /watch-list?token=                  for the sender job (scripts/send_watch.py).
 *   POST /watch-mark?token=                  sender records what it mailed / the figures last reported.
 *   KV key watch:<email> = {pend:{fips:{ts,m}}, w:{fips:{k,s}|null}}. At most 5 counties per address.
 *   The confirmation email is sent by the Actions job, not here (Gmail SMTP), so it can lag up to 30 minutes.
 *   All v4.2 routes are unchanged.
 */
/**
 * AGSIST subscriptions worker v4.2 — daily-briefing list + HAIL ALERT watch areas.
 * v4.2 (2026-08-02): accept the 25-mile alert radius the hail-map UI offers.
 *   v4.1 validated radius_mi against {1,5,10} — a farmer who picked 25 was
 *   silently saved at 5 and under-alerted. Recut from v4.1 (the original
 *   v4.2 file was lost with the July container; this is the same one-line fix).
 * v4.1 (2026-07-20): /alert-list now sends Access-Control-Allow-Origin:* (token-gated
 *   already) so the private subscriber dashboard can read it in-browser.
 * Supersedes v3.2 entirely (all routes intact); paste over the deployed worker.
 *
 * v4.0 (2026-07-18): RFC 8058 unsubscribe split — THE scanner fix.
 *   Proven on a real built message: the List-Unsubscribe header URL and the
 *   email body link are byte-identical. v3.2 deleted on GET, which meant any
 *   corporate link-scanner / Outlook SafeLinks / prefetcher that followed the
 *   body link silently unsubscribed a reader who never clicked. Meanwhile
 *   send_daily.py sends List-Unsubscribe-Post: List-Unsubscribe=One-Click, so
 *   Gmail's one-click unsubscribe POSTs — and v3.2 had no POST route: 404.
 *   Both directions were wrong. Now:
 *     GET  /unsubscribe?e=&t=   → "are you sure" page with a button that POSTs.
 *                                 MUTATES NOTHING. Scanners can fetch it all day.
 *     POST /unsubscribe?e=&t=   → remove immediately, 200, no confirmation page
 *                                 (RFC 8058 requires acting on the POST without
 *                                 a further step). Serves both the mailbox
 *                                 provider's one-click POST and the button.
 *   Same split for /alert-unsubscribe.
 *
 * Daily briefing:
 *   POST /subscribe          GET/POST /unsubscribe?e=&t=
 *   GET  /list?token=        POST /import?token=
 *
 * Hail alerts:
 *   POST /alert-subscribe    JSON {email, lat, lon, place, radius_mi}
 *                            One watch area per email — re-subscribing
 *                            moves your pin. radius_mi ∈ {1,5,10,25}, default 5.
 *   GET/POST /flag?k=&token=  day-markers for send dedup (14-day TTL)
 *   GET  /alert-list?token=  JSON array [{email,lat,lon,place,radius_mi},…]
 *                            for the nightly checker.
 *   GET/POST /alert-unsubscribe?e=&t=   signed, same HMAC as briefing.
 *
 * Bindings/secrets (unchanged through v5.23): KV binding SUBS; secrets LIST_TOKEN, UNSUB_SECRET.
 *
 * CANONICAL SOURCE: workers/subs-worker.js in the agsist repo. Edit there,
 * commit, then paste here — never the other way around.
 */

const ALLOWED_ORIGINS = ["https://agsist.com", "https://www.agsist.com"];

function cors(req) {
  const o = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
    "Vary": "Origin",
  };
}

function json(obj, status, extra) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json" }, extra || {}),
  });
}

// ---------- v5.87: farm sale names, one file on a reader's tap ----------
// The path is the one the pages already name; the key drops the /data/land/ in front.
const LN_REL_RE = /^(?:[a-z]{2}\/names\/\d{5}|names\/(?:[a-z]{2}\/\d{5}|\d{4}-\d{2}))\.json$/;
const LN_PREFIX = "lnm:";
const LN_PUT_MAX = 100;
const LN_PUT_BYTES = 8 * 1024 * 1024;
const LN_FILE_BYTES = 4 * 1024 * 1024;
const LN_BURST_MAX = 60;                  // files a network and place may read in one window
const LN_BURST_WINDOW_MS = 10 * 60 * 1000;
const LN_BURST_KEYS = 5000;
const lnBursts = new Map();
function lnRel(f) {
  const s = String(f || "");
  if (!s.startsWith("/data/land/")) return null;
  const rel = s.slice("/data/land/".length);
  return LN_REL_RE.test(rel) ? rel : null;
}
function lnBurstOk(cf, now) {
  const key = gaBurstKey(cf);
  let b = lnBursts.get(key);
  if (!b || now - b.start >= LN_BURST_WINDOW_MS) {
    if (!b && lnBursts.size >= LN_BURST_KEYS) {
      for (const [k, x] of lnBursts) if (now - x.start >= LN_BURST_WINDOW_MS) lnBursts.delete(k);
      while (lnBursts.size >= LN_BURST_KEYS) lnBursts.delete(lnBursts.keys().next().value);
    }
    lnBursts.delete(key);
    b = { start: now, n: 0 };
    lnBursts.set(key, b);
  }
  b.n++;
  return b.n <= LN_BURST_MAX;
}
async function lnHash(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d.slice(0, 8)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function lnList(env, cursor) {
  const page = await env.SUBS.list({ prefix: LN_PREFIX, cursor: cursor || undefined, limit: 1000 });
  const files = {};
  for (const k of page.keys || []) files[k.name.slice(LN_PREFIX.length)] = (k.metadata && k.metadata.h) || "";
  return { files, cursor: page.list_complete ? null : (page.cursor || null) };
}
async function lnPut(env, b) {
  const list = Array.isArray(b && b.files) ? b.files : null;
  if (!list || !list.length) return { ok: false, error: "files: a list of {f, body}" };
  if (list.length > LN_PUT_MAX) return { ok: false, error: "at most " + LN_PUT_MAX + " files a call" };
  let bytes = 0;
  for (const x of list) {
    if (!x || typeof x.f !== "string" || !LN_REL_RE.test(x.f)) return { ok: false, error: "f: a names file path under data/land" };
    if (typeof x.body !== "string" || !x.body.length) return { ok: false, error: "body: the file's text" };
    if (x.body.length > LN_FILE_BYTES) return { ok: false, error: "a file is too big" };
    try { const j = JSON.parse(x.body); if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("shape"); }
    catch (e) { return { ok: false, error: "body: not a JSON object" }; }
    bytes += x.body.length;
  }
  if (bytes > LN_PUT_BYTES) return { ok: false, error: "too many bytes in one call" };
  const out = {};
  for (const x of list) {
    const h = await lnHash(x.body);
    await env.SUBS.put(LN_PREFIX + x.f, x.body, { metadata: { h } });
    out[x.f] = h;
  }
  return { ok: true, put: list.length, files: out };
}

// v5.70 GA burst damping (Nov 13), a backstop: the main cuts are the cloud check below and the
// gate's reading bar. A network and place (cf.asn plus cf.city, else cf.region, else cf.country;
// no address is read) that sends more than GA_BURST_MAX fresh /ga-ok calls in one minute is answered
// false for an hour. Per isolate, in memory: approximate by design (isolates share nothing, a
// restart forgets), and a fixed one-minute window can let up to twice the limit through across
// its edge. Calls already refused as a cloud network are not counted. At most GA_BURST_KEYS buckets
// are kept; expired ones go first, then the oldest. One log line per trip, when the hold ends (on
// the bucket's next call or when it is pruned): fixed words and the number of calls refused.
const GA_BURST_MAX = 20;
const GA_BURST_WINDOW_MS = 60 * 1000;
const GA_BURST_HOLD_MS = 60 * 60 * 1000;
const GA_BURST_KEYS = 5000;
const gaBursts = new Map();
function gaBurstKey(cf) {
  const place = (cf && (cf.city || cf.region || cf.country)) || "";
  return String(Number(cf && cf.asn) || 0) + "|" + String(place).slice(0, 80).toLowerCase();
}
function gaBurstEnd(b) {
  // fixed words and one count; no network, place or address
  if (b.hold) console.log("subs worker: ga-ok burst hold ended; calls refused in the hold:", b.refused);
}
function gaBurstPrune(now) {
  for (const [k, b] of gaBursts) {
    if (b.hold <= now && now - b.start >= GA_BURST_WINDOW_MS) { gaBurstEnd(b); gaBursts.delete(k); }
  }
  while (gaBursts.size >= GA_BURST_KEYS) gaBursts.delete(gaBursts.keys().next().value);
}
function gaBurstOk(cf, now) {
  const key = gaBurstKey(cf);
  let b = gaBursts.get(key);
  if (b && b.hold > now) { b.refused++; return false; }
  if (!b || now - b.start >= GA_BURST_WINDOW_MS) {
    if (b) gaBurstEnd(b);
    else if (gaBursts.size >= GA_BURST_KEYS) gaBurstPrune(now);
    gaBursts.delete(key);
    b = { start: now, n: 0, hold: 0, refused: 0 };
    gaBursts.set(key, b);
  }
  b.n++;
  if (b.n > GA_BURST_MAX) {
    b.hold = now + GA_BURST_HOLD_MS;
    b.refused = 1;
    return false;
  }
  return true;
}

// v5.33 GA gate. Cloud, hosting and data center networks by ASN, checked
// 2026-10-20 against each network's own registration. Readers' ISPs, mobile
// carriers and Starlink (14593) are not here. Left out on purpose:
// Cloudflare 13335, Akamai 36183 and Fastly 54113, the exits of iCloud
// Private Relay and Cloudflare WARP, which real readers on iPhones use; their
// organisation names are also excepted from the word check below.
const CLOUD_ASNS = new Set([
  16509, 14618, 8987,      // Amazon AWS
  15169, 396982, 19527,    // Google, Google Cloud
  8075,                    // Microsoft (Azure)
  45102, 37963,            // Alibaba Cloud
  132203, 45090,           // Tencent Cloud
  136907,                  // Huawei Cloud
  31898,                   // Oracle Cloud
  36351,                   // IBM Cloud (SoftLayer)
  14061,                   // DigitalOcean
  63949,                   // Linode (Akamai Cloud)
  20473,                   // Vultr (Choopa)
  24940,                   // Hetzner
  16276,                   // OVH
  51167,                   // Contabo
  12876,                   // Scaleway
  60781, 16265, 30633, 59253, // Leaseweb
  9009,                    // M247
  47583,                   // Hostinger
]);
const CLOUD_ORG_RE = /hosting|\bcloud|data ?cent(er|re)|server|\bcolo(cation)?\b|\bvps\b/i;
const RELAY_ASNS = new Set([13335, 36183, 54113]);
function gaOk(cf) {
  const asn = Number(cf && cf.asn);
  if (!Number.isInteger(asn) || asn <= 0) return false;   // no network data: not a reader we can vouch for
  if (RELAY_ASNS.has(asn)) return true;
  if (CLOUD_ASNS.has(asn)) return false;
  return !CLOUD_ORG_RE.test(String((cf && cf.asOrganization) || ""));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// v5.13: there is no fallback key. Before, an unset UNSUB_SECRET silently
// became a public constant: "agsist-form" for the form rate limit, and the
// word "undefined" (what TextEncoder makes of a missing value) for every
// unsubscribe and confirm token, so anyone could have made a valid link.
// Now any operation that needs the secret refuses with a 503 and logs why.
class NoSecretError extends Error {}
// v5.13: an unsubscribe must always work. With UNSUB_SECRET set the token is
// checked against it, exactly as before (tokens are made by the Actions jobs
// with that same secret; there never was a fallback key for them: before
// v5.13 a missing secret made every unsubscribe crash). With it unset, the
// unsubscribe is honoured without a check, and the log says so loudly:
// removing someone from a list is low harm, a dead stop link is not.
async function unsubOk(env, msg, t) {
  if (typeof env.UNSUB_SECRET !== "string" || !env.UNSUB_SECRET) {
    console.error("subs worker: UNSUB_SECRET is not set; honouring an unsubscribe WITHOUT checking its token. Set the secret in Cloudflare.");
    return true;
  }
  return safeEq(t, await hmac16(msg, env.UNSUB_SECRET));
}
async function hmac16(email, secret) {
  if (typeof secret !== "string" || !secret)
    throw new NoSecretError("UNSUB_SECRET is not set on this Worker; refusing to sign or check a token");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode(email.toLowerCase()));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0"))
    .join("").slice(0, 16);
}

// ---------- v5.46: link ids, so no emailed link carries an address ----------
const LID_RE = /^[0-9a-hjkmnp-tv-z]{16}$/;
const LID_NEW_MAX = 400;   // new lid: writes in one list call (KV allows 1,000 operations a call)
async function lidFor(email, secret) {
  if (typeof secret !== "string" || !secret)
    throw new NoSecretError("UNSUB_SECRET is not set on this Worker; refusing to make a link id");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode("lid|" + String(email).toLowerCase())));
  let id = "";
  for (let i = 0; i < 16; i++) id += DK_B32[sig[i] & 31];
  return id;
}
// Adds lid to every row that has a valid email (rows are changed in place).
// No secret: no ids (the senders cannot sign a link then anyway).
async function lidAttach(env, rows) {
  if (typeof env.UNSUB_SECRET !== "string" || !env.UNSUB_SECRET || !Array.isArray(rows) || !rows.length) return rows;
  const have = new Set(await listKeys(env, "lid:"));
  const memo = new Map();
  let made = 0;
  for (const r of rows) {
    const e = String((r && r.email) || "").trim().toLowerCase();
    if (!EMAIL_RE.test(e)) continue;
    let id = memo.get(e);
    if (!id) { id = await lidFor(e, env.UNSUB_SECRET); memo.set(e, id); }
    if (!have.has("lid:" + id)) {
      if (made >= LID_NEW_MAX) continue;
      await env.SUBS.put("lid:" + id, e);
      have.add("lid:" + id);
      made++;
    }
    r.lid = id;
  }
  return rows;
}
// The routes that take ?e=&t= and, since v5.46, ?k=&t=: the suffix each signs
// after the address (or the id), from the same params the old logic reads.
const LINK_TAILS = {
  "/unsubscribe": () => "",
  "/alert-unsubscribe": () => "",
  "/notice-unsubscribe": () => "",
  "/daily-elev": () => "|de",
  "/daily-cw": () => "|cw",   // v5.57
  "/daily-cattle": () => "|ct",   // v5.77
  "/watch-confirm": q => "|c|" + (q.get("f") || "").trim(),
  "/watch-unsubscribe": q => { const f = (q.get("f") || "").trim(); return f ? "|w|" + f : "|w"; },
  "/elevator-watch-confirm": q => "|ec|" + (q.get("w") || "").trim().toLowerCase(),
  "/elevator-watch-unsubscribe": q => { const w = (q.get("w") || "").trim().toLowerCase(); return w ? "|ew|" + w : "|ew"; },
  "/price-watch-confirm": q => "|pc|" + (q.get("p") || "").trim().toLowerCase(),
  "/price-watch-unsubscribe": q => { const p = (q.get("p") || "").trim().toLowerCase(); return p ? "|pw|" + p : "|pw"; },
};
// The stop links are checked with unsubOk (they work even without the
// secret, as before); the confirm links and daily-elev need it.
const LINK_STOPS = new Set(["/unsubscribe", "/alert-unsubscribe", "/notice-unsubscribe",
  "/watch-unsubscribe", "/elevator-watch-unsubscribe", "/price-watch-unsubscribe"]);
// ?k=<id>&t= -> the old ?e=<address>&t= on the same URL object, so the route
// runs exactly as it did. Returns {k, t} (for the page's button), or null.
async function linkResolve(env, url, path) {
  const q = url.searchParams;
  const k = String(q.get("k") || "").trim().toLowerCase(), t = String(q.get("t") || "");
  if (!LID_RE.test(k)) return null;
  const tail = LINK_TAILS[path](q);
  const ok = LINK_STOPS.has(path) ? await unsubOk(env, k + tail, t) : safeEq(t, await hmac16(k + tail, env.UNSUB_SECRET));
  if (!ok) return null;
  const e = String((await env.SUBS.get("lid:" + k)) || "").trim().toLowerCase();
  if (!EMAIL_RE.test(e)) return null;
  const signed = typeof env.UNSUB_SECRET === "string" && env.UNSUB_SECRET;
  q.delete("k");
  q.set("e", e);
  q.set("t", signed ? await hmac16(e + tail, env.UNSUB_SECRET) : t);
  return { k, t };
}

async function listKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.SUBS.list({ prefix, cursor });
    out.push(...page.keys.map(k => k.name));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

// ---------- v5.39: GET /export, the monthly backup ----------
// v5.65: it carries spr:* too (each sponsor's live link token and report), so the backup stays private.
const EXPORT_LIMIT_MAX = 900;       // 1 list + 900 gets stays under 1,000 KV operations a call
const EXPORT_LIMIT_DEFAULT = 500;
const EXPORT_BATCH = 50;            // values read in parallel, this many at a time
const EXPORT_PAGE_BYTES = 8 * 1024 * 1024;   // stop a page early past this many bytes of values

function b64Bytes(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
// UTF-8 byte order, the order KV lists keys in.
function utf8Cmp(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}
// The cursor: the KV cursor that starts the current KV page, plus the last key already sent from it.
function exportCursorOut(c, after) {
  return b64Bytes(new TextEncoder().encode(JSON.stringify({ c: c || "", a: after || "" }))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function exportCursorIn(s) {
  if (!s) return { c: "", a: "" };
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const o = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
    if (o && typeof o.c === "string" && typeof o.a === "string") return o;
  } catch (e) { /* bad cursor */ }
  return null;
}
async function exportPage(env, cur, limit) {
  const page = await env.SUBS.list({ limit, cursor: cur.c || undefined });
  let keys = page.keys || [];
  if (cur.a) {
    const at = keys.findIndex(k => k.name === cur.a);
    keys = at >= 0 ? keys.slice(at + 1) : keys.filter(k => utf8Cmp(k.name, cur.a) > 0);
  }
  const out = [];
  let bytes = 0, gone = 0, last = "", full = false;
  for (let i = 0; i < keys.length && !full; i += EXPORT_BATCH) {
    const batch = keys.slice(i, i + EXPORT_BATCH);
    const got = await Promise.all(batch.map(k => env.SUBS.getWithMetadata(k.name, { type: "arrayBuffer" })));
    for (let j = 0; j < batch.length; j++) {
      const k = batch[j], g = got[j];
      last = k.name;
      if (!g || g.value === null || g.value === undefined) { gone++; continue; }   // expired between list and get
      const u8 = new Uint8Array(g.value);
      const row = { name: k.name };
      let text = null;
      try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(u8); } catch (e) { text = null; }
      if (text === null) row.value_b64 = b64Bytes(u8); else row.value = text;
      const meta = g.metadata !== undefined && g.metadata !== null ? g.metadata : k.metadata;
      if (meta !== undefined && meta !== null) row.metadata = meta;
      if (k.expiration) row.expiration = k.expiration;
      out.push(row);
      bytes += u8.length;
      if (bytes >= EXPORT_PAGE_BYTES && (j < batch.length - 1 || i + EXPORT_BATCH < keys.length)) { full = true; break; }
    }
  }
  let cursor = null;
  if (full) cursor = exportCursorOut(cur.c, last);
  else if (!page.list_complete && page.cursor) cursor = exportCursorOut(page.cursor, "");
  return { keys: out, count: out.length, gone, cursor, done: cursor === null };
}

function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// v5.13: every token and signature check. The time it takes does not depend
// on where the first wrong character is (a length mismatch still answers no).
function safeEq(a, b) {
  a = String(a == null ? "" : a); b = String(b == null ? "" : b);
  const n = Math.max(a.length, b.length);
  let d = a.length ^ b.length;
  for (let i = 0; i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0 && a.length > 0;
}

// v5.13: one line of visitor text (a label, a place, a company or contact
// name). CR, LF, tabs and every other control character become a space, so
// nothing a stranger types can start a new line in a mail header or body.
function oneLine(v, max) {
  return String(v == null ? "" : v)
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/ {2,}/g, " ").trim().slice(0, max);
}

// v5.13: the gate in front of every public POST. A browser always sends
// Origin on a cross-site POST, and a JSON Content-Type forces a CORS
// preflight, so another website cannot post here through its visitors'
// browsers. A script can fake both; the rate limit below is for that.
// /subscribe also takes an ordinary form body (the no-script form on
// daily.html, and copies of older pages still in a reader's cache), but only
// from an AGSIST page: the Origin check alone stops the cross-site post.
const PUBLIC_POSTS = new Set(["/subscribe", "/notice", "/alert-subscribe", "/watch-subscribe",
  "/elevator-watch-subscribe", "/price-watch-subscribe", "/sponsor-apply", "/form",
  "/rp-short",   // v5.14
  "/rp-gift/check", "/rp-gift/redeem"]);   // v5.16
PUBLIC_POSTS.add("/elev/me").add("/elev/save");   // v5.20: the elevator portal
const ELEV_LATE_MAX_MS = 31 * 864e5;   // v5.50: a kept save may arrive up to 31 days late (the outbox keeps 30)
PUBLIC_POSTS.add("/rp-order");   // v5.36: Rain Print order records
PUBLIC_POSTS.add("/rp-order/approve");   // v5.37: the buyer approves the proof
PUBLIC_POSTS.add("/rp-remind");   // v5.43: Email me this design
PUBLIC_POSTS.add("/daily-elev/me").add("/daily-elev/set");   // v5.42: elevators in the Daily
PUBLIC_POSTS.add("/push-subscribe").add("/push-unsubscribe");   // v5.82: instant alerts on this phone
function publicGate(req, path) {
  const origin = req.headers.get("Origin") || "";
  if (!ALLOWED_ORIGINS.includes(origin)) return json({ ok: false, error: "forbidden" }, 403, cors(req));
  const ct = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (ct === "application/json") return null;
  if (path === "/subscribe" && (ct === "application/x-www-form-urlencoded" || ct === "multipart/form-data")) return null;
  return json({ ok: false, error: "unsupported content type" }, 415, cors(req));
}

// v5.13: ONE RATE LIMIT FOR EVERY PUBLIC POST. [per address an hour, per
// address a day, everyone together a day]. "Address" is the client IP (an
// IPv6 address counts by its /64), kept only as an HMAC. The daily total
// keeps junk sign-ups from eating AGSIST's Gmail sending cap: every watch
// subscribe is a confirmation mail, every daily sign-up is a mail a day.
const RATE = {
  "/subscribe": [10, 30, 150], "/notice": [10, 30, 150], "/alert-subscribe": [10, 30, 100],
  "/push-subscribe": [10, 30, 300], "/push-unsubscribe": [10, 30, 300],   // v5.82: no mail; bounds KV writes
  "/watch-subscribe": [10, 30, 50], "/elevator-watch-subscribe": [10, 30, 50],
  "/price-watch-subscribe": [10, 30, 50], "/sponsor-apply": [5, 10, 25], "/form": [8, 24, 500],
  // v5.14: new Rain Print short links only (a repeat of a known code is free).
  // No mail; the daily total bounds KV writes (two per new id).
  // v5.25: 200 an hour and 600 a day per address. Each redraw while someone
  // designs makes a new id, so one busy designer (the owner testing his own print)
  // hit 60 in an hour and lost the QR and the print files. The day's total
  // for everyone is unchanged and still bounds KV writes.
  "/rp-short": [200, 600, 600],
  // v5.16: gift cards. Every check counts (hit or miss): 20 an hour, 60 a day
  // per address, so walking 2^55 codes is hopeless; redeem is rarer still.
  "/rp-gift/check": [20, 60, 1000], "/rp-gift/redeem": [5, 10, 100],
  // v5.23: Rain Print logos. A buyer uploads one or two; the daily total bounds
  // what strangers can store (100 a day at 2 MB at most).
  "/rp-logo": [10, 20, 100],
  // v5.20: the elevator portal. A manager opens the page and saves a few
  // times a day; a 24-character key cannot be walked at 60 tries an hour.
  "/elev/me": [60, 300, 1000], "/elev/save": [60, 300, 1000],
  // v5.36: one record per press of Pay. A buyer presses once or twice; the
  // daily total bounds KV writes.
  "/rp-order": [30, 100, 2000],
  // v5.36: approving a proof: a buyer taps once or twice; a wrong token counts too.
  "/rp-order/approve": [20, 60, 1000],
  // v5.43: Email me this design: two emails each (the link, one reminder); the daily total bounds Gmail use.
  "/rp-remind": [5, 20, 300],
  // v5.42: a reader links a browser once and saves a few times a day; a
  // 24-character random key cannot be walked at 60 tries an hour.
  "/daily-elev": [10, 30, 300], "/daily-elev/me": [60, 300, 3000], "/daily-elev/set": [60, 300, 3000],
  "/daily-cattle": [10, 30, 300],   // v5.77: the cattle line's off link
};
// Within one Worker isolate the hourly count is exact (JavaScript runs one
// request at a time), so a burst that lands before KV has caught up is still
// held to the hourly number on that isolate.
const RATE_MEM = new Map();
function ipBucket(ip) {
  ip = String(ip || "").trim().toLowerCase();
  if (!ip.includes(":")) return ip;
  let [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [], t = tail !== undefined && tail ? tail.split(":") : [];
  const groups = tail === undefined ? h : h.concat(Array(Math.max(0, 8 - h.length - t.length)).fill("0"), t);
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
async function rateLimit(req, env, path) {
  const lim = RATE[path];
  if (!lim) return null;
  const now = new Date();
  const day = now.toISOString().slice(0, 10).replace(/-/g, ""), hh = String(now.getUTCHours()).padStart(2, "0");
  const ip = req.headers.get("CF-Connecting-IP") || "";
  const who = ip ? await hmac16("rate-ip|" + ipBucket(ip), env.UNSUB_SECRET) : "";
  const deny = () => json({ ok: false, error: "too many requests; try again later" }, 429, cors(req));
  if (who) {
    const mk = path + "|" + who + "|" + day + hh;
    const n = RATE_MEM.get(mk) || 0;
    if (n >= lim[0]) return deny();
    if (RATE_MEM.size > 5000) RATE_MEM.clear();
    RATE_MEM.set(mk, n + 1);
  }
  // One key per accepted request (never a counter read and rewritten, which
  // loses counts when requests race), all of today's under one prefix: a
  // single list() gives the total for the day, this address's day and hour.
  const prefix = "rlq:" + path.slice(1) + ":" + day + ":";
  try {
    const page = await env.SUBS.list({ prefix, limit: 1000 });
    const names = page.keys.map(k => k.name);
    // v5.24: the cap for everyone says so; it is not about this address
    if (names.length >= lim[2] || !page.list_complete) return json({ ok: false, error: "busy today" }, 429, cors(req));
    if (who) {
      const mine = names.filter(k => k.startsWith(prefix + who + ":"));
      if (mine.length >= lim[1]) return deny();
      if (mine.filter(k => k.startsWith(prefix + who + ":" + hh + ":")).length >= lim[0]) return deny();
    }
  } catch (e) { /* KV list failed: let the request through rather than lose a real sign-up */ }
  const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
  try { await env.SUBS.put(prefix + (who || "-") + ":" + hh + ":" + rnd, "", { expirationTtl: 2 * 86400 }); } catch (e) { /* as above */ }
  return null;
}

// v5.4: the daily list's optional fields. A ZIP is exactly five digits or it
// is not kept; `reports` is a boolean or one of the words a form sends, and
// anything else means "not given" (null), so the stored value is left alone.
function subZip(v) {
  const z = String(v == null ? "" : v).trim();
  return /^\d{5}$/.test(z) ? z : "";
}
function subBool(v) {
  if (v === true || v === false) return v;
  if (v === 1 || v === 0) return v === 1;
  const t = String(v == null ? "" : v).trim().toLowerCase();
  if (["true", "1", "on", "yes"].includes(t)) return true;
  if (["false", "0", "off", "no"].includes(t)) return false;
  return null;
}
// v5.57: /daily-cw. A ZIP for the county lines: 5 digits, not 00000.
function cwZip(v) { const z = subZip(v); return z && z !== "00000" ? z : ""; }
const CW_WHAT = "<p>On Thursdays, when something changed in your county that week, your AGSIST Daily gets a few lines on it: " +
  "drought, the best bid within 30 miles, county basis and recorded land sales. No change, no lines.</p>";
// v5.78: the Monday lines, for every Daily reader with a ZIP (scripts/send_daily.py load_county_monday)
const CM_WHAT = "<p>On Mondays your AGSIST Daily has a few lines on your county: the top corn bid within 30 miles, " +
  "last week's rain, drought, recorded land sales and cash rent.</p>";
// the holdout (scripts/send_daily.py CW_HOLDOUT_*): said plainly while it runs, gone after
const CW_TEST_END = Date.UTC(2026, 11, 24);
const cwTest = () => Date.now() < CW_TEST_END
  ? "<p>While we check it is worth your time this fall, about 1 in 5 readers who turn it on get it from Dec 24 instead.</p>" : "";
function subRecord(email, raw) {
  let r = null;
  if (raw && typeof raw === "object") r = raw;
  else try { r = raw ? JSON.parse(raw) : null; } catch (e) { r = null; }
  if (!r || typeof r !== "object") r = {};
  return {
    email,
    zip: subZip(r.zip) || null,
    src: String(r.src || ""),
    ts: Number.isFinite(r.ts) ? r.ts : null,
    reports: r.reports !== false,
    // v5.42: only when the reader has saved elevators, so every other record is unchanged
    ...(subEl(r.el).length ? { el: subEl(r.el) } : {}),
    // v5.56: only when the reader ticked "Your county this week"
    ...(r.cw === true ? { cw: true } : {}),
    // v5.78: only when the reader turned the county lines off
    ...(r.cw === false ? { cw: false } : {}),
    // v5.77: only when the reader asked for the cattle line
    ...(r.cattle === true ? { cattle: true } : {}),
  };
}
// v5.42: the elevator ids a Daily record may carry: 8 hex, no repeats, 6 at most.
const SUB_EL_MAX = 6;
const DK_B32 = "0123456789abcdefghjkmnpqrstvwxyz";   // v5.42 key letters (no i l o u)
function subEl(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    const id = String(x == null ? "" : x).trim().toLowerCase();
    if (/^[0-9a-f]{8}$/.test(id) && !out.includes(id)) out.push(id);
  }
  return out.slice(0, SUB_EL_MAX);
}

// v5.73: a signup the reader's browser kept while this Worker did not answer (components/outbox.js) comes back
// later carrying queued_at, the time the reader signed up. A stop link leaves a mark, usm:<kind>:<item>:<email>
// (item "*" for every item of that kind), for UNSUB_MARK_TTL_S: longer than the browser's 7 days of retries.
// A kept signup made before such a mark, or before the record it would write was last written, is answered
// {ok:true} and writes nothing: a reader who stopped mail is never put back, and an older kept signup never
// replaces a newer pin, ZIP or note. A signup without queued_at (every live form) is not touched by this.
const UNSUB_MARK_TTL_S = 8 * 86400;
// v5.74: the stamp is on THIS Worker's clock. The browser sends queued_age_ms, how long ago the reader signed up by
// its own clock (a difference, so a wrong or shifted clock cancels out), and the stamp is now minus that age. The
// browser's own time of day, queued_at, is used only when no usable age comes (a page from before v5.74).
const QUEUED_AGE_MAX_MS = 31 * 86400000;
function queuedAt(age, legacy) {
  const a = Number(age);
  if (age !== undefined && age !== null && age !== "" && Number.isFinite(a) && a >= 0 && a <= QUEUED_AGE_MAX_MS) {
    return Math.max(1, Date.now() - Math.floor(a));
  }
  const n = Number(legacy);
  return legacy !== undefined && legacy !== null && legacy !== "" && Number.isFinite(n) && n > 0 ? n : null;
}
async function markUnsub(env, kind, email, item) {
  await env.SUBS.put("usm:" + kind + ":" + (item || "*") + ":" + email, String(Date.now()), { expirationTtl: UNSUB_MARK_TTL_S });
}
// true when a kept signup (qa = its queued_at) must write nothing; items: the item keys it would touch
async function staleQueued(env, kind, email, qa, items, recTs) {
  if (qa === null) return false;
  if (Number.isFinite(recTs) && recTs > qa) return true;
  for (const it of ["*"].concat(items || [])) {
    let m = NaN;
    try { m = Number(await env.SUBS.get("usm:" + kind + ":" + it + ":" + email)); } catch (e) { m = NaN; }
    if (Number.isFinite(m) && m > 0 && m >= qa) return true;
  }
  return false;
}
async function subTs(env, email) {
  try { const v = await env.SUBS.get("sub:" + email); const p = v ? JSON.parse(v) : null; return p && Number.isFinite(p.ts) ? p.ts : null; }
  catch (e) { return null; }
}

// v5.4 merge, shared by /subscribe and /notice (daily:true). A bad ZIP is
// dropped, never a reason to refuse the subscribe; the first ts is kept; zip,
// reports and src change only when the request carries them.
// A 503 in plain text, not JSON: the page's signup wrapper (components/loader.js) keeps and retries a 5xx that is not the
// worker's own JSON answer (it hands a JSON 5xx back to the reader as an error), and the outbox retries any 5xx.
function retryable(req) {
  return new Response("temporarily unavailable", { status: 503, headers: Object.assign({ "Content-Type": "text/plain;charset=utf-8", "Cache-Control": "no-store" }, cors(req)) });
}
async function putSub(env, email, src, zipIn, repIn, cwIn, elIn, catIn) {
  const zip = subZip(zipIn), reports = subBool(repIn), cw = subBool(cwIn), cattle = subBool(catIn);
  src = String(src || "").slice(0, 60);
  // v5.75: the record is "new" only when the read worked and found nothing (get returned null). A read that throws, or a
  // stored value that is not a JSON object, is NOT new and NOT blank: the record is left exactly as it is (it used to
  // be rewritten from nothing, which dropped a reader's elevators, ZIP and county line) and no elevator is added. The
  // answer to the caller is the same {ok:true}.
  let prev = null, bad = false, threw = false;
  try {
    const v = await env.SUBS.get("sub:" + email);
    if (v !== null && v !== undefined) {
      try { prev = JSON.parse(v); } catch (e) { prev = null; }
      if (!prev || typeof prev !== "object" || Array.isArray(prev)) bad = true;
    }
  } catch (e) { threw = true; bad = true; }
  // A KV read that throws says nothing about this address, so the caller answers 503 (the outbox and the backup form
  // retry a 5xx): a new reader's signup is kept and tried again, not dropped. A stored value that is not an object is
  // left alone and answered ok, as before.
  if (bad) { console.log(threw ? "sub record read failed: not written, caller answers 503" : "sub record unreadable: left as it is"); return threw ? "retry" : ""; }
  const isNew = prev === null;
  if (isNew) prev = {};
  const rec = {
    ts: Number.isFinite(prev.ts) ? prev.ts : Date.now(),
    src: src || String(prev.src || ""),
  };
  const keepZip = zip || subZip(prev.zip);
  if (keepZip) rec.zip = keepZip;
  // v5.77: a NEW reader from the cattle box (cattle:true, no reports field) is not put on the report-day email: the
  // box offers the Daily and its cattle line, nothing else. An address already on the list keeps its own choice.
  rec.reports = reports !== null ? reports : isNew && cattle === true ? false : prev.reports !== false;
  // v5.42: a second sign-up keeps the reader's saved elevators.
  if (subEl(prev.el).length) rec.el = subEl(prev.el);
  // v5.75: a town or county card's elevator goes on the record of a NEW reader only (no sub record yet). An address
  // already on the Daily keeps its list: an unsigned POST must never change it.
  // Only a string counts: an array or object is dropped, not read as its first member.
  // The whole raw string must be exactly 8 lowercase hex characters (checked before any trimming or case folding).
  else if (isNew && typeof elIn === "string" && elIn.length === 8 && /^[0-9a-f]{8}$/.test(elIn)) rec.el = [elIn];
  // v5.56: "Your county this week", kept only when true; not given = left as it was
  // v5.78: the county lines turned off stay off; only the reader's signed /daily-cw link turns them back on
  if (prev.cw === false) rec.cw = false;
  else if (cw !== null ? cw : prev.cw === true) rec.cw = true;
  // v5.77: the cattle line, read like cw
  if (cattle !== null ? cattle : prev.cattle === true) rec.cattle = true;
  await env.SUBS.put("sub:" + email, JSON.stringify(rec), { metadata: rec });
  return "";
}

// v5.13: the daily list from list() alone. Every write of sub:<email> since
// v5.13 carries the record as KV key metadata, which list() returns with the
// key, so a page of up to 1,000 readers is ONE KV operation instead of one per
// reader. A record written before v5.13 has no metadata and is read with
// get(), exactly as before; it gains metadata the next time it is written.
function subMetaOk(m) {
  return !!m && typeof m === "object" && Number.isFinite(m.ts);
}
async function subPage(env, cursor, limit) {
  const page = await env.SUBS.list({ prefix: "sub:", cursor: cursor || undefined, limit: limit || 1000 });
  const out = [];
  for (const k of page.keys) {
    const email = k.name.slice(4);
    out.push(subRecord(email, subMetaOk(k.metadata) ? k.metadata : await env.SUBS.get(k.name)));
  }
  return { out, cursor: page.list_complete ? "" : (page.cursor || "") };
}
async function subAll(env) {
  const out = [];
  let cursor = "";
  do {
    const p = await subPage(env, cursor);
    out.push(...p.out);
    cursor = p.cursor;
  } while (cursor);
  return out;
}

// v5.11: notice topics. rent:<state> is one email when NASS puts out the next
// county cash rents for that state. arcplc:<YYYY-MM-DD> is one reminder a week
// before that FSA ARC/PLC signup deadline. v5.18: rain-gauge is the waiting
// list for the rain gauge (no mail goes out on it). Anything else is refused.
const NOTE_MAX = 20;
const NOTE_TEXT_MAX = 280;   // v5.18: the rain-gauge note, one line
const RENT_STATES = new Set(("al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy").split(" "));
// v5.28: rainyear:<YYYY>:<county FIPS>, the January full-year rain email.
const RAIN_ST_FIPS = new Set([1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
  27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 44, 45, 46, 47, 48, 49, 50, 51, 53, 54, 55, 56]);
// v5.29: prf:<grid>, RMA's PRF grid id. Grids are row x 300 + column + 1 on
// NOAA's quarter-degree boxes from 20N 130W; the 48 states' 13,414 grids run
// 6196 to 34941, rows 20 to 116, columns 21 to 251 (data/prf, crop year 2027).
const PRF_MIN = 6196, PRF_MAX = 34941;
function prfGridOk(s) {
  if (!/^[1-9]\d{3,4}$/.test(s)) return false;
  const g = +s, row = Math.floor((g - 1) / 300), col = (g - 1) % 300;
  return g >= PRF_MIN && g <= PRF_MAX && row >= 20 && row <= 116 && col >= 21 && col <= 251;
}
// "YYYY-II": a year and RMA's interval, 01 (Jan-Feb) to 11 (Nov-Dec)
function prfInterval(v) {
  const s = String(v == null ? "" : v).trim();
  const m = /^(\d{4})-(0[1-9]|1[01])$/.exec(s);
  if (!m || +m[1] < 1948 || +m[1] > new Date().getUTCFullYear() + 1) return null;
  return s;
}
// v5.44: the two standing lists (report-day email alone, Funds this week); v5.83: exports, the weekly export sales email
const LIST_TOPICS = ["reports", "cot", "exports"];
const LIST_ASK = { reports: "Stop the WASDE and report-day emails for this address?", cot: "Stop Funds this week for this address?",
  exports: "Stop the export sales email for this address?" };
const LIST_DONE = { reports: "Stopped. No more WASDE or report-day emails.", cot: "Stopped. No more Funds this week emails.",
  exports: "Stopped. No more export sales emails." };
// v5.55: the monthly land sale email. A topic names the reader's ZIP and radius;
// the stop link names only the list ("landsales"), never the ZIP (build rule 10).
const LAND_MILES = [10, 25, 50];
const LAND_ALL = "landsales";
const LAND_ASK = "Stop the monthly land sale email for this address?";
const LAND_DONE = "Stopped. No more monthly land sale emails.";
// v5.54: "YYYY-MM", the month a rain-month email was for
function rainMonth(v) {
  const s = String(v == null ? "" : v).trim();
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s);
  if (!m || +m[1] < 2000 || +m[1] > new Date().getUTCFullYear() + 1) return null;
  return s;
}
const RAIN_MONTH_ASK = "Stop the monthly rain email for this county?";
const RAIN_MONTH_DONE = "Stopped. No more monthly rain emails for this county.";
const landMonth = rainMonth;   // v5.55: a landsales month follows the same rule
// v5.58: milk-month, the milk price day email (one list; mo like rain-month)
const MILK_MONTH = "milk-month";
const MILK_MONTH_ASK = "Stop the milk price day email for this address?";
const MILK_MONTH_DONE = "Stopped. No more milk price day emails.";
// v5.69: hfr, the Harvest Fuel Relief rates and sign-up dates email (one list, no month or place in the topic)
const HFR = "hfr";
const HFR_ASK = "Stop the Harvest Fuel Relief email for this address?";
const HFR_DONE = "Stopped. No more Harvest Fuel Relief emails.";
// v5.82: flash:<kind>, the instant release alert by email (scripts/send_flash.py), one list per report
const FLASH_KINDS = ["wasde", "cot", "crop-progress", "export-sales"];
const FLASH_TOPICS = FLASH_KINDS.map((k) => "flash:" + k);
const FLASH_ASK = "Stop this instant report alert for this address?";
const FLASH_DONE = "Stopped. No more instant alerts for this report.";
const CR_STATES = new Set("al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy".split(" "));
// v5.71: lease:<st>:<YYYY-MM-DD>, the farm lease notice deadline reminder. The date is the state's
// own deadline in that year (scripts/send_lease_notice.py DEADLINE): Iowa and Ohio September 1,
// Kansas 30 days before March 1.
function leaseDeadline(st, y) {
  if (st === "ia" || st === "oh") return Date.UTC(y, 8, 1);
  if (st === "ks") return Date.UTC(y, 2, 1) - 30 * 864e5;
  return null;
}
// v5.72: the rain gauge waitlist's structured fields. fips is a state (2 digits) or a county (5) with a real state code.
function gaugeFips(v) {
  const x = String(v == null ? "" : v).trim();
  return /^\d{2}(\d{3})?$/.test(x) && RAIN_ST_FIPS.has(+x.slice(0, 2)) ? x : "";
}
const GAUGE_SRC = new Set(["rain-gauge", "rain-county", "rain-hub", "rain-print"]);
function gaugeCount(v) { const x = String(v == null ? "" : v).trim(); return x === "1" || x === "2-5" || x === "6+" ? x : ""; }
function noticeTopic(v, anyDate) {
  const t = String(v == null ? "" : v).trim().toLowerCase();
  if (t === "rain-gauge") return t;
  if (t === MILK_MONTH) return t;   // v5.58
  if (t === HFR) return t;   // v5.69
  if (FLASH_TOPICS.includes(t)) return t;   // v5.82
  // v5.55: landsales:<ZIP>:<10|25|50>
  const ls = /^landsales:(\d{5}):(\d{2})$/.exec(t);
  if (ls) return ls[1] !== "00000" && LAND_MILES.includes(+ls[2]) ? t : null;
  if (LIST_TOPICS.includes(t)) return t;
  // customrates:<st> (v5.61): one email when the
  // state's next custom rate survey is on /custom-rates (scripts/send_custom_rates_notice.py)
  const cr = /^customrates:([a-z]{2})$/.exec(t);
  if (cr) return CR_STATES.has(cr[1]) ? t : null;
  // v5.71: lease:<st>:<YYYY-MM-DD>, the state's own deadline, still ahead (a day of slack), within ~13 months
  const ld = /^lease:([a-z]{2}):(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (ld) {
    const want = leaseDeadline(ld[1], +ld[2]);
    if (want === null || new Date(want).toISOString().slice(0, 10) !== t.slice(9)) return null;
    if (!anyDate && (want < Date.now() - 864e5 || want > Date.now() + 400 * 864e5)) return null;
    return t;
  }
  const pg = /^prf:(\d+)$/.exec(t);
  if (pg) return prfGridOk(pg[1]) ? t : null;
  // v5.54: rain-month:<county FIPS>, the monthly county rain email
  const rm = /^rain-month:(\d{5})$/.exec(t);
  if (rm) return RAIN_ST_FIPS.has(+rm[1].slice(0, 2)) && rm[1].slice(2) !== "000" ? t : null;
  let ry = /^rainyear:(\d{4}):(\d{5})$/.exec(t);
  if (ry) {
    if (!RAIN_ST_FIPS.has(+ry[2].slice(0, 2)) || ry[2].slice(2) === "000") return null;
    if (anyDate) return t;
    const now = new Date(), cy = now.getUTCFullYear(), y = +ry[1];
    return y === cy || (y === cy - 1 && now.getUTCMonth() === 0) ? t : null;
  }
  // v5.84: projprice:<YYYY>, this year or the next, asked before Mar 5 of that year (the email goes out Mar 1)
  const pp = /^projprice:(\d{4})$/.exec(t);
  if (pp) {
    const y = +pp[1], cy = new Date().getUTCFullYear();
    if (y !== cy && y !== cy + 1) return anyDate && y >= 2027 && y <= cy + 1 ? t : null;
    if (!anyDate && Date.now() >= Date.UTC(y, 2, 5)) return null;
    return t;
  }
  let m = /^rent:([a-z]{2})$/.exec(t);
  if (m) return RENT_STATES.has(m[1]) ? t : null;
  m = /^arcplc:(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) {
    const d = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (new Date(d).toISOString().slice(0, 10) !== t.slice(7)) return null;
    // a deadline still ahead (a day of slack for time zones), within ~13 months
    if (!anyDate && (d < Date.now() - 864e5 || d > Date.now() + 400 * 864e5)) return null;
    return t;
  }
  return null;
}

function htmlPage(msg, extraHtml, status) {
  return fdMark(new Response(
    "<!doctype html><meta charset=utf-8><title>AGSIST</title>" +
    "<meta name=robots content=noindex>" +
    // v5.7: without this a phone lays the page out 980px wide and shrinks it,
    // so the unsubscribe question and its button arrive at a third size.
    "<meta name=viewport content=\"width=device-width,initial-scale=1\">" +
    "<body style=\"font-family:Georgia,serif;max-width:480px;margin:80px auto;" +
    "padding:0 16px;color:#1a1a1a\"><h2>" + msg + "</h2>" + (extraHtml || "") +
    "<p><a href=\"https://agsist.com\">agsist.com</a></p>",
    { status: status || 200, headers: Object.assign({ "Content-Type": "text/html;charset=utf-8" }, PAGE_HEADERS) }),
    msg, extraHtml, status);
}
// v5.52: a stop link that does not check out (an old secret, a cut-off link)
// still tells the reader how to stop. Changes nothing.
const STOP_MAILTO = "mailto:news@agsist.com?subject=unsubscribe";
function stopInvalid(status) {
  return htmlPage("That unsubscribe link no longer works.",
    "<p>Older AGSIST links stop working after we change how links are signed. Nothing was changed.</p>" +
    "<p>To stop these emails, email <a href=\"" + STOP_MAILTO + "\">news@agsist.com</a> with the word unsubscribe, " +
    "or reply STOP to any of them. Sig takes you off by hand within a day.</p>", status);
}
// v5.48: the page's parts ride on the Response, so /fd/<route> can answer them as JSON.
const FD_PAGE = Symbol("fdPage");
function fdMark(r, msg, extraHtml, status) { r[FD_PAGE] = { msg, extraHtml: extraHtml || "", status: status || 200 }; return r; }
const FD_ROUTES = new Set(["/unsubscribe", "/alert-unsubscribe", "/notice-unsubscribe", "/daily-elev", "/daily-cw", "/daily-cattle",
  "/watch-confirm", "/watch-unsubscribe", "/elevator-watch-confirm", "/elevator-watch-unsubscribe",
  "/price-watch-confirm", "/price-watch-unsubscribe", "/rp-remind/stop", "/sponsor-confirm", "/sponsor-decide"]);
function fdText(h) {
  return String(h || "").replace(/<[^>]*>/g, "").replace(/&middot;/g, "\u00b7").replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
// {ok, title, lines, button, go} from a page made by htmlPage. Lines with an address are left out.
function fdJson(p) {
  const x = p.extraHtml;
  const lines = [], re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(x))) { const t = fdText(m[1]); if (t && !t.includes("@")) lines.push(t); }
  const b = /<form\b[\s\S]*?<button\b[^>]*>([\s\S]*?)<\/button>/i.exec(x);
  const a = /<a\b[^>]*href="(https:\/\/agsist\.com[^"]*)"[^>]*>([\s\S]*?)<\/a>/i.exec(x);
  const title = fdText(p.msg);
  const out = { ok: p.status < 400 && !/isn't valid|has expired|no longer on file|no longer works/i.test(title), title, lines,
    button: b ? fdText(b[1]) : null, go: a ? { href: a[1].replace(/&amp;/g, "&"), text: fdText(a[2]) } : null };
  // v5.57: the form's fields (the /daily-cw ZIP box and its hidden cw), only when the page has any
  const f = /<form\b[\s\S]*?<\/form>/i.exec(x), fields = [];
  if (f) {
    const ir = /<input\b([^>]*)>/gi;
    let im;
    while ((im = ir.exec(f[0]))) {
      const at = n => { const v = new RegExp("\\b" + n + "=\"([^\"]*)\"", "i").exec(im[1]); return v ? fdText(v[1]) : ""; };
      if (!/^[a-z]{1,8}$/.test(at("name"))) continue;
      fields.push({ name: at("name"), type: at("type") === "hidden" ? "hidden" : "text", value: at("value"), label: at("aria-label") });
    }
  }
  if (fields.length) out.fields = fields;
  return out;
}
// GET or POST /fd/<route>?<params>: the route run as its link would, answered in JSON.
async function fdRoute(req, env, url) {
  const route = url.pathname.slice(3);
  const h = Object.assign({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" }, cors(req));
  if (!FD_ROUTES.has(route) || (req.method !== "GET" && req.method !== "POST")) return json({ ok: false, error: "not found" }, 404, h);
  const u = new URL(url.href);
  u.pathname = route;
  const hd = new Headers();
  for (const k of ["CF-Connecting-IP", "Origin", "User-Agent"]) if (req.headers.get(k)) hd.set(k, req.headers.get(k));
  // v5.57: /daily-cw takes its ZIP in the POST body (never the link); no other route gets a body
  let body;
  if ((route === "/daily-cw" || route === "/daily-cattle") && req.method === "POST") {   // v5.77: and /daily-cattle's hidden field
    let raw = "";
    try { raw = await req.text(); } catch (x) { raw = ""; }
    if (raw.length > 256) return json({ ok: false, error: "too large" }, 413, h);
    if (raw) { body = raw; hd.set("Content-Type", "application/x-www-form-urlencoded"); }
  }
  const r = await handle(new Request(u.href, { method: req.method, headers: hd, body }), env);
  const p = r && r[FD_PAGE];
  if (!p) return json({ ok: false, error: r && r.status === 429 ? "busy" : "error" }, r && r.status >= 400 ? r.status : 500, h);
  return json(fdJson(p), 200, h);
}
// v5.13: the confirm, unsubscribe and sponsor pages carry e= and t= in their
// address. No script, no framing, no referrer, no caching. Inline style
// attributes and a POST back to this same address are all these pages need.
const PAGE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

// A confirmation link works for 14 days, as the privacy page says. Before
// 2026-10-06 the confirm routes only checked that the request existed, so an
// old link kept working and an unconfirmed address stayed stored indefinitely.
const PEND_TTL_MS = 14 * 24 * 3600 * 1000;
function pendExpired(rec) {
  return !rec || typeof rec.ts !== "number" || Date.now() - rec.ts > PEND_TTL_MS;
}

// v5.5: self-serve sponsor applications.
const SAPP_TIERS = { page: "page", supporter: "footer", daily: "briefing" };
const SAPP_LABEL = { page: "Own a page", supporter: "Supporter", daily: "Sponsor" };
const SAPP_DECISIONS = {
  approve: { from: ["confirmed"], to: "approved", ask: "Approve and put live", button: "Approve", done: "Approved" },
  decline: { from: ["confirmed", "approved"], to: "declined", ask: "Decline", button: "Decline", done: "Declined" },
  end:     { from: ["live", "approved"], to: "ending", ask: "End this sponsorship and free the slot", button: "End it", done: "Ending" },
};
function sappExpired(r) { return r.status === "pending" && pendExpired(r); }
// v5.13: what the first bytes of a base64 logo really are: "png", "jpeg",
// "webp", or "" for anything else.
function logoKind(b64) {
  let h = "";
  try { h = atob(String(b64).slice(0, 24)); } catch (e) { return ""; }
  if (h.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (h.startsWith("\xff\xd8\xff")) return "jpeg";
  if (h.length >= 12 && h.slice(0, 4) === "RIFF" && h.slice(8, 12) === "WEBP") return "webp";
  return "";
}
// v5.13: a lookup that never answers for Object.prototype's own names
// (tier "constructor" or "toString" used to pass as a placement).
function own(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : undefined; }

// v5.8: the site's own forms (were Formspree). [max length, required, type]
const FORM_KINDS = {
  claim: {
    elevator: [120, true], town: [80, true], state: [2, true, "state"], contact_name: [80, true],
    role: [80, true], email: [254, true, "email"], phone: [30], bid_page_url: [320, false, "url"],
    hosted_board: [3, false, "yesno"], page: [60],
  },
  "sponsor-feedback": {
    request: [60, true], sponsor: [120], proof: [40], subject: [200], message: [6000, true, "text"],
    email: [254, false, "email"], page: [60],
  },
  "atlas-feedback": { email: [254, true, "email"], source: [60], page: [60] },
  // v5.9: Rain Print order requests (rain-print.html). address is required for
  // the print and the framed print (checked at the end of formClean), never for the digital file.
  "rain-print-order": {
    name: [80, true], email: [254, true, "email"], choice: [20, true, "rpchoice"], address: [600, false, "text"],
    notes: [2000, false, "text"], design_url: [1200, true, "rpurl"], design_code: [300, true, "rpcode"], page: [60],
    // v5.10: a gift of this year's print, made in January. Kept only with gift_january.
    gift_january: [3, false, "flag"], gift_to: [80], gift_deliver: [10, false, "rpdeliver"],
    gift_email: [254, false, "email"], gift_message: [240, false, "text"],
    // v5.12: an ordinary order given as a gift (note card in the box). Keeps the gift_ fields like gift_january.
    gift: [3, false, "flag"],
    // v5.23: the logo on the print (an rpl: id); also read from design_code
    logo: [12, false, "rplogo"],
    // v5.63: oak or black, a framed print only (a bad value is dropped, not refused)
    frame_color: [5, false, "rpframe"],
  },
  // v5.12: Rain Print business quotes (rain-print.html#rp-biz). The owner emails back a quote and proofs.
  "rain-print-business": {
    business: [120, true], name: [80, true], email: [254, true, "email"], phone: [30],
    quantity: [3, true, "rpqty"], product: [10, true, "rpbproduct"], towns: [20000, true, "text"],
    ship: [10, true, "rpbship"], note_all: [300, false, "text"], notes: [2000, false, "text"], page: [60],
    logo: [12, false, "rplogo"],   // v5.23: for the note card or the prints
  },
  // v5.21: an elevator asks to post its own bids (list-your-elevator.html). The owner confirms by phone first.
  "elevator-listing": {
    elevator: [120, true], town: [80, true], state: [2, true, "state"], zip: [5, true, "zip5"],
    name: [80, true], role: [80, true], phone: [30, true, "phone"], email: [254, true, "email"],
    crops: [120, true, "crops"], how: [10, true, "elhow"], note: [600, false, "text"],
    dir_id: [200, false, "dirid"], page: [60],
  },
  // v5.22: a business asks about sponsoring PRF in one or more states (prf-sponsor.html). The owner replies with a price.
  "prf-sponsor": {
    business: [120, true], name: [80, true], email: [254, true, "email"], phone: [30, false, "phone"],
    states: [200, true, "prfstates"], line: [120], website: [320, false, "url"], message: [1000, false, "text"], page: [60],
  },  // v5.79: a sale barn adds its own details (components/barn-listing.js). The owner approves each one on the desk.
  "barn-listing": {
    barn: [48, true, "barnid"], sale: [120, false, "plain"], phone: [30, false, "phone"], website: [200, false, "blurl"],
    notes: [280, false, "plain"], email: [254, true, "email"], page: [60, false, "plain"],
  },
};
// v5.22: the states AGSIST has PRF pages for (data/prf/meta.json; Hawaii is left out).
// scripts/test_form_worker.mjs fails if this drifts from the data.
const PRF_STATES = ["AL", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME",
  "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA",
  "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"];
const EL_CROPS = ["corn", "soybeans", "wheat", "sorghum", "oats", "other"];
const EL_HOW = ["email", "phone", "not-sure"];
const EL_REQ_STATUS = ["pending", "created", "dismissed"];
const RP_CHOICES = ["digital", "print12x18", "framed12x18"];
const RP_DELIVER = ["buyer", "recipient"];
const RP_FRAMES = ["oak", "black"];   // v5.63
const RPB_PRODUCTS = ["print", "framed", "digital", "not-sure"];
const RPB_SHIP = ["one", "each", "not-sure"];
const RPB_QTY_MIN = 5, RPB_QTY_MAX = 500;    // v5.17: business orders start at 5 prints
const FORM_MAX_BYTES = 48 * 1024;   // v5.35: a 20,000-character business list plus the rest, in UTF-8
const FORM_RATE_MAX = 8;                 // posts per IP per hour, all kinds together
const FORM_TTL_S = 365 * 24 * 3600;      // a stored post is dropped after a year
const FORM_KEY_RE = /^form:[a-z-]{2,30}:\d{10,16}:[0-9a-f]{8}$/;

function formClean(kind, b) {
  const spec = FORM_KINDS[kind];
  const out = {};
  for (const f of Object.keys(spec)) {
    const [max, req, type] = spec[f];
    let v = b[f];
    if (type === "yesno") { out[f] = (v === true || /^(yes|on|true|1)$/i.test(String(v == null ? "" : v).trim())) ? "yes" : "no"; continue; }
    // v5.10: stored as "yes" only when set; an unset flag leaves no key at all.
    if (type === "flag") { if (v === true || /^(yes|on|true|1)$/i.test(String(v == null ? "" : v).trim())) out[f] = "yes"; continue; }
    v = String(v == null ? "" : v);
    // A message keeps its line breaks; every other field is one line.
    v = type === "text" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
                        : v.replace(/[\u0000-\u001f\u007f]/g, " ");
    v = v.trim();
    if (!v) { if (req) return { error: f + " is required" }; continue; }
    // v5.79: HTML tags (and any stray angle bracket) come out first, then the length check; a field left empty is unset
    if (type === "plain" || type === "barnid" || type === "blurl") {
      v = v.replace(/<[^<>]*>/g, " ").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
      if (!v) { if (req) return { error: f + " is required" }; continue; }
    }
    // v5.63: a frame color that is not oak or black, any length, is left off; the order still goes
    if (type === "rpframe") { v = v.toLowerCase(); if (RP_FRAMES.includes(v)) out[f] = v; continue; }
    if (v.length > max) return { error: f + " is too long" };
    if (type === "email") {
      v = v.toLowerCase();
      if (!EMAIL_RE.test(v)) return { error: "invalid email" };
    } else if (type === "state") {
      v = v.toUpperCase();
      if (!/^[A-Z]{2}$/.test(v)) return { error: "invalid state" };
    } else if (type === "rpchoice") {
      if (!RP_CHOICES.includes(v)) return { error: "invalid " + f };
    } else if (type === "rpurl") {
      // The design link the page builds: always agsist.com/rain-print plus its query.
      if (!/^https:\/\/agsist\.com\/rain-print\?[A-Za-z0-9%+._~=&-]+$/.test(v)) return { error: "invalid " + f };
    } else if (type === "rpcode") {
      if (!/^[A-Za-z0-9_-]+$/.test(v)) return { error: "invalid " + f };
    } else if (type === "rpdeliver") {
      if (!RP_DELIVER.includes(v)) return { error: "invalid " + f };
    } else if (type === "rpqty") {
      // a whole number of prints, 5 to 500 (v5.17), stored as its digits ("010" is "10")
      if (!/^\d{1,3}$/.test(v) || +v < RPB_QTY_MIN || +v > RPB_QTY_MAX) return { error: "invalid " + f };
      v = String(+v);
    } else if (type === "rpbproduct") {
      if (!RPB_PRODUCTS.includes(v)) return { error: "invalid " + f };
    } else if (type === "rpbship") {
      if (!RPB_SHIP.includes(v)) return { error: "invalid " + f };
    } else if (type === "zip5") {
      if (!/^\d{5}$/.test(v)) return { error: "invalid " + f };
    } else if (type === "phone") {
      if (!/^[0-9+().\-\s]+$/.test(v) || v.replace(/\D/g, "").length < 10) return { error: "invalid " + f };
    } else if (type === "crops") {
      // a list ("corn, soybeans" or an array): known crops only, each once, in the table's order
      const got = (Array.isArray(b[f]) ? b[f].map(String) : v.split(/[,;\s]+/)).map(x => x.trim().toLowerCase()).filter(Boolean);
      if (!got.length || got.some(x => !EL_CROPS.includes(x))) return { error: "invalid " + f };
      v = EL_CROPS.filter(x => got.includes(x)).join(", ");
    } else if (type === "prfstates") {
      // a list ("IA, NE" or an array): PRF state codes only, each once, A to Z
      const got = (Array.isArray(b[f]) ? b[f].map(String) : v.split(/[,;\s]+/)).map(x => x.trim().toUpperCase()).filter(Boolean);
      if (!got.length || got.some(x => !PRF_STATES.includes(x))) return { error: "invalid " + f };
      v = [...new Set(got)].sort().join(", ");
    } else if (type === "rplogo") {
      v = rplId(v);
      if (!v) return { error: "invalid " + f };
    } else if (type === "elhow") {
      if (!EL_HOW.includes(v)) return { error: "invalid " + f };
    } else if (type === "barnid") {
      v = v.toLowerCase();
      if (!BL_BARN_RE.test(v)) return { error: "invalid " + f };
      if (typeof own(BL_BARNS, v) !== "string") return { error: "not a barn on the site" };   // v5.80
    } else if (type === "blurl") {
      // shown as plain text only; a web address with no credentials, quotes or spaces
      if (/["'`\\\s]/.test(v)) return { error: "invalid " + f };
      if (!/^https?:\/\//i.test(v)) v = "https://" + v;
      try { const u = new URL(v); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.username || u.password) throw 0; }
      catch (e) { return { error: "invalid " + f }; }
      if (v.length > max) return { error: f + " is too long" };
    } else if (type === "dirid") {
      if (!/^(known|reg):[^<>"`\\]{1,190}$/.test(v)) return { error: "invalid " + f };
    } else if (type === "url") {
      if (!/^https?:\/\//i.test(v)) v = "https://" + v;
      try { const u = new URL(v); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw 0; }
      catch (e) { return { error: "invalid " + f }; }
      if (v.length > max) return { error: f + " is too long" };
    }
    out[f] = v;
  }
  if (kind === BL_KIND) {
    if (!out.sale && !out.phone && !out.website && !out.notes) return { error: "add a sale day, phone, website or note" };
    out.status = "pending";
  }
  if (kind === "rain-print-order") {
    // v5.23: the logo the design code carries is the one on the print
    const lg = rplFromCode(out.design_code);
    if (lg) out.logo = lg;
    if (out.choice === "digital") delete out.address;
    else if (!out.address) return { error: "address is required for a print" };
    if (out.choice !== "framed12x18") delete out.frame_color;   // v5.63
    if (out.gift_january !== "yes" && out.gift !== "yes") {
      for (const g of ["gift_to", "gift_deliver", "gift_email", "gift_message"]) delete out[g];
    } else {
      if (!out.gift_deliver) out.gift_deliver = "buyer";
      // a file sent straight to the person it is for needs their address; a print or framed print goes to Ship to
      if (out.choice === "digital" && out.gift_deliver === "recipient" && !out.gift_email) return { error: "gift_email is required to send the file to the recipient" };
      if (!(out.choice === "digital" && out.gift_deliver === "recipient")) delete out.gift_email;
    }
  }
  return { rec: out };
}

async function formRateOk(req, env) {
  const ip = req.headers.get("CF-Connecting-IP") || "";
  if (!ip) return true;
  // Only an HMAC of the address is stored, and only for two hours.
  const h = await hmac16("form-ip|" + ip, env.UNSUB_SECRET);
  const k = "rl:form:" + h + ":" + Math.floor(Date.now() / 3600e3);
  const n = Number(await env.SUBS.get(k)) || 0;
  if (n >= FORM_RATE_MAX) return false;
  await env.SUBS.put(k, String(n + 1), { expirationTtl: 7200 });
  return true;
}

// v5.14: Rain Print short links. rps:<id> = a plain design code, no expiry.
// v5.51 (2026-10-22): new ids are 8 letters (32^8 guesses, not 32^5): HTTPS://AGSIST.COM/R?<id> is 29 bytes,
// QR version 3, 29 x 29. Ids made before (5 letters, 6 to 7 after a collision) keep working and keep their code.
const RPS_OLD_LEN = 5, RPS_LEN = 8, RPS_MAX_LEN = 8;
const RPS_MAX_BYTES = 1024;
const RPS_B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";   // Crockford: no I L O U
const RPS_ID_RE = /^[0-9A-HJKMNP-TV-Z]{5,8}$/;
// The design-code rules of decodeCode (components/rain-print.js): base64url
// of "1|place|station|year|LPCS|name[|day|label]..." (v1) or
// "2|place|station|year|LPCSX|name[|day|label]...[|dedication]" (v2, v5.15).
// The key letters are the page's to change, so only their shape is checked here.
function rpsCodeOk(code) {
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{8,400}$/.test(code)) return false;
  let raw;
  try {
    let b = code.replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    const bin = atob(b), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (e) { return false; }
  const f = raw.split("|"), v2 = f[0] === "2";
  if ((f[0] !== "1" && !v2) || f.length < 6) return false;
  if (v2 && (f.length - 6) % 2 && !f.pop().trim()) return false;   // the dedication, when there is one
  if ((f.length - 6) % 2) return false;
  if (!f[1].trim()) return false;
  // v5.23: + a logo; v5.27: + the units-and-language letter and the options after a ~ (components/rain-print.js optCode)
  if (!(v2 ? /^[a-z0-9]{5}(?:[ic][0-9a-hjkmnp-tv-z]{12})?[A-H]?(?:~(?:[cs][0-9a-z]{4})?p?g?h?f?t?r?)?$/ : /^[a-z0-9]{4}$/).test(f[4])) return false;
  const year = parseInt(f[3], 10);
  if (!(year >= 1850 && year <= 2200) || String(year) !== f[3]) return false;
  for (let i = 6; i + 1 < f.length; i += 2) {
    if (!/^[0-9a-z]{1,2}$/.test(f[i]) || parseInt(f[i], 36) > 365) return false;
  }
  return true;
}
async function rpsHash(code) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)));
  let out = "", acc = 0, bits = 0;
  for (let i = 0; out.length < RPS_MAX_LEN; i++) {
    acc = (acc << 8) | d[i]; bits += 8;
    while (bits >= 5 && out.length < RPS_MAX_LEN) { bits -= 5; out += RPS_B32[(acc >> bits) & 31]; }
    acc &= (1 << bits) - 1;
  }
  return out;
}
function rpsId(v) {
  const id = String(v == null ? "" : v).trim().toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  return RPS_ID_RE.test(id) ? id : "";
}

// v5.14: a cheap brake that costs no KV: per isolate and client address an
// hour, at most RPS_MEM_MAX.post POSTs (repeats included, which RATE does not
// count) and RPS_MEM_MAX.miss GETs of an unknown id (someone walking the id
// space). Past the miss cap every GET from that address answers 429 until
// the hour turns, so a hit cannot be found by walking ids either.
const RPS_MEM_MAX = { post: 240, miss: 30, logo: 60 };   // v5.23: logo uploads, any answer
const RPS_MEM = new Map();
function rpsMemKey(req, kind) {
  return "rps|" + kind + "|" + ipBucket(req.headers.get("CF-Connecting-IP") || "") + "|" + Math.floor(Date.now() / 3600e3);
}
function rpsMemOk(req, kind) {
  if (!req.headers.get("CF-Connecting-IP")) return true;
  if (RPS_MEM.size > 5000) RPS_MEM.clear();
  if (kind === "get") return (RPS_MEM.get(rpsMemKey(req, "miss")) || 0) < RPS_MEM_MAX.miss;
  const k = rpsMemKey(req, kind), n = RPS_MEM.get(k) || 0;
  if (n >= RPS_MEM_MAX[kind]) return false;
  RPS_MEM.set(k, n + 1);
  return true;
}
function rpsMemMiss(req) {
  if (!req.headers.get("CF-Connecting-IP")) return;
  const k = rpsMemKey(req, "miss");
  RPS_MEM.set(k, (RPS_MEM.get(k) || 0) + 1);
}

// v5.23: RAIN PRINT LOGOS. rpl:<id> = the PNG bytes the page made.
const RPL_MAX_BYTES = 2 * 1024 * 1024;
const RPL_MAX_SIDE = 1600;
const RPL_TTL_S = 400 * 24 * 3600;      // an order, a quote or a locked gift card keeps it for good (rplKeep)
const RPL_B32 = "0123456789abcdefghjkmnpqrstvwxyz";   // Crockford, lowercase: no i l o u
const RPL_ID_RE = /^[0-9a-hjkmnp-tv-z]{12}$/;
function rplNew() {
  let s = "";
  for (const x of crypto.getRandomValues(new Uint8Array(12))) s += RPL_B32[x & 31];
  return s;
}
// v5.47: a logo's own id, from its bytes (the page makes the same one)
async function rplContentId(buf) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  let s = "";
  for (let i = 0; i < 12; i++) s += RPL_B32[h[i] & 31];
  return s;
}
function rplId(v) {
  const id = String(v == null ? "" : v).trim().toLowerCase().replace(/[il]/g, "1").replace(/o/g, "0");
  return RPL_ID_RE.test(id) ? id : "";
}
// A whole PNG of 1 to RPL_MAX_SIDE px each way: {w, h}, or why not (a string).
function rplPng(b) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!(b instanceof Uint8Array) || b.length < 57 || sig.some((v, i) => b[i] !== v)) return "not a PNG";
  const u32 = (at) => ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
  const tag = (at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  if (u32(8) !== 13 || tag(12) !== "IHDR") return "not a PNG";
  const w = u32(16), h = u32(20);
  if (![1, 2, 4, 8, 16].includes(b[24]) || ![0, 2, 3, 4, 6].includes(b[25])) return "not a PNG";
  let p = 8, idat = false, end = false, extra = 0;
  while (p + 12 <= b.length) {
    const len = u32(p), t = tag(p + 4);
    if (!/^[A-Za-z]{4}$/.test(t) || p + 12 + len > b.length) return "not a PNG";
    if (t === "IDAT") idat = true;
    // v5.24: pixels only, not a place to keep text or files
    if (t === "tEXt" || t === "zTXt" || t === "iTXt") return "not a plain PNG";
    if (t !== "IHDR" && t !== "PLTE" && t !== "IDAT" && t !== "IEND" && (extra += len) > 64 * 1024) return "not a plain PNG";
    p += 12 + len;
    if (t === "IEND") { end = true; break; }
  }
  if (!end || !idat || p !== b.length) return "not a PNG";
  if (!w || !h || w > RPL_MAX_SIDE || h > RPL_MAX_SIDE) return "logo must be 1600 px or less each way";
  return { w, h };
}
// The logo id in a v2 design code's key field ("LPCSX" + i|c + id), or "".
function rplFromCode(code) {
  const f = rpgFields(code);
  return f && f[0] === "2" && f[4].length === 18 ? rplId(f[4].slice(6)) : "";
}
// An order, a quote or a locked gift card names this logo: keep it for good.
async function rplKeep(env, id) {
  id = rplId(id);
  if (!id) return;
  try {
    const got = await env.SUBS.getWithMetadata("rpl:" + id, { type: "arrayBuffer" });
    if (!got || !got.value) return;
    const m = got.metadata && typeof got.metadata === "object" ? got.metadata : {};
    if (m.kept) return;
    await env.SUBS.put("rpl:" + id, got.value, { metadata: Object.assign({}, m, { kept: Date.now() }) });
  } catch (e) { /* the order is stored; the owner still has the link until the logo's 400 days run out */ }
}

// v5.16: RAIN PRINT GIFT CARDS. A card is a code RP-XXXX-XXXX-XXXX: 11
// characters from crypto.getRandomValues in Crockford base32 (0-9 A-Z without
// I L O U), then one check character, the 11 read as a base-32 number mod 37
// (Crockford's check, which catches any one wrong character and any two
// neighbours swapped). The 5 check values past V (* ~ $ = U) are never made:
// a draw that would need one is thrown away and drawn again, so every
// character on a card is a plain letter or digit (54.8 random bits). The
// code is never stored: the record is rpg:<hmac16("rp-gift|" + CODE)>, so a
// KV listing gives nothing a stranger could type.
const RPG_RE = /^[0-9A-HJKMNP-TV-Z]{12}$/;
const RPG_KEY_RE = /^rpg:[0-9a-f]{16}$/;
const RPG_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;   // v5.26: _ and 80 (Stripe's pi_..., cs_...)
const RPG_RANK = { digital: 0, print12x18: 1, framed12x18: 2 };
const RPG_MAX_BYTES = 1024, RPG_REDEEM_MAX_BYTES = 8 * 1024, RPG_ADMIN_MAX_BYTES = 8 * 1024;
const RPG_PENDING_MS = 120e3;   // a redeem that died half way frees the card after 2 minutes
const RPG_MEM_MISS = 10;        // unknown codes per address an hour, per isolate, then 429
const RPG_SITE = "https://agsist.com";
function rpgCheck(body) {
  let m = 0;
  for (const ch of body) m = (m * 32 + RPS_B32.indexOf(ch)) % 37;
  return m;
}
function rpgFormat(s) { return "RP-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12); }
function rpgNew() {
  for (;;) {
    const body = [...crypto.getRandomValues(new Uint8Array(11))].map(b => RPS_B32[b & 31]).join("");
    const c = rpgCheck(body);
    if (c < 32) return rpgFormat(body + RPS_B32[c]);
  }
}
// Forgiving input: any case, spaces, dashes and dots ignored, the RP in front
// optional, I and L read as 1, O as 0. Answers the code as printed, or "".
function rpgNorm(v) {
  let s = String(v == null ? "" : v).toUpperCase().replace(/[\s._\u2010-\u2015-]/g, "")
    .replace(/[IL]/g, "1").replace(/O/g, "0");
  if (s.length === 14 && s.startsWith("RP")) s = s.slice(2);
  if (!RPG_RE.test(s) || rpgCheck(s.slice(0, 11)) !== RPS_B32.indexOf(s[11])) return "";
  return rpgFormat(s);
}
async function rpgKey(env, code) { return "rpg:" + await hmac16("rp-gift|" + code, env.UNSUB_SECRET); }
async function rpgCardK(env, code) { return hmac16("rp-gift-card|" + code, env.UNSUB_SECRET); }
function rpgMemKey(req) { return rpsMemKey(req, "gmiss"); }
function rpgMemOk(req) {
  if (!req.headers.get("CF-Connecting-IP")) return true;
  if (RPS_MEM.size > 5000) RPS_MEM.clear();
  return (RPS_MEM.get(rpgMemKey(req)) || 0) < RPG_MEM_MISS;
}
function rpgMemMiss(req) {
  if (!req.headers.get("CF-Connecting-IP")) return;
  const k = rpgMemKey(req);
  RPS_MEM.set(k, (RPS_MEM.get(k) || 0) + 1);
}
// The fields of a design code ("2|place|station|year|keys|name|..."), or null.
function rpgFields(code) {
  code = String(code || "").replace(/^GIFT-/, "");
  if (!rpsCodeOk(code)) return null;
  let b = code.replace(/-/g, "+").replace(/_/g, "/");
  while (b.length % 4) b += "=";
  const bin = atob(b), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes).split("|");
}
// A locked card takes only its own design; with edit "name" the name line
// (field 5) may differ and nothing else.
function rpgLockOk(lock, code) {
  const a = rpgFields(lock.design_code), b = rpgFields(code);
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(i === 5 && lock.edit === "name")) return false;
  return true;
}
function rpgDay(ts) {
  return ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : null;
}
function rpgYearNow() { return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date())); }
function rpgText(v, max) {
  return String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    .replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}
// What a stranger with the code may see: never the giver's email or message.
function rpgPublic(r) {
  return { kind: r.kind, product: r.product, to: r.to || "", from_line: r.from_line || "",
    lock: r.lock ? { design_code: r.lock.design_code, edit: r.lock.edit } : null, ships: r.ships,
    status: r.status === "pending" && Date.now() - (r.pending_ts || 0) > RPG_PENDING_MS ? "issued" : r.status,
    redeemed_on: r.status === "redeemed" ? rpgDay(r.redeemed_ts) : null, prepaid: rpgPrepaid(r) };
}
// v5.40: set at issue (the giver gave the address at checkout): nothing for the receiver to fill in.
// v5.64: every card issued since stores prepaid true or false, and that key decides. Only a card
// with no prepaid key (issued before v5.40; the owner's already-redeemed cards then had redeemed_ts ===
// issued_ts) falls back to the times. A clock match is never read on a record that has the key: a
// reader's redeem in the issuing millisecond is a used card, not a paid one (CI, Nov 4).
function rpgPrepaid(r) {
  if (!r || r.status !== "redeemed") return false;
  if (Object.prototype.hasOwnProperty.call(r, "prepaid")) return r.prepaid === true;
  return !!r.issued_ts && r.redeemed_ts === r.issued_ts;
}
// The owner's issue body -> the record's fields, or {error}.
function rpgIssueClean(b) {
  const product = String(b.product || "");
  if (!RP_CHOICES.includes(product)) return { error: "product must be one of " + RP_CHOICES.join(", ") };
  const order_ref = String(b.order_ref == null ? "" : b.order_ref).trim();
  if (!RPG_REF_RE.test(order_ref)) return { error: "order_ref is required (letters, digits, dashes, underscores; 80 at most)" };
  const g = b.giver && typeof b.giver === "object" ? b.giver : {};
  const email = String(g.email == null ? "" : g.email).trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) return { error: "invalid giver email" };
  const kind = b.lock ? "locked" : String(b.kind || "open");
  if (kind !== "open" && kind !== "locked") return { error: "kind must be open or locked" };
  let lock = null, year = 0;
  if (kind === "locked") {
    const l = b.lock && typeof b.lock === "object" ? b.lock : {};
    const dc = String(l.design_code || "").replace(/^GIFT-/, "");
    const f = rpgFields(dc);
    if (!f) return { error: "a locked card needs lock.design_code, a Rain Print design code" };
    const edit = String(l.edit || "none");
    if (edit !== "none" && edit !== "name") return { error: "lock.edit must be none or name" };
    lock = { design_code: dc, edit };
    year = Number(f[3]);
  }
  let ships = b.ships == null || b.ships === "" ? (lock && year >= rpgYearNow() ? "january" : "now") : String(b.ships);
  if (ships !== "now" && ships !== "january") return { error: "ships must be now or january" };
  return { rec: { kind, product, order_ref, giver: { name: oneLine(g.name, 80), email },
    to: oneLine(b.to, 80), from_line: oneLine(b.from_line, 80), message: rpgText(b.message, 240), lock, ships } };
}
async function rpgBody(req, max) {
  if (Number(req.headers.get("Content-Length") || 0) > max) return { status: 413, error: "too large" };
  let raw = "";
  try { raw = await req.text(); } catch (e) { raw = ""; }
  if (raw.length > max) return { status: 413, error: "too large" };
  let b = null;
  try { b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { status: 400, error: "bad json" };
  return { b };
}
async function rpgIndex(env, k, recKey) {
  let a = [];
  try { a = JSON.parse(await env.SUBS.get(k)) || []; } catch (e) { a = []; }
  if (!Array.isArray(a)) a = [];
  if (!a.includes(recKey)) a.push(recKey);
  await env.SUBS.put(k, JSON.stringify(a.slice(-50)));
}
// Writes a new card. The owner only (the caller has checked the token).
async function rpgIssue(env, f, extra) {
  let code = "", key = "";
  for (let i = 0; i < 5 && !code; i++) {
    const c = rpgNew(), k = await rpgKey(env, c);
    if ((await env.SUBS.get(k)) === null) { code = c; key = k; }
  }
  if (!code) return null;
  const no = (Number(await env.SUBS.get("rpg-n")) || 0) + 1;   // The owner alone issues, one at a time
  await env.SUBS.put("rpg-n", String(no));
  const now = Date.now(), last4 = code.slice(-4);
  const rec = Object.assign({ v: 1 }, f, { status: "issued", prepaid: false, issued_ts: now, no, last4,
    redeemed_ts: null, redeem_key: null, void_reason: null }, extra || {});
  if (rec.status === "redeemed") rec.redeemed_ts = now;
  rec.prepaid = rec.prepaid === true;   // v5.64: always stored, true or false
  await env.SUBS.put(key, JSON.stringify(rec));
  await rpgIndex(env, "rpg-ref:" + f.order_ref, key);
  if (f.giver.email) await rpgIndex(env, "rpg-by:" + await hmac16("rp-gift-by|" + f.giver.email, env.UNSUB_SECRET), key);
  if (f.lock) await rplKeep(env, rplFromCode(f.lock.design_code));   // v5.23: a locked card's logo stays
  const k = await rpgCardK(env, code);
  return { ok: true, code, no, last4, key, status: rec.status, ships: rec.ships,
    card_url: RPG_SITE + "/rp-gift?c=" + code + "&k=" + k };
}
// v5.40: the card for one paid this-year gift order (rpo:...), issued by scripts/rp_buyer_email.py
// through POST /rp-gift/issue {order_key, to, message}. Once per order: the record keeps the
// code, and a second call answers the same card. The design and product come from the record,
// never from the body; the giver's name and email are not put on the card.
async function rpgIssueForOrder(env, b) {
  const k = String(b.order_key || "");
  if (!RPO_KEY_RE.test(k)) return { status: 400, error: "invalid order_key" };
  let r = null;
  try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
  if (!r || typeof r !== "object") return { status: 404, error: "not found" };
  if (!r.paid || !r.paid.session) return { status: 409, error: "not paid" };
  if (!r.gift || !/^GIFT-/.test(String(r.ref || ""))) return { status: 409, error: "not a gift card order" };
  if (r.gift_card && r.gift_card.code) {
    const g = r.gift_card;
    let rec = null;
    try { rec = JSON.parse(await env.SUBS.get(g.key)); } catch (e) { rec = null; }
    return { ok: true, already: true, code: g.code, no: g.no, last4: g.last4, key: g.key, status: rec ? rec.status : "redeemed",
      ships: rec ? rec.ships : "january", prepaid: rpgPrepaid(rec), card_url: RPG_SITE + "/rp-gift?c=" + g.code + "&k=" + await rpgCardK(env, g.code) };
  }
  let dc = String(r.ref).replace(/^GIFT-/, "");
  const short = /^RPS-([0-9A-Za-z]{5,8})$/.exec(dc);
  if (short) {
    const id = rpsId(short[1]), got = id ? await env.SUBS.get("rps:" + id) : null;
    dc = typeof got === "string" && rpsCodeOk(got) ? got : "";
  }
  if (!rpgFields(dc)) return { status: 409, error: "the design could not be read" };
  const sess = String(r.paid.session);
  const v = rpgIssueClean({ product: r.product, order_ref: RPG_REF_RE.test(sess) ? sess : k.replace(/:/g, "-"),
    to: b.to, message: b.message, lock: { design_code: dc, edit: "none" }, ships: "january" });
  if (v.error) return { status: 409, error: v.error };
  const out = await rpgIssue(env, v.rec, { status: "redeemed", prepaid: true, order_key: k });
  if (!out) return { status: 500, error: "no free code; try again" };
  r.gift_card = { code: out.code, no: out.no, last4: out.last4, key: out.key, at: new Date().toISOString(), session: sess };
  await rpoPut(env, k, r);
  return Object.assign({}, out, { already: false, prepaid: true });
}

// v5.20: THE ELEVATOR PORTAL. An elevator keeps its own listing (basis by
// crop and delivery period, hours, contact, a short note) from a private
// phone link https://agsist.com/post?k=<key>. elev:<id> is the record;
// elevkey:<hmac16("elev|" + key)> = id points a key at it (the key itself is
// never stored; the id rides along as list() metadata so a rekey can find
// and drop the old pointer without reading every one).
const ELEV_SITE = "https://agsist.com";
const ELEV_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ELEV_KEY_RE = /^[a-z2-7]{24}$/;
const ELEV_B32 = "abcdefghijklmnopqrstuvwxyz234567";
const ELEV_MAX_BYTES = 16 * 1024;
const ELEV_MAX_ROWS = 12;
const ELEV_NOTE_MAX = 140;
const ELEV_PERIOD_MAX = 16;
// The board each crop's cash price hangs on, and the months that board lists.
const ELEV_FUT = { corn: ["ZC", "HKNUZ"], soybeans: ["ZS", "FHKNQUX"], wheat: ["ZW", "HKNUZ"] };
function elevNewKey() {
  return [...crypto.getRandomValues(new Uint8Array(24))].map(b => ELEV_B32[b & 31]).join("");
}
async function elevKeyName(env, key) { return "elevkey:" + await hmac16("elev|" + key, env.UNSUB_SECRET); }
function elevPublic(r) {
  const out = Object.assign({}, r);
  delete out.email;
  return out;
}
function elevDate(v) {
  const s = String(v == null ? "" : v);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "";
  const y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2020 || y > 2100) return "";
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? s : "";
}
// The last second of today on Central time, as an ISO time (for "Closed today").
function elevEndOfDayCT(now) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const parts = (t) => Object.fromEntries(f.formatToParts(new Date(t)).map(p => [p.type, p.value]));
  const p = parts(now);
  const y = +p.year, mo = +p.month, d = +p.day;
  for (const h of [5, 6]) {
    const t = Date.UTC(y, mo - 1, d + 1, h);
    const q = parts(t);
    if (+q.hour === 0 && +q.day === new Date(Date.UTC(y, mo - 1, d + 1)).getUTCDate()) return new Date(t - 1000).toISOString();
  }
  return new Date(Date.UTC(y, mo - 1, d + 1, 6) - 1000).toISOString();
}
function elevText(v, max, field) {
  if (v == null) return { v: "" };
  if (typeof v !== "string") return { error: "invalid " + field };
  const s = oneLine(v, max + 1);
  if (s.length > max) return { error: field + " too long (" + max + " at most)" };
  return { v: s };
}
function elevPhone(v) {
  const t = elevText(v, 24, "phone");
  if (t.error || !t.v) return t;
  if (!/^[0-9()+\-. ]+$/.test(t.v) || t.v.replace(/\D/g, "").length < 7) return { error: "invalid phone" };
  return t;
}
function elevContact(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return { error: "invalid contact" };
  const n = elevText(c.name, 60, "contact name"); if (n.error) return n;
  const p = elevPhone(c.phone); if (p.error) return p;
  return { v: { name: n.v, phone: p.v } };
}
function elevHours(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) return { error: "invalid hours" };
  const t = elevText(h.text, 80, "hours"); if (t.error) return t;
  const hv = elevText(h.harvest, 80, "harvest hours"); if (hv.error) return hv;
  return { v: { text: t.v, harvest: hv.v || null } };
}
function elevBids(rows) {
  if (!Array.isArray(rows)) return { error: "invalid bids" };
  if (rows.length > ELEV_MAX_ROWS) return { error: "too many bid rows (" + ELEV_MAX_ROWS + " at most)" };
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], at = " (row " + (i + 1) + ")";
    if (!r || typeof r !== "object" || Array.isArray(r)) return { error: "invalid bid row" + at };
    const crop = typeof r.crop === "string" ? r.crop : "";
    if (!own(ELEV_FUT, crop)) return { error: "invalid crop" + at };
    const per = elevText(r.period, ELEV_PERIOD_MAX, "delivery period");
    if (per.error) return { error: per.error + at };
    if (!per.v) return { error: "delivery period missing" + at };
    const start = elevDate(r.start), end = elevDate(r.end);
    if (!start || !end) return { error: "invalid delivery dates" + at };
    if (end < start) return { error: "delivery ends before it starts" + at };
    const [root, months] = ELEV_FUT[crop];
    const fut = typeof r.futures === "string" ? r.futures.trim().toUpperCase() : "";
    const fm = /^(Z[CSW])([FGHJKMNQUVXZ])(\d{2})$/.exec(fut);
    if (!fm || fm[1] !== root || !months.includes(fm[2])) return { error: "invalid futures month" + at };
    const b = typeof r.basis === "number" ? r.basis : (typeof r.basis === "string" && r.basis.trim() !== "" ? Number(r.basis) : NaN);
    if (!Number.isFinite(b)) return { error: "invalid basis" + at };
    const basis = Math.round(b * 100) / 100;
    if (basis < -3 || basis > 2) return { error: "basis out of range (-3.00 to +2.00)" + at };
    out.push({ crop, period: per.v, start, end, futures: fut, basis: basis === 0 ? 0 : basis });
  }
  return { v: out };
}
async function elevBody(req) {
  if (Number(req.headers.get("Content-Length") || 0) > ELEV_MAX_BYTES) return { error: "too large", status: 413 };
  let raw = "";
  try { raw = await req.text(); } catch (e) { raw = ""; }
  if (raw.length > ELEV_MAX_BYTES) return { error: "too large", status: 413 };
  let b = null;
  try { b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "bad json", status: 400 };
  return { b };
}
// v5.34: a board the owner pastes by hand. See the header.
const PASTE_SITES = {
  newcoop: { name: "NEW Cooperative", page: "https://www.newcoop.com/cash-bids",
             source: "posted from NEW Cooperative's public bid page" },
};
const PASTE_MAX_BYTES = 256 * 1024;
const PASTE_CELL = {
  commodity: /^[A-Za-z][A-Za-z0-9 #&()\/.,'-]{0,39}$/,
  delivery: /^\d{1,2}\/\d{1,2}\/\d{4}\s*-\s*\d{1,2}\/\d{1,2}\/\d{4}$/,
  cash: /^\$?\d{1,3}(?:\.\d{1,4})?$/,
  basis: /^[-+]?\d{1,4}(?:\.\d{1,2})?$/,
  future: /^\d{2,5}-[0-7]$/,
  change: /^(?:[-+]?\d{1,4}-[0-7]|-|unch|)$/i,
};
function pasteClean(b) {
  const site = typeof b.site === "string" ? b.site : "";
  if (!own(PASTE_SITES, site)) return { error: "unknown site" };
  if (!Array.isArray(b.locations) || !b.locations.length || b.locations.length > 200) return { error: "locations must be a list of 1 to 200" };
  const locations = [];
  let rows = 0;
  for (const [i, l] of b.locations.entries()) {
    const name = typeof l?.name === "string" ? l.name.replace(/\s+/g, " ").trim() : "";
    if (!name || name.length > 60 || /[<>]/.test(name)) return { error: "location " + (i + 1) + ": invalid name" };
    if (!Array.isArray(l.rows) || l.rows.length > 60) return { error: name + ": rows must be a list of at most 60" };
    const out = [];
    for (const [k, r] of l.rows.entries()) {
      const row = {};
      for (const [f, re] of Object.entries(PASTE_CELL)) {
        const v = typeof r?.[f] === "string" ? r[f].replace(/\s+/g, " ").trim() : "";
        if (!re.test(v)) return { error: name + " row " + (k + 1) + ": " + f + " does not look like the board's own (" + JSON.stringify(v.slice(0, 40)) + ")" };
        row[f] = v;
      }
      out.push(row);
    }
    rows += out.length;
    locations.push({ name, rows: out });
  }
  if (!rows) return { error: "no bid rows" };
  return { site, locations, rows };
}
async function elevGet(env, id) {
  try { const r = JSON.parse(await env.SUBS.get("elev:" + id)); return r && typeof r === "object" ? r : null; } catch (e) { return null; }
}
// The key from a post, to the record it opens. {error, status} when it opens none.
async function elevByKey(env, k) {
  const key = typeof k === "string" ? k.trim().toLowerCase() : "";
  if (!ELEV_KEY_RE.test(key)) return { error: "this link is not right", status: 404 };
  const id = await env.SUBS.get(await elevKeyName(env, key));
  const rec = id ? await elevGet(env, id) : null;
  if (!rec) return { error: "this link is not right", status: 404 };
  if (rec.active !== true) return { error: "this listing is turned off", status: 403 };
  return { rec };
}
async function elevSetKey(env, id) {
  // Drop every pointer at this id, then make one new key.
  const page = [];
  let cursor;
  do {
    const p = await env.SUBS.list({ prefix: "elevkey:", cursor });
    page.push(...p.keys);
    cursor = p.list_complete ? null : p.cursor;
  } while (cursor);
  for (const k of page) {
    const owner = k.metadata && k.metadata.id ? k.metadata.id : await env.SUBS.get(k.name);
    if (owner === id) await env.SUBS.delete(k.name);
  }
  const key = elevNewKey();
  await env.SUBS.put(await elevKeyName(env, key), id, { metadata: { id } });
  return ELEV_SITE + "/post?k=" + key;
}
function elevCreateClean(b) {
  const id = typeof b.id === "string" ? b.id.trim() : "";
  if (id.length < 3 || id.length > 60 || !ELEV_ID_RE.test(id)) return { error: "invalid id (lowercase letters, digits and dashes)" };
  const name = elevText(b.name, 80, "name"); if (name.error) return name;
  if (!name.v) return { error: "name missing" };
  const town = elevText(b.town, 60, "town"); if (town.error) return town;
  if (!town.v) return { error: "town missing" };
  const state = typeof b.state === "string" ? b.state.trim().toUpperCase() : "";
  if (!/^[A-Z]{2}$/.test(state)) return { error: "invalid state" };
  const zip = typeof b.zip === "string" ? b.zip.trim() : (typeof b.zip === "number" ? String(b.zip).padStart(5, "0") : "");
  if (!/^\d{5}$/.test(zip)) return { error: "invalid zip" };
  const lat = Number(b.lat), lon = Number(b.lon);
  if (b.lat == null || b.lon == null || b.lat === "" || b.lon === "" || !Number.isFinite(lat) || !Number.isFinite(lon) ||
      lat < 17 || lat > 72 || lon < -180 || lon > -64) return { error: "invalid lat/lon" };
  const contact = elevContact(b.contact || {}); if (contact.error) return contact;
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (email && (!EMAIL_RE.test(email) || email.length > 254)) return { error: "invalid email" };
  const hours = elevHours(b.hours || {}); if (hours.error) return hours;
  const now = new Date().toISOString();
  return { rec: { id, name: name.v, town: town.v, state, zip, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5,
    active: true, contact: contact.v, email, hours: hours.v, closed_until: null, note: null, bids: [],
    bids_updated_at: null, info_updated_at: now, created_at: now } };
}

// v5.13 (M4): THE SPONSOR APPROVAL BOX. The proof code is readable in the public repo and
// a portal link's r= can be forwarded (v5.65: no longer in the repo), so neither proves who is asking.
// The owner's portal link now also carries k = hmac16("sponsor-portal|" + r) under
// UNSUB_SECRET (sponsor-report.html?r=<slug>-<token>&k=<16 hex>), and the page
// posts r and k with every request. An Approval without a k that matches its
// r is refused (400), so the page falls back to its written-out email, which
// comes from the sponsor's own address. Every other request is still taken,
// marked verified yes/no. The Subject is built here, never taken from the post.
const SPONSOR_R_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;
async function sponsorKey(env, r) {
  return hmac16("sponsor-portal|" + r, env.UNSUB_SECRET);
}
async function sponsorFeedback(env, b, rec) {
  const r = String(b.r == null ? "" : b.r).trim().toLowerCase();
  const k = String(b.k == null ? "" : b.k).trim().toLowerCase();
  // v5.65: k alone is not enough; the link's token must also be live. A retired token (every link before
  // Nov 4, 2026 is in the public git history) keeps its old k, so without this an old link could still approve.
  const verified = !!env.UNSUB_SECRET && SPONSOR_R_RE.test(r) && /^[0-9a-f]{16}$/.test(k) && safeEq(k, await sponsorKey(env, r))
    && (await sprGet(env, r)).status === 200;
  const approval = /^approv/i.test(rec.request || "");
  if (approval && !verified) return { error: "this approval needs the link Sig sent you" };
  if (SPONSOR_R_RE.test(r)) rec.r = r;
  rec.verified = verified ? "yes" : "no";
  const who = oneLine(rec.sponsor || rec.r || "unknown sponsor", 80);
  rec.subject = approval
    ? "Approved: " + who + " ad, proof " + oneLine(rec.proof || "-", 40) + " (verified link " + r + ")"
    : (verified ? "" : "[unverified link] ") + "AGSIST portal: " + oneLine(rec.request, 60) + " (" + who + ")";
  return {};
}

// ---------- v5.65: PRIVATE SPONSOR REPORTS (sponsor-report.html) ----------
// Until v5.65 each sponsor's report was a public file, data/sponsors/<slug>-<token>.json,
// and data/sponsors.json listed every token, so the repo itself handed out every link.
// Now the token and the report live only here and in the private repo: the sponsor
// report job (sponsor-report.yml, scripts/sponsor_publish.py) posts each report with
// its token, and the portal asks GET /sponsor-report?r=<slug>-<token>.
// spr:<slug> = {t: the live token, old: [sha-256 hex of each retired token], at, report}.
// A right token answers the report; a retired one answers 410 {changed: true} so the
// page can say the link has changed (never which one is new); anything else is a bare
// 404. The token is compared in constant time (safeEq). Every answer is no-store.
const SPR_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
const SPR_TOKEN_RE = /^[0-9a-f]{16,64}$/;
const SPR_MAX_BYTES = 512 * 1024;
async function sha256Hex(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
  return [...d].map(x => x.toString(16).padStart(2, "0")).join("");
}
function sprSplit(r) {
  const m = /^([a-z0-9][a-z0-9-]{0,40})-([0-9a-f]{16,64})$/.exec(String(r || "").trim().toLowerCase());
  return m ? { slug: m[1], token: m[2] } : null;
}
async function sprGet(env, r) {
  const p = sprSplit(r);
  if (!p) return { status: 404 };
  let rec = null;
  try { rec = JSON.parse((await env.SUBS.get("spr:" + p.slug)) || "null"); } catch (e) { rec = null; }
  if (!rec || typeof rec !== "object") return { status: 404 };
  if (typeof rec.t === "string" && safeEq(p.token, rec.t)) return { status: 200, report: rec.report || null };
  const h = await sha256Hex(p.token);
  let old = false;
  for (const x of Array.isArray(rec.old) ? rec.old : []) old = safeEq(h, x) || old;   // every one checked, no early exit
  return { status: old ? 410 : 404 };
}
async function sprPut(env, b) {
  const slug = String((b && b.slug) || "").trim().toLowerCase();
  const token = String((b && b.token) || "").trim().toLowerCase();
  if (!SPR_SLUG_RE.test(slug)) return { error: "slug: lowercase letters, digits and dashes" };
  if (!SPR_TOKEN_RE.test(token)) return { error: "token: 16 to 64 hex" };
  const report = b && b.report;
  if (!report || typeof report !== "object" || Array.isArray(report)) return { error: "report: an object" };
  const retired = Array.isArray(b.retired) ? b.retired.map(x => String(x || "").trim().toLowerCase()) : [];
  if (retired.length > 20 || retired.some(x => !SPR_TOKEN_RE.test(x))) return { error: "retired: at most 20 tokens, 16 to 64 hex" };
  if (retired.includes(token)) return { error: "retired: the live token cannot be retired" };
  const old = [];
  for (const x of retired) old.push(await sha256Hex(x));
  const rec = JSON.stringify({ t: token, old, at: new Date().toISOString(), report });
  if (rec.length > SPR_MAX_BYTES) return { error: "report: larger than " + SPR_MAX_BYTES + " bytes" };
  await env.SUBS.put("spr:" + slug, rec);
  return { ok: true, slug };
}
async function sprList(env) {
  const out = [];
  for (const k of await listKeys(env, "spr:")) {
    let rec = null;
    try { rec = JSON.parse((await env.SUBS.get(k)) || "null"); } catch (e) { rec = null; }
    if (!rec || typeof rec !== "object") continue;
    out.push({ slug: k.slice(4), r: k.slice(4) + "-" + rec.t, at: rec.at || null, old: (rec.old || []).length, report: rec.report || null });
  }
  return out.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

// v5.41: one key per unsubscribe, no address in it, for /count.
const UNSX_TTL_S = 8 * 86400;
async function countUnsub(env, list, req) {
  const how = /agsist-list-hygiene/.test(req.headers.get("User-Agent") || "") ? "cleanup" : "reader";
  const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
  try { await env.SUBS.put("unsx:" + list + ":" + how + ":" + Date.now() + ":" + rnd, "", { expirationTtl: UNSX_TTL_S }); } catch (e) { /* a count, never a reason to fail the unsubscribe */ }
}
async function unsubCounts(env) {
  const now = Date.now(), out = {};
  for (const l of ["daily", "alerts"]) out[l] = { h24: 0, d7: 0, cleanup_h24: 0, cleanup_d7: 0 };
  for (const k of await listKeys(env, "unsx:")) {
    const m = /^unsx:(daily|alerts):(reader|cleanup):(\d+):/.exec(k);
    if (!m) continue;
    const age = now - Number(m[3]), o = out[m[1]], pre = m[2] === "cleanup" ? "cleanup_" : "";
    if (age <= 864e5) o[pre + "h24"]++;
    if (age <= 7 * 864e5) o[pre + "d7"]++;
  }
  return out;
}

// ---------- v5.59: GET /desk and the sponsor payment ledger (desk.html) ----------
// One read for the owner's desk: counts the worker already holds, bundled so the
// page never receives a reader's address, name, town, ZIP or message. Every
// part is read on its own and a part that fails says why in its own place
// ({error}); the rest still answers. Notice topics are summed by family (the
// part before the first ":"), so a landsales:<ZIP>:<miles> or prf:<grid>
// topic never reaches the page with its place in it.
const DESK_WEEK_MS = 7 * 864e5;
const LED_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LED_PERIOD_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const LED_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LED_MAX = 400;
function ledDay(v) {
  const s = String(v == null ? "" : v).trim(), m = LED_DAY_RE.exec(s);
  if (!m || +m[1] < 2026 || +m[1] > new Date().getUTCFullYear() + 1) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s ? s : null;
}
function ledPeriod(v) {
  const s = String(v == null ? "" : v).trim(), m = LED_PERIOD_RE.exec(s);
  return m && +m[1] >= 2026 && +m[1] <= new Date().getUTCFullYear() + 1 ? s : null;
}
async function ledgerAll(env) {
  const out = [];
  for (const k of await listKeys(env, "led:")) {
    let r = null;
    try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
    if (r && typeof r === "object" && LED_SLUG_RE.test(r.slug || "") && ledPeriod(r.period))
      out.push({ slug: r.slug, period: r.period, amount: Number(r.amount) || 0, paid_on: r.paid_on || null, at: r.at || null });
  }
  out.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : a.period < b.period ? 1 : a.period > b.period ? -1 : 0));
  return out;
}
async function deskPart(fn) {
  try { return await fn(); } catch (e) { return { error: String((e && e.message) || "error").slice(0, 120) }; }
}
async function deskBundle(env) {
  const now = Date.now(), week = now - DESK_WEEK_MS;
  const daily = await deskPart(async () => {
    const subs = await subAll(env), by = {};
    let n7 = 0, n24 = 0, noTs = 0;
    for (const r of subs) {
      const s = r.src || "(none)";
      by[s] = (by[s] || 0) + 1;
      if (!Number.isFinite(r.ts)) noTs++;
      else { if (r.ts >= week) n7++; if (r.ts >= now - 864e5) n24++; }
    }
    return { n: subs.length, new_7d: n7, new_24h: n24, no_join_time: noTs, by_source: by, unsubs: (await unsubCounts(env)).daily };
  });
  const notices = await deskPart(async () => {
    const keys = await listKeys(env, "note:"), fam = {}, fam7 = {};
    for (const k of keys) {
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      const seen = new Set();
      for (const [t, v] of Object.entries((r && r.t) || {})) {
        const f = String(t).split(":")[0];
        if (seen.has(f)) continue;           // one address counts once per family
        seen.add(f);
        fam[f] = (fam[f] || 0) + 1;
        if (v && Number.isFinite(v.ts) && v.ts >= week) fam7[f] = (fam7[f] || 0) + 1;
      }
    }
    return { addresses: keys.length, by_family: fam, new_7d_by_family: fam7 };
  });
  const lists = await deskPart(async () => ({
    alerts: (await listKeys(env, "alert:")).length, ewatch: (await listKeys(env, "ewatch:")).length,
    pwatch: (await listKeys(env, "pwatch:")).length, watch: (await listKeys(env, "watch:")).length }));
  const briefed = await deskPart(async () => {
    const out = {};
    for (const d of [-1, 0, 1]) {
      const day = new Date(now + d * 864e5).toISOString().slice(0, 10);
      out[day] = (await env.SUBS.get("flag:briefed:" + day)) !== null;
    }
    return out;
  });
  const orders = await deskPart(async () => {
    const d = await rpoList(env, 120), o = { days: 120, stripe: d.stripe, pressed: 0, paid: 0, paid_7d: 0, gifts_paid: 0,
      revenue: 0, revenue_7d: 0, by_product: {}, waiting_approval: 0, overdue: 0, to_ship: 0, ship_unmailed: 0 };
    for (const r of d.orders || []) {
      o.pressed++;
      if (r.status !== "paid") continue;
      const amt = Number(r.paid && r.paid.amount) || 0, at = Date.parse(r.paid && r.paid.at) || r.ts || 0;
      o.paid++; o.revenue += amt;
      if (at >= week) { o.paid_7d++; o.revenue_7d += amt; }
      if (r.gift) o.gifts_paid++;
      const p = String(r.product || "other");
      o.by_product[p] = (o.by_product[p] || 0) + 1;
      if (!r.approved) { if (r.approval_overdue) o.overdue++; else o.waiting_approval++; }
      // v5.85: prints and framed prints not yet marked shipped, and shipped ones whose buyer email has not gone
      if (RPO_PRINTS.includes(r.product)) { if (!r.shipped) o.to_ship++; else if (!r.ship_mailed) o.ship_unmailed++; }
    }
    o.revenue = Math.round(o.revenue * 100) / 100; o.revenue_7d = Math.round(o.revenue_7d * 100) / 100;
    return o;
  });
  const gifts = await deskPart(async () => {
    const g = { issued: 0, redeemed: 0, void: 0, total: 0 };
    for (const k of await listKeys(env, "rpg:")) {
      if (!RPG_KEY_RE.test(k)) continue;
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r) continue;
      g.total++;
      if (r.status in g) g[r.status]++;
    }
    return g;
  });
  const requests = await deskPart(async () => {
    const q = { pending: 0, created: 0, dismissed: 0 };
    for (const k of await listKeys(env, "form:elevator-listing:")) {
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r) continue;
      const s = EL_REQ_STATUS.includes(r.status) ? r.status : "pending";
      q[s]++;
    }
    return q;
  });
  const sponsor_apps = await deskPart(async () => {
    const by = {};
    for (const k of await listKeys(env, "sapp:")) {
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (r) by[String(r.status || "pending")] = (by[String(r.status || "pending")] || 0) + 1;
    }
    return { by_status: by };
  });
  const ledger = await deskPart(async () => ({ rows: await ledgerAll(env) }));
  return { ok: true, at: new Date(now).toISOString(), daily, notices, lists, briefed, orders, gifts, requests, sponsor_apps, ledger,
    forms: await deskPart(() => formCounts(env)),
    bid_reports: await deskPart(() => brCounts(env, now)),   // v5.76: counts only
    barn_listings: await deskPart(() => blCounts(env)) };    // v5.79: counts only
}

// ---------- v5.45: GET /count-area, reader counts by area (counts only) ----------
const AREA_PREFIX = { daily: "sub:", alerts: "alert:", watch: "watch:", ewatch: "ewatch:", pwatch: "pwatch:",
  notices: "note:", rp_designs: "rps:", rp_orders: "rpo:" };
const AREA_LIMIT = 400;
const AREA_CA = new Set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "));
// The two-letter state or province at the end of a place ("Chetek, WI", "Chetek, WI 54728"), else "?".
function areaState(place) {
  const m = /,\s*([A-Za-z]{2})\.?(?:\s+\d{5}(?:-\d{4})?)?\s*$/.exec(String(place || ""));
  if (!m) return "?";
  const st = m[1].toUpperCase();
  return RENT_STATES.has(st.toLowerCase()) || st === "DC" || AREA_CA.has(st) ? st : "?";
}
function areaZip3(z) {
  const v = String(z == null ? "" : z).trim();
  return /^\d{5}$/.test(v) ? v.slice(0, 3) : "none";
}
async function areaPage(env, part, cursor, limit) {
  const page = await env.SUBS.list({ prefix: AREA_PREFIX[part], cursor: cursor || undefined, limit });
  const keys = page.keys || [];
  const counts = {};
  const add = (dim, v) => { const d = counts[dim] || (counts[dim] = {}); const k = String(v || "?"); d[k] = (d[k] || 0) + 1; };
  const vals = new Array(keys.length).fill(null);
  for (let i = 0; i < keys.length; i += EXPORT_BATCH) {
    const batch = keys.slice(i, i + EXPORT_BATCH);
    const got = await Promise.all(batch.map(k => part === "daily" && subMetaOk(k.metadata) ? k.metadata : env.SUBS.get(k.name)));
    for (let j = 0; j < got.length; j++) vals[i + j] = got[j];
  }
  const obj = (v) => { if (v && typeof v === "object") return v; try { const o = JSON.parse(v); return o && typeof o === "object" ? o : null; } catch (e) { return null; } };
  let n = 0;
  for (let i = 0; i < keys.length; i++) {
    const v = vals[i];
    if (v === null || v === undefined) continue;          // expired between list and read
    if (part === "daily") {
      const r = subRecord("", v);
      add("zip3", areaZip3(r.zip)); add("src", r.src ? r.src.slice(0, 40) : "(none)");
    } else if (part === "alerts") {
      const r = obj(v); if (!r) continue;
      add("state", areaState(r.place)); add("radius_mi", r.radius_mi);
    } else if (part === "watch") {
      const r = obj(v); if (!r) continue;
      const sts = new Set(Object.keys(r.w || {}).filter(f => /^\d{5}$/.test(f)).map(f => f.slice(0, 2)));
      if (!sts.size) continue;                            // nothing confirmed yet
      for (const st of sts) add("st_fips", st);
    } else if (part === "ewatch" || part === "pwatch") {
      const r = obj(v); if (!r || !Object.keys(r.w || {}).length) continue;
      add("confirmed", "yes");
      if (part === "pwatch") for (const sym of new Set(Object.values(r.w).map(x => x && x.symbol))) add("symbol", sym);
    } else if (part === "notices") {
      const r = obj(v); if (!r || !r.t || typeof r.t !== "object") continue;
      for (const [t, x] of Object.entries(r.t)) {
        const kind = t.split(":")[0];
        add("kind", kind);
        if (kind === "rent") add("rent_state", (t.split(":")[1] || "").toUpperCase());
        if (kind === "rainyear") add("rainyear_st_fips", String(t.split(":")[2] || "").slice(0, 2));
        if (kind === "rain-gauge") add("gauge_zip3", areaZip3(x && x.zip));
      }
    } else if (part === "rp_designs") {
      const f = rpgFields(v); if (!f) continue;
      add("state", areaState(f[1])); add("year", f[3]);
    } else if (part === "rp_orders") {
      if (!RPO_KEY_RE.test(keys[i].name)) continue;
      const r = obj(v); if (!r) continue;
      const st = areaState(r.place);
      add("state", st); add("product", r.product);
      if (r.paid) { add("paid_state", st); add("paid_product", r.product); }
    }
    n++;
  }
  return { n, counts, cursor: page.list_complete ? "" : (page.cursor || "") };
}

async function noticeCounts(env) {
  const keys = await listKeys(env, "note:"), by = {};
  // v5.44: the standing lists, with where each reader signed up
  const lists = {};
  // v5.72: the rain gauge waitlist, counts only (flat so the counts file keeps it)
  const gauge = { total: 0, gauges_min: 0, customers: 0, with_zip: 0 };
  for (const l of LIST_TOPICS) lists[l] = { n: 0, by_source: {}, unsubs: { h24: 0, d7: 0, cleanup_h24: 0, cleanup_d7: 0 } };
  for (const k of keys) {
    let r = null;
    try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
    const gx = r && r.t && r.t["rain-gauge"];
    if (gx) {
      const bump = (key) => { gauge[key] = (gauge[key] || 0) + 1; };
      gauge.total++;
      if (gx.biz) gauge.customers++;
      if (gx.zip) gauge.with_zip++;
      const gn = gaugeCount(gx.n);
      bump("n:" + (gn || "unsaid"));
      gauge.gauges_min += gn === "6+" ? 6 : gn === "2-5" ? 2 : 1;
      const fp = gaugeFips(gx.fips);
      bump("st:" + (fp ? fp.slice(0, 2) : "unknown"));
      bump("src:" + (String(gx.src || "").toLowerCase().replace(/[^a-z0-9:_-]/g, "").slice(0, 30) || "(none)"));
    }
    for (const t of Object.keys((r && r.t) || {})) {
      by[t] = (by[t] || 0) + 1;
      if (lists[t]) {
        const s = String((r.t[t] && r.t[t].src) || "") || "(none)";
        lists[t].n++;
        lists[t].by_source[s] = (lists[t].by_source[s] || 0) + 1;
      }
    }
  }
  const now = Date.now();
  for (const k of await listKeys(env, "unsx:")) {
    const m = /^unsx:(reports|cot|exports):(reader|cleanup):(\d+):/.exec(k);
    if (!m) continue;
    const age = now - Number(m[3]), o = lists[m[1]].unsubs, pre = m[2] === "cleanup" ? "cleanup_" : "";
    if (age <= 864e5) o[pre + "h24"]++;
    if (age <= 7 * 864e5) o[pre + "d7"]++;
  }
  return { notice: keys.length, notices: by, lists, gauge };
}

// v5.68: unique addresses across every list, for the one "on our lists" figure. Counts only.
// The Daily (sub:), hail alerts (alert:) and notice topics (note:) hold only addresses that are on the
// list; a watch (watch:, ewatch:, pwatch:) also holds addresses still waiting to confirm (pend only), so
// a watch address counts only when its record has a confirmed entry in w.
const PEOPLE_ON = ["sub:", "alert:", "note:"];
const PEOPLE_WATCH = ["watch:", "ewatch:", "pwatch:"];
async function peopleCount(env) {
  const seen = new Set();
  const add = (k, pre) => { const e = k.slice(pre.length).trim().toLowerCase(); if (e.includes("@")) seen.add(e); };
  for (const pre of PEOPLE_ON) for (const k of await listKeys(env, pre)) add(k, pre);
  for (const pre of PEOPLE_WATCH) {
    for (const k of await listKeys(env, pre)) {
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (r && r.w && typeof r.w === "object" && Object.keys(r.w).length) add(k, pre);
    }
  }
  return seen.size;
}

async function formCounts(env) {
  const out = {};
  for (const kind of Object.keys(FORM_KINDS)) out[kind] = (await listKeys(env, "form:" + kind + ":")).length;
  return out;
}

// ---------- v5.76: bids a farmer reports (components/bid-report.js on the town pages) ----------
// POST /form {kind: "bid-report", ...} is kept apart from the other forms: under bidr:<ms>:<rand>, never form:, so
// the form digest never mails one and /form-list never lists one. Nothing shows until the owner approves it on the
// desk (desk/bid-reports.html, Bearer routes below). A report expires BR_LIVE_DAYS after the day the bid was offered
// (the builder, scripts/bid_reports.py, enforces the same rule). No name; an email, if one is sent, is dropped
// before anything is stored. The ZIP is kept for the owner's desk only, never on the live list.
const BR_KIND = "bid-report";
// [lowest cash $/bu, highest cash $/bu, lowest basis cents, highest basis cents, futures months]
const BR_COMMODITY = {
  corn: [1.5, 12, -250, 150, [3, 5, 7, 9, 12]],
  soybeans: [4, 30, -300, 200, [1, 3, 5, 7, 8, 9, 11]],
  wheat: [2, 20, -300, 300, [3, 5, 7, 9, 12]],
  sorghum: [1, 12, -300, 150, [3, 5, 7, 9, 12]],
  oats: [1, 10, -300, 300, [3, 5, 7, 9, 12]],
};
const BR_LIVE_DAYS = 3;            // shown on the day offered and the 2 days after; gone on the third
const BR_BACK_DAYS = 2;            // the day offered: today or up to 2 days back (Central time)
const BR_ELEV_DAY_MAX = 5;         // reports for one elevator in one Central day, from everyone together
const BR_KEEP_S = 2 * 24 * 3600;   // a pending or approved record is dropped this long after it expires; a reject deletes it
const BR_PENDING_MAX = 200;        // reports waiting for the desk, from everyone together; new ones are refused above it
const BR_LIST_PAGES = 5;           // list pages one read may walk (1,000 keys each): the desk GET stays far under 1,000 KV operations
const BR_GET_MAX = 20;             // records without key metadata read one by one, at most this many per read
const BR_KEY_RE = /^bidr:\d{10,16}:[0-9a-f]{8}$/;
// The worker cannot see the elevator directory, so an id only has to have the directory's exact shape; the pending
// cap and the per-elevator limit bound what made-up ids can do. The builder drops any id not in the directory.
const BR_ELEV_ID_RE = /^e[0-9a-z]{9}$/;                    // a directory elevId (scripts/fetch_bids.py)
const BR_DIR_ID_RE = /^(?:reg:[A-Z]{2}\|[A-Za-z0-9]{1,64}\|[A-Za-z0-9]{0,64}|known:\d{1,8}|known:[^|<>"`\\]{1,80}\|[^|<>"`\\]{1,80}\|[^|<>"`\\]{1,60}\|[A-Z]{2})$/;
const BR_DIR_ID_MAX = 120;                                 // the longest dir_id in the directory is 85 characters
const BR_DELIVERY_AHEAD = 12, BR_CONTRACT_AHEAD = 24;      // months ahead a delivery month or a futures month may be

function brCtDay(ms) {
  const p = new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : new Date(ms).toISOString().slice(0, 10);
}
function brAddDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function brRealDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
// shown while today (Central) is before the day offered plus BR_LIVE_DAYS
function brExpires(offered) { return brAddDays(offered, BR_LIVE_DAYS); }
function brExpired(offered, today) { return !brRealDay(String(offered || "")) || today >= brExpires(offered); }
function brMonthIdx(ym) { return +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1); }

function brClean(b, nowMs) {
  const one = v => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  const out = {};
  const elev = one(b.elevator);
  if (!elev) return { error: "elevator is required" };
  if (!BR_ELEV_ID_RE.test(elev) && !(elev.length <= BR_DIR_ID_MAX && BR_DIR_ID_RE.test(elev))) return { error: "invalid elevator" };
  out.elev = elev;
  const com = one(b.commodity).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(BR_COMMODITY, com)) return { error: "invalid commodity" };
  out.commodity = com;
  const [cLo, cHi, bLo, bHi, months] = BR_COMMODITY[com];
  const today = brCtDay(nowMs), thisMonth = brMonthIdx(today.slice(0, 7));
  const cashS = one(b.cash).replace(/^\$\s*/, ""), basisS = one(b.basis).replace(/−/g, "-").replace(/\s*(c|¢|cents?)$/i, "");
  const contract = one(b.contract);
  if (!cashS && !basisS) return { error: "a cash price or a basis is required" };
  if (cashS) {
    if (!/^\d{1,2}(\.\d{1,4})?$/.test(cashS)) return { error: "invalid cash" };
    const v = Math.round(Number(cashS) * 10000) / 10000;
    if (!(v >= cLo && v <= cHi)) return { error: "cash out of range" };
    out.cash = v;
  }
  if (basisS) {
    if (!/^[+-]?\d{1,3}$/.test(basisS)) return { error: "invalid basis" };
    const v = Number(basisS);
    if (!(v >= bLo && v <= bHi)) return { error: "basis out of range" };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(contract)) return { error: "a basis needs its futures month" };
    const ci = brMonthIdx(contract);
    if (!months.includes(+contract.slice(5, 7)) || ci < thisMonth || ci > thisMonth + BR_CONTRACT_AHEAD)
      return { error: "invalid futures month" };
    out.basis = v === 0 ? 0 : v;
    out.contract = contract;
  } else if (contract) {
    return { error: "a futures month needs a basis" };
  }
  const del = one(b.delivery).toLowerCase();
  if (del === "now") out.delivery = "now";
  else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(del) && brMonthIdx(del) >= thisMonth && brMonthIdx(del) <= thisMonth + BR_DELIVERY_AHEAD) out.delivery = del;
  else return { error: "invalid delivery" };
  const off = one(b.offered);
  if (!brRealDay(off) || off > today || off < brAddDays(today, -BR_BACK_DAYS)) return { error: "invalid offered day" };
  out.offered = off;
  const zip = one(b.zip);
  if (zip) {
    if (!/^\d{5}$/.test(zip)) return { error: "invalid zip" };
    out.zip = zip;
  }
  // b.email and every other field are dropped here: never stored.
  return { rec: out };
}

async function brElevDayOk(env, elev, nowMs) {
  const day = brCtDay(nowMs).replace(/-/g, "");
  const prefix = "bidrq:" + day + ":" + (await hmac16("bidr-elev|" + elev, env.UNSUB_SECRET)) + ":";
  const page = await env.SUBS.list({ prefix, limit: 100 });
  if (page.keys.length >= BR_ELEV_DAY_MAX) return false;
  const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
  await env.SUBS.put(prefix + nowMs + rnd, "1", { expirationTtl: 2 * 24 * 3600 });
  return true;
}

// Every field a desk or live row needs rides in the key's metadata, so one list() serves both views with no get.
// Short names keep it far under the 1,024-byte metadata limit (the longest id is 120 characters).
function brMeta(r) {
  const m = { s: r.status, e: r.elev, c: r.commodity, d: r.delivery, o: r.offered, t: r.ts };
  if (typeof r.cash === "number") m.ca = r.cash;
  if (typeof r.basis === "number") { m.b = r.basis; m.k = r.contract; }
  if (r.zip) m.z = r.zip;
  if (r.n) m.n = 1;
  if (r.decided_at) m.x = r.decided_at;
  return m;
}
function brFromMeta(m) {
  if (!m || typeof m !== "object" || typeof m.s !== "string") return null;
  const r = { kind: BR_KIND, ts: m.t, status: m.s, elev: m.e, commodity: m.c, delivery: m.d, offered: m.o };
  if (typeof m.ca === "number") r.cash = m.ca;
  if (typeof m.b === "number") { r.basis = m.b; r.contract = m.k; }
  if (m.z) r.zip = m.z;
  if (m.n) r.n = 1;
  if (m.x) r.decided_at = m.x;
  return r;
}
// the record lives until its expiry day plus BR_KEEP_S (never less than two minutes ahead, as KV needs)
function brExpiration(r, nowMs) {
  const end = brRealDay(String(r.offered || "")) ? Date.parse(brExpires(r.offered) + "T12:00:00Z") / 1000 + BR_KEEP_S : 0;
  return Math.max(Math.floor(nowMs / 1000) + 120, Math.floor(end));
}
async function brPut(env, key, r, nowMs) {
  await env.SUBS.put(key, JSON.stringify(r), { expiration: brExpiration(r, nowMs), metadata: brMeta(r) });
}
// One list() page per 1,000 records, at most BR_LIST_PAGES pages, and at most BR_GET_MAX gets for a record that
// has no metadata: one read stays under 1,000 KV operations however many records there are.
async function brAll(env) {
  const out = [];
  let cursor, pages = 0, gets = 0;
  do {
    const page = await env.SUBS.list({ prefix: "bidr:", cursor });
    pages++;
    for (const k of page.keys) {
      if (!BR_KEY_RE.test(k.name)) continue;
      let r = brFromMeta(k.metadata);
      if (!r && gets < BR_GET_MAX) {
        gets++;
        try { r = JSON.parse(await env.SUBS.get(k.name)); } catch (e) { r = null; }
      }
      if (r && typeof r === "object") { r.key = k.name; out.push(r); }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor && pages < BR_LIST_PAGES);
  out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return out;
}
async function brPendingCount(env, nowMs) {
  const today = brCtDay(nowMs);
  return (await brAll(env)).filter(r => r.status === "pending" && !brExpired(r.offered, today)).length;
}
// the public fields of an approved, unexpired report: what the builder may print, nothing more
function brLiveRow(r) {
  const o = { id: String(r.key || "").slice(-8), status: r.status, elev: r.elev, commodity: r.commodity, delivery: r.delivery,
    offered: r.offered, expires: brExpires(r.offered) };
  if (typeof r.cash === "number") o.cash = r.cash;
  if (typeof r.basis === "number") { o.basis = r.basis; o.contract = r.contract; }
  return o;
}
async function brCounts(env, nowMs) {
  const today = brCtDay(nowMs), c = { pending: 0, live: 0, new_24h: 0 };
  for (const r of await brAll(env)) {
    const exp = brExpired(r.offered, today);
    if (r.status === "pending" && !exp) c.pending++;
    if (r.status === "approved" && !exp) c.live++;
    if ((r.ts || 0) >= nowMs - 864e5) c.new_24h++;
  }
  return c;
}

// ---------- v5.79: a sale barn adds its own details (components/barn-listing.js on the barn pages) ----------
// Stored like every form (form:barn-listing:..., FORM_KINDS above), so the form digest mails the owner; a status field
// (pending, approved) decides what the barn page may show. Nothing shows until the owner approves it on the desk
// (desk/barn-listings.html). The email is for the owner only: never on the live list.
const BL_KIND = "barn-listing";
const BL_PREFIX = "form:" + BL_KIND + ":";
// a barn's id on the site (scripts/cattle_auction_sources.json): lowercase letters, digits and inner dashes, 48 at most
// (v5.80: the state may sit in the middle, bowling-green-ky-united). The same rule is in components/barn-listing.js and
// scripts/barn_listings.py; test/barn-listing-worker.test.mjs holds the three equal.
const BL_BARN_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const BL_BARN_DAY_MAX = 3;     // posts for one barn in one Central day, from everyone together
const BL_PENDING_MAX = 100;    // listings waiting for the desk, from everyone together; new ones are refused above it
const BL_PENDING_TTL_S = 30 * 24 * 3600;   // v5.80: a pending listing is dropped after 30 days; an approved one is kept
const BL_GET_MAX = 20;         // records without key metadata read one by one when counting, at most this many
// v5.80: every barn with a page on the site, id to page. Written by `python3 scripts/barn_listings.py worker-ids --write`;
// test/barn-listing-worker.test.mjs fails when it drifts from the page builder's barns.
// BL_BARNS start
const BL_BARNS = {
  "aberdeen-sd": "/cattle-auction/south-dakota/hub-city-livestock-auction-aberdeen",
  "ada-ok": "/cattle-auction/oklahoma/southern-oklahoma-livestock-ada",
  "albany-ky": "/cattle-auction/kentucky/blue-grass-stockyards-albany",
  "amarillo-tx": "/cattle-auction/texas/amarillo-livestock-auction",
  "apache-ok": "/cattle-auction/oklahoma/apache-livestock-auction",
  "arab-al": "/cattle-auction/alabama/arab-livestock-market",
  "arcadia-fl": "/cattle-auction/florida/arcadia-stockyard",
  "ash-flat-ar": "/cattle-auction/arkansas/ash-flat-livestock",
  "ashburn-ga": "/cattle-auction/georgia/turner-county-stockyard-ashburn",
  "ashville-al": "/cattle-auction/alabama/ashville-stockyard",
  "athens-ga": "/cattle-auction/georgia/northeast-georgia-livestock-athens",
  "athens-tn": "/cattle-auction/tennessee/athens-livestock-market",
  "bassett-ne": "/cattle-auction/nebraska/bassett-livestock-auction",
  "bath-ny": "/cattle-auction/ny/empire-livestock-bath",
  "beaver-ok": "/cattle-auction/oklahoma/beaver-livestock-auction",
  "belen-nm": "/cattle-auction/new-mexico/cattlemens-livestock-belen",
  "billings-blc-mt": "/cattle-auction/montana/billings-livestock-commission",
  "billings-mt": "/cattle-auction/montana/public-auction-yards-billings",
  "blackstone-va": "/cattle-auction/virginia/southside-livestock-blackstone",
  "bloomfield-ia": "/cattle-auction/iowa/bloomfield-livestock-market",
  "bowling-green-ky-cattlemans": "/cattle-auction/kentucky/cattlemans-livestock-bowling-green",
  "bowling-green-ky-united": "/cattle-auction/kentucky/united-producers-inc-bowling-green",
  "bowling-green-mo": "/cattle-auction/missouri/eastern-mo-commission-company-bowling-green",
  "brookhaven-ms": "/cattle-auction/mississippi/lincoln-county-livestock-brookhaven",
  "brundidge-al": "/cattle-auction/alabama/south-alabama-stockyards-brundidge",
  "brush-co": "/cattle-auction/colorado/livestock-exchange-brush",
  "buckhannon-wv": "/cattle-auction/west-virginia/buckhannon-stockyards",
  "burwell-ne": "/cattle-auction/nebraska/burwell-livestock-market",
  "butler-mo": "/cattle-auction/missouri/mo-kan-livestock-market-butler",
  "calhoun-ga": "/cattle-auction/georgia/calhoun-stockyard",
  "cambridge-ny": "/cattle-auction/ny/cambridge-livestock",
  "campbellsville-ky": "/cattle-auction/kentucky/blue-grass-stockyards-campbellsville",
  "canandaigua-ny": "/cattle-auction/ny/canandaigua-stockyards",
  "canton-nc": "/cattle-auction/north-carolina/wnc-regional-livestock-center-canton",
  "carnesville-ga": "/cattle-auction/georgia/franklin-county-livestock-carnesville",
  "carrollton-ga": "/cattle-auction/georgia/carroll-county-livestock-carrollton",
  "carthage-tn": "/cattle-auction/tennessee/smith-county-commission-carthage",
  "cedar-city-ut": "/cattle-auction/utah/cedar-livestock-cedar-city",
  "centerville-ia": "/cattle-auction/iowa/appanoose-county-livestock-centerville",
  "chadbourn-nc": "/cattle-auction/north-carolina/southeastern-auction-co-chadbourn",
  "clarinda-ia": "/cattle-auction/iowa/clarinda-livestock-auction",
  "clovis-nm": "/cattle-auction/new-mexico/clovis-livestock",
  "columbia-tn": "/cattle-auction/tennessee/columbia-livestock-center-upi",
  "como-ms": "/cattle-auction/mississippi/lipscomb-brothers-livestock-como",
  "congerville-il": "/cattle-auction/illinois/reel-livestock-congerville",
  "cord-ar": "/cattle-auction/arkansas/cattlemens-livestock-exchange-cord",
  "crawford-ne": "/cattle-auction/nebraska/crawford-livestock-market",
  "creston-ia": "/cattle-auction/iowa/creston-livestock-auction",
  "crossville-tn": "/cattle-auction/tennessee/crossville-stockyard",
  "cuba-mo": "/cattle-auction/missouri/interstate-regional-stockyards-cuba",
  "cullman-al": "/cattle-auction/alabama/cullman-stockyard",
  "culpeper-va": "/cattle-auction/virginia/culpeper",
  "dalhart-tx": "/cattle-auction/texas/cattlemens-livestock-dalhart",
  "darlington-sc": "/cattle-auction/south-carolina/low-country-livestock-exchange-darlington",
  "denison-ia": "/cattle-auction/iowa/denison-livestock-auction",
  "dickinson-nd": "/cattle-auction/north-dakota/stockmens-livestock-exchange-dickinson",
  "dickson-tn": "/cattle-auction/tennessee/dickson-regional-livestock-center",
  "dodge-city-ks": "/cattle-auction/kansas/winter-livestock-dodge-city",
  "donalsonville-ga": "/cattle-auction/georgia/seminole-livestock-exchange-donalsonville",
  "dothan-al": "/cattle-auction/alabama/dothan-livestock",
  "dublin-va": "/cattle-auction/virginia/pulaski-livestock-dublin",
  "dunlap-ia": "/cattle-auction/iowa/dunlap-livestock-auction",
  "eastanollee-ga": "/cattle-auction/georgia/eastanollee-livestock",
  "eighty-four-pa": "/cattle-auction/pennsylvania/84-livestock-auction-eighty-four",
  "el-reno-ok": "/cattle-auction/oklahoma/okc-west-livestock-auction-el-reno",
  "ericson-ne": "/cattle-auction/nebraska/ericson-livestock-market",
  "exeter-mo": "/cattle-auction/missouri/four-state-stockyards-exeter",
  "fairview-il": "/cattle-auction/illinois/fairview-livestock",
  "farmington-mo": "/cattle-auction/missouri/farmington-regional-stockyards",
  "fayetteville-tn": "/cattle-auction/tennessee/united-producers-fayetteville",
  "fitzgerald-ga": "/cattle-auction/georgia/south-central-livestock-fitzgerald",
  "flemingsburg-ky": "/cattle-auction/kentucky/farmers-stockyards-flemingsburg",
  "florence-al": "/cattle-auction/alabama/tennessee-valley-livestock-florence",
  "forest-ms": "/cattle-auction/mississippi/tadlock-stockyard-forest",
  "fort-pierre-sd": "/cattle-auction/south-dakota/fort-pierre-livestock-auction",
  "frisco-city-al": "/cattle-auction/alabama/frisco-city-stockyard",
  "front-royal-va": "/cattle-auction/virginia/virginia-livestock-front-royal",
  "giddings-tx": "/cattle-auction/texas/giddings-livestock-commission",
  "glasgow-ky": "/cattle-auction/kentucky/farmers-regional-livestock-market-glasgow",
  "glenwood-ar": "/cattle-auction/arkansas/mcgrew-livestock-auction-glenwood",
  "gordon-ne": "/cattle-auction/nebraska/gordon-livestock-market",
  "green-city-mo": "/cattle-auction/missouri/green-city-livestock-auction",
  "green-forest-ar": "/cattle-auction/arkansas/green-forest-stockyards",
  "greencastle-pa": "/cattle-auction/pennsylvania/greencastle-livestock-market",
  "greeneville-vs-tn": "/cattle-auction/tennessee/volunteer-stockyards-greeneville",
  "greensboro-ga": "/cattle-auction/georgia/duvall-livestock-greensboro",
  "greenville-il": "/cattle-auction/illinois/greenville-livestock-auction",
  "grenada-ms": "/cattle-auction/mississippi/glenwild-stockyard-grenada",
  "guthrie-ky": "/cattle-auction/kentucky/ky-tn-livestock-market-guthrie",
  "hagerstown-md": "/cattle-auction/md/four-states-livestock-sales-hagerstown",
  "harned-ky": "/cattle-auction/kentucky/united-producers-inc-harned",
  "harrisonburg-svl-va": "/cattle-auction/virginia/shenandoah-valley-livestock-harrisonburg",
  "harrisonburg-va": "/cattle-auction/virginia/rockingham-livestock-harrisonburg",
  "hattiesburg-ms": "/cattle-auction/mississippi/southeast-mississippi-livestock-hattiesburg",
  "hawkinsville-ga": "/cattle-auction/georgia/pulaski-county-stockyard-hawkinsville",
  "heber-springs-ar": "/cattle-auction/arkansas/cleburne-county-livestock-heber-springs",
  "herreid-sd": "/cattle-auction/south-dakota/herreid-livestock-market",
  "hope-ar": "/cattle-auction/arkansas/hope-livestock",
  "hopkinsville-ky": "/cattle-auction/kentucky/christian-co-livestock-hopkinsville",
  "houston-ms": "/cattle-auction/mississippi/peoples-livestock-auction-houston",
  "humeston-ia": "/cattle-auction/iowa/central-plains-stockyards-humeston",
  "huntingdon-tn": "/cattle-auction/tennessee/dickson-regional-livestock-west-huntingdon",
  "imperial-ne": "/cattle-auction/nebraska/imperial-livestock-market",
  "jackson-ga": "/cattle-auction/georgia/jackson-regional-stockyards",
  "jackson-mo": "/cattle-auction/missouri/semo-livestock-sales-jackson",
  "joplin-mo": "/cattle-auction/missouri/joplin-regional-stockyards-carthage",
  "kearney-ne": "/cattle-auction/nebraska/huss-livestock-market-kearney",
  "kilpatrick-al": "/cattle-auction/alabama/sand-mountain-stockyards-kilpatrick",
  "kingdom-city-mo": "/cattle-auction/missouri/callaway-livestock-center-kingdom-city",
  "kingsville-mo": "/cattle-auction/missouri/kingsville-livestock-auction",
  "knoxville-ia": "/cattle-auction/iowa/knoxville-regional-livestock",
  "knoxville-tn": "/cattle-auction/tennessee/knoxville-livestock-auction-center",
  "kosciusko-ms": "/cattle-auction/mississippi/johnson-stockyard-kosciusko",
  "la-junta-co": "/cattle-auction/colorado/winter-livestock-la-junta",
  "la-junta-lc-co": "/cattle-auction/colorado/la-junta-livestock-commission",
  "lafayette-tn": "/cattle-auction/tennessee/browning-livestock-market-lafayette",
  "lake-city-fl": "/cattle-auction/florida/columbia-livestock-auction-lake-city",
  "lakeland-fl": "/cattle-auction/florida/cattlemens-livestock-auction-lakeland",
  "lamoni-ia": "/cattle-auction/iowa/lamoni-livestock-auction-market",
  "laurens-sc": "/cattle-auction/south-carolina/laurens-livestock-exchange",
  "ledbetter-ky": "/cattle-auction/kentucky/livingston-co-livestock-market-ledbetter",
  "letohatchee-al": "/cattle-auction/alabama/mid-state-stockyards-letohatchee",
  "lexington-ky": "/cattle-auction/kentucky/blue-grass-stockyards-lexington",
  "lexington-ne": "/cattle-auction/nebraska/lexington-livestock-market",
  "lineville-al": "/cattle-auction/alabama/clay-county-livestock-auction-lineville",
  "logansport-in": "/cattle-auction/indiana/stoney-pike-livestock-logansport",
  "lucedale-ms": "/cattle-auction/mississippi/lucedale-livestock-producers",
  "macon-mo": "/cattle-auction/missouri/lolli-brothers-livestock-market-macon",
  "macon-ms": "/cattle-auction/mississippi/macon-stockyard",
  "madison-fl": "/cattle-auction/florida/townsend-livestock-auction-madison",
  "mandan-nd": "/cattle-auction/north-dakota/kist-livestock-auction-mandan",
  "marlington-wv": "/cattle-auction/west-virginia/pocahontas-producers-co-op-association-marlington",
  "marshall-va": "/cattle-auction/virginia/fauquier-livestock-exchange-marshall",
  "mcalester-ok": "/cattle-auction/oklahoma/mcalester-union-stockyards",
  "mccook-ne": "/cattle-auction/nebraska/tri-state-livestock-auction-mccook",
  "mcminnville-tn": "/cattle-auction/tennessee/warren-county-livestock-mcminnville",
  "meridian-ms": "/cattle-auction/mississippi/meridian-stock-yards",
  "middleburg-pa": "/cattle-auction/pennsylvania/middleburg-livestock-auction",
  "miles-city-mt": "/cattle-auction/montana/miles-city-livestock-commission",
  "mitchell-sd": "/cattle-auction/south-dakota/mitchell-livestock",
  "mobridge-sd": "/cattle-auction/south-dakota/mobridge-livestock-exchange",
  "moneta-va": "/cattle-auction/virginia/springlake-stockyard-moneta",
  "monroe-ut": "/cattle-auction/utah/r-livestock-connection-monroe",
  "monterey-va": "/cattle-auction/virginia/monterey-stockyard",
  "moorefield-wv": "/cattle-auction/west-virginia/south-branch-valley-livestock-exchange-moorefield",
  "moulton-al": "/cattle-auction/alabama/valley-livestock-moulton",
  "moultrie-ga": "/cattle-auction/georgia/moultrie-livestock",
  "mount-sterling-ky": "/cattle-auction/kentucky/bluegrass-stockyard-mt-sterling",
  "napoleon-nd": "/cattle-auction/north-dakota/napoleon-livestock",
  "new-brockton-al": "/cattle-auction/alabama/coffee-county-stockyards-new-brockton",
  "new-cambria-mo": "/cattle-auction/missouri/new-cambria-livestock-market",
  "new-holland-pa": "/cattle-auction/pennsylvania/new-holland-sale-stable",
  "north-platte-ne": "/cattle-auction/nebraska/north-platte-stockyards",
  "north-wilkesboro-nc": "/cattle-auction/north-carolina/wilkes-livestock-exchange-north-wilkesboro",
  "norwood-nc": "/cattle-auction/north-carolina/stanly-county-livestock-market-norwood",
  "oak-park-ga": "/cattle-auction/georgia/southern-livestock-oak-park",
  "ogallala-ne": "/cattle-auction/nebraska/ogallala-livestock-auction-market",
  "okc-ok": "/cattle-auction/oklahoma/oklahoma-national-stockyards-oklahoma-city",
  "okeechobee-fl": "/cattle-auction/florida/okeechobee-livestock-market",
  "opp-al": "/cattle-auction/alabama/opp-livestock",
  "orangeburg-sc": "/cattle-auction/south-carolina/orangeburg-stockyards",
  "osceola-mo": "/cattle-auction/missouri/wheeler-livestock-auction-osceola",
  "owensboro-ky": "/cattle-auction/kentucky/kentuckiana-livestock-market-owensboro",
  "owenton-ky": "/cattle-auction/kentucky/united-producers-inc-owenton",
  "ozark-ar": "/cattle-auction/arkansas/i-40-livestock-ozark",
  "palmyra-mo": "/cattle-auction/missouri/f-and-t-livestock-market-palmyra",
  "paradise-pa": "/cattle-auction/pennsylvania/vintage-sale-stables-paradise",
  "paris-ky": "/cattle-auction/kentucky/paris-stockyards",
  "philadelphia-ms": "/cattle-auction/mississippi/east-mississippi-livestock-company-philadelphia",
  "philip-sd": "/cattle-auction/south-dakota/philip-livestock-auction",
  "phillipsburg-mo": "/cattle-auction/missouri/mid-missouri-stockyards-phillipsburg",
  "pratt-ks": "/cattle-auction/kansas/winter-livestock-pratt",
  "pulaski-tn": "/cattle-auction/tennessee/pulaski-stockyard",
  "radiant-va": "/cattle-auction/virginia/radiant-livestock",
  "ratcliff-ar": "/cattle-auction/arkansas/county-line-sale-ratcliff",
  "richmond-ky": "/cattle-auction/kentucky/blue-grass-stockyards-richmond",
  "ripley-wv": "/cattle-auction/west-virginia/jackson-county-regional-ripley",
  "riverton-wy": "/cattle-auction/wyoming/winter-livestock-auction-riverton",
  "roanoke-al": "/cattle-auction/alabama/roanoke-stockyards",
  "roanoke-va": "/cattle-auction/virginia/roanoke-hollins",
  "rockville-in": "/cattle-auction/indiana/indianapolis-stockyards-rockville",
  "roswell-nm": "/cattle-auction/new-mexico/roswell-livestock",
  "russell-ia": "/cattle-auction/iowa/russell-livestock-market",
  "russell-springs-ky": "/cattle-auction/kentucky/russell-co-stockyard-russell-springs",
  "russellville-al": "/cattle-auction/alabama/northwest-alabama-livestock-russellville",
  "rustburg-va": "/cattle-auction/virginia/lynchburg-livestock-rustburg",
  "salina-ks": "/cattle-auction/kansas/farmers-and-ranchers-livestock-salina",
  "salina-ut": "/cattle-auction/utah/producers-livestock-auction-salina",
  "saluda-sc": "/cattle-auction/south-carolina/saluda-stockyards",
  "saluda-sle-sc": "/cattle-auction/south-carolina/saluda-livestock-exchange",
  "san-angelo-tx": "/cattle-auction/texas/producers-livestock-auction-san-angelo",
  "savannah-tn": "/cattle-auction/tennessee/hardin-county-stockyard-savannah",
  "searcy-ar": "/cattle-auction/arkansas/arkansas-cattle-auction-searcy",
  "shelby-nc": "/cattle-auction/north-carolina/cleveland-county-agriculture-and-livestock-exchange-shelby",
  "sheldon-ia": "/cattle-auction/iowa/sheldon-livestock",
  "shipshewana-in": "/cattle-auction/indiana/shipshewana-livestock-auction",
  "sigourney-ia": "/cattle-auction/iowa/keoco-auction-company-sigourney",
  "siler-city-nc": "/cattle-auction/north-carolina/carolina-stockyards-siler-city",
  "siloam-springs-ar": "/cattle-auction/arkansas/benton-county-sale-barn-siloam-springs",
  "smithfield-nc": "/cattle-auction/north-carolina/powell-livestock-company-smithfield",
  "smiths-grove-ky": "/cattle-auction/kentucky/farmers-regional-livestock-auction-of-glasgow-smiths-grove",
  "somerset-ky": "/cattle-auction/kentucky/lake-cumberland-livestock-somerset",
  "springfield-ky": "/cattle-auction/kentucky/washington-co-cattle-sale-springfield",
  "springfield-mo": "/cattle-auction/missouri/springfield-livestock-marketing-center",
  "springville-in": "/cattle-auction/indiana/springville-feeder-cattle-auction",
  "st-onge-sd": "/cattle-auction/south-dakota/st-onge-livestock-auction",
  "stanford-ky": "/cattle-auction/kentucky/blue-grass-south-stockyards-stanford",
  "sterling-co": "/cattle-auction/colorado/sterling-livestock-commission",
  "sweetwater-tn": "/cattle-auction/tennessee/east-tennessee-livestock-center-sweetwater",
  "tama-ia": "/cattle-auction/iowa/tama-livestock-auction",
  "terra-alta-wv": "/cattle-auction/west-virginia/preston-farmers-market-terra-alta",
  "thomaston-ga": "/cattle-auction/georgia/upson-county-livestock-thomaston",
  "thomasville-ga": "/cattle-auction/georgia/thomasville-stockyard",
  "tina-mo": "/cattle-auction/missouri/tina-livestock-market",
  "topeka-in": "/cattle-auction/indiana/topeka-livestock-auction",
  "toppenish-wa": "/cattle-auction/washington/toppenish-livestock-auction",
  "torrington-wy": "/cattle-auction/wyoming/torrington-livestock",
  "trenton-tn": "/cattle-auction/tennessee/trenton-regional-stockyards",
  "tulia-tx": "/cattle-auction/texas/tulia-livestock-auction",
  "tulsa-ok": "/cattle-auction/oklahoma/tulsa-stockyards",
  "turnersburg-nc": "/cattle-auction/north-carolina/harward-brothers-livestock-market-turnersburg",
  "tylertown-ms": "/cattle-auction/mississippi/livestock-producers-sale-barn-tylertown",
  "uniontown-al": "/cattle-auction/alabama/alabama-livestock-auction-uniontown",
  "unionville-mo": "/cattle-auction/missouri/unionville-livestock-market",
  "unionville-tn": "/cattle-auction/tennessee/mid-south-regional-livestock-center-unionville",
  "upton-ky": "/cattle-auction/kentucky/mid-kentucky-livestock-market-upton",
  "valentine-ne": "/cattle-auction/nebraska/valentine-livestock-auction",
  "vienna-mo": "/cattle-auction/missouri/south-central-regional-stockyards-vienna",
  "vincennes-in": "/cattle-auction/indiana/united-producers-vincennes",
  "walnut-il": "/cattle-auction/illinois/walnut-livestock-auction",
  "washington-ga": "/cattle-auction/georgia/wilkes-county-stockyard-washington",
  "west-plains-mo": "/cattle-auction/missouri/ozarks-regional-stockyards-west-plains",
  "west-point-ms": "/cattle-auction/mississippi/cattlemens-stockyard-west-point",
  "west-point-ne": "/cattle-auction/nebraska/west-point-livestock-auction",
  "weston-wv": "/cattle-auction/west-virginia/weston-livestock-marketing",
  "wildorado-tx": "/cattle-auction/texas/lonestar-stockyards-wildorado",
  "williamston-sc": "/cattle-auction/south-carolina/upstate-livestock-exchange-williamston",
  "winchester-va": "/cattle-auction/virginia/farmers-livestock-exchange-winchester",
  "windsor-mo": "/cattle-auction/missouri/windsor-livestock-auction",
  "winona-ms": "/cattle-auction/mississippi/winona-stockyard",
  "woodward-ok": "/cattle-auction/oklahoma/woodward-livestock-auction",
  "worthing-sd": "/cattle-auction/south-dakota/sioux-falls-regional-livestock-worthing",
  "worthington-in": "/cattle-auction/indiana/white-river-valley-feeder-auction-association-worthington",
  "wytheville-va": "/cattle-auction/virginia/appalachian-regional-livestock-wytheville",
};
// BL_BARNS end

function blMeta(r) { return { s: r.status === "approved" ? "approved" : "pending", b: String(r.barn || "") }; }
function blPutOpts(r) {
  const meta = { metadata: blMeta(r) };
  if (r.status === "approved") return meta;   // kept with no expiry while it shows
  const exp = Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor((r.ts || Date.now()) / 1000) + BL_PENDING_TTL_S);
  return Object.assign(meta, { expiration: exp });
}
async function blPut(env, key, r) { await env.SUBS.put(key, JSON.stringify(r), blPutOpts(r)); }
// {key, status, barn} for every stored listing from list() pages and their metadata; a record with no metadata (none
// are written without it since v5.80) is read, at most BL_GET_MAX of them, and an unread one counts as pending.
async function blKeys(env) {
  const out = [];
  let cursor, gets = 0;
  do {
    const page = await env.SUBS.list({ prefix: BL_PREFIX, cursor });
    for (const k of page.keys) {
      if (!FORM_KEY_RE.test(k.name)) continue;
      const m = k.metadata;
      if (m && typeof m === "object" && typeof m.s === "string") { out.push({ key: k.name, status: m.s === "approved" ? "approved" : "pending", barn: String(m.b || "") }); continue; }
      let r = null;
      if (gets < BL_GET_MAX) { gets++; try { r = JSON.parse(await env.SUBS.get(k.name)); } catch (e) { r = null; } }
      out.push({ key: k.name, status: r && r.status === "approved" ? "approved" : "pending", barn: String((r && r.barn) || "") });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}
// every stored listing in full, newest first. An approved one that cannot be read throws (the live list then answers
// 503 and the job keeps its committed file), never a silent drop; a pending one that cannot be read is left out.
async function blAll(env) {
  const out = [];
  for (const k of await blKeys(env)) {
    let r = null, failed = false;
    try { r = JSON.parse(await env.SUBS.get(k.key)); } catch (e) { failed = true; }
    if (!r || typeof r !== "object" || Array.isArray(r)) {
      if (k.status === "approved" && (failed || r !== null)) throw new Error("an approved barn listing could not be read");
      continue;   // gone between the list and the get
    }
    r.key = k.key;
    if (r.status !== "approved") r.status = "pending";
    r.known = typeof own(BL_BARNS, r.barn) === "string";
    r.barn_page = r.known ? BL_BARNS[r.barn] : "";
    out.push(r);
  }
  out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return out;
}
async function blBarnDayOk(env, barn, nowMs) {
  const day = brCtDay(nowMs).replace(/-/g, "");
  const prefix = "blrq:" + day + ":" + (await hmac16("barnl|" + barn, env.UNSUB_SECRET)) + ":";
  const page = await env.SUBS.list({ prefix, limit: 100 });
  if (page.keys.length >= BL_BARN_DAY_MAX) return false;
  const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
  await env.SUBS.put(prefix + nowMs + rnd, "1", { expirationTtl: 2 * 24 * 3600 });
  return true;
}
// the public fields of an approved listing: what the barn page may print, nothing more (never the email or the page)
function blLiveRow(r) {
  const o = { id: String(r.key || "").slice(-8), barn: r.barn, added: brCtDay(r.ts || 0) };
  for (const f of ["sale", "phone", "website", "notes"]) if (typeof r[f] === "string" && r[f]) o[f] = r[f];
  return o;
}
async function blCounts(env) {
  const c = { pending: 0, live: 0 };
  for (const k of await blKeys(env)) c[k.status === "approved" ? "live" : "pending"]++;
  return c;
}

// ---------- v5.36: Rain Print order records ----------
// rpo:<ts>:<rand> = one press of Pay on /rain-print (POST /rp-order), kept
// RPO_TTL_S. rpo-serial = {last}: the last print serial handed out (no expiry).
const RPO_TTL_S = 120 * 24 * 3600;
const RPO_MAX_BYTES = 4 * 1024;
const RPO_KEY_RE = /^rpo:\d{10,16}:[0-9a-f]{8}$/;
const RPO_PRINTS = ["print12x18", "framed12x18"];
const RPO_URL_RE = /^https:\/\/agsist\.com\/rain-print\?[A-Za-z0-9%+._~=&-]+$/;
// The ref Stripe gets (components/rain-print.js checkoutRef): a design code,
// GIFT-<code>, RPS-<short id> or GIFT-RPS-<short id>, 200 characters at most.
// v5.47: or RPH-<10> / GIFT-RPH-<10>, a hash of a long design's code made by
// the page when no short link could be had (the worker out); the design
// itself came by the press record or the backup form.
const RPO_RPH_RE = /^(GIFT-)?RPH-[0-9A-HJKMNP-TV-Z]{10}$/;
function rpoRefOk(ref) {
  if (typeof ref !== "string" || !ref || ref.length > 200) return false;
  if (/^(GIFT-)?RPS-[0-9A-HJKMNP-TV-Z]{5,8}$/.test(ref) || RPO_RPH_RE.test(ref)) return true;
  return rpsCodeOk(ref.replace(/^GIFT-/, ""));
}
function rpoClean(b) {
  if (!rpoRefOk(b.ref)) return { error: "invalid ref" };
  if (!RP_CHOICES.includes(b.product)) return { error: "invalid product" };
  const url = String(b.design_url == null ? "" : b.design_url);
  if (url.length > 2000 || !RPO_URL_RE.test(url)) return { error: "invalid design_url" };
  const price = typeof b.price === "number" && Number.isFinite(b.price) && b.price >= 0 && b.price <= 10000 ? Math.round(b.price * 100) / 100 : null;
  const year = Number.isInteger(b.year) && b.year >= 1850 && b.year <= 2100 ? b.year : null;
  // the design in words only; anything else the body carries is dropped
  return { rec: {
    ref: b.ref, product: b.product, price, design_url: url,
    place: oneLine(b.place, 80), year, style: b.style === "r1" || b.style === "r2" ? b.style : "",
    name: oneLine(b.name, 60), markers: oneLine(b.markers, 400), dedication: oneLine(b.dedication, 160), gift: b.gift === true,
    // v5.63: oak or black on a framed order; no key at all otherwise
    ...(b.product === "framed12x18" && RP_FRAMES.includes(b.frame_color) ? { frame_color: b.frame_color } : {}),
  } };
}
/* v5.63: a framed order's frame color for the list. Every framed print sold
   before Nov 4 was black, and a page without the choice still says black, so
   a record without one reads "black"; one made from Stripe alone after that
   (no press came) is not known, "" (the owner asks the buyer). null: not framed. */
const RPO_FRAME_SINCE_MS = Date.UTC(2026, 10, 4);
function rpoFrame(r) {
  if (!r || r.product !== "framed12x18") return null;
  if (RP_FRAMES.includes(r.frame_color)) return r.frame_color;
  return r.from_stripe && (r.ts || 0) >= RPO_FRAME_SINCE_MS ? "" : "black";
}
/* v5.81: WHAT A PAID SESSION IS, from what Stripe says about it (never from a missing design). The one place this is
   decided; the webhook and the poll both ask it. "" = a Rain Print order (the old path, with its "ask the buyer"
   alert when no design came); "support" = a Support AGSIST payment (data/support.json links): never an order. */
const RPO_SUP_THANKS_RE = /^https:\/\/agsist\.com\/about\?(?:[^#]*&)?support=thanks(?:[&#]|$)/;
const RPO_SUP_SINCE_MS = Date.UTC(2026, 11, 8);   // the poll makes support records for sessions from here on only
function rpoKindOf(x, supLinks) {
  if (!x || typeof x !== "object") return "";
  const ref = typeof x.client_reference_id === "string" ? x.client_reference_id : "";
  if (ref && rpoRefOk(ref)) return "";   // a Rain Print design ref is always an order
  if (x.mode === "subscription") return "support";   // no Rain Print is sold as a subscription
  if (typeof x.success_url === "string" && RPO_SUP_THANKS_RE.test(x.success_url)) return "support";
  // a session made from a Payment Link carries its plink_ id (success_url can be null there): one of the Support links
  if (supLinks && typeof x.payment_link === "string" && supLinks.has(x.payment_link)) return "support";
  return "";
}
/* v5.81: the Support Payment Links (data/support.json links; test/rp-support-alert.test.mjs holds this list equal to
   that file). Stripe names a session's link by its plink_ id, not its url, so the ids are read from Stripe with
   STRIPE_READ_KEY (GET /v1/payment_links, each link's url matched to these) and kept in KV (rpo-sup-links, 6 hours;
   asked again after 10 minutes when a session names a link the kept list does not have). A read that fails keeps
   what was kept; with nothing kept the link check finds nothing (subscription mode and the thank-you page still do). */
const RPO_SUP_LINK_URLS = [
  "https://buy.stripe.com/7sY6oH2hx4DzeQH54W1wY0a", "https://buy.stripe.com/aFa8wP1dt2vr6kbdBs1wY0b",
  "https://buy.stripe.com/aFa4gz3lBgmh6kb1SK1wY0c", "https://buy.stripe.com/8x2aEXg8n0nj5g7fJA1wY0d",
];
const RPO_SUP_LINKS_KEY = "rpo-sup-links", RPO_SUP_LINKS_FRESH_MS = 6 * 3600e3, RPO_SUP_LINKS_RETRY_MS = 600e3;
async function rpoSupLinks(env, want) {
  let kept = null;
  try { kept = JSON.parse(await env.SUBS.get(RPO_SUP_LINKS_KEY)); } catch (e) { kept = null; }
  const ids = new Set(kept && Array.isArray(kept.ids) ? kept.ids.filter(v => typeof v === "string") : []);
  const age = kept && Number.isFinite(kept.at) ? Date.now() - kept.at : Infinity;
  const unknown = (want || []).some(v => typeof v === "string" && v && !ids.has(v));
  if (age < RPO_SUP_LINKS_FRESH_MS && !(unknown && age >= RPO_SUP_LINKS_RETRY_MS)) return ids;
  if (typeof env.STRIPE_READ_KEY !== "string" || !env.STRIPE_READ_KEY) return ids;
  try {
    const found = new Set();
    let after = "";
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({ limit: "100" });
      if (after) q.set("starting_after", after);
      const r = await fetch("https://api.stripe.com/v1/payment_links?" + q, { headers: { Authorization: "Bearer " + env.STRIPE_READ_KEY } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      const got = Array.isArray(d && d.data) ? d.data.filter(x => x && typeof x === "object") : [];
      for (const l of got) if (typeof l.id === "string" && /^plink_[A-Za-z0-9]{1,100}$/.test(l.id) && RPO_SUP_LINK_URLS.includes(l.url)) found.add(l.id);
      if (!d.has_more || !got.length) break;
      after = String(got[got.length - 1].id || "");
    }
    await env.SUBS.put(RPO_SUP_LINKS_KEY, JSON.stringify({ ids: [...found], at: Date.now() }), { expirationTtl: 7 * 86400 });
    return found;
  } catch (e) { return ids; }
}
// the plink_ ids worth asking about: sessions with a link and no other answer yet (no design ref, not support already)
const rpoSupAsk = (xs) => xs.filter(x => x && !rpoKindOf(x) && typeof x.payment_link === "string" && x.payment_link
  && !(typeof x.client_reference_id === "string" && rpoRefOk(x.client_reference_id))).map(x => x.payment_link);
const rpoMode = (x) => x && x.mode === "subscription" ? "subscription" : "payment";
const rpoCur = (x) => x && typeof x.currency === "string" && /^[a-z]{3}$/.test(x.currency) ? x.currency : "usd";
// v5.81: a support session's billing interval from its line items ("year", "month", "week", "day"), "once" for a
// one-time payment, "" when it cannot be read. Only the price's interval is read.
async function rpoInterval(env, s) {
  if (s.mode !== "subscription") return "once";
  if (typeof env.STRIPE_READ_KEY !== "string" || !env.STRIPE_READ_KEY || !/^cs_[A-Za-z0-9_]{1,250}$/.test(s.id)) return "";
  try {
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(s.id) + "/line_items?limit=5",
      { headers: { Authorization: "Bearer " + env.STRIPE_READ_KEY } });
    if (!r.ok) return "";
    const d = await r.json();
    const it = (Array.isArray(d && d.data) ? d.data : []).map(l => l && l.price && l.price.recurring && l.price.recurring.interval)
      .find(v => ["year", "month", "week", "day"].includes(v));
    return it || "";
  } catch (e) { return ""; }
}
// v5.81: the record kept for a support session (rpo:<created ms>:<8 hex of SHA-256 of the session id>, like
// rpoFromSession, so the webhook, a retry and the poll write the same one). Nothing about the buyer.
async function rpoSupportRec(env, s) {
  const base = await rpoFromSession(Object.assign({}, s, { ref: "" }));
  return { key: base.key, ts: base.ts, kind: s.kind, ref: "", product: "", price: s.sub / 100, design_url: "",
    currency: s.currency || "usd", interval: await rpoInterval(env, s), from_stripe: true };
}
// Completed Checkout Sessions since sinceSec, from Stripe with a read-only key.
// Only the id, client_reference_id, payment status, amounts and time are kept:
// never customer_details or anything else about the buyer.
async function rpoSessions(env, sinceSec) {
  const out = [];
  let after = "";
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({ limit: "100", status: "complete", "created[gte]": String(sinceSec) });
    if (after) q.set("starting_after", after);
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions?" + q, { headers: { Authorization: "Bearer " + env.STRIPE_READ_KEY } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    const got = Array.isArray(d && d.data) ? d.data.filter(x => x && typeof x === "object") : [];
    for (const x of got) out.push({ id: String(x.id || ""), ref: typeof x.client_reference_id === "string" ? x.client_reference_id : "",
      paid: x.payment_status === "paid", total: Number(x.amount_total) || 0, sub: Number(x.amount_subtotal) || Number(x.amount_total) || 0,
      created: Number(x.created) || 0, kind: rpoKindOf(x), mode: rpoMode(x), currency: rpoCur(x),
      k: { client_reference_id: x.client_reference_id, mode: x.mode, success_url: x.success_url, payment_link: x.payment_link } });
    if (!d.has_more || !got.length) break;
    after = String(got[got.length - 1].id || "");
  }
  return out;
}
// The press a paid session belongs to: the latest unpaid press of the same ref
// made before the session (two minutes' slack), the same product's price first.
function rpoMatch(recs, s) {
  const c = recs.filter(r => !r.paid && r.ref === s.ref && (r.ts || 0) <= s.created * 1000 + 120e3);
  if (!c.length) return null;
  const same = c.filter(r => typeof r.price === "number" && Math.round(r.price * 100) === s.sub);
  return (same.length ? same : c).sort((a, b) => (b.ts || 0) - (a.ts || 0))[0];
}
function rpoPaid(s, via) {
  return { amount: s.total / 100, subtotal: s.sub / 100, at: new Date(s.created * 1000).toISOString(), session: s.id, via };
}
async function rpoPut(env, k, r) {
  const exp = Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor((r.ts || Date.now()) / 1000) + RPO_TTL_S);
  await env.SUBS.put(k, JSON.stringify(r), { expiration: exp });
}
// No counter stored yet: last = 1. No. 0001 is already the owner's wife's print (Oct 17), so the first paid print is No. 0002.
const RPO_SERIAL_START_LAST = 1;
async function rpoSerialLast(env) {
  try { const v = JSON.parse(await env.SUBS.get("rpo-serial")); return v && Number.isInteger(v.last) && v.last >= 0 ? v.last : RPO_SERIAL_START_LAST; }
  catch (e) { return RPO_SERIAL_START_LAST; }
}
// v5.37: the proof email's Approve link carries k (the record key) and t, an HMAC
// of the key with UNSUB_SECRET under its own label. Nothing about the buyer.
function rpoApproveToken(env, k) { return hmac16("rp-approve|" + k, env.UNSUB_SECRET); }
// Business days (Mon to Fri) from an ISO time to now; holidays are not counted out here.
function rpoBizDaysSince(iso, nowMs) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return 0;
  let n = 0;
  for (let d = new Date(t); ; ) {
    d = new Date(d.getTime() + 86400e3);
    if (d.getTime() > nowMs) break;
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}
const RPO_APPROVE_WAIT_BIZ = 3;
function rpoFulfill(r, serial) {
  if (!r.design_url) return "";
  const fc = rpoFrame(r);
  return r.design_url + "&maker=1" + (fc ? "&frame=" + fc : "") + (RPO_PRINTS.includes(r.product) && serial ? "&serial=" + serial : "");
}
// The records of the last `days` days, newest first, each paid or pay pressed.
// A session is matched to the latest unpaid press of the same ref made before
// it (the same product's price first). The match and a print's serial are
// written into the record, so they stay once the session is past the window.
async function rpoList(env, days) {
  const now = Date.now(), since = now - days * 86400e3;
  // v5.47: every record is read (the serials and the sessions already paid are checked across all of them); the window is for the answer
  const all = [];
  for (const k of await listKeys(env, "rpo:")) {
    if (!RPO_KEY_RE.test(k)) continue;
    let r = null;
    try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
    if (r && typeof r === "object") { r.key = k; all.push(r); }
  }
  all.sort((a, b) => (a.ts || 0) - (b.ts || 0) || (a.key < b.key ? -1 : 1));
  let recs = all.filter(r => (r.ts || 0) >= since);
  let stripe = "no key", sessions = null;
  if (typeof env.STRIPE_READ_KEY === "string" && env.STRIPE_READ_KEY) {
    try {
      // v5.47: at least the whole window, so a payment made while the worker was out (no press on record) is found too
      const oldest = Math.min(recs.length ? recs[0].ts : now, since);
      sessions = await rpoSessions(env, Math.floor(oldest / 1000) - 60);
      stripe = "ok";
      // v5.81: a session from a Support Payment Link (success_url null there) is support too
      const ask = rpoSupAsk(sessions.filter(s => s.paid).map(s => s.k));
      if (ask.length) {
        const links = await rpoSupLinks(env, ask);
        for (const s of sessions) if (!s.kind) s.kind = rpoKindOf(s.k, links);
      }
    } catch (e) { stripe = "could not be read (" + (e && e.message || "error") + ")"; sessions = null; }
  }
  const changed = new Set();
  if (sessions) {
    /* v5.81: a record kept as an order for a session Stripe shows as support (the webhook before v5.81) becomes a
       support record; its alerted mark stays, so no second alert. It never held a serial (no Rain Print price). */
    const kindOf = new Map(sessions.filter(x => x.kind).map(x => [x.id, x]));
    for (const r of all) {
      const s = r.paid && r.paid.session && kindOf.get(r.paid.session);
      if (!s || r.kind === s.kind) continue;
      r.kind = s.kind; r.serial = null; r.product = ""; r.design_url = ""; r.no_press = false;
      r.currency = s.currency || "usd"; r.interval = r.interval || await rpoInterval(env, s);
      changed.add(r);
    }
    const used = new Set(all.filter(r => r.paid && r.paid.session).map(r => r.paid.session));
    // v5.81: a support session not on record yet (the webhook missed it), from Dec 8 on: its own record, never an order
    for (const s of sessions.filter(x => x.paid && x.kind && !used.has(x.id) && x.created * 1000 >= RPO_SUP_SINCE_MS)) {
      const rec = await rpoSupportRec(env, s);
      if (all.some(r => r.key === rec.key)) continue;
      rec.paid = rpoPaid(s, "poll");
      all.push(rec); if (rec.ts >= since) recs.push(rec);
      used.add(s.id); changed.add(rec);
    }
    for (const s of sessions.filter(x => x.paid && x.ref && !x.kind && !used.has(x.id)).sort((a, b) => a.created - b.created)) {
      let hit = rpoMatch(recs, s);
      /* v5.47: paid in Stripe with a design ref and no press on record (the
         press post never came: the worker was out, Oct 21): the record is
         made from Stripe's own, as the webhook does, under the same key. */
      if (!hit && rpoRefOk(s.ref)) {
        hit = await rpoFromSession(s);
        if (all.some(r => r.key === hit.key)) continue;
        all.push(hit); recs.push(hit);
      }
      if (!hit) continue;
      hit.paid = rpoPaid(s, "poll");
      used.add(s.id);
      changed.add(hit);
    }
  }
  // v5.47: one record per paid session (two deliveries at once could each keep one): a record with a press first, then the oldest key
  const bySession = new Map();
  for (const r of all) {
    const sid = r.paid && r.paid.session;
    if (!sid) continue;
    const o = bySession.get(sid);
    if (!o || (o.no_press && !r.no_press)) bySession.set(sid, r);
  }
  const dup = (r) => !!(r.paid && r.paid.session && bySession.get(r.paid.session) !== r);
  /* v5.47: SERIALS ARE UNIQUE. KV has no atomic add, so two webhooks at once
     (a burst of orders) can each read the same counter. This pass, which is
     what the owner's alert, the email job and the Today page all read, is the one
     place serials are settled: across every record, in the order paid, a
     serial already held by an earlier one is taken off the later one, and
     every paid print without one gets the next after the highest in use (or
     the counter, whichever is higher). Two passes that see the same records
     settle them the same way. */
  const prints = all.filter(r => r.paid && !r.kind && RPO_PRINTS.includes(r.product) && !dup(r))
    .sort((a, b) => (Date.parse(a.paid.at) || 0) - (Date.parse(b.paid.at) || 0) || (a.key < b.key ? -1 : 1));
  const held = new Set();
  let top = 0;
  for (const r of prints) {
    if (!r.serial) continue;
    if (held.has(r.serial)) { r.serial = null; changed.add(r); continue; }
    held.add(r.serial); top = Math.max(top, r.serial);
  }
  const counter = await rpoSerialLast(env);
  let last = Math.max(counter, top);
  for (const r of prints) {
    if (!r.serial) { r.serial = ++last; changed.add(r); }
  }
  // the records hold the serials; a counter write KV refuses (just written by a webhook) is caught up on the next pass
  if (last !== counter) { try { await env.SUBS.put("rpo-serial", JSON.stringify({ last })); } catch (e) { /* next pass */ } }
  for (const r of changed) { const k = r.key; delete r.key; await rpoPut(env, k, r); r.key = k; }
  recs = recs.filter(r => !dup(r)).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  // v5.81: support payments are answered on their own (the owner's "New supporter" alert), never as orders
  const supporters = recs.filter(r => r.kind && r.paid).map(r => ({ key: r.key, kind: r.kind, at: new Date(r.ts).toISOString(),
    amount: r.paid.amount, currency: r.currency || "usd", interval: r.interval || "", paid: r.paid, alerted: r.alerted || null })).reverse();
  recs = recs.filter(r => !r.kind);
  // Without Stripe, a print's suggested serial: the next free ones, in the order pressed.
  let next = last;
  const toks = {};
  for (const r of recs) if (r.paid) toks[r.key] = await rpoApproveToken(env, r.key);
  const out = recs.map(r => {
    const serialNext = !r.serial && !sessions && RPO_PRINTS.includes(r.product) ? ++next : null;
    return {
      key: r.key, ts: r.ts, at: new Date(r.ts).toISOString(), ref: r.ref, product: r.product, price: r.price,
      design_url: r.design_url, place: r.place, year: r.year, style: r.style, name: r.name, markers: r.markers,
      dedication: r.dedication, gift: !!r.gift, frame_color: rpoFrame(r), status: r.paid ? "paid" : "pay pressed", paid: r.paid || null, mailed: r.mailed || null, alerted: r.alerted || null, no_press: !!r.no_press,
      approved: r.approved || null, approved_alerted: r.approved_alerted || null, approve_t: toks[r.key] || null,
      dispatch: r.dispatch || null,   // v5.66: the last start of the email job for this order {at, job}
      guarded: r.guarded || null,     // v5.66: the hourly guard acted on it once (POST /rp-order/guarded)
      delivered: r.delivered || null,   // v5.38: the digital files went out (rp_buyer_email.py)
      // v5.40: the gift card issued for this order (never the code here) and the buyer's card email
      gift_card: r.gift_card ? { no: r.gift_card.no, last4: r.gift_card.last4, at: r.gift_card.at } : null, gift_mailed: r.gift_mailed || null,
      shipped: r.shipped || null,         // v5.85: {at, carrier, tracking}, marked on the desk (POST /desk/rp-shipped)
      ship_mailed: r.ship_mailed || null, // v5.85: the buyer's "on its way" email went (POST /rp-order/ship-mailed)
      // the proof went out 3 business days ago and no answer: the owner's Today page flags it (never approved for the buyer)
      approval_overdue: !!(r.paid && r.mailed && !r.approved && rpoBizDaysSince(r.mailed.at, now) >= RPO_APPROVE_WAIT_BIZ),
      serial: r.serial || null, serial_next: serialNext, fulfill_url: rpoFulfill(r, r.serial || serialNext),
    };
  }).reverse();
  return { stripe, serial_last: last, orders: out, supporters };
}

// ---------- v5.36: the Stripe webhook ----------
// POST /rp-order/stripe, from Stripe only: the Stripe-Signature header is
// checked against STRIPE_WEBHOOK_SECRET (HMAC SHA-256 of "<t>.<body>", any v1,
// t within RPO_WH_TOLERANCE_S of now). A paid checkout.session.completed or a
// checkout.session.async_payment_succeeded marks its press paid (rpoMatch, as
// the poll does), hands a print its serial, and starts the email job once.
// Idempotent by session id (rpo-ev:<session>). Nothing about the buyer is
// stored: the event's customer_details is never read.
const RPO_WH_TOLERANCE_S = 300;
const RPO_WH_MAX_BYTES = 64 * 1024;
const RPO_PRODUCT_BY_CENTS = { 1900: "digital", 4500: "print12x18", 8900: "framed12x18" };
async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
// -> "" when the header is good, else why not
async function stripeSigProblem(header, raw, secret, nowS) {
  const parts = String(header || "").split(",").map(x => x.trim().split("="));
  const t = Number((parts.find(p => p[0] === "t") || [])[1]);
  const v1 = parts.filter(p => p[0] === "v1" && p[1]).map(p => p[1]);
  if (!Number.isInteger(t) || !v1.length) return "no signature";
  if (Math.abs(nowS - t) > RPO_WH_TOLERANCE_S) return "stale";
  const want = await hmacHex(secret, t + "." + raw);
  return v1.some(v => safeEq(v, want)) ? "" : "bad signature";
}
// ---------- v5.67: THE REPORT-DAY RESULT ----------
// One record per kind: rlive:live (what the pages and the email read) and
// rlive:test (the rehearsal). The shape is fixed and every string is plain text;
// scripts/report_live.py validate() holds the same rules.
const RLIVE_MAX_BYTES = 12000;
const RLIVE_SKEW_S = 300;
const RLIVE_SAFE = /^[A-Za-z0-9 .,\/()%+:&'$-]*$/;
const RLIVE_KEY = /^[a-z0-9_]{1,40}$/;
const RLIVE_TOP = ["v", "test", "complete", "release", "report", "generated", "counts", "big", "rows", "balance"];
const RLIVE_ROW = ["key", "label", "unit", "actual", "expected", "low", "high", "usda_current", "surprise", "gap_pct", "context"];
const RLIVE_BAL = ["crop", "my", "prev_month", "stocks", "stocks_prev", "price", "price_prev"];
const RLIVE_GRADES = ["bullish", "bearish", "in line", ""];
const rliveKeys = (o, want) => o && typeof o === "object" && !Array.isArray(o)
  && Object.keys(o).length === want.length && want.every((k) => Object.prototype.hasOwnProperty.call(o, k));
const rliveNum = (v) => v === null || (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e9);
const rliveText = (v, n) => typeof v === "string" && v.length <= n && RLIVE_SAFE.test(v);
// -> "" when the record is one this route keeps, else why not
function rliveProblem(p, nowMs) {
  if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).some((k) => !RLIVE_TOP.includes(k))) return "shape";
  if (p.v !== 1 || typeof p.test !== "boolean" || typeof p.complete !== "boolean") return "version";
  if (typeof p.release !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.release)) return "release";
  const rel = Date.parse(p.release + "T00:00:00Z");
  if (!Number.isFinite(rel)) return "release";
  const today = Date.parse(new Date(nowMs).toISOString().slice(0, 10) + "T00:00:00Z");
  const days = Math.round((rel - today) / 864e5);
  if (p.test ? (days < -400 || days > 1) : Math.abs(days) > 1) return "release";
  if (!rliveText(p.report, 60) || p.report.length < 3) return "report";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(p.generated))) return "generated";
  const c = p.counts;
  if (!rliveKeys(c, ["metrics", "in_line", "ungraded"]) || !Object.values(c).every((n) => Number.isInteger(n) && n >= 0 && n <= 60)) return "counts";
  if (!Array.isArray(p.rows) || !Array.isArray(p.balance) || p.rows.length > 40 || p.balance.length > 3 || !(p.rows.length || p.balance.length)) return "rows";
  for (const r of p.rows) {
    if (!rliveKeys(r, RLIVE_ROW) || typeof r.key !== "string" || !RLIVE_KEY.test(r.key)) return "row";
    if (!rliveText(r.label, 80) || !rliveText(r.unit, 16) || !rliveText(r.context, 80)) return "row text";
    if (!RLIVE_GRADES.includes(r.surprise)) return "row grade";
    if (!["actual", "expected", "low", "high", "usda_current", "gap_pct"].every((k) => rliveNum(r[k])) || r.actual === null) return "row number";
  }
  if (p.big !== null && !p.rows.some((r) => r.key === p.big)) return "big";
  for (const b of p.balance) {
    if (!rliveKeys(b, RLIVE_BAL) || !["corn", "soybeans", "wheat"].includes(b.crop)) return "balance";
    if (!/^(\d{4}\/\d{2})?$/.test(String(b.my)) || !/^([A-Z][a-z]{2})?$/.test(String(b.prev_month))) return "balance";
    if (!["stocks", "stocks_prev", "price", "price_prev"].every((k) => rliveNum(b[k]))) return "balance";
  }
  return "";
}
async function rlivePost(env, req) {
  const h = { "Cache-Control": "no-store" };
  if (typeof env.UNSUB_SECRET !== "string" || !env.UNSUB_SECRET) return json({ ok: false, error: "temporarily unavailable" }, 503, h);
  const raw = await req.text();
  if (raw.length > RLIVE_MAX_BYTES) return json({ ok: false, error: "too big" }, 413, h);
  const ts = Number(req.headers.get("X-Report-Ts"));
  const sig = String(req.headers.get("X-Report-Sig") || "");
  const nowMs = Date.now();
  if (!Number.isInteger(ts) || Math.abs(nowMs / 1000 - ts) > RLIVE_SKEW_S || !/^[0-9a-f]{64}$/.test(sig)) return json({ ok: false }, 403, h);
  const key = await hmacHex(env.UNSUB_SECRET, "report-live|v1");
  if (!safeEq(sig, await hmacHex(key, ts + "." + raw))) return json({ ok: false }, 403, h);
  let p;
  try { p = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "bad json" }, 400, h); }
  const why = rliveProblem(p, nowMs);
  if (why) return json({ ok: false, error: why }, 400, h);
  const k = p.test ? "rlive:test" : "rlive:live";
  const old = await env.SUBS.get(k, "json").catch(() => null);
  if (old && !p.test && typeof old.release === "string" && old.release > p.release) return json({ ok: false, error: "older" }, 409, h);
  if (old && old.release === p.release) {
    if (String(old.generated) > p.generated) return json({ ok: false, error: "older" }, 409, h);
    if (old.complete === true && !p.complete) return json({ ok: false, error: "partial" }, 409, h);   // complete stays complete
    // a copy with fewer figures replaces the kept one only when it is newer and complete
    const fewer = Array.isArray(old.rows) && p.rows.length < old.rows.length;
    if (fewer && !(p.complete && String(old.generated) < p.generated)) return json({ ok: false, error: "fewer" }, 409, h);
  }
  const rec = Object.assign({}, p, { received: new Date(nowMs).toISOString().slice(0, 19) + "Z" });
  await env.SUBS.put(k, JSON.stringify(rec), { expirationTtl: (p.test ? 14 : 60) * 86400 });
  return json({ ok: true, release: p.release, rows: p.rows.length }, 200, h);
}
async function rliveGet(env, url, req) {
  const test = url.searchParams.get("test") === "1";
  const live = await env.SUBS.get(test ? "rlive:test" : "rlive:live", { type: "json", cacheTtl: 30 }).catch(() => null);
  return json({ ok: true, live: live || null }, 200, Object.assign({ "Cache-Control": "public, max-age=10" }, cors(req)));
}
// ---------- v5.82: INSTANT RELEASE ALERTS (web push) ----------
// The job's line, kept per kind and pushed to the browsers that asked. scripts/send_flash.py holds the same
// rules for what it sends (test/flash-alert.test.mjs runs both).
const FLASH_PAGES = { wasde: "/usda-calendar", cot: "/cot", "crop-progress": "/conditions", "export-sales": "/markets" };
const FLASH_TEXT_MAX = 220, FLASH_TITLE_MAX = 60, FLASH_SKEW_S = 300, FLASH_BATCH = 40, FLASH_KEEP_S = 3 * 86400;
const FLASH_SAFE = /^[A-Za-z0-9 .,\/()%+:;&'$-]*$/;
const FLASH_TOP = ["v", "kind", "day", "title", "text", "url"];
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
const PUSH_ENDPOINT_MAX = 600;
// today's date in Eastern time, the calendar USDA and CFTC release by (and the day scripts/send_flash.py writes)
function flashTodayEt(nowMs) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}
function flashDayOk(day, nowMs) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day + "T00:00:00Z"))) return false;
  return day === flashTodayEt(nowMs);   // the release day in Eastern time only: never yesterday, whatever the UTC date
}
// -> "" when the line is one this route keeps, else why not
function flashProblem(p, nowMs) {
  if (!p || typeof p !== "object" || Array.isArray(p) || Object.keys(p).length !== FLASH_TOP.length
    || !FLASH_TOP.every((k) => Object.prototype.hasOwnProperty.call(p, k))) return "shape";
  if (p.v !== 1) return "version";
  if (!FLASH_KINDS.includes(p.kind)) return "kind";
  if (!flashDayOk(p.day, nowMs)) return "day";
  if (typeof p.title !== "string" || p.title.length < 3 || p.title.length > FLASH_TITLE_MAX || !FLASH_SAFE.test(p.title)) return "title";
  if (typeof p.text !== "string" || p.text.length < 10 || p.text.length > FLASH_TEXT_MAX || !FLASH_SAFE.test(p.text)) return "text";
  if (p.url !== FLASH_PAGES[p.kind]) return "url";
  return "";
}
async function flashAuth(env, req) {
  if (typeof env.UNSUB_SECRET !== "string" || !env.UNSUB_SECRET) return { status: 503 };
  const raw = await req.text();
  if (raw.length > 2000) return { status: 413 };
  const ts = Number(req.headers.get("X-Flash-Ts"));
  const sig = String(req.headers.get("X-Flash-Sig") || "");
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > FLASH_SKEW_S || !/^[0-9a-f]{64}$/.test(sig)) return { status: 403 };
  const key = await hmacHex(env.UNSUB_SECRET, "flash|v1");
  if (!safeEq(sig, await hmacHex(key, ts + "." + raw))) return { status: 403 };
  try { return { body: JSON.parse(raw) }; } catch (e) { return { status: 400 }; }
}
function b64uBytes(s) {
  const t = String(s || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function bytesB64u(b) {
  let s = "";
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function vapidReady(env) {
  return typeof env.VAPID_PUBLIC_KEY === "string" && env.VAPID_PUBLIC_KEY.trim().length >= 80
    && typeof env.VAPID_PRIVATE_KEY === "string" && env.VAPID_PRIVATE_KEY.trim().length >= 40;
}
let VAPID_MEMO = null;   // {pub, key, jwts: {aud: {t, exp}}} per isolate
async function vapidKey(env) {
  const pubS = env.VAPID_PUBLIC_KEY.trim();
  if (VAPID_MEMO && VAPID_MEMO.pub === pubS) return VAPID_MEMO;
  const pub = b64uBytes(pubS);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY is not an uncompressed P-256 point");
  const jwk = { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY.trim(), x: bytesB64u(pub.slice(1, 33)), y: bytesB64u(pub.slice(33)), ext: true };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  VAPID_MEMO = { pub: pubS, key, jwts: {} };
  return VAPID_MEMO;
}
// RFC 8292: a JWT (ES256) for the push service's origin, 12 hours, subject our own site (no address)
async function vapidJwt(env, aud, nowS) {
  const m = await vapidKey(env);
  const hit = m.jwts[aud];
  if (hit && hit.exp - nowS > 3600) return hit.t;
  const exp = nowS + 12 * 3600;
  const enc = (o) => bytesB64u(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp, sub: "https://agsist.com" });
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, m.key, new TextEncoder().encode(head));
  const t = head + "." + bytesB64u(sig);
  m.jwts[aud] = { t, exp };
  return t;
}
function pushEndpointOk(e) {
  if (typeof e !== "string" || e.length > PUSH_ENDPOINT_MAX) return false;
  let u;
  try { u = new URL(e); } catch (x) { return false; }
  return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((re) => re.test(u.hostname));
}
async function pushId(endpoint) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return [...h.slice(0, 16)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
async function pushRec(env, k, meta) {
  if (meta && typeof meta.e === "string" && Array.isArray(meta.t)) return meta;
  try { const r = JSON.parse(await env.SUBS.get(k)); return r && typeof r.e === "string" && Array.isArray(r.t) ? r : null; } catch (e) { return null; }
}
// one batch of the browsers that asked for `kind`: an empty push each; 404/410 deletes that browser
async function flashFanout(env, kind, cursor) {
  const page = await env.SUBS.list(Object.assign({ prefix: "push:", limit: FLASH_BATCH }, cursor ? { cursor } : {}));
  const out = { sent: 0, gone: 0, failed: 0 };
  const nowS = Math.floor(Date.now() / 1000);
  for (const k of page.keys) {
    const r = await pushRec(env, k.name, k.metadata);
    if (!r || !r.t.includes(kind) || !pushEndpointOk(r.e)) continue;
    let st = 0;
    try {
      const u = new URL(r.e);
      const res = await fetch(r.e, { method: "POST", headers: {
        Authorization: "vapid t=" + await vapidJwt(env, u.origin, nowS) + ", k=" + env.VAPID_PUBLIC_KEY.trim(),
        TTL: "3600", Urgency: "high", Topic: ("flash-" + kind).slice(0, 32), "Content-Length": "0" } });
      st = res.status;
    } catch (e) { st = 0; }
    if (st >= 200 && st < 300) out.sent++;
    else if (st === 404 || st === 410) { out.gone++; await env.SUBS.delete(k.name); }
    else out.failed++;
  }
  out.more = !page.list_complete && !!page.cursor;
  out.cursor = out.more ? page.cursor : "";
  return out;
}
async function flashPost(env, req) {
  const h = { "Cache-Control": "no-store" };
  const a = await flashAuth(env, req);
  if (a.status) return json({ ok: false }, a.status, h);
  const p = a.body, nowMs = Date.now();
  const why = flashProblem(p, nowMs);
  if (why) return json({ ok: false, error: why }, 400, h);
  const sentKey = "flash:sent:" + p.kind + ":" + p.day;
  if (await env.SUBS.get(sentKey)) return json({ ok: true, dup: true, sent: 0, more: false }, 200, h);   // never twice
  const rec = Object.assign({}, p, { at: new Date(nowMs).toISOString().slice(0, 19) + "Z" });
  await env.SUBS.put(sentKey, rec.at, { expirationTtl: FLASH_KEEP_S });
  await env.SUBS.put("flash:last:" + p.kind, JSON.stringify(rec), { expirationTtl: FLASH_KEEP_S });
  if (!vapidReady(env)) return json({ ok: true, dup: false, push: "off", sent: 0, more: false }, 200, h);
  let f;
  try { f = await flashFanout(env, p.kind, ""); } catch (e) { return json({ ok: true, dup: false, push: "error", sent: 0, more: false }, 200, h); }
  return json(Object.assign({ ok: true, dup: false, push: "on" }, f), 200, h);
}
async function flashMore(env, req) {
  const h = { "Cache-Control": "no-store" };
  const a = await flashAuth(env, req);
  if (a.status) return json({ ok: false }, a.status, h);
  const p = a.body;
  if (!p || p.v !== 1 || !FLASH_KINDS.includes(p.kind) || !flashDayOk(p.day, Date.now())
    || typeof p.cursor !== "string" || !p.cursor || p.cursor.length > 2000) return json({ ok: false, error: "shape" }, 400, h);
  if (!(await env.SUBS.get("flash:sent:" + p.kind + ":" + p.day))) return json({ ok: false, error: "no such alert" }, 404, h);
  if (!vapidReady(env)) return json({ ok: true, push: "off", sent: 0, more: false }, 200, h);
  let f;
  try { f = await flashFanout(env, p.kind, p.cursor); } catch (e) { return json({ ok: false, error: "push error" }, 502, h); }
  return json(Object.assign({ ok: true, push: "on" }, f), 200, h);
}
async function flashLatest(env, url, req) {
  const h = Object.assign({ "Cache-Control": "no-store" }, cors(req));
  const nowMs = Date.now();
  const s = String(url.searchParams.get("s") || "");
  const all = [];
  for (const k of FLASH_KINDS) {
    const r = await env.SUBS.get("flash:last:" + k, "json").catch(() => null);
    if (r && typeof r.at === "string" && nowMs - Date.parse(r.at) <= 864e5) all.push(r);
  }
  all.sort((x, y) => (x.at < y.at ? 1 : -1));
  const pub = (r) => ({ kind: r.kind, day: r.day, title: r.title, text: r.text, url: r.url, at: r.at });
  if (!s) return json({ ok: true, flashes: all.map(pub) }, 200, h);
  if (!/^[0-9a-f]{32}$/.test(s)) return json({ ok: false }, 400, h);
  const me = await pushRec(env, "push:" + s, null);
  const pick = all.find((r) => (!me || me.t.includes(r.kind)) && nowMs - Date.parse(r.at) <= 6 * 3600e3);
  return json({ ok: true, flash: pick ? pub(pick) : null }, 200, h);
}
function pushKey(env, req) {
  const h = Object.assign({ "Cache-Control": "public, max-age=300" }, cors(req));
  if (!vapidReady(env)) return json({ ok: false, error: "alerts by phone are not set up yet" }, 503, h);
  return json({ ok: true, key: env.VAPID_PUBLIC_KEY.trim() }, 200, h);
}
async function pushBody(req) {
  try { const b = await req.json(); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; } catch (e) { return {}; }
}
async function pushSubscribe(env, req, path) {
  const c = cors(req);
  if (!vapidReady(env)) return json({ ok: false, error: "alerts by phone are not set up yet" }, 503, c);
  const b = await pushBody(req);
  const e = typeof b.endpoint === "string" ? b.endpoint : b.sub && typeof b.sub.endpoint === "string" ? b.sub.endpoint : "";
  if (!pushEndpointOk(e)) return json({ ok: false, error: "invalid endpoint" }, 400, c);
  const t = Array.isArray(b.topics) ? [...new Set(b.topics.map((x) => String(x)))] : [];
  if (!t.length || t.length > FLASH_KINDS.length || !t.every((x) => FLASH_KINDS.includes(x))) return json({ ok: false, error: "invalid topics" }, 400, c);
  const slow = await rateLimit(req, env, path);
  if (slow) return slow;
  const id = await pushId(e);
  const rec = { e, t, ts: Date.now() };
  await env.SUBS.put("push:" + id, JSON.stringify(rec), { metadata: { e, t } });
  return json({ ok: true, id, topics: t }, 200, c);
}
async function pushUnsubscribe(env, req, path) {
  const c = cors(req);
  const b = await pushBody(req);
  const e = typeof b.endpoint === "string" ? b.endpoint : "";
  if (!pushEndpointOk(e)) return json({ ok: false, error: "invalid endpoint" }, 400, c);
  const slow = await rateLimit(req, env, path);
  if (slow) return slow;
  await env.SUBS.delete("push:" + await pushId(e));
  return json({ ok: true }, 200, c);
}
async function pushCounts(env) {
  const out = { n: 0, by_kind: {} };
  for (const k of FLASH_KINDS) out.by_kind[k] = 0;
  let cursor;
  do {
    const page = await env.SUBS.list(Object.assign({ prefix: "push:", limit: 1000 }, cursor ? { cursor } : {}));
    for (const k of page.keys) {
      const r = await pushRec(env, k.name, k.metadata);
      if (!r) continue;
      out.n++;
      for (const t of r.t) if (t in out.by_kind) out.by_kind[t]++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}
/* v5.47: the record for a paid session with no press on record, from Stripe's
   own: the key comes from the session (rpo:<created ms>:<8 hex of SHA-256 of
   the session id>), so the webhook, a retry of it and the poll all write the
   same record, never two. A design code as the ref is the whole design: its
   link, place, year, style and name are read from it. RPS- opens through the
   short link; RPH- has no design here (it came to the owner by the backup form).
   Nothing about the buyer. */
async function rpoFromSession(s) {
  const ts = s.created * 1000;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.id)));
  const hex = [...h.slice(0, 4)].map(v => v.toString(16).padStart(2, "0")).join("");
  const okRef = rpoRefOk(s.ref), rph = okRef && RPO_RPH_RE.test(s.ref);
  const f = okRef && !rph && !/RPS-/.test(s.ref) ? rpgFields(s.ref) : null;
  const v2 = f && f[0] === "2";
  return { key: "rpo:" + ts + ":" + hex, ts, ref: okRef ? s.ref : "", product: RPO_PRODUCT_BY_CENTS[s.sub] || "", price: s.sub / 100,
    design_url: okRef && !rph ? "https://agsist.com/rain-print?d=" + s.ref : "",
    place: f ? oneLine(f[1], 80) : "", year: f && /^\d{4}$/.test(f[3]) ? Number(f[3]) : null,
    style: v2 && f[4] ? ("abcdefgh".indexOf(f[4][4]) >= 4 ? "r2" : "r1") : "", name: f ? oneLine(f[5], 60) : "", markers: "",
    dedication: "", gift: /^GIFT-/.test(s.ref), no_press: !f, from_stripe: true, design_by: rph ? "backup form" : "" };
}
async function rpoWebhookSession(env, x) {
  const s = { id: String(x.id || ""), ref: typeof x.client_reference_id === "string" ? x.client_reference_id : "",
    total: Number(x.amount_total) || 0, sub: Number(x.amount_subtotal) || Number(x.amount_total) || 0, created: Number(x.created) || Math.floor(Date.now() / 1000),
    kind: rpoKindOf(x), mode: rpoMode(x), currency: rpoCur(x) };
  if (!s.kind && rpoSupAsk([x]).length) s.kind = rpoKindOf(x, await rpoSupLinks(env, rpoSupAsk([x])));
  if (!/^cs_[A-Za-z0-9_]{1,250}$/.test(s.id)) return { error: "no session" };
  const evKey = "rpo-ev:" + s.id;
  if (await env.SUBS.get(evKey) !== null) return { already: true };
  const recs = [];
  for (const k of await listKeys(env, "rpo:")) {
    if (!RPO_KEY_RE.test(k)) continue;
    let r = null;
    try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
    if (r && typeof r === "object") { r.key = k; recs.push(r); }
  }
  if (recs.some(r => r.paid && r.paid.session === s.id)) { await env.SUBS.put(evKey, "1", { expirationTtl: RPO_TTL_S }); return { already: true }; }
  // paid with no press on record (a bare payment link, or the press post was lost): kept so the owner still sees it (v5.47: rpoFromSession)
  // v5.81: a support payment is its own record, never an order: no press matched, no serial (rpoKindOf)
  const hit = s.kind ? await rpoSupportRec(env, s) : rpoMatch(recs, s) || await rpoFromSession(s);
  hit.paid = rpoPaid(s, "webhook");
  /* A print's serial at once, for the alert. v5.47: the next after the
     counter or the highest on record, whichever is higher, and a counter
     write KV refuses (one write a second to a key, a burst) leaves it to
     the list pass, which settles every serial (rpoList) before the owner sees one. */
  if (!hit.kind && RPO_PRINTS.includes(hit.product) && !hit.serial) {
    const top = recs.reduce((m, r) => Math.max(m, Number.isInteger(r.serial) ? r.serial : 0), 0);
    hit.serial = Math.max(await rpoSerialLast(env), top) + 1;
    try { await env.SUBS.put("rpo-serial", JSON.stringify({ last: hit.serial })); } catch (e) { hit.serial = null; }
  }
  const k = hit.key; delete hit.key;
  await rpoPut(env, k, hit);
  await env.SUBS.put(evKey, "1", { expirationTtl: RPO_TTL_S });
  return { key: k };
}
// Starts.github/workflows/rp-buyer-email.yml (the owner's alert and the buyer email) at once.
// Needs GH_DISPATCH_TOKEN (a fine-grained token on dnilgis/agsist, Actions read and write).
// That workflow has no schedule: without a token, or when GitHub refuses it (an expired token
// answers "HTTP 401"), nothing starts the job here. v5.66: the result is kept on the order record
// (dispatch {at, job}), and the hourly rp-design-email run (scripts/rp_design_email.py) starts the
// job for a paid order still unmailed after 60 minutes, or emails the owner when it cannot.
// RP_BUYER_EMAIL_LIVE = "1" lets buyer emails go to buyers; anything else is a dry run (every
// email to the owner only).
async function rpoDispatch(env) {
  if (typeof env.GH_DISPATCH_TOKEN !== "string" || !env.GH_DISPATCH_TOKEN) return "no token";
  try {
    const r = await fetch("https://api.github.com/repos/dnilgis/agsist/actions/workflows/rp-buyer-email.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.GH_DISPATCH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "agsist-api", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { dry_run: env.RP_BUYER_EMAIL_LIVE === "1" ? "false" : "true" } }),
    });
    return r.status === 204 ? "started" : "HTTP " + r.status;
  } catch (e) { return "failed"; }
}
// v5.66: the last dispatch for this order, kept on its record (never a token or an address), so a
// failed start ("HTTP 401", "no token", "failed") shows on /rp-order/list instead of only in a 200
// answer Stripe never reads again. A write that fails leaves the order as it was.
async function rpoKeepDispatch(env, k, job) {
  try {
    const r = JSON.parse(await env.SUBS.get(k));
    if (!r) return;
    r.dispatch = { at: new Date().toISOString(), job: String(job || "failed").slice(0, 40) };
    await rpoPut(env, k, r);
  } catch (e) { /* the order stands; the hourly check still sees it unmailed */ }
}
// v5.85: the carriers the owner ships with, and the shape of each one's tracking number (after spaces and dashes go)
const RPO_CARRIERS = {
  ups: /^1Z[0-9A-Z]{16}$/,
  usps: /^(\d{20,22}|\d{26}|\d{30}|\d{34}|[A-Z]{2}\d{9}US)$/,
  fedex: /^(\d{12}|\d{15}|\d{20}|\d{22}|\d{34})$/,
};
function rpoShipCheck(carrier, tracking) {
  const c = String(carrier || "").trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(RPO_CARRIERS, c)) return { error: "carrier: ups, usps or fedex" };
  const raw = String(tracking == null ? "" : tracking);
  if (raw.length > 60) return { error: "tracking number too long" };
  const t = raw.toUpperCase().replace(/[\s-]+/g, "");
  if (!RPO_CARRIERS[c].test(t)) return { error: "not a " + { ups: "UPS", usps: "USPS", fedex: "FedEx" }[c] + " tracking number" };
  return { carrier: c, tracking: t };
}
// one row of the desk's ship list: what the owner needs to find the box, never the buyer or the words on the print
function rpoShipRow(o) {
  return { key: o.key, serial: o.serial || null, product: o.product, frame_color: o.frame_color, place: o.place || "", year: o.year || null,
    gift: !!o.gift, paid_at: (o.paid && o.paid.at) || null, approved_at: (o.approved && o.approved.at) || null,
    shipped: o.shipped || null, ship_mailed: o.ship_mailed || null, dispatch: o.dispatch || null };
}

// ---------- v5.43: Email me this design ----------
const RPR_TTL_S = 7 * 24 * 3600, RPR_MAX_PER_EMAIL = 5, RPR_MAX_BYTES = 2048;
const RPR_KEY_RE = /^rpr:[0-9a-f]{16}:[0-9a-f]{16}$/;
const RPR_STAGES = ["sent", "reminded", "done"];
async function rprKey(env, email, code) {
  return "rpr:" + await hmac16("rp-remind-who|" + email, env.UNSUB_SECRET) + ":" + await hmac16("rp-remind|" + email + "|" + code, env.UNSUB_SECRET);
}
function rprStopToken(env, key) { return hmac16("rp-remind-stop|" + key, env.UNSUB_SECRET); }
async function rprPut(env, k, r) {
  const exp = Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor((r.ts || Date.now()) / 1000) + RPR_TTL_S);
  await env.SUBS.put(k, JSON.stringify(r), { expiration: exp });
}
// Starts .github/workflows/rp-design-email.yml at once (the same token as rpoDispatch).
async function rprDispatch(env) {
  if (typeof env.GH_DISPATCH_TOKEN !== "string" || !env.GH_DISPATCH_TOKEN) return "no token";
  try {
    const r = await fetch("https://api.github.com/repos/dnilgis/agsist/actions/workflows/rp-design-email.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.GH_DISPATCH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "agsist-api", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { dry_run: env.RP_DESIGN_EMAIL_LIVE === "1" ? "false" : "true" } }),
    });
    return r.status === 204 ? "started" : "HTTP " + r.status;
  } catch (e) { return "failed"; }
}

// ---------- Watchdog (Dec 14, 2026; Sig approved Dec 14) ----------
/* Every pipeline hangs off one outside scheduler, and the health checks run inside the same chain they check. This
   runs on the Worker's own Cloudflare schedule (wrangler.api.toml [triggers], every 30 minutes) and checks OUTPUT,
   not runs, from outside GitHub's scheduler:
     prices   the published data/prices.json "fetched" stamp, counting only the hours the prices job fetches
              (the same Central-time hours as prices.yml): a problem past 2 hours of those hours
     boards   data/bids-stats.json stats.locations (boards read OK in the latest bids file) against the median of its
              own last 7 days: a problem below 60%; and the file itself past 3 hours old
     health   the newest cron-health.yml run (GitHub's run list): a problem past 3 hours
     commits  bids commits in the last 6 hours against the median of the same count over the last 7 days: below 60%
     orders   paid Rain Print orders with no buyer email after 2 hours: a read-only pass over rpo: records (no write,
              no Stripe call, at most 40 reads a run; more are counted as unread)
   A source that cannot be read 4 runs in a row (2 hours) is a problem too. A median needs a day of readings and
   leaves out readings that were themselves low, so a long outage never becomes the new normal.
   The email: one form:watchdog:<ts>:<rand> record (counts only, no name, address or order) and a start of
   form-digest.yml with GH_DISPATCH_TOKEN; scripts/form_digest.py mails it to the owner on its own and marks it,
   and its hourly run is the backup. Each problem goes out at most once in 12 hours (wd:sent:<id>).
   KV: wd:hist (the readings, 7 days), wd:last (the last run, GET /watchdog, Bearer only). No new secret or binding. */
const WD_HIST = "wd:hist", WD_LAST = "wd:last", WD_SENT = "wd:sent:";
const WD_KEEP_MS = 7 * 864e5, WD_MIN_SPAN_MS = 864e5, WD_LOW = 0.6, WD_RESEND_S = 12 * 3600;
const WD_PRICES_OPEN_MS = 2 * 3600e3, WD_BOARDS_AGE_MS = 3 * 3600e3, WD_HEALTH_MS = 3 * 3600e3, WD_ORDER_MS = 2 * 3600e3;
const WD_COMMIT_WINDOW_MS = 6 * 3600e3, WD_COMMIT_PAGES = 3, WD_COMMITS_MIN_MEDIAN = 8, WD_READ_FAILS = 4;
const WD_SITE = "https://agsist.com", WD_GH = "https://api.github.com";
const WD_NAMES = { prices: "the futures prices file", boards: "the bids counts file", health: "the health check's run list",
  commits: "the bids commit list", orders: "the Rain Print orders" };
const WD_CT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WD_DOW = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
// The hours prices.yml fetches (its "hours" job), Central time.
function wdPricesOpen(ms) {
  const p = {};
  for (const x of WD_CT.formatToParts(new Date(ms))) p[x.type] = x.value;
  const d = WD_DOW[p.weekday], hm = Number(p.hour) * 100 + Number(p.minute);
  if (d === 7) return hm >= 1845;
  if (d >= 1 && d <= 4) return hm < 1400 || hm >= 1845;
  if (d === 5) return hm < 1400 || hm >= 2330;
  return hm < 200;
}
// Milliseconds of fetching hours between two times, in 15-minute steps; stops once past `cap`.
function wdOpenMs(from, to, cap) {
  let n = 0;
  for (let t = from; t < to && n <= cap; t += 9e5) if (wdPricesOpen(t)) n += Math.min(9e5, to - t);
  return n;
}
function wdMedian(xs) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
// The usual level from the kept readings: the last 7 days, low readings left out, at least a day of them.
function wdUsual(rows, now) {
  const ok = rows.filter(r => !r.low && r.t >= now - WD_KEEP_MS);
  if (!ok.length || now - ok[0].t < WD_MIN_SPAN_MS) return null;
  return wdMedian(ok.map(r => r.n));
}
function wdHours(ms) { return (Math.round(ms / 360e3) / 10).toFixed(1); }
function wdNum(n) { return Math.round(n).toLocaleString("en-US"); }
async function wdJson(f, url, headers) {
  const r = await f(url, { headers: Object.assign({ "User-Agent": "agsist-api", Accept: "application/json" }, headers || {}), cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
function wdGhHeaders(env) {
  const h = { Accept: "application/vnd.github+json" };
  if (typeof env.GH_DISPATCH_TOKEN === "string" && env.GH_DISPATCH_TOKEN) h.Authorization = "Bearer " + env.GH_DISPATCH_TOKEN;
  return h;
}
// One run. `f` is fetch (the tests pass their own). Returns what was found and what was sent; counts only.
async function wdRun(env, f) {
  f = f || fetch;
  const now = Date.now(), bust = "?wd=" + Math.floor(now / 6e4);
  let hist = null;
  try { hist = JSON.parse(await env.SUBS.get(WD_HIST)); } catch (e) { hist = null; }
  if (!hist || typeof hist !== "object") hist = {};
  hist.boards = Array.isArray(hist.boards) ? hist.boards.filter(r => r.t >= now - WD_KEEP_MS) : [];
  hist.commits = Array.isArray(hist.commits) ? hist.commits.filter(r => r.t >= now - WD_KEEP_MS) : [];
  hist.fails = hist.fails && typeof hist.fails === "object" ? hist.fails : {};
  const issues = [], seen = {};
  const read = async (src, fn) => {
    try { const v = await fn(); hist.fails[src] = 0; seen[src] = "ok"; return v; }
    catch (e) { hist.fails[src] = (hist.fails[src] || 0) + 1; seen[src] = "unread"; return undefined; }
  };
  // 1. prices
  await read("prices", async () => {
    const d = await wdJson(f, WD_SITE + "/data/prices.json" + bust);
    const t = Date.parse(d && d.fetched);
    if (!Number.isFinite(t)) throw new Error("no stamp");
    const open = wdOpenMs(t, now, WD_PRICES_OPEN_MS);
    if (open > WD_PRICES_OPEN_MS)
      issues.push({ id: "prices", line: "Futures prices on the site are " + wdHours(now - t) + " hours old, and the prices job should have run in that time." });
  });
  // 2. boards read OK against their own 7-day median
  await read("boards", async () => {
    const d = await wdJson(f, WD_SITE + "/data/bids-stats.json" + bust);
    const t = Date.parse(d && d.fetched), n = Number(d && d.stats && d.stats.locations);
    if (!Number.isFinite(t) || !Number.isFinite(n)) throw new Error("no count");
    if (now - t > WD_BOARDS_AGE_MS)
      issues.push({ id: "boards-old", line: "The bids file was last written " + wdHours(now - t) + " hours ago." });
    const usual = wdUsual(hist.boards, now);
    const low = usual != null && n < WD_LOW * usual;
    if (!hist.boards.length || hist.boards[hist.boards.length - 1].t < t) hist.boards.push({ t, n, low });
    if (low) issues.push({ id: "boards", line: "Bid boards read OK: " + wdNum(n) + ", against a 7-day median of " + wdNum(usual) + " (" + Math.round(100 * n / usual) + "%)." });
  });
  // 3. cron-health's newest run
  await read("health", async () => {
    const d = await wdJson(f, WD_GH + "/repos/dnilgis/agsist/actions/workflows/cron-health.yml/runs?per_page=1", wdGhHeaders(env));
    const r = d && Array.isArray(d.workflow_runs) ? d.workflow_runs[0] : null;
    const t = Date.parse(r && r.created_at);
    if (!Number.isFinite(t)) throw new Error("no run");
    if (now - t > WD_HEALTH_MS) issues.push({ id: "health", line: "The health check last ran " + wdHours(now - t) + " hours ago." });
  });
  // 4. bids commits in the last 6 hours against the same count over 7 days
  await read("commits", async () => {
    const since = new Date(now - WD_COMMIT_WINDOW_MS).toISOString();
    let n = 0;
    for (let p = 1; p <= WD_COMMIT_PAGES; p++) {
      const d = await wdJson(f, WD_GH + "/repos/dnilgis/bids/commits?since=" + since + "&per_page=100&page=" + p, wdGhHeaders(env));
      if (!Array.isArray(d)) throw new Error("not a list");
      n += d.length;
      if (d.length < 100) break;
    }
    const usual = wdUsual(hist.commits, now);
    const low = usual != null && usual >= WD_COMMITS_MIN_MEDIAN && n < WD_LOW * usual;
    hist.commits.push({ t: now, n, low });
    if (low) issues.push({ id: "commits", line: "Bid commits in the last 6 hours: " + n + ", against a 7-day median of " + wdNum(usual) + " (" + Math.round(100 * n / usual) + "%)." });
  });
  // 5. paid Rain Print orders with no buyer email after 2 hours (counts only). READ-ONLY: never rpoList, which can
  //    write records, settle serials and call Stripe in a race with the webhook. Orders pressed in the last 3 days,
  //    newest first, at most WD_ORDER_READS values a run; the rest are counted as unread.
  let ordersUnread = 0;
  await read("orders", async () => {
    const r = await wdOrders(env, now);
    ordersUnread = r.unread;
    if (r.unmailed) issues.push({ id: "orders", line: "Paid Rain Print orders with no buyer email after 2 hours: " + r.unmailed + "." });
    if (r.unread) issues.push({ id: "orders-unread", line: "Rain Print orders from the last 3 days the watchdog did not read this run: " + r.unread + "." });
  });
  for (const src of Object.keys(WD_NAMES))
    if ((hist.fails[src] || 0) >= WD_READ_FAILS) issues.push({ id: "read-" + src, line: "The watchdog could not read " + WD_NAMES[src] + " for " + wdHours(hist.fails[src] * 18e5) + " hours." });
  // one email per problem per 12 hours
  const due = [];
  for (const i of issues) {
    let sent = null;
    try { sent = await env.SUBS.get(WD_SENT + i.id); } catch (e) { sent = null; }
    if (!sent) due.push(i);
  }
  let mail = "", record = "";
  if (due.length) {
    const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
    record = "form:watchdog:" + now + ":" + rnd;
    await env.SUBS.put(record, JSON.stringify({ kind: "watchdog", ts: now, n: 0, ids: due.map(i => i.id), lines: due.map(i => i.line) }), { expirationTtl: 30 * 86400 });
    for (const i of due) await env.SUBS.put(WD_SENT + i.id, String(now), { expirationTtl: WD_RESEND_S });
    mail = await wdDispatch(env, f);
  }
  await env.SUBS.put(WD_HIST, JSON.stringify(hist));
  const last = { at: new Date(now).toISOString(), seen, orders_unread: ordersUnread, issues: issues.map(i => i.id), sent: due.map(i => i.id), mail: mail || null };
  await env.SUBS.put(WD_LAST, JSON.stringify(last));
  return Object.assign({ record: record || null }, last);
}
// The orders check: lists rpo: keys (the press time is in the key), reads at most WD_ORDER_READS of the last 3 days'
// newest first, and counts paid records with no buyer email (mailed) after 2 hours, one per paid session. No write,
// no Stripe call.
const WD_ORDER_READS = 40, WD_ORDER_DAYS_MS = 3 * 864e5;
async function wdOrders(env, now) {
  const keys = (await listKeys(env, "rpo:")).filter(k => RPO_KEY_RE.test(k) && Number(k.split(":")[1]) >= now - WD_ORDER_DAYS_MS)
    .sort((a, b) => Number(b.split(":")[1]) - Number(a.split(":")[1]) || (a < b ? 1 : -1));
  const seen = new Set();
  let unmailed = 0;
  for (const k of keys.slice(0, WD_ORDER_READS)) {
    let r = null;
    try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
    if (!r || !r.paid || r.mailed || r.kind) continue;
    const at = Date.parse(r.paid.at), sid = r.paid.session || k;
    if (!Number.isFinite(at) || now - at <= WD_ORDER_MS || seen.has(sid)) continue;
    seen.add(sid); unmailed++;
  }
  return { unmailed, unread: Math.max(0, keys.length - WD_ORDER_READS) };
}
// Starts .github/workflows/form-digest.yml at once (the same token as rpoDispatch); its hourly run is the backup.
async function wdDispatch(env, f) {
  if (typeof env.GH_DISPATCH_TOKEN !== "string" || !env.GH_DISPATCH_TOKEN) return "no token";
  try {
    const r = await f(WD_GH + "/repos/dnilgis/agsist/actions/workflows/form-digest.yml/dispatches", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.GH_DISPATCH_TOKEN, Accept: "application/vnd.github+json", "User-Agent": "agsist-api", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { dry_run: "false" } }),
    });
    return r.status === 204 ? "started" : "HTTP " + r.status;
  } catch (e) { return "failed"; }
}

export default {
  // v5.13: one place that turns a missing UNSUB_SECRET into a clear refusal.
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      if (!(e instanceof NoSecretError)) throw e;
      console.error("subs worker: " + e.message);
      // The link pages (confirm, unsubscribe, sponsor) answer in HTML; the page
      // POSTs and the token routes in JSON.
      const u = new URL(req.url);
      if (u.pathname.startsWith("/fd/"))
        return json({ ok: false, error: "temporarily unavailable" }, 503, Object.assign({ "Cache-Control": "no-store" }, cors(req)));
      if (!PUBLIC_POSTS.has(u.pathname) && !u.searchParams.has("token") && !req.headers.get("Authorization"))
        return new Response("<!doctype html><meta charset=utf-8><title>AGSIST</title><h2>This page is not working right now. Try again later.</h2>",
          { status: 503, headers: Object.assign({ "Content-Type": "text/html;charset=utf-8" }, PAGE_HEADERS) });
      return json({ ok: false, error: "temporarily unavailable" }, 503, cors(req));
    }
  },
  // The watchdog (above): the Cloudflare schedule in wrangler.api.toml, every 30 minutes.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(wdRun(env).catch(e => console.error("watchdog: " + (e && e.message || "error"))));
  },
};

// ---------- v5.30: THE HAY BOARD (agsist.com/haymow) ----------
// Readers post hay and forage for sale or wanted; buyers and sellers call each
// other. AGSIST takes no cut, routes nothing and ranks nothing by payment.
// hay:<id> = the post (contact inside), stored with a KV expiration at exp.
// The private key is never stored, only kh = hmac16("hay|" + key).
const HAY_TTL_S = 30 * 86400;
const HAY_RENEW_MAX_S = 60 * 86400;      // a renew adds 30 days, up to 60 days ahead
const HAY_MAX_BYTES = 4096;
const HAY_NOTE_MAX = 300;
const HAY_REPORTS_HIDE = 3;
const HAY_B32 = "0123456789abcdefghjkmnpqrstvwxyz";   // Crockford, lowercase
const HAY_ID_RE = /^[0-9a-hjkmnp-tv-z]{10}$/;
const HAY_KEY_RE = /^[0-9a-hjkmnp-tv-z]{24}$/;
const HAY_KINDS = ["sale", "wanted"];
const HAY_PRODUCTS = ["alfalfa", "grass", "mixed", "straw", "corn-stalks", "baleage", "other"];
const HAY_BALES = ["small-square", "large-square", "round", "wrapped", "bulk"];
const HAY_CUTTINGS = ["", "1", "2", "3", "4"];
const HAY_UNITS = ["bale", "ton"];
const HAY_WHY = ["sold", "spam", "wrong", "scam", "other"];
const HAY_PUBLIC = ["id", "kind", "zip", "place", "lat", "lng", "product", "cutting", "bale", "count", "price", "unit",
  "weight", "rfv", "rfq", "cp", "delivery", "note", "name", "ts", "updated", "exp"];
const HAY_ZIPS = "https://dnilgis.github.io/bids/data/zips/";
const HAY_ZIPS_OWN = "https://agsist.com/data/places/zip/";
// A link of any kind: a scheme, www., or a word.tld.
const HAY_LINK_RE = /(https?:|ftp:|www\.|\b[a-z0-9-]+\s?\.\s?(com|net|org|biz|info|io|co|us|xyz|ly|me|site|online|shop|app|link|top)\b)/i;
const HAY_EMAIL_IN_TEXT = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const HAY_PHONE_IN_TEXT = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
let HAY_MEMO = null;                       // {at, rows}: the public list for 60 s on this isolate

function hayNew(n) {
  return [...crypto.getRandomValues(new Uint8Array(n))].map(b => HAY_B32[b & 31]).join("");
}
async function hayKh(env, key) { return hmac16("hay|" + key, env.UNSUB_SECRET); }
// Visitor text: tags and angle brackets out, one line, then the length check.
function hayText(v, max, field) {
  if (v == null || v === "") return { v: "" };
  if (typeof v !== "string") return { error: "invalid " + field };
  const s = oneLine(v.replace(/<[^>]*>/g, " ").replace(/[<>]/g, " "), max + 1);
  if (s.length > max) return { error: field + " too long (" + max + " at most)" };
  if (HAY_LINK_RE.test(s)) return { error: "no links in the " + field + ", please" };
  return { v: s };
}
function hayNum(v, lo, hi, field, dec) {
  if (v == null || v === "") return { v: null };
  const x = typeof v === "number" ? v : (typeof v === "string" ? Number(v.replace(/[$,\s]/g, "")) : NaN);
  if (!Number.isFinite(x) || x < lo || x > hi) return { error: "invalid " + field };
  const f = Math.pow(10, dec || 0);
  return { v: Math.round(x * f) / f };
}
function hayEnum(v, list, field, need) {
  const s = v == null ? "" : String(v).trim().toLowerCase();
  if (!s && !need) return { v: "" };
  if (!list.includes(s)) return { error: (s ? "invalid " : "missing ") + field };
  return { v: s };
}
// Text that is posted but held for the owner: repeated letters or words, or shouting.
function hayHeld(s) {
  if (!s) return "";
  if (/(.)\1{7,}/.test(s)) return "repeated text";
  const w = s.toLowerCase().match(/[a-z]+/g) || [];
  const seen = {};
  for (const x of w) if (x.length > 2 && (seen[x] = (seen[x] || 0) + 1) >= 5) return "repeated text";
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 12 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.8) return "all caps";
  return "";
}
function hayDist(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
async function hayZipLL(zip) {
  // the bids repo's ZIP table, then the same points on our own site (2026-10-29: no outside geocoder)
  for (const base of [HAY_ZIPS, HAY_ZIPS_OWN]) {
    try {
      const r = await fetch(base + zip.slice(0, 2) + ".json", { cf: { cacheTtl: 86400 } });
      if (r.ok) {
        const t = await r.json(), p = t && t[zip];
        if (Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && !(+p[0] === 0 && +p[1] === 0)) return { lat: +p[0], lng: +p[1] };
      }
    } catch (e) { /* the next table */ }
  }
  return null;
}
// Every field a post can carry, checked. `old` is the stored post on an edit:
// a field left out keeps its value. -> {rec} or {error}
function hayClean(b, old) {
  const o = old || {};
  const pick = (k) => (Object.prototype.hasOwnProperty.call(b, k) ? b[k] : o[k]);
  const out = {};
  let t;
  t = hayEnum(pick("kind"), HAY_KINDS, "kind (sale or wanted)", true); if (t.error) return t; out.kind = t.v;
  const zip = String(pick("zip") == null ? "" : pick("zip")).trim();
  if (!/^\d{5}$/.test(zip)) return { error: "a 5-digit ZIP is needed" };
  out.zip = zip;
  t = hayEnum(pick("product"), HAY_PRODUCTS, "product", true); if (t.error) return t; out.product = t.v;
  const cut = String(pick("cutting") == null ? "" : pick("cutting")).trim().replace(/(st|nd|rd|th)$/i, "");
  t = hayEnum(cut, HAY_CUTTINGS, "cutting", false); if (t.error) return t; out.cutting = t.v;
  t = hayEnum(pick("bale"), HAY_BALES, "bale type", out.kind === "sale"); if (t.error) return t; out.bale = t.v;
  t = hayNum(pick("count"), 1, 100000, "count", 0); if (t.error) return t; out.count = t.v;
  if (out.kind === "sale" && out.count == null) return { error: "how many bales (or tons) is missing" };
  t = hayNum(pick("price"), 0.01, 5000, "price", 2); if (t.error) return t; out.price = t.v;
  t = hayEnum(pick("unit"), HAY_UNITS, "price unit (per bale or per ton)", out.price != null); if (t.error) return t; out.unit = out.price != null ? t.v : "";
  t = hayNum(pick("weight"), 20, 3000, "bale weight", 0); if (t.error) return t; out.weight = t.v;
  t = hayNum(pick("rfv"), 1, 400, "RFV", 0); if (t.error) return t; out.rfv = t.v;
  t = hayNum(pick("rfq"), 1, 400, "RFQ", 0); if (t.error) return t; out.rfq = t.v;
  t = hayNum(pick("cp"), 0.1, 40, "crude protein", 1); if (t.error) return t; out.cp = t.v;
  const dv = pick("delivery");
  if (dv == null || dv === "" || dv === "no" || dv === false) out.delivery = "no";
  else if (dv === "yes" || dv === true) out.delivery = "yes";
  else { t = hayNum(dv, 1, 1000, "delivery miles", 0); if (t.error || t.v == null) return { error: "invalid delivery" }; out.delivery = t.v; }
  t = hayText(pick("note"), HAY_NOTE_MAX, "note"); if (t.error) return t; out.note = t.v;
  if (HAY_EMAIL_IN_TEXT.test(out.note) || HAY_PHONE_IN_TEXT.test(out.note)) return { error: "put your phone or email in the contact boxes, not the note" };
  t = hayText(pick("name"), 60, "name"); if (t.error) return t; out.name = t.v;
  if (HAY_EMAIL_IN_TEXT.test(out.name) || HAY_PHONE_IN_TEXT.test(out.name)) return { error: "put your phone or email in the contact boxes, not the name" };
  const place = String(pick("place") == null ? "" : pick("place")).trim();
  out.place = /^[A-Za-z][A-Za-z .'-]{0,50}, [A-Z]{2}$/.test(place) ? place : "";
  const ph = pick("phone") == null ? "" : String(pick("phone")).trim();
  if (ph && (ph.length > 30 || !/^[0-9()+\-. ]+$/.test(ph) || ph.replace(/\D/g, "").length < 10)) return { error: "invalid phone" };
  out.phone = ph;
  const em = pick("email") == null ? "" : String(pick("email")).trim().toLowerCase();
  if (em && (em.length > 254 || !EMAIL_RE.test(em))) return { error: "invalid email" };
  out.email = em;
  if (!out.phone && !out.email) return { error: "a phone or an email is needed, so people can reach you" };
  const lat = pick("lat"), lng = pick("lng");
  if (lat != null && lat !== "" && lng != null && lng !== "") {
    const a = Number(lat), g = Number(lng);
    if (!Number.isFinite(a) || !Number.isFinite(g) || a < 17 || a > 72 || g < -180 || g > -64) return { error: "invalid lat/lng" };
    out.lat = Math.round(a * 100) / 100; out.lng = Math.round(g * 100) / 100;
  } else { out.lat = null; out.lng = null; }
  return { rec: out };
}
function hayPublic(r) {
  const out = {};
  for (const k of HAY_PUBLIC) out[k] = r[k] === undefined ? null : r[k];
  out.has_phone = !!r.phone; out.has_email = !!r.email;
  return out;
}
function hayLive(r, now) { return !!r && r.status === "live" && (r.exp || 0) > now; }
async function hayGet(env, id) {
  if (!HAY_ID_RE.test(String(id || ""))) return null;
  try { const r = JSON.parse(await env.SUBS.get("hay:" + id)); return r && typeof r === "object" ? r : null; } catch (e) { return null; }
}
async function hayPut(env, r) {
  HAY_MEMO = null;
  await env.SUBS.put("hay:" + r.id, JSON.stringify(r), { expiration: Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor(r.exp / 1000)) });
}
async function hayAll(env) {
  const out = [];
  for (const k of await listKeys(env, "hay:")) {
    const r = await hayGet(env, k.slice(4));
    if (r) out.push(r);
  }
  return out;
}
async function hayBody(req) {
  if (Number(req.headers.get("Content-Length") || 0) > HAY_MAX_BYTES) return { error: "too large", status: 413 };
  let raw = "";
  try { raw = await req.text(); } catch (e) { raw = ""; }
  if (raw.length > HAY_MAX_BYTES) return { error: "too large", status: 413 };
  let b = null;
  try { b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "bad json", status: 400 };
  return { b };
}
async function hayOwned(env, b) {
  const id = typeof b.id === "string" ? b.id.trim().toLowerCase() : "";
  const key = typeof b.key === "string" ? b.key.trim().toLowerCase() : "";
  const r = HAY_ID_RE.test(id) && HAY_KEY_RE.test(key) ? await hayGet(env, id) : null;
  if (!r || !safeEq(await hayKh(env, key), r.kh)) return { error: "this link is not right, or the post has expired", status: 404 };
  return { r };
}
const HAY_RATE = {
  "/hay/post": [3, 10, 300], "/hay/edit": [20, 60, 1000], "/hay/delete": [20, 60, 1000], "/hay/renew": [20, 60, 1000],
  "/hay/mine": [30, 100, 2000], "/hay/contact": [20, 60, 3000], "/hay/report": [5, 20, 500],
};
Object.assign(RATE, HAY_RATE);
for (const p of Object.keys(HAY_RATE)) PUBLIC_POSTS.add(p);

async function hayRoute(req, env, url, path) {
  const c = Object.assign({ "Cache-Control": "no-store" }, cors(req));
  const now = Date.now();

  if (path === "/hay/feed" && req.method === "GET") {
    if (!HAY_MEMO || now - HAY_MEMO.at > 60e3) HAY_MEMO = { at: now, rows: (await hayAll(env)).filter(r => hayLive(r, now)).map(hayPublic) };
    let rows = HAY_MEMO.rows.filter(r => r.exp > now);
    const kind = url.searchParams.get("kind");
    if (kind && HAY_KINDS.includes(kind)) rows = rows.filter(r => r.kind === kind);
    const lat = Number(url.searchParams.get("lat")), lng = Number(url.searchParams.get("lng"));
    const mi = Number(url.searchParams.get("mi"));
    if (url.searchParams.has("lat") && url.searchParams.has("lng") && Number.isFinite(lat) && Number.isFinite(lng)) {
      rows = rows.map(r => Object.assign({}, r, { mi: r.lat == null ? null : Math.round(hayDist(lat, lng, r.lat, r.lng)) }));
      if (Number.isFinite(mi) && mi > 0) rows = rows.filter(r => r.mi != null && r.mi <= mi);
      rows.sort((a, b) => (a.mi == null) - (b.mi == null) || a.mi - b.mi || b.ts - a.ts);
    } else rows = rows.slice().sort((a, b) => b.ts - a.ts);
    return json({ ok: true, generated_at: new Date(now).toISOString(), listings: rows }, 200,
      Object.assign({ "Cache-Control": "public, max-age=60" }, cors(req)));
  }

  // The owner only: Bearer LIST_TOKEN, never ?token=.
  if (path.startsWith("/hay/admin/")) {
    const bearer = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("Authorization") || "");
    if (!bearer || !env.LIST_TOKEN || !safeEq(bearer[1], env.LIST_TOKEN)) return json({ ok: false }, 403, c);
    if (path === "/hay/admin/list" && req.method === "GET") {
      const onlyNew = url.searchParams.get("new") === "1";
      let rows = (await hayAll(env)).map(r => { const o = Object.assign({}, r); delete o.kh; o.reports = (r.reports || []).map(x => ({ why: x.why, ts: x.ts })); return o; });
      if (onlyNew) rows = rows.filter(r => !r.n || (r.status !== "live" && !r.hn));
      rows.sort((a, b) => a.ts - b.ts);
      return json({ ok: true, posts: rows }, 200, c);
    }
    if (req.method !== "POST") return json({ ok: false, error: "not found" }, 404, c);
    let b = {};
    try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, c); }
    if (path === "/hay/admin/mark") {
      let marked = 0;
      for (const id of Array.isArray(b.ids) ? b.ids.slice(0, 500) : []) {
        const r = await hayGet(env, id);
        if (!r) continue;
        r.n = 1;
        if (r.status !== "live") r.hn = 1;
        await hayPut(env, r); marked++;
      }
      return json({ ok: true, marked }, 200, c);
    }
    const r = await hayGet(env, b.id);
    if (!r) return json({ ok: false, error: "no such post" }, 404, c);
    if (path === "/hay/admin/hide") { r.status = "hidden"; r.why_hidden = "sig"; r.hn = 1; await hayPut(env, r); return json({ ok: true, id: r.id, status: r.status }, 200, c); }
    if (path === "/hay/admin/clear") { r.status = "live"; r.reports = []; r.why_hidden = ""; r.hn = 1; await hayPut(env, r); return json({ ok: true, id: r.id, status: r.status }, 200, c); }
    return json({ ok: false, error: "not found" }, 404, c);
  }

  if (req.method !== "POST" || !Object.prototype.hasOwnProperty.call(HAY_RATE, path)) return json({ ok: false, error: "not found" }, 404, c);
  // publicGate (Origin, JSON) has already run: every route here is in PUBLIC_POSTS.
  const p = await hayBody(req);
  if (p.error) return json({ ok: false, error: p.error }, p.status, c);
  const b = p.b;
  if (b._gotcha) return json({ ok: true }, 200, c);
  const slow = await rateLimit(req, env, path);
  if (slow) return slow;

  if (path === "/hay/post") {
    const v = hayClean(b, null);
    if (v.error) return json({ ok: false, error: v.error }, 400, c);
    const rec = v.rec;
    if (rec.lat == null) {
      const ll = await hayZipLL(rec.zip);
      if (!ll) return json({ ok: false, error: "could not find ZIP " + rec.zip + "; check it" }, 400, c);
      rec.lat = Math.round(ll.lat * 100) / 100; rec.lng = Math.round(ll.lng * 100) / 100;
    }
    const id = hayNew(10), key = hayNew(24);
    const held = hayHeld(rec.note) || hayHeld(rec.name);
    Object.assign(rec, { id, kh: await hayKh(env, key), ts: now, updated: now, exp: now + HAY_TTL_S * 1000,
      status: held ? "held" : "live", why_hidden: held, reports: [], n: 0 });
    await hayPut(env, rec);
    return json({ ok: true, id, key, status: rec.status, exp: rec.exp }, 200, c);
  }

  if (path === "/hay/report") {
    const r = await hayGet(env, typeof b.id === "string" ? b.id.trim().toLowerCase() : "");
    if (!r || (r.exp || 0) <= now) return json({ ok: false, error: "no such post" }, 404, c);
    const why = HAY_WHY.includes(String(b.why || "")) ? String(b.why) : "other";
    const ip = req.headers.get("CF-Connecting-IP") || "";
    const who = ip ? await hmac16("hay-report|" + ipBucket(ip), env.UNSUB_SECRET) : "";
    r.reports = Array.isArray(r.reports) ? r.reports : [];
    if (who && !r.reports.some(x => x.who === who) && r.reports.length < 50) {
      r.reports.push({ who, why, ts: now });
      if (r.status === "live" && r.reports.length >= HAY_REPORTS_HIDE) { r.status = "hidden"; r.why_hidden = "reports"; r.hn = 0; }
      await hayPut(env, r);
    }
    return json({ ok: true }, 200, c);
  }

  if (path === "/hay/contact") {
    const r = await hayGet(env, typeof b.id === "string" ? b.id.trim().toLowerCase() : "");
    if (!hayLive(r, now)) return json({ ok: false, error: "this post is gone" }, 404, c);
    return json({ ok: true, id: r.id, name: r.name || "", phone: r.phone || "", email: r.email || "" }, 200, c);
  }

  // The poster's own routes: the id and the private key.
  const owner = await hayOwned(env, b);
  if (owner.error) return json({ ok: false, error: owner.error }, owner.status, c);
  const r = owner.r;
  const mine = () => Object.assign(hayPublic(r), { phone: r.phone, email: r.email, status: r.status });
  if (path === "/hay/mine") return json({ ok: true, post: mine() }, 200, c);
  if (path === "/hay/delete") { HAY_MEMO = null; await env.SUBS.delete("hay:" + r.id); return json({ ok: true, deleted: r.id }, 200, c); }
  if (path === "/hay/renew") {
    r.exp = Math.min(Math.max(r.exp, now) + HAY_TTL_S * 1000, now + HAY_RENEW_MAX_S * 1000);
    await hayPut(env, r);
    return json({ ok: true, post: mine() }, 200, c);
  }
  // /hay/edit: every field checked again before anything is stored.
  const v = hayClean(b, r);
  if (v.error) return json({ ok: false, error: v.error }, 400, c);
  if (v.rec.zip !== r.zip && !(Object.prototype.hasOwnProperty.call(b, "lat") && b.lat != null && b.lat !== "")) {
    const ll = await hayZipLL(v.rec.zip);
    if (!ll) return json({ ok: false, error: "could not find ZIP " + v.rec.zip + "; check it" }, 400, c);
    v.rec.lat = Math.round(ll.lat * 100) / 100; v.rec.lng = Math.round(ll.lng * 100) / 100;
  }
  Object.assign(r, v.rec, { updated: now });
  if (r.status === "live" || r.status === "held") {
    const held = hayHeld(r.note) || hayHeld(r.name);
    if (held && r.status === "live") { r.status = "held"; r.why_hidden = held; r.hn = 0; }
    else if (!held && r.status === "held" && r.why_hidden !== "sig") { r.status = "live"; r.why_hidden = ""; }
  }
  await hayPut(env, r);
  return json({ ok: true, post: mine() }, 200, c);
}

async function handle(req, env) {
  {
    const url = new URL(req.url);
    const path = url.pathname;

    // CORS preflight: browsers send OPTIONS before any JSON POST. Without
    // this, every signup form on the site fails before the POST even fires.
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: Object.assign({
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization",
          "Access-Control-Max-Age": "86400",
        }, cors(req)),
      });
    }

    // v5.48: the front door. agsist.com/e asks here; old links below work as before.
    if (path.startsWith("/fd/")) return fdRoute(req, env, url);

    // v5.19: the reader's own town, from Cloudflare's request data. Nothing kept.
    if (path === "/where" && req.method === "GET") {
      const cf = req.cf || {}, h = Object.assign({ "Cache-Control": "private, no-store" }, cors(req));
      const lat = Number(cf.latitude), lon = Number(cf.longitude);
      if (cf.country !== "US" || !cf.city || !Number.isFinite(lat) || !Number.isFinite(lon)) return json({ ok: false }, 200, h);
      return json({ ok: true, city: String(cf.city).slice(0, 60), region: String(cf.region || "").slice(0, 60),
        region_code: String(cf.regionCode || "").slice(0, 3), lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 }, 200, h);
    }

    // v5.67: the report-day result (scripts/report_live.py).
    if (path === "/report-live") {
      if (req.method === "GET") return rliveGet(env, url, req);
      if (req.method === "POST") return rlivePost(env, req);
      return json({ ok: false }, 405, cors(req));
    }

    // v5.82: instant release alerts (scripts/send_flash.py) and the browsers that asked for them
    if (path === "/flash" && req.method === "POST") return flashPost(env, req);
    if (path === "/flash/more" && req.method === "POST") return flashMore(env, req);
    if (path === "/flash/latest" && req.method === "GET") return flashLatest(env, url, req);
    if (path === "/push-key" && req.method === "GET") return pushKey(env, req);
    // /push-subscribe and /push-unsubscribe are public POSTs: they follow publicGate below

    // v5.33: may this visit load Google Analytics? Network type only; nothing kept.
    // v5.70: and not a burst from one network and city (gaBurstOk: counts in memory, no address).
    if (path === "/ga-ok" && req.method === "GET") {
      return json({ ok: gaOk(req.cf) && gaBurstOk(req.cf, Date.now()) }, 200, Object.assign({ "Cache-Control": "private, max-age=3600" }, cors(req)));
    }

    // v5.65: one sponsor's private report (sponsor-report.html). 404 with no detail for
    // anything but a live or retired token; never cached anywhere.
    // v5.87: one farm sale names file, on a reader's tap (components/land-sales.js, field-scout-land.js).
    if (path === "/land-names" && (req.method === "GET" || req.method === "HEAD")) {
      const h = Object.assign({ "Cache-Control": "private, max-age=600", "X-Robots-Tag": "noindex, nofollow" }, cors(req));
      const rel = lnRel(url.searchParams.get("f"));
      if (!rel) return json({ ok: false, error: "f: a names file path" }, 400, Object.assign({}, h, { "Cache-Control": "no-store" }));
      if (!lnBurstOk(req.cf, Date.now())) return json({ ok: false, error: "too many" }, 429, Object.assign({}, h, { "Cache-Control": "no-store", "Retry-After": "600" }));
      const v = await env.SUBS.get(LN_PREFIX + rel);
      if (v === null || v === undefined) return json({ ok: false }, 404, Object.assign({}, h, { "Cache-Control": "no-store" }));
      return new Response(req.method === "HEAD" ? null : v, { status: 200, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, h) });
    }
    if (path === "/sponsor-report" && req.method === "GET") {
      const h = Object.assign({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }, cors(req));
      const got = await sprGet(env, url.searchParams.get("r"));
      if (got.status === 200) return json({ ok: true, report: got.report }, 200, h);
      if (got.status === 410) return json({ ok: false, changed: true }, 410, h);
      return json({ ok: false }, 404, h);
    }

    // v5.46: a link with k=<link id> instead of e=<address>. A good one is
    // turned back into the old e= and t= here, and the route below runs as
    // before; its page's button posts back with k= (act), never the address.
    let linkVia = null;
    if (Object.prototype.hasOwnProperty.call(LINK_TAILS, path) && url.searchParams.has("k") && !url.searchParams.has("e")) {
      linkVia = await linkResolve(env, url, path);
      if (!linkVia) return LINK_STOPS.has(path) ? stopInvalid(403) : htmlPage("That link isn't valid.", "", 403);
    }
    const act = (e, t, mid, end) => path + (linkVia
      ? "?k=" + linkVia.k + (mid || "") + "&t=" + encodeURIComponent(linkVia.t)
      : "?e=" + encodeURIComponent(e) + (mid || "") + "&t=" + encodeURIComponent(t)) + (end || "");

    // v5.13: origin and content type, before any public POST reads its body.
    if (req.method === "POST" && PUBLIC_POSTS.has(path)) {
      const refused = publicGate(req, path);
      if (refused) return refused;
    }

    // v5.82: a browser asking for (or stopping) instant alerts; publicGate (Origin, JSON) has just run
    if (path === "/push-subscribe" && req.method === "POST") return pushSubscribe(env, req, path);
    if (path === "/push-unsubscribe" && req.method === "POST") return pushUnsubscribe(env, req, path);

    // v5.30: the hay board. Every /hay/ route lives in hayRoute; nothing else starts with /hay/.
    if (path.startsWith("/hay/")) return hayRoute(req, env, url, path);

    // ---------- daily briefing: subscribe ----------
    if (path === "/subscribe" && req.method === "POST") {
      let email = "", src = "", trap = "", zipIn = null, repIn = null, cwIn = null, qa = null, elIn = null, catIn = null;
      const ct = req.headers.get("Content-Type") || "";
      try {
        if (ct.includes("json")) {
          const b = await req.json();
          email = b.email || ""; src = b.source || ""; trap = b._gotcha || "";
          zipIn = b.zip; repIn = b.reports; cwIn = b.cw; qa = queuedAt(b.queued_age_ms, b.queued_at); elIn = b.elevator; catIn = b.cattle;
        } else {
          const f = await req.formData();
          email = f.get("email") || ""; src = f.get("source") || ""; trap = f.get("_gotcha") || "";
          zipIn = f.get("zip"); repIn = f.get("reports"); cwIn = f.get("cw"); qa = queuedAt(f.get("queued_age_ms"), f.get("queued_at")); elIn = f.get("elevator"); catIn = f.get("cattle");
        }
      } catch (e) { /* validation below */ }
      email = String(email).trim().toLowerCase();
      if (trap) return json({ ok: true }, 200, cors(req));
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link, or from before this address's record: nothing written
      if (qa !== null && await staleQueued(env, "daily", email, qa, [], await subTs(env, email))) return json({ ok: true }, 200, cors(req));
      if (await putSub(env, email, src, zipIn, repIn, cwIn, elIn, catIn) === "retry") return retryable(req);
      return json({ ok: true }, 200, cors(req));
    }

    // ---------- v5.11: one-time notices (rent release, ARC/PLC reminder) ----------
    // Kept under note:<email>, apart from the daily list, so a notice never
    // puts anyone on AGSIST Daily. daily:true (the "Also send the morning
    // briefing" box) adds the address to the daily list as /subscribe does.
    if (path === "/notice" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { b = {}; }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const email = String(b.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      const topic = noticeTopic(b.topic);
      if (!topic) return json({ ok: false, error: "invalid topic" }, 400, cors(req));
      let src = String(b.source || "").slice(0, 60);
      if (topic === "rain-gauge" && !GAUGE_SRC.has(src)) src = "rain-gauge";   // v5.72: the page kinds that ask, else the gauge page itself
      let r = null;
      try { const v = await env.SUBS.get("note:" + email); r = v ? JSON.parse(v) : null; } catch (e) { r = null; }
      if (!r || typeof r !== "object" || !r.t || typeof r.t !== "object") r = { ts: Date.now(), t: {} };
      if (!(topic in r.t) && Object.keys(r.t).length >= NOTE_MAX)
        return json({ ok: false, error: "too many notices for this address" }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link, or from before this topic was last written (r.lw[topic], else
      // its ts): nothing written, so an older kept ask never replaces a newer ZIP or note
      if (!r.lw || typeof r.lw !== "object" || Array.isArray(r.lw)) r.lw = {};
      const qa = queuedAt(b.queued_age_ms, b.queued_at);
      if (qa !== null) {
        const cur = r.t[topic] && typeof r.t[topic] === "object" ? r.t[topic] : null;
        const items = [topic].concat(topic.startsWith(LAND_ALL + ":") ? [LAND_ALL] : []);
        if (await staleQueued(env, "note", email, qa, items, cur ? Math.max(Number(r.lw[topic]) || 0, Number(cur.ts) || 0) : null))
          return json({ ok: true }, 200, cors(req));
      }
      // v5.32: a rent notice is one release a year. Asked again after it was
      // sent, it starts over (new ts, no sent), so send_rent_notice.py mails
      // the next release after this ask, as it does for a first ask.
      if (!(topic in r.t) || ((topic.startsWith("rent:") || topic.startsWith("customrates:")) && r.t[topic] && r.t[topic].sent)) r.t[topic] = { ts: Date.now(), src };
      // v5.18: the rain gauge list keeps an optional ZIP and a one-line note;
      // v5.24: asked again, it takes the new ones (the first ts and src stay)
      if (topic === "rain-gauge") {
        const z = subZip(b.zip), nt = oneLine(b.note, NOTE_TEXT_MAX);
        if (z) r.t[topic].zip = z;
        if (nt) r.t[topic].note = nt;
        // v5.72: where the ask was (state or county FIPS), how many gauges, and "for my customers"
        const fp = gaugeFips(b.fips), gn = gaugeCount(b.n);
        if (fp) r.t[topic].fips = fp;
        if (gn) r.t[topic].n = gn;
        if (subBool(b.biz) === true) r.t[topic].biz = true;
      }
      // v5.29: a prf topic keeps the newest interval the page showed, from the first ask
      if (topic.startsWith("prf:") && !r.t[topic].after) {
        const af = prfInterval(b.after);
        if (af) r.t[topic].after = af;
      }
      r.lw[topic] = Date.now();   // v5.73: when this topic was last written (beside the topics, so their rows read the same)
      await env.SUBS.put("note:" + email, JSON.stringify(r));
      const daily = subBool(b.daily) === true;
      if (daily && !(qa !== null && await staleQueued(env, "daily", email, qa, [], await subTs(env, email))))
        if (await putSub(env, email, src, b.zip, b.reports, b.cw) === "retry") return retryable(req);
      return json({ ok: true, topic, daily }, 200, cors(req));
    }

    if (path === "/notice-unsubscribe") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      const tq = String(url.searchParams.get("topic") || "").trim().toLowerCase();
      // v5.55: topic=landsales stops every landsales:<ZIP>:<miles> of the address
      const one = tq === LAND_ALL ? LAND_ALL : tq ? noticeTopic(tq, true) : "";
      const valid = EMAIL_RE.test(e) && await unsubOk(env, e, t);
      if (!valid || one === null) return stopInvalid();
      if (req.method === "GET") {
        const action = act(e, t, "", one ? "&topic=" + encodeURIComponent(one) : "");
        return htmlPage(one ? (LIST_ASK[one] || (one === LAND_ALL ? LAND_ASK : one.startsWith("rain-month:") ? RAIN_MONTH_ASK : one === MILK_MONTH ? MILK_MONTH_ASK : one === HFR ? HFR_ASK : FLASH_TOPICS.includes(one) ? FLASH_ASK : "Stop this notice for this address?")) : "Stop every AGSIST notice for this address?",
          "<p>" + escHtml(e) + "</p>" +
          "<form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">Yes, stop it</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button. AGSIST Daily, if you get it, is not changed.</p>");
      }
      if (req.method === "POST") {
        let r = null;
        try { const v = await env.SUBS.get("note:" + e); r = v ? JSON.parse(v) : null; } catch (x) { r = null; }
        // v5.44: which standing lists this POST took the address off, for /count
        const gone = LIST_TOPICS.filter(l => r && r.t && typeof r.t === "object" && (l in r.t) && (!one || one === l));
        if (one && r && r.t && typeof r.t === "object") {
          if (one === LAND_ALL) { for (const k of Object.keys(r.t)) if (k.startsWith(LAND_ALL + ":")) delete r.t[k]; }
          else delete r.t[one];
          if (r.lw && typeof r.lw === "object") for (const k of Object.keys(r.lw)) if (!(k in r.t)) delete r.lw[k];   // v5.73
          if (Object.keys(r.t).length) await env.SUBS.put("note:" + e, JSON.stringify(r));
          else await env.SUBS.delete("note:" + e);
        } else {
          await env.SUBS.delete("note:" + e);
        }
        for (const l of gone) await countUnsub(env, l, req);
        await markUnsub(env, "note", e, one || "*");   // v5.73: a kept signup from before now is not put back
        if (one && LIST_DONE[one]) return htmlPage(LIST_DONE[one]);
        if (one === LAND_ALL) return htmlPage(LAND_DONE);
        if (one && one.startsWith("rain-month:")) return htmlPage(RAIN_MONTH_DONE);
        if (one === MILK_MONTH) return htmlPage(MILK_MONTH_DONE);   // v5.58
        if (one === HFR) return htmlPage(HFR_DONE);   // v5.69
        if (FLASH_TOPICS.includes(one)) return htmlPage(FLASH_DONE);   // v5.82
        return htmlPage(one ? "Stopped. No email about this one." : "Stopped. No more AGSIST notices.");
      }
    }

    // ---------- hail alerts: register/move a watch pin ----------
    if (path === "/alert-subscribe" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { /* validation below */ }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const email = String(b.email || "").trim().toLowerCase();
      const lat = Number(b.lat), lon = Number(b.lon);
      let radius = Number(b.radius_mi) || 5;
      if (![1, 5, 10, 25].includes(radius)) radius = 5;
      const place = oneLine(b.place, 120);
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      if (!(lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66))
        return json({ ok: false, error: "pin outside the continental US" }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link, or older than the pin now saved: the newer pin stays
      const qa = queuedAt(b.queued_age_ms, b.queued_at);
      if (qa !== null) {
        let cur = null;
        try { const v = await env.SUBS.get("alert:" + email); cur = v ? JSON.parse(v) : null; } catch (e) { cur = null; }
        if (await staleQueued(env, "alert", email, qa, [], cur && Number.isFinite(cur.ts) ? cur.ts : null)) return json({ ok: true }, 200, cors(req));
      }
      await env.SUBS.put("alert:" + email, JSON.stringify(
        { lat: +lat.toFixed(4), lon: +lon.toFixed(4), place, radius_mi: radius, ts: Date.now() }));
      return json({ ok: true }, 200, cors(req));
    }

    // ---------- unsubscribes (briefing + alerts): RFC 8058 GET/POST split ----------
    // GET renders a confirm page and MUTATES NOTHING — link-scanners, SafeLinks
    // and prefetchers can follow the email link harmlessly. POST removes
    // immediately with no further confirmation step (RFC 8058 one-click; also
    // what the confirm page's button submits).
    if (path === "/unsubscribe" || path === "/alert-unsubscribe") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      const valid = EMAIL_RE.test(e) && await unsubOk(env, e, t);
      const isAlert = path === "/alert-unsubscribe";

      if (!valid) return stopInvalid();

      if (req.method === "GET") {
        const action = act(e, t);
        return htmlPage(
          isAlert ? "Stop hail alerts for this address?" : "Unsubscribe from AGSIST Daily?",
          "<p>" + escHtml(e) + "</p>" +
          "<form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;" +
          "cursor:pointer\">Yes, unsubscribe</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button.</p>");
      }

      if (req.method === "POST") {
        const had = (await env.SUBS.get((isAlert ? "alert:" : "sub:") + e)) !== null;
        await env.SUBS.delete((isAlert ? "alert:" : "sub:") + e);
        if (had) await countUnsub(env, isAlert ? "alerts" : "daily", req);
        // v5.11: "No more emails" covers the one-time notices too.
        if (!isAlert) await env.SUBS.delete("note:" + e);
        // v5.73: a kept signup from before now is not put back (the Daily stop also stops the notices)
        await markUnsub(env, isAlert ? "alert" : "daily", e);
        if (!isAlert) await markUnsub(env, "note", e);
        return htmlPage(isAlert
          ? "Hail alerts stopped for this address. No more alert emails."
          : "You're unsubscribed. No more emails.");
      }
    }


    // ---------- v5.42: the reader's own elevators in AGSIST Daily ----------
    // The Daily's footer link proves the address (t, as the unsubscribe link
    // does); the page on agsist.com then holds only a random key.
    if (path === "/daily-elev") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      if (!(EMAIL_RE.test(e) && safeEq(t, await hmac16(e + "|de", env.UNSUB_SECRET)))) return htmlPage("That link isn't valid.");
      const action = act(e, t);
      if (req.method === "GET") {
        return htmlPage("Put your saved elevators in your morning email?",
          "<p>" + escHtml(e) + "</p><p>The elevators you save on agsist.com/cash-bids in this browser go in your AGSIST Daily: cash, basis and the change for corn and soybeans. Up to 6.</p>" +
          "<form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">Yes, link this browser</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button.</p>");
      }
      if (req.method === "POST") {
        const slow = await rateLimit(req, env, path);
        if (slow) return slow;
        let sub = null;
        try { const v = await env.SUBS.get("sub:" + e); sub = v ? JSON.parse(v) : null; } catch (x) { sub = null; }
        if (!sub || typeof sub !== "object") return htmlPage("This address is not on AGSIST Daily.", "<p><a href=\"https://agsist.com/daily\">Sign up on agsist.com</a>, then use the link in your next email.</p>");
        let k = "";
        for (const x of crypto.getRandomValues(new Uint8Array(24))) k += DK_B32[x & 31];
        await env.SUBS.put("dk:" + k, JSON.stringify({ e, ts: Number.isFinite(sub.ts) ? sub.ts : null }), { expirationTtl: 400 * 86400 });
        const go = "https://agsist.com/cash-bids#dk=" + k;
        return htmlPage("This browser is linked to your morning email.",
          "<p><a href=\"" + go + "\" style=\"font-size:1.1em\">Open your saved elevators on agsist.com</a></p>" +
          "<p style=\"color:#666\">Open it in the browser where you saved them. Tap the star on any elevator card to add it; each one you save goes in your Daily.</p>");
      }
    }
    if ((path === "/daily-elev/me" || path === "/daily-elev/set") && req.method === "POST") {
      const c = Object.assign({ "Cache-Control": "no-store" }, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      let raw = "";
      try { raw = await req.text(); } catch (x) { raw = ""; }
      if (raw.length > 2048) return json({ ok: false, error: "too large" }, 413, c);
      let b = null;
      try { b = JSON.parse(raw); } catch (x) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad request" }, 400, c);
      const k = String(b.k || "");
      if (!/^[0-9a-z]{24}$/.test(k)) return json({ ok: false, error: "bad key" }, 400, c);
      let d = null;
      try { const v = await env.SUBS.get("dk:" + k); d = v ? JSON.parse(v) : null; } catch (x) { d = null; }
      let sub = null;
      if (d && EMAIL_RE.test(String(d.e || ""))) {
        try { const v = await env.SUBS.get("sub:" + d.e); sub = v ? JSON.parse(v) : null; } catch (x) { sub = null; }
      }
      // No key, no Daily record, or a record started after the key was made: the link has ended.
      if (!sub || typeof sub !== "object" || (d.ts != null && sub.ts !== d.ts)) {
        if (d) await env.SUBS.delete("dk:" + k);
        return json({ ok: false, error: "not linked" }, 404, c);
      }
      if (path === "/daily-elev/me") return json({ ok: true, ids: subEl(sub.el), max: SUB_EL_MAX }, 200, c);
      if (!Array.isArray(b.ids) || b.ids.length > SUB_EL_MAX) return json({ ok: false, error: "ids" }, 400, c);
      const ids = subEl(b.ids);
      if (ids.length !== b.ids.length) return json({ ok: false, error: "ids" }, 400, c);
      const rec = { ts: sub.ts, src: String(sub.src || "") };
      if (subZip(sub.zip)) rec.zip = subZip(sub.zip);
      rec.reports = sub.reports !== false;
      if (ids.length) rec.el = ids;
      if (sub.cw === true) rec.cw = true;   // v5.56
      else if (sub.cw === false) rec.cw = false;   // v5.78
      if (sub.cattle === true) rec.cattle = true;   // v5.77
      await env.SUBS.put("sub:" + d.e, JSON.stringify(rec), { metadata: rec });
      if (b.forget === true) await env.SUBS.delete("dk:" + k);
      return json({ ok: true, n: ids.length }, 200, c);
    }

    // ---------- v5.57: "Your county this week" for a reader already on the Daily ----------
    // The Daily's footer link proves the address (t = hmac16(lid + "|cw"), as
    // /daily-elev). GET changes nothing. POST sets cw (cw=0 turns it off) and a
    // ZIP only when the record has none; every other field is kept as stored.
    if (path === "/daily-cw") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      if (!(EMAIL_RE.test(e) && safeEq(t, await hmac16(e + "|cw", env.UNSUB_SECRET)))) return htmlPage("That link isn't valid.", "", 403);
      if (req.method !== "GET" && req.method !== "POST") return json({ ok: false, error: "method" }, 405);
      const action = act(e, t);
      let sub = null;
      try { const v = await env.SUBS.get("sub:" + e); sub = v ? JSON.parse(v) : null; } catch (x) { sub = null; }
      if (!sub || typeof sub !== "object" || Array.isArray(sub))
        return htmlPage("This address is not on AGSIST Daily.", "<p><a href=\"https://agsist.com/daily\">Sign up on agsist.com</a>, then use the link in your next email.</p>");
      const hasZip = !!cwZip(sub.zip);
      const btn = (label, fields) => "<form method=\"POST\" action=\"" + action + "\">" + fields +
        "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">" + label + "</button></form>";
      const zipBox = "<div style=\"margin:0 0 12px\"><input name=\"zip\" type=\"text\" inputmode=\"numeric\" maxlength=\"5\" aria-label=\"Your ZIP\" placeholder=\"ZIP\" style=\"font:inherit;padding:8px;width:7em\"></div>";
      const ask = (title, more) => htmlPage(title, (more || "") + CW_WHAT +
        (hasZip ? "" : "<p>Your ZIP tells us your county. It is kept with your Daily signup and never shown.</p>") +
        btn("Yes, add it", "<input type=\"hidden\" name=\"cw\" value=\"1\">" + (hasZip ? "" : zipBox)) + cwTest() +
        "<p style=\"color:#666\">Nothing changes until you press the button.</p>");
      if (req.method === "GET") {
        if (sub.cw === true)
          return htmlPage("Your county this week is on.", "<p>On Mondays your AGSIST Daily has a few lines on your county, and on a Thursday when something changed there, a few more.</p>" +
            btn("Turn it off", "<input type=\"hidden\" name=\"cw\" value=\"0\">") + "<p style=\"color:#666\">This turns off both. Nothing changes until you press the button.</p>");
        // v5.78: the Monday section's own link (&w=monday, unsigned: it only picks which page asks) offers the off button
        if (url.searchParams.get("w") === "monday" && sub.cw !== false)
          return htmlPage("Turn off the Monday county lines?", CM_WHAT + (sub.cw === true ? "<p>This also turns off the Thursday lines you added.</p>" : "") +
            btn("Turn them off", "<input type=\"hidden\" name=\"cw\" value=\"0\">") + "<p style=\"color:#666\">Nothing changes until you press the button.</p>");
        return ask("Add what changed in your county on Thursdays?");
      }
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      let cwIn = null, zipIn = "";
      try {
        const ct = req.headers.get("Content-Type") || "";
        if (ct.includes("json")) { const b = await req.json(); if (b && typeof b === "object") { cwIn = b.cw; zipIn = b.zip; } }
        else if (ct.includes("form")) { const f = await req.formData(); cwIn = f.get("cw"); zipIn = f.get("zip"); }
      } catch (x) { /* a button press with no body: turn it on */ }
      const on = subBool(cwIn) !== false;
      const zip = cwZip(zipIn);
      if (on && !hasZip && !zip) return ask("Add your ZIP to turn it on.", "<p>Five digits, the ZIP where you farm.</p>");
      // the record as stored, in its own order; only cw changes (and a ZIP where there was none)
      const addZip = on && !hasZip ? zip : "";
      const rec = {};
      for (const k of Object.keys(sub)) {
        if (k === "cw" || (addZip && k === "zip")) continue;
        rec[k] = sub[k];
        if (k === "src" && addZip) rec.zip = addZip;
      }
      if (addZip && !("zip" in rec)) rec.zip = addZip;
      rec.cw = on;   // v5.78: off is kept as cw:false (it used to drop the field)
      if (addZip || on !== sub.cw) await env.SUBS.put("sub:" + e, JSON.stringify(rec), { metadata: rec });
      return on
        ? htmlPage("Your county this week is on.", "<p>On Mondays your AGSIST Daily has a few lines on your county, and on a Thursday when something changed there, a few more. No change, no Thursday lines.</p>" + cwTest() +
            "<p>To stop it, use the same link in any Daily.</p>")
        : htmlPage("Your county this week is off.", "<p>No county lines on Mondays or Thursdays. Your AGSIST Daily goes on as before. To turn them back on, use the same link in any Daily.</p>");
    }

    // ---------- v5.77: the Daily's "Turn off the cattle line" link ----------
    // Signed like /daily-cw (t = hmac16(address or link id + "|ct")). GET changes nothing; POST removes cattle
    // (cattle=1 puts it back). Every other field is kept as stored, in its order.
    if (path === "/daily-cattle") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      if (!(EMAIL_RE.test(e) && safeEq(t, await hmac16(e + "|ct", env.UNSUB_SECRET)))) return htmlPage("That link isn't valid.", "", 403);
      if (req.method !== "GET" && req.method !== "POST") return json({ ok: false, error: "method" }, 405);
      const action = act(e, t);
      let sub = null;
      try { const v = await env.SUBS.get("sub:" + e); sub = v ? JSON.parse(v) : null; } catch (x) { sub = null; }
      if (!sub || typeof sub !== "object" || Array.isArray(sub))
        return htmlPage("This address is not on AGSIST Daily.", "<p><a href=\"https://agsist.com/daily\">Sign up on agsist.com</a>, then use the link in your next email.</p>");
      const btn = (label, v) => "<form method=\"POST\" action=\"" + action + "\"><input type=\"hidden\" name=\"cattle\" value=\"" + v + "\">" +
        "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">" + label + "</button></form>";
      const wait = "<p style=\"color:#666\">Nothing changes until you press the button.</p>";
      const offPage = () => htmlPage("The cattle line is off.", "<p>Your AGSIST Daily goes on as before, without the feeder cattle line.</p>" +
        btn("Turn it back on", "1") + wait);
      if (req.method === "GET") {
        if (sub.cattle !== true) return offPage();
        return htmlPage("Turn off the cattle line?", "<p>Your AGSIST Daily has a line on cash feeder steer prices near you. The rest of the Daily goes on as before.</p>" +
          btn("Turn off the cattle line", "0") + wait);
      }
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      let inV = null;
      try {
        const ct = req.headers.get("Content-Type") || "";
        if (ct.includes("json")) { const b = await req.json(); if (b && typeof b === "object") inV = b.cattle; }
        else if (ct.includes("form")) { const f = await req.formData(); inV = f.get("cattle"); }
      } catch (x) { /* a button press with no body: turn it off */ }
      const on = subBool(inV) === true;
      const rec = {};
      for (const k of Object.keys(sub)) if (k !== "cattle") rec[k] = sub[k];
      if (on) rec.cattle = true;
      if (on !== (sub.cattle === true)) await env.SUBS.put("sub:" + e, JSON.stringify(rec), { metadata: rec });
      return on
        ? htmlPage("The cattle line is on.", "<p>When a week of feeder sales is in, your AGSIST Daily has one line on it.</p><p>To stop it, use the link at the bottom of any Daily.</p>")
        : offPage();
    }

    // ---------- WATCH A COUNTY ----------
    const WATCH_MAX = 5, PEND_TTL = 14 * 864e5;
    async function getWatch(e) {
      const v = await env.SUBS.get("watch:" + e);
      const r = v ? JSON.parse(v) : {};
      r.pend = r.pend || {}; r.w = r.w || {};
      return r;
    }
    async function putWatch(e, r) {
      if (!Object.keys(r.pend).length && !Object.keys(r.w).length) await env.SUBS.delete("watch:" + e);
      else await env.SUBS.put("watch:" + e, JSON.stringify(r));
    }

    if (path === "/watch-subscribe" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { /* validation below */ }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const email = String(b.email || "").trim().toLowerCase();
      const fips = String(b.fips || "").trim();
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      if (!/^\d{5}$/.test(fips))
        return json({ ok: false, error: "invalid county" }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link for this county or all: nothing written
      if (await staleQueued(env, "watch", email, queuedAt(b.queued_age_ms, b.queued_at), [fips])) return json({ ok: true }, 200, cors(req));
      const r = await getWatch(email);
      const now = Date.now();
      for (const f of Object.keys(r.pend)) if (now - r.pend[f].ts > PEND_TTL) delete r.pend[f];
      // Same answer whether or not the address is already watching: the reply must not tell a
      // stranger who is on the list.
      if (!(fips in r.w) && !(fips in r.pend)) {
        if (Object.keys(r.w).length + Object.keys(r.pend).length >= WATCH_MAX)
          return json({ ok: false, error: "limit" }, 429, cors(req));
        r.pend[fips] = { ts: now, m: 0 };
        await putWatch(email, r);
      }
      return json({ ok: true }, 200, cors(req));
    }

    if (path === "/watch-confirm" || path === "/watch-unsubscribe") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const f = (url.searchParams.get("f") || "").trim();
      const t = url.searchParams.get("t") || "";
      const conf = path === "/watch-confirm";
      const fOk = conf ? /^\d{5}$/.test(f) : (f === "" || /^\d{5}$/.test(f));
      // v5.13: a confirm needs the secret (503 without it); a stop link always works (unsubOk).
      const tokOk = conf ? safeEq(t, await hmac16(e + "|c|" + f, env.UNSUB_SECRET)) : await unsubOk(env, e + (f ? "|w|" + f : "|w"), t);
      if (!(EMAIL_RE.test(e) && fOk && tokOk)) return conf ? htmlPage("That link isn't valid.") : stopInvalid();
      const action = act(e, t, f ? "&f=" + f : "");
      if (req.method === "GET") {
        return htmlPage(
          conf ? "Watch county " + escHtml(f) + " on AGSIST?" : (f ? "Stop watching county " + escHtml(f) + "?" : "Stop all county watches for this address?"),
          "<p>" + escHtml(e) + "</p><form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">" +
          (conf ? "Yes, watch it" : "Yes, stop") + "</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button.</p>");
      }
      if (req.method === "POST") {
        const r = await getWatch(e);
        if (conf) {
          if (!(f in r.pend) || pendExpired(r.pend[f])) {
            if (f in r.pend) { delete r.pend[f]; await putWatch(e, r); }
            return htmlPage("This confirmation link has expired. Sign up again on the county page.");
          }
          delete r.pend[f];
          r.w[f] = null;                       // the sender records the baseline figures on its next run
          await putWatch(e, r);
          return htmlPage("You are watching this county. You will get an email when its published figures change.");
        }
        if (f) { delete r.pend[f]; delete r.w[f]; } else { r.pend = {}; r.w = {}; }
        await putWatch(e, r);
        await markUnsub(env, "watch", e, f || "*");   // v5.73
        return htmlPage(f ? "Stopped. No more emails about this county." : "Stopped. No more county watch emails.");
      }
    }

    // ---------- authed routes ----------
    // v5.13: the token may also come as "Authorization: Bearer <token>", so the
    // scripts can stop putting it in the address. ?token= still works.
    const bearer = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("Authorization") || "");
    const token = bearer ? bearer[1] : (url.searchParams.get("token") || "");
    const authed = !!env.LIST_TOKEN && safeEq(token, env.LIST_TOKEN);

    if (path === "/list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      if (url.searchParams.get("format") === "json") {
        // v5.4: one record per address, for the per-reader email.
        // v5.13: read from key metadata (see subPage). With &limit= (1..1000)
        // or &cursor=, one page: the same array, and the next page's cursor in
        // the X-Next-Cursor header ("" on the last page). Without either, the
        // whole list, exactly as before.
        const cors_ = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-Next-Cursor" };
        if (url.searchParams.has("limit") || url.searchParams.has("cursor")) {
          const lim = Math.min(1000, Math.max(1, parseInt(url.searchParams.get("limit"), 10) || 1000));
          const p = await subPage(env, url.searchParams.get("cursor") || "", lim);
          return json(await lidAttach(env, p.out), 200, Object.assign({ "X-Next-Cursor": p.cursor }, cors_));   // v5.46: lid
        }
        return json(await lidAttach(env, await subAll(env)), 200, cors_);   // v5.46: lid
      }
      const keys = await listKeys(env, "sub:");
      return new Response(keys.map(k => k.slice(4)).join("\n"),
        { headers: { "Content-Type": "text/plain;charset=utf-8",
                     "Access-Control-Allow-Origin": "*" } });
    }

    if (path === "/count" && req.method === "GET") {
      // v5.4: totals for the private dashboard. Counts only, no addresses.
      if (!authed) return json({ ok: false }, 403);
      const subs = await subAll(env);   // v5.13: metadata, as /list
      let withZip = 0, withEl = 0, withCw = 0, withCattle = 0, cwOff = 0;
      const bySource = {};
      for (const r of subs) {
        if (r.zip) withZip++;
        if (r.cw === true) withCw++;
        if (r.cw === false) cwOff++;   // v5.78
        if (r.cattle === true) withCattle++;
        if (r.el && r.el.length) withEl++;
        const s = r.src || "(none)";
        bySource[s] = (bySource[s] || 0) + 1;
      }
      return json({
        ok: true,
        daily: subs.length,
        daily_with_zip: withZip,
        daily_with_elevators: withEl,   // v5.42
        daily_county_week: withCw,      // v5.56
        daily_county_off: cwOff,        // v5.78
        daily_cattle: withCattle,       // v5.77
        alerts: (await listKeys(env, "alert:")).length,
        ewatch: (await listKeys(env, "ewatch:")).length,
        pwatch: (await listKeys(env, "pwatch:")).length,
        watch: (await listKeys(env, "watch:")).length,
        // v5.68: people on any list, each address once (the Daily, hail alerts, elevator watch, price
        // targets, county watch and every notice topic). A count only; no address leaves the Worker.
        people: await peopleCount(env),
        by_source: bySource,
        // v5.13: whether UNSUB_SECRET is set on this Worker. A boolean, never the value.
        secret: typeof env.UNSUB_SECRET === "string" && env.UNSUB_SECRET.length > 0,
        // v5.8: stored form posts per kind. Counts only.
        forms: await formCounts(env),
        // v5.41: unsubscribes in the last 24 h and 7 days. Counts only.
        unsubs: await unsubCounts(env),
        // v5.11: one-time notices: addresses, and sign-ups per topic.
        ...(await noticeCounts(env)),
        // v5.82: browsers that asked for instant release alerts, by report. Counts only.
        push: await pushCounts(env).catch(() => ({ error: "unreadable" })),
      }, 200, { "Access-Control-Allow-Origin": "*" });
    }

    // v5.11: the one-time notices, for the job that mails them. ?topic= is a
    // whole topic (rent:wi) or a prefix ending in ":" (rent:, arcplc:);
    // &unsent=1 leaves out the ones already marked sent. One row per
    // address and topic.
    if (path === "/notice-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const want = String(url.searchParams.get("topic") || "").trim().toLowerCase();
      const unsent = url.searchParams.get("unsent") === "1";
      const out = [];
      for (const k of await listKeys(env, "note:")) {
        let r = null;
        try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
        if (!r || !r.t || typeof r.t !== "object") continue;
        for (const [topic, v] of Object.entries(r.t)) {
          if (want && !(want.endsWith(":") ? topic.startsWith(want) : topic === want)) continue;
          if (unsent && v && v.sent) continue;
          const row = { email: k.slice(5), topic, ts: v && v.ts || null, src: v && v.src || "", sent: v && v.sent || null };
          if (v && v.zip) row.zip = v.zip;     // v5.18: rain-gauge only
          if (v && v.note) row.note = v.note;
          if (v && v.fips) row.fips = v.fips;      // v5.72: rain-gauge only
          if (v && v.n) row.n = v.n;
          if (v && v.biz) row.biz = true;
          if (v && v.after) row.after = v.after;   // v5.29: prf only
          if (v && v.iv) row.iv = v.iv;
          if (v && v.mo) row.mo = v.mo;            // v5.54 rain-month, v5.55 landsales, v5.58 milk-month
          out.push(row);
        }
      }
      return json(await lidAttach(env, out), 200);   // v5.46: lid
    }

    if (path === "/notice-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
      const email = String(b.email || "").trim().toLowerCase(), topic = noticeTopic(b.topic, true);
      if (!EMAIL_RE.test(email) || !topic) return json({ ok: false, error: "bad args" }, 400);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get("note:" + email)); } catch (e) { r = null; }
      // v5.29: a prf topic recurs; the mark carries the interval it was for
      const iv = topic.startsWith("prf:") ? prfInterval(b.interval) : null;
      if (topic.startsWith("prf:") && !iv) return json({ ok: false, error: "bad args" }, 400);
      // v5.54: a rain-month topic recurs; the mark carries the month it was for
      // v5.58: milk-month recurs the same way
      const monthly = topic.startsWith("rain-month:") || topic === MILK_MONTH;
      const mo = monthly ? rainMonth(b.month) : null;
      if (monthly && !mo) return json({ ok: false, error: "bad args" }, 400);
      // v5.55: a landsales topic recurs; the mark carries the month it was for
      const lmo = topic.startsWith(LAND_ALL + ":") ? landMonth(b.month) : null;
      if (topic.startsWith(LAND_ALL + ":") && !lmo) return json({ ok: false, error: "bad args" }, 400);
      if (!r || !r.t || !(topic in r.t)) return json({ ok: true, skipped: true });   // stopped while the job ran
      if (iv) {
        const cur = r.t[topic];
        if (!cur.iv || iv > cur.iv) cur.iv = iv;
        if (b.quiet !== true) cur.sent = Date.now();
      } else if (mo) {
        const cur = r.t[topic];
        if (!cur.mo || mo > cur.mo) cur.mo = mo;
        cur.sent = Date.now();
      } else if (lmo) {
        const cur = r.t[topic];
        if (!cur.mo || lmo > cur.mo) cur.mo = lmo;
        cur.sent = Date.now();
      } else r.t[topic].sent = Date.now();
      await env.SUBS.put("note:" + email, JSON.stringify(r));
      return json({ ok: true });
    }

    if (path === "/alert-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const keys = await listKeys(env, "alert:");
      const out = [];
      for (const k of keys) {
        const v = await env.SUBS.get(k);
        if (v) {
          const rec = JSON.parse(v);
          rec.email = k.slice(6);
          out.push(rec);
        }
      }
      // v4.1 (2026-07-20): open CORS like /list — the endpoint is already
      // token-gated, and the owner's local subscriber dashboard reads it in-browser.
      return json(await lidAttach(env, out), 200, { "Access-Control-Allow-Origin": "*" });   // v5.46: lid
    }


    if (path === "/watch-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const keys = await listKeys(env, "watch:");
      const out = [];
      for (const k of keys) {
        const v = await env.SUBS.get(k);
        if (v) { const rec = JSON.parse(v); rec.email = k.slice(6); out.push(rec); }
      }
      return json(await lidAttach(env, out), 200);   // v5.46: lid
    }

    if (path === "/watch-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
      const email = String(b.email || "").trim().toLowerCase(), fips = String(b.fips || "");
      if (!EMAIL_RE.test(email) || !/^\d{5}$/.test(fips)) return json({ ok: false, error: "bad args" }, 400);
      const r = await getWatch(email);
      if (b.confirm_mailed) {
        if (!(fips in r.pend)) return json({ ok: true, skipped: true });
        r.pend[fips].m = 1;
      } else {
        if (!(fips in r.w)) return json({ ok: true, skipped: true });   // unsubscribed while the job ran
        r.w[fips] = { k: String(b.k || ""), s: b.s || {} };
      }
      await putWatch(email, r);
      return json({ ok: true });
    }

    // ---------- WATCH AN ELEVATOR (cash bids) ----------
    // Same shape as WATCH A COUNTY above, deliberately kept as a separate,
    // parallel system rather than folded into it: the county watch is live,
    // tested, and mailing real readers -- changing its key format to also
    // carry elevators risks the one that already works. An elevator has no
    // natural 5-digit id the way a county has a FIPS code, so the homepage
    // hashes state|facility|city|commodity into a short id (`wid`) client
    // side and sends the human-readable label along with it, so this worker
    // never has to parse a facility name out of a URL.
    const EWATCH_MAX = 5, EPEND_TTL = 14 * 864e5;
    // v5.3 alert options. The crops are the card's own crop keys
    // (merged-index.json `now`), the ranges are the card's per-bushel band
    // ($1 to $32, components/bids-homepage.js PPU_BAND) and a basis range wide
    // enough for any posted board. Anything else is refused, never coerced.
    const EKINDS = ["any", "cash", "basis", "move"];
    const ECROPS = ["corn", "soybeans", "wheat", "sorghum", "oats"];
    const EOPT_FIELDS = ["kind", "ewid", "crop", "period", "plabel", "direction", "target_cents", "move_cents"];
    function eOpts(rec) {
      const o = {};
      for (const f of EOPT_FIELDS) if (rec && rec[f] !== undefined) o[f] = rec[f];
      return o;
    }
    function eValidate(b) {
      const kind = (b.kind === undefined || b.kind === null || b.kind === "") ? "any" : String(b.kind).trim().toLowerCase();
      if (!EKINDS.includes(kind)) return { error: "invalid kind" };
      if (kind === "any") return { opt: {} };
      const ewid = String(b.ewid || "").trim().toLowerCase();
      const crop = String(b.crop || "").trim().toLowerCase();
      const period = String(b.period || "").trim().toLowerCase();
      const plabel = oneLine(b.plabel, 41);
      if (!/^[a-f0-9]{8,16}$/.test(ewid)) return { error: "invalid elevator id" };
      if (!ECROPS.includes(crop)) return { error: "invalid crop" };
      if (!/^[a-z0-9][a-z0-9\/-]{1,23}$/.test(period)) return { error: "invalid period" };
      if (!plabel || plabel.length > 40) return { error: "invalid period label" };
      const opt = { kind, ewid, crop, period, plabel };
      if (kind === "move") {
        const n = b.move_cents;
        if (!Number.isInteger(n) || n < 1 || n > 100) return { error: "invalid move" };
        opt.move_cents = n;
      } else {
        const direction = String(b.direction || "").trim().toLowerCase();
        if (direction !== "above" && direction !== "below") return { error: "invalid direction" };
        const t = b.target_cents;
        const lo = kind === "cash" ? 100 : -300, hi = kind === "cash" ? 3200 : 300;
        if (!Number.isInteger(t) || t < lo || t > hi) return { error: "invalid target" };
        opt.direction = direction; opt.target_cents = t;
      }
      return { opt };
    }

    if (path === "/elevator-watch-options" && req.method === "GET") {
      return json({ ok: true, kinds: EKINDS, crops: ECROPS, max: EWATCH_MAX }, 200, cors(req));
    }
    async function getEWatch(e) {
      const v = await env.SUBS.get("ewatch:" + e);
      const r = v ? JSON.parse(v) : {};
      r.pend = r.pend || {}; r.w = r.w || {};
      return r;
    }
    async function putEWatch(e, r) {
      if (!Object.keys(r.pend).length && !Object.keys(r.w).length) await env.SUBS.delete("ewatch:" + e);
      else await env.SUBS.put("ewatch:" + e, JSON.stringify(r));
    }

    if (path === "/elevator-watch-subscribe" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { /* validation below */ }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const email = String(b.email || "").trim().toLowerCase();
      const wid = String(b.wid || "").trim().toLowerCase();
      const label = oneLine(b.label, 120);
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      if (!/^[a-f0-9]{8,16}$/.test(wid))
        return json({ ok: false, error: "invalid elevator id" }, 400, cors(req));
      if (!label)
        return json({ ok: false, error: "invalid label" }, 400, cors(req));
      const ev = eValidate(b);
      if (ev.error) return json({ ok: false, error: ev.error }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link for this alert or all: nothing written
      if (await staleQueued(env, "ewatch", email, queuedAt(b.queued_age_ms, b.queued_at), [wid])) return json({ ok: true }, 200, cors(req));
      const r = await getEWatch(email);
      const now = Date.now();
      for (const w of Object.keys(r.pend)) if (now - r.pend[w].ts > EPEND_TTL) delete r.pend[w];
      // Same answer whether or not the address is already watching: the reply must not tell a
      // stranger who is on the list.
      if (!(wid in r.w) && !(wid in r.pend)) {
        if (Object.keys(r.w).length + Object.keys(r.pend).length >= EWATCH_MAX)
          return json({ ok: false, error: "limit" }, 429, cors(req));
        r.pend[wid] = Object.assign({ ts: now, m: 0, label }, ev.opt);
        await putEWatch(email, r);
      }
      return json({ ok: true }, 200, cors(req));
    }

    if (path === "/elevator-watch-confirm" || path === "/elevator-watch-unsubscribe") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const w = (url.searchParams.get("w") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      const conf = path === "/elevator-watch-confirm";
      const wOk = conf ? /^[a-f0-9]{8,16}$/.test(w) : (w === "" || /^[a-f0-9]{8,16}$/.test(w));
      // v5.13: a confirm needs the secret (503 without it); a stop link always works (unsubOk).
      const tokOk = conf ? safeEq(t, await hmac16(e + "|ec|" + w, env.UNSUB_SECRET)) : await unsubOk(env, e + (w ? "|ew|" + w : "|ew"), t);
      if (!(EMAIL_RE.test(e) && wOk && tokOk)) return conf ? htmlPage("That link isn't valid.") : stopInvalid();
      const rPeek = await getEWatch(e);
      const label = (w && (rPeek.pend[w] || rPeek.w[w] || {}).label) || "this elevator";
      const action = act(e, t, w ? "&w=" + w : "");
      if (req.method === "GET") {
        return htmlPage(
          conf ? "Watch " + escHtml(label) + " on AGSIST?" : (w ? "Stop watching " + escHtml(label) + "?" : "Stop all elevator watches for this address?"),
          "<p>" + escHtml(e) + "</p><form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">" +
          (conf ? "Yes, watch it" : "Yes, stop") + "</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button.</p>");
      }
      if (req.method === "POST") {
        const r = await getEWatch(e);
        if (conf) {
          if (!(w in r.pend) || pendExpired(r.pend[w])) {
            if (w in r.pend) { delete r.pend[w]; await putEWatch(e, r); }
            return htmlPage("This confirmation link has expired. Ask to watch it again on the elevator's bid card.");
          }
          const pendLabel = r.pend[w].label;
          const opt = eOpts(r.pend[w]);
          delete r.pend[w];
          r.w[w] = Object.assign(opt, { label: pendLabel, k: null, s: null });   // the sender records the baseline on its next run
          await putEWatch(e, r);
          const kind = opt.kind || "any";
          return htmlPage("You are watching " + escHtml(pendLabel) + ". " + (
            // v5.6: a ZIP-wide alert (ewid "ab" + ZIP + miles) re-arms; it does not clear itself.
            kind === "cash" && /^ab\d{8}$/.test(opt.ewid || "") ? "You will get one email when an elevator in range posts at or above your price, then none until every one is back below it and one crosses again." :
            kind === "move" ? "You will get an email each time a new posting moves the basis " + opt.move_cents + "\u00a2 or more from the last email." :
            kind === "cash" || kind === "basis" ? "You will get one email when a new posting reaches your target. Then the alert clears itself." :
            "You will get an email when its posted basis changes."));
        }
        if (w) { delete r.pend[w]; delete r.w[w]; } else { r.pend = {}; r.w = {}; }
        await putEWatch(e, r);
        await markUnsub(env, "ewatch", e, w || "*");   // v5.73
        return htmlPage(w ? "Stopped. No more emails about " + escHtml(label) + "." : "Stopped. No more elevator watch emails.");
      }
    }

    if (path === "/elevator-watch-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const keys = await listKeys(env, "ewatch:");
      const out = [];
      for (const k of keys) {
        const v = await env.SUBS.get(k);
        if (v) { const rec = JSON.parse(v); rec.email = k.slice(7); out.push(rec); }
      }
      return json(await lidAttach(env, out), 200);   // v5.46: lid
    }

    if (path === "/elevator-watch-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
      const email = String(b.email || "").trim().toLowerCase(), wid = String(b.wid || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email) || !/^[a-f0-9]{8,16}$/.test(wid)) return json({ ok: false, error: "bad args" }, 400);
      const r = await getEWatch(email);
      if (b.confirm_mailed) {
        if (!(wid in r.pend)) return json({ ok: true, skipped: true });
        r.pend[wid].m = 1;
      } else if (b.fired) {
        // v5.3 one-shot target: the sender already mailed the hit, so it is removed, never re-armed.
        if (!(wid in r.w)) return json({ ok: true, skipped: true });   // unsubscribed while the job ran
        delete r.w[wid];
      } else {
        if (!(wid in r.w)) return json({ ok: true, skipped: true });   // unsubscribed while the job ran
        // v5.3: keep the alert's option fields; only the recorded level changes.
        r.w[wid] = Object.assign(eOpts(r.w[wid]), { label: (r.w[wid] && r.w[wid].label) || String(b.label || ""), k: String(b.k || ""), s: b.s || {} });
      }
      await putEWatch(email, r);
      return json({ ok: true });
    }

    // ---------- WATCH A PRICE TARGET (futures) ----------
    const PWATCH_MAX = 5, PPEND_TTL = 14 * 864e5;
    // Real, fetched contracts only -- must match ALLOWED_SYMBOLS in
    // scripts/send_price_watch.py exactly, or a confirmed alert can sit
    // forever because the sender has no quote for its symbol. Widen both
    // lists together, never just one.
    const PWATCH_SYMBOLS = new Set(["corn", "corn-dec", "beans", "beans-nov", "wheat", "cattle"]);
    // v5.77: a cash feeder class on the weight slide (scripts/send_price_watch.py FC_SYMBOL, the same pattern):
    // steers or heifers, a 50 lb class from 300 to 950, the country, a region or a state. Mailed at most once a week.
    const PWATCH_FC = /^fc-[sh](?:[3-9][05]0)-(?:us|midwest|nplains|splains|southeast|west|[a-z]{2})$/;
    const pwOk = (sym) => PWATCH_SYMBOLS.has(sym) || PWATCH_FC.test(sym);
    async function getPWatch(e) {
      const v = await env.SUBS.get("pwatch:" + e);
      const r = v ? JSON.parse(v) : {};
      r.pend = r.pend || {}; r.w = r.w || {};
      return r;
    }
    async function putPWatch(e, r) {
      if (!Object.keys(r.pend).length && !Object.keys(r.w).length) await env.SUBS.delete("pwatch:" + e);
      else await env.SUBS.put("pwatch:" + e, JSON.stringify(r));
    }

    if (path === "/price-watch-subscribe" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { /* validation below */ }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const email = String(b.email || "").trim().toLowerCase();
      const pid = String(b.pid || "").trim().toLowerCase();
      const symbol = String(b.symbol || "").trim().toLowerCase();
      const direction = String(b.direction || "").trim().toLowerCase();
      const target_cents = Number(b.target_cents);
      const label = oneLine(b.label, 120);
      const src = oneLine(b.source, 60);   // v5.77: the page that asked, kept on the alert
      if (!EMAIL_RE.test(email) || email.length > 254)
        return json({ ok: false, error: "invalid email" }, 400, cors(req));
      if (!/^[a-f0-9]{8,16}$/.test(pid))
        return json({ ok: false, error: "invalid alert id" }, 400, cors(req));
      if (!pwOk(symbol))
        return json({ ok: false, error: "invalid symbol" }, 400, cors(req));
      if (direction !== "above" && direction !== "below")
        return json({ ok: false, error: "invalid direction" }, 400, cors(req));
      if (!Number.isFinite(target_cents) || target_cents <= 0 || target_cents > 100000)
        return json({ ok: false, error: "invalid target" }, 400, cors(req));
      if (!label)
        return json({ ok: false, error: "invalid label" }, 400, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // v5.73: a kept signup from before a stop link for this alert or all: nothing written
      if (await staleQueued(env, "pwatch", email, queuedAt(b.queued_age_ms, b.queued_at), [pid])) return json({ ok: true }, 200, cors(req));
      const r = await getPWatch(email);
      const now = Date.now();
      for (const p of Object.keys(r.pend)) if (now - r.pend[p].ts > PPEND_TTL) delete r.pend[p];
      // Same answer whether or not the address already has this alert: the reply must not tell a
      // stranger who is on the list.
      if (!(pid in r.w) && !(pid in r.pend)) {
        if (Object.keys(r.w).length + Object.keys(r.pend).length >= PWATCH_MAX)
          return json({ ok: false, error: "limit" }, 429, cors(req));
        r.pend[pid] = { ts: now, m: 0, symbol, direction, target_cents: Math.round(target_cents), label };
        if (src) r.pend[pid].src = src;
        await putPWatch(email, r);
      }
      return json({ ok: true }, 200, cors(req));
    }

    if (path === "/price-watch-confirm" || path === "/price-watch-unsubscribe") {
      const e = (url.searchParams.get("e") || "").trim().toLowerCase();
      const p = (url.searchParams.get("p") || "").trim().toLowerCase();
      const t = url.searchParams.get("t") || "";
      const conf = path === "/price-watch-confirm";
      const pOk = conf ? /^[a-f0-9]{8,16}$/.test(p) : (p === "" || /^[a-f0-9]{8,16}$/.test(p));
      // v5.13: a confirm needs the secret (503 without it); a stop link always works (unsubOk).
      const tokOk = conf ? safeEq(t, await hmac16(e + "|pc|" + p, env.UNSUB_SECRET)) : await unsubOk(env, e + (p ? "|pw|" + p : "|pw"), t);
      if (!(EMAIL_RE.test(e) && pOk && tokOk)) return conf ? htmlPage("That link isn't valid.") : stopInvalid();
      const rPeek = await getPWatch(e);
      const label = (p && (rPeek.pend[p] || rPeek.w[p] || {}).label) || "this alert";
      const action = act(e, t, p ? "&p=" + p : "");
      if (req.method === "GET") {
        return htmlPage(
          conf ? "Set the price alert for " + escHtml(label) + "?" : (p ? "Cancel the price alert for " + escHtml(label) + "?" : "Cancel all price alerts for this address?"),
          "<p>" + escHtml(e) + "</p><form method=\"POST\" action=\"" + action + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">" +
          (conf ? "Yes, set it" : "Yes, cancel") + "</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button.</p>");
      }
      if (req.method === "POST") {
        const r = await getPWatch(e);
        if (conf) {
          if (!(p in r.pend) || pendExpired(r.pend[p])) {
            if (p in r.pend) { delete r.pend[p]; await putPWatch(e, r); }
            return htmlPage("This confirmation link has expired. Set the alert again on the homepage.");
          }
          const rec = r.pend[p];
          delete r.pend[p];
          r.w[p] = { symbol: rec.symbol, direction: rec.direction, target_cents: rec.target_cents, label: rec.label };
          if (rec.src) r.w[p].src = rec.src;
          await putPWatch(e, r);
          if (PWATCH_FC.test(String(rec.symbol || "")))   // v5.77: a cash feeder class recurs, at most weekly
            return htmlPage("Alert set for " + escHtml(rec.label) + ". You will get at most one email a week, for a week whose price reaches yours, until you cancel it.");
          return htmlPage("Alert set for " + escHtml(rec.label) + ". You will get one email the day it crosses your price, then it clears itself.");
        }
        if (p) { delete r.pend[p]; delete r.w[p]; } else { r.pend = {}; r.w = {}; }
        await putPWatch(e, r);
        await markUnsub(env, "pwatch", e, p || "*");   // v5.73
        return htmlPage(p ? "Cancelled. No email for " + escHtml(label) + "." : "Cancelled. No more price alert emails.");
      }
    }

    if (path === "/price-watch-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const keys = await listKeys(env, "pwatch:");
      const out = [];
      for (const k of keys) {
        const v = await env.SUBS.get(k);
        if (v) { const rec = JSON.parse(v); rec.email = k.slice(7); out.push(rec); }
      }
      return json(await lidAttach(env, out), 200);   // v5.46: lid
    }

    if (path === "/price-watch-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
      const email = String(b.email || "").trim().toLowerCase(), pid = String(b.pid || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email) || !/^[a-f0-9]{8,16}$/.test(pid)) return json({ ok: false, error: "bad args" }, 400);
      const r = await getPWatch(email);
      if (b.confirm_mailed) {
        if (!(pid in r.pend)) return json({ ok: true, skipped: true });
        r.pend[pid].m = 1;
      } else if (typeof b.week === "string") {
        // v5.77: a cash feeder alert was mailed for this week; it stays set (never for a futures alert)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b.week)) return json({ ok: false, error: "bad week" }, 400);
        if (!(pid in r.w)) return json({ ok: true, skipped: true });   // cancelled while the job ran
        if (!PWATCH_FC.test(String(r.w[pid].symbol || ""))) return json({ ok: false, error: "not weekly" }, 400);
        // never backwards: an older week than the one kept leaves the record as it is (Fable, Dec 4)
        const had = String(r.w[pid].wk || "");
        if (/^\d{4}-\d{2}-\d{2}$/.test(had) && had >= b.week) return json({ ok: true, kept: had });
        r.w[pid].wk = b.week;
      } else if (b.fired) {
        // one-shot: the sender already mailed the hit, so the alert never re-arms.
        if (!(pid in r.w)) return json({ ok: true, skipped: true });   // cancelled while the job ran
        delete r.w[pid];
      } else {
        return json({ ok: false, error: "nothing to record" }, 400);
      }
      await putPWatch(email, r);
      return json({ ok: true });
    }

    if (path === "/flag") {
      if (!authed) return json({ ok: false }, 403);
      const k = (url.searchParams.get("k") || "").trim();
      if (!/^[\w:.-]{1,64}$/.test(k)) return json({ ok: false, error: "bad key" }, 400);
      if (req.method === "GET") {
        const v = await env.SUBS.get("flag:" + k);
        return json({ ok: true, set: v !== null });
      }
      if (req.method === "POST") {
        // v5.82: ?claim=1 says whether this call set it (claimed) or it was already set: a sender that claims
        // before its first mail (scripts/send_flash.py) stops when another run got there first
        const was = url.searchParams.get("claim") === "1" ? await env.SUBS.get("flag:" + k) : null;
        await env.SUBS.put("flag:" + k, "1", { expirationTtl: 60 * 60 * 24 * 14 });
        return json({ ok: true, set: true, ...(url.searchParams.get("claim") === "1" ? { claimed: was === null } : {}) });
      }
    }

    if (path === "/import" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      const body = await req.text();
      let added = 0, skipped = 0;
      for (const raw of body.split(/[\n,]/)) {
        const e = raw.trim().toLowerCase();
        if (EMAIL_RE.test(e) && e.length <= 254) {
          const rec = { ts: Date.now(), src: "import" };
          await env.SUBS.put("sub:" + e, JSON.stringify(rec), { metadata: rec });
          added++;
        } else if (e) skipped++;
      }
      return json({ ok: true, added, skipped }, 200,
        { "Access-Control-Allow-Origin": "*" });
    }

    // ---------- v5.5: self-serve sponsor applications ----------
    if (path === "/sponsor-apply" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (e) { /* validation below */ }
      if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
      if (b._gotcha) return json({ ok: true }, 200, cors(req));
      const bad = (m) => json({ ok: false, error: m }, 400, cors(req));
      const str = (v, n) => oneLine(v, n);
      const tier = String(b.tier || "");
      if (!own(SAPP_TIERS, tier)) return bad("pick a placement");
      let slot = String(b.slot || "").trim().toLowerCase();
      if (tier === "page" && !/^[a-z0-9][a-z0-9-]{1,59}$/.test(slot)) return bad("pick a page");
      if (tier !== "page") slot = own(SAPP_TIERS, tier);
      const email = String(b.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email.length > 254) return bad("invalid email");
      const company = str(b.company, 80), contact = str(b.contact, 80), phone = str(b.phone, 30);
      const headline = str(b.headline, 90), body = str(b.body, 320);
      let link = str(b.url, 200);
      if (company.length < 2) return bad("company name is required");
      if (tier !== "supporter" && headline.length < 3) return bad("a headline is required");
      if (link && !/^https?:\/\//i.test(link)) link = "https://" + link;
      try { const u = new URL(link); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw 0; }
      catch (e) { return bad("a working link to your site is required"); }
      if (b.terms !== true) return bad("please accept the terms");
      let logo = "";
      if (b.logo) {
        const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.logo));
        if (!m) return bad("the logo must be a PNG, JPG or WebP image");
        if (Math.floor(m[2].length * 3 / 4) > 250 * 1024) return bad("the logo is over 250 KB");
        // v5.13: the bytes must really be a PNG, JPEG or WebP image, whatever
        // the data URL says. A real image sent under the wrong one of the three
        // names is relabelled, so the file the job writes gets the right ending.
        const kind = logoKind(m[2]);
        if (!kind) return bad("the logo must be a PNG, JPG or WebP image");
        logo = kind === m[1] ? String(b.logo) : "data:image/" + kind + ";base64," + m[2];
      }
      // At most 3 open applications per address: a typo'd resubmit is fine, a flood is not.
      // v5.13: counted from a small per-address index (sapp-by:<email>, the
      // ids this address applied with), not by reading every application on
      // file. An application made before v5.13 is not in an index; those are
      // at most 14 days from expiring, so the cap is briefly a little looser.
      const idxKey = "sapp-by:" + email;
      let idx = [];
      try { idx = JSON.parse(await env.SUBS.get(idxKey) || "[]"); } catch (e) { idx = []; }
      if (!Array.isArray(idx)) idx = [];
      const openIds = [];
      for (const oid of idx.filter(x => /^[0-9a-f]{12}$/.test(String(x))).slice(-10)) {
        try {
          const r = JSON.parse(await env.SUBS.get("sapp:" + oid) || "null");
          if (r && r.email === email && (r.status === "pending" || r.status === "confirmed") && !sappExpired(r)) openIds.push(oid);
        } catch (e) { /* skip */ }
      }
      if (openIds.length >= 3) return json({ ok: false, error: "you already have 3 open applications; reply to the email you got" }, 429, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const id = [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, "0")).join("");
      const rec = { id, ts: Date.now(), status: "pending", m: 0, notified: 0, tier, slot, company, contact,
                    email, phone, headline, body, url: link, logo_len: logo.length };
      await env.SUBS.put("sapp:" + id, JSON.stringify(rec));
      if (logo) await env.SUBS.put("sapp-logo:" + id, logo);
      await env.SUBS.put(idxKey, JSON.stringify(openIds.concat(id)), { expirationTtl: 90 * 86400 });
      return json({ ok: true, id }, 200, cors(req));
    }

    if (path === "/sponsor-confirm" || path === "/sponsor-decide") {
      const id = String(url.searchParams.get("i") || "").toLowerCase();
      const t = String(url.searchParams.get("t") || "");
      const confirm = path === "/sponsor-confirm";
      const d = confirm ? "" : String(url.searchParams.get("d") || "");
      if (!/^[0-9a-f]{12}$/.test(id) || (!confirm && !own(SAPP_DECISIONS, d)) || !env.UNSUB_SECRET)
        return htmlPage("This link isn't valid.");
      const want = await hmac16(id + (confirm ? "|sc" : "|sd|" + d), env.UNSUB_SECRET);
      if (!safeEq(t, want)) return htmlPage("This link isn't valid.");
      const raw = await env.SUBS.get("sapp:" + id);
      const r = raw ? JSON.parse(raw) : null;
      if (!r) return htmlPage("This application is no longer on file.");
      const what = escHtml(r.company) + " &middot; " + escHtml(own(SAPP_LABEL, r.tier) || r.tier) +
                   (r.tier === "page" ? " (" + escHtml(r.slot) + ")" : "");
      if (confirm) {
        if (r.status !== "pending") return htmlPage("Already confirmed. Sig will be in touch.");
        if (sappExpired(r)) {
          await env.SUBS.delete("sapp:" + id); await env.SUBS.delete("sapp-logo:" + id);
          return htmlPage("This confirmation link has expired. Fill in the form again at agsist.com/sponsor-apply.");
        }
        if (req.method !== "POST")
          return htmlPage("Confirm your AGSIST ad: " + what,
            "<form method=post><button style=\"font-size:16px;padding:10px 18px\">Yes, send it to Sig</button></form>" +
            "<p>Nothing runs until we have looked at it. You pay by check or bank wire: the invoice we email has the mailing address and wire instructions. Your ad goes live the day your payment arrives.</p>");
        r.status = "confirmed"; r.cts = Date.now();
        await env.SUBS.put("sapp:" + id, JSON.stringify(r));
        return htmlPage("Thanks. Sig has your ad.",
          "<p>He reviews every ad himself, usually the same day, and emails you the invoice. Pay it by check or bank wire. " +
          "Your ad goes live the day your payment arrives, and you'll get an email when it's live.</p>");
      }
      const ok = SAPP_DECISIONS[d].from.includes(r.status);
      if (!ok) return htmlPage("Nothing to do: this application is " + escHtml(r.status) + ".");
      if (req.method !== "POST")
        return htmlPage(escHtml(SAPP_DECISIONS[d].ask) + ": " + what,
          "<form method=post><button style=\"font-size:16px;padding:10px 18px\">" + escHtml(SAPP_DECISIONS[d].button) +
          "</button></form>");
      r.status = SAPP_DECISIONS[d].to; r.dts = Date.now();
      await env.SUBS.put("sapp:" + id, JSON.stringify(r));
      return htmlPage(escHtml(SAPP_DECISIONS[d].done) + ": " + what,
        "<p>The site job picks this up within half an hour.</p>");
    }

    if (path === "/sponsor-apps" && req.method === "GET") {
      // v5.34: CORS for agsist.com, so elev-today.html can list the open ones
      // (company and tier only; it shows nothing else). Same token as before.
      if (!authed) return json({ ok: false }, 403, cors(req));
      const out = [];
      for (const k of await listKeys(env, "sapp:")) {
        try { out.push(JSON.parse(await env.SUBS.get(k))); } catch (e) { /* skip */ }
      }
      return json(out, 200, Object.assign({ "Cache-Control": "no-store" }, cors(req)));
    }

    if (path === "/sponsor-logo" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const id = String(url.searchParams.get("i") || "").toLowerCase();
      if (!/^[0-9a-f]{12}$/.test(id)) return json({ ok: false }, 400);
      return json({ ok: true, logo: (await env.SUBS.get("sapp-logo:" + id)) || "" });
    }

    if (path === "/sponsor-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false }, 400); }
      const id = String(b.id || "").toLowerCase();
      const raw = /^[0-9a-f]{12}$/.test(id) ? await env.SUBS.get("sapp:" + id) : null;
      if (!raw) return json({ ok: true, skipped: true });
      const r = JSON.parse(raw), set = b.set || {};
      // The job may move only these steps. Approve, decline and end are the owner's.
      const MOVES = { approved: ["live"], ending: ["ended"], pending: ["expired"] };
      if (set.status !== undefined) {
        if (!(MOVES[r.status] || []).includes(set.status)) return json({ ok: false, error: "bad move" }, 409);
        r.status = set.status;
      }
      for (const k of ["m", "notified", "reminded", "invoiced"]) if (Number.isInteger(set[k])) r[k] = set[k];
      if (typeof set.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(set.start)) r.start = set.start;
      if (typeof set.slug === "string" && /^[a-z0-9-]{2,60}$/.test(set.slug)) r.slug = set.slug;
      if (r.status === "expired" || r.status === "ended") await env.SUBS.delete("sapp-logo:" + id);
      await env.SUBS.put("sapp:" + id, JSON.stringify(r));
      return json({ ok: true });
    }

    // ---------- v5.14: Rain Print short links ----------
    // publicGate (Origin, JSON) has already run: /rp-short is in PUBLIC_POSTS.
    if (path === "/rp-short" && req.method === "POST") {
      const c = cors(req);
      if (!rpsMemOk(req, "post")) return json({ ok: false, error: "too many requests; try again later" }, 429, c);
      if (Number(req.headers.get("Content-Length") || 0) > RPS_MAX_BYTES)
        return json({ ok: false, error: "too large" }, 413, c);
      let raw = "";
      try { raw = await req.text(); } catch (e) { raw = ""; }
      if (raw.length > RPS_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let b = null;
      try { b = JSON.parse(raw); } catch (e) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, c);
      const code = b.code;
      if (!rpsCodeOk(code)) return json({ ok: false, error: "invalid code" }, 400, c);
      const full = await rpsHash(code);
      // v5.51: a code that already has a shorter id (made before Oct 22) keeps it; only new ids are 8 letters
      for (let len = RPS_OLD_LEN; len < RPS_LEN; len++) {
        const id = full.slice(0, len);
        if (await env.SUBS.get("rps:" + id) === code) return json({ ok: true, id }, 200, c);
      }
      for (let len = RPS_LEN; len <= RPS_MAX_LEN; len++) {
        const id = full.slice(0, len), have = await env.SUBS.get("rps:" + id);
        if (have === code) return json({ ok: true, id }, 200, c);
        if (have === null) {
          // Only a new id is counted (RATE["/rp-short"]); a repeat writes nothing.
          const slow = await rateLimit(req, env, path);
          if (slow) return slow;
          await env.SUBS.put("rps:" + id, code);
          return json({ ok: true, id }, 200, c);
        }
      }
      return json({ ok: false, error: "no free id" }, 409, c);
    }

    if (path.startsWith("/rp-short/") && req.method === "GET") {
      const c = Object.assign({ "Vary": "Origin", "X-Content-Type-Options": "nosniff" }, cors(req));
      let seg = "";
      try { seg = decodeURIComponent(path.slice("/rp-short/".length)); } catch (e) { seg = ""; }
      const id = rpsId(seg);
      if (!id) return json({ ok: false, error: "not found" }, 404, Object.assign({ "Cache-Control": "public, max-age=86400" }, c));
      if (!rpsMemOk(req, "get")) return json({ ok: false, error: "too many requests; try again later" }, 429, Object.assign({ "Cache-Control": "no-store" }, c));
      const code = await env.SUBS.get("rps:" + id);
      // An id never changes its code once written, so a hit may be cached for
      // a week; a miss is not cached (the id may be made a moment later).
      if (typeof code !== "string" || !rpsCodeOk(code)) {
        rpsMemMiss(req);
        return json({ ok: false, error: "not found" }, 404, Object.assign({ "Cache-Control": "no-store" }, c));
      }
      return json({ ok: true, code }, 200, Object.assign({ "Cache-Control": "public, max-age=604800, immutable" }, c));
    }

    // ---------- v5.23: Rain Print logos ----------
    // Not in PUBLIC_POSTS: the body is PNG bytes, not JSON, so the gate is here.
    if (path === "/rp-logo" && req.method === "POST") {
      const c = cors(req);
      if (!ALLOWED_ORIGINS.includes(req.headers.get("Origin") || "")) return json({ ok: false, error: "forbidden" }, 403, c);
      const ct = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (ct !== "image/png") return json({ ok: false, error: "unsupported content type" }, 415, c);
      if (!rpsMemOk(req, "logo")) return json({ ok: false, error: "too many requests; try again later" }, 429, c);
      if (Number(req.headers.get("Content-Length") || 0) > RPL_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let buf = null;
      try { buf = await req.arrayBuffer(); } catch (e) { buf = null; }
      if (!buf || !buf.byteLength) return json({ ok: false, error: "not a PNG" }, 400, c);
      if (buf.byteLength > RPL_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      const png = rplPng(new Uint8Array(buf));
      if (typeof png === "string") return json({ ok: false, error: png }, 400, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      // 60 random bits: two uploads never meet, so nothing is read back first
      let id = rplNew();
      /* v5.47: ?id= is a logo the page kept while the worker was out, already
         named in a design: taken only when it is this PNG's own id (12 letters
         from SHA-256 of the bytes, components/rp-logo.js contentId). */
      const want = url.searchParams.get("id");
      if (want !== null) {
        const own = await rplContentId(buf);
        if (rplId(want) !== own) return json({ ok: false, error: "id is not this logo's" }, 400, c);
        id = own;
      }
      await env.SUBS.put("rpl:" + id, buf, { expirationTtl: RPL_TTL_S, metadata: { w: png.w, h: png.h, ts: Date.now() } });
      return json({ ok: true, id, w: png.w, h: png.h }, 200, c);
    }
    if (path.startsWith("/rp-logo/") && req.method === "GET") {
      const c = Object.assign({ "Vary": "Origin", "X-Content-Type-Options": "nosniff" }, cors(req));
      let seg = "";
      try { seg = decodeURIComponent(path.slice("/rp-logo/".length)); } catch (e) { seg = ""; }
      const id = rplId(seg);
      if (!id) return json({ ok: false, error: "not found" }, 404, Object.assign({ "Cache-Control": "public, max-age=86400" }, c));
      if (!rpsMemOk(req, "get")) return json({ ok: false, error: "too many requests; try again later" }, 429, Object.assign({ "Cache-Control": "no-store" }, c));
      let v = null;
      try { v = await env.SUBS.get("rpl:" + id, { type: "arrayBuffer" }); } catch (e) { v = null; }
      if (!v || typeof rplPng(new Uint8Array(v)) === "string") {
        rpsMemMiss(req);
        return json({ ok: false, error: "not found" }, 404, Object.assign({ "Cache-Control": "no-store" }, c));
      }
      return new Response(v, { status: 200, headers: Object.assign({ "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "cross-origin" }, c) });
    }

    // ---------- v5.16: Rain Print gift cards ----------
    // The owner only: issue, void (and reissue), find. The token must come as
    // "Authorization: Bearer"; ?token= is refused here so it never sits in a URL.
    const sig = !!bearer && authed;
    const ac = cors(req);   // the admin page on agsist.com reads these answers
    // v5.39: the monthly backup (scripts/backup/backup-agsist.ps1). Bearer only; a ?token= in the address is refused outright.
    if (path === "/export") {
      const ns = { "Cache-Control": "no-store" };
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
      const lim = Number(url.searchParams.get("limit") || EXPORT_LIMIT_DEFAULT);
      const limit = Number.isFinite(lim) ? Math.min(EXPORT_LIMIT_MAX, Math.max(1, Math.floor(lim))) : EXPORT_LIMIT_DEFAULT;
      const cur = exportCursorIn(url.searchParams.get("cursor") || "");
      if (!cur) return json({ ok: false, error: "bad cursor" }, 400, ns);
      const out = await exportPage(env, cur, limit);
      return json(Object.assign({ ok: true, generated_at: new Date().toISOString() }, out), 200, ns);
    }
    // v5.45: reader counts by area (scripts/reader_area_counts.py, the morning report). Bearer only, counts only.
    if (path === "/count-area") {
      const ns = { "Cache-Control": "no-store" };
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
      const part = String(url.searchParams.get("part") || "");
      if (!Object.prototype.hasOwnProperty.call(AREA_PREFIX, part))
        return json({ ok: false, error: "part is one of " + Object.keys(AREA_PREFIX).join(", ") }, 400, ns);
      const lim = Number(url.searchParams.get("limit") || AREA_LIMIT);
      const limit = Number.isFinite(lim) ? Math.min(AREA_LIMIT, Math.max(1, Math.floor(lim))) : AREA_LIMIT;
      const out = await areaPage(env, part, String(url.searchParams.get("cursor") || ""), limit);
      return json(Object.assign({ ok: true, part }, out), 200, ns);
    }
    // v5.87: the land data job keeps the farm sale names files here (scripts/land_names_private.py publish). Bearer only.
    if (path === "/land-names/list" || path === "/land-names/put" || path === "/land-names/drop") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (path === "/land-names/list") {
        if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
        return json(Object.assign({ ok: true }, await lnList(env, String(url.searchParams.get("cursor") || ""))), 200, ns);
      }
      if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405, ns);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, ns); }
      if (path === "/land-names/drop") {
        const fs = Array.isArray(b && b.files) ? b.files : null;
        if (!fs || !fs.length || fs.length > 1000 || fs.some(f => typeof f !== "string" || !LN_REL_RE.test(f)))
          return json({ ok: false, error: "files: names file paths under data/land" }, 400, ns);
        for (const f of fs) await env.SUBS.delete(LN_PREFIX + f);
        return json({ ok: true, dropped: fs.length }, 200, ns);
      }
      const put = await lnPut(env, b);
      return json(put.ok ? put : { ok: false, error: put.error }, put.ok ? 200 : 400, ns);
    }
    // v5.65: the sponsor report job writes each report here; the owner's desk lists them. Bearer only.
    if (path === "/sponsor-report/put" || path === "/sponsor-report/list" || path === "/sponsor-report/drop") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (path === "/sponsor-report/list") {
        if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
        return json({ ok: true, reports: await sprList(env) }, 200, ns);
      }
      if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405, ns);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, ns); }
      if (path === "/sponsor-report/drop") {
        const slug = String((b && b.slug) || "").trim().toLowerCase();
        if (!SPR_SLUG_RE.test(slug)) return json({ ok: false, error: "slug: lowercase letters, digits and dashes" }, 400, ns);
        await env.SUBS.delete("spr:" + slug);
        return json({ ok: true, dropped: slug }, 200, ns);
      }
      const put = await sprPut(env, b);
      return json(put.ok ? put : { ok: false, error: put.error }, put.ok ? 200 : 400, ns);
    }
    // v5.76: bids farmers report. The desk lists and decides them; the town-page builder reads the live ones.
    // Bearer only; a ?token= in the address is refused outright.
    if (path === "/desk/bid-reports" || path === "/bid-reports/live") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      const now = Date.now(), today = brCtDay(now);
      if (path === "/bid-reports/live") {
        if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
        const rows = (await brAll(env)).filter(r => r.status === "approved" && !brExpired(r.offered, today)).map(brLiveRow);
        return json({ ok: true, today, live_days: BR_LIVE_DAYS, reports: rows }, 200, ns);
      }
      if (req.method === "GET") {
        const rows = (await brAll(env)).map(r => Object.assign({}, r, { expires: brExpires(r.offered), expired: brExpired(r.offered, today) }));
        return json({ ok: true, today, live_days: BR_LIVE_DAYS, rows }, 200, ns);
      }
      if (req.method !== "POST") return json({ ok: false, error: "GET or POST" }, 405, ns);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, ns); }
      const key = String((b && b.key) || ""), act = String((b && b.action) || "");
      // the form digest marks the reports it has told the owner about (n: 1), so each is mentioned once
      if (act === "seen") {
        const keys = Array.isArray(b.keys) ? b.keys.slice(0, 300) : [];
        const byKey = new Map((await brAll(env)).map(r => [r.key, r]));
        let marked = 0;
        for (const k of keys) {
          if (typeof k !== "string" || !BR_KEY_RE.test(k)) continue;
          const r = byKey.get(k);
          if (!r || r.n) continue;
          r.n = 1;
          delete r.key;
          await brPut(env, k, r, now);
          marked++;
        }
        return json({ ok: true, marked }, 200, ns);
      }
      if (!BR_KEY_RE.test(key)) return json({ ok: false, error: "key" }, 400, ns);
      if (act !== "approve" && act !== "reject") return json({ ok: false, error: "action: approve or reject" }, 400, ns);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(key)); } catch (e) { r = null; }
      if (!r || typeof r !== "object") return json({ ok: false, error: "not found" }, 404, ns);
      if (act === "approve") {
        if (r.status !== "pending") return json({ ok: false, error: "already " + r.status }, 409, ns);
        if (brExpired(r.offered, today)) return json({ ok: false, error: "expired" }, 409, ns);
      } else {
        // a reject deletes the record: nothing of it is kept
        await env.SUBS.delete(key);
        return json({ ok: true, key, status: "rejected" }, 200, ns);
      }
      r.status = "approved";
      r.decided_at = now;
      await brPut(env, key, r, now);
      return json({ ok: true, key, status: r.status }, 200, ns);
    }
    // v5.85: the owner marks a paid print or framed print shipped; the buyer email job starts at once.
    // Bearer only; a ?token= in the address is refused outright.
    if (path === "/desk/rp-shipped") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (req.method === "GET") {
        const d = await rpoList(env, 120);
        const rows = (d.orders || []).filter(o => o.status === "paid" && RPO_PRINTS.includes(o.product)).map(rpoShipRow);
        return json({ ok: true, days: 120, stripe: d.stripe, rows }, 200, ns);
      }
      if (req.method !== "POST") return json({ ok: false, error: "GET or POST" }, 405, ns);
      let b = null;
      try { b = await req.json(); } catch (e) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, ns);
      const key = typeof b.key === "string" ? b.key : "";
      if (!RPO_KEY_RE.test(key)) return json({ ok: false, error: "invalid key" }, 400, ns);
      const v = rpoShipCheck(b.carrier, b.tracking);
      if (v.error) return json({ ok: false, error: v.error }, 400, ns);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(key)); } catch (e) { r = null; }
      if (!r || typeof r !== "object" || Array.isArray(r)) return json({ ok: false, error: "not found" }, 404, ns);
      if (!r.paid) return json({ ok: false, error: "not paid" }, 409, ns);
      if (r.kind || !RPO_PRINTS.includes(r.product)) return json({ ok: false, error: r.product === "digital" ? "a digital file does not ship" : "not a print" }, 409, ns);
      if (r.ship_mailed) return json({ ok: false, error: "already shipped, and the buyer was told", shipped: r.shipped || null, ship_mailed: r.ship_mailed }, 409, ns);
      const was = r.shipped || null;
      if (was && was.carrier === v.carrier && was.tracking === v.tracking) return json({ ok: false, error: "already marked shipped", shipped: was }, 409, ns);
      r.shipped = { at: new Date().toISOString(), carrier: v.carrier, tracking: v.tracking };
      await rpoPut(env, key, r);
      const job = await rpoDispatch(env);   // the buyer email goes from the same job as the proof
      await rpoKeepDispatch(env, key, job);
      return json({ ok: true, key, shipped: r.shipped, corrected: !!was, job: job === "started" ? "started" : "later" }, 200, ns);
    }
    // v5.79: sale barn listings. The desk lists and decides them; the cattle auction job reads the live ones.
    // Bearer only; a ?token= in the address is refused outright.
    if (path === "/desk/barn-listings" || path === "/barn-listings/live") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (path === "/barn-listings/live") {
        if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
        let all;
        try { all = await blAll(env); } catch (e) { return json({ ok: false, error: "a listing could not be read; keep what you have" }, 503, ns); }
        return json({ ok: true, listings: all.filter(r => r.status === "approved" && r.known).map(blLiveRow) }, 200, ns);
      }
      if (req.method === "GET") {
        try { return json({ ok: true, rows: await blAll(env) }, 200, ns); }
        catch (e) { return json({ ok: false, error: "a listing could not be read; try again" }, 503, ns); }
      }
      if (req.method !== "POST") return json({ ok: false, error: "GET or POST" }, 405, ns);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, ns); }
      const key = String((b && b.key) || ""), act = String((b && b.action) || "");
      // v5.80: one tap clears the queue of made-up barns and of listings a newer one from the same barn replaces
      if (act === "reject-unknown") {
        const pend = (await blKeys(env)).filter(k => k.status === "pending").sort((x, y) => (x.key < y.key ? 1 : -1));   // newest first
        const seen = new Set();
        let rejected = 0;
        for (const k of pend) {
          const dup = seen.has(k.barn);
          seen.add(k.barn);
          if (dup || typeof own(BL_BARNS, k.barn) !== "string") { await env.SUBS.delete(k.key); rejected++; }
        }
        return json({ ok: true, rejected }, 200, ns);
      }
      if (!key.startsWith(BL_PREFIX) || !FORM_KEY_RE.test(key)) return json({ ok: false, error: "key" }, 400, ns);
      if (act !== "approve" && act !== "reject") return json({ ok: false, error: "action: approve or reject" }, 400, ns);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(key)); } catch (e) { r = null; }
      if (!r || typeof r !== "object" || Array.isArray(r)) return json({ ok: false, error: "not found" }, 404, ns);
      if (act === "reject") {
        // a reject deletes the record: nothing of it is kept, and the page drops it at its next build
        await env.SUBS.delete(key);
        return json({ ok: true, key, status: "rejected" }, 200, ns);
      }
      if (r.status === "approved") return json({ ok: false, error: "already approved" }, 409, ns);
      if (typeof own(BL_BARNS, String(r.barn || "")) !== "string") return json({ ok: false, error: "not a barn on the site" }, 409, ns);
      r.status = "approved";
      r.decided_at = Date.now();
      // kept with no expiry while it shows; one listing per barn, so an older approved one of the same barn goes
      await blPut(env, key, r);
      for (const o of await blKeys(env)) if (o.key !== key && o.status === "approved" && o.barn === r.barn) await env.SUBS.delete(o.key);
      return json({ ok: true, key, status: r.status }, 200, ns);
    }
    // v5.59: the owner's desk (desk.html). Bearer only; a ?token= in the address is refused outright.
    if (path === "/desk" || path === "/desk/ledger") {
      const ns = Object.assign({ "Cache-Control": "no-store" }, ac);
      if (!sig || url.searchParams.has("token")) return json({ ok: false }, 403, ns);
      if (path === "/desk") {
        if (req.method !== "GET") return json({ ok: false, error: "GET only" }, 405, ns);
        return json(await deskBundle(env), 200, ns);
      }
      if (req.method === "GET") return json({ ok: true, rows: await ledgerAll(env) }, 200, ns);
      if (req.method !== "POST") return json({ ok: false, error: "GET or POST" }, 405, ns);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400, ns); }
      const slug = String((b && b.slug) || "").trim().toLowerCase(), period = ledPeriod(b && b.period);
      if (!LED_SLUG_RE.test(slug)) return json({ ok: false, error: "slug: lowercase letters, digits and dashes" }, 400, ns);
      if (!period) return json({ ok: false, error: "period: YYYY-MM" }, 400, ns);
      const key = "led:" + slug + ":" + period;
      if (b.action === "unmark") {
        await env.SUBS.delete(key);
        return json({ ok: true, unmarked: { slug, period }, rows: await ledgerAll(env) }, 200, ns);
      }
      if (b.action !== "mark") return json({ ok: false, error: "action: mark or unmark" }, 400, ns);
      const amount = Number(b.amount), paid_on = ledDay(b.paid_on);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return json({ ok: false, error: "amount: 0 to 100000 dollars" }, 400, ns);
      if (!paid_on) return json({ ok: false, error: "paid_on: YYYY-MM-DD" }, 400, ns);
      if ((await listKeys(env, "led:")).length >= LED_MAX && (await env.SUBS.get(key)) === null) return json({ ok: false, error: "ledger full" }, 409, ns);
      const rec = { slug, period, amount: Math.round(amount * 100) / 100, paid_on, at: new Date().toISOString() };
      await env.SUBS.put(key, JSON.stringify(rec));
      return json({ ok: true, marked: rec, rows: await ledgerAll(env) }, 200, ns);
    }
    if (path === "/rp-gift/issue" && req.method === "POST") {
      if (!sig) return json({ ok: false }, 403, ac);
      const p = await rpgBody(req, RPG_ADMIN_MAX_BYTES);
      if (p.error) return json({ ok: false, error: p.error }, p.status, ac);
      // v5.40: a paid order's card, from the email job: once per order, kept on the order record
      if (p.b.order_key != null) {
        const o = await rpgIssueForOrder(env, p.b);
        return json(o.error ? { ok: false, error: o.error } : o, o.error ? o.status : 200, ac);
      }
      const v = rpgIssueClean(p.b);
      if (v.error) return json({ ok: false, error: v.error }, 400, ac);
      // already_redeemed: the giver gave the address at purchase; the card only announces it.
      const out = await rpgIssue(env, v.rec, p.b.already_redeemed === true ? { status: "redeemed", prepaid: true } : null);
      if (!out) return json({ ok: false, error: "no free code; try again" }, 500, ac);
      return json(out, 200, ac);
    }

    if (path === "/rp-gift/void" && req.method === "POST") {
      if (!sig) return json({ ok: false }, 403, ac);
      const p = await rpgBody(req, RPG_ADMIN_MAX_BYTES);
      if (p.error) return json({ ok: false, error: p.error }, p.status, ac);
      const b = p.b;
      let key = "";
      if (b.code) { const c = rpgNorm(b.code); if (c) key = await rpgKey(env, c); }
      else if (typeof b.key === "string" && RPG_KEY_RE.test(b.key)) key = b.key;
      if (!key) return json({ ok: false, error: "give code or key" }, 400, ac);
      let rec = null;
      try { rec = JSON.parse(await env.SUBS.get(key)); } catch (e) { rec = null; }
      if (!rec) return json({ ok: false, error: "no such card" }, 404, ac);
      if (rec.status === "void") return json({ ok: false, error: "already void", last4: rec.last4 }, 409, ac);
      if (rec.status === "redeemed" && b.force !== true)
        return json({ ok: false, error: "this card was used on " + rpgDay(rec.redeemed_ts) + "; send force:true to void it anyway", last4: rec.last4 }, 409, ac);
      rec.status = "void"; rec.void_ts = Date.now(); rec.void_reason = oneLine(b.reason || "voided", 200);
      const out = { ok: true, voided: rec.last4, order_ref: rec.order_ref };
      if (b.reissue === true) {
        const f = { kind: rec.kind, product: rec.product, order_ref: rec.order_ref, giver: rec.giver || { name: "", email: "" },
          to: rec.to, from_line: rec.from_line, message: rec.message, lock: rec.lock, ships: rec.ships };
        const n = await rpgIssue(env, f, { replaces: rec.last4 });
        if (!n) return json({ ok: false, error: "no free code; nothing was voided" }, 500, ac);
        rec.replaced_by = n.last4;
        Object.assign(out, { code: n.code, card_url: n.card_url, no: n.no, last4: n.last4, key: n.key, status: n.status, ships: n.ships });
      }
      await env.SUBS.put(key, JSON.stringify(rec));
      return json(out, 200, ac);
    }

    if (path === "/rp-gift/find" && req.method === "GET") {
      if (!sig) return json({ ok: false }, 403, ac);
      const ref = String(url.searchParams.get("order_ref") || "").trim();
      const em = String(url.searchParams.get("email") || "").trim().toLowerCase();
      let idx = "";
      if (ref && RPG_REF_RE.test(ref)) idx = "rpg-ref:" + ref;
      else if (em && EMAIL_RE.test(em)) idx = "rpg-by:" + await hmac16("rp-gift-by|" + em, env.UNSUB_SECRET);
      if (!idx) return json({ ok: false, error: "give order_ref or email" }, 400, ac);
      let keys = [];
      try { keys = JSON.parse(await env.SUBS.get(idx)) || []; } catch (e) { keys = []; }
      const cards = [];
      for (const k of Array.isArray(keys) ? keys : []) {
        if (typeof k !== "string" || !RPG_KEY_RE.test(k)) continue;
        let r = null;
        try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
        if (!r) continue;
        cards.push({ key: k, no: r.no, last4: r.last4, status: r.status, kind: r.kind, product: r.product, to: r.to,
          order_ref: r.order_ref, ships: r.ships, issued_on: rpgDay(r.issued_ts), redeemed_on: rpgDay(r.redeemed_ts),
          void_reason: r.void_reason, replaces: r.replaces || null, replaced_by: r.replaced_by || null });
      }
      return json({ ok: true, cards }, 200, ac);
    }

    // The printable card's data: only with k, the card link's own signature,
    // so a guessed code cannot read the giver's message.
    if (path === "/rp-gift/card" && req.method === "GET") {
      const c = Object.assign({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }, cors(req));
      if (!rpgMemOk(req)) return json({ ok: false, error: "too many requests; try again later" }, 429, c);
      const code = rpgNorm(url.searchParams.get("c"));
      const k = String(url.searchParams.get("k") || "").toLowerCase();
      const miss = () => { rpgMemMiss(req); return json({ ok: false, error: "not found" }, 404, c); };
      if (!code || !/^[0-9a-f]{16}$/.test(k) || !safeEq(k, await rpgCardK(env, code))) return miss();
      let rec = null;
      try { rec = JSON.parse(await env.SUBS.get(await rpgKey(env, code))); } catch (e) { rec = null; }
      if (!rec) return miss();
      return json(Object.assign({ ok: true, code, no: rec.no, message: rec.message || "", issued_on: rpgDay(rec.issued_ts) }, rpgPublic(rec)), 200, c);
    }

    // Public: publicGate has run (both are in PUBLIC_POSTS). Every try counts
    // toward RATE; an unknown code also counts toward the per-isolate miss cap,
    // past which even a real code answers 429 until the hour turns.
    if (path === "/rp-gift/check" && req.method === "POST") {
      const c = cors(req);
      if (!rpgMemOk(req)) return json({ ok: false, error: "too many requests; try again later" }, 429, c);
      const p = await rpgBody(req, RPG_MAX_BYTES);
      if (p.error) return json({ ok: false, error: p.error }, p.status, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const code = rpgNorm(p.b.code);
      let rec = null;
      if (code) try { rec = JSON.parse(await env.SUBS.get(await rpgKey(env, code))); } catch (e) { rec = null; }
      if (!rec) { rpgMemMiss(req); return json({ ok: false, error: "We don't know that code. Check it against the card." }, 404, c); }
      return json(Object.assign({ ok: true, code }, rpgPublic(rec)), 200, c);
    }

    // Single use. KV has no compare-and-swap, so: refuse anything not issued,
    // write status "pending" with a fresh redeem_key, read it back, and go on
    // only if the key is still ours. Two redeems at one edge cannot both pass;
    // two at different edges inside KV's propagation window (up to about a
    // minute) could. Both orders then carry the same gift_card in the digest,
    // which flags it, and the owner honours the first.
    if (path === "/rp-gift/redeem" && req.method === "POST") {
      const c = cors(req);
      if (!rpgMemOk(req)) return json({ ok: false, error: "too many requests; try again later" }, 429, c);
      const p = await rpgBody(req, RPG_REDEEM_MAX_BYTES);
      if (p.error) return json({ ok: false, error: p.error }, p.status, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const b = p.b, code = rpgNorm(b.code);
      const key = code ? await rpgKey(env, code) : "";
      let rec = null;
      if (key) try { rec = JSON.parse(await env.SUBS.get(key)); } catch (e) { rec = null; }
      if (!rec) { rpgMemMiss(req); return json({ ok: false, error: "We don't know that code. Check it against the card." }, 404, c); }
      if (rec.status === "void") return json({ ok: false, error: "This card is no longer active. Write to sig@agsist.com." }, 410, c);
      if (rpgPrepaid(rec)) return json({ ok: false, error: "This gift is already paid for and on its way. There is nothing to fill in." }, 409, c);   // v5.40
      if (rec.status === "redeemed") return json({ ok: false, error: "This card was used on " + rpgDay(rec.redeemed_ts) + "." }, 409, c);
      if (rec.status === "pending" && Date.now() - (rec.pending_ts || 0) <= RPG_PENDING_MS)
        return json({ ok: false, error: "This card is being used right now. Try again in two minutes." }, 409, c);
      const choice = b.choice == null || b.choice === "" ? rec.product : b.choice;
      const v = formClean("rain-print-order", Object.assign({}, b, { choice, gift: "", gift_january: "" }));
      if (v.error) return json({ ok: false, error: v.error }, 400, c);
      // v5.26: an RPS-<id> reference stands for its full design code
      let fullCode = v.rec.design_code || "";
      const rpsRef = /^(?:GIFT-)?RPS-([0-9A-Za-z]{5,8})$/.exec(fullCode);
      if (rpsRef) {
        const id = rpsId(rpsRef[1]), got = id ? await env.SUBS.get("rps:" + id) : null;
        fullCode = typeof got === "string" && rpsCodeOk(got) ? got : "";
      }
      if (rec.lock && !rpgLockOk(rec.lock, fullCode))
        return json({ ok: false, error: rec.lock.edit === "name" ? "This card is for the design the giver chose; only the name line can change." : "This card is for the design the giver chose." }, 400, c);
      const mine = [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join("");
      rec.status = "pending"; rec.pending_ts = Date.now(); rec.redeem_key = mine;
      await env.SUBS.put(key, JSON.stringify(rec));
      let back = null;
      try { back = JSON.parse(await env.SUBS.get(key)); } catch (e) { back = null; }
      if (!back || back.redeem_key !== mine) return json({ ok: false, error: "This card is being used right now. Try again in two minutes." }, 409, c);
      const ts = Date.now(), up = RPG_RANK[v.rec.choice] > RPG_RANK[rec.product];
      const post = Object.assign({ kind: "rain-print-order", ts, n: 0 }, v.rec, {
        gift_card: "RP-\u2026-" + rec.last4 + " (No. " + rec.no + ")", gift_card_paid: rec.product,
        gift_card_order: rec.order_ref, gift_card_from: rec.from_line || (rec.giver && rec.giver.name) || "" });
      if (up) post.gift_card_upgrade = "yes";
      if (!post.logo && rpsRef && fullCode) { const lg = rplFromCode(fullCode); if (lg) post.logo = lg; }   // v5.26
      // One marker per redeem that got this far; a second one means the race
      // above was lost, and the digest says so in red.
      const used = "rpg-used:" + key.slice(4) + ":";
      await env.SUBS.put(used + ts + ":" + mine, "", { expirationTtl: FORM_TTL_S });
      try { if ((await env.SUBS.list({ prefix: used, limit: 10 })).keys.length > 1) post.gift_card_twice = "yes"; } catch (e) { /* the digest still compares */ }
      if (rec.ships === "january") { post.gift_january = "yes"; if (rec.to) post.gift_to = rec.to; }
      const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
      const fkey = "form:rain-print-order:" + ts + ":" + rnd;
      await env.SUBS.put(fkey, JSON.stringify(post), { expirationTtl: FORM_TTL_S });
      if (post.logo) await rplKeep(env, post.logo);   // v5.23
      rec.status = "redeemed"; rec.redeemed_ts = ts; rec.form_key = fkey; delete rec.pending_ts;
      await env.SUBS.put(key, JSON.stringify(rec));
      return json({ ok: true, redeemed_on: rpgDay(ts), ships: rec.ships, product: rec.product, choice: v.rec.choice, upgrade: up }, 200, c);
    }

    // ---------- v5.36: Rain Print order records ----------
    // POST /rp-order: publicGate (Origin, JSON) has already run (PUBLIC_POSTS).
    if (path === "/rp-order" && req.method === "POST") {
      const c = cors(req);
      if (Number(req.headers.get("Content-Length") || 0) > RPO_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let raw = "";
      try { raw = await req.text(); } catch (e) { raw = ""; }
      if (raw.length > RPO_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let b = null;
      try { b = JSON.parse(raw); } catch (e) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, c);
      const v = rpoClean(b);
      if (v.error) return json({ ok: false, error: v.error }, 400, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const ts = Date.now();
      const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
      await env.SUBS.put("rpo:" + ts + ":" + rnd, JSON.stringify(Object.assign({ ts }, v.rec)), { expirationTtl: RPO_TTL_S });
      return json({ ok: true }, 200, c);
    }
    // The owner only: Bearer LIST_TOKEN, never ?token=. The Today page on agsist.com reads these.
    if (path === "/rp-order/list" && req.method === "GET") {
      if (!sig) return json({ ok: false }, 403, ac);
      const d = Number(url.searchParams.get("days") || 14);
      const days = Number.isFinite(d) ? Math.min(120, Math.max(1, Math.floor(d))) : 14;
      const out = await rpoList(env, days);
      return json(Object.assign({ ok: true, days }, out), 200, Object.assign({ "Cache-Control": "no-store" }, ac));
    }
    // The watchdog's last run (counts and problem names only). Bearer only.
    if (path === "/watchdog" && req.method === "GET") {
      if (!sig) return json({ ok: false }, 403, ac);
      let last = null;
      try { last = JSON.parse(await env.SUBS.get(WD_LAST)); } catch (e) { last = null; }
      return json({ ok: true, last }, 200, Object.assign({ "Cache-Control": "no-store" }, ac));
    }
    // v5.36: the buyer's "here's your print" email went out for this paid record (scripts/rp_buyer_email.py).
    // Only the time and the session id are kept; never the address it went to.
    // v5.36: Stripe's webhook. Not a browser post (no Origin): the signature is the gate.
    if (path === "/rp-order/stripe" && req.method === "POST") {
      if (typeof env.STRIPE_WEBHOOK_SECRET !== "string" || !env.STRIPE_WEBHOOK_SECRET) return json({ ok: false, error: "not set up" }, 503);
      if (Number(req.headers.get("Content-Length") || 0) > RPO_WH_MAX_BYTES) return json({ ok: false, error: "too large" }, 413);
      let raw = "";
      try { raw = await req.text(); } catch (e) { raw = ""; }
      if (raw.length > RPO_WH_MAX_BYTES) return json({ ok: false, error: "too large" }, 413);
      const why = await stripeSigProblem(req.headers.get("Stripe-Signature"), raw, env.STRIPE_WEBHOOK_SECRET, Math.floor(Date.now() / 1000));
      if (why) return json({ ok: false, error: why }, 400);
      let ev = null;
      try { ev = JSON.parse(raw); } catch (e) { ev = null; }
      const x = ev && ev.data && ev.data.object;
      if (!x || typeof x !== "object") return json({ ok: false, error: "bad event" }, 400);
      const type = String(ev.type || "");
      const paid = (type === "checkout.session.completed" && x.payment_status === "paid") || type === "checkout.session.async_payment_succeeded";
      if (!paid) return json({ ok: true, ignored: type }, 200);
      const done = await rpoWebhookSession(env, x);
      if (done.error) return json({ ok: false, error: done.error }, 400);
      if (done.already) return json({ ok: true, already: true }, 200);
      const job = await rpoDispatch(env);
      if (done.key) await rpoKeepDispatch(env, done.key, job);
      return json({ ok: true, job }, 200);
    }
    // v5.37: the buyer approves the proof (rain-print-approve.html posts {k, t}). publicGate has run.
    // Idempotent: a second approve answers already with the first time.
    if (path === "/rp-order/approve" && req.method === "POST") {
      const c = Object.assign({ "Cache-Control": "no-store" }, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      let b = null;
      try { b = JSON.parse((await req.text()).slice(0, 2048)); } catch (e) { b = null; }
      const k = b && typeof b.k === "string" ? b.k : "", t = b && typeof b.t === "string" ? b.t : "";
      if (!RPO_KEY_RE.test(k) || !safeEq(t, await rpoApproveToken(env, k))) return json({ ok: false, error: "bad link" }, 403, c);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r || !r.paid) return json({ ok: false, error: "not found" }, 404, c);
      if (r.approved) return json({ ok: true, already: true, at: r.approved.at, product: r.product }, 200, c);
      r.approved = { at: new Date().toISOString() };
      await rpoPut(env, k, r);
      const job = await rpoDispatch(env);   //  alert goes out from the same email job
      await rpoKeepDispatch(env, k, job);
      return json({ ok: true, already: false, at: r.approved.at, product: r.product, job: job === "started" ? "started" : "later" }, 200, c);
    }
    // v5.36: the owner's order alert went out for this paid record (scripts/rp_buyer_email.py), once.
    // v5.37: /rp-order/approved-alerted, the same for his "approved, make it" alert.
    // v5.40: /rp-order/gift-mailed, the buyer's gift card email (only once the card is on the record).
    // v5.66: /rp-order/guarded, the hourly paid-unmailed guard acted on this order (scripts/rp_design_email.py), once.
    // v5.85: /rp-order/ship-mailed, the buyer's "on its way" email, only for the tracking number the sender holds.
    if ((path === "/rp-order/mailed" || path === "/rp-order/alerted" || path === "/rp-order/approved-alerted" || path === "/rp-order/gift-mailed" || path === "/rp-order/guarded" || path === "/rp-order/ship-mailed") && req.method === "POST") {
      const what = { "/rp-order/mailed": "mailed", "/rp-order/alerted": "alerted", "/rp-order/approved-alerted": "approved_alerted", "/rp-order/gift-mailed": "gift_mailed", "/rp-order/guarded": "guarded", "/rp-order/ship-mailed": "ship_mailed" }[path];
      if (!sig) return json({ ok: false }, 403, ac);
      let b = null;
      try { b = await req.json(); } catch (e) { b = null; }
      const k = b && b.key;
      if (typeof k !== "string" || !RPO_KEY_RE.test(k)) return json({ ok: false, error: "invalid key" }, 400, ac);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r) return json({ ok: false, error: "not found" }, 404, ac);
      if (!r.paid) return json({ ok: false, error: "not paid" }, 409, ac);
      if (what === "approved_alerted" && !r.approved) return json({ ok: false, error: "not approved" }, 409, ac);
      if (what === "gift_mailed" && !(r.gift_card && r.gift_card.code)) return json({ ok: false, error: "no gift card yet" }, 409, ac);
      if (what === "ship_mailed" && !(r.shipped && r.shipped.tracking)) return json({ ok: false, error: "not shipped" }, 409, ac);
      if (r[what]) return json({ ok: true, already: true, [what]: r[what] }, 200, ac);
      if (what === "ship_mailed" && String(b.tracking || "") !== r.shipped.tracking) return json({ ok: false, error: "tracking changed" }, 409, ac);
      r[what] = { at: new Date().toISOString(), session: String(r.paid.session || "") };
      if (what === "ship_mailed") r[what].tracking = r.shipped.tracking;
      await rpoPut(env, k, r);
      return json({ ok: true, already: false, [what]: r[what] }, 200, ac);
    }
    // v5.38: the files email for an approved digital file went out (or the owner sends them by hand), once.
    if (path === "/rp-order/delivered" && req.method === "POST") {
      if (!sig) return json({ ok: false }, 403, ac);
      let b = null;
      try { b = await req.json(); } catch (e) { b = null; }
      const k = b && b.key, how = b && b.how === "hand" ? "hand" : "email";
      if (typeof k !== "string" || !RPO_KEY_RE.test(k)) return json({ ok: false, error: "invalid key" }, 400, ac);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r) return json({ ok: false, error: "not found" }, 404, ac);
      if (!r.paid) return json({ ok: false, error: "not paid" }, 409, ac);
      if (r.product !== "digital") return json({ ok: false, error: "not a digital file" }, 409, ac);
      if (!r.approved) return json({ ok: false, error: "not approved" }, 409, ac);
      if (r.delivered) return json({ ok: true, already: true, delivered: r.delivered }, 200, ac);
      r.delivered = { at: new Date().toISOString(), session: String(r.paid.session || ""), how };
      await rpoPut(env, k, r);
      return json({ ok: true, already: false, delivered: r.delivered }, 200, ac);
    }
    // ---------- v5.43: Email me this design ----------
    // POST /rp-remind: publicGate (Origin, JSON) has already run (PUBLIC_POSTS).
    if (path === "/rp-remind" && req.method === "POST") {
      const c = cors(req);
      let raw = "";
      try { raw = await req.text(); } catch (e) { raw = ""; }
      if (raw.length > RPR_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let b = null;
      try { b = JSON.parse(raw); } catch (e) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, c);
      if (b._gotcha) return json({ ok: true }, 200, c);
      const email = String(b.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email) || email.length > 254) return json({ ok: false, error: "invalid email" }, 400, c);
      const code = typeof b.code === "string" ? b.code : "";
      if (code.startsWith("GIFT-") || !rpsCodeOk(code)) return json({ ok: false, error: "invalid code" }, 400, c);
      const ref = typeof b.ref === "string" && b.ref && b.ref !== code ? b.ref : "";
      if (ref && (!rpoRefOk(ref) || ref.startsWith("GIFT-"))) return json({ ok: false, error: "invalid ref" }, 400, c);
      const k = await rprKey(env, email, code);
      if (await env.SUBS.get(k)) return json({ ok: true, dup: true }, 200, c);
      if ((await listKeys(env, k.slice(0, 21))).length >= RPR_MAX_PER_EMAIL)
        return json({ ok: false, error: "too many designs for this address" }, 400, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      await rprPut(env, k, { email, code, ref, ts: Date.now(), src: String(b.source || "").slice(0, 60), sent: null, reminded: null, done: null });
      if (subBool(b.daily) === true) await putSub(env, email, String(b.source || "").slice(0, 60));
      const job = await rprDispatch(env);
      return json({ ok: true, job: job === "started" ? "started" : "later" }, 200, c);
    }
    if (path === "/rp-remind/list" && req.method === "GET") {
      if (!sig) return json({ ok: false }, 403, ac);
      const rows = [];
      for (const k of await listKeys(env, "rpr:")) {
        let r = null;
        try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
        if (!r || typeof r !== "object") continue;
        rows.push(Object.assign({ key: k }, r, { stop_t: await rprStopToken(env, k) }));
      }
      return json({ ok: true, rows }, 200, Object.assign({ "Cache-Control": "no-store" }, ac));
    }
    if (path === "/rp-remind/mark" && req.method === "POST") {
      if (!sig) return json({ ok: false }, 403, ac);
      let b = null;
      try { b = await req.json(); } catch (e) { b = null; }
      const k = b && b.key, stage = b && b.stage;
      if (typeof k !== "string" || !RPR_KEY_RE.test(k) || !RPR_STAGES.includes(stage)) return json({ ok: false, error: "bad args" }, 400, ac);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r) return json({ ok: false, error: "not found" }, 404, ac);
      if (r[stage]) return json({ ok: true, already: true, [stage]: r[stage] }, 200, ac);
      // after done, no reminder: a stop or a paid order wins over a job that was already running
      if (stage === "reminded" && r.done) return json({ ok: true, already: true, done: r.done }, 200, ac);
      r[stage] = stage === "done" ? { at: new Date().toISOString(), why: oneLine(b.why, 40) } : { at: new Date().toISOString() };
      await rprPut(env, k, r);
      return json({ ok: true, already: false, [stage]: r[stage] }, 200, ac);
    }
    if (path === "/rp-remind/stop" && (req.method === "GET" || req.method === "POST")) {
      const k = url.searchParams.get("k") || "", t = url.searchParams.get("t") || "";
      if (!RPR_KEY_RE.test(k) || !safeEq(t, await rprStopToken(env, k))) return stopInvalid();
      if (req.method === "GET") {
        return htmlPage("Stop the reminder about this Rain Print?",
          "<form method=\"POST\" action=\"/rp-remind/stop?k=" + encodeURIComponent(k) + "&t=" + encodeURIComponent(t) + "\">" +
          "<button type=\"submit\" style=\"font:inherit;padding:10px 22px;cursor:pointer\">Yes, stop it</button></form>" +
          "<p style=\"color:#666\">Nothing happens until you press the button. Your design link still works.</p>");
      }
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (r && !r.done) { r.done = { at: new Date().toISOString(), why: "stopped" }; await rprPut(env, k, r); }
      return htmlPage("Stopped. No reminder about this one.");
    }
    // v5.36: for the buyer email only (scripts/rp_buyer_email.py): the one paid session's livemode and
    // buyer address, read from Stripe now and handed back. Nothing is stored or logged here.
    if (path === "/rp-order/buyer" && req.method === "GET") {
      if (!sig) return json({ ok: false }, 403, ac);
      const k = String(url.searchParams.get("key") || "");
      if (!RPO_KEY_RE.test(k)) return json({ ok: false, error: "invalid key" }, 400, ac);
      let r = null;
      try { r = JSON.parse(await env.SUBS.get(k)); } catch (e) { r = null; }
      if (!r || !r.paid || !r.paid.session) return json({ ok: false, error: "not paid" }, 409, ac);
      if (typeof env.STRIPE_READ_KEY !== "string" || !env.STRIPE_READ_KEY) return json({ ok: false, error: "no key" }, 503, ac);
      const sr = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(r.paid.session),
        { headers: { Authorization: "Bearer " + env.STRIPE_READ_KEY } });
      if (!sr.ok) return json({ ok: false, error: "stripe HTTP " + sr.status }, 502, ac);
      const x = await sr.json();
      const email = String((x && x.customer_details && x.customer_details.email) || "").trim();
      return json({ ok: true, livemode: !(x && x.livemode === false), email }, 200, Object.assign({ "Cache-Control": "no-store" }, ac));
    }
    if (path === "/rp-order/serial" && req.method === "POST") {
      if (!sig) return json({ ok: false }, 403, ac);
      let b = null;
      try { b = await req.json(); } catch (e) { b = null; }
      const last = b && b.last;
      if (!Number.isInteger(last) || last < 0 || last > 999999) return json({ ok: false, error: "last must be a whole number, 0 or more" }, 400, ac);
      await env.SUBS.put("rpo-serial", JSON.stringify({ last }));
      return json({ ok: true, serial_last: last, next: last + 1 }, 200, ac);
    }

    // ---------- v5.20: the elevator portal ----------
    // The owner only. Bearer LIST_TOKEN, never ?token= (sig, from the gift card block above).
    if (path.startsWith("/elev/admin/")) {
      if (!sig) return json({ ok: false }, 403, ac);
      if (path === "/elev/admin/list" && req.method === "GET") {
        const out = [];
        for (const k of await listKeys(env, "elev:")) {
          const r = await elevGet(env, k.slice(5));
          if (r) out.push(r);
        }
        out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
        return json({ ok: true, elevators: out }, 200, Object.assign({ "Cache-Control": "no-store" }, ac));
      }
      // v5.21: requests from list-your-elevator, for the Requests list on elev-admin.html.
      if (path === "/elev/admin/requests" && req.method === "GET") {
        const out = [];
        for (const k of await listKeys(env, "form:elevator-listing:")) {
          try {
            const r = JSON.parse(await env.SUBS.get(k));
            if (!r) continue;
            r.key = k;
            if (!EL_REQ_STATUS.includes(r.status)) r.status = "pending";
            out.push(r);
          } catch (e) { /* skip */ }
        }
        out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
        return json({ ok: true, requests: out }, 200, Object.assign({ "Cache-Control": "no-store" }, ac));
      }
      // v5.34: a board the owner pasted by hand. Its own size cap, larger than elevBody's.
      if (path === "/elev/admin/paste" && req.method === "POST") {
        if (Number(req.headers.get("Content-Length") || 0) > PASTE_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, ac);
        let raw = "";
        try { raw = await req.text(); } catch (e) { raw = ""; }
        if (raw.length > PASTE_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, ac);
        let b = null;
        try { b = JSON.parse(raw); } catch (e) { b = null; }
        if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, ac);
        const v = pasteClean(b);
        if (v.error) return json({ ok: false, error: v.error }, 400, ac);
        const meta = PASTE_SITES[v.site];
        const rec = { site: v.site, name: meta.name, page: meta.page, source: meta.source,
                      pastedAt: new Date().toISOString(), locations: v.locations, rows: v.rows };
        await env.SUBS.put("paste:" + v.site, JSON.stringify(rec));
        return json({ ok: true, site: v.site, pastedAt: rec.pastedAt, rows: v.rows, locations: v.locations.length }, 200, ac);
      }
      if (req.method !== "POST") return json({ ok: false, error: "not found" }, 404, ac);
      const p = await elevBody(req);
      if (p.error) return json({ ok: false, error: p.error }, p.status, ac);
      const b = p.b;
      if (path === "/elev/admin/create") {
        const v = elevCreateClean(b);
        if (v.error) return json({ ok: false, error: v.error }, 400, ac);
        if (await env.SUBS.get("elev:" + v.rec.id) !== null) return json({ ok: false, error: "that id is taken" }, 409, ac);
        await env.SUBS.put("elev:" + v.rec.id, JSON.stringify(v.rec));
        const link = await elevSetKey(env, v.rec.id);
        return json({ ok: true, id: v.rec.id, link }, 200, ac);
      }
      if (path === "/elev/admin/request") {
        const key = typeof b.key === "string" ? b.key : "";
        if (!key.startsWith("form:elevator-listing:") || !FORM_KEY_RE.test(key)) return json({ ok: false, error: "no such request" }, 404, ac);
        const raw = await env.SUBS.get(key);
        let r = null;
        try { r = JSON.parse(raw); } catch (e) { r = null; }
        if (!r) return json({ ok: false, error: "no such request" }, 404, ac);
        const status = String(b.status || "");
        if (!EL_REQ_STATUS.includes(status)) return json({ ok: false, error: "status must be pending, created or dismissed" }, 400, ac);
        const lid = typeof b.id === "string" ? b.id.trim() : "";
        if (lid && (status !== "created" || !ELEV_ID_RE.test(lid) || lid.length > 60)) return json({ ok: false, error: "invalid id" }, 400, ac);
        r.status = status; r.status_ts = Date.now();
        if (lid) r.elev_id = lid; else delete r.elev_id;
        // Keep the original one-year expiry; a put without one would drop it.
        const exp = Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor((r.ts || Date.now()) / 1000) + FORM_TTL_S);
        await env.SUBS.put(key, JSON.stringify(r), { expiration: exp });
        return json({ ok: true, key, status, id: r.elev_id || null }, 200, ac);
      }
      const id = typeof b.id === "string" ? b.id.trim() : "";
      const rec = ELEV_ID_RE.test(id) ? await elevGet(env, id) : null;
      if (!rec) return json({ ok: false, error: "no such elevator" }, 404, ac);
      if (path === "/elev/admin/rekey") {
        const link = await elevSetKey(env, id);
        return json({ ok: true, id, link }, 200, ac);
      }
      if (path === "/elev/admin/active") {
        if (typeof b.active !== "boolean") return json({ ok: false, error: "active must be true or false" }, 400, ac);
        rec.active = b.active;
        await env.SUBS.put("elev:" + id, JSON.stringify(rec));
        return json({ ok: true, id, active: rec.active }, 200, ac);
      }
      return json({ ok: false, error: "not found" }, 404, ac);
    }

    // The elevator's own page. publicGate (Origin, JSON) has already run.
    if ((path === "/elev/me" || path === "/elev/save") && req.method === "POST") {
      const c = Object.assign({ "Cache-Control": "no-store" }, cors(req));
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const p = await elevBody(req);
      if (p.error) return json({ ok: false, error: p.error }, p.status, c);
      const b = p.b;
      const found = await elevByKey(env, b.k);
      if (found.error) return json({ ok: false, error: found.error }, found.status, c);
      const rec = found.rec;
      if (path === "/elev/me") return json({ ok: true, record: elevPublic(rec) }, 200, c);
      // Every field is checked before anything is stored.
      const set = {};
      if (b.bids !== undefined) { const v = elevBids(b.bids); if (v.error) return json({ ok: false, error: v.error }, 400, c); set.bids = v.v; }
      if (b.hours !== undefined) { const v = elevHours(b.hours); if (v.error) return json({ ok: false, error: v.error }, 400, c); set.hours = v.v; }
      if (b.contact !== undefined) { const v = elevContact(b.contact); if (v.error) return json({ ok: false, error: v.error }, 400, c); set.contact = v.v; }
      if (b.note !== undefined) {
        if (b.note !== null && typeof b.note !== "string") return json({ ok: false, error: "invalid note" }, 400, c);
        const t = oneLine(b.note || "", ELEV_NOTE_MAX + 1);
        if (t.length > ELEV_NOTE_MAX) return json({ ok: false, error: "note too long (" + ELEV_NOTE_MAX + " at most)" }, 400, c);
        set.note = t || null;
      }
      /* v5.50: WHEN IT WAS TYPED, NOT WHEN IT ARRIVED. A save kept on the
         elevator's phone while this worker was blocked (agsist.com/post,
         components/outbox.js) comes later with entered_at, the time the
         manager pressed Save. That time is what is stored and shown, so a
         late price reads as old ("Updated 6:10 AM Wed"), never as new. A
         save typed before the listing's newest change is refused (409,
         nothing stored): a delayed save never overwrites a newer one. No
         entered_at: now, as before. */
      const nowMs = Date.now();
      let atMs = nowMs;
      if (b.entered_at !== undefined && b.entered_at !== null) {
        const t = typeof b.entered_at === "number" ? b.entered_at : Date.parse(String(b.entered_at));
        if (!Number.isFinite(t) || t < nowMs - ELEV_LATE_MAX_MS) return json({ ok: false, error: "entered_at is not a time in the last 31 days" }, 400, c);
        atMs = Math.min(t, nowMs);   // a phone clock ahead of ours never dates a save in the future
      }
      const newest = Math.max(Date.parse(rec.bids_updated_at || "") || 0, Date.parse(rec.info_updated_at || "") || 0);
      if (atMs < newest) return json({ ok: false, error: "A newer save from this elevator is already posted, so this older one was not used.", newer: true, record: elevPublic(rec) }, 409, c);
      if (b.closed_today !== undefined) {
        if (typeof b.closed_today !== "boolean") return json({ ok: false, error: "closed_today must be true or false" }, 400, c);
        set.closed_until = b.closed_today ? elevEndOfDayCT(atMs) : null;
      }
      const noChange = b.no_change === true;
      if (!Object.keys(set).length && !noChange) return json({ ok: false, error: "nothing to save" }, 400, c);
      const now = new Date(atMs).toISOString();
      let bidsMoved = noChange, infoMoved = false;
      for (const f of Object.keys(set)) {
        if (JSON.stringify(set[f]) === JSON.stringify(rec[f] === undefined ? null : rec[f])) continue;
        rec[f] = set[f];
        if (f === "bids") bidsMoved = true; else infoMoved = true;
      }
      if (bidsMoved) rec.bids_updated_at = now;
      if (infoMoved) rec.info_updated_at = now;
      if (bidsMoved || infoMoved) await env.SUBS.put("elev:" + rec.id, JSON.stringify(rec));
      return json({ ok: true, record: elevPublic(rec) }, 200, c);
    }

    // Public: every listing that is turned on, never an email or a key.
    // v5.34: what the owner pasted, public: the elevator's own posted numbers.
    if (path.startsWith("/elev/paste/") && req.method === "GET") {
      const site = path.slice("/elev/paste/".length);
      const h = Object.assign({ "Cache-Control": "public, max-age=60" }, cors(req));
      if (!own(PASTE_SITES, site)) return json({ ok: false, error: "unknown site" }, 404, h);
      let rec = null;
      try { rec = JSON.parse(await env.SUBS.get("paste:" + site)); } catch (e) { rec = null; }
      if (!rec) return json({ ok: false, error: "nothing pasted yet" }, 404, h);
      return json(Object.assign({ ok: true }, rec), 200, h);
    }
    if (path === "/elev/paste-status" && req.method === "GET") {
      const out = {};
      for (const site of Object.keys(PASTE_SITES)) {
        let rec = null;
        try { rec = JSON.parse(await env.SUBS.get("paste:" + site)); } catch (e) { rec = null; }
        out[site] = rec ? { name: rec.name, page: rec.page, pastedAt: rec.pastedAt, rows: rec.rows, locations: rec.locations.length }
                        : { name: PASTE_SITES[site].name, page: PASTE_SITES[site].page, pastedAt: null, rows: 0, locations: 0 };
      }
      return json({ ok: true, sites: out }, 200, Object.assign({ "Cache-Control": "public, max-age=60" }, cors(req)));
    }
    if (path === "/elev/feed" && req.method === "GET") {
      const out = [];
      for (const k of await listKeys(env, "elev:")) {
        const r = await elevGet(env, k.slice(5));
        if (r && r.active === true) out.push(elevPublic(r));
      }
      out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      return json({ ok: true, generated_at: new Date().toISOString(), elevators: out }, 200,
        Object.assign({ "Cache-Control": "public, max-age=60" }, cors(req)));
    }

    // ---------- v5.8: the site's own forms ----------
    if (path === "/form" && req.method === "POST") {
      const c = cors(req);
      // v5.13: the Origin check that was here is now publicGate, for every public POST.
      if (Number(req.headers.get("Content-Length") || 0) > FORM_MAX_BYTES)
        return json({ ok: false, error: "too large" }, 413, c);
      let raw = "";
      try { raw = await req.text(); } catch (e) { raw = ""; }
      if (raw.length > FORM_MAX_BYTES) return json({ ok: false, error: "too large" }, 413, c);
      let b = null;
      try { b = JSON.parse(raw); } catch (e) { b = null; }
      if (!b || typeof b !== "object" || Array.isArray(b)) return json({ ok: false, error: "bad json" }, 400, c);
      if (b._gotcha) return json({ ok: true }, 200, c);
      const kind = String(b.kind || "");
      // v5.76: a bid a farmer reports: its own rules, its own key, never the form digest
      if (kind === BR_KIND) {
        const now = Date.now(), v = brClean(b, now);
        if (v.error) return json({ ok: false, error: v.error }, 400, c);
        if (!(await formRateOk(req, env))) return json({ ok: false, error: "too many posts; try again in an hour" }, 429, c);
        const slow = await rateLimit(req, env, path);
        if (slow) return slow;
        if ((await brPendingCount(env, now)) >= BR_PENDING_MAX)
          return json({ ok: false, error: "too many reports are waiting to be checked; please try again tomorrow" }, 429, c);
        if (!(await brElevDayOk(env, v.rec.elev, now))) return json({ ok: false, error: "enough reports for this elevator today" }, 429, c);
        const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
        await brPut(env, "bidr:" + now + ":" + rnd, Object.assign({ kind: BR_KIND, ts: now, status: "pending" }, v.rec), now);
        return json({ ok: true }, 200, c);
      }
      if (!Object.prototype.hasOwnProperty.call(FORM_KINDS, kind)) return json({ ok: false, error: "unknown form" }, 400, c);
      const v = formClean(kind, b);
      if (v.error) return json({ ok: false, error: v.error }, 400, c);
      // v5.79: a barn listing: everyone together may post 3 a day for one barn, and at most 100 wait for the desk
      if (kind === BL_KIND) {
        if (!(await formRateOk(req, env))) return json({ ok: false, error: "too many posts; try again in an hour" }, 429, c);
        const slow = await rateLimit(req, env, path);
        if (slow) return slow;
        if ((await blCounts(env)).pending >= BL_PENDING_MAX)
          return json({ ok: false, error: "too many listings are waiting to be checked; please try again tomorrow" }, 429, c);
        if (!(await blBarnDayOk(env, v.rec.barn, Date.now()))) return json({ ok: false, error: "enough posts for this barn today" }, 429, c);
        const ts = Date.now();
        const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
        await blPut(env, BL_PREFIX + ts + ":" + rnd, Object.assign({ kind, ts, n: 0 }, v.rec));
        return json({ ok: true }, 200, c);
      }
      if (kind === "sponsor-feedback") {
        const sf = await sponsorFeedback(env, b, v.rec);
        if (sf.error) return json({ ok: false, error: sf.error }, 400, c);
      }
      if (!(await formRateOk(req, env))) return json({ ok: false, error: "too many posts; try again in an hour" }, 429, c);
      const slow = await rateLimit(req, env, path);
      if (slow) return slow;
      const ts = Date.now();
      const rnd = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, "0")).join("");
      await env.SUBS.put("form:" + kind + ":" + ts + ":" + rnd,
        JSON.stringify(Object.assign({ kind, ts, n: 0 }, v.rec)), { expirationTtl: FORM_TTL_S });
      if (v.rec.logo) await rplKeep(env, v.rec.logo);   // v5.23
      return json({ ok: true }, 200, c);
    }

    if (path === "/form-list" && req.method === "GET") {
      if (!authed) return json({ ok: false }, 403);
      const kind = String(url.searchParams.get("kind") || "");
      if (kind && !Object.prototype.hasOwnProperty.call(FORM_KINDS, kind)) return json({ ok: false, error: "unknown form" }, 400);
      const onlyNew = url.searchParams.get("new") === "1";
      const out = [];
      for (const k of await listKeys(env, "form:" + (kind ? kind + ":" : ""))) {
        try {
          const r = JSON.parse(await env.SUBS.get(k));
          if (!r || (onlyNew && r.n)) continue;
          r.key = k; out.push(r);
        } catch (e) { /* skip */ }
      }
      out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
      return json(out, 200, { "Access-Control-Allow-Origin": "*" });
    }

    if (path === "/form-mark" && req.method === "POST") {
      if (!authed) return json({ ok: false }, 403);
      let b = {};
      try { b = await req.json(); } catch (e) { return json({ ok: false, error: "bad json" }, 400); }
      const keys = Array.isArray(b.keys) ? b.keys.slice(0, 500) : [];
      let marked = 0;
      for (const k of keys) {
        if (typeof k !== "string" || !FORM_KEY_RE.test(k)) continue;
        const raw = await env.SUBS.get(k);
        if (!raw) continue;
        let r;
        try { r = JSON.parse(raw); } catch (e) { continue; }
        if (r.n) continue;
        r.n = 1;
        // Keep the original one-year expiry; a put without one would drop it.
        const exp = Math.max(Math.floor(Date.now() / 1000) + 120, Math.floor((r.ts || Date.now()) / 1000) + FORM_TTL_S);
        // v5.79/v5.80: a barn listing keeps its own expiry (none while approved, 30 days pending) and its metadata
        await env.SUBS.put(k, JSON.stringify(r), r.kind === BL_KIND ? blPutOpts(r) : { expiration: exp });
        marked++;
      }
      return json({ ok: true, marked });
    }

    return json({ ok: false, error: "not found" }, 404);
  }
}
