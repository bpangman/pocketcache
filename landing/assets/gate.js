/*
 * Temporary site-wide password wall for pocketcache.app.
 *
 * TO TURN THE WALL OFF: change GATE_ON below from true to false and push to main.
 *
 * Every deployed page loads this file synchronously at the top of <head>, so it
 * runs before anything paints. Until this browser has been unlocked it hides the
 * whole page and shows a blank PocketCache screen with one password box.
 *
 * Honest note: this is a curtain for casual visitors, not real security. The
 * site is static, so anyone determined can still download the page source. The
 * password is not stored here in clear text (only a salted SHA-256 digest), but
 * a static page cannot keep a secret from someone who reads its code.
 *
 * The iPhone app (a Capacitor shell that loads /demo/) skips the wall: Capacitor
 * injects its native bridge at document start, before this script runs.
 */
(function () {
  var GATE_ON = true; // set to false to turn the password wall off

  if (!GATE_ON) return;

  var SALT = '424009e3aa9f82c5adf6a1426a739ff4';
  var DIGEST = '1bdbe8437ae04e7448de03e184102c5c21bd8c86f8d53bc3e1df2d03a0c10b48';
  var KEY = 'pc-site-access';
  var TITLE = 'PocketCache';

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

  function readStore(store) {
    try { return window[store].getItem(KEY); } catch { return null; }
  }
  function writeStore(store) {
    try {
      window[store].setItem(KEY, DIGEST);
      return window[store].getItem(KEY) === DIGEST;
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
