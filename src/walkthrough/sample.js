// src/walkthrough/sample.js
//
// The walkthrough's sample people, sample values and waits, in one place, so
// every imitation step shows the same "Alex", the same bank and the same card.
//
// No dependencies, and nothing here runs when the file loads (the
// iPhone app loads this bundle too): literals and two small functions only.

// How long each imitation step shows the real spinner before it "succeeds".
export const WT_MS = {
  sendCode: 700,      // email a 6-digit code
  verifyCode: 600,    // check the code
  sso: 900,           // Apple / Google sign-in
  bank: 1100,         // bank connects
  card: 1200,         // card saves
  ein: 900,           // EIN lookup
  orgCreate: 600,     // create the organisation
  stripeConnect: 1500,
  adminLookup: 500,
  emailChange: 600,
  faceId: 600,
  bankPick: 800,      // payment step: the linked bank selects itself
};

/** Resolves after `ms` - the pause that lets a tap show its spinner. */
export function wtWait(ms) {
  return new Promise(resolve => { setTimeout(resolve, ms); });
}

/** Sign out, delete account, close account: a walkthrough restart is a plain
 *  reload, which boot.js turns into a first load on the fork.
 *
 *  The reload is asked for more than once on purpose. The sheet or menu that
 *  held the button closes in the same tap and unwinds its own history entry
 *  with history.back() (lib/stepHistory.js). In Chromium that step back
 *  cancels a reload that has not gone through yet, and the visitor would stay
 *  signed in on the same screen. So: ask now, ask again as soon as that step
 *  back has landed, and once more on a short timer. A reload that did go
 *  through takes the listener and the timers away with the page. */
export function wtRestart() {
  const reload = () => {
    try { window.location.reload(); } catch { /* nothing else to try */ }
  };
  try { window.addEventListener('popstate', () => { setTimeout(reload, 0); }); } catch { /* the timers still ask */ }
  reload();
  setTimeout(reload, 300);
  setTimeout(reload, 1200);
}

export const WT_DONOR = { name: 'Alex', email: 'alex@example.com', state: 'TX' };
export const WT_ADMIN_EMAIL = 'alex@example.org';
export const WT_CODE = '123456';
export const WT_EIN = '13-5562976';
export const WT_JOIN_CODE = 'BGCA';

// Same keys as BANKS in pages/Onboarding.jsx, generic names only.
export const WT_BANKS = [
  { id: 'sample-bank',  name: 'Sample Bank',          sub: 'Checking, Savings',     color: '#0B2A4A', emoji: '🏦' },
  { id: 'example-cu',   name: 'Example Credit Union', sub: 'Checking, Rewards Card', color: '#0D9488', emoji: '🏦' },
  { id: 'demo-savings', name: 'Demo Savings Bank',    sub: 'Savings, Debit Card',   color: '#003865', emoji: '🏦' },
];
export const WT_BANK_LAST4 = '4821';

export const WT_CARD = { number: '4242 4242 4242 4242', exp: '12/34', cvc: '123', zip: '12345', last4: '4242', brand: 'Visa' };

// Walkthrough twins of DEMO_CARDS, DEFAULT_TRACKED_CARD and
// DEFAULT_PAYMENT_METHOD in store/AppContext.jsx - exactly the same keys, so
// a sign-in to an "existing account" shows the same bank and card a sign-up
// through the imitation bank and card steps ends with.
export const WT_CARDS = [{ id: 1, last4: '4242', brand: 'Visa', name: 'My Visa' }];
export const WT_TRACKED_CARD = { name: 'Sample Bank', last4: '4821', brand: 'Sample Bank', institution: 'Sample Bank' };
export const WT_PAYMENT_METHOD = { type: 'card', label: 'Credit or Debit Card', last4: '4242' };
