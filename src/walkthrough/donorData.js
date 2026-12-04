// src/walkthrough/donorData.js
//
// The walkthrough donor's sample account: one month of purchases at generic
// merchants, five completed months before it, and every headline figure the
// donor tabs show. It has exactly the keys of DEMO_DATASET in
// lib/donorContent.js, so the screens read it through the same `demoData`.
//
// No dependencies, and nothing here runs when the file loads (the iPhone app
// loads this bundle too): literals and function declarations only. The
// dataset is built on the first call and kept.

// This month's purchases, newest first:
// [days ago, merchant, category, purchase, round-up to the next whole dollar].
// The round-ups add up to $8.44, comfortably above the $5 monthly minimum.
const PURCHASES = [
  [0, 'Corner Coffee', 'Food & Drink', 4.35, 0.65],
  [0, 'Neighborhood Market', 'Groceries', 43.18, 0.82],
  [1, 'Ride Home', 'Transport', 14.40, 0.60],
  [1, 'Movie Night', 'Entertainment', 15.25, 0.75],
  [2, 'Salad Bar', 'Food & Drink', 13.40, 0.60],
  [2, 'Home Goods', 'Shopping', 67.12, 0.88],
  [3, 'Online Order', 'Shopping', 29.55, 0.45],
  [3, 'Morning Coffee', 'Food & Drink', 5.45, 0.55],
  [5, 'Gas Station', 'Fuel', 52.30, 0.70],
  [5, 'Music Plan', 'Subscriptions', 9.99, 0.01],
  [8, 'Pharmacy', 'Health', 18.64, 0.36],
  [8, 'Taco Spot', 'Food & Drink', 11.25, 0.75],
  [9, 'Corner Coffee', 'Food & Drink', 4.20, 0.80],
  [9, 'Neighborhood Market', 'Groceries', 23.48, 0.52],
];

// The five completed months before this one, oldest first. They add up to
// $96.40, the "Total Donated" the account opens with.
const COMPLETED_MONTHS = [15.20, 18.35, 17.90, 20.70, 24.25];

let base = null;

/** `d` as a local YYYY-MM-DD string - the same local-date arithmetic as
 *  daysAgo() in data/transactions.js, because Activity parses these as local
 *  dates. */
function localDay(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function buildBase() {
  const now = new Date();
  // Early in a month no purchase may be dated in the month before: "this
  // month's" round-ups all sit inside this month.
  const maxDaysAgo = now.getDate() - 1;
  const transactions = PURCHASES.map(([daysAgo, merchant, category, amount, roundUp], i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Math.min(daysAgo, maxDaysAgo));
    return { id: i + 1, merchant, amount, roundUp, date: localDay(d), category };
  });
  const currentMonthPending = parseFloat(transactions.reduce((s, t) => s + t.roundUp, 0).toFixed(2));

  // Same six-entry shape as buildMonthlyData() in data/transactions.js: five
  // completed months, then the month in progress.
  const monthlyData = Array.from({ length: 6 }, (_, i) => {
    const offset = 5 - i;
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return {
      month: d.toLocaleString('en-US', { month: 'short' }),
      year: d.getFullYear(),
      monthIndex: d.getMonth(),
      donated: offset === 0 ? currentMonthPending : COMPLETED_MONTHS[i],
    };
  });

  // Same formulas as data/derived.js, so every tab agrees with the rows above.
  const priorMonthsSum = parseFloat(COMPLETED_MONTHS.reduce((s, v) => s + v, 0).toFixed(2));
  const last = COMPLETED_MONTHS[COMPLETED_MONTHS.length - 1];
  const prev = COMPLETED_MONTHS[COMPLETED_MONTHS.length - 2];
  return Object.freeze({
    transactions: Object.freeze(transactions),
    monthlyData: Object.freeze(monthlyData),
    currentMonthPending,
    priorMonthsSum,
    monthsGiving: monthlyData.length,
    avgPerMonth: parseFloat((priorMonthsSum / COMPLETED_MONTHS.length).toFixed(2)),
    momChange: parseFloat(((last - prev) / prev * 100).toFixed(1)),
    totalRoundupsCount: transactions.length * monthlyData.length,
    sinceLabel: `Since ${monthlyData[0].month} ${monthlyData[0].year}`,
  });
}

/**
 * The walkthrough's donor dataset.
 * @param {Array<{amount:number}>} [extras] - Give Extra gifts made on this
 *   page load, newest first. Each one becomes a row at the top of the
 *   activity list; a gift is not a round-up, so no other figure here moves.
 * @returns {object} DEMO_DATASET-shaped. With no gifts it is the one cached,
 *   frozen object, so its reference is stable between renders.
 */
export function walkthroughDataset(extras) {
  if (!base) base = buildBase();
  if (!extras || extras.length === 0) return base;
  const today = localDay(new Date());
  const gifts = extras.map((g, i) => ({
    id: `wt-gift-${extras.length - i}`, // counted from the oldest, so a row keeps its key as gifts are added
    merchant: 'Extra gift to BGCA',
    amount: g.amount,
    roundUp: g.amount,
    date: today,
    category: 'One-time gift',
    gift: true,
  }));
  return { ...base, transactions: [...gifts, ...base.transactions] };
}

/**
 * The tax year the Activity card should summarise: the year of the latest
 * completed month. In January the plain calendar year has no completed month
 * yet and the card would read $0.00.
 * @param {Array<{year:number}>} monthlyData - last entry = the month in progress.
 * @returns {number}
 */
export function wtTaxYear(monthlyData) {
  return monthlyData[monthlyData.length - 2].year;
}
