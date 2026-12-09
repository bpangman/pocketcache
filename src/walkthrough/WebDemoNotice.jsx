// src/walkthrough/WebDemoNotice.jsx
//
// The web demo's "In the real app this opens ..." notice: same store, same sentences as the phone
// demo's sheet (notice.js), shown as a centred card because this page is not phone-shaped.
import { useEffect, useSyncExternalStore } from 'react';
import { NOTICE_TEXT, subscribeNotice, getNotice, clearNotice } from './notice.js';

// Two shared sentences are phone-worded. The web demo says the same thing in desktop words.
const WEB_TEXT = {
  share: "This opens your device's share menu.",
  file: 'This opens a file picker so you can choose a logo image.',
};

export default function WebDemoNotice() {
  const notice = useSyncExternalStore(subscribeNotice, getNotice);
  useEffect(() => {
    if (!notice) return undefined;
    const onKey = e => { if (e.key === 'Escape') clearNotice(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notice]);
  if (!notice) return null;
  const text = WEB_TEXT[notice.kind] ?? NOTICE_TEXT[notice.kind] ?? NOTICE_TEXT.other;
  return (
    <div className="pc-wt-web-notice" data-testid="wt-web-notice" role="dialog" aria-modal="true" aria-label="In the real app" onClick={clearNotice}>
      <div className="pc-wt-web-notice-card" onClick={e => e.stopPropagation()}>
        <p className="pc-wt-web-notice-title">In the real app</p>
        <p className="pc-wt-web-notice-text" data-testid="wt-web-notice-text">{text} The demo stays right here.</p>
        <button type="button" className="pc-wt-web-notice-ok" data-testid="wt-web-notice-ok" onClick={clearNotice} autoFocus>Got it</button>
      </div>
    </div>
  );
}
