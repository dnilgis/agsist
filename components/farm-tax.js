/* farm-tax.js: the arithmetic behind /farm-tax (Dec 13, 2026).
 *
 * Pure functions, no DOM. The page (farm-tax-ui.js) and the tests (test/farm-tax.test.mjs) run this same
 * file with the same figures: data/farm-tax-2026.json, where every number carries the IRS source it was
 * read from. Nothing here holds a tax figure of its own.
 *
 * The estimate, for a sole proprietor filing Schedule F, federal only:
 *   SE tax          net earnings = 92.35% of net farm profit (none under $400); 12.4% on net earnings up to the
 *                   Social Security wage base less W-2 wages; 2.9% on all of it (Schedule SE 2026)
 *   Add'l Medicare  0.9% on wages and SE earnings over the filing status threshold (Form 8959)
 *   AGI             farm profit + wages + other income - half the SE tax - adj
 *   adj             Schedule 1 deductions tied to the farm (self-employed health insurance, your own SEP or
 *                   401(k) deposit): they lower AGI and qualified business income, never SE tax (Form 8995
 *                   instructions); the tax moves section uses it
 *   below           deductions taken after AGI on top of the standard deduction (from 2026, the cash gift to charity
 *                   a non-itemizer may deduct, P.L. 119-21 section 70424): they lower taxable income only
 *   aged            p.old: how many filers on the return are 65 or over (0, 1, or 2 on a joint return). Each adds the
 *                   section 63(f) amount to the standard deduction (Rev. Proc. 2025-32 section 4.14(3): the married
 *                   amount on a joint or separate return, the unmarried amount otherwise). On a separate return only
 *                   the filer counts here.
 *   senior          the enhanced deduction for seniors (Schedule 1-A 2026, Part V): $6,000 less 6% of MAGI over the
 *                   threshold, figured once and taken for each filer 65 or over; none on a separate return. MAGI here
 *                   is AGI (the page has no excluded foreign or Puerto Rico income). Lowers taxable income only.
 *   QBI             20% of (farm profit - half the SE tax - adj), capped at 20% of taxable income before it, only
 *                   while taxable income before it is at or under the threshold (Form 8995); above, left out
 *   income tax      the 2026 rate schedule on AGI - standard deduction - aged - senior - below - QBI
 * Not in it: credits, itemized deductions, capital gains rates, the net investment income tax, state tax.
 *
 * window.AgFarmTax (browser) / module.exports (node).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.AgFarmTax = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUSES = ['mfj', 'single', 'hoh', 'mfs'];
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function n0(v) { return num(v) ? v : 0; }
  /* to the cent, half away from zero, as the forms round each line (the 1e-6 of a cent absorbs float error) */
  function c2(v) { return (v < 0 ? -1 : 1) * Math.round(Math.abs(v) * 100 + 1e-6) / 100; }

  /* tax on taxable income from a schedule of [over, rate, base] rows */
  function schedTax(rows, ti) {
    if (!(ti > 0)) return 0;
    var t = 0;
    for (var i = 0; i < rows.length; i++) {
      var lo = rows[i][0], hi = i + 1 < rows.length ? rows[i + 1][0] : Infinity;
      if (ti <= lo) break;
      t += (Math.min(ti, hi) - lo) * rows[i][1];
    }
    return t;
  }
  function rateAt(rows, ti) {
    var r = rows[0][1];
    for (var i = 0; i < rows.length; i++) if (ti > rows[i][0]) r = rows[i][1];
    return r;
  }
  function nextEdge(rows, ti) {
    for (var i = 0; i < rows.length; i++) if (rows[i][0] > Math.max(0, ti)) return { edge: rows[i][0], rate: rows[i][1] };
    return null;
  }

  function seTax(F, profit, wages) {
    var se = F.se, ne = profit > 0 ? c2(profit * se.net_earnings_factor) : 0;
    if (ne < se.min_net_earnings) ne = 0;
    var room = Math.max(0, se.ss_wage_base - Math.max(0, n0(wages)));
    var ss = c2(Math.min(ne, room) * se.ss_rate), med = c2(ne * se.medicare_rate);
    return { ne: ne, ss: ss, medicare: med, total: c2(ss + med), half: c2((ss + med) * se.deductible_half) };
  }
  function addlMedicare(F, status, wages, ne) {
    var a = F.additional_medicare, thr = a[status], w = Math.max(0, n0(wages));
    var onW = Math.max(0, w - thr), onSE = Math.max(0, ne - Math.max(0, thr - w));
    return c2((onW + onSE) * a.rate);
  }

  /* the whole estimate. p = {status, profit, wages, other, adj, below, old} */
  /* filers 65 or over that count on this return: up to 2 on a joint return, else 1 */
  function oldCount(status, n) { return Math.max(0, Math.min(status === 'mfj' ? 2 : 1, Math.floor(n0(n)))); }
  /* the section 63(f) addition to the standard deduction for the filers 65 or over */
  function agedStd(F, status, n) {
    var a = F.standard_deduction.aged;
    return oldCount(status, n) * (status === 'mfj' || status === 'mfs' ? a.married : a.unmarried);
  }
  /* Schedule 1-A Part V: line 41 (the phased amount) for each filer 65 or over; none on a separate return */
  function seniorDed(F, status, magi, n) {
    var S = F.senior_deduction, k = oldCount(status, n), thr = S.magi_over[status];
    if (!k || thr == null) return { each: 0, total: 0, cut: 0 };
    var cut = c2(Math.max(0, n0(magi) - thr) * S.phase_out_rate), each = Math.max(0, c2(S.amount - cut));
    return { each: each, total: c2(each * k), cut: cut };
  }

  function estimate(F, p) {
    var status = STATUSES.indexOf(p.status) >= 0 ? p.status : 'mfj';
    var profit = n0(p.profit), wages = Math.max(0, n0(p.wages)), other = n0(p.other), adj = Math.max(0, n0(p.adj)), below = Math.max(0, n0(p.below));
    var se = seTax(F, profit, wages);
    var am = addlMedicare(F, status, wages, se.ne);
    var agi = c2(profit + wages + other - se.half - adj);
    var std = F.standard_deduction[status], old = oldCount(status, p.old), aged = agedStd(F, status, old), sen = seniorDed(F, status, agi, old);
    var tiBefore = Math.max(0, c2(agi - std - aged - sen.total - below));
    var q = F.qbi, qbiBase = Math.max(0, c2(profit - se.half - adj)), qbi = 0, qbiOut = false;
    if (tiBefore <= q.threshold[status]) qbi = c2(Math.min(q.rate * qbiBase, q.rate * tiBefore));
    else if (qbiBase > 0) qbiOut = true;
    var ti = Math.max(0, c2(tiBefore - qbi));
    var rows = F.brackets[status];
    var income = c2(schedTax(rows, ti));
    return {
      status: status, profit: profit, wages: wages, other: other,
      se: se, addlMedicare: am, agi: agi, std: std, old: old, aged: aged, senior: sen.total, seniorEach: sen.each, tiBeforeQbi: tiBefore, qbi: qbi, qbiLeftOut: qbiOut, ti: ti,
      incomeTax: income, total: c2(income + se.total + am), bracket: rateAt(rows, ti), next: nextEdge(rows, ti)
    };
  }
  function totalAt(F, p, profit) { var q = {}; for (var k in p) q[k] = p[k]; q.profit = profit; return estimate(F, q).total; }

  /* what $1,000 more farm profit adds to this year's federal tax */
  function per1000(F, p) { return c2(totalAt(F, p, n0(p.profit) + 1000) - totalAt(F, p, n0(p.profit))); }

  /* farm profit to add before taxable income reaches the next bracket edge (whole dollars, rounded up) */
  function toNextEdge(F, p) {
    var e = estimate(F, p);
    if (!e.next) return null;
    var lo = 0, hi = 1, q = {};
    for (var k in p) q[k] = p[k];
    function ti(d) { q.profit = n0(p.profit) + d; return estimate(F, q).ti; }
    while (ti(hi) < e.next.edge && hi < 1e9) hi *= 2;
    for (var i = 0; i < 80 && hi - lo > 0.005; i++) { var m = (lo + hi) / 2; if (ti(m) < e.next.edge) lo = m; else hi = m; }
    return { edge: e.next.edge, rate: e.next.rate, tiAway: e.next.edge - e.ti, profitAway: Math.ceil(hi) };
  }

  /* sell bu at price this year, or carry it to January: this year's tax with and without */
  function sellNow(F, p, bu, price) {
    var add = Math.max(0, n0(bu)) * Math.max(0, n0(price));
    var base = estimate(F, p).total, more = totalAt(F, p, n0(p.profit) + add);
    var k = totalAt(F, p, n0(p.profit) + 1000 * Math.max(0, n0(price))) - base;
    return { revenue: c2(add), taxIfSold: more, taxIfJanuary: base, change: c2(more - base), per1000bu: c2(k) };
  }

  /* prepaid inputs: the 50% of other farm expenses limit (Pub. 225 chapter 4) */
  function prepay(F, p, amount, otherExpenses, exception) {
    var a = Math.max(0, n0(amount)), lim = num(otherExpenses) ? otherExpenses * F.prepaid_supplies.limit_share_of_other_expenses : null;
    var over = lim != null && a > lim;
    var now = exception || lim == null ? a : Math.min(a, lim);
    var base = estimate(F, p).total, after = totalAt(F, p, n0(p.profit) - now);
    return { amount: a, limit: lim, over: over, deductNow: now, carried: c2(a - now), change: c2(after - base), checked: lim != null };
  }

  /* section 179 cap: dollar limit after the phase-out, then the business income limit */
  function s179Cap(F, cost, placedTotal, businessIncome) {
    var s = F.section_179, lim = Math.max(0, s.limit - Math.max(0, n0(placedTotal) - s.phase_out_start));
    var byDollar = Math.min(Math.max(0, n0(cost)), lim);
    var allowed = Math.min(byDollar, Math.max(0, n0(businessIncome)));
    return { dollarLimit: lim, allowed: allowed, carryover: byDollar - allowed };
  }
  function macrsRow(F, years, conv) {
    var t = F.macrs.half_year[String(years)];
    if (!t) return null;
    var r = t.map(function (x) { return x / 100; });
    if (conv === 'mq4') r = [F.macrs.mid_quarter_q4_first_year[String(years)] / 100];
    return r;
  }
  /* first five years of deductions for one asset: '179', 'bonus' or 'macrs' (half-year) */
  function fiveYears(F, method, cost, years) {
    var c = Math.max(0, n0(cost)), out = [0, 0, 0, 0, 0];
    if (method === '179' || method === 'bonus') { out[0] = c; return out; }
    var r = macrsRow(F, years);
    for (var i = 0; i < 5; i++) out[i] = c2(c * (r[i] || 0));
    return out;
  }

  /* equipment placed in service by Dec 31: this year's tax change under each way of writing it off */
  function equipment(F, p, cost, years) {
    var c = Math.max(0, n0(cost));
    var cap = s179Cap(F, c, c, n0(p.profit) + n0(p.wages));
    var base = estimate(F, p).total;
    var hy = c2(c * macrsRow(F, years)[0]), mq = c2(c * F.macrs.mid_quarter_q4_first_year[String(years)] / 100);
    function after(d) { return c2(totalAt(F, p, n0(p.profit) - d) - base); }
    /* a write-off larger than all of this year's income: AGI goes below zero and that part is a net operating loss */
    function unused(d) { var q = {}; for (var k in p) q[k] = p[k]; q.profit = n0(p.profit) - d; return Math.max(0, c2(-estimate(F, q).agi)); }
    return {
      cost: c, years: years,
      s179: { deduct: cap.allowed, carryover: cap.carryover, change: after(cap.allowed) },
      bonus: { deduct: c2(c * F.bonus.rate), change: after(c2(c * F.bonus.rate)), loss: unused(c2(c * F.bonus.rate)) },
      macrs: { deduct: hy, change: after(hy), mq4: mq, mq4change: after(mq) }
    };
  }

  /* Schedule J: tax with elected farm income spread over the three base years (2026 Schedule J lines) */
  function scheduleJ(F, status, ti, efi, base) {
    var J = F.schedule_j, e = Math.max(0, Math.min(n0(efi), Math.max(0, n0(ti))));
    var t26 = c2(schedTax(F.brackets[status], ti)), line4 = c2(schedTax(F.brackets[status], ti - e)), add = 0;
    J.base_years.forEach(function (y, i) {
      var rows = J[String(y)][status], b = n0(base[i]);
      add += c2(schedTax(rows, b + e / 3)) - c2(schedTax(rows, b));
    });
    var withJ = c2(line4 + add);
    return { efi: e, without: t26, withJ: withJ, saving: c2(t26 - withJ) };
  }
  /* the elected farm income (in $100 steps, up to taxable income and farm profit) that saves the most */
  function bestJ(F, status, ti, farmIncome, base) {
    var cap = Math.max(0, Math.min(n0(ti), n0(farmIncome))), best = scheduleJ(F, status, ti, 0, base);
    for (var e = 100; e <= cap + 0.001; e += 100) {
      var r = scheduleJ(F, status, ti, e, base);
      if (r.saving > best.saving + 0.004) best = r;
    }
    var r2 = scheduleJ(F, status, ti, cap, base);
    if (r2.saving > best.saving + 0.004) best = r2;
    return best;
  }

  return {
    STATUSES: STATUSES, c2: c2, schedTax: schedTax, rateAt: rateAt, nextEdge: nextEdge, seTax: seTax, addlMedicare: addlMedicare,
    oldCount: oldCount, agedStd: agedStd, seniorDed: seniorDed, estimate: estimate, per1000: per1000, toNextEdge: toNextEdge, sellNow: sellNow, prepay: prepay,
    s179Cap: s179Cap, macrsRow: macrsRow, fiveYears: fiveYears, equipment: equipment, scheduleJ: scheduleJ, bestJ: bestJ
  };
});
