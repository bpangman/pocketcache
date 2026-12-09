/*
 * Temporary site-wide password wall for pocketcache.app. One wall, THREE DOORS.
 *
 * TO TURN THE WALL OFF: change GATE_ON below from true to false and push to main.
 * That one word turns off every door.
 *
 * Every deployed page loads this file synchronously at the top of <head>, so it
 * runs before anything paints. Until this browser has been unlocked it hides the
 * whole page and shows a blank PocketCache screen with one password box.
 *
 * Which door a page gets depends on its address (pickDoor below), plus a
 * data-door="demo" mark that only the demo app's own page carries:
 *   - The demo app (/demo/ and /demo/index.html, with any query or fragment)
 *     has its own password, accepted in any capitalisation.
 *   - The web demo (/web-demo/ and /web-demo/index.html) is a separate page
 *     with a door of its own: its own salted digest and its own remembered
 *     key, any capitalisation. Its page carries data-door="web-demo".
 *   - Every other page keeps the site password, typed exactly as given. That
 *     includes the other pages the build copies into /demo/ (pitch.html,
 *     404.html).
 *   - The demo password opens the sample demo and nothing else. When the demo
 *     address is about to run the REAL app instead (live mode, see
 *     opensRealApp below), it keeps the site password.
 * The doors are independent: each has its own salted digest and its own
 * remembered-unlock key, so opening one never opens the other. They look and
 * read the same, and neither says which password it wants.
 *
 * Honest note: this is a curtain for casual visitors, not real security. The
 * site is static, so anyone determined can still download the page source.
 * Neither password is stored here in clear text (only salted SHA-256 digests),
 * but a static page cannot keep a secret from someone who reads its code.
 *
 * The iPhone app (a Capacitor shell that loads /demo/) skips the wall, both
 * doors: Capacitor injects its native bridge at document start, before this
 * script runs.
 */
(function () {
  var GATE_ON = true; // set to false to turn the password wall off (every door)

  if (!GATE_ON) return;

  // The site door: every page except the demo app. The password is compared
  // exactly as typed (only the spaces around it are dropped).
  var SITE_DOOR = {
    salt: '424009e3aa9f82c5adf6a1426a739ff4',
    digest: '1bdbe8437ae04e7448de03e184102c5c21bd8c86f8d53bc3e1df2d03a0c10b48',
    key: 'pc-site-access',
    anyCase: false
  };
  // The demo door: the demo app only. Any capitalisation works, because the
  // typed value is lower-cased before it is salted and hashed (the digest below
  // is of the lower-case form).
  var DEMO_DOOR = {
    salt: 'ee4626574f8a6aed0b88ba58b83e76cb',
    digest: 'd2824672610f6b6fc5d9194276add55fcb7e0e04030ca8d21d90f4764e432131',
    key: 'pc-demo-access',
    anyCase: true
  };

  // The web demo door: the web demo page only (/web-demo/). Same rules as the
  // demo door, but its own salt, digest and remembered key, so opening the
  // phone demo never opens the web demo, and the other way round.
  var WEBDEMO_DOOR = {
    salt: '8c0f02d78ebc7f21d8c7e1917c259cfa',
    digest: '51745f11770b068a3a22bb85e784a77e14a0fe1fde8181b4081b34598c25f2c0',
    key: 'pc-webdemo-access',
    anyCase: true
  };

  // Only these three exact paths are the demo app (the bare /demo is what some
  // hosts serve before they redirect). Anything else gets the site door,
  // including every other file under /demo/ (but see data-door just below).
  // The query and the fragment never turn a page INTO the demo; the one thing
  // they can do is send the demo address back to the site door (opensRealApp).
  function pickDoor(pathname) {
    if (pathname === '/demo' || pathname === '/demo/' || pathname === '/demo/index.html') return DEMO_DOOR;
    if (pathname === '/web-demo' || pathname === '/web-demo/' || pathname === '/web-demo/index.html') return WEBDEMO_DOOR;
    return SITE_DOOR;
  }

  // Picked once, right now, from the address the page was opened with (the demo
  // app tidies its own address later, and that must not change the door).
  var door = SITE_DOOR;
  try { door = pickDoor(window.location.pathname); } catch { /* keep the site door */ }
  // The demo app's own page also names its door on its gate tag
  // (<script src="/assets/gate.js" data-door="demo"> in the repo's root
  // index.html, which the build serves only as /demo/index.html). So if a host
  // ever answers an odd spelling of the address with the demo app (/demo//,
  // an encoded /demo/%69ndex.html, /Demo/ on a case-blind server), the demo
  // door still applies and the site key alone cannot show the demo. No other
  // page carries this attribute, so every other page keeps the site door.
  try {
    var tag = document.currentScript;
    var named = tag ? tag.getAttribute('data-door') : null;
    if (named === 'demo') door = DEMO_DOOR;
    else if (named === 'web-demo') door = WEBDEMO_DOOR;
  } catch { /* keep the door picked from the path */ }

  // The web demo page says so on its <html> tag (data-pc-page="web-demo").
  // src/walkthrough/switch.js reads the SAME mark, the same way (an error
  // counts as "not the web demo page"). On that page live mode does not
  // exist: switch.js never looks at ?live= or the remembered key there.
  var webDemoPage = false;
  try { webDemoPage = document.documentElement.getAttribute('data-pc-page') === 'web-demo'; } catch { webDemoPage = false; }

  // The demo door opens the sample demo and nothing else. The same address can
  // also run the REAL web app: "live mode" (?live=1 on the address, or the
  // remembered pc-live-mode key) and any web view the app itself takes for the
  // iPhone shell. Those loads are the actual app (real sign-in, real money
  // screens, the owner console), so they keep the SITE door, exactly as before
  // the demo had a door of its own.
  //
  // This is a copy, on purpose, of the two checks in src/walkthrough/switch.js
  // (detectNative and detectLive), written to answer the way that file answers
  // in every case, including when something throws. KEEP THE TWO IN STEP: if
  // that file ever calls a load "real" that this one calls "demo", the demo
  // password would open the real app.
  function opensRealApp() {
    // detectNative: wider than isNativeShell below (the bridge handler alone
    // is enough, and an error counts as native).
    try {
      var cap = window.Capacitor;
      if (cap !== undefined && cap !== null) {
        var isNative = cap.isNativePlatform;
        if (isNative !== undefined && isNative !== null && cap.isNativePlatform()) return true;
      }
      var wk = window.webkit;
      var handlers = (wk !== undefined && wk !== null) ? wk.messageHandlers : undefined;
      if (handlers !== undefined && handlers !== null && handlers.bridge) return true;
    } catch { return true; }
    // The web demo page has no live mode (see webDemoPage above).
    if (webDemoPage) return false;
    // detectLive: the address wins over the remembered key; ?live=0 is the demo.
    var p = null;
    try { p = new URLSearchParams(window.location.search).get('live'); } catch { /* no param */ }
    if (p === '1') return true;
    if (p === '0') return false;
    // Read straight from the store: no page script has run yet, so this is the
    // browser's own storage. Unreadable storage cannot hold live mode.
    try { return window.localStorage.getItem('pc-live-mode') === '1'; } catch { return false; }
  }
  if (door !== SITE_DOOR && opensRealApp()) door = SITE_DOOR;

  var SALT = door.salt;
  var DIGEST = door.digest;
  var KEY = door.key; // each door remembers its own unlock, under its own key
  var TITLE = 'PocketCache';

  // The browser's own storage functions, taken now, before any page script has
  // run. The demo app later swaps them for in-memory ones (its "nothing is
  // saved" rule, src/walkthrough/storageOverlay.js) while this door can still
  // be on screen. The unlock must reach the real store even then, or the reload
  // after a correct password would ask again. That file also lists every door
  // key as allowed through, so either safeguard is enough on its own.
  var nativeGet = null;
  var nativeSet = null;
  try {
    if (typeof Storage.prototype.getItem === 'function') nativeGet = Storage.prototype.getItem;
    if (typeof Storage.prototype.setItem === 'function') nativeSet = Storage.prototype.setItem;
  } catch { /* no Storage prototype here: the stores' own methods are used */ }

  // Inside the native iPhone app: never show the wall. Capacitor injects
  // window.Capacitor (with isNativePlatform) and the "bridge" message handler
  // as WKUserScripts at document start, so both exist before any page script.
  // A normal browser has neither, and no URL or screen size can switch this on.
  function isNativeShell() {
    try {
      var cap = window.Capacitor;
      if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return true;
      // Fallback: the Capacitor global object plus Capacitor's own WKWebView
      // message handler (named "bridge"), both of which only the native shell adds.
      if (cap && typeof cap === 'object' && window.webkit && window.webkit.messageHandlers &&
          window.webkit.messageHandlers.bridge) return true;
    } catch { /* treat as a normal browser */ }
    return false;
  }

  function getItem(s) {
    if (nativeGet) { try { return nativeGet.call(s, KEY); } catch { /* use the store's own method */ } }
    return s.getItem(KEY);
  }
  function setItem(s) {
    if (nativeSet) { try { nativeSet.call(s, KEY, DIGEST); return; } catch { /* use the store's own method */ } }
    s.setItem(KEY, DIGEST);
  }
  function readStore(store) {
    try { return getItem(window[store]); } catch { return null; }
  }
  function writeStore(store) {
    try {
      var s = window[store];
      setItem(s);
      return getItem(s) === DIGEST;
    } catch { return false; }
  }

  if (isNativeShell()) return;
  if (readStore('localStorage') === DIGEST || readStore('sessionStorage') === DIGEST) return;

  var doc = document;
  var root = doc.documentElement;
  root.classList.add('pc-locked');

  var css =
    'html.pc-locked,html.pc-locked body{overflow:hidden!important;background:#0B2A4A!important;height:100%!important}' +
    'html.pc-locked body>*:not(#pc-gate){display:none!important}' +
    '#pc-gate{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
      'background:#0B2A4A;color:#FFFBF5;box-sizing:border-box;' +
      'padding:max(24px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));' +
      "font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif;-webkit-font-smoothing:antialiased}" +
    '#pc-gate *{box-sizing:border-box}' +
    '#pc-gate form{width:100%;max-width:340px;display:flex;flex-direction:column;align-items:center;margin:0}' +
    '#pc-gate .pcg-mark{font-weight:800;white-space:nowrap;letter-spacing:-0.5px;display:inline-flex;align-items:center;line-height:1;font-size:40px;color:#fff;margin:0 0 36px}' +
    '#pc-gate .pcg-mark svg{width:0.8em;height:0.8em;display:inline-block;margin:0 0.02em;position:relative;top:0.04em}' +
    '#pc-gate .pcg-cache{color:#5EEAD4}' +
    '#pc-gate input{width:100%;height:52px;font:inherit;font-size:16px;color:#0B2A4A;background:#FFFBF5;border:2px solid transparent;border-radius:999px;padding:0 20px;outline:none;margin:0;-webkit-appearance:none;appearance:none}' +
    '#pc-gate input:focus{border-color:#0D9488;box-shadow:0 0 0 3px rgba(13,148,136,0.35)}' +
    '#pc-gate button{width:100%;height:52px;margin:12px 0 0;font:inherit;font-size:16px;font-weight:700;color:#0B2A4A;background:#FBBF24;border:0;border-radius:999px;cursor:pointer;-webkit-appearance:none;appearance:none}' +
    '#pc-gate button:hover{background:#E5A800}' +
    '#pc-gate button:focus-visible{outline:3px solid #5EEAD4;outline-offset:3px}' +
    '#pc-gate .pcg-msg{min-height:22px;margin:14px 0 0;font-size:14px;color:#FFFBF5;text-align:center}';

  var style = doc.createElement('style');
  style.id = 'pc-gate-style';
  style.textContent = css;
  (doc.head || root).appendChild(style);

  // Keep the tab title neutral while locked (some pages name a partner in it,
  // and the demo app may set its own title later).
  function holdTitle() { if (doc.title !== TITLE) doc.title = TITLE; }
  holdTitle();
  var titleWatch = null;
  try {
    titleWatch = new MutationObserver(holdTitle);
    titleWatch.observe(root, { childList: true, subtree: true, characterData: true });
  } catch { /* no observer: title set again on DOMContentLoaded */ }

  var COIN = '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle cx="50" cy="50" r="50" fill="#E5A800"/><circle cx="50" cy="50" r="44" fill="#FBBF24"/><polygon points="50,17 24,43 37,43 37,77 63,77 63,43 76,43" fill="#5EEAD4" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/></svg>';

  function unlockInPlace() {
    root.classList.remove('pc-locked');
    if (titleWatch) titleWatch.disconnect();
    var g = doc.getElementById('pc-gate');
    if (g && g.parentNode) g.parentNode.removeChild(g);
    if (style.parentNode) style.parentNode.removeChild(style);
  }

  function toHex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
    return s;
  }

  function build() {
    if (doc.getElementById('pc-gate') || !doc.body) return;
    var gate = doc.createElement('div');
    gate.id = 'pc-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-label', TITLE);
    gate.innerHTML =
      '<form novalidate autocomplete="off">' +
        '<span class="pcg-mark" role="img" aria-label="PocketCache">P' + COIN + 'cket<span class="pcg-cache">Cache</span></span>' +
        '<input type="password" name="pcg-pass" aria-label="Password" placeholder="Password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" autofocus>' +
        '<button type="submit">Enter</button>' +
        '<p class="pcg-msg" aria-live="polite"></p>' +
      '</form>';
    doc.body.appendChild(gate);

    var form = gate.querySelector('form');
    var input = gate.querySelector('input');
    var msg = gate.querySelector('.pcg-msg');
    var busy = false;

    function wrong() {
      input.value = '';
      msg.textContent = 'Incorrect password';
      input.focus();
    }

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (busy) return;
      var subtle = window.crypto && window.crypto.subtle;
      if (!subtle || typeof TextEncoder === 'undefined') { wrong(); return; }
      busy = true;
      var value = (input.value || '').trim();
      if (door.anyCase) value = value.toLowerCase();
      subtle.digest('SHA-256', new TextEncoder().encode(SALT + value)).then(function (buf) {
        busy = false;
        if (toHex(buf) !== DIGEST) { wrong(); return; }
        if (writeStore('localStorage') || writeStore('sessionStorage')) {
          location.reload();
        } else {
          unlockInPlace(); // storage blocked: unlock this page view only
        }
      }, function () { busy = false; wrong(); });
    });

    try { input.focus(); } catch { /* ignore */ }
  }

  if (doc.body) build();
  else {
    // Build as soon as <body> exists; DOMContentLoaded is the safety net.
    var poll = setInterval(function () { if (doc.body) { clearInterval(poll); build(); } }, 10);
    doc.addEventListener('DOMContentLoaded', function () { clearInterval(poll); build(); holdTitle(); });
  }
})();
