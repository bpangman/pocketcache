// src/walkthrough/notice.js
//
// The one shared "In the real app this opens X" notice. Anything that would
// leave the page in the real app (a legal page, an email, a share menu, a
// download, a file picker) calls wtNotice(kind) instead; the sheet that shows
// it (WalkthroughNotice.jsx) subscribes here.
//
// No React and no imports: a tiny store the exit net can use before React has
// mounted. Nothing runs while the file is being imported.

/** First sentence of the notice, by what was tapped. */
export const NOTICE_TEXT = {
  terms: 'This opens the Terms of Use.',
  privacy: 'This opens the Privacy Policy.',
  license: 'This opens the Nonprofit License.',
  'stripe-dashboard': 'This opens your Stripe dashboard.',
  benevity: 'This opens the Benevity Causes Portal.',
  sponsor: "This opens the match sponsor's own website.",
  email: 'This opens your email app with a message ready to send.',
  share: "This opens your phone's share menu.",
  download: 'This downloads a copy of your data.',
  file: 'This opens your photos so you can choose a logo.',
  'logo-url': 'This loads your logo from that link.',
  'org-page': "This opens the nonprofit's public page.",
  other: 'This opens another page.',
};

let current = null; // { kind, id } while a notice is showing
let seq = 0;
const listeners = [];

function notify() {
  listeners.slice().forEach(fn => fn());
}

/** Show the notice for `kind` (a key of NOTICE_TEXT; anything else reads as 'other'). */
export function wtNotice(kind) {
  seq += 1;
  current = { kind: Object.prototype.hasOwnProperty.call(NOTICE_TEXT, kind) ? kind : 'other', id: seq };
  // Evidence for the acceptance run: every exit the walkthrough turned into a notice.
  try { window.__pcWalkthrough?.exits?.push({ kind: current.kind, at: Date.now() }); } catch { /* no log */ }
  notify();
}

/** useSyncExternalStore-shaped: returns the unsubscribe function. */
export function subscribeNotice(fn) {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i !== -1) listeners.splice(i, 1);
  };
}

/** The notice on screen, or null. The same object until it changes. */
export function getNotice() {
  return current;
}

export function clearNotice() {
  if (!current) return;
  current = null;
  notify();
}

/** Which sentence fits a link the exit net caught. */
export function noticeKindForUrl(url) {
  const raw = String(url ?? '');
  if (/^\s*mailto:/i.test(raw)) return 'email';
  let host = '';
  let path = raw;
  try {
    const u = new URL(raw, window.location.href);
    host = u.hostname;
    path = u.pathname;
  } catch { /* not a URL: judge the raw text */ }
  if (path.includes('/legal/terms')) return 'terms';
  if (path.includes('/legal/privacy')) return 'privacy';
  if (path.includes('/legal/nonprofit-license')) return 'license';
  if (host === 'dashboard.stripe.com') return 'stripe-dashboard';
  if (host === 'causes.benevity.org') return 'benevity';
  // The sample match sponsor's site (the link on the match card and its sheet).
  if (host === 'gm.com' || host.endsWith('.gm.com')) return 'sponsor';
  return 'other';
}
