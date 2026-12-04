// src/pages/nonprofit/npDataSource.js
//
// Where the admin tabs get their sample data. In the web walkthrough it is
// the fixed program built by walkthrough/npData.js, whose totals agree with
// the donor side of the same demo; everywhere else (the iPhone app, live
// mode) it is demoData.js, value for value and by reference.
//
// The one line below that runs when this file loads only calls the builder
// in the walkthrough. Outside it nothing from walkthrough/ is ever called.
import { WALKTHROUGH } from '../../walkthrough/index.js';
import { buildWtNpData } from '../../walkthrough/npData.js';
import * as real from './demoData';

const src = WALKTHROUGH ? buildWtNpData() : real;

export const DEMO_DONORS = src.DEMO_DONORS;
export const ACTIVE_COUNT = src.ACTIVE_COUNT;
export const PAUSED_COUNT = src.PAUSED_COUNT;
export const BELOW_MIN_COUNT = src.BELOW_MIN_COUNT;
export const MTD_TOTAL = src.MTD_TOTAL;
export const CHARGE_HISTORY = src.CHARGE_HISTORY;
export const GROWTH_CHART = src.GROWTH_CHART;
export const LAST_MONTH_GROSS = src.LAST_MONTH_GROSS;
export const AVG_PER_DONOR = src.AVG_PER_DONOR;
export const FAILED_COUNT = src.FAILED_COUNT;
