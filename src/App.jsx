import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppProvider, useApp } from './store/AppContext';
import { NpProvider } from './store/NpContext';
import { ThemeProvider, useTheme } from './store/ThemeContext';
import CoinMark from './components/CoinMark';
import ScaleFit, { REF_W } from './components/ScaleFit';
import DevicePicker, { DEVICES, loadDevice, saveDevice } from './components/DevicePicker';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import { Check, CreditCard, Landmark, Lock } from 'lucide-react';
import Button from './components/ui/Button';
import { DemoShellContext } from './lib/demo';
import { firstEligibleChargeDate } from './lib/billing';
import OrgLogo from './components/OrgLogo';
import AppleLogo from './components/AppleLogo';
import { findOrgByCode, resolveOrgByCode, isOrgPending } from './store/orgStore';
import { useBiometricGate, useBiometricOffer, AppLockScreen, WebLockScreen, BiometricOfferCard } from './components/BiometricLock';
import ChargeReviewAlert from './components/ChargeReviewAlert';
import { WebPortalPrompt } from './components/WebPortalLinkModal';
import { AppDownloadPrompt } from './components/AppDownloadQRModal';
import { Z, scrim, centered, subscribeSheetOpen, isAnySheetOpen } from './lib/overlay';
import { safeBottom } from './lib/safeArea';
import { LaunchSplash } from './components/SplashAnimation';
import { WALKTHROUGH, WT_WEB, WT_HOME, WT_WEB_REFUSED, wtRestart } from './walkthrough/index.js';
import WalkthroughLabel from './walkthrough/WalkthroughLabel.jsx';
import WalkthroughScrollHint from './walkthrough/WalkthroughScrollHint.jsx';

// ─── Route-level code splitting ───────────────────────────────────────────────
//
// Four audiences arrive at this one bundle: the native app (which remote-loads
// the site), mobile web, the desktop donor portal, and the desktop nonprofit
// admin. Shipping all four in one file made every donor download the admin
// dashboard and every admin download the donor app. Each top-level surface is
// therefore a lazy chunk, fetched only on the path that renders it.
//
// THE GATE IS LAZY TOO - CAREFULLY
// Onboarding is the first paint on the native app and on mobile web, so making
// it lazy is the one split that could cost a launch. It is worth it (it is the
// biggest file in the app, and on the phone it is the only importer of the
// Stripe SDK) and it is safe because the shell that paints while it arrives is
// the SAME navy as the splash it hands over to: ScaleFit's gradient, then
// ChunkLoading's, then SplashAnimation's overlay. The pre-JS paint is navy too
// (body background, and the native shell's backgroundColor), so a cold launch
// goes navy -> navy -> navy with no white frame anywhere. The entry chunk is
// now a third of its old size, so that first navy paint also arrives sooner
// than the gate used to.
//
// WHAT STAYS EAGER
// Everything the fallbacks and the shells need: ScaleFit, PhoneFrame, the three
// stores, CoinMark, the biometric gate, the toast/overlay chrome. None of it is
// big, and all of it is on every path.
//
// FAILED FETCHES
// These chunks travel over the network at runtime (the native app loads this
// site remotely), so an import() can genuinely fail on a flaky connection.
// lazyChunk() retries twice with backoff, and ChunkBoundary catches whatever
// still fails so a dropped chunk degrades to a branded "try again" card instead
// of a white screen.

/** import() with two retries - a transient network blip must not white-screen. */
function lazyChunk(load) {
  return lazy(() => load().catch(() => (
    new Promise(r => setTimeout(r, 400)).then(load).catch(() => (
      new Promise(r => setTimeout(r, 1500)).then(load)
    ))
  )));
}

const Onboarding = lazyChunk(() => import('./pages/Onboarding'));
const AppShell = lazyChunk(() => import('./components/AppShell'));
const NpShell = lazyChunk(() => import('./pages/nonprofit/NpShell'));
const NpWebShell = lazyChunk(() => import('./pages/nonprofit/NpWebShell'));
const NpWebSignup = lazyChunk(() => import('./pages/nonprofit/NpWebSignup'));
const WebDashboard = lazyChunk(() => import('./pages/WebDashboard'));
const WebOnboarding = lazyChunk(() => import('./pages/WebOnboarding'));
const WebReactivate = lazyChunk(() => import('./pages/WebReactivate'));
const OrgLandingPage = lazyChunk(() => import('./pages/OrgLandingPage'));
const PlatformAdmin = lazyChunk(() => import('./pages/PlatformAdmin'));
const WebAdminSignIn = lazyChunk(() => import('./pages/WebPortalPages').then(m => ({ default: m.WebAdminSignIn })));
// WALKTHROUGH only: the "In the real app this opens X" sheet, as its own chunk so
// the iPhone app never fetches it. If it cannot be fetched the exit is still
// stopped (walkthrough/exitsNet.js); only the sentence is missing.
const WalkthroughNotice = lazy(() => import('./walkthrough/WalkthroughNotice.jsx').catch(() => ({ default: () => null })));
// WEB DEMO only (pocketcache.app/web-demo/): the start screen, the thin demo bar and the notice card.
// Its own chunk, so neither the iPhone app nor the phone demo ever fetches it.
const WebDemoShell = lazyChunk(() => import('./walkthrough/WebDemoShell.jsx'));

// Warm a chunk the user is about to need, so the hop into it never waits on the
// network. Fire-and-forget: a failed warm-up is retried for real by lazyChunk.
function warm(load) {
  load().catch(() => { /* the real render retries */ });
}

// Exactly SplashAnimation's navy overlay, so the handoff from "chunk arriving"
// to "splash playing" is invisible - no white flash on a cold native launch.
const SPLASH_BG = 'linear-gradient(135deg, var(--navy) 0%, var(--navy-deep) 100%)';

// One entry per surface: the background the arriving screen paints, so the
// fallback is the same colour the user is about to see. `page` surfaces are
// full webpages (100dvh); the rest fill the phone-sized box they live in.
const SURFACES = {
  // Onboarding / the join gate - splash plays on top of this the moment it lands
  splash: { bg: SPLASH_BG, dark: true },
  // AppShell - donor tabs (bg-gray-50)
  app: { bg: '#f9fafb' },
  // NpShell - phone admin shell
  npApp: { bg: '#f8fafc' },
  // WebDashboard / WebOnboarding / NpWebShell / NpWebSignup / WebAdminSignIn
  web: { bg: 'var(--surface)', page: true },
  // RootBoundary - a crash outside every lazy surface (a provider, ThemedApp).
  // Navy like the pre-JS paint, because nothing is known about what was on
  // screen.
  root: { bg: SPLASH_BG, dark: true, page: true },
};

function surfaceStyle(surface) {
  const { bg, page } = SURFACES[surface];
  return page
    ? { minHeight: '100dvh', background: bg }
    : { width: '100%', height: '100%', background: bg };
}

// Suspense fallback: the destination's own background, plus a coin that only
// appears if the wait is long enough to notice. A chunk that arrives in one
// frame therefore shows a stable colour and nothing else (no logo flicker); a
// slow network gets a branded loader instead of a blank page.
function ChunkLoading({ surface }) {
  return (
    <div style={{ ...surfaceStyle(surface), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35, duration: 0.25 }}
      >
        <motion.div
          animate={{ scale: [1, 1.08, 1], opacity: [0.75, 1, 0.75] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <CoinMark size={34} />
        </motion.div>
      </motion.div>
    </div>
  );
}

// What a failed dynamic import looks like across browsers: Chrome/Edge
// ("Failed to fetch dynamically imported module"), Safari ("Importing a module
// script failed"), and the webpack-era names some wrappers still throw.
const CHUNK_ERROR_RE = /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i;

function isChunkLoadError(error) {
  return error?.name === 'ChunkLoadError' || CHUNK_ERROR_RE.test(String(error?.message ?? ''));
}

// The one error card. Two cases share it:
//   chunk  - a chunk still will not load after lazyChunk's retries (offline
//            mid-session, or a stale index pointing at a deployed-away
//            filename). Reload is the only real cure (React.lazy caches the
//            rejection), so that is the button.
//   crash  - anything else that threw while rendering. It is NOT a dropped
//            connection, so it must not say so; reload is still the honest
//            first step, and the root card also offers a clean start.
function ErrorCard({ surface, chunk, startFresh = false }) {
  const dark = SURFACES[surface].dark;
  const web = SURFACES[surface].page;
  return (
    <div
      role="alert"
      style={{ ...surfaceStyle(surface), display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, boxSizing: 'border-box' }}
    >
      <div
        style={{
          width: '100%', maxWidth: 340, background: '#fff', borderRadius: 'var(--r-lg)', padding: 24,
          textAlign: 'center', boxShadow: dark ? 'var(--shadow-3)' : 'var(--shadow-2)',
          border: dark ? 'none' : '1px solid var(--line)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><CoinMark size={34} /></div>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 18, lineHeight: 1.2, color: 'var(--ink)' }}>
          {chunk ? 'We could not load this screen' : 'Something went wrong'}
        </p>
        <p style={{ margin: '8px 0 20px', fontSize: 14, lineHeight: 1.6, color: 'var(--ink-2)' }}>
          {chunk
            ? 'Looks like the connection dropped. Nothing was lost - give it another go.'
            : 'This screen ran into a problem. Reloading usually fixes it.'}
        </p>
        <Button surface={web ? 'web' : 'app'} onClick={() => window.location.reload()}>
          {chunk ? 'Try again' : 'Reload'}
        </Button>
        {startFresh && (
          <a
            href={`${WT_WEB ? WT_HOME : import.meta.env.BASE_URL}?reset=1`}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 8,
              fontSize: 14, fontWeight: 600, color: 'var(--navy-deep)', textDecoration: 'none',
            }}
          >
            Sign out and start fresh
          </a>
        )}
      </div>
    </div>
  );
}

// Keeps the error itself so the card can tell a dropped chunk from a real
// render crash. Only a chunk failure is the "connection dropped" story.
class ChunkBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { failed: true, error };
  }

  componentDidCatch(error, info) {
    if (isChunkLoadError(error)) {
      // Not console.error: a dropped chunk is a network condition we handle,
      // not a bug to page on. Still recorded so it is visible when debugging.
      console.warn('[PocketCache] screen failed to load', error);
    } else {
      console.error('[PocketCache] screen crashed', error, info?.componentStack);
    }
  }

  render() {
    if (this.state.failed) {
      return <ErrorCard surface={this.props.surface} chunk={isChunkLoadError(this.state.error)} />;
    }
    return this.props.children;
  }
}

// Last line of defence, around the stores and the shell router. A throw in a
// provider initializer or in ThemedApp itself has no LazySurface above it, so
// without this it white-screened with no way out.
class RootBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { failed: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[PocketCache] app crashed', error, info?.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <ErrorCard surface="root" chunk={isChunkLoadError(this.state.error)} startFresh />;
    }
    return this.props.children;
  }
}

/** Lazy surface with a matched loading state and a no-white-screen guarantee. */
function LazySurface({ surface, children }) {
  return (
    <ChunkBoundary surface={surface}>
      <Suspense fallback={<ChunkLoading surface={surface} />}>
        {children}
      </Suspense>
    </ChunkBoundary>
  );
}

// Breakpoint below which the decorative PhoneFrame is replaced by ScaleFit
// (full-bleed, proportionally scaled to viewport width).
const MOBILE_BP = 600;

const PAYMENT_TYPE_ICON = {
  ach: <Landmark size={18} aria-hidden="true" />,
  apple_pay: <AppleLogo size={16} />,
  card: <CreditCard size={18} aria-hidden="true" />,
};

// Gate cards (closed account, reactivation check-in): enter 250ms ease-out,
// exit 150ms ease-in, per the motion rules in DESIGN.md.
const GATE_CARD_MOTION = {
  initial: { opacity: 0, scale: 0.96, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] } },
  exit: { opacity: 0, scale: 0.98, transition: { duration: 0.15, ease: 'easeIn' } },
};

// 11px caps label used above each row group.
const CAPS_LABEL = {
  margin: '0 0 8px', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em',
  textTransform: 'uppercase', color: 'var(--slate)',
};

// 36px icon chip, radius 12, one neutral tint for the whole card (a tenant
// primary such as the default gold cannot carry an icon on white at AA).
const ICON_CHIP = {
  width: 36, height: 36, borderRadius: 'var(--r-sm)', flexShrink: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: 'var(--surface)', color: 'var(--navy-deep)',
};

function CancelledOverlay({ onReactivate, onBack }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      // Blocking gate: the closed-account screen must obscure the app behind it.
      style={{ ...scrim('blocking'), ...centered(24), zIndex: Z.blockingScrim }}
    >
      <motion.div
        {...GATE_CARD_MOTION}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pc-cancelled-title"
        className="bg-white rounded-panel p-6 w-full max-w-sm shadow-3 text-center"
      >
        <div className="mx-auto mb-3" style={{ ...ICON_CHIP, width: 48, height: 48 }}>
          <Lock size={24} aria-hidden="true" />
        </div>
        <p id="pc-cancelled-title" className="font-bold text-ink text-lg mb-2" style={{ lineHeight: 1.2 }}>Your account is closed</p>
        <p className="text-ink-2 text-sm mb-5 leading-relaxed">
          Your donation history and settings are still here - just reactivate to pick up where you left off.
        </p>
        <Button onClick={onReactivate} className="mb-3">
          Reactivate my account
        </Button>
        <Button variant="secondary" size="md" onClick={onBack}>
          Back to start
        </Button>
      </motion.div>
    </motion.div>
  );
}

function ReactivateCheckinCard({ trackedCard, paymentMethod, onRestart, onBack, onChangePayment }) {
  const [relinking, setRelinking] = useState(false);
  const [relinked, setRelinked] = useState(false);

  function handleRelink() {
    setRelinking(true);
    // production: Plaid item was removed at cancellation  -  mandatory re-link via Plaid Link
    setTimeout(() => { setRelinking(false); setRelinked(true); }, 1200);
  }

  const rowGroup = { padding: '16px 0', borderBottom: '1px solid var(--line)' };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      // Blocking gate, same family as CancelledOverlay.
      style={{ ...scrim('blocking'), ...centered(24), zIndex: Z.blockingScrim }}
    >
      <motion.div
        {...GATE_CARD_MOTION}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pc-reactivate-title"
        className="bg-white rounded-panel p-6 w-full max-w-sm shadow-3"
      >
        <div className="text-2xl mb-2" aria-hidden="true">👋</div>
        <p id="pc-reactivate-title" className="font-bold text-ink text-lg mb-1" style={{ lineHeight: 1.2 }}>Welcome back!</p>
        <p className="text-ink-2 text-sm mb-1 leading-relaxed">
          Quick check before we restart:
        </p>

        {/* Inner groups are rows split by a 1px line, not cards in a card. */}
        <div className="mb-5">
          {/* Card we track */}
          <div style={rowGroup}>
            <p style={CAPS_LABEL}>Card we track</p>
            <div className="flex items-center gap-3">
              <span style={ICON_CHIP}><CreditCard size={18} aria-hidden="true" /></span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink text-sm truncate">{trackedCard?.name ?? 'Your card'}</p>
                {trackedCard?.last4 && <p className="text-slate text-xs">•••• {trackedCard.last4}</p>}
                <p className="text-xs mt-1 leading-tight" style={{ color: 'var(--warning)' }}>We disconnected this when you left - give it a quick re-link</p>
              </div>
              {relinked ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold shrink-0" style={{ color: 'var(--teal-700)' }}>
                  <Check size={14} aria-hidden="true" /> Connected
                </span>
              ) : (
                <Button
                  size="md"
                  fullWidth={false}
                  loading={relinking}
                  onClick={handleRelink}
                  className="shrink-0"
                  style={{ fontSize: 14 }}
                >
                  {relinking ? 'Linking…' : 'Re-link'}
                </Button>
              )}
            </div>
          </div>

          {/* How you pay */}
          <div style={rowGroup}>
            <p style={CAPS_LABEL}>How you pay</p>
            <div className="flex items-center gap-3">
              <span style={ICON_CHIP}>{PAYMENT_TYPE_ICON[paymentMethod?.type] ?? PAYMENT_TYPE_ICON.card}</span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-ink text-sm truncate">{paymentMethod?.label ?? 'Credit or Debit Card'}</p>
                {paymentMethod?.last4 && <p className="text-slate text-xs">•••• {paymentMethod.last4}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-xs font-semibold" style={{ color: 'var(--teal-700)' }}>Keep</span>
                <span className="text-xs" style={{ color: 'var(--muted)' }} aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onChangePayment}
                  className="text-xs font-semibold"
                  style={{ color: 'var(--navy-deep)', minHeight: 44, minWidth: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Change
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* production: Plaid item was removed at cancellation; re-link is mandatory before round-ups resume */}
        <Button disabled={!relinked} onClick={onRestart} className="mb-3">
          Restart my round-ups
        </Button>
        <Button variant="secondary" size="md" onClick={onBack}>
          Back to start
        </Button>
      </motion.div>
    </motion.div>
  );
}

// `nearSheet` repositions the toast to the top of the frame instead of its
// usual spot near the bottom, while any Sheet.jsx sheet is open - a
// bottom-pinned toast otherwise lands visually on top of rows inside that
// sheet's own scrollable body. See the "OPEN-SHEET TRACKING" note in
// lib/overlay.js. z-index is unchanged either way (globalToast already clears
// the sheet's own z-index).
//
// `fixed` is the full-window web version (the admin portal, NpWebShell): pinned
// to the browser window, not to a scaled phone box. Either way the toast wraps
// instead of running off the edge - admin confirmations are full sentences
// ("Join code updated to X. Reprint any QR codes that used the old one.").
// AppContext's timer clears it.
function Toast({ message, nearSheet = false, fixed = false }) {
  const fromTop = nearSheet && !fixed;
  let place;
  if (fixed) place = { bottom: 28, maxWidth: 'min(520px, calc(100vw - 32px))', fontSize: 15 };
  else if (fromTop) place = { top: 'calc(var(--pc-safe-top) + 12px)', maxWidth: 'calc(100% - 32px)', fontSize: 14 };
  else place = { bottom: safeBottom(80), maxWidth: 'calc(100% - 32px)', fontSize: 14 };
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: fromTop ? -16 : 20 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, y: fromTop ? -16 : 20, transition: { duration: 0.15, ease: 'easeIn' } }}
      className={`${fixed ? 'fixed' : 'absolute'} left-1/2 -translate-x-1/2 px-5 py-3 text-white font-semibold text-center`}
      // globalToast === modal (50) on purpose: DOM order keeps deciding. See lib/overlay.
      style={{
        ...place,
        width: 'max-content',
        lineHeight: 1.4,
        background: 'var(--ink)',
        borderRadius: 'var(--r-md)',
        boxShadow: 'var(--shadow-3)',
        zIndex: Z.globalToast,
      }}
    >
      {message}
    </motion.div>
  );
}

// The phone-shaped app experience (native app, mobile web, and the desktop
// PhoneFrame demo shell - never the desktop web pages). Wraps every surface
// the app can open on with the once-per-launch coin splash (round-4 item 6):
// a cold open plays the splash OVER whatever loads first - the join gate, a
// signed-in donor dashboard, the admin shell, even the Face ID lock - and
// then reveals it. LaunchSplash's module flag guarantees no replay on in-app
// back-navigation or page hops (see SplashAnimation.jsx).
function AppContent() {
  return (
    // WALKTHROUGH: pc-wt-app marks the app area for src/index.css, which draws
    // no scroll bar anywhere inside it; the "Scroll" pill below says what the
    // bar used to. The real app gets neither.
    <div className={WALKTHROUGH ? 'w-full h-full relative pc-wt-app' : 'w-full h-full relative'}>
      <AppSurfaces />
      <LaunchSplash />
      {WALKTHROUGH && <Suspense fallback={null}><WalkthroughNotice /></Suspense>}
      {WALKTHROUGH && <WalkthroughScrollHint />}
    </div>
  );
}

function AppSurfaces() {
  const { page, accountStatus, reactivateAccount, setPage, toast, trackedCard, paymentMethod, setTab, setPendingSettingsAction, selectedNonprofit } = useApp();
  const [showReactivateCheckin, setShowReactivateCheckin] = useState(false);
  const bioGate = useBiometricGate();
  const bioOffer = useBiometricOffer();
  // Whether a Sheet.jsx sheet (Dashboard's / Settings' bottom sheets, the
  // account sheet, etc.) is currently open anywhere on this surface.
  const sheetOpen = useSyncExternalStore(subscribeSheetOpen, isAnySheetOpen);

  function handleReactivateTap() {
    setShowReactivateCheckin(true);
  }

  function handleRestartRoundups() {
    // The first charge that can include today's round-ups: a restart after
    // this month's lock waits for the cycle after next (billing.js).
    const firstCharge = firstEligibleChargeDate(new Date())
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    reactivateAccount(`Welcome back - tracking restarted today. Your first new charge comes on ${firstCharge}.`);
    setShowReactivateCheckin(false);
  }

  function handleChangePaymentFromCheckin() {
    // Reactivate first, then deep-link to Settings → payment method sheet
    reactivateAccount('Welcome back! Update your payment method in Settings.');
    setShowReactivateCheckin(false);
    setTab('settings');
    setPendingSettingsAction('change-payment');
  }

  if (page === 'onboarding') return <LazySurface surface="splash"><Onboarding /></LazySurface>;
  // Face ID / Touch ID gate  -  everything past sign-in is behind it once enrolled
  if (bioGate.locked) return <AppLockScreen gate={bioGate} />;
  // BLANK-APP GUARD: every donor tab renders null without a bound nonprofit
  // (Dashboard/Activity/MyCause all early-return on !selectedNonprofit), so a
  // sign-in that adopted an identity without a cause binding used to land on
  // page 'home' and paint NOTHING at all. Whatever got the state here, the
  // honest destination is the gate - it greets the signed-in donor and asks
  // for the one thing that is missing, their nonprofit's code.
  if (page !== 'np-dashboard' && !selectedNonprofit) {
    return <LazySurface surface="splash"><Onboarding /></LazySurface>;
  }
  if (page === 'np-dashboard') return (
    <div className="w-full h-full relative">
      <LazySurface surface="npApp"><NpShell /></LazySurface>
      <WebPortalPrompt />
      {/* Queued by the nonprofit signup wizard's license-accept step (see
          npSignup usage in Onboarding.jsx) - fires here, once the dashboard
          itself has mounted, instead of over the wizard's own Benevity /
          Team ID buttons. */}
      <AppDownloadPrompt />
      {/* Admin confirmations (Grow's join-code change, Overview's Benevity
          mark) call useApp().showToast too; without this they were dropped. */}
      <AnimatePresence>
        {toast && <Toast key="toast" message={toast} nearSheet={sheetOpen} />}
      </AnimatePresence>
    </div>
  );
  return (
    <div className="w-full h-full relative">
      <LazySurface surface="app"><AppShell /></LazySurface>
      <WebPortalPrompt />
      <AppDownloadPrompt />
      <BiometricOfferCard offer={bioOffer} surface="app" />
      <ChargeReviewAlert surface="app" />
      <AnimatePresence>
        {accountStatus === 'cancelled' && (
          <CancelledOverlay
            key="cancelled"
            onReactivate={handleReactivateTap}
            onBack={() => setPage('onboarding')}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showReactivateCheckin && (
          <ReactivateCheckinCard
            key="reactivate-checkin"
            trackedCard={trackedCard}
            paymentMethod={paymentMethod}
            onRestart={handleRestartRoundups}
            onBack={() => { setShowReactivateCheckin(false); setPage('onboarding'); }}
            onChangePayment={handleChangePaymentFromCheckin}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {toast && <Toast key="toast" message={toast} nearSheet={sheetOpen} />}
      </AnimatePresence>
    </div>
  );
}

function useWindowSize() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const update = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

// WALKTHROUGH desktop frame only (see PhoneFrame): below this window height
// the page uses tighter spacing, and the phone never drops below this scale
// (a window shorter than that scrolls instead).
const WT_TIGHT_BELOW = 1200;
const WT_MIN_SCALE = 0.5;

function PhoneFrame({ children, compact = false }) {
  const brand = useTheme();
  const [deviceId, setDeviceId] = useState(loadDevice);
  const { w: windowW, h: windowH } = useWindowSize();

  const device = DEVICES.find(d => d.id === deviceId) ?? DEVICES[2];
  // Compact mode (real phones) drops the device picker and reserves vertical
  // space for the wordmark, caption, gaps and page padding.
  const chromeV = 150;
  const BEZEL = 28; // 14px decorative ring on each side (box-shadow)
  // WALKTHROUGH (desktop): the whole phone always fits the window height, so
  // its top never sits above the window. Short windows get tighter spacing.
  const wtFit = WALKTHROUGH && !compact;
  const wtTight = wtFit && windowH < WT_TIGHT_BELOW;
  const pagePad = compact || wtTight ? 16 : 32;
  // Never overflow a narrow screen sideways.
  const widthFit = (windowW - 2 * pagePad - BEZEL) / device.width;
  // WALKTHROUGH: the height everything except the phone takes (wordmark,
  // label, device picker, caption, gaps, page padding), measured, because the
  // picker wraps onto more rows in narrower windows and once the web font
  // arrives. Re-measured whenever the column changes height; the phone itself
  // is left out of the sum, so resizing it never feeds back into the measure.
  // Until the first measured size has painted, the frame jumps to its size
  // instead of animating there (no zoom on every page load).
  const columnRef = useRef(null);
  const sizerRef = useRef(null);
  const [wtChromeH, setWtChromeH] = useState(320);
  const [wtSettled, setWtSettled] = useState(false);
  useLayoutEffect(() => {
    if (!wtFit) return undefined;
    const col = columnRef.current;
    if (!col) return undefined;
    const measure = () => {
      const others = Array.from(col.children).filter(c => c !== sizerRef.current);
      const gap = parseFloat(getComputedStyle(col).rowGap) || 0;
      const h = Math.ceil(others.reduce((sum, c) => sum + c.offsetHeight, 0) + gap * others.length + 2 * pagePad);
      setWtChromeH(prev => (Math.abs(prev - h) > 1 ? h : prev));
    };
    measure();
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setWtSettled(true)));
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(col);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [wtFit, pagePad]);
  const frameMotion = { duration: !wtFit || wtSettled ? 0.35 : 0, ease: 'easeInOut' };
  // Compact (a real phone that lands on the mockup) fits by height AND width.
  // The desktop demo instead never draws the app below 1:1 CSS px: ScaleFit
  // renders the REF_W-wide app at device.width / REF_W, so the frame scales by
  // the inverse (1.04 at 375 wide, 1.08 at 360, 1 for wider presets) and every 44px
  // tap target lands at 44px on screen. A short window scrolls the page rather
  // than shrinking the phone (it used to land at about 75% on a 900px window).
  // WALKTHROUGH instead fits the window height as well (a few px of slack so
  // rounding never adds a scrollbar), down to WT_MIN_SCALE.
  const outerScale = compact
    ? Math.min(1, (windowH - chromeV) / (device.height + BEZEL), widthFit)
    : wtFit
      ? Math.min(widthFit, Math.max(WT_MIN_SCALE, Math.min(Math.max(1, REF_W / device.width), (windowH - wtChromeH - 4) / device.height)))
      : Math.min(Math.max(1, REF_W / device.width), widthFit);

  function handleDeviceChange(id) {
    setDeviceId(id);
    saveDevice(id);
  }

  return (
    <div
      className={`flex items-center justify-center relative overflow-hidden ${compact || wtTight ? 'p-4' : 'p-8'}`}
      style={{ background: 'linear-gradient(135deg, #0B2A4A 0%, #003865 50%, #0B2A4A 100%)', minHeight: '100dvh' }}
    >
      {/* Ambient glow  -  follows brand color */}
      <motion.div
        animate={{ background: `radial-gradient(circle, ${brand.primary}55 0%, transparent 70%)` }}
        transition={{ duration: 0.8 }}
        className="absolute w-96 h-96 rounded-full opacity-40 blur-3xl pointer-events-none"
      />
      <div
        className="absolute bottom-0 right-0 w-80 h-80 rounded-full opacity-10 blur-3xl pointer-events-none"
        style={{ background: `radial-gradient(circle, ${brand.secondary}88 0%, transparent 70%)` }}
      />

      <div ref={columnRef} className={`flex flex-col items-center ${wtTight ? 'gap-4' : 'gap-6'} relative z-10`}>
        {/* Brand wordmark outside phone  -  animates when cause changes */}
        <motion.div
          key={brand.appName}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="flex items-center gap-3"
        >
          {brand.brandLogoUrl ? (
            <div
              className="w-10 h-10 flex items-center justify-center overflow-hidden"
              style={{ background: '#fff', borderRadius: 'var(--r-sm)', boxShadow: 'var(--shadow-2)' }}
            >
              <img
                src={brand.brandLogoUrl}
                alt={brand.appName}
                className="w-full h-full object-contain p-1"
                style={{ display: 'block' }}
              />
            </div>
          ) : brand.logoEmoji ? (
            <div
              className="w-10 h-10 flex items-center justify-center text-xl"
              style={{ background: brand.gradient, borderRadius: 'var(--r-sm)', boxShadow: 'var(--shadow-2)' }}
            >
              {brand.logoEmoji}
            </div>
          ) : (
            <CoinMark size={40} />
          )}
          <div>
            <h1 className="text-white font-bold" style={{ fontSize: 22, lineHeight: 1.2, letterSpacing: '-0.5px', margin: 0 }}>
              {brand.appName}
            </h1>
            <p className="text-xs font-medium" style={{ color: 'rgba(255,255,255,0.72)', margin: 0 }}>{brand.tagline}</p>
          </div>
        </motion.div>

        {WALKTHROUGH && <WalkthroughLabel variant="pill" />}
        {/* Device chip picker  -  between wordmark and frame (desktop only) */}
        {!compact && <DevicePicker selected={deviceId} onChange={handleDeviceChange} />}

        {/* Sizer: layout box tracks the SCALED visual size so the flex column never
            reserves phantom space (transform: scale doesn't shrink layout). */}
        <motion.div
          ref={sizerRef}
          animate={{ width: device.width * outerScale, height: device.height * outerScale }}
          transition={frameMotion}
          style={{ position: 'relative', flexShrink: 0 }}
        >
          {/* Phone frame  -  animates dimensions when device changes */}
          <motion.div
            animate={{ width: device.width, height: device.height, scale: outerScale }}
            transition={frameMotion}
            style={{
              transformOrigin: 'top left',
              background: '#fff',
              borderRadius: 50,
              overflow: 'hidden',
              position: 'absolute',
              top: 0,
              left: 0,
              // Drawn device bezel (two rings) plus a navy-tinted drop shadow.
              boxShadow: '0 0 0 12px #1a1a2e, 0 0 0 14px #2a2a4e, 0 50px 100px rgba(0,26,51,0.8)',
            }}
          >
            {/* Notch (the SE has a home button and no notch; drawing one there
                covered the gate's logo) */}
            {device.id !== 'se' && (
              <div
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-28 h-7 bg-black rounded-b-3xl z-50"
              />
            )}
            {/* Status bar */}
            <div
              aria-hidden="true"
              className="absolute top-2 left-6 z-50 text-xs font-semibold text-white mix-blend-difference pointer-events-none"
            >
              9:41
            </div>
            {/* App content scaled to device viewport */}
            <div className="w-full h-full relative">
              {/* WALKTHROUGH: the app starts below the drawn notch and clock,
                  as it starts below the real ones on an iPhone. */}
              <ScaleFit viewport={device} safeTop={WALKTHROUGH ? (device.id === 'se' ? 24 : 32) : null}>
                {children}
              </ScaleFit>
            </div>
          </motion.div>
        </motion.div>

        <p className="text-xs text-center max-w-xs" style={{ color: 'rgba(255,255,255,0.6)', margin: 0 }}>
          {WALKTHROUGH ? 'Refresh the page to start the demo over.' : 'Interactive prototype · BGCA tenant demo'}
        </p>
      </div>
    </div>
  );
}

// A real phone's user agent, even when the layout viewport lies. innerWidth
// alone was the whole check here for a long time, and it failed exactly once
// where it mattered most: a donor tapping "Continue with Google" gets bounced
// to iOS Safari for the OAuth hop (Capacitor's Browser plugin always does
// this - the app webview cannot host Google's own sign-in page), and iOS
// Safari remembers a per-site "Request Desktop Website" preference. If that
// preference is on for this domain - toggled once, on purpose or by
// accident, at any point in the past - Safari reports a desktop-width layout
// viewport (commonly 980px) on an otherwise perfectly normal iPhone. On that
// return trip innerWidth said "desktop" while the device was a phone the
// whole time, and the donor landed in the marketing PhoneFrame's desktop
// DevicePicker instead of their own app. A phone UA is not spoofed by that
// Safari setting, so it is the fallback that still tells the truth.
const MOBILE_UA_RE = /iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile/i;

function isMobileUserAgent() {
  return MOBILE_UA_RE.test(window.navigator?.userAgent || '');
}

function computeIsMobile() {
  return window.innerWidth < MOBILE_BP || isMobileUserAgent();
}

// `live` = keep re-evaluating on resize. Only the marketing PhoneFrame demo
// shell wants that (its compact mode follows the window). A real app session
// decides phone-vs-webpage ONCE at mount: the two are different component
// trees, so flipping between them when a desktop window is dragged under 600px
// (or an iPad Safari Slide Over pane is resized) remounted the whole app and
// threw away open sheets, modals and wizard history mid-session.
function useIsMobile(live = true) {
  const [mobile, setMobile] = useState(computeIsMobile);
  useEffect(() => {
    if (!live) return undefined;
    const check = () => setMobile(computeIsMobile());
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [live]);
  return mobile;
}

// Where a join link came from: the widget tags its links ?src=widget, and
// campaign links carry utm_* params. Kept for this tab only (sessionStorage,
// key pc_join_src, JSON) so a later step can attach it to the signup; nothing
// is written to the server here, and the params are never stripped from the
// URL (the pretty-URL rewrite below carries them along).
const JOIN_SRC_KEY = 'pc_join_src';

function captureJoinSource() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tags = {};
    for (const [key, value] of params) {
      if (value && (key === 'src' || key.startsWith('utm_'))) tags[key] = value.slice(0, 120);
    }
    if (Object.keys(tags).length === 0) return;
    const org = params.get('org');
    window.sessionStorage.setItem(JOIN_SRC_KEY, JSON.stringify({
      ...tags,
      ...(org ? { org: org.toUpperCase() } : {}),
      at: new Date().toISOString(),
    }));
  } catch {
    // Blocked storage (private mode, sandboxed webview) - attribution is a
    // nice-to-have, never a reason to break the join.
  }
}

// One-shot params the pretty URL must not carry: ?org= becomes the path,
// ?reset=/?fresh= would wipe the device again on every reload, and the OAuth
// callback markers are consumed once by supabase-js / donorAuth.
const PRETTY_URL_DROP = ['org', 'reset', 'fresh', 'code', 'authResume'];

// A fresh Supabase auth return, recognized synchronously (before the SPA's
// own async supabase.auth.getSession() has had a chance to run), two ways:
//
//   1. The URL still carries the OAuth callback markers - donorAuth.js's own
//      ?authResume= marker, Supabase's PKCE ?code=, or an implicit-flow
//      #access_token= hash. This is the moment right after the redirect back
//      from Google/Apple, before supabase-js has written anything to storage.
//   2. A supabase-js session token is already sitting in localStorage - a
//      plain reload (bookmark, reopened tab, PWA icon) on a device that
//      signed in before, same rule `hasAccount`/`adminRole` already get below.
//
// Either one means "this is a signed-in donor or admin," which is the real
// app, never the marketing PhoneFrame demo shell - regardless of whether
// pc_identity has been written yet (it has not, on the very first render of a
// fresh OAuth return; useDonorAuth inside the real screen is what writes it).
function hasOAuthReturnMarkers() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('authResume')) return true;
  if (params.get('code')) return true; // Supabase PKCE callback
  if (window.location.hash.includes('access_token=')) return true; // implicit flow
  return false;
}

function hasStoredSupabaseSession() {
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed?.access_token) return true;
    }
  } catch {
    // Malformed/blocked storage - fall through to "no session found", the
    // same as before this check existed.
  }
  return false;
}

// The phone-shaped desktop column (WebPortal) lived here and is gone.
// Every desktop journey is a real webpage now: donor join and signup
// (WebOnboarding), donor dashboard (WebDashboard), admin sign-in, admin signup
// (NpWebSignup), admin dashboard (NpWebShell) and closed accounts
// (WebReactivate). If a new route needs a shell, build the page - do not
// reintroduce a 440px app-in-a-box on a desktop screen.

function ThemedApp() {
  const { goToOnboardingStep, page, setPage, hasAccount, adminRole, lastMode, setLastMode, accountStatus, selectedNonprofit } = useApp();
  // Donors arriving through an org's join link (?org=CODE)  -  or admins signing
  // in from their micro-site (?npsignin=1) or listing their org (?npsignup=1)  -
  // get the real app experience: full-bleed on phones, a real webpage in a
  // desktop browser. ?app=1 forces it too, and so do the device-aware entry
  // params ?signin=1 (donor sign-in) and ?join=1 (donor join/code entry) - the
  // marketing site's own header/CTA links, so a desktop click lands on the real
  // web portal (WebOnboarding's signin/join step) instead of this demo shell,
  // and a mobile/native tap lands on the app's own sign-in/join gate. See
  // WebExperience and Onboarding.jsx's `step` initializer for where each of
  // those two params is actually read. Everyone else gets the phone-mockup
  // demo shell EXCEPT a device that already has a session: `hasAccount` (an
  // identity with pc_donor_role) or `adminRole` (pc_admin_role) means someone
  // signed in here before, and a returning donor or admin lands on bare /demo/
  // constantly (bookmarked, re-opened tab, PWA icon) - showing them the
  // decorative phone-mockup instead of their own dashboard was the single root
  // cause behind this whole bug cluster. Captured ONCE  -  the pretty-URL
  // rewrite below strips the params, and re-renders must not flip the shell.
  // AppProvider's useState initializers have already read localStorage
  // synchronously by the time this runs, so `hasAccount`/`adminRole` here are
  // NOT stale.
  //
  // hasOAuthReturnMarkers() / hasStoredSupabaseSession() close the one gap
  // `hasAccount`/`adminRole` cannot: a donor who just finished a Google/Apple
  // sign-in (or already has a live Supabase session from one) but has not
  // reached the screen that writes pc_identity yet. Without this, that donor
  // hit this exact bug - landed back on bare /demo/ with a real session and
  // no pc_ keys, and got the marketing PhoneFrame instead of the app.
  //
  // isMobileUserAgent(): a real phone is never the demo shell's audience. A
  // bare /demo/ typed on a phone, or a home-screen icon saved before sign-in,
  // used to draw the marketing phone mockup (bezel, fake 9:41 status bar,
  // "Interactive prototype" caption) inside the real phone.
  const [appEntry] = useState(() => {
    if (WALKTHROUGH) return false; // never the web portal pages, whatever the address or storage says
    const params = new URLSearchParams(window.location.search);
    return Boolean(
      params.get('org') ||
      params.get('npsignin') === '1' ||
      params.get('npsignup') === '1' ||
      params.get('app') === '1' ||
      params.get('signin') === '1' ||
      params.get('join') === '1' ||
      window.Capacitor?.isNativePlatform?.() ||
      isMobileUserAgent() ||
      hasAccount ||
      adminRole ||
      hasOAuthReturnMarkers() ||
      hasStoredSupabaseSession()
    );
  });
  // Live only for the demo shell; a real session picks its tree once.
  const isMobile = useIsMobile(!appEntry);
  // WALKTHROUGH only: phone frame or full-bleed, decided once per load, so a resize never remounts the app.
  const [wtFullBleed] = useState(() => WALKTHROUGH && (isMobileUserAgent() || computeIsMobile()));

  // Widget / campaign attribution, read before the pretty-URL rewrite runs.
  useEffect(() => { captureJoinSource(); }, []);

  // ?npsignup=1  -  a direct link into the nonprofit signup wizard, for the
  // marketing site's "list your nonprofit" CTA. Drives Onboarding to its
  // nonprofit-signup step; WebExperience pairs it with the desktop container.
  // Guarded on `page` at mount: the URL param is never stripped (unlike ?org=,
  // which gets a pretty-URL rewrite below), so a RELOAD after the wizard
  // already finished still carries ?npsignup=1. Without this guard that reload
  // called goToOnboardingStep again, which forces `page` back to 'onboarding'
  // and drops the admin who just finished signing their nonprofit up back at
  // wizard step one instead of their new dashboard.
  useEffect(() => {
    if (WALKTHROUGH) return; // every entry opens on the fork
    if (new URLSearchParams(window.location.search).get('npsignup') !== '1') return;
    if (page === 'np-dashboard') return;
    goToOnboardingStep('nonprofit-signup');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ?npsignin=1 on the PHONE - the micro-site's "Nonprofit admin? Sign in".
  // Onboarding's step initializer only honours it while page is 'onboarding',
  // so a device that also holds a donor session (page 'home') used to open the
  // donor dashboard instead. Mirrors the ?npsignup=1 effect above: a device
  // that already holds an admin role goes straight to the admin dashboard,
  // anyone else gets the admin sign-in step. Desktop is WebExperience's job.
  useEffect(() => {
    if (WALKTHROUGH) return; // every entry opens on the fork
    if (!appEntry || !isMobile) return;
    if (new URLSearchParams(window.location.search).get('npsignin') !== '1') return;
    if (page === 'np-dashboard') return;
    if (adminRole) {
      setLastMode('admin');
      setPage('np-dashboard');
      return;
    }
    // page 'onboarding' already lands on 'admin-signin' via the initializer.
    if (page !== 'onboarding') goToOnboardingStep('admin-signin');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bare-entry resume: a device with a persisted session (no ?org= / ?npsignin=
  // / ?npsignup= / ?app=1 in the URL - those each drive their own routing) has
  // to land on the surface its role/lastMode actually points to, not just
  // whatever `pc_page` happens to hold. Same rule Onboarding's resumeSession()
  // uses for the explicit "Welcome back" tap: admin-only -> dashboard,
  // donor-only -> home, both -> last-used mode. `pc_page` is device-shared
  // (localStorage, no per-tab isolation), so it can go stale for THIS tab
  // without this tab doing anything wrong - e.g. a donor join link opened in a
  // second tab writes pc_page='onboarding' for the whole device (see the
  // ?org= reset block in store/AppContext.jsx), which used to survive into an
  // admin tab's next reload and knock it back to signup. Only corrects a
  // mismatch at this one mount-time read; it does not fight in-app navigation,
  // and a cancelled donor's deliberate page='onboarding' (cancelAccount) is
  // left alone so WebReactivate / the mobile cancel flow still take over.
  //
  // ?signin=1 / ?join=1 are deliberately NOT in hasEntryParam below, unlike
  // the params they sit next to: those two are marketing-site entry points
  // whose whole job is "route this NEW visitor to the right onboarding
  // door," so a device that already has a session should skip that door
  // entirely and get the correction below, straight to its dashboard -
  // exactly the "signed-in user never sees onboarding again" guarantee this
  // effect exists to provide.
  useEffect(() => {
    if (WALKTHROUGH) return; // every entry opens on the fork
    const params = new URLSearchParams(window.location.search);
    const hasEntryParam = params.get('org') || params.get('npsignin') === '1' || params.get('npsignup') === '1' || params.get('app') === '1';
    if (hasEntryParam) return;
    if (!hasAccount && !adminRole) return;
    if (accountStatus === 'cancelled') return;
    const donorOnly = hasAccount && !adminRole;
    const adminOnly = adminRole && !hasAccount;
    let target = adminOnly ? 'np-dashboard' : donorOnly ? 'home' : (lastMode === 'admin' ? 'np-dashboard' : 'home');
    // A donor 'home' with no bound nonprofit has nothing to show (every tab
    // early-returns on !selectedNonprofit), so the correction must not steer
    // into a blank app - the gate greets the signed-in donor and collects the
    // missing cause binding instead.
    if (target === 'home' && !selectedNonprofit) target = 'onboarding';
    if (page !== target) setPage(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warm the chunk this visitor is most likely to open NEXT, once the current
  // screen is on-screen and idle. Purely additive - nothing renders differently,
  // and a path that will never need a chunk never fetches it (an admin arriving
  // at ?npsignin=1 does not pull the donor dashboard). This is what keeps the
  // hop from the gate into the dashboard from ever waiting on the network.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const adminEntry = params.get('npsignin') === '1' || params.get('npsignup') === '1';
    const t = setTimeout(() => {
      // WEB DEMO: the start screen's two big cards open these; the phone shell is never shown here.
      if (WT_WEB) { warm(() => import('./pages/WebOnboarding')); warm(() => import('./pages/nonprofit/NpWebSignup')); return; }
      if (adminEntry) warm(() => import('./pages/nonprofit/NpWebShell'));
      else if (appEntry && !isMobile) warm(() => import('./pages/WebDashboard'));
      else warm(() => import('./components/AppShell'));
    }, 1500);
    return () => clearTimeout(t);
  }, [appEntry, isMobile]);

  // Org-scoped pretty URL: a join-link entry settles at pocketcache.app/CODE/give
  // (the 404 forwarder routes that path back to ?org=CODE, so refresh/bookmark
  // work). Delayed so the gate's auto-bind consumes ?org= first.
  //
  // URL only: this never binds or unbinds anyone. A signed-in donor opening a
  // DIFFERENT nonprofit's link is parked by AppContext as a pending switch
  // they confirm, not re-bound here.
  //
  // Skipped for:
  //   - ?npstripe=return|refresh&org=<uuid>: Stripe's hosted-onboarding
  //     return. `org` is a server org id there, not a join code.
  //   - any host but pocketcache.app: the /CODE/give path only exists behind
  //     that domain's 404 forwarder (localhost and preview hosts would 404).
  // Every other query param (?app=1, ?review=, ?src=widget, utm_*) survives
  // the rewrite; only the one-shot ones in PRETTY_URL_DROP are removed.
  //
  // A code this device already knows is settled without a fetch; an unknown
  // one goes through resolveOrgByCode, which dedupes in-flight lookups with
  // the gate's own call for the same code.
  useEffect(() => {
    if (WALKTHROUGH) return undefined; // the address stays plain /demo/
    const params = new URLSearchParams(window.location.search);
    const code = params.get('org');
    if (!code || params.get('npstripe')) return;
    if (window.location.hostname !== 'pocketcache.app') return;
    let cancelled = false;
    let cleanupTimer = null;
    const settle = org => {
      if (cancelled || !org) return;
      const slug = encodeURIComponent((org.shortName || org.id).toUpperCase());
      cleanupTimer = setTimeout(() => {
        if (cancelled) return;
        const rest = new URLSearchParams(window.location.search);
        if (!rest.get('org')) return; // something else already moved the URL on
        PRETTY_URL_DROP.forEach(key => rest.delete(key));
        const qs = rest.toString();
        window.history.replaceState(null, '', `/${slug}/give${qs ? `?${qs}` : ''}${window.location.hash}`);
      }, 2500);
    };
    const local = findOrgByCode(code);
    if (local) settle(local);
    else resolveOrgByCode(code).then(settle);
    return () => { cancelled = true; if (cleanupTimer) clearTimeout(cleanupTimer); };
  }, []);

  if (WT_WEB) {
    // The web demo page: the real desktop web pages on sample data, under a thin demo bar.
    // No DemoShellContext here - the web pages must look as they do in the real web app.
    return (
      <ThemeProvider>
        <LazySurface surface="web">
          <WebDemoShell renderApp={seed => <WebExperience wtSeed={seed} />} />
        </LazySurface>
      </ThemeProvider>
    );
  }

  if (WALKTHROUGH) {
    // One surface on every entry, the phone-shaped app: in the phone mockup on
    // desktop-size windows, full-bleed on phone-size ones. The desktop web
    // pages below are never shown here.
    return (
      <ThemeProvider>
        <DemoShellContext.Provider value={true}>
          {wtFullBleed
            ? (
              <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0B2A4A' }}>
                <WalkthroughLabel variant="strip" />
                <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
                  <ScaleFit reserveTop="(24px + env(safe-area-inset-top, 0px))"><AppContent /></ScaleFit>
                </div>
              </div>
            )
            : <PhoneFrame><AppContent /></PhoneFrame>}
        </DemoShellContext.Provider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      {appEntry ? (
        isMobile ? (
          <ScaleFit>
            <AppContent />
          </ScaleFit>
        ) : (
          <WebExperience />
        )
      ) : (
        // The marketing demo shell is the one place demo scaffolding (the demo
        // code hint, the fake QR scan, Plaid test credentials, the simulated
        // Apple Pay card) belongs; outside it the real app hides them. See
        // src/lib/demo.js.
        <DemoShellContext.Provider value={true}>
          <PhoneFrame compact={isMobile}>
            <AppContent />
          </PhoneFrame>
        </DemoShellContext.Provider>
      )}
    </ThemeProvider>
  );
}

// Desktop browser entry from a micro-site: a signed-in donor gets the real
// web-native dashboard (WebDashboard); a signed-in nonprofit admin gets the
// web-native admin portal (NpWebShell); a new donor gets the web-native signup
// wizard (WebOnboarding  -  which opens on its join step when no nonprofit is
// bound yet, so a donor arriving cold from the marketing site enters their code
// on a real webpage); a nonprofit listing itself gets the web-native admin
// signup wizard (NpWebSignup); an admin signing in gets WebAdminSignIn; and a
// donor whose account is CLOSED gets WebReactivate, the web-native closed
// account / reactivation page. Every desktop journey is a real webpage. The
// centered WebPortal column below is now only the router's dead end - see the
// note on the component for the one state that still leaks into it.
function WebExperience({ wtSeed } = {}) {
  const { page, setPage, accountStatus, selectedNonprofit, initialOnboardingStep, returnFromOnboarding, adminRole, setLastMode, toast } = useApp();
  const bioGate = useBiometricGate();
  // Capture the entry context ONCE  -  the pretty-URL rewrite strips the params.
  const [entry, setEntry] = useState(() => {
    // WEB DEMO: boot.js cleared the address, so the demo start screen says where to open instead.
    if (WT_WEB) return { code: null, org: null, npsignin: !!wtSeed?.npsignin, npsignup: !!wtSeed?.npsignup, donorIntent: wtSeed?.donorIntent ?? null };
    const params = new URLSearchParams(window.location.search);
    const npstripe = params.get('npstripe');
    // ?npstripe=return|refresh&org=<uuid> is Stripe's hosted-onboarding
    // redirect landing back (see src/lib/npSignup.js) - `org` there is a
    // server org id, not a donor join code, so it must NOT be run through
    // findOrgByCode (a localStorage-only, join-code lookup that would just
    // fail to resolve it, harmlessly, but the intent below is clearer this
    // way: this entry means "resume the nonprofit signup wizard", not "a
    // donor is joining an org").
    const code = npstripe ? null : params.get('org');
    // A pending org (still awaiting the platform owner's approval) must not
    // auto-bind - leaving entry.org null keeps the code on the join step,
    // where handleJoin explains "almost ready" on submit.
    const localOrg = findOrgByCode(code);
    return {
      // The raw ?org= string as well as the resolved org: a code this device
      // cannot resolve locally yet (see the resolveOrgByCode effect just below)
      // still has to reach the join step so it can be prefilled and explained,
      // exactly as the phone gate does, rather than vanishing.
      code,
      org: localOrg && !isOrgPending(localOrg) ? localOrg : null,
      npsignin: params.get('npsignin') === '1',
      npsignup: params.get('npsignup') === '1' || npstripe === 'return' || npstripe === 'refresh',
      // ?signin=1 / ?join=1: the marketing site's device-aware entry params.
      // WebOnboarding reads this to open on its 'signin' or 'join' step
      // instead of its default (org ? 'account' : 'join'). Only one can win;
      // signin is checked first since it is the more specific ask.
      donorIntent: params.get('signin') === '1' ? 'signin' : params.get('join') === '1' ? 'join' : null,
    };
  });
  // A join code this device has never seen (a custom org created/joined on a
  // DIFFERENT device) is not in local cache, so the synchronous lookup above
  // (BGCA seed + localStorage only) comes back empty even though the org is
  // real. One follow-up try against the server - see resolveOrgByCode in
  // orgStore.js - resolves and caches it so the join step gets the real org
  // instead of treating a valid code as "not found".
  useEffect(() => {
    if (!entry.code || entry.org) return;
    let cancelled = false;
    resolveOrgByCode(entry.code).then(org => {
      // Same pending hold as the sync lookup above: never auto-bind an org
      // the platform owner hasn't approved yet.
      if (!cancelled && org && !isOrgPending(org)) setEntry(prev => ({ ...prev, org }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Desktop nonprofit signup is its OWN page (NpWebSignup), not Onboarding's
  // internal step, so this is where the route is decided. Latch every signal:
  // the ?npsignup=1 deep link, and goToOnboardingStep('nonprofit-signup') from
  // anywhere else  -  the donor dashboard's "list your nonprofit" action, the
  // desktop donor wizard's nonprofit CTA, and the join gate's "Create your
  // nonprofit page" button (a cold visitor in the WebPortal column).
  // Latched with the derived-state-during-render pattern: Onboarding clears
  // initialOnboardingStep as soon as it consumes it, so the signal is gone by
  // the next render and we must not let the route flip back out of the wizard.
  const [npSignup, setNpSignup] = useState(entry.npsignup);
  if (initialOnboardingStep === 'nonprofit-signup' && !npSignup) setNpSignup(true);
  // ...and released the moment the org is live, so an admin who later crosses
  // over to giving mode (goGiving → page 'onboarding') is not dropped back into
  // the signup wizard by a latch that outlived it.
  if (page === 'np-dashboard' && npSignup) setNpSignup(false);
  // WEB DEMO: "Leave setup" goes back to the demo start only on the visit that opened from the start
  // screen. Once that org is live, a later reopen behaves like the real ?npsignup=1 page (no exit).
  const [wtNpFromStart, setWtNpFromStart] = useState(WT_WEB && entry.npsignup);
  if (wtNpFromStart && page === 'np-dashboard') setWtNpFromStart(false);
  // Admin sign-in is a route, not just a URL: ?npsignin=1 opens it, and so does
  // the "Nonprofit admin? Sign in with your work email" link on the donor join
  // step (the phone gate carries the same link, GateSignInScreen ~912). State,
  // not the latched URL param, so that in-page link works without a reload.
  const [adminSignIn, setAdminSignIn] = useState(entry.npsignin);
  // ?npsignin=1 outranks a donor session on this device. An admin who also
  // gives, clicking "Nonprofit admin? Sign in" on their micro-site, used to get
  // the donor dashboard because the signed-in-donor branch below runs first.
  // A latch, released the moment the admin dashboard is reached (or the
  // signup wizard takes over), so "Switch to Giving" later in the same visit
  // is not dragged back to sign-in.
  const [npSignInFirst, setNpSignInFirst] = useState(entry.npsignin);
  const npSignInActive = npSignInFirst && page !== 'np-dashboard' && !npSignup;
  if (npSignInFirst && !npSignInActive) setNpSignInFirst(false);
  // Already an admin on this device: straight to the dashboard. In an effect,
  // once, never as an unconditional set during render.
  useEffect(() => {
    if (!npSignInActive || !adminRole) return;
    setLastMode('admin');
    setPage('np-dashboard');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (npSignInActive) {
    // One frame while the effect above moves an existing admin along.
    if (adminRole) return <ChunkLoading surface="web" />;
    return <LazySurface surface="web"><WebAdminSignIn /></LazySurface>;
  }

  // ── Closed account, FIRST ──
  // cancelAccount() leaves `page` at 'onboarding', so a cancelled donor used to
  // fall through to the join step (page 'onboarding') or the phone column
  // (page 'home') depending on what else was in storage. Both shapes are the
  // same person and the same answer: the web-native closed-account page, which
  // owns both the closed state and the reactivation check-in. It is above every
  // donor branch because none of them can act for someone whose account is
  // shut, and below only the explicit ?npsignin=1 admin intent above (an admin
  // signing in is not acting on their donor account).
  // The nonprofit admin surface is unaffected: `accountStatus` is the DONOR
  // account's, and an admin whose donor side is closed still has page
  // 'np-dashboard'... which is why that branch is the one exception below.
  if (accountStatus === 'cancelled' && page !== 'np-dashboard') {
    return <LazySurface surface="web"><WebReactivate /></LazySurface>;
  }

  const signedInDonor =
    page !== 'onboarding' && page !== 'np-dashboard' &&
    accountStatus !== 'cancelled' && selectedNonprofit;
  if (signedInDonor && bioGate.locked) return <WebLockScreen gate={bioGate} />;
  if (signedInDonor) return (
    <>
      <LazySurface surface="web"><WebDashboard /></LazySurface>
      <AppDownloadPrompt fixed />
    </>
  );
  // Nonprofit admin dashboard  -  the web-native admin portal, not the phone
  // shell in a column. Face ID / Touch ID still gates it, same as the donor's.
  if (page === 'np-dashboard') {
    if (bioGate.locked) return <WebLockScreen gate={bioGate} />;
    return (
      <>
        <LazySurface surface="web"><NpWebShell /></LazySurface>
        {/* Queued by NpWebSignup's license-accept step - fires here, once the
            dashboard has mounted, instead of over the wizard's own Benevity /
            Team ID buttons. */}
        <AppDownloadPrompt fixed />
        {/* Admin confirmations from useApp().showToast (Grow, Overview). */}
        <AnimatePresence>
          {toast && <Toast key="toast" message={toast} fixed />}
        </AnimatePresence>
      </>
    );
  }
  // Donor signup wizard  -  including an admin crossing over via "Start giving"
  // (selectedNonprofit gets bound before the jump, so this wins over npsignin).
  //
  // NO NONPROFIT YET IS A DONOR, TOO. This used to demand a bound org or an
  // ?org=CODE link, so the one entry the marketing site actually sends donors to
  // (/demo/?app=1  -  no org, no code) fell through to the WebPortal column and
  // rendered the PHONE gate, 440px wide, floating in the middle of a desktop
  // page. That is the thing we have said repeatedly desktop must never do. The
  // wizard now owns the codeless donor: WebOnboarding opens on its web-native
  // join step, takes the code there, and continues into the same four steps.
  //
  // "No nonprofit bound" also outranks whatever `page` says: a donor with no org
  // has nothing to put on a dashboard, and the signed-in branch above declines
  // them for exactly that reason. Without this they fell through to the column
  // too. Sending them to the join step is the only answer that can actually
  // resolve the state, and once they pick one the wizard's own "welcome back"
  // row takes an existing account straight to the dashboard.
  const donorRoute =
    page !== 'np-dashboard' && accountStatus !== 'cancelled' && !npSignup &&
    (page === 'onboarding' || !selectedNonprofit);
  if (donorRoute && (selectedNonprofit || !adminSignIn)) {
    return (
      <LazySurface surface="web">
        <WebOnboarding
          entryOrg={entry.org}
          entryCode={entry.code}
          entryIntent={entry.donorIntent}
          onAdminSignIn={() => setAdminSignIn(true)}
        />
      </LazySurface>
    );
  }
  // Micro-site "Nonprofit admin? Sign in"  -  webpage version of the
  // passwordless work-email protocol (never the app-style column).
  //
  // Deliberately NOT gated on page === 'onboarding' any more. `adminSignIn` is
  // an explicit intent latch (the ?npsignin=1 link, or the in-page link), and it
  // could be set while `page` was 'home' - an admin with no nonprofit bound on
  // this device who used "Switch to Giving", for instance. The donor branch
  // above declines them (they asked for admin sign-in), so the page guard sent
  // them to the phone column instead of the thing they asked for.
  if (adminSignIn && !npSignup) {
    return <LazySurface surface="web"><WebAdminSignIn /></LazySurface>;
  }
  // Nonprofit org onboarding  -  the web-native admin signup wizard. Not the
  // phone flow in a box: its own multi-column page, no ScaleFit, no 449px cap.
  // Completion routes to page 'np-dashboard', which lands on NpWebShell above.
  // Same reasoning as the admin sign-in branch above: npSignup is an explicit
  // intent latch, not a function of which page the donor side happens to be on.
  if (npSignup) {
    // A cold ?npsignup=1 visitor has nowhere to go "back" to, so the wizard
    // hides its exit control rather than offering a dead one.
    return (
      <LazySurface surface="web">
        <NpWebSignup
          onExit={wtNpFromStart ? wtRestart : entry.npsignup ? undefined : () => { setNpSignup(false); returnFromOnboarding(); }}
        />
      </LazySurface>
    );
  }
  // LAST RESORT IS A WEBPAGE, NOT A PHONE IN A BOX.
  // This used to render AppContent inside a 440px ScaleFit column, which is the
  // pattern desktop is not allowed to use. Everything that reached it was a
  // donor with no nonprofit bound, and the join step is the only screen that can
  // resolve that state - so it is the honest fallback as well as the safe one.
  // WebPortal itself is gone; if a future route needs a shell, build the page.
  return (
    <LazySurface surface="web">
      <WebOnboarding
        entryOrg={entry.org}
        entryCode={entry.code}
        entryIntent={entry.donorIntent}
        onAdminSignIn={() => setAdminSignIn(true)}
      />
    </LazySurface>
  );
}

// Root chrome for every surface: framer-motion honours the OS "reduce motion"
// setting everywhere (transforms are dropped, fades stay), and RootBoundary
// catches what no LazySurface can.
function Root({ children }) {
  return (
    <MotionConfig reducedMotion="user">
      <RootBoundary>{children}</RootBoundary>
    </MotionConfig>
  );
}

// WEB DEMO only: this browser would not let the demo keep its data in memory, so the demo does not
// start. No provider, no store, no lazy chunk: nothing is read, written or deleted.
function WebDemoRefused() {
  return (
    <div role="alert" data-testid="wt-web-refused" style={{ minHeight: '100dvh', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0B2A4A', color: '#fff', fontFamily: 'Poppins, system-ui, sans-serif', textAlign: 'center' }}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ margin: '0 0 10px', fontSize: 22, fontWeight: 700 }}>This browser cannot run the demo</h1>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, opacity: 0.85 }}>
          The demo keeps everything in memory so nothing is saved. This browser would not allow that, so the
          demo did not start and nothing was changed. Please open this page in another browser.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  if (WT_WEB_REFUSED) return <WebDemoRefused />;
  const orgPageCode = new URLSearchParams(window.location.search).get('orgpage');
  if (orgPageCode && !WALKTHROUGH) {
    return <Root><LazySurface surface="web"><OrgLandingPage code={orgPageCode} /></LazySurface></Root>;
  }
  // Platform-owner-only console - ?padmin=1, never linked from anywhere in the
  // UI. Same pattern as ?orgpage= above: rendered outside AppProvider/NpProvider
  // since it does its own gate and reads localStorage directly.
  const isPlatformAdmin = new URLSearchParams(window.location.search).get('padmin') === '1';
  if (isPlatformAdmin && !WALKTHROUGH) {
    return <Root><LazySurface surface="web"><PlatformAdmin /></LazySurface></Root>;
  }
  return (
    <Root>
      <AppProvider>
        <NpProvider>
          <ThemedApp />
        </NpProvider>
      </AppProvider>
    </Root>
  );
}
