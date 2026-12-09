// src/walkthrough/WebDemoShell.jsx
//
// WEB DEMO only (pocketcache.app/web-demo/). The frame around the real desktop web pages:
//   - a thin bar ABOVE the page, in its own space, so it never covers a real control
//   - the demo-only start screen
//   - the "In the real app this opens ..." notice as a centred card
// Rendered by App.jsx when WT_WEB. Never exported from index.js. Nothing runs when the file loads.
import { useState } from 'react';
import WalkthroughLabel from './WalkthroughLabel.jsx';
import WebDemoStart from './WebDemoStart.jsx';
import WebDemoNotice from './WebDemoNotice.jsx';
import { wtRestart } from './sample.js';

// On a phone, show the computer layout zoomed out (like "Request desktop site") instead of a
// squeezed one. Desktop browsers ignore this tag, so a narrow desktop window just scrolls sideways.
function widenPhoneViewport() {
  try {
    if (window.innerWidth >= 1024) return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) meta.setAttribute('content', 'width=1280');
    // The page that mounts in this same click may measure the window once (NpLayout.jsx:38-41 reads
    // innerWidth at mount and again only on a resize event). Tell it to measure again once the new
    // width is in. Browsers that fire their own resize make these two harmless repeats.
    const again = () => { try { window.dispatchEvent(new Event('resize')); } catch { /* nothing to do */ } };
    setTimeout(again, 0);
    setTimeout(again, 350);
  } catch { /* the page still works at its own width */ }
}

export default function WebDemoShell({ renderApp }) {
  // null = the start screen. Otherwise the seed WebExperience opens with.
  const [seed, setSeed] = useState(null);
  // Each flow opens at the top, like a fresh page load, even if the start screen was scrolled.
  const enter = next => {
    widenPhoneViewport();
    try { document.querySelector('.pc-wt-web-page')?.scrollTo?.(0, 0); } catch { /* still opens */ }
    setSeed(next || {});
  };
  return (
    <div className="pc-wt-web" data-testid="wt-web-shell">
      <div className="pc-wt-web-bar" data-testid="wt-web-bar">
        <WalkthroughLabel variant="pill" />
        {seed && (
          <button type="button" className="pc-wt-web-back" data-testid="wt-web-back" onClick={wtRestart}>
            Back to demo start
          </button>
        )}
      </div>
      <div className="pc-wt-web-page" data-testid="wt-web-page">
        {seed ? renderApp(seed) : <WebDemoStart onEnter={enter} />}
      </div>
      <WebDemoNotice />
    </div>
  );
}
