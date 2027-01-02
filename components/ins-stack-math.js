/* ins-stack-math.js: the policy arithmetic behind /crop-insurance (Dec 2, 2026). No page code here.

   Every rule is the policy's own, per acre (ARC-CO per base acre):
   - RP, RP-HPE and YP (Common Crop Insurance Policy, Basic Provisions, and the Coarse Grains and Soybean Crop Provisions):
     guarantee = approved yield x coverage level x the higher of the projected or harvest price; revenue to count =
     production x harvest price; it pays the difference. Premium is figured on the projected price (liability =
     approved yield x coverage level x projected price) times the premium rate, less the premium subsidy.
   - SCO (27-SCO Endorsement, sections 1, 6, 7 and 9; RMA, released June 2026): the band from the RP coverage level
     up to the 90% area loss trigger. Supplemental protection = (0.90 - coverage level) x expected crop value
     (liability / coverage level) x the coverage percentage. Premium uses the projected price. It pays on the
     county: payment factor = (0.90 - final area revenue / (expected area yield x the higher of the projected or
     harvest price)) / (0.90 - coverage level), from 0 to 1.
   - ECO (27-ECO Endorsement, sections 1, 6 and 9): from 2027 one band, 90% to 95% of the county's expected revenue.
     ECO protection = expected crop value x 0.05 x the coverage percentage; payment factor = (0.95 - the same county
     ratio) / 0.05, from 0 to 1.
   - ARC-CO (7 CFR 1412; FSA): 90% of benchmark revenue (benchmark yield x benchmark price) minus actual county revenue
     (county yield x the higher of the season-average price or the loan rate), never more than 12% of benchmark
     revenue, paid on 85% of base acres. Shown before the sequestration cut.

   window.AgInsMath; node: module.exports (test/ins-stack-math.test.mjs). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object' && typeof root.document !== 'undefined') root.AgInsMath = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SCO_TRIGGER = 0.90, ECO_TRIGGER = 0.95, ECO_RANGE = 0.05;

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function r2(x) { return Math.round(x * 100) / 100; }
  /* the endorsements' worked examples carry the county ratio and the payment factor to four places (27-ECO section 13:
     0.9263, 0.4740; 27-SCO section 13: 0.600, 0.405) */
  function r4(x) { return Math.round(x * 10000 + 1e-9) / 10000; }

  /* RP, per acre. aph: approved yield; cov: 0.50..0.85; pp, hp: projected and harvest price; y: the farm's yield. */
  function rpLiability(aph, cov, pp) { return aph * cov * pp; }
  function rpGuarantee(aph, cov, pp, hp) { return aph * cov * Math.max(pp, hp); }
  function rpIndemnity(aph, cov, pp, hp, y) { return Math.max(0, rpGuarantee(aph, cov, pp, hp) - y * hp); }
  /* Jan 1, 2027. RP with the harvest price exclusion (RP-HPE): the guarantee stays on the projected price; revenue to
     count is still production x harvest price. Yield Protection (YP): a bushel guarantee (approved yield x coverage
     level) paid at the projected price; the harvest price plays no part. Same Crop Provisions, sections 3 and 11. */
  function hpeIndemnity(aph, cov, pp, hp, y) { return Math.max(0, aph * cov * pp - y * hp); }
  function ypIndemnity(aph, cov, pp, y) { return Math.max(0, (aph * cov - y) * pp); }
  /* one plan by name: 'rp', 'rphpe' or 'yp' */
  function farmIndemnity(plan, aph, cov, pp, hp, y) {
    return plan === 'yp' ? ypIndemnity(aph, cov, pp, y) : (plan === 'rphpe' ? hpeIndemnity(aph, cov, pp, hp, y) : rpIndemnity(aph, cov, pp, hp, y));
  }
  /* the subsidy cliff: for a unit's table {"0.50": s, ...}, each coverage step where RMA's share falls, as
     [from level, to level, share before, share after] */
  function cliffs(tab, covs) {
    var out = [];
    for (var i = 1; i < covs.length; i++) {
      var a = tab[covs[i - 1].toFixed(2)], b = tab[covs[i].toFixed(2)];
      if (a != null && b != null && b < a - 1e-9) out.push([covs[i - 1], covs[i], a, b]);
    }
    return out;
  }

  /* SCO and ECO, per acre, with an RP underlying policy and a 100% coverage percentage unless pct is given.
     ratio = final area revenue / (expected area yield x the higher of the projected or harvest price). */
  function areaRatio(eay, pp, hp, finalYield) { return r4((finalYield * hp) / (eay * Math.max(pp, hp))); }
  function scoProtection(aph, cov, price, pct) { return cov >= SCO_TRIGGER ? 0 : (SCO_TRIGGER - cov) * aph * price * (pct == null ? 1 : pct); }
  function scoFactor(cov, ratio) { return cov >= SCO_TRIGGER ? 0 : r4(clamp01((SCO_TRIGGER - ratio) / (SCO_TRIGGER - cov))); }
  function scoIndemnity(aph, cov, pp, hp, ratio, pct) { return scoProtection(aph, cov, Math.max(pp, hp), pct) * scoFactor(cov, ratio); }
  function ecoProtection(aph, price, pct) { return ECO_RANGE * aph * price * (pct == null ? 1 : pct); }
  function ecoFactor(ratio) { return r4(clamp01((ECO_TRIGGER - ratio) / ECO_RANGE)); }
  function ecoIndemnity(aph, pp, hp, ratio, pct) { return ecoProtection(aph, Math.max(pp, hp), pct) * ecoFactor(ratio); }

  /* farmer-paid premium = protection (or liability) x rate x (1 - subsidy) */
  function farmerPremium(amount, rate, subsidy) { return amount * rate * (1 - subsidy); }

  /* ARC-CO, per base acre: by benchmark yield, bp benchmark price, y county yield, mya season-average price,
     loan the loan rate. Before sequestration. */
  function arcRate(by, bp, y, mya, loan) {
    var br = by * bp, actual = y * Math.max(mya, loan || 0);
    return Math.min(Math.max(0, 0.90 * br - actual), 0.12 * br);
  }
  function arcPerBase(by, bp, y, mya, loan) { return 0.85 * arcRate(by, bp, y, mya, loan); }

  /* One scenario: the county yield falls dy (0.1 = 10%) from its expected level, the harvest price falls dp from the
     projected price; the farm's yield moves with the county's. o: {aph, cov, pp, eay, sco, eco, arc:{by,bp,loan}}. */
  function scenario(o, dy, dp) {
    var hp = o.pp * (1 - dp), farmY = o.aph * (1 - dy), cty = o.eay * (1 - dy);
    var ratio = areaRatio(o.eay, o.pp, hp, cty);
    var out = { hp: hp, farmY: farmY, countyY: cty, ratio: ratio,
      rp: rpIndemnity(o.aph, o.cov, o.pp, hp, farmY),
      sco: o.sco ? scoIndemnity(o.aph, o.cov, o.pp, hp, ratio) : 0,
      eco: o.eco ? ecoIndemnity(o.aph, o.pp, hp, ratio) : 0 };
    out.total = out.rp + out.sco + out.eco;
    if (o.arc && o.arc.by > 0 && o.arc.bp > 0) out.arc = arcPerBase(o.arc.by, o.arc.bp, o.arc.by * (1 - dy), hp, o.arc.loan);
    return out;
  }

  return { SCO_TRIGGER: SCO_TRIGGER, ECO_TRIGGER: ECO_TRIGGER, ECO_RANGE: ECO_RANGE, r2: r2, r4: r4,
    rpLiability: rpLiability, rpGuarantee: rpGuarantee, rpIndemnity: rpIndemnity, hpeIndemnity: hpeIndemnity, ypIndemnity: ypIndemnity, farmIndemnity: farmIndemnity, cliffs: cliffs, areaRatio: areaRatio,
    scoProtection: scoProtection, scoFactor: scoFactor, scoIndemnity: scoIndemnity,
    ecoProtection: ecoProtection, ecoFactor: ecoFactor, ecoIndemnity: ecoIndemnity,
    farmerPremium: farmerPremium, arcRate: arcRate, arcPerBase: arcPerBase, scenario: scenario };
});
