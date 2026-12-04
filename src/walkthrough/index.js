// src/walkthrough/index.js
//
// The ONE door into the walkthrough for the rest of src/. Import the switch
// from here and nowhere else:
//
//   import { WALKTHROUGH } from '../walkthrough/index.js';
//
// The first line below is what makes that safe: a module's imports are
// evaluated before the module itself, so any file that can read WALKTHROUGH
// is guaranteed to run after boot.js has cleaned the address, isolated
// storage and raised the firewall. Any module that touches storage, the
// address or the network while it is being imported MUST import from here.
import './boot.js';

export { WALKTHROUGH, LIVE, NATIVE } from './switch.js';
export {
  wtWait, wtRestart, WT_MS,
  WT_DONOR, WT_ADMIN_EMAIL, WT_CODE, WT_EIN, WT_JOIN_CODE,
  WT_BANKS, WT_BANK_LAST4, WT_CARD,
  WT_CARDS, WT_TRACKED_CARD, WT_PAYMENT_METHOD,
} from './sample.js';
export { wtNotice } from './notice.js';
