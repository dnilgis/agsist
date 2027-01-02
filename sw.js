/**
 * AGSIST Service Worker — v4
 * ─────────────────────────────────────────────────────────────────
 * CACHE STRATEGY:
 *   HTML pages      → Network first, cache fallback (always fresh), EXCEPT
 *                     the shells in SHELLS below: a copy cached in the last
 *                     SHELL_MAX_AGE is served at once and refreshed behind it
 *   (2026-10-09)      (their prices come from /data/ and the workers, fetched
 *                     live by the page, so the shell itself holds no price)
 *   JS/CSS/images   → Cache first IF versioned (?v=N), else network first
 *   Data (JSON)     → Network only, no caching (prices must be live), EXCEPT
 *                     the few key files savedDataFeed() names (bottom of file,
 *                     prices, daily brief, bids, weather, ARC/PLC program data):
 *                     network first with a 3 s limit, then the last good copy,
 *                     and the page is told so it can say "Offline. Showing ..."
 *   Navigations     → network gets NAV_TIMEOUT_MS (3.5 s), then a cached copy
 *                     if there is one (else keep waiting on the network);
 *                     when network and cache both fail: offline.html
 *   External APIs   → Network only (NEVER_CACHE list below)
 *
 * v4 FIXES:
 *   - cacheFirst clone race (response consumed before clone) → clone sync
 *   - Added Cloudflare Workers + Polymarket to NEVER_CACHE
 *   - Top-level safety net: any SW error falls back to plain fetch()
 *   - cache.put failures swallowed (quota errors no longer kill fetches)
 *
 * TO BUST CACHE FOR ALL USERS ON DEPLOY:
 *   Increment CACHE_VERSION below by 1, commit, push.
 *
 * ─────────────────────────────────────────────────────────────────
 * BUMP THIS ON EVERY DEPLOY:
 */
var CACHE_VERSION = 649;  // v649 2027-01-02: Basis storage chart: the ring for this fall says NASS estimate once the January annual summary is in, forecast before it (storage-detail.js?v=3) (#1232) Before: v648 2027-01-01: Home: Season so far holds room for a two-line label, so a January label that names last year no longer moves the card (home.css?v=58) (#1230) Before: v647 2026-12-31: Home and the price ticker: live and feeder cattle show the half cent the way the markets page does, export bushels get a thousands separator, New on AGSIST shows reader changes only, form fields use the site font (util.js?v=22, geo.js?v=44, home.js?v=39, home-worth.js?v=2, styles.css?v=34) (#1218) Before: v646 2026-12-31: Bid email box: draws once its stylesheet is in, so a late stylesheet no longer moves the nearest bid card (cb-signup.js?v=5, county-near-bid.js?v=10) (#1224) Before: v645 2026-12-31: Cash bids: the Basis since box names delivery months against its own day (cb-basis-hist.js?v=14); rain charts name a finished year, or the day the gauge ran through (rain-chart.js?v=4, here.js?v=88) (#1221) Before: v644 2026-12-30: County rain: a county page kept through a gap in its gauge's data is left out of the What changed this week rain map (changemap.js?v=6, here.js?v=87) (#1215) Before: v643 2026-12-24: Drought: a move between none and D0 says abnormally dry, not drought; the county box late note waits for the release; this week shows when the Atlas file fails (change-lines.js?v=7, changemap.js?v=5, here.js?v=86, drought-county.js?v=6, styles.css?v=33) (#1160) Before: v642 2026-12-24: Farm sale names load from the worker on the tap; no names file is on the site any more (land-sales.js?v=13, field-scout-land.js?v=23, field-scout-read.js?v=41, field-scout.js?v=54, loader.js?v=41) (#1163) Before: v641 2026-12-22: Markets and fertilizer pages: a finished session's close (energy and metals on a weekend or holiday) reads as the last trade before the close, not a snapshot (price-local.js?v=19, cb-sample.js?v=18) (#1181) Before: v640 2026-12-21: Futures pages: the session badge and the overnight box follow exchange holidays and early closes, closed and named on Christmas and New Year's Day (futures.js?v=44, price-local.js?v=17, cb-sample.js?v=16) (#1156) Before: v639 2026-12-21: Rain Print: the gift lines name the January a print ships in, the Christmas lines step aside after Christmas, and the Year box leads with the finished year in January (rain-print.js?v=110, rp-business.js?v=10, rain-county-print.js?v=74, here.js?v=85) (#1158) Before: v638 2026-12-21: PRF: interval card counts days left from today and names the real data lag, no payment words on 2026 intervals, picker holds an old El Nino status, payouts table scrolls on phones (prf-now.js?v=7, prf-optimize-ui.js?v=12) (#1159) Before: v637 2026-12-21: Custom rates: Fast Facts says answers not printed and dates a timestamp in Central time, the do-it-yourself line sits beside the state's own average, the quote range counts a job with no range at its average, calculator hints round half up (place.js?v=24, place-top.js?v=4, custom-rates.js?v=14, rate-hint.js?v=3) (#1155) Before: v636 2026-12-20: Rain gauge: the estimated ship date, by the end of March 2027, on the gauge page and the waitlist ask on the rain pages (gauge-ask.js?v=5, gauge-ask.css?v=5) (#1152) Before: v635 2026-12-20: Rain Print: the temperature key ends left of the QR when the QR comes up to its line, so warmer is never cut (rain-print-art.js?v=26) (#1150) Before: v634 2026-12-19: ARC/PLC county pages: the email box after the answer is one line and a button that opens the full box in place (#1153) Before: v633 2026-12-19: Atlas Farms for sale component v=4: more land firms, Listed by line, Price not listed (#1149) Before: v632 2026-12-19: Atlas Farms for sale component v=3: Schrader upcoming auction line (#1148) Before: v631 2026-12-19: COT: a change across the 8 days from the last Tuesday report to the first Wednesday one says since Dec 8, not on the week (cot-page.js?v=17, cot-glance.js?v=8, cot-chart.js?v=15, home.js?v=38, futures.js?v=43) (#1147) Before: v630 2026-12-18: Field Scout: on a phone the answer holds room for one more line, so a long gauge name moves nothing (field-scout.css?v=12) (#1146) Before: v629 2026-12-17: Rain Print: the offer sits right under the drawing on county rain pages, and past the Christmas order dates the line leads with a card by email today and the print in January (#1143) Before: v628 2026-12-16: Search: a county named like a filler word keeps it, and a state code after County names the state, so Price County, WI, Maine (ME) and Indiana (IN) county searches open the right county (search.js) (#1137) Before: v627 2026-12-16: Bin Print: square corners and plain sentence-case labels, to match the plain look (bin-yard.css?v=3) (#1136) Before: v626 2026-12-16: One saved place: the header names the place, a county picked on ARC/PLC or rain is the place home, ARC/PLC, rain and rent start at, the rain finder asks when a county name is in several states (saved-place.js?v=2, loader.js?v=40 and CV 128, rain-find.js?v=3, arc-plc.js and arc-plc-simple.js ?v=34) (#1133) Before: v625 2026-12-16: Privacy: weather, bids, planting date, spray, urea, GDU and Field Scout send the map service your place to about 110 m, not the exact spot; the elevator sign-up map loads its map code from this site (geo.js?v=43, cash-bids.js?v=29, planting-date.js?v=8, fold/urea.js?v=3, field-scout.js?v=53, field-scout-read.js?v=40) (#1110) Before: v624 2026-12-16: Cash bids: the map states show a ring when you tab to them (cb-sample.js?v=15, usmap.js?v=3) (#1112) Before: v623 2026-12-15: Rain Print: past years ordered now arrive after Christmas, and the home gift card opens this year's print (rain-print.js?v=108, rain-print-promo.js?v=14, rain-county-xmas.js?v=3, rain-county-print.js?v=70, here.js?v=81) (#1097) Before: v622 2026-12-15: Break-even: the price bar stays up when the picked contract has no close (#1126) Before: v621 2026-12-12: Look: the farm sale email ask leaves home's first screen, one green and one red for up and down, softer dark dim text, reading text near 70 letters a line (styles.css?v=32, home.css?v=57, home.js?v=37, rain-county.css?v=22, here.js?v=79, arc-plc.css?v=32) (#1057) Before: v620 2026-12-12: Custom rates and cash rent pages hold still on a phone: the answer paints at its final size, a saved state waits for its own number, the rent ask keeps its room; site breadcrumbs on custom rates; /cot in the site red and green, no second date line under the bar (custom-rates.js?v=13, custom-rates.css?v=10, cot-page.js?v=15) (#1054) Before: v619 2026-12-12: Signups and stamps: the ARC/PLC reminder ask prints the year on a date in another year, the nearest bid email box names the town with its state, printed pages show the update date, not yesterday (signup-ask.js?v=27, loader.js?v=39 and CV 127, county-near-bid.js?v=9, asof.css?v=3) (#1052) Before: v618 2026-12-11: Grain bin calculator: the results hold still as they fill, the chart labels read 11 px or more, the size chart lines its numbers up on the right (bin-yard.js?v=4) (#1051) Before: v617 2026-12-11: USDA calendar: the next-report panel names a report with no trade survey first, then the last graded one (#1046) Before: v616 2026-12-11: USDA calendar: the What's Priced In line names a report with no trade survey ahead of the last graded one (priced-in.js?v=7) (#1045) Before: v615 2026-12-11: USDA calendar and homepage: after a report with no trade survey, USDA's own numbers lead with last month beside each, and the nowcast names a May to July USDA yield a projection (priced-in.js?v=6, home-yield.js?v=16) (#1044) Before: v614 2026-12-11: Home: on a phone the Email me Fridays link sits on the heading line, clear of the COT row; Field Scout: the answer's foot scrolls fully onto the screen (home.css?v=56, field-scout.js?v=52, field-scout-read.js?v=39) (#1043) Before: v613 2026-12-10: Custom rates: a US Drone Map line under the drone spraying rate, a spray drone count on Farmland Atlas county pages, and a sister site line in the footer (custom-rates.css?v=9, footer.html, CV 126, loader.js?v=38) (#1039) Before: v612 2026-12-10: Farmland Atlas: county counts for bird flu flocks, census livestock, Wisconsin dairy herds, dams, spray drones and ag airplanes (atlas-now.js?v=21, atlas-layers.js?v=9) (#1010) Before: v611 2026-12-10: Instant report alerts: a phone or browser alert the minute WASDE, the COT report or Crop Progress is out (push and notification click handlers, flash-alerts.js?v=1) (#1029) Before: v610 2026-12-10: County rain pages: the line under the Rain Print stays up after the framed order-by day, with the last-day text and this year's button (rain-county-print.js?v=69, here.js?v=78) (#1030) Before: v609 2026-12-10: Farmland Atlas county pages: Iowa land leads with Iowa State's estimate, one nearest bid block, repeated figures folded, unusual sale prices out of the middle; the map gives wheat ARC-CO its own classes and hatches spread-out sale prices (atlas-now.js?v=20, atlas-now.css?v=15, field-scout-land.js?v=22, field-scout-read.js?v=38, field-scout.js?v=51, county-near-bid.js?v=8) (#1024) Before: v608 2026-12-10: Farmland Atlas: ethanol and biodiesel plants, livestock auctions, wind turbines and solar sites on the map, with county counts in the county record (atlas-now.js?v=19, atlas-layers.js?v=8, atlas-points.js?v=1) (#1017) Before: v607 2026-12-09: Farmland Atlas: a map card brings the map back into view, drought chips named, one-line question cards; Field Scout: My location on the first phone screen, county average rain, Iowa State land value (atlas-now.js?v=18, atlas-now.css?v=14, field-scout.js?v=50, field-scout-read.js?v=37, field-scout.css?v=11) (#1008) Before: v606 2026-12-08: Deadlines come down the day after they pass, in Central time, also in the static page: one date gate for dated lines on Harvest Fuel Relief, the home ARC or PLC card and the USDA calendar (loader.js?v=37 and CV 125, usda-calendar.css?v=3) (#991) Before: v605 2026-12-08: Menu and footer name the Daily: Today's AGSIST Daily and Past issues of the Daily; Fast Facts opens on a ZIP box for a first visit and Everything near me opens My place; old /elevators links open cash bids; the phone menu closes on a link to the page already open (header.html, footer.html, CV 124, loader.js?v=36) (#976) Before: v604 2026-12-08: ARC or PLC county pages: a crop with too few years of its own prices says what its years ran on, and each crop's 2025 figures sit under the 2025 line (arc-plc-simple.js?v=30, arc-plc.js?v=30) (#981) Before: v603 2026-12-08: Rent pages for Wisconsin and New Jersey: no farm sales line without a count for the month, only the link to sales by county (land-sales.js?v=12, loader.js?v=35 and CV 123) (#972) Before: v602 2026-12-08: Farm sale wording: Illinois sales read "farmland" on the Farmland Atlas tile and county block, as on the farm sale pages (atlas-sales.js, here.js?v=76) (#974) Before: v601 2026-12-08: Phone taps: 44 px tap areas on link lists, cash bids load time in Central time, banner landmark (#980) Before: v600 2026-12-08: Bids: a far-off basis is never the best bid near you, and a short bid list says it is one (#971) Before: v599 2026-12-08: Manure value: the price source line is shorter where USDA prices fill in (#979) Before: v598 2026-12-07: One elevator count, the COT countdown follows holiday weeks, the grain bin floor cost, idle barns leave the nearest list (cash-bids.js?v=27, coverage-map.js?v=3, elevator-claim.js?v=3, home.js?v=36, cattle-auction.js?v=12) (#963) Before: v597 2026-12-07: Rain Print: on a town or county link the trust line sits in the order box under the print; the last-day line takes one apostrophe style (#960) Before: v596 2026-12-07: Fertilizer: the Your area box prices nitrogen from the same row as the boxes above it with no ratio of its own, and the top line says how few co-op prices still count (fert-sources.js?v=8, near-coop.js?v=7) (#961) Before: v595 2026-12-06: Rain Print: on cash bid town pages the town line sits under the elevator list and offers last year's print framed by Dec 9; /rain-print says who makes it and the refund terms under the order box (rp-line.js?v=3) (#958) Before: v594 2026-12-06: Answers first: AGSIST Daily named everywhere, one line on top of cash bids, custom rates and their state pages open on the number, the grain bin intro short, the USDA calendar opens on its scorecard (signup-ask.js?v=26, loader.js?v=34 and CV 122, custom-rates.js?v=12, home-season.js?v=15, cb-sample.js?v=12) (#957) Before: v593 2026-12-06: Rain Print: county page links open /rain-print on the style the print shows, the print and its buy line stay when the day's file is a day apart, the print cutoff day says it is the last day for Christmas, and a passing NOAA failure is tried once more (rain-print.js?v=106, rain-county-print.js?v=67, rain-county.css?v=21, rain-print-promo.js?v=13, here.js?v=74) (#954) Before: v592 2026-12-06: Cash bids: the Rain Print gift card sits just under the best prices and the email box through Dec 9, no longer at the foot of the results (#944) Before: v591 2026-12-06: Home: KC HRW wheat follows the nearby contract after the roll, and the elevator count line names its day (home.js?v=35) (#943) Before: v590 2026-12-05: Rain Print late shoppers: from the day after the framed order-by date through Dec 24, the Daily and /cash-bids lines say a 2026 print orders as a card to print at home, the print in January (#942) Before: v589 2026-12-05: Fast Facts: the monthly farm sale email box shows for a saved Florida ZIP (land-alert.js?v=7, loader.js?v=33 and CV 121) (#941) Before: v588 2026-12-05: Rain Print on a phone: the bar and the line by Pay say the order-by date for the option picked, after Draw the order box comes up under the pinned print, the review sheet shows the print and the price before the optional name (rain-print.js?v=105, rain-county-print.js?v=66, here.js?v=73) (#939) Before: v587 2026-12-05: Menu: the feeder weight slide and the cattle profit calculator under Livestock in the header, phone menu and footer; the land sale email ask names Florida (land-sales.js?v=11, land-alert.js?v=6, loader.js?v=32 and CV 120) (#938) Before: v586 2026-12-05: Search and links: search finds custom rates and PRF state pages, every sale barn and the Friday Chart, sale barns get their own group, PRF sits under Money & Land in every menu copy, one breadcrumb style, the phone menu lists the most-read first (header.html, search.js, header-fallback.html, footer.html, footer-fallback.html) (#933) Before: v585 2026-12-04: Farmland Atlas: the Land map and Next door lead with the recorded sale median at 5 or more sales, else the 2022 census value, county pages read only nearby bid squares (atlas-now.js?v=17, atlas-now.css?v=13, county-near-bid.js?v=7) (#934) Before: v584 2026-12-04: Field Scout answers first: nearest corn bid, county rent, land value, rain and links; soils stop after 30 s with Try again; the land sale ask uses the email's states; on a phone, buttons go under the answer, and Start over replaces Clear (field-scout.js?v=49, field-scout-read.js?v=36, field-scout-land.js?v=21, field-scout.css?v=10) (#935) Before: v583 2026-12-04: Plain copy: futures read, ARC/PLC futures line, custom rates link, home price stamp and comp report wording (futures.js?v=42, arc-plc.js?v=27, custom-rates.js?v=11, home.js?v=34, comp-report.js?v=11) (#932) Before: v582 2026-12-04: Sale barn pages: Is this your barn? A barn adds its sale day, phone and consigning notes free, shown once checked (barn-listing.js?v=2, barns.css?v=4) (#931) Before: v581 2026-12-04: Rain Print: on a phone the Pay block on the review sheet is shorter and every control scrolls clear of it, a smaller pinned print, county pages lead with last year's print through Dec 9 (rain-print.js?v=104, rain-county-print.js?v=65, here.js?v=72) (#929) Before: v580 2026-12-04: Email asks right after the answer: the ARC/PLC deadline reminder under the pick, and a next survey email on each custom rates state page (custom-rates.js?v=10, arc-plc-simple.css?v=26) (#928) Before: v579 2026-12-04: Sale barn pages: Share, Save picture and Print sale report on each barn page (barn-kit.js?v=1, barn-kit.css?v=1, barns.css?v=3) (#926) Before: v578 2026-12-04: Sale barn pages: the sponsor box and the feeder alert cover each barn page, and the barn finder links them (#919) Before: v577 2026-12-04: Farmland Atlas: the sales map key counts the same hatched counties the map draws (atlas-layers.js?v=7, atlas-now.js?v=16) (#918) Before: v576 2026-12-04: Bid reports on town pages: a button under each elevator and the farmer reports that were checked, the form names the card (bid-report.js?v=2) (#915) Before: v575 2026-12-04: Cattle: a weekly sale barn price alert for a feeder class and place on the weight slide and the profit calculator, and a cattle line for the Daily (feeder-alert.js?v=1) (#914) Before: v574 2026-12-04: Cattle Sponsor: one sponsor spot on the cattle pages (cattle-sponsor.js?v=1, cattle-sponsor.css?v=1, sponsor-apply.js?v=15) (#912) Before: v573 2026-12-04: Cattle profit or loss calculators: cow-calf, stocker and fed cattle breakeven a cwt (cattle-pl.js?v=1) (#910) Before: v572 2026-12-03: Feeder cattle price slide by weight, a new page (weight-slide.js?v=1) (#908) Before: v571 2026-12-03: Bid reports: the form farmers use to report a bid, kept off the backup form (bid-report.js?v=1, bid-report.css?v=1, form-post.js?v=10) (#909) Before: v570 2026-12-03: Farmland Atlas: the sales map shows a median only on 5 or more bare farmland sales; fewer show the count and too few sales for a middle price (atlas-layers.js?v=6, atlas-now.js?v=15) (#905) Before: v569 2026-12-03: Farm sale pages: Maryland's recorded farm sales by county, each naming its source in words (land-sales.js?v=10, here.js?v=71, loader.js?v=31 and CV 119) (#891) Before: v568 2026-12-03: Fertilizer: cost per pound of nutrient takes your own quote and names the cheapest nitrogen, and the USDA cross-check shows a price per pound (fert-nutrient.js?v=1, fert-usda.js?v=2) (#899) Before: v567 2026-12-03: Farmland Atlas: Farms for sale layer and county card, atlas-listings.js?v=2 (#886) Before: v566 2026-12-02: Home: the top bid and forecast tiles hold a fixed height, the sale card shows its recorded date and age, and one slim email bar replaces the old ask (home.css?v=55, home-land.js?v=5, home-signup.js?v=2) (#883) Before: v565 2026-12-01: Signups: the nearest bid card on county pages carries its elevator for a new reader, as a town page does (county-near-bid.js?v=5) (#879) Before: v564 2026-12-01: Signups: a town page signup carries that town's first listed elevator for a new reader, and a saved list keeps it (cb-signup.js?v=4, cb-myelev.js?v=14, signup-ask.js?v=25, loader.js?v=30) (#873) Before: v563 2026-12-01: Rain Print gift card moves up under the answer on PRF, cash bids, custom rates and ARC/PLC through Dec 9 (rp-gift-up.js?v=1, rp-gift-up.css?v=1) (#875) Before: v562 2026-12-01: Rain Print gift line: the promo script gains an auto-gift mode for the ARC/PLC, Fast Facts and rent pages (rain-print-promo.js?v=11) (#871) Before: v561 2026-12-01: Signups: a signup kept on the device is sent first and carries its age so the signup service stamps it on its own clock (outbox.js?v=6, loader.js?v=29 and CV 117) (#849) Before: v560 2026-12-01: Advertise page: a second line for the state card, and the spot is checked again when the form is sent (sponsor-apply.js?v=14) (#857) Before: v559 2026-12-01: Rain Print: a year still coming in says the days it covers (rain-print-art.js?v=25, rain-county-print.js?v=62, here.js?v=68) (#859) Before: v558 2026-12-01: Signups: the ARC/PLC reminder names the county and each reworded ask carries a tag (signup-ask.js?v=24, loader.js?v=28) (#867) Before: v557 2026-12-01: Rain Print: the order box opens the review sheet directly with the name optional there, the sample button says Draw yours first, and the sheet gives an arrival date (rain-print.js?v=102, rain-county-print.js?v=61, here.js?v=67) (#853); Support AGSIST: one line at the bottom of the tool pages and a Support section on About, from support.js?v=2 (#862) Before: v556 2026-12-01: ARC or PLC county pages: plainer wheat and soybean answers, the sign-up date and what USDA's next price would change (#863); PRF: a dated signup line at the top of the page, and sponsor wording that lets a crop insurance agency sponsor (#866) Before: v555 2026-11-27: The PRF page reads each grid from the data host: the grid and county figures on /prf load from there (#836) Before: v554 2026-11-27: Rain Print: Check it and pay goes straight to Pay with no tick box, and failed draws and the Stripe hand-off are counted (rain-print.js?v=101, rain-county-print.js?v=60, here.js?v=66) (#829) Before: v553 2026-11-27: County rain pages: a line under each county's Rain Print says what the picture is, what it costs and that shipping is in it, and until the framed cutoff offers last year's print for Christmas; its buttons are counted (rain-county.css?v=20, rain-county-print.js?v=59, here.js?v=65) (#828) Before: v552 2026-11-26: Rain Print: the gift line on PRF, Cash bids and Custom rates, source tags on its links, and a rain gauge line in the reading guide (rain-print-promo.js?v=10, rain-print.js?v=100, rp-insert.js?v=7, here.js?v=63) (#824) Before: v551 2026-11-26: Home: the bid card's note on a missing USDA series names our elevator basis history, which starts Oct 12, 2026 (bids-homepage.js?v=57) (#818); Home: the Full COT chart button is a steadier 46 px tap target (home.css?v=53) (#818) Before: v550 2026-11-26: Farm sale pages and the farm sale map list auction results beside recorded sales, marked Auction result (land-sales.js?v=8, land-map.js?v=3, loader.js?v=26 and CV 114). (#617) Before: v549 2026-11-26: County Atlas files load from the data host: the Atlas map and county sheet, Fast Facts, the comp report, Field Scout and the drought county tool read their county record from there (#815) Before: v548 2026-11-26: Signups: a signup the backup form took is kept on the reader's device and tried again with the signup service, at most once per page view, 8 tries in 7 days (outbox.js?v=5, loader.js?v=25 and CV 113) (#691) Before: v547 2026-11-25: The ad box on state pages also asks for commission ad reps, and the advertise page has a Sell ads for AGSIST section. (#809) Before: v546 2026-11-25: The basis history on town pages says how far back it goes. (#803) Before: v545 2026-11-25: The test home page's fertilizer card now shows the co-op anhydrous price. (#800) Before: v544 2026-11-25: The rain page's radar tab holds the room of its ZIP box from the first paint, so the questions under it no longer jump when it loads. (#801) Before: v543 2026-11-25: Rain: your saved fields are now a My fields tab on the rain page, and the old address forwards to it (#797) Before: v542 2026-11-24: Rain Print: a business can put its name, a logo or both on the print, the Christmas order reads a card to give now with the print in January, and the phone header buttons have 44 px tap areas. (#792) Before: v541 2026-11-24: Price alerts: a wheat alert names the board's own wheat without the board's price-delay and fee notes (cb-alerts.js?v=9, cb-myelev.js?v=13) (#796) Before: v540 2026-11-24: fertilizer.html loads the new components/fert-usda.js?v=1; components/fert-prices.js is deleted with the /fertilizer-prices pages (now forwards). (#794) Before: v539 2026-11-24: Markets and links: cotton and KC wheat show no change across two contract months, PRF links open the state page on the county, and futures pages call a harvest or planting gap even only at zero. (#791) Before: v538 2026-11-24: Price alerts: a wheat alert names the board's own wheat, such as DNS 14% or Hard Red Spring, when that board posts more than plain wheat (cb-alerts.js?v=8, cb-myelev.js?v=12) (#783) Before: v537 2026-11-24: Basis by distance: the month view stays off when a crop is pressed under the history box. (#781) Before: v536 2026-11-24: The Daily: the Only on AGSIST note names the co-op fertilizer price lists when a fertilizer line prints (daily-edge.js?v=4) (#780) Before: v535 2026-11-24: Rain Print: outside the US and Canada the picker starts on the digital file again, also on the days the Christmas pick is the print (#779) Before: v534 2026-11-24: Pages hold still: the home price strip shows once its prices are in, the Rain Print Christmas line is there from the first paint, the GDU results show whole, an Atlas source link waits for the map (geo.js?v=42, home.js?v=32) (#778) Before: v533 2026-11-24: Field Scout: Text it sends the field's line and its link in one tap, and the printed field report fits one page (field-scout.js?v=47, field-scout-read.js?v=34, field-scout-extras.js?v=9) (#777) Before: v532 2026-11-24: Sponsor line: the sitewide sponsor shows only from its start day through its end day, else the open strip; Rain Print: a ZIP inside a source tag never reaches Analytics (loader.js?v=23 and CV 111) (#775) Before: v531 2026-11-23: Field Scout: a Field Report picture of your field drawn in your browser, Save picture and Share, CSR2 in the Iowa answer, a QR on the printed report (field-scout.js?v=46, field-scout-read.js?v=33, field-scout-extras.js?v=8, field-card.js?v=1) (#766) Before: v530 2026-11-23: Home: the ticker's age badge holds its widest words, so the ticker no longer slides when the age appears (home.css?v=52) (#767) Before: v529 2026-11-23: Rain Print: once the mail is too late for Christmas, a drawn past year gets one tap to this year's gift card, the print in January; the source tag starts with a letter (rain-print.js?v=95, rain-county-print.js?v=52, here.js?v=57) (#763) Before: v528 2026-11-20: Best bids compare like with like, plain grain for current delivery: home page, cash bids, the Daily page, Fast Facts, county pages, store or sell, futures pages, Field Scout bids, price alerts and town pages (#755) Before: v527 2026-11-20: Soil everywhere: county soil on the Farmland Atlas, your field's NCCPI against your county on the cash lease page, Soil of your field on Fast Facts (soil-read.js?v=3, lease-plus.js?v=4, field-scout.js?v=44, field-scout-read.js?v=31, place.js?v=20, here.js?v=55) (#753) Before: v526 2026-11-20: Field Scout: one clean read of your field, one answer on top, the crop history once as a strip of year chips, empty sections hidden, Save field carries to Field Rain (field-scout.js?v=43, field-scout-read.js?v=30, field-scout-layers.js?v=4, field-scout.css?v=9, soil-read.js?v=2) (#751) Before: v525 2026-11-20: ARC/PLC county pages: each main crop's dollars and pick under the title, the crop switcher, a tap glossary and Print my estimate (arc-plc-simple.js, arc-plc-simple.css, arc-plc.js, arc-plc-math.js, arc-plc.css ?v=23) (#749) Before: v524 2026-11-20: Rain Print through Christmas where people already are: the town's own line on town pages and /field-rain (rp-line.js?v=1), the Fast Facts buy link names the price (here.js?v=54), links carry a source tag (#745) Before: v523 2026-11-20: ARC/PLC county pages: what the check is per base acre for 2025 and 2026 on each main crop card, a Your check calculator and a state payment table (arc-plc-simple.js, arc-plc-simple.css, arc-plc.js, arc-plc-math.js ?v=22) (#743) Before: v522 2026-11-20: Home: the Friday Chart block under the first screen, the newest weekly chart from infographic/latest.json (home-friday-chart.js?v=1); Friday Chart pages: the funds poster in plain words with the chart first (infographic.js?v=4, infographic.css?v=4) (#740) Before: v521 2026-11-19: Rain county pages: lighter pages with the same text, the next-door chips and Farm tools row styled from the shared sheet (rain-county.css?v=18, here.js?v=53) (#733) Before: v520 2026-11-19: One slim sticky bar, the home ticker its second line, the sponsor line and promos after each page's answer, one sponsor ask where a state card follows the answer (styles.css?v=30, css/home.css?v=51, field-scout.css?v=8, loader.js?v=22 and CV 110) (#722) Before: v519 2026-11-19: Rain county pages: the last 24 hours and 7 days from radar under the answer, Rain Print box below the monthly table (rain-chart.js?v=2 loads rain-recent.js?v=1, rain-county.css?v=17, here.js?v=52); cash bids: a saved ZIP holds its room and draws a same-day last look at once, real posted bids for a reader with no ZIP (cash-bids.js?v=25) (#720) Before: v518 2026-11-19: the Nov 19 batch, one slot for #703, #702, #704, #708, #707, #712, #713, #701, #714 and #716:Iowa State land values and rents on the Farmland Atlas (#703); menu: Cash bids on the bar and first under My place, PRF under Programs (#702); ARC/PLC wheat prints its 2026 expected payments on its own price range (#704, arc-plc.js, arc-plc-simple.js, arc-plc-math.js ?v=21); Farmland Atlas answers on first paint, map reads give up after 10 s with Try again, answers for the state in view (#708, atlas-layers.js?v=3, county-home.js, county-print.js); Farmland Atlas outside-review fixes (#707, place.js?v=19); one page per question (#712); USDA calendar next reports, its styles in their own files, the clean share link (#713, usda-calendar.css?v=1, usda-calendar-more.css?v=1, share-bid.js?v=3, bin-yard.js?v=3); sponsor spots, reader counts on /sponsor only, the monthly report line (#701, geo-sponsor.js?v=7, sw-open.js?v=3, sponsor-apply.js?v=13); atlas-now.js?v=11, atlas-now.css?v=12 (#708 and #707 together), loader.js?v=21 and CV 109 (#702 and #701 together); home: the overnight line fits the phone's first screen, the daytime bids side by side, the Rain Print card's room held (#714, bid-age.js?v=3); home: the positioning fold fits a phone and says what its numbers mean (#716, home.js?v=31, home-yield.js?v=15); home.css?v=50 (#714 and #716 together) (518, above main 517) Before: v517 2026-11-18: Farmland Atlas: the picture button names the map it saves and shows only when that picture exists, else Copy link to this map; with a state open the key counts that state's counties and says so; one sentence when every county ties; the key wraps so every class shows; a county with no weather station names its nearest county, not a code (atlas-now.js?v=9, atlas-now.css?v=10, place.js?v=18) (517, above main 516) Before: v516 2026-11-18: futures pages: the seasonal chart reads one contract per year in percent from each year's mean, the seasonal score is gone from the pricing scorecard, and the cattle page's chart follows (futures.js?v=38) (516, next free above main 514: 515 is taken) Before: v514 2026-11-18: the drought map links open the Farmland Atlas drought map (place.js?v=17, place-top.js?v=3, prf-outlook.js?v=6, county-home.js) (514: 505 to 513 taken) Before: v506 2026-11-18: Farmland Atlas ARC-CO maps for soybeans and wheat and ARC-CO minus PLC for corn under Program, with its share picture (atlas-now.js?v=7, atlas-now.css?v=9) (506: 505 held for the page merges, 500 is #691) Before: v504 2026-11-18: Farmland Atlas batch 2, fourteen new county maps (soybean basis, CRP expiring, frost-free days and corn GDD, land rented, rent change, tile and cover crops, cattle, solar and wind proposed, foreign-held acres, hail and wind days, claims from heat and drought) with county sheet lines (atlas-now.js?v=6, atlas-now.css?v=8) (504, next above main 503; 500 is #691) Before: v503 2026-11-18: Farmland Atlas batch 2: one map on the hub (the old second map folded in, its layers and county record in atlas-layers.js?v=1), five headline tiles, phone-first top (atlas-now.js?v=4, atlas-now.css?v=5) (503, next free above main 499: 500 is #691, 501 the Atlas fix slot, 502 #689) Before: v502 2026-11-18: home card: a bid posted after the last close says so before the 8:30 am open; in the overnight hours the move of each bid's futures contract with its quote time (front month named when the bid's month has no quote); basis in words (bid-age.js?v=2, bids-homepage.js?v=54) (502) Before: v499 2026-11-18: futures heroes hold the overnight line's box (two lines, 26rem wide) by one rule at every hour (price-local.js?v=16, cb-sample.js?v=11) (499, next above main 498) Before: v498 2026-11-17: Nov 17 wrap: Farmland Atlas county charts on the chart kit (atlas-chart.js), the published site no longer carries the project notes file, land sales carry rebuild (498, next above main 497) Before: v497 2026-11-13: one deploy: the plain look (no icons, glow, glass, gradients or round tiles; styles.css, loader.js and most page assets bumped), custom rates fixes (custom-rates.js?v=9, custom-rates.css?v=7), Fast Facts My place assets (here.js?v=50, here.css?v=9), Field Scout season card (field-scout.js?v=40, field-scout-read.js?v=26), Fast Facts #tables jump, Daily theme, chart of the day and weather line (util.js?v=21, daily-edge.js?v=3), sponsor totals, the embed tools and newsletter block retired, the owner's name off public pages, SEO round 3. (497, next above main 496)
/* ───────────────────────────────────────────────────────────────── */

var CACHE_NAME = 'agsist-v' + CACHE_VERSION;

// These paths/hosts are always fetched from network — never cached
var NEVER_CACHE = [
  '/data/',                                  // prices.json, daily.json — must be live
  '/api/',
  'nominatim.openstreetmap.org',             // geocoding
  'farmers1st.com/api',
  'gamma-api.polymarket.com',                // ag-odds source (CORS-restricted)
  'agsist-api.dnilgis.workers.dev',          // the subs worker (new home, Oct 22)
  'agsist-subs.dnilgis.workers.dev',         // the subs worker (old home, blocked Oct 21; kept while both may answer)
  'workers.dev',                             // any Cloudflare Worker
  'api.weather.gov',                         // live NWS alerts: an expired warning must never come back from cache
  'agsist.com/e?',                           // the email front door: a signed link, never kept
  'data.rcc-acis.org',                       // NOAA daily data for Rain Print: big, dated by the day, never reused
];

// ── Install: open new cache (only the offline set, precacheOffline) ─
self.addEventListener('install', function(e) {
  self.skipWaiting(); // activate immediately, don't wait for old tabs to close
  e.waitUntil(precacheOffline());
});

// ── Activate: delete all old caches ──────────────────────────────
self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(function() {
      return self.clients.claim(); // take control of all open tabs immediately
    })
  );
});

// ── Fetch: top-level safety net wraps every strategy ─────────────
// If ANYTHING inside the SW throws or rejects, fall through to
// plain network fetch — the SW must never break a request.
self.addEventListener('fetch', function(e) {
  // Skip non-GET requests
  if (e.request.method !== 'GET') return;

  // Skip chrome-extension and non-http requests
  if (!e.request.url.startsWith('http')) return;

  e.respondWith(
    (savedDataFeed(e.request.url) ? savedDataFetch(e.request, e.clientId) : handleFetch(e.request, e)).catch(function() {
      // Last resort: bypass SW entirely; if THAT fetch also fails (offline,
      // blocked tracker, flaky API) return a quiet 504 instead of rejecting —
      // an unhandled rejection here logs a console error on every failure.
      return fetch(e.request).catch(function(){
        return offlineFallback(e.request);
      });
    })
  );
});

// ── Strategy router ───────────────────────────────────────────────
function handleFetch(request, event) {
  var url = request.url;

  // Never cache data endpoints or external APIs — straight to network
  for (var i = 0; i < NEVER_CACHE.length; i++) {
    if (url.indexOf(NEVER_CACHE[i]) >= 0) {
      return fetch(request);
    }
  }

  // HTML pages → network first, cache fallback; client-side shells → recent
  // cached copy at once, refreshed in the background
  var accept = request.headers.get('accept');
  var isHTML = accept && accept.indexOf('text/html') >= 0;
  if (isHTML) {
    if (isShell(url)) return shellFirst(request, event);
    return networkFirst(request, event);
  }

  // Versioned assets (?v=N in URL) → cache first
  if (url.indexOf('?v=') >= 0) {
    return cacheFirst(request);
  }

  // Everything else → network first
  return networkFirst(request);
}

// ── Network first: try network, fall back to cache ────────────────
// `cache: 'no-cache'` forces the SW's fetch to revalidate with the server
// instead of silently accepting the browser's HTTP-cached copy (GitHub Pages
// sets max-age=600). Changed files come back fresh; unchanged files return a
// cheap 304. Without this, a fresh deploy stays invisible for up to 10 minutes
// even though this is "network first" — the staleness lived in the HTTP cache,
// not the SW cache.
// HTML pages (event given) do not wait on a stalled network for longer than
// NAV_TIMEOUT_MS when a cached copy exists: see navRace below.
function networkFirst(request, event) {
  var net = fetch(request, { cache: 'no-cache' }).then(function(response) {
    if (response && response.ok) {
      var copy = response.clone(); // clone SYNCHRONOUSLY before any await
      caches.open(CACHE_NAME).then(function(cache) {
        cache.put(request, copy).catch(function(){}); // swallow quota errors
      }).catch(function(){});
      return response;
    }
    // A 404/5xx used to be handed straight to the page. During a Pages deploy
    // blip that replaced a perfectly good cached page with an error shell, and
    // the reader saw a broken or near-empty page. Prefer the last good copy;
    // only pass the error through if we have nothing better.
    return caches.match(request).then(function(cached) {
      return cached || response;
    });
  }).catch(function() {
    return caches.match(request).then(function(cached) {
      return cached || Promise.reject('network-and-cache-both-failed');
    });
  });
  if (!event) return net;
  return navRace(net, function() { return caches.match(request); }, event);
}

// ── Navigations on a weak signal (2026-10-20) ─────────────────────
// A page with a cached copy used to show a blank screen for as long as a
// one-bar connection held the request open (25 s and more on a stalled
// response). Now the network gets NAV_TIMEOUT_MS; after that the cached copy
// is served if there is one, and the network answer, when it comes, still
// refreshes the cache (waitUntil keeps the worker alive for it). With no
// cached copy it keeps waiting on the network: a late page beats no page.
var NAV_TIMEOUT_MS = 3500;
function navRace(net, cachedCopy, event) {
  try { if (event && event.waitUntil) event.waitUntil(net.catch(function(){})); } catch (e) {}
  return new Promise(function(resolve, reject) {
    var done = false;
    var timer = setTimeout(function() {
      if (done) return;
      Promise.resolve(cachedCopy()).then(function(cached) {
        if (cached && !done) { done = true; resolve(cached); }
      }, function(){});
    }, NAV_TIMEOUT_MS);
    net.then(function(r) {
      if (!done) { done = true; clearTimeout(timer); resolve(r); }
    }, function(err) {
      if (!done) { done = true; clearTimeout(timer); reject(err); }
    });
  });
}

// ── Shells: recent cached copy at once, refresh behind it ─────────
// Only pages whose HTML holds no price, bid or date that the page does not
// re-read live on load. The town pages (cash-bids/<state>/<town>), the state
// pages, the daily archive and every page a workflow rewrites with baked
// numbers stay network first. The homepage carries a baked briefing, but the
// page re-reads daily.json on load and dates what it shows.
// A copy older than SHELL_MAX_AGE (the 10 minutes GitHub Pages lets the
// browser keep a page anyway) is not used: that request goes network first.
var SHELLS = ['/', '/index.html', '/markets', '/markets.html', '/cash-bids', '/cash-bids.html'];
var SHELL_MAX_AGE = 10 * 60 * 1000;
var STAMP = 'x-agsist-cached-at';

function isShell(url) {
  try {
    var u = new URL(url);
    if (u.origin !== self.location.origin) return false;
    return SHELLS.indexOf(u.pathname) >= 0;
  } catch (e) { return false; }
}

// Cache key without the query: /cash-bids?zip=50601 and /cash-bids share one
// shell (the page reads ?zip itself). Navigations are matched the same way.
function shellKey(request) {
  var u = new URL(request.url);
  u.search = ''; u.hash = '';
  return u.href;
}

function putShell(key, response) {
  // Re-wrap to stamp when it was stored; the body streams straight through.
  var h = new Headers(response.headers);
  h.set(STAMP, String(Date.now()));
  var stamped = new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
  return caches.open(CACHE_NAME).then(function(cache) {
    return cache.put(key, stamped).catch(function(){});
  }).catch(function(){});
}

function shellFirst(request, event) {
  var key = shellKey(request);
  return caches.match(key).then(function(cached) {
    var at = cached ? +cached.headers.get(STAMP) : 0;
    var fresh = cached && at && (Date.now() - at) < SHELL_MAX_AGE;
    var net = fetch(request, { cache: 'no-cache' }).then(function(response) {
      // only a full, same-site 200 replaces the shell (no redirects, no errors)
      if (response && response.status === 200 && response.type === 'basic' && !response.redirected) {
        putShell(key, response.clone());
      }
      return response;
    });
    if (fresh) {
      var bg = net.catch(function(){});   // background refresh; never affects this response
      try { if (event && event.waitUntil) event.waitUntil(bg); } catch (e) {}
      return cached;
    }
    var answer = net.then(function(response) {
      if (response && response.ok) return response;
      return cached || response;
    }, function() {
      return cached || caches.match(request).then(function(c) {
        return c || Promise.reject('network-and-cache-both-failed');
      });
    });
    // an old shell copy still beats a stalled network
    return navRace(answer, function() { return cached || caches.match(request); }, event);
  });
}

// ── Cache first: serve cache immediately, refresh in background ───
var CRITICAL = ['/components/styles.css', '/components/loader.js', '/components/header.html', '/components/footer.html'];
function isCritical(url) {
  for (var i = 0; i < CRITICAL.length; i++) { if (url.indexOf(CRITICAL[i]) >= 0) return true; }
  return false;
}

function serveCached(request, cached) {
  // Background refresh — fire and forget, never affects the response.
  fetch(request).then(function(response) {
    if (response && response.ok) {
      var copy = response.clone();
      caches.open(CACHE_NAME).then(function(cache) {
        cache.put(request, copy).catch(function(){});
      }).catch(function(){});
    }
  }).catch(function(){});
  return cached;
}

function cacheFirst(request) {
  return caches.match(request).then(function(cached) {
    // A truncated or empty cached stylesheet/loader takes the entire page down
    // — no styling, no nav, no footer, which reads as "the site is blank".
    // Refuse to serve a critical asset from cache if it looks wrong; go to the
    // network instead and let the fresh copy replace it.
    if (cached && isCritical(request.url)) {
      return cached.clone().text().then(function(body) {
        if (!body || body.length < 500) {
          return fetch(request).then(function(response) {
            if (response && response.ok) {
              var copy = response.clone();
              caches.open(CACHE_NAME).then(function(cache) {
                cache.put(request, copy).catch(function(){});
              }).catch(function(){});
            }
            return response;
          }).catch(function(){ return cached; });
        }
        return serveCached(request, cached);
      }).catch(function(){ return serveCached(request, cached); });
    }
    if (cached) {
      // Background refresh — fire and forget, never affects response
      fetch(request).then(function(response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(request, copy).catch(function(){});
          }).catch(function(){});
        }
      }).catch(function(){});
      return cached;
    }
    // No cache hit → network, then cache the result
    return fetch(request).then(function(response) {
      if (response && response.ok) {
        var copy = response.clone(); // clone SYNCHRONOUSLY before async
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(request, copy).catch(function(){});
        }).catch(function(){});
      }
      return response;
    });
  });
}

// ══ Offline: saved data copies and the offline page ═══════════════════
// Kept apart from the strategies above on purpose (merge-friendly). Hooks:
// install -> precacheOffline(); fetch -> savedDataFeed()/savedDataFetch()
// before handleFetch(); the last-resort catch -> offlineFallback().

var OFFLINE_PAGE = '/offline.html';
var SAVED_TIMEOUT_MS = 3000;

// url -> feed name the page's offline line uses (components/asof.js), or ''.
// Only these are saved; every other data file and API stays network only.
function savedDataFeed(url) {
  var u;
  try { u = new URL(url); } catch (err) { return ''; }
  if (u.origin === self.location.origin) {
    if (u.pathname === '/data/prices.json') return 'prices';
    if (u.pathname === '/data/daily.json') return 'daily';
    // the ARC/PLC calculator's program numbers and county files, so a saved
    // county page still runs offline (they change a few times a year); the
    // county list (nav.json), and the per-state math files behind "Show the math"
    // and the counter sheet (math/<ST>.json) and the crop pages' county lists (hub/<crop>.json)
    if (u.pathname === '/data/arc-plc.json' || /^\/data\/arc-plc\/((math\/)?[A-Z]{2}|nav|hub\/[a-z_]+)\.json$/.test(u.pathname)) return 'arc-plc';
    return '';
  }
  if (u.hostname === 'dnilgis.github.io' && u.pathname.indexOf('/bids/') === 0 && /\.json$/.test(u.pathname)) return 'bids';
  // the NWS forecast (components/nws.js): the point's office and cell, and the cell's grid; alerts stay network only
  if (u.hostname === 'api.weather.gov' && (/^\/points\/-?[\d.]+,-?[\d.]+$/.test(u.pathname) || /^\/gridpoints\/[A-Z]{3}\/\d+,\d+$/.test(u.pathname))) return 'weather';
  return '';
}

// Same-origin data is saved without its query (a ?t= buster must not make a
// new copy each load); outside data keeps its full URL (lat/lon, shard name).
function savedDataKey(request) {
  var u = new URL(request.url);
  if (u.origin === self.location.origin) return u.origin + u.pathname;
  return request.url;
}

// The data's own time, read from the file (never the save time, which would
// make an 8:46 price file read as "from 9:17"): the first of these top-level
// fields, an NWS grid's updateTime, or a forecast's current.time placed by its UTC offset.
function dataTimeOf(text) {
  var j;
  try { j = JSON.parse(text); } catch (err) { return ''; }
  if (!j || typeof j !== 'object') return '';
  var keys = ['fetched', 'generated_at', 'generated', 'updated', 'pricedAt'];
  for (var i = 0; i < keys.length; i++) {
    var v = j[keys[i]];
    if (typeof v === 'string' && !isNaN(Date.parse(v))) return v;
  }
  // an NWS forecast grid: the time the NWS issued it
  if (j.properties && typeof j.properties.updateTime === 'string' && !isNaN(Date.parse(j.properties.updateTime))) return j.properties.updateTime;
  if (j.current && typeof j.current.time === 'string' && typeof j.utc_offset_seconds === 'number') {
    var t = Date.parse(j.current.time + 'Z') - j.utc_offset_seconds * 1000;
    if (!isNaN(t)) return new Date(t).toISOString();
  }
  return '';
}

function saveDataCopy(key, response) {
  if (!response || !response.ok || response.type === 'opaque') return;
  var copy = response.clone();
  copy.text().then(function(body) {
    var h = new Headers(copy.headers);
    h.set('x-agsist-saved', new Date().toISOString());
    var dt = dataTimeOf(body);
    if (dt) h.set('x-agsist-data-time', dt);
    h.delete('content-encoding'); h.delete('content-length'); // the body is stored decoded
    return caches.open(CACHE_NAME).then(function(cache) {
      return cache.put(key, new Response(body, { status: copy.status, statusText: copy.statusText, headers: h }));
    });
  }).catch(function(){}); // quota or a body error: just no saved copy
}

function tellPage(clientId, feed, cached, reason) {
  if (!clientId || !self.clients || !self.clients.get) return;
  self.clients.get(clientId).then(function(c) {
    if (c) c.postMessage({ type: 'agsist-saved-data', feed: feed, reason: reason,
      dataTime: cached.headers.get('x-agsist-data-time') || '', saved: cached.headers.get('x-agsist-saved') || '' });
  }).catch(function(){});
}

// Network first; after SAVED_TIMEOUT_MS with no answer, or on a failure, the
// last good copy. A late network answer still refreshes the saved copy.
function savedDataFetch(request, clientId) {
  var feed = savedDataFeed(request.url), key = savedDataKey(request);
  return new Promise(function(resolve, reject) {
    var done = false, timer = null;
    function fromCache(reason, otherwise) {
      return caches.match(key).then(function(cached) {
        if (done) return;
        if (cached) { done = true; clearTimeout(timer); tellPage(clientId, feed, cached, reason); resolve(cached); }
        else if (otherwise) otherwise();
      }).catch(function() { if (!done && otherwise) otherwise(); });
    }
    timer = setTimeout(function() { fromCache('timeout'); }, SAVED_TIMEOUT_MS);
    fetch(request).then(function(response) {
      saveDataCopy(key, response);
      if (done) return;
      if (response && response.ok) { done = true; clearTimeout(timer); resolve(response); return; }
      fromCache('failed', function() { done = true; clearTimeout(timer); resolve(response); });
    }, function(err) {
      if (done) return;
      fromCache('failed', function() { done = true; clearTimeout(timer); reject(err); });
    });
  });
}

// Install: the offline page, plus the page that installed this worker and
// the price file. That first page loaded before the worker was in control,
// so without this a reader who opens the site once and loses signal has
// nothing saved. The page usually comes from the browser's HTTP cache (no
// second download). Best effort, capped at 5 s, never blocks install.
function precacheOffline() {
  var base = caches.open(CACHE_NAME).then(function(cache) {
    return cache.add(new Request(OFFLINE_PAGE, { cache: 'reload' }));
  }).catch(function(){});
  var extra = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
    var jobs = list.map(function(c) {
      var u = new URL(c.url);
      if (u.origin !== self.location.origin) return null;
      return fetch(c.url, { credentials: 'same-origin' }).then(function(res) {
        if (!res || !res.ok || (res.headers.get('content-type') || '').indexOf('text/html') < 0) return;
        return caches.open(CACHE_NAME).then(function(cache) { return cache.put(c.url, res); });
      }).catch(function(){});
    });
    jobs.push(fetch(self.location.origin + '/data/prices.json').then(function(res) {
      saveDataCopy(self.location.origin + '/data/prices.json', res);
    }).catch(function(){}));
    return Promise.all(jobs);
  }).catch(function(){});
  var cap = new Promise(function(resolve) { setTimeout(resolve, 5000); });
  return Promise.all([base, Promise.race([extra, cap])]);
}

// Network and cache both failed. A page: its saved copy under any query
// (/cash-bids?zip=54728 -> /cash-bids), else the offline page.
function offlineFallback(request) {
  var quiet = new Response('', { status: 504, statusText: 'network unavailable' });
  if (request.mode !== 'navigate') return quiet;
  return caches.match(request, { ignoreSearch: true }).then(function(page) {
    return page || caches.match(OFFLINE_PAGE);
  }).then(function(page) { return page || quiet; }).catch(function() { return quiet; });
}

// ── Instant release alerts (2026-12-10, subs worker v5.82) ────────
// The worker sends an empty push the moment a report is read; this asks the
// worker for the one line kept for this browser's reports and shows it. If the
// worker cannot be reached, a plain line still shows (a push must always show
// something), never an old figure.
var FLASH_API = 'https://agsist-api.dnilgis.workers.dev';
var FLASH_PAGES = { wasde: '/usda-calendar', cot: '/cot', 'crop-progress': '/conditions', 'export-sales': '/markets' };
function flashId(endpoint) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)).then(function(buf) {
    return Array.prototype.map.call(new Uint8Array(buf).slice(0, 16), function(x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  });
}
function flashShow(f) {
  var page = f && FLASH_PAGES[f.kind] ? FLASH_PAGES[f.kind] : '/usda-calendar';
  return self.registration.showNotification(f && f.title ? f.title : 'AGSIST', {
    body: f && f.text ? f.text : 'A report you asked about is out. Tap to see it.',
    tag: f ? 'flash-' + f.kind + '-' + f.day : 'flash',
    icon: '/img/icon-192.png',
    badge: '/img/icon-192.png',
    data: { url: page }
  });
}
self.addEventListener('push', function(e) {
  e.waitUntil(
    self.registration.pushManager.getSubscription().then(function(sub) {
      return sub ? flashId(sub.endpoint) : '';
    }).then(function(id) {
      return fetch(FLASH_API + '/flash/latest' + (id ? '?s=' + id : ''), { cache: 'no-store' });
    }).then(function(r) { return r.json(); }).then(function(d) {
      var f = d && (d.flash || (d.flashes && d.flashes[0]));
      return flashShow(f && FLASH_PAGES[f.kind] ? f : null);
    }).catch(function() { return flashShow(null); })
  );
});
self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  var page = (e.notification.data && e.notification.data.url) || '/usda-calendar';
  if (!/^\/[a-z-]*$/.test(page)) page = '/usda-calendar';
  e.waitUntil(self.clients.openWindow(self.location.origin + page + '?utm_source=push&utm_medium=push&utm_campaign=flash'));
});
