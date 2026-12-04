// src/walkthrough/npData.js
//
// The walkthrough's nonprofit dashboard: 2,826 sample donors, six charge runs
// and the headline figures, under the same ten names and field names as
// pages/nonprofit/demoData.js. Unlike that file the totals are fixed, so the
// admin side and the donor side quote the same program: 2,512 active donors,
// $23,400.00 accruing this month, $124,327.00 collected over six runs, and the
// first donor in the list is the sample donor from the donor side.
//
// The program is the size it is so that the example General Motors match
// reads exactly as the app's own sample does (data/nonprofits.js): $23,400 of
// the $50,000 pool matched this month, dollar for dollar on this month's
// round-ups, which is this program's "This Month" total.
//
// Nothing here runs when the file loads (the iPhone app loads this bundle
// too): literals and function declarations only. The data is built on the
// first call and kept.
import { walkthroughDataset } from './donorData.js';

// Charge runs, newest first (the newest is always last month):
// [donors charged, gross, Stripe fees, covered by donors, net to Stripe, failed].
// Fees = 2.2% of gross + $0.30 per donor; donors cover 85% of them;
// net = gross + covered - fees (each to the cent). The six gross figures add
// up to $124,327.00, the "Total Raised" the donor's My Cause tab shows
// (wtProgramTotals below). Gross per donor charged grows from $10.84 to $11.87.
const RUNS = [
  [2349, 27882.60, 1318.12, 1120.40, 27684.88, 37],
  [2171, 25226.90, 1206.29, 1025.35, 25045.96, 19],
  [1962, 22425.70, 1081.97, 919.67, 22263.40, 0],
  [1724, 19325.80, 942.37, 801.01, 19184.44, 0],
  [1458, 16067.20, 790.88, 672.25, 15948.57, 0],
  [1236, 13398.80, 665.57, 565.73, 13298.96, 0],
];

// Active donors at the end of each of the last six months, oldest first. The
// last entry is this month (every active donor row below); the five before it
// are the donors charged in the five newest runs above.
const GROWTH = [1458, 1724, 1962, 2171, 2349, 2512];

// Donor rows: 0 is the sample donor, 1-2511 active, 2512-2727 paused,
// 2728-2825 below the monthly minimum. 2,512 + 216 + 98 = 2,826.
const DONOR_ROWS = 2826;
const FIRST_PAUSED = 2512;
const FIRST_BELOW_MIN = 2728;
// The donors whose card failed in the newest run (RUNS[0] failed = 37): every
// 45th row from row 40, all of them active donors.
const FIRST_FAILED_ROW = 40;
const FAILED_ROW_STEP = 45;

// Every active donor's accrual this month adds up to exactly this. It is also
// what the sample sponsor has matched this month: the seed's $23,400.
const MTD_TOTAL_CENTS = 2340000;
// What the 2,511 other active donors give in a typical month, between them
// ($10.79 each on average; their last month is 1.1 times that, $11.87, the
// newest run's gross per donor).
const OTHERS_MONTHLY_CENTS = 2709400;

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

/** Labels of the last three completed months, newest first. Worked out once:
 *  every row shows the same three months. */
function recentLabels(now) {
  return [1, 2, 3].map(k => shortMonth(now, k));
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

/** Masked the way demoData.js masks, on reserved example domains only. The
 *  letter (26) and the number (99) come round together every 2,574 rows; the
 *  rows after that take the next domain, so no two rows read the same. */
function maskedEmail(i) {
  return `${LETTERS[(i * 7) % 26]}${1 + (i * 13) % 99}***@${DOMAINS[(i + Math.floor(i / 2574)) % 3]}`;
}

/** A monthly round-up total under the $5 minimum: $1.50 to $3.90. */
function belowMinMonthlyCents(i) {
  return 150 + ((i - FIRST_BELOW_MIN) * 60) % 300;
}

function cardFailed(i) {
  const k = (i - FIRST_FAILED_ROW) / FAILED_ROW_STEP;
  return Number.isInteger(k) && k >= 0 && k < RUNS[0][5];
}

function statusFor(i) {
  if (i < FIRST_PAUSED) return 'active';
  if (i < FIRST_BELOW_MIN) return 'paused';
  return 'below-minimum';
}

/** The donor from the donor side of the walkthrough, read from the same
 *  dataset those screens use so the two sides can never quote different
 *  figures for the same person. */
function sampleDonor(now, sample, labels) {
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
      label: labels[k - 1],
      amount: completed[completed.length - k].donated,
    })),
    cardOk: true,
  };
}

function buildDonors(now) {
  const sample = walkthroughDataset();
  const labels = recentLabels(now);
  const weights = Array.from({ length: FIRST_PAUSED - 1 }, (_, n) => 60 + ((n + 1) * 37) % 97);
  const mtdCents = spread(MTD_TOTAL_CENTS - Math.round(sample.currentMonthPending * 100), weights);
  const monthlyCents = spread(OTHERS_MONTHLY_CENTS, weights);

  return Array.from({ length: DONOR_ROWS }, (_, i) => {
    if (i === 0) return sampleDonor(now, sample, labels);
    const status = statusFor(i);
    const monthly = status === 'active' ? monthlyCents[i - 1]
      : status === 'paused' ? 0
      : belowMinMonthlyCents(i);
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
      recentMonths: recentCents.map((cents, k) => ({ label: labels[k], amount: cents / 100 })),
      cardOk: !cardFailed(i),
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
 * The two program figures the donor's My Cause tab shows, from the same
 * tables as the admin tabs: everything collected so far (the six runs) and
 * the active donors. Called only in the walkthrough (walkthrough/orgData.js).
 * @returns {{raised:number, activeDonors:number}}
 */
export function wtProgramTotals() {
  return {
    raised: RUNS.reduce((cents, run) => cents + Math.round(run[1] * 100), 0) / 100,
    activeDonors: FIRST_PAUSED,
  };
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
