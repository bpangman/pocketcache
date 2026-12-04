// src/walkthrough/orgData.js
//
// The walkthrough's view of the sample nonprofit. The seeded record carries a
// real company as its example match sponsor and headline statistics that do
// not agree with the nonprofit side of the demo; here the sponsor is an
// obviously generic one (no logo, no outside link) and the two totals are the
// sample program's own, the same ones the admin dashboard shows.
//
// No dependencies, and nothing here runs when the file loads (the iPhone app
// loads this bundle too): one function declaration only.

/**
 * @param {object} seed - the seeded nonprofit from data/nonprofits.js.
 * @returns {object} the same record (name, EIN, code, brand and Apple status
 *   untouched) with walkthrough totals and a generic sponsor.
 */
export function walkthroughOrg(seed) {
  return {
    ...seed,
    raised: 5562, // the six sample charge runs added up (walkthrough/npData.js)
    donors: 128,  // the sample program's active donors
    impact: seed.tagline, // the nonprofit's own line, not a statistic
    corporateMatch: {
      company: 'Community Partner',
      companyShort: 'Community Partner',
      maxAmount: 2000,
      matched: 1000,
      active: true,
      sample: true,
      description: 'A local business partner matches every donor round-up dollar-for-dollar this month.',
      logoUrl: null,
      impactUrl: null,
      impactReport: 'A corporate partner can match donor round-ups for a month or a season. Match partners receive an impact report directly from the nonprofit.',
    },
  };
}
