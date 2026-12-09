// src/walkthrough/switch.js
//
// THE ONE SWITCH behind the web walkthrough (pocketcache.app/demo/ as a pure
// imitation): WALKTHROUGH = not the native iPhone shell AND not live mode.
// Computed once, when this module first loads, and never again.
//
// NO DEPENDENCIES, on purpose. A module that pulls in nothing cannot be
// ordered behind anything, so every file that asks "is this the walkthrough?"
// gets an answer that was settled before its own first line ran. The rest of
// src/ never reaches for this file directly - it goes through ./index.js,
// which also brings boot.js in first.
//
// This is the only walkthrough file allowed to touch a browser global while it
// is loading, and every such touch sits inside a try/catch: the iPhone
// app loads this same bundle, and nothing here may ever throw there.
//
// THE TWO FAILURE DIRECTIONS ARE DIFFERENT ON PURPOSE
//   - Native detection: any doubt or exception = native = the real app,
//     untouched. (Deliberately wider than landing/assets/gate.js: the bridge
//     handler alone is enough, and an exception counts as native.)
//   - Live detection (browsers only): storage that cannot be read = NOT live =
//     walkthrough. Live mode cannot exist without a readable key, and "a
//     browser gets the real app by accident" is the one thing this must not do.
//
// LIVE MODE is the escape hatch that keeps today's real web behaviour:
// ?live=1 stores the key below and that browser then runs the real app on
// every later load (returns from sign-in, Stripe and emailed links included)
// until ?live=0 clears it. No UI links to it.

const w = typeof window !== 'undefined' ? window : undefined;

function detectNative() {
  try {
    if (w.Capacitor?.isNativePlatform?.()) return true;
    if (w.webkit?.messageHandlers?.bridge) return true;
  } catch { return true; }
  return false;
}

export const NATIVE = !w || detectNative();

// Hyphenated like pc-site-access, so no pc_* wipe ever touches it.
export const LIVE_KEY = 'pc-live-mode';

// Never throws.
function persistLive(p) {
  try {
    if (p === '1') w.localStorage.setItem(LIVE_KEY, '1');
    else w.localStorage.removeItem(LIVE_KEY);
  } catch { /* cannot persist; this load still honours the param */ }
}

// Takes ONLY live= back out of the address: every other param, the hash and
// history.state stay, so a live load reads them exactly as it does today.
// Never throws.
function stripLiveParam() {
  try {
    const params = new URLSearchParams(w.location.search);
    params.delete('live');
    const rest = params.toString();
    w.history.replaceState(w.history.state, '', w.location.pathname + (rest ? `?${rest}` : '') + w.location.hash);
  } catch { /* leave the address alone */ }
}

// Never runs on native, never throws.
function detectLive() {
  let p = null;
  try { p = new URLSearchParams(w.location.search).get('live'); } catch { /* no param */ }
  if (p === '1' || p === '0') {
    // A prerender, or a tab that is not on screen yet (Safari "Preload Top
    // Hit", Chrome's address-bar prerender), must not flip a browser to live
    // before the owner has actually opened the address: the key is written
    // only once the page is visible.
    let background = false;
    try { background = !!w.document.prerendering || w.document.visibilityState !== 'visible'; }
    catch { /* treat as visible */ }
    if (!background) persistLive(p);
    else {
      try {
        const once = () => {
          if (w.document.visibilityState !== 'visible') return;
          w.document.removeEventListener('visibilitychange', once);
          persistLive(p);
        };
        w.document.addEventListener('visibilitychange', once);
      } catch { /* key stays as it was */ }
    }
    stripLiveParam();
    return p === '1'; // honoured for this load even if it could not be stored
  }
  try { return w.localStorage.getItem(LIVE_KEY) === '1'; }
  catch { return false; } // storage unreadable = cannot be live = walkthrough
}

// The web demo page (/web-demo/) says so on its <html> tag. landing/assets/gate.js reads the SAME mark.
// Any doubt = not the web demo page.
function detectWebDemoPage() {
  try { return w.document.documentElement.getAttribute('data-pc-page') === 'web-demo'; }
  catch { return false; }
}
const WEB_DEMO_PAGE = !NATIVE && detectWebDemoPage();

// On the web demo page live mode does not exist: detectLive() is not even called there,
// so ?live=1 is neither obeyed nor remembered.
export const LIVE = !NATIVE && !WEB_DEMO_PAGE && detectLive();
export const WALKTHROUGH = !NATIVE && !LIVE;
/** The web demo page: the walkthrough, showing the desktop web pages. */
export const WT_WEB = WALKTHROUGH && WEB_DEMO_PAGE;

/** The address this demo resets to and treats as "this page". /demo/ everywhere except the web demo page.
 *  A FIXED string on purpose: whatever spelling the page was opened with (/web-demo, /web-demo/index.html),
 *  boot rewrites the bar to this one clean address and the exits net pins this one path as home. */
export const WT_HOME = WT_WEB ? '/web-demo/' : import.meta.env.BASE_URL;
