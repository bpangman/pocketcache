// src/walkthrough/WalkthroughScrollHint.jsx
//
// The quiet "Scroll" pill. The walkthrough draws no scroll bar inside the app
// area (see .pc-wt-app in src/index.css - a bar down the right edge of the
// phone mockup gave the mockup away), so a screen that runs past the fold says
// so once instead: a small pill fades in near the bottom of the scrolling
// area, stays about three seconds, and goes for good the moment the viewer
// scrolls or presses anything. One hint per screen; it comes back only when
// the screen changes.
//
// Mounted once, by App.jsx's AppContent, in the walkthrough only. Imported
// straight from this file, never through index.js (the libs import that door,
// and this file pulls in components). Nothing runs when the file loads.
//
// HOW IT FINDS THE SCREEN'S SCROLLING BOX WITHOUT KNOWING ANY SCREEN
// It asks the browser what is under a few points down the middle of the app
// (elementFromPoint) and walks up from there to the first box that really
// scrolls. That is by construction the one the viewer can see and use: an open
// sheet answers instead of the page behind it, a full-screen gate answers with
// nothing. No page, sheet or step has to register itself.
//
// COST WHEN IDLE: none. No polling. The look-up runs only after the app's DOM
// gains or loses nodes (a step, tab or sheet change) or the app area changes
// size, at most once per CHECK_MS, and is a handful of hit tests.
//
// COORDINATES: the pill is absolutely positioned inside the app container, in
// the app's own unscaled px. Both ScaleFit and the phone mockup scale that
// container with a CSS transform, so every measured (scaled) distance is
// divided by the measured scale before it is used.

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Z } from '../lib/overlay';

const MIN_OVERFLOW = 24;   // px hidden below the fold before a hint is worth showing
const MIN_HEIGHT = 120;    // a shorter scrolling box (a code sample, a long note) is not "the screen"
const AT_TOP = 4;          // px of scroll that still counts as resting at the top
const CHECK_MS = 250;      // at most one look-up per this long
const SHOW_AFTER_MS = 500; // the screen settles first, then the pill fades in
const STAY_MS = 3000;
const FADE_MS = 400;       // keep in step with .pc-wt-scroll-hint's transition (src/index.css)
const GAP = 20;            // clear air between the pill and whatever is below it
const CUE_GAP = 2;         // the same, on a screen that draws its own cue along that edge (see hasOwnCue)
const PILL_W = 74;         // the pill's own size in app px (it is set by .pc-wt-scroll-hint in src/index.css)
const PILL_H = 28;
const BTN_GAP = 6;         // clear air left above a main button when the pill is lifted off it (see buttonUnder)
const LABEL_GAP = 3;       // the same above just its words, where there is no room above the whole button
const PROBES = [0.5, 0.75, 0.3]; // how far down the app area to ask, most telling first
const DISMISS_ON = ['scroll', 'wheel', 'touchstart'];
// A press anywhere in the app area takes a pill that is showing away too. The
// tab bar and pinned footers sit outside the scrolling box and a mouse click
// sends no touchstart, so without this the pill outlived the tap that changed
// the screen and hung over the next one for a quarter second. A press before
// the pill is up costs nothing: the hint is still owed.
const PRESS = 'pointerdown';

// Mounted but invisible while the half second runs, so the fade-in is a plain
// opacity transition on a node that is already there.
const PARKED = { left: 0, top: 0, on: false };

function scrolls(el) {
  if (el.scrollHeight - el.clientHeight < MIN_OVERFLOW || el.clientHeight < MIN_HEIGHT) return false;
  if (el.tagName === 'TEXTAREA') return false;
  const overflowY = getComputedStyle(el).overflowY;
  return overflowY === 'auto' || overflowY === 'scroll';
}

// The launch splash lets clicks through, so the hit tests below look straight
// past it. It is two layers placed directly in the app container.
function splashUp(root) {
  for (const child of root.children) {
    const z = Number(child.style.zIndex);
    if (z === Z.splash || z === Z.splashMark) return true;
  }
  return false;
}

/** The scrolling box the viewer can see right now, or null. */
function findScroller(root) {
  const r = root.getBoundingClientRect();
  const x = r.left + r.width / 2;
  // While a sheet or modal card is up, only a box inside it counts. A short
  // sheet leaves the page showing above it, and some page content stacks
  // level with the sheet's dimmer, so a hit test up there still answered with
  // the page: its pill stayed on, over the sheet.
  const modalUp = !!root.querySelector('[aria-modal="true"]');
  for (const f of PROBES) {
    let el = document.elementFromPoint(x, r.top + r.height * f);
    if (!el || !root.contains(el)) continue;
    if (modalUp && !el.closest('[aria-modal="true"]')) continue;
    for (; el && el !== root; el = el.parentElement) {
      if (scrolls(el)) return el;
    }
  }
  return null;
}

// The sign-up screens end their scrolling box with a cue of their own: a faint
// chevron on a fade, pinned to the bottom edge (ScrollFadeEdge in
// pages/Onboarding.jsx, always the last child). Parked GAP above that edge the
// pill read as two arrows stacked, and it sat across the row above the fade
// (on the account screen, the lower edge of the "Email me a code" button).
// On those screens it sits on the fade itself instead: one cue, over content
// that is already washed out.
function hasOwnCue(el) {
  const last = el.lastElementChild;
  return !!last && last.hasAttribute('aria-hidden') && getComputedStyle(last).position === 'sticky';
}

// The main buttons (.pc-btn) inside the scrolling box that a pill with its
// bottom-centre at (x, foot) would sit across: the top edge of the highest
// one, or null when there is none. With wordsOnly, a button counts only where
// its words are, not its padding. Screen px throughout.
function buttonUnder(el, x, foot, scale, wordsOnly) {
  const left = x - (PILL_W / 2) * scale;
  const right = x + (PILL_W / 2) * scale;
  const head = foot - PILL_H * scale;
  let top = null;
  for (const btn of el.querySelectorAll('.pc-btn')) {
    let box = btn.getBoundingClientRect();
    if (wordsOnly) {
      const range = document.createRange();
      range.selectNodeContents(btn);
      box = range.getBoundingClientRect();
    }
    if (box.width < 1 || box.right <= left || box.left >= right || box.bottom <= head || box.top >= foot) continue;
    if (top === null || box.top < top) top = box.top;
  }
  return top;
}

/**
 * Where the pill's bottom-centre goes, in app px: centred on the visible part
 * of the scrolling box and GAP above the lowest point of it that nothing is
 * drawn over. The donor tab bar and any pinned footer overlap the bottom of
 * their scrolling box, so the bottom edge of the box alone would park the pill
 * on top of them. Null when the box is not usefully on screen.
 */
function place(root, el) {
  const r = root.getBoundingClientRect();
  const c = el.getBoundingClientRect();
  const scale = r.width / root.offsetWidth || 1;
  const left = Math.max(c.left, r.left);
  const right = Math.min(c.right, r.right);
  const top = Math.max(c.top, r.top);
  const bottom = Math.min(c.bottom, r.bottom);
  if (right - left < 1 || bottom - top < MIN_HEIGHT * scale) return null;
  const x = (left + right) / 2;
  const highest = (top + bottom) / 2; // never climb past the middle looking for clear space
  let y = bottom - 2 * scale;
  while (y > highest && !el.contains(document.elementFromPoint(x, y))) y -= 8 * scale;
  if (y <= highest) y = bottom;
  let foot = y - (hasOwnCue(el) ? CUE_GAP : GAP) * scale;
  // On a short phone a main button can rest exactly where the pill goes
  // ("Give Extra Now" on My Cause, the "Sign in" button on the first screen),
  // and the pill sat across it. Lift it clear of the whole button; where
  // there is no room for that (on the first screen "Continue" sits right
  // above "Sign in") settle for clear of the button's words. One step only
  // either way, and never onto the next button up. Where the pill starts is
  // all that matters - the first scroll takes it away.
  const clearOf = (wordsOnly, gap) => {
    const edge = buttonUnder(el, x, foot, scale, wordsOnly);
    if (edge === null) return foot;
    const lifted = edge - gap * scale;
    const fits = lifted - PILL_H * scale > top && buttonUnder(el, x, lifted, scale, wordsOnly) === null;
    return fits ? lifted : null;
  };
  foot = clearOf(false, BTN_GAP) ?? clearOf(true, LABEL_GAP) ?? foot;
  return {
    left: Math.round((x - r.left) / scale),
    top: Math.round((foot - r.top) / scale),
  };
}

export default function WalkthroughScrollHint() {
  const anchorRef = useRef(null);
  // null = nothing on the page; otherwise { left, top, on } in app px.
  const [hint, setHint] = useState(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    const root = anchor?.parentElement; // the app container (App.jsx AppContent)
    if (!root) return undefined;

    // Scrolling box -> the first child it had when its hint was spent. A screen
    // is "the same screen" while both are the same nodes: most screens bring a
    // fresh scrolling box, but the nonprofit sign-up keeps one box for all its
    // steps and swaps what is inside it.
    const seen = new WeakMap();
    // phase: 'idle' (no scrolling box in view) | 'waiting' | 'showing' | 'done'
    const cur = { el: null, phase: 'idle' };
    let checkTimer = 0;
    let showTimer = 0;
    let hideTimer = 0;
    let unmountTimer = 0;

    const queueCheck = () => {
      if (!checkTimer) checkTimer = setTimeout(check, CHECK_MS);
    };

    // Fade first, then take the node off the page.
    const fadeOut = () => {
      setHint(h => (h?.on ? { ...h, on: false } : h));
      clearTimeout(unmountTimer);
      unmountTimer = setTimeout(() => setHint(null), FADE_MS);
    };

    const unwatch = () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      for (const type of DISMISS_ON) cur.el.removeEventListener(type, onUse);
      root.removeEventListener(PRESS, onUse, true);
    };

    // This screen's hint is spent: it had its three seconds, or the viewer
    // scrolled or pressed something first and did not need telling.
    const finish = () => {
      unwatch();
      // Recorded against what the box holds NOW. If its first child was
      // swapped while the pill was up (content arriving late, a step tapped
      // through inside three seconds) that is still this hint, not grounds
      // for a second one straight after.
      seen.set(cur.el, cur.el.firstElementChild);
      cur.phase = 'done';
      fadeOut();
    };

    // The scrolling box left the screen or got covered. Nothing is recorded
    // unless the pill was actually shown, so a hint cut short by a sheet in its
    // first half second is still owed when the sheet closes.
    const letGo = () => {
      if (cur.el) unwatch();
      cur.el = null;
      cur.phase = 'idle';
      fadeOut();
    };

    function onUse(e) {
      // A scroll that ends at the top is the screen settling (a step change
      // sending its box back up), not the viewer scrolling.
      if (e.type === 'scroll' && e.currentTarget.scrollTop <= AT_TOP) return;
      if (e.type === PRESS && cur.phase !== 'showing') return;
      finish();
    }

    function show() {
      const el = cur.el;
      // Decoration only: a surprise in here must never reach the demo.
      try {
        // The half second may have changed things: gone, covered, or no longer overflowing.
        if (!el.isConnected || splashUp(root) || findScroller(root) !== el) { letGo(); return; }
        const spot = el.scrollTop <= AT_TOP ? place(root, el) : null;
        if (!spot) { finish(); return; }
        seen.set(el, el.firstElementChild);
        cur.phase = 'showing';
        setHint({ ...spot, on: true });
        hideTimer = setTimeout(finish, FADE_MS + STAY_MS);
      } catch { letGo(); }
    }

    const adopt = (el) => {
      cur.el = el;
      const first = el.firstElementChild;
      // Already scrolled, or this screen has had its hint: nothing to say.
      if (el.scrollTop > AT_TOP || (seen.has(el) && seen.get(el) === first)) {
        seen.set(el, first);
        cur.phase = 'done';
        return;
      }
      cur.phase = 'waiting';
      for (const type of DISMISS_ON) el.addEventListener(type, onUse, { passive: true });
      root.addEventListener(PRESS, onUse, { passive: true, capture: true });
      // A pill still fading out from the last screen keeps its place until it
      // is invisible; it is moved only when it is shown again.
      clearTimeout(unmountTimer);
      setHint(h => h ?? PARKED);
      showTimer = setTimeout(show, SHOW_AFTER_MS);
    };

    function check() {
      checkTimer = 0;
      // Decoration only: a surprise in here must never reach the demo.
      try {
        const el = splashUp(root) ? null : findScroller(root);
        if (el !== cur.el) {
          if (cur.el) letGo();
          if (el) adopt(el);
          return;
        }
        if (!el) return;
        if (cur.phase === 'done') {
          // Same box, new screen inside it (only once the last hint is fully spent).
          if (seen.get(el) !== el.firstElementChild) adopt(el);
        } else if (cur.phase === 'showing') {
          // Something changed under a visible pill (a toast landed, the device
          // preset changed): keep it clear of whatever is there now.
          const spot = place(root, el);
          if (spot) setHint(h => (h?.on && (h.left !== spot.left || h.top !== spot.top) ? { ...spot, on: true } : h));
        }
      } catch { /* leave everything as it was */ }
    }

    // Nodes arriving or leaving is every way a screen changes here: steps,
    // tabs, sheets, gates and the launch splash all mount and unmount.
    // Attributes are deliberately not watched - framer-motion rewrites style
    // on every animation frame.
    const mutations = new MutationObserver(records => {
      // The pill coming and going is not a screen change.
      if (records.some(rec => rec.target !== anchor)) queueCheck();
    });
    mutations.observe(root, { childList: true, subtree: true });
    // The device picker and a rotated phone change what fits.
    const sizes = new ResizeObserver(queueCheck);
    sizes.observe(root);
    queueCheck(); // the screen that is already up

    return () => {
      mutations.disconnect();
      sizes.disconnect();
      clearTimeout(checkTimer);
      clearTimeout(unmountTimer);
      if (cur.el) unwatch(); // the show / hide timers and the listeners only exist while a box is held
    };
  }, []);

  return (
    // A zero-size box at the app container's top-left corner, so the pill's
    // left / top are plain app px. Above sheets and modal cards (a long sheet
    // gets a hint too), under the blocking gates and the launch splash.
    <div
      ref={anchorRef}
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, zIndex: Z.blockingScrim - 1, pointerEvents: 'none' }}
    >
      {hint && (
        <div
          className="pc-wt-scroll-hint"
          data-testid="wt-scroll-hint"
          data-on={hint.on ? 'true' : 'false'}
          style={{ left: hint.left, top: hint.top }}
        >
          Scroll
          <ChevronDown size={14} strokeWidth={2.5} />
        </div>
      )}
    </div>
  );
}
