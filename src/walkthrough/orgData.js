// src/walkthrough/orgData.js
//
// The walkthrough's view of the sample nonprofit. The seeded record's
// headline statistics do not agree with the nonprofit side of the demo, so
// the two totals here are the sample program's own, the same ones the admin
// dashboard shows.
//
// The example match sponsor is the seeded one, General Motors, exactly as the
// seed has it (company, short name, logo, link, description, the $50,000 pool,
// the $23,400 matched and the impact paragraph), so the demo presents it the
// way the real app does. The sample program is sized to agree with it: what
// has been matched this month is what its donors have rounded up this month,
// dollar for dollar ($23,400.00, walkthrough/npData.js).
//
// Nothing here runs when the file loads (the iPhone app loads this bundle
// too): one import and a function declaration only.
import { wtProgramTotals } from './npData.js';

/**
 * @param {object} seed - the seeded nonprofit from data/nonprofits.js.
 * @returns {object} the same record (name, EIN, code, brand, Apple status and
 *   match sponsor untouched) with the walkthrough's totals.
 */
export function walkthroughOrg(seed) {
  const totals = wtProgramTotals();
  return {
    ...seed,
    raised: totals.raised, // the six sample charge runs added up
    donors: totals.activeDonors, // the sample program's active donors
    impact: seed.tagline, // the nonprofit's own line, not a statistic
  };
}
