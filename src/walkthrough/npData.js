// src/walkthrough/npData.js
//
// The walkthrough's nonprofit dashboard: 144 sample donors, six charge runs
// and the headline figures, under the same ten names and field names as
// pages/nonprofit/demoData.js. Unlike that file the totals are fixed, so the
// admin side and the donor side quote the same program: 128 active donors,
// $1,000.00 accruing this month, $5,562.00 collected over six runs, and the
// first donor in the list is the sample donor from the donor side.
//
// Nothing here runs when the file loads (the iPhone app loads this bundle
// too): literals and function declarations only. The data is built on the
// first call and kept.
import { walkthroughDataset } from './donorData.js';

// Charge runs, newest first (the newest is always last month):
// [donors charged, gross, Stripe fees, covered by donors, net to Stripe, failed].
// Fees = 2.2% of gross + $0.30 per donor; donors cover 85% of them;
// net = gross + covered - fees. The six gross figures add up to $5,562.00,
// the "Total Raised" the donor's My Cause tab shows (walkthrough/orgData.js).
const RUNS = [
  [118, 1254.00, 62.99, 53.54, 1244.55, 2],
  [109, 1131.40, 57.59, 48.95, 1122.76, 1],
  [98, 1003.50, 51.48, 43.76, 995.78, 0],
  [86, 868.60, 44.91, 38.17, 861.86, 0],
  [72, 712.80, 37.28, 31.69, 707.21, 0],
  [61, 591.70, 31.32, 26.62, 587.00, 0],
];

// Active donors at the end of each of the last six months, oldest first. The
// last entry is this month; the five before it are the donors charged in the
// five newest runs above.
const GROWTH = [72, 86, 98, 109, 118, 128];

// Donor rows: 0 is the sample donor, 1-127 active, 128-138 paused,
// 139-143 below the monthly minimum. 128 + 11 + 5 = 144.
const DONOR_ROWS = 144;
const FIRST_PAUSED = 128;
const FIRST_BELOW_MIN = 139;
const BELOW_MIN_MONTHLY_CENTS = [150, 210, 270, 330, 390];
// The two donors whose card failed in the newest run (RUNS[0] failed = 2).
const FAILED_CARD_ROWS = [40, 85];

// Every active donor's accrual this month adds up to exactly this. It is also
// what the sample sponsor has matched this month (walkthrough/orgData.js).
export const MTD_TOTAL_CENTS = 100000;
// What the 127 other active donors give in a typical month, between them.
const OTHERS_MONTHLY_CENTS = 140000;

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DOMAINS = ['example.com', 'example.org', 'example.net'];

let data = null;

/** The first of the month `monthsAgo` months back (or another day of it). */
function monthsBack(now, monthsAgo, day = 1) {
  return new Date(now.getFullYear(), now.getMonth() - monthsAgo, day);
}

function shortMonth(now, monthsAgo) {
  return monthsBack(now, monthsAgo).toLocaleString('default', { month: 'short' });
}

/** Share `totalCents` out by weight in whole cents. Each row gets the floor
 *  of its share and the leftover cents go one each to the first rows, so the
 *  parts add up to the total exactly. */
function spread(totalCents, weights) {
  const sum = weights.reduce((s, w) => s + w, 0);
  const parts = weights.map(w => Math.floor(totalCents * w / sum));
  let left = totalCents - parts.reduce((s, p) => s + p, 0);
  for (let i = 0; left > 0; i += 1, left -= 1) parts[i] += 1;
  return parts;
}

/** Masked the way demoData.js masks, on reserved example domains only. */
function maskedEmail(i) {
  return `${LETTERS[(i * 7) % 26]}${1 + (i * 13) % 99}***@${DOMAINS[i % 3]}`;
}

function statusFor(i) {
  if (i < FIRST_PAUSED) return 'active';
  if (i < FIRST_BELOW_MIN) return 'paused';
  return 'below-minimum';
}

/** The donor from the donor side of the walkthrough, read from the same
 *  dataset those screens use so the two sides can never quote different
 *  figures for the same person. */
function sampleDonor(now, sample) {
  const completed = sample.monthlyData.slice(0, -1);
  return {
    id: 1,
    email: 'a***@example.com',
    joinedDate: monthsBack(now, completed.length),
    status: 'active',
    monthlyAmount: sample.avgPerMonth,
    mtd: sample.currentMonthPending,
    lifetime: sample.priorMonthsSum,
    recentMonths: [1, 2, 3].map(k => ({
      label: shortMonth(now, k),
      amount: completed[completed.length - k].donated,
    })),
    cardOk: true,
  };
}

function buildDonors(now) {
  const sample = walkthroughDataset();
  const weights = Array.from({ length: FIRST_PAUSED - 1 }, (_, n) => 60 + ((n + 1) * 37) % 97);
  const mtdCents = spread(MTD_TOTAL_CENTS - Math.round(sample.currentMonthPending * 100), weights);
  const monthlyCents = spread(OTHERS_MONTHLY_CENTS, weights);

  return Array.from({ length: DONOR_ROWS }, (_, i) => {
    if (i === 0) return sampleDonor(now, sample);
    const status = statusFor(i);
    const monthly = status === 'active' ? monthlyCents[i - 1]
      : status === 'paused' ? 0
      : BELOW_MIN_MONTHLY_CENTS[i - FIRST_BELOW_MIN];
    const mtd = status === 'active' ? mtdCents[i - 1] : Math.round(monthly / 2);
    // Three to six months: every row's three recent months are filled (no
    // empty month, no $0.00 lifetime on the donor sheet), and never more
    // months than there are charge runs.
    const monthsJoined = 3 + i % 4;
    // What the donor gave in a completed month. A paused donor paused this
    // month, so their earlier months still show what they gave.
    const giving = status === 'paused' ? 500 + (i * 53) % 900 : monthly;
    // Newest first, giving slowly growing; the lifetime figure is the months
    // shown plus the older ones.
    const recentCents = [1.1, 1.0, 0.9].map(factor => Math.round(giving * factor));
    const lifetimeCents = recentCents.reduce((s, c) => s + c, 0) + giving * (monthsJoined - recentCents.length);
    return {
      id: i + 1,
      email: maskedEmail(i),
      joinedDate: monthsBack(now, monthsJoined, 1 + (i * 5) % 27),
      status,
      monthlyAmount: monthly / 100,
      mtd: mtd / 100,
      lifetime: lifetimeCents / 100,
      recentMonths: recentCents.map((cents, k) => ({ label: shortMonth(now, k + 1), amount: cents / 100 })),
      cardOk: !FAILED_CARD_ROWS.includes(i),
    };
  });
}

function buildRuns(now) {
  return RUNS.map(([donorsCharged, gross, stripeFees, processingCovered, netToStripe, failures], m) => {
    const period = monthsBack(now, m + 1);
    return {
      period,
      label: period.toLocaleString('default', { month: 'long', year: 'numeric' }),
      shortLabel: period.toLocaleString('default', { month: 'short', year: '2-digit' }),
      donorsCharged,
      gross,
      processingCovered,
      processingAbsorbed: parseFloat((stripeFees - processingCovered).toFixed(2)),
      stripeFees,
      appFees: donorsCharged, // $1 per donor, paid by donors to PocketCache
      netToStripe,
      failures,
      failureStatus: failures > 0 ? 'retrying' : null,
    };
  });
}

/**
 * The walkthrough's nonprofit data, one object with the ten names
 * pages/nonprofit/demoData.js exports. Built once, then the same object.
 */
export function buildWtNpData() {
  if (data) return data;
  const now = new Date();
  const DEMO_DONORS = buildDonors(now);
  const CHARGE_HISTORY = buildRuns(now);
  const countOf = status => DEMO_DONORS.filter(d => d.status === status).length;
  data = {
    DEMO_DONORS,
    ACTIVE_COUNT: countOf('active'),
    PAUSED_COUNT: countOf('paused'),
    BELOW_MIN_COUNT: countOf('below-minimum'),
    MTD_TOTAL: parseFloat(
      DEMO_DONORS.filter(d => d.status === 'active').reduce((s, d) => s + d.mtd, 0).toFixed(2),
    ),
    CHARGE_HISTORY,
    GROWTH_CHART: GROWTH.map((donors, idx) => ({ month: shortMonth(now, GROWTH.length - 1 - idx), donors })),
    LAST_MONTH_GROSS: CHARGE_HISTORY[0].gross,
    AVG_PER_DONOR: parseFloat((CHARGE_HISTORY[0].gross / CHARGE_HISTORY[0].donorsCharged).toFixed(2)),
    FAILED_COUNT: CHARGE_HISTORY[0].failures,
  };
  return data;
}
