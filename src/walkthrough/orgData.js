// src/walkthrough/orgData.js
//
// The walkthrough's view of the sample nonprofit. The seeded record's
// headline statistics do not agree with the nonprofit side of the demo, so
// the two totals here are the sample program's own, the same ones the admin
// dashboard shows.
//
// The example match sponsor is the seeded one, General Motors, taken from the
// seed itself (company, short name, logo, link, description and the $50,000
// pool), so the demo presents it the way the real app does and the two can
// never drift apart. One figure is the sample program's: what has been
// matched this month is what its donors have rounded up this month, dollar
// for dollar.
//
// Nothing here runs when the file loads (the iPhone app loads this bundle
// too): one imported number and function declarations only.
import { MTD_TOTAL_CENTS } from './npData.js';

/** Whole dollars with thousands separators: 50000 -> "50,000". */
function usd(n) {
  return n.toLocaleString('en-US');
}

/**
 * @param {object} seed - the seeded nonprofit from data/nonprofits.js.
 * @returns {object} the same record (name, EIN, code, brand, Apple status and
 *   match sponsor untouched) with the walkthrough's totals and the sample
 *   program's "matched this month" figure.
 */
export function walkthroughOrg(seed) {
  const sponsor = seed.corporateMatch;
  // This month's round-ups from every active donor, matched dollar for dollar:
  // the same $1,000 the admin Overview shows as "This Month".
  const matched = MTD_TOTAL_CENTS / 100;
  return {
    ...seed,
    raised: 5562, // the six sample charge runs added up (walkthrough/npData.js)
    donors: 128,  // the sample program's active donors
    impact: seed.tagline, // the nonprofit's own line, not a statistic
    corporateMatch: {
      ...sponsor,
      matched,
      // The seed's paragraph quotes its own figure and a cost equivalency for
      // it; this one quotes the sample program's figure and no equivalency.
      impactReport: `This sample match illustrates how a corporate partner can amplify donor impact. In this example, $${usd(matched)} of the $${usd(sponsor.maxAmount)} match pool has been claimed so far this month. Match partners receive a quarterly impact report directly from ${seed.shortName}.`,
    },
  };
}

/**
 * The figures on the admin Overview's sponsor card, worked out from the same
 * match object the donor screens read, so both sides quote one match.
 * @param {{matched:number, maxAmount:number}} match - the walkthrough org's corporateMatch.
 * @returns {{line:string, barWidth:string, note:string}}
 */
export function walkthroughMatchCard(match) {
  // The same rounding as matchProgress() in lib/donorContent.js.
  const pct = Math.round((match.matched / match.maxAmount) * 100);
  return {
    line: `$${usd(match.matched)} of $${usd(match.maxAmount)} matched this month`,
    barWidth: `${pct}%`,
    note: `${pct}% used · $${usd(match.maxAmount - match.matched)} remaining · Resets next month`,
  };
}
