// src/walkthrough/exitsNet.js
//
// The safety net under the walkthrough's "no exits" rule: no control may take
// the tab away from /demo/, open a new tab or window, a mail app, a share
// sheet, a download, a print dialog, a file picker or a system prompt. Every
// KNOWN exit has its own in-app imitation or notice (guards in src/lib and the
// screens); this net is for the exit nobody found, and for the link somebody
// adds next month. Whatever it catches shows the shared notice instead.
//
// Not trapped, on purpose: the browser's own Back button, a reload, and the
// app's own step history (pushState / replaceState / history.back()).
// location.assign and location.href cannot be wrapped in any browser; where
// the Navigation API exists it covers them, elsewhere the explicit guards do.
//
// Nothing runs while this file is being imported: everything is captured
// inside installExitsNet(), each item only if this browser has it, each in its
// own try/catch so one failure cannot stop the next.

import { wtNotice, noticeKindForUrl } from './notice.js';
import { WT_HOME, WT_WEB } from './switch.js';

/**
 * Install the net. Returns the items that could not be installed, as
 * [{ item, message }] (empty when all is well).
 */
export function installExitsNet() {
  const failed = [];
  const each = (item, fn) => {
    try { fn(); } catch (err) { failed.push({ item, message: String(err?.message ?? err) }); }
  };
  const base = WT_HOME;
  const closest = (node, selector) => (typeof node?.closest === 'function' ? node.closest(selector) : null);
  // A rejection that reads like the visitor dismissing the system prompt.
  const refusal = name => {
    const err = new Error('Not available in the demo');
    err.name = name;
    return err;
  };
  const isHome = url => {
    try {
      const u = new URL(String(url), window.location.href);
      return u.origin === window.location.origin && u.pathname === base;
    } catch { return false; }
  };
  // The only links allowed to act: an in-page #anchor, or this page itself
  // (the crash screens' reset links, which just reload the fork) - and never
  // one that asks for a new tab or a download.
  const staysHere = a => {
    if (a.hasAttribute('download')) return false;
    const target = a.getAttribute('target');
    if (target && target !== '_self') return false;
    const href = a.getAttribute('href') || '';
    return href.startsWith('#') || isHome(href);
  };
  const kindForLink = a => {
    if (a.hasAttribute('download')) return 'download';
    const href = a.getAttribute('href');
    // WEB DEMO: the "About / Visit {org} page" links go to the nonprofit's public page.
    if (WT_WEB && /[?&]orgpage=/.test(href || '')) return 'org-page';
    return noticeKindForUrl(href);
  };

  each('click', () => {
    const onClick = e => {
      if (closest(e.target, 'input[type="file"]')) {
        e.preventDefault();
        wtNotice('file');
        return;
      }
      const a = closest(e.target, 'a[href]');
      if (!a) return;
      // Ctrl, Cmd, Shift, Alt and middle clicks ask the browser for a new tab or window.
      const plain = e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
      if (plain && staysHere(a)) return;
      e.preventDefault();
      wtNotice(kindForLink(a));
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
  });

  // No "Open in new tab" menu on a link, and no dragging a link to the tab bar.
  each('link-menu', () => {
    const onLink = e => { if (closest(e.target, 'a[href]')) e.preventDefault(); };
    document.addEventListener('contextmenu', onLink, true);
    document.addEventListener('dragstart', onLink, true);
    // The same for a long press on an iPhone. No visual change.
    const style = document.createElement('style');
    style.textContent = 'a[href]{-webkit-touch-callout:none}';
    document.head.appendChild(style);
  });

  // A form that posts somewhere. (The app's own forms have no action and handle submit themselves.)
  each('submit', () => {
    document.addEventListener('submit', e => {
      if (typeof e.target?.hasAttribute !== 'function' || !e.target.hasAttribute('action')) return;
      e.preventDefault();
      wtNotice(noticeKindForUrl(e.target.getAttribute('action')));
    }, true);
  });

  each('window.open', () => {
    window.open = function open(url) {
      wtNotice(noticeKindForUrl(url));
      return null;
    };
  });

  // A scripted click on a link that is not on the page (how downloads are started).
  each('a.click', () => {
    const proto = window.HTMLAnchorElement?.prototype;
    if (!proto) return;
    const realClick = proto.click;
    proto.click = function click() {
      if (this.hasAttribute('href') && !staysHere(this)) {
        wtNotice(kindForLink(this));
        return undefined;
      }
      return realClick.apply(this, arguments);
    };
  });

  // File pickers opened by script.
  each('input.click', () => {
    const proto = window.HTMLInputElement?.prototype;
    if (!proto) return;
    const realClick = proto.click;
    proto.click = function click() {
      if (this.type === 'file') {
        wtNotice('file');
        return undefined;
      }
      return realClick.apply(this, arguments);
    };
    const realShowPicker = proto.showPicker;
    if (typeof realShowPicker !== 'function') return;
    proto.showPicker = function showPicker() {
      if (this.type === 'file') {
        wtNotice('file');
        return undefined;
      }
      return realShowPicker.apply(this, arguments);
    };
  });

  each('print', () => {
    if (typeof window.print !== 'function') return;
    window.print = function print() { /* no print dialog in the demo */ };
  });

  each('share', () => {
    if (typeof navigator.share !== 'function') return;
    navigator.share = function share() {
      wtNotice('share');
      // AbortError = "the visitor closed the share menu", which callers already treat as silent.
      return Promise.reject(refusal('AbortError'));
    };
  });

  // Face ID / passkey prompts.
  each('credentials', () => {
    const creds = navigator.credentials;
    if (!creds) return;
    if (typeof creds.create === 'function') creds.create = () => Promise.reject(refusal('NotAllowedError'));
    if (typeof creds.get === 'function') creds.get = () => Promise.reject(refusal('NotAllowedError'));
  });

  // Camera and microphone prompts.
  each('camera', () => {
    const media = navigator.mediaDevices;
    if (!media || typeof media.getUserMedia !== 'function') return;
    media.getUserMedia = () => Promise.reject(refusal('NotAllowedError'));
  });

  each('motion', () => {
    if (typeof DeviceMotionEvent === 'undefined' || typeof DeviceMotionEvent.requestPermission !== 'function') return;
    DeviceMotionEvent.requestPermission = () => Promise.resolve('denied');
  });

  each('notifications', () => {
    if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') return;
    Notification.requestPermission = callback => {
      if (typeof callback === 'function') callback('denied');
      return Promise.resolve('denied');
    };
  });

  // Where the browser has the Navigation API, a scripted or missed navigation
  // away is cancelled too. Same-document moves (the app's step history),
  // traversals (Back / Forward) and reloads (the password wall's own) always pass.
  each('navigation', () => {
    if (!('navigation' in window) || typeof window.navigation?.addEventListener !== 'function') return;
    window.navigation.addEventListener('navigate', e => {
      if (e.destination.sameDocument || !e.cancelable) return;
      if (e.navigationType === 'reload' || e.navigationType === 'traverse') return;
      if (isHome(e.destination.url)) return;
      e.preventDefault();
      wtNotice(e.downloadRequest != null ? 'download' : noticeKindForUrl(e.destination.url));
    });
  });

  return failed;
}
