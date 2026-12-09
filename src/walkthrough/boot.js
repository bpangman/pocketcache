// src/walkthrough/boot.js
//
// Runs once, synchronously, before any module that can ask "is this the
// walkthrough?" (they all import ./index.js, which imports this file first):
// the address is made plain /demo/, storage is isolated, the network firewall
// and the exit net go up. After this block the rest of the app can only see a
// first load.
//
// On the web demo page (/web-demo/) the address is made plain /web-demo/
// instead, and storage must be PROVEN isolated or the demo refuses to start
// (WT_WEB_REFUSED below; App.jsx then shows a plain card and mounts nothing).
//
// When the switch is off (the iPhone app, or a browser in live mode) the whole
// body is skipped: nothing is installed, patched or read.
//
// A throw can never escape this file. Every step runs in its own try/catch
// and a failure is recorded in window.__pcWalkthrough.errors, where the
// acceptance run asserts it is empty.

import { WALKTHROUGH, WT_WEB, WT_HOME } from './switch.js';
import { installStorageOverlay } from './storageOverlay.js';
import { installFirewall } from './firewall.js';
import { installExitsNet } from './exitsNet.js';

// The browser-enforced copy of the firewall rule (production builds only).
// Flip to false if a library turns out to need more than this policy allows;
// the firewall, not this tag, is the primary seal.
const WT_CSP = true;
const CSP = "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
  + "font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; "
  + "frame-src 'none'; form-action 'self'; base-uri 'self'";

// A runaway caller must not grow the evidence log without bound.
const MAX_BLOCKED = 200;

// WEB DEMO only: true when storage was not proven sealed. App.jsx then mounts nothing but a plain card.
let webRefused = false;

if (WALKTHROUGH) {
  // Evidence for the acceptance run. Exists only while the walkthrough is on.
  const state = { on: true, storage: null, blocked: [], exits: [], errors: [] };
  const fail = (name, message) => {
    try { state.errors.push({ step: name, message: String(message) }); } catch { /* nothing left to record with */ }
  };
  const step = (name, fn) => {
    try { fn(); } catch (err) { fail(name, err?.message ?? err); }
  };
  // The install functions report the items they could not install instead of throwing.
  const report = (name, failed) => failed.forEach(f => fail(`${name}:${f.item}`, f.message));

  step('state', () => { window.__pcWalkthrough = state; });

  // Every entry opens on the fork: drop every query param, the hash and any stored history state.
  step('address', () => { window.history.replaceState(null, '', WT_HOME); });

  step('storage', () => { state.storage = installStorageOverlay({ strict: WT_WEB }); });
  // 'overlay' = proven; 'blocked' = neither store can be reached at all. Anything else (including a step
  // that threw and left null) is not proof.
  if (WT_WEB && state.storage !== 'overlay' && state.storage !== 'blocked') { webRefused = true; state.refused = true; }

  step('firewall', () => {
    report('firewall', installFirewall((kind, url) => {
      if (state.blocked.length < MAX_BLOCKED) state.blocked.push({ kind, url, at: Date.now() });
    }));
  });

  step('exits', () => { report('exits', installExitsNet()); });

  step('csp', () => {
    if (!WT_CSP || !import.meta.env.PROD) return;
    const meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = CSP;
    document.head.appendChild(meta);
  });

  // A page brought back from the browser's page cache by Back / Forward is a
  // first load too. No loop: a reload is never a persisted show.
  step('pageshow', () => {
    window.addEventListener('pageshow', e => { if (e.persisted) window.location.reload(); });
  });
}

export const WT_WEB_REFUSED = webRefused;
