// src/walkthrough/storageOverlay.js
//
// "First load, every load" and "nothing is saved", by construction: while the
// walkthrough is on, localStorage and sessionStorage read and write two
// in-memory Maps instead of the browser's real stores. The app never sees a
// key a real session left behind and never writes one, so a reload is a full
// reset and a visitor who used the real web app yesterday loses nothing by
// opening the demo today.
//
// The PROTOTYPE is patched, never the localStorage object itself: in WebKit
// assigning a method on that object stores a key with the method's name.
//
// Nothing runs while this file is being imported: the originals, the two store
// objects and the Maps are all captured inside installStorageOverlay().

import { LIVE_KEY } from './switch.js';

// Keys that keep living in the real store: the password wall's three keys, one
// per door (both stores each: landing/assets/gate.js remembers an unlock in
// localStorage, or in sessionStorage when that is refused), the live-mode key,
// and the chosen phone size (a viewing preference).
// The demo door can still be on screen when this overlay goes up, so its key
// MUST stay in this list: without it a correct password would be remembered
// in memory only and asked for again on every load.
const SURVIVORS = ['pc-site-access', 'pc-demo-access', 'pc-webdemo-access', LIVE_KEY, 'pc_demo_device'];

/**
 * Install the overlay. Returns what happened:
 *   'overlay' - installed, and the self-test proved writes stay off the disk.
 *   'blocked' - this browser refuses storage (a getter threw). The patch is
 *               still installed; there is nothing to protect and nothing to wipe.
 *   'wipe'    - the patch did not take. Fallback: the app's own pc_* keys are
 *               removed for real (never sb-*, never the survivors).
 *   'unsealed' - strict only: the seal could not be proven; nothing was deleted.
 *
 * strict (the web demo page only): that page can open in a browser that also
 * uses the real app, so it never falls back to deleting keys. Both stores must
 * be proven sealed, or the result is 'unsealed' and the page refuses to start.
 */
export function installStorageOverlay({ strict = false } = {}) {
  let ls = null;
  let ss = null;
  try { ls = window.localStorage; } catch { /* storage is blocked in this browser */ }
  try { ss = window.sessionStorage; } catch { /* storage is blocked in this browser */ }
  if (typeof Storage === 'undefined') return 'blocked';

  const proto = Storage.prototype;
  const realGet = proto.getItem;
  const realSet = proto.setItem;
  const realRemove = proto.removeItem;
  const realClear = proto.clear;
  const realKey = proto.key;
  const realLength = Object.getOwnPropertyDescriptor(proto, 'length');

  const lsMem = new Map();
  const ssMem = new Map();
  const spare = new Map(); // any other receiver stays in memory too
  const isStore = self => self === ls || self === ss;
  const memFor = self => (self === ls ? lsMem : self === ss ? ssMem : spare);
  const passes = (self, key) => isStore(self) && SURVIVORS.includes(key);
  // What the page may enumerate: what it wrote this load, then the survivors that exist.
  const keysOf = self => {
    const keys = [...memFor(self).keys()];
    if (isStore(self)) {
      SURVIVORS.forEach(k => { if (realGet.call(self, k) !== null) keys.push(k); });
    }
    return keys;
  };

  proto.getItem = function getItem(key) {
    const k = String(key);
    if (passes(this, k)) return realGet.call(this, k);
    const mem = memFor(this);
    return mem.has(k) ? mem.get(k) : null;
  };
  proto.setItem = function setItem(key, value) {
    const k = String(key);
    if (passes(this, k)) realSet.call(this, k, String(value));
    else memFor(this).set(k, String(value));
  };
  proto.removeItem = function removeItem(key) {
    const k = String(key);
    if (passes(this, k)) realRemove.call(this, k);
    else memFor(this).delete(k);
  };
  // Empties the Map only - the real store is never cleared.
  proto.clear = function clear() {
    memFor(this).clear();
  };
  proto.key = function key(index) {
    return keysOf(this)[index] ?? null;
  };
  Object.defineProperty(proto, 'length', {
    configurable: true,
    enumerable: true,
    get() { return keysOf(this).length; },
  });

  // A blocked store has nothing to test and nothing to wipe.
  // WEB DEMO (strict): one store readable and the other not is no proof that the patch took.
  if (!ls || !ss) return strict && (ls || ss) ? 'unsealed' : 'blocked';

  // Self-test: a write through the patched API must read back, and the
  // browser's own getItem must NOT be able to see it.
  const PROBE = '__wt_probe';
  let sealed = false;
  try {
    ls.setItem(PROBE, '1');
    sealed = ls.getItem(PROBE) === '1' && realGet.call(ls, PROBE) === null;
    ls.removeItem(PROBE);
  } catch { sealed = false; }
  // WEB DEMO (strict): sessionStorage is proven too (a tab that ran the real app keeps its session keys).
  if (sealed && strict) {
    try {
      ss.setItem(PROBE, '1');
      sealed = ss.getItem(PROBE) === '1' && realGet.call(ss, PROBE) === null;
      ss.removeItem(PROBE);
    } catch { sealed = false; }
  }
  if (sealed) return 'overlay';

  // The patch did not take in this browser. Put its own methods back so
  // storage is at least coherent, then clear the app's own keys for real so
  // this load still starts clean. Narrow on purpose: only pc_* keys, never a
  // real web session (sb-*), the landing site's keys or the survivors.
  try { realRemove.call(ls, PROBE); } catch { /* storage refused: no probe to remove */ }
  try {
    proto.getItem = realGet;
    proto.setItem = realSet;
    proto.removeItem = realRemove;
    proto.clear = realClear;
    proto.key = realKey;
    if (realLength) Object.defineProperty(proto, 'length', realLength);
  } catch { /* the prototype stays as it is; the wipe below uses the saved originals */ }
  // WEB DEMO (strict): never delete a real key. The page refuses to start instead (boot.js, App.jsx).
  if (strict) {
    try { realRemove.call(ss, PROBE); } catch { /* storage refused: no probe to remove */ }
    return 'unsealed';
  }
  [ls, ss].forEach(store => {
    try {
      const count = realLength?.get ? realLength.get.call(store) : store.length;
      const doomed = [];
      for (let i = 0; i < count; i++) {
        const k = realKey.call(store, i);
        if (k && k.startsWith('pc_') && k !== 'pc_demo_device') doomed.push(k);
      }
      doomed.forEach(k => realRemove.call(store, k));
    } catch { /* storage refused: nothing more to do */ }
  });
  return 'wipe';
}
