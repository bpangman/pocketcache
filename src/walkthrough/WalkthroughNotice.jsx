// src/walkthrough/WalkthroughNotice.jsx
//
// The sheet for the one shared "In the real app this opens X" notice. The
// store is notice.js: anything that would leave the page calls wtNotice(kind)
// and this sheet says what the real app would have opened.
//
// Mounted once, by App.jsx's AppContent, in the walkthrough only. Imported
// straight from this file, never through index.js (the libs import that door,
// and this file pulls in components). Nothing runs when the file loads.

import { useState, useSyncExternalStore } from 'react';
import Sheet from '../components/Sheet';
import Button from '../components/ui/Button';
import { NOTICE_TEXT, subscribeNotice, getNotice, clearNotice } from './notice.js';

export default function WalkthroughNotice() {
  const notice = useSyncExternalStore(subscribeNotice, getNotice);
  // The last notice stays as the text while the sheet slides away.
  const [shown, setShown] = useState(notice);
  if (notice && notice !== shown) setShown(notice);
  const kind = (notice ?? shown)?.kind ?? 'other';

  return (
    // Above every sheet, modal and gate in the app (the highest is 120), so a
    // notice raised from inside one is never hidden behind it.
    <div style={{ position: 'absolute', inset: 0, zIndex: 200, pointerEvents: notice ? 'auto' : 'none' }}>
      <Sheet show={!!notice} onClose={clearNotice} title="In the real app">
        {/* No bottom padding - Sheet owns the bottom safe-area inset. */}
        <div className="px-6 pt-5">
          <p className="text-ink-2 text-sm leading-relaxed">{NOTICE_TEXT[kind]} The demo stays right here.</p>
          <div className="mt-5">
            <Button onClick={clearNotice}>Got it</Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
