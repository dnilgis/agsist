/* ins-stack.js: the /crop-insurance stack planner (Dec 2, 2026; every coverage level, the farm grid and the print sheet Jan 1, 2027). Arithmetic in ins-stack-math.js (AgInsMath).

   Data, on demand: /data/crop-insurance/meta.json and <ST>.json (RMA's actuarial files: county T-yield, expected
   area yield, SCO and ECO rates and subsidy; scripts/build_crop_insurance.py), /data/arc-plc.json and
   /data/arc-plc/<ST>.json (FSA benchmark yields, the 2027 benchmark price and loan rate), /data/prices.json (the
   new-crop futures settle used as the starting projected price). ZIP to county: components/saved-place.js.
   RP premium is not figured (RMA's RP premium method is not published in a form AGSIST could check): the reader
   types the agent's quote, and the page shows only RMA's subsidy share for it. */
(function (w, d) {
  'use strict';
  var M = w.AgInsMath;
  var NAMES = { AL: 'Alabama', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
    FL: 'Florida', GA: 'Georgia', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
    LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
    MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
    NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
    RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
    VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
  var FIPS_ST = { '01': 'AL', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '12': 'FL', '13': 'GA', '16': 'ID',
    '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN',
    '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND',
    '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT',
    '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY' };
  var FUT = { corn: 'corn-dec27', soybeans: 'beans-nov27' }, FUTL = { corn: 'December 2027 corn', soybeans: 'November 2027 soybean' };
  var UNITS = { BU: 'basic', OU: 'optional', EU: 'enterprise' };
  /* [county yield down, harvest price down]; a negative price step is a price rise (the drought year: yield down, price up) */
  var SCEN = [[0, 0], [0.1, 0], [0.2, 0], [0.3, 0], [0, 0.1], [0, 0.2], [0.1, 0.1], [0.2, 0.1], [0.3, 0.1], [0.1, 0.2], [0.2, 0.2], [0.3, 0.2],
    [0.1, -0.15], [0.2, -0.15], [0.3, -0.3]];
  /* Jan 1, 2027: the farm grid, farm yield as a share of APH by the harvest price's change from the projected price (up is positive) */
  var GRID_Y = [1, 0.9, 0.8, 0.7, 0.6, 0.5], GRID_P = [-0.3, -0.2, -0.1, 0, 0.15, 0.3];
  var PLANS = { rp: 'RP', rphpe: 'RP-HPE', yp: 'YP' };

  function $(id) { return d.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(x, dp) { var n = Math.abs(x), s = n.toLocaleString('en-US', { minimumFractionDigits: dp == null ? 2 : dp, maximumFractionDigits: dp == null ? 2 : dp }); return (x < -0.004 ? '-$' : '$') + s; }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function getJSON(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }
  function num(id) { var v = parseFloat(String($(id).value).replace(/[$,]/g, '')); return isFinite(v) ? v : null; }
  function q() { var o = {}; (location.search || '').replace(/^\?/, '').split('&').forEach(function (p) { var kv = p.split('='); if (kv[0]) o[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); }); return o; }

  var META = null, ARC = null, PRICES = null, ST = {}, ARCST = {}, cur = { st: '', fips: '', crop: 'corn', irr: 'n', plan: 'rp' }, typedAph = false, typedPrice = false;

  function say(msg) { $('is-out').innerHTML = '<p class="is-need" role="status">' + msg + '</p>'; }

  function loadState(st) {
    if (ST[st]) return Promise.resolve(ST[st]);
    return getJSON('/data/crop-insurance/' + st + '.json').then(function (j) { ST[st] = j; return j; });
  }
  function loadArc(st) {
    if (ARCST[st] !== undefined) return Promise.resolve(ARCST[st]);
    return getJSON('/data/arc-plc/' + st + '.json').then(function (j) { ARCST[st] = j; return j; }, function () { ARCST[st] = null; return null; });
  }

  function fillStates() {
    var s = $('is-st');
    s.innerHTML = '<option value="">State</option>' + META.states.map(function (k) { return '<option value="' + k + '">' + esc(NAMES[k] || k) + '</option>'; }).join('');
  }
  /* FSA's spelling where the ARC file has the county (McLean, St. Clair), else RMA's (Mclean, St Clair) */
  function arcCounty(st, f) { var A = ARCST[st]; if (A && A.c) for (var i = 0; i < A.c.length; i++) if (A.c[i].f === f) return A.c[i]; return null; }
  function full(st, f) { var a = arcCounty(st, f); return a ? a.n : (ST[st].c[f].n + (st === 'LA' ? ' Parish' : ' County')); }
  function short(st, f) { return full(st, f).replace(/\s+(County|Parish)$/, ''); }
  function fillCounties(st, fips) {
    var c = $('is-co'), S = ST[st], nm = {};
    Object.keys(S.c).forEach(function (f) { nm[f] = short(st, f); });
    var ks = Object.keys(S.c).sort(function (a, b) { return nm[a].localeCompare(nm[b]); });
    c.innerHTML = '<option value="">County</option>' + ks.map(function (f) { return '<option value="' + f + '"' + (f === fips ? ' selected' : '') + '>' + esc(nm[f]) + '</option>'; }).join('');
    c.disabled = false;
  }

  function entry() {
    var S = ST[cur.st], c = S && S.c[cur.fips];
    if (!c) return null;
    var k = c.k[cur.crop];
    if (!k) return { county: c, none: true };
    if (!k[cur.irr]) cur.irr = k.n ? 'n' : 'i';
    return { county: c, k: k, e: k[cur.irr] };
  }

  function arcEntry() {
    var c = arcCounty(cur.st, cur.fips);
    var list = c && c.k && c.k[cur.crop]; if (!list || !list.length) return null;
    var want = cur.irr === 'i' ? 'irr' : 'non', pick = null;
    list.forEach(function (x) { if (!x.sub && x.d === want) pick = x; });
    if (!pick) list.forEach(function (x) { if (!x.sub && x.d === 'all') pick = x; });
    return pick;
  }

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function isoDay(t) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t || ''); return m ? MON[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : String(t || ''); }
  function startPrice() {
    var key = FUT[cur.crop], qd = PRICES && PRICES.quotes && PRICES.quotes[key];
    if (qd && qd.settle > 0 && qd.settle_date) return { p: Math.round(qd.settle * 100) / 10000, line: FUTL[cur.crop] + ' futures settled at $' + (Math.round(qd.settle * 100) / 10000) + ' on ' + isoDay(qd.settle_date) + '.' };
    return null;
  }

  function syncInputs() {
    var x = entry();
    $('is-prac').style.visibility = (x && x.k && x.k.n && x.k.i) ? '' : 'hidden';   /* kept in the grid so nothing moves */
    ['n', 'i'].forEach(function (p) { var b = d.querySelector('#is-prac [data-p="' + p + '"]'); if (b) b.setAttribute('aria-pressed', String(cur.irr === p)); });
    d.querySelectorAll('#is-crop [data-c]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c') === cur.crop)); });
    if (x && x.e && !typedAph) $('is-aph').value = x.e.t ? String(x.e.t) : '';   /* no single county T-yield: the reader types it */
    var sp = startPrice();
    if (!typedPrice) $('is-pp').value = sp ? String(sp.p) : '';
    $('is-ppnote').textContent = (META.pp && META.pp[cur.crop]) ? 'RMA’s ' + META.cy + ' projected price: ' + money(META.pp[cur.crop]) + '.' :
      (sp ? sp.line + ' RMA sets the ' + META.cy + ' projected price from the February average of that contract; until then, type any price.' :
        'RMA sets the ' + META.cy + ' projected price from the February average of the new-crop futures contract. Type a price.');
  }

  function relDate() {
    var m = /^(\d{4})(\d{2})(\d{2})$/.exec(META.released || '');
    return m ? MON[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : '';
  }
  function render() {
    var out = $('is-out');
    if (!META) return;
    if (!cur.st || !cur.fips) { say('Pick a state and county, or type a ZIP code, to see each layer&rsquo;s cost and what it pays.'); return; }
    var x = entry();
    if (!x) { say('No ' + esc(META.cy) + ' corn or soybean SCO and ECO rates in RMA&rsquo;s files for this county.'); return; }
    if (x.none) { say('RMA&rsquo;s ' + esc(META.cy) + ' files have no ' + (cur.crop === 'corn' ? 'corn' : 'soybean') + ' SCO and ECO rates for ' + esc(full(cur.st, cur.fips)) + '.'); return; }
    var aph = num('is-aph'), pp = num('is-pp'), acres = num('is-acres'), cov = parseFloat($('is-cov').value), unit = $('is-unit').value;
    var rpq = num('is-rpq'), sco = $('is-sco').checked, eco = $('is-eco').checked;
    var tnote = x.e.tn && META.t_notes && META.t_notes[x.e.tn] ? esc(META.t_notes[x.e.tn]) + ' Type your own APH yield.' : '';
    if (!(aph > 0 && aph < 1000)) { say((tnote ? tnote + ' ' : '') + 'Type an APH yield between 1 and 999 bushels.'); return; }
    if (!(pp > 0 && pp < 100)) { say('Type a projected price in dollars a bushel.'); return; }
    if (!(acres > 0)) acres = 1;
    var e = x.e, i = META.covs.indexOf(cov), scoRate = e.s[i], ecoRate = e.x;
    var scoProt = sco ? M.scoProtection(aph, cov, pp) : 0, ecoProt = eco ? M.ecoProtection(aph, pp) : 0;
    var scoPrem = sco ? M.farmerPremium(scoProt, scoRate, META.sub.sco) : 0, ecoPrem = eco ? M.farmerPremium(ecoProt, ecoRate, META.sub.eco) : 0;
    var rs = META.rp_sub && META.rp_sub[cur.crop] && META.rp_sub[cur.crop][unit], rpSub = rs ? rs[cov.toFixed(2)] : null;
    var rpPrem = rpq != null && rpq >= 0 ? rpq : null;
    var total = scoPrem + ecoPrem + (rpPrem || 0);
    var ev = aph * pp, volNote = META.vol_src[cur.crop] === String(META.cy) ? '' :
      ' The SCO and ECO rates are read at ' + META.vol_src[cur.crop] + '&rsquo;s price volatility factor (' + META.vol[cur.crop].toFixed(2) + ') until RMA posts the ' + META.cy + ' factor in February.';

    var h = printHead(aph, pp, acres, cov, unit, sco, eco) + (tnote && !typedAph ? '<p class="is-need">' + tnote + '</p>' : '') + '<h2 id="cost">What each layer costs, per acre</h2>' +
      '<div class="is-tw"><table class="is-t"><thead><tr><th>Layer</th><th>Covers</th><th class="n">Farmer pays</th><th class="n">On ' + Math.round(acres).toLocaleString('en-US') + ' ac</th></tr></thead><tbody>' +
      '<tr><th>RP, ' + pct(cov) + ' ' + UNITS[unit] + ' units</th><td>Your farm, to ' + pct(cov) + ' of ' + money(ev, 0) + '</td><td class="n">' + (rpPrem != null ? money(rpPrem) : '<span class="is-ask">your agent&rsquo;s quote</span>') + '</td><td class="n">' + (rpPrem != null ? money(rpPrem * acres, 0) : '') + '</td></tr>' +
      '<tr><th>SCO</th><td>' + (sco ? 'County, ' + pct(cov) + ' to 90%' : 'Not added') + '</td><td class="n">' + (sco ? money(scoPrem) : '') + '</td><td class="n">' + (sco ? money(scoPrem * acres, 0) : '') + '</td></tr>' +
      '<tr><th>ECO</th><td>' + (eco ? 'County, 90% to 95%' : 'Not added') + '</td><td class="n">' + (eco ? money(ecoPrem) : '') + '</td><td class="n">' + (eco ? money(ecoPrem * acres, 0) : '') + '</td></tr>' +
      '<tr class="is-tot"><th>Total</th><td>' + (rpPrem != null ? '' : 'SCO and ECO only') + '</td><td class="n">' + money(total) + '</td><td class="n">' + money(total * acres, 0) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="is-small">' + (rpPrem != null ? 'The RP line is the premium you typed from your agent; this page does not figure RP premium. ' : 'RP premium is not figured here. ') + (rpSub != null ? 'RMA pays ' + pct(rpSub) + ' of the RP premium at ' + pct(cov) + ' on ' + UNITS[unit] + ' units, so your share is ' + pct(1 - rpSub) + ' of the full premium. ' : '') +
      'SCO: ' + money(scoProtForShow(aph, cov, pp)) + ' of protection an acre at a ' + (scoRate * 100).toFixed(2) + '% rate, ' + pct(META.sub.sco) + ' paid by RMA. ' +
      'ECO: ' + money(M.ecoProtection(aph, pp)) + ' an acre at ' + (ecoRate * 100).toFixed(2) + '%, ' + pct(META.sub.eco) + ' paid by RMA.' + volNote + (relDate() ? ' RMA&rsquo;s ' + META.cy + ' files as of ' + relDate() + '.' : '') + '</p>' +
      '<p class="is-note">Estimate from USDA&rsquo;s public rate files; your agent&rsquo;s quote is official.</p>';

    h += levels(aph, pp, cov, unit, sco ? e.s : null);
    h += bands(cov, sco, eco, ev);
    h += farmGrid(aph, cov, pp);
    h += scenarios({ aph: aph, cov: cov, pp: pp, eay: e.e, sco: sco, eco: eco }, total, full(cur.st, cur.fips));
    h += '<p class="is-prt"><button type="button" id="is-print">Print my estimate</button> <span class="is-small">Prints this county&rsquo;s figures with what you typed. Nothing is saved or sent.</span></p>';
    out.removeAttribute('aria-busy');
    out.innerHTML = h;
    try { history.replaceState(null, '', '?fips=' + cur.fips + '&crop=' + cur.crop + (cur.irr === 'i' ? '&irr=1' : '')); } catch (er) {}
  }
  function scoProtForShow(aph, cov, pp) { return M.scoProtection(aph, cov, pp); }

  function today() { var t = new Date(); return MON[t.getMonth()] + ' ' + t.getDate() + ', ' + t.getFullYear(); }
  /* the print sheet's head: shown only on paper (print CSS), what was typed and the date. The APH says whether it is
     RMA's county T-yield (nothing typed) or the reader's; the projected price carries its source and date. */
  function priceSource(pp) {
    var sp = startPrice(), rma = META.pp && META.pp[cur.crop];
    if (!typedPrice && rma) return 'RMA&rsquo;s ' + esc(META.cy) + ' projected price';
    if (!typedPrice && sp) return esc(sp.line.replace(/\.$/, ''));
    return 'typed by you' + (rma ? '; RMA&rsquo;s ' + esc(META.cy) + ' projected price is ' + money(rma) : (sp ? '; ' + esc(sp.line.replace(/\.$/, '')) : ''));
  }
  function printHead(aph, pp, acres, cov, unit, sco, eco) {
    return '<div class="is-ponly"><p><b>Crop insurance estimate, ' + esc(full(cur.st, cur.fips)) + ', ' + esc(NAMES[cur.st] || cur.st) + '</b></p><p>' +
      (cur.crop === 'corn' ? 'Corn' : 'Soybeans') + ', ' + (cur.irr === 'i' ? 'irrigated' : 'non-irrigated') + '. ' +
      (typedAph ? 'APH ' + aph + ' bu (typed by you)' : 'Yield ' + aph + ' bu, RMA&rsquo;s county T-yield (no APH typed)') +
      '. Projected price ' + money(pp) + ' (' + priceSource(pp) + '). ' +
      Math.round(acres).toLocaleString('en-US') + ' acres, ' + UNITS[unit] + ' units, ' + pct(cov) + ' coverage' + (sco ? ', SCO' : '') + (eco ? ', ECO' : '') +
      '. Printed ' + today() + ' from agsist.com/crop-insurance. RMA&rsquo;s ' + esc(META.cy) + ' files as of ' + relDate() + '.' +
      ' Sources: USDA Risk Management Agency, USDA Farm Service Agency, CME Group futures settles.</p><p><b>Estimate; your agent&rsquo;s quote is official.</b></p></div>';
  }

  /* Jan 1, 2027: every coverage level side by side. The guarantee is the policy's own arithmetic; the subsidy is RMA's
     table (meta.rp_sub, and meta.sub_plans says which plans share it); SCO's farmer premium is the same figure as the
     cost table's at each level. RP, RP-HPE and YP premiums are not figured (not yet checked against RMA's own
     Cost Estimator), so no premium column is drawn for them. */
  function levels(aph, pp, cov, unit, scoRates) {
    var rs = META.rp_sub && META.rp_sub[cur.crop];
    if (!rs || !rs.EU || !rs.OU) return '';
    var plans = (META.sub_plans || ['rp']).map(function (k) { return PLANS[k]; }).filter(Boolean);
    var rows = META.covs.map(function (c, i) {
      var k = c.toFixed(2), b = rs.OU[k], en = rs.EU[k];
      var scoPrem = scoRates ? M.farmerPremium(M.scoProtection(aph, c, pp), scoRates[i], META.sub.sco) : null;
      return '<tr' + (c === cov ? ' class="is-cur"' : '') + '><th>' + pct(c) + '</th><td class="n">' + money(aph * c * pp) + '<br><span class="is-ask">' + (aph * c).toFixed(1) + ' bu</span>' +
        '</td><td class="n">' + (b != null ? pct(b) + ' / ' + pct(1 - b) : '') + '</td><td class="n">' + (en != null ? pct(en) + ' / ' + pct(1 - en) : '') + '</td>' +
        (scoRates ? '<td class="n">' + money(scoPrem) + '</td>' : '') + '</tr>';
    }).join('');
    function cliffLine(tab, name) {
      var cs = M.cliffs(tab, META.covs).filter(function (x) { return x[0] >= 0.75 - 1e-9; });   /* the steps above 75% */
      if (!cs.length) return '';
      return 'On ' + name + ' units your share of the full premium ' + cs.map(function (x) { return 'goes from ' + pct(1 - x[2]) + ' at ' + pct(x[0]) + ' to ' + pct(1 - x[3]) + ' at ' + pct(x[1]); }).join(', ') + '. ';
    }
    var cl = cliffLine(rs.EU, 'enterprise') + cliffLine(rs.OU, 'basic and optional');
    return '<h2 id="levels">Every coverage level</h2>' +
      '<p class="is-small">Per acre on your APH at the projected price. RMA pays / you pay: the share of the full premium, from RMA&rsquo;s ' + esc(META.cy) + ' subsidy table' +
      (plans.length > 1 ? ', the same for ' + plans.join(', ').replace(/, ([^,]*)$/, ' and $1') : ' for RP') + '.</p>' +
      '<div class="is-tw"><table class="is-t is-lv"><thead><tr><th>Level</th><th class="n">Guarantee</th><th class="n">Basic or optional</th><th class="n">Enterprise</th>' +
      (scoRates ? '<th class="n">SCO, you pay</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="is-small"><b>The subsidy cliff.</b> ' + cl +
      (cl ? 'Each step up also raises the full premium, so the dollars you pay climb faster than the coverage. ' : '') +
      'RP&rsquo;s dollar guarantee rises if the harvest price is above the projected price; RP-HPE&rsquo;s and YP&rsquo;s do not. RP, RP-HPE and YP premiums are not figured here until they match RMA&rsquo;s own Cost Estimator; ask your agent for them.</p>';
  }

  /* Jan 1, 2027: what the farm policy pays, by farm yield and harvest price */
  function farmGrid(aph, cov, pp) {
    var plan = cur.plan;
    var seg = '<div class="is-seg is-plan" role="group" aria-label="Plan">' + Object.keys(PLANS).map(function (k) {
      return '<button type="button" data-plan="' + k + '" aria-pressed="' + (k === plan) + '">' + PLANS[k] + '</button>'; }).join('') + '</div>';
    var head = GRID_P.map(function (dp) { return '<th class="n">' + money(pp * (1 + dp)) + '<br><span class="is-ask">' + (dp === 0 ? 'same' : (dp > 0 ? '+' : '&minus;') + pct(Math.abs(dp))) + '</span></th>'; }).join('');
    var rows = GRID_Y.map(function (fy) {
      var y = aph * fy;
      return '<tr><th>' + pct(fy) + '<br><span class="is-ask">' + y.toFixed(0) + ' bu</span></th>' + GRID_P.map(function (dp) {
        var v = M.farmIndemnity(plan, aph, cov, pp, pp * (1 + dp), y);
        return '<td class="n">' + (v > 0.004 ? money(v, 0) : '&ndash;') + '</td>'; }).join('') + '</tr>';
    }).join('');
    return '<h2 id="grid">What your farm policy pays</h2>' + seg +
      '<p class="is-small">' + PLANS[plan] + ' at ' + pct(cov) + ', per acre, before premium, to the dollar. Rows: your farm&rsquo;s yield as a share of your APH. Columns: the harvest price, and its change from the projected price. ' +
      (plan === 'rp' ? 'RP raises the guarantee when the harvest price is above the projected price.' : plan === 'rphpe' ? 'RP-HPE keeps the guarantee at the projected price, so a price rise does not raise it.' :
        'YP pays lost bushels at the projected price; the harvest price does not change it.') + ' Set cases, not forecasts.</p>' +
      '<div class="is-tw"><table class="is-t is-s is-g"><thead><tr><th>Yield</th>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function bands(cov, sco, eco, ev) {
    var W = 100, seg = [['rp', 0, cov, 'RP on your farm']];
    if (sco) seg.push(['sco', cov, 0.9, 'SCO on the county']);
    if (eco) seg.push(['eco', 0.9, 0.95, 'ECO on the county']);
    var top = eco ? 0.95 : (sco ? 0.9 : cov);
    seg.push(['gap', top, 1, 'Not covered']);
    var bar = seg.map(function (s) {
      return '<rect class="is-b-' + s[0] + '" x="' + (s[1] * W).toFixed(2) + '" y="0" width="' + ((s[2] - s[1]) * W).toFixed(2) + '" height="10"></rect>';
    }).join('');
    var key = seg.map(function (s) {
      return '<li><span class="is-sw is-b-' + s[0] + '"></span>' + esc(s[3]) + ': ' + pct(s[1]) + ' to ' + pct(s[2]) + ' (' + money((s[2] - s[1]) * ev, 0) + ' an acre)</li>';
    }).join('');
    return '<h2 id="bands">The guarantee bands</h2><p class="is-small">Share of the expected revenue on your APH yield at the projected price, ' + money(ev, 0) + ' an acre.</p>' +
      '<svg class="is-bar" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="Guarantee bands">' + bar + '</svg>' +
      '<div class="is-ticks" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div><ul class="is-key">' + key + '</ul>';
  }

  function scenarios(o, prem, cname) {
    var A = arcEntry(), Y = ARC && ARC.years && ARC.years[String(META.cy)], cy = Y && Y.crops && Y.crops[cur.crop];
    if (A && cy && cy.bp) o.arc = { by: A.by, bp: cy.bp.value, loan: cy.loan };
    var rows = SCEN.map(function (sv) {
      var s = M.scenario(o, sv[0], sv[1]);
      var lab = sv[0] === 0 && sv[1] === 0 ? 'No change' :
        [sv[0] ? 'Yield &minus;' + pct(sv[0]) : '', sv[1] ? 'price ' + (sv[1] < 0 ? '+' : '&minus;') + pct(Math.abs(sv[1])) : ''].filter(Boolean).join(', ');
      lab = lab.charAt(0).toUpperCase() + lab.slice(1);
      return '<tr><th>' + lab + '</th><td class="n">' + money(s.rp, 0) + '</td><td class="n">' + (o.sco ? money(s.sco, 0) : '') + '</td><td class="n">' + (o.eco ? money(s.eco, 0) : '') +
        '</td><td class="n"><b>' + money(s.total, 0) + '</b></td><td class="n">' + (s.arc != null ? money(s.arc, 0) : 'n/a') + '</td></tr>';
    }).join('');
    return '<h2 id="scenarios">What it pays if</h2>' +
      '<p class="is-small">Per acre, before premium, to the dollar. Yield is the county yield; price is the harvest price. Each line moves the county yield from RMA&rsquo;s expected county yield (' + o.eay.toFixed(1) + ' bu) and the harvest price from the projected price; your farm&rsquo;s yield is assumed to fall by the same share from your APH. These are set cases, not forecasts.</p>' +
      '<div class="is-tw"><table class="is-t is-s"><thead><tr><th>If</th><th class="n">RP</th><th class="n">SCO</th><th class="n">ECO</th><th class="n">All three</th><th class="n">ARC-CO per base acre</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="is-small">' + (o.arc ? 'ARC-CO: FSA&rsquo;s benchmark yield for ' + esc(cname) + ' (' + o.arc.by.toFixed(1) + ' bu, the ' + esc((ARC.fsa && ARC.fsa.py) || '') + ' county file) times the estimated ' + META.cy + ' benchmark price (' + money(o.arc.bp) + '), with the county yield moved by the same share from that benchmark and the season-average price set equal to the harvest price. Paid on 85% of base acres, before the sequestration cut. ARC-CO pays on base acres, insurance on planted acres.' :
        'ARC-CO: no FSA benchmark yield on file for this county and crop.') + '</p>' +
      '';
  }

  function pickCounty(st, fips) {
    cur.st = st; cur.fips = fips || '';
    $('is-st').value = st;
    return Promise.all([loadState(st), loadArc(st)]).then(function () { fillCounties(st, cur.fips); typedAph = false; syncInputs(); render(); },
      function () { say('The county figures for ' + esc(NAMES[st] || st) + ' did not load. <button type="button" id="is-retry">Try again</button>'); var b = $('is-retry'); if (b) b.onclick = function () { pickCounty(st, fips); }; });
  }

  function cname(s) { return String(s || '').toLowerCase().replace(/\s+(county|parish)$/, '').replace(/^sainte\s+/, 'ste ').replace(/^saint\s+/, 'st ').replace(/[^a-z]/g, ''); }
  function byZip(zip, quiet) {
    var P = w.AgSavedPlace; if (!P || !/^\d{5}$/.test(zip)) { $('is-zipmsg').textContent = 'Type a 5-digit ZIP code.'; return; }
    if (!quiet) P.save(zip);
    P.full().then(function (p) {
      if (!p || !p.state || !p.county || META.states.indexOf(p.state) < 0) { $('is-zipmsg').textContent = 'No county found for that ZIP in the rate files. Pick the county below.'; return; }
      Promise.all([loadState(p.state), loadArc(p.state)]).then(function (r) {
        var S = r[0];
        var want = cname(p.county), f = '';
        Object.keys(S.c).forEach(function (k) { if (cname(S.c[k].n) === want || cname(short(p.state, k)) === want) f = k; });
        $('is-zipmsg').textContent = f ? '' : 'That ZIP is in ' + p.county + ' County, which has no rates on file. Pick a county below.';
        pickCounty(p.state, f);
      });
    }, function () { $('is-zipmsg').textContent = 'The ZIP lookup did not answer. Pick the county below.'; });
  }

  function bind() {
    $('is-st').onchange = function () { if (this.value) pickCounty(this.value, ''); };
    $('is-co').onchange = function () { cur.fips = this.value; typedAph = false; syncInputs(); render(); };
    $('is-zipf').onsubmit = function (ev) { ev.preventDefault(); byZip(String($('is-zip').value).trim()); };
    d.querySelectorAll('#is-crop [data-c]').forEach(function (b) { b.onclick = function () { cur.crop = b.getAttribute('data-c'); typedAph = false; typedPrice = false; syncInputs(); render(); }; });
    d.querySelectorAll('#is-prac [data-p]').forEach(function (b) { b.onclick = function () { cur.irr = b.getAttribute('data-p'); typedAph = false; syncInputs(); render(); }; });
    $('is-aph').oninput = function () { typedAph = true; render(); };
    $('is-pp').oninput = function () { typedPrice = true; render(); };
    ['is-acres', 'is-rpq'].forEach(function (id) { $(id).oninput = render; });
    ['is-cov', 'is-unit', 'is-sco', 'is-eco'].forEach(function (id) { $(id).onchange = render; });
    $('is-out').addEventListener('click', function (ev) {
      var t = ev.target, b = t.closest && t.closest('[data-plan]');
      if (b) { cur.plan = b.getAttribute('data-plan'); render(); var nb = d.querySelector('#is-out [data-plan="' + cur.plan + '"]'); if (nb) nb.focus(); return; }
      if (t.id === 'is-print') w.print();
    });
  }

  function start() {
    var Q = q();
    if (Q.crop === 'soybeans') cur.crop = 'soybeans';
    if (Q.irr === '1') cur.irr = 'i';
    Promise.all([getJSON('/data/crop-insurance/meta.json'), getJSON('/data/arc-plc.json').catch(function () { return null; }),
      getJSON('/data/prices.json').catch(function () { return null; })]).then(function (r) {
      META = r[0]; ARC = r[1]; PRICES = r[2];
      $('is-cy').textContent = META.cy;
      fillStates(); bind();
      var f = /^\d{5}$/.test(Q.fips || '') ? Q.fips : '', st = f ? FIPS_ST[f.slice(0, 2)] : '';
      if (st && META.states.indexOf(st) >= 0) return pickCounty(st, f);
      syncInputs(); render();
      var sp = w.AgSavedPlace && w.AgSavedPlace.read && w.AgSavedPlace.read();
      if (sp && sp.zip) { $('is-zip').value = sp.zip; byZip(sp.zip, true); }
    }, function () {
      var out = $('is-out'); out.removeAttribute('aria-busy');
      out.innerHTML = '<p class="is-need" role="status">The rate files did not load. <button type="button" id="is-retry">Try again</button></p>';
      $('is-retry').onclick = function () { out.innerHTML = '<p class="is-need">Trying again.</p>'; start(); };
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
