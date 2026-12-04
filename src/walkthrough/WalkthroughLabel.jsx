// src/walkthrough/WalkthroughLabel.jsx
//
// The honest label: a viewer can always tell this is a demo with sample data.
// It sits OUTSIDE the phone UI so nothing in the app is covered:
//   variant="pill"   desktop - one line above the phone frame
//   variant="strip"  phone-size windows - a thin bar above the app, in its own
//                    space (App.jsx lays the app out that much shorter)
//
// Rendered by App.jsx in the walkthrough only. Nothing runs when the file loads.

const LABEL = 'Demo - sample data. Nothing is saved or charged.';
const INK = 'rgba(255,255,255,0.85)';
const FILL = 'rgba(255,255,255,0.12)';

export default function WalkthroughLabel({ variant }) {
  if (variant === 'strip') {
    return (
      <div
        role="note"
        className="text-[11px] font-semibold text-center"
        style={{
          // 24px of label below the top safe area, so in a home-screen install
          // the text sits under the clock and notch, not behind them.
          height: 'calc(24px + env(safe-area-inset-top, 0px))',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          boxSizing: 'border-box',
          flexShrink: 0,
          lineHeight: '24px',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          color: INK,
          background: FILL,
        }}
      >
        {LABEL}
      </div>
    );
  }
  return (
    <p
      role="note"
      className="text-xs font-semibold text-center rounded-pill"
      style={{ margin: 0, padding: '6px 14px', color: INK, background: FILL }}
    >
      {LABEL}
    </p>
  );
}
