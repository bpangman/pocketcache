import { useState, useEffect } from 'react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, Check, Lock, CreditCard, Landmark } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { useNp } from '../store/NpContext';
import { useTheme } from '../store/ThemeContext';
import { saveKey, loadKey, IDENTITY_KEYS } from '../store/identityStore';
import { useDonorAuth, nativeSSOAvailable, greetingNameFor } from '../lib/donorAuth';
import { INK, NAVY, TEAL_INK, PANEL, RADIUS } from '../lib/webTheme';
import { fetchRoundupsMe, pushDonorProfile } from '../lib/roundupsMe';
import { DEMO_USER } from '../data/derived';
import { US_STATES, PAYMENT_OPTIONS } from './Onboarding';
import { findOrgByCode, resolveOrgByCode, isOrgPending, ORG_PENDING_MESSAGE } from '../store/orgStore';
import OrgLogo from '../components/OrgLogo';
import CoinMark from '../components/CoinMark';
import SsoButtons from '../components/SsoButtons';
import StripeCardForm from '../components/StripeCardForm';
import PlaidBankConnect from '../components/PlaidBankConnect';
import ManualCardForm from '../components/ManualCardForm';
// Web Apple Pay treatment (round-3 item 1): a web-styled confirmation where
// Safari's ApplePaySession could really exist, an honest greyed-out option
// everywhere else - never the phone's "Confirm with Side Button" sheet.
import WebApplePayConfirm, { webApplePayAvailable } from '../components/WebApplePayConfirm';
import BankPaymentAuth from '../components/BankPaymentAuth';
import AppleLogo from '../components/AppleLogo';
import PocketCacheWordmark, { PoweredByWordmark } from '../components/PocketCacheWordmark';
import { DEFAULT_BRAND } from '../data/nonprofits';
import { CapControl } from './WebPortalPages';
import { isNative, queueAppDownloadPrompt } from '../components/AppDownloadQRModal';
import { fmtMoney } from '../lib/format';
import { pcBeacon } from '../lib/beacon.js';
import { chargeTotal, nextChargeLabel, processingCoverFor } from '../lib/billing';
// ROLL_FORWARD_NOTE carries the single $5 floor (billing.MONTHLY_FLOOR), so the
// review copy can never quote a per-org minimum again.
import { EXAMPLE_MONTH_ROUNDUPS, EXAMPLE_DISCLAIMER, ROLL_FORWARD_NOTE } from '../lib/donorContent';
import { useStepHistory } from '../lib/stepHistory';
// Tracking sources: only a real Plaid depository account can be offered as the
// bank to DEBIT (never a typed-in card or the practice fallback).
import { isDebitableBank } from '../lib/plaid';
// One switch for every demo-only affordance on this surface (lib/demo.js).
import { useShowDemoAffordances } from '../lib/demo';
import Button from '../components/ui/Button';
// Draft persistence (survives the mobile/desktop breakpoint remount) and the
// Settings-deep-link step map - shared with Onboarding.jsx via this one
// module so the two surfaces cannot drift out of sync on which step means
// what. See src/lib/donorDraft.js for the full rationale.
import { loadDonorDraft, saveDonorDraft, clearDonorDraft, DEEP_LINK_MAP } from '../lib/donorDraft';
// WEB DEMO (/web-demo/): sample prefills and two hidden demo-only controls.
// WT_WEB is false everywhere else, so every guard below is inert there.
import { WT_WEB, WT_DONOR, WT_JOIN_CODE } from '../walkthrough/index.js';

// ─── Web-native account creation ─────────────────────────────────────────────
// The signup journey as a real webpage. Left rail carries the pitch + step
// progress; the right panel is the current step. On completion it hands off to
// WebDashboard (page → 'home').
//
// TWO WAYS IN, ONE WIZARD
// A donor who followed an org join link (?org=CODE, or a micro-site button) has
// the nonprofit implied and starts at 'account'. A donor who arrives cold from
// pocketcache.app (/demo/?app=1  -  no org, no code) starts one step earlier, at
// 'join': the web-native version of the phone's OrgGateScreen (code entry with
// the same validation and the same error copy, the "already have an account"
// door, and the "Create your nonprofit page" CTA). It is a step of THIS wizard
// rather than a second desktop screen, because the two entries differ by exactly
// one question  -  which nonprofit  -  and a parallel screen would have to
// duplicate the chrome, the rail and the handoff to keep them looking alike.
// Before this existed the codeless donor fell through App.jsx's router into the
// WebPortal column and got the phone UI at 440px on a 1440px page.

// Ink, panel and depth tokens come from the shared web design vocabulary
// (lib/webTheme), imported above with the other libs. The few repeated
// treatments on this page sit here so every input, caps label and error line
// is literally the same object (DESIGN.md: INPUTS, TYPE).

// 11px caps label above a field (uppercase, 600, 0.06em).
const CAPS_LABEL = {
  display: 'block', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase',
  color: INK.subtle, marginBottom: 8,
};
// Web input: 44px tall, 16px text, radius 12, 1px --line, white. Focus ring is
// the global input:focus-visible rule in src/index.css.
const INPUT = {
  width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 14px', borderRadius: RADIUS.sm,
  border: '1px solid var(--line)', background: '#fff', fontSize: 16, color: INK.primary, fontFamily: 'inherit',
};
const INPUT_ERROR = { border: '1px solid var(--danger)' };
// 13px --danger helper under a field.
const FIELD_ERROR = { margin: '0 0 8px', fontSize: 13, color: 'var(--danger)' };
// The one tinted callout a step may carry when something went wrong.
const ERROR_CALLOUT = {
  margin: '0 0 16px', padding: '12px 16px', borderRadius: RADIUS.sm, background: 'var(--danger-50)',
  border: '1px solid #fecaca', fontSize: 15, color: 'var(--danger)',
};
// Horizontal rule with a word in it ("or", "Been here before?").
const RULE = { flex: 1, height: 1, background: 'var(--line)' };
const RULE_LABEL = { fontSize: 14, fontWeight: 500, color: INK.subtle, whiteSpace: 'nowrap' };
// Text-only inline actions (Resend code, Change email, Back): 44px hit area.
const TEXT_BTN = {
  border: 'none', background: 'transparent', cursor: 'pointer', minHeight: 44, padding: '0 12px',
  fontSize: 15, fontWeight: 600, color: INK.subtle, fontFamily: 'inherit', borderRadius: RADIUS.sm,
};
// Bordered group inside the panel (payment sub-forms, cap control): 1px
// --line, radius 16, no tint - the tinted callout budget is for status only.
const GROUP = { border: '1px solid var(--line)', borderRadius: RADIUS.md, padding: 16, marginBottom: 16 };
// Teal "done" wash for a connected card / saved payment card.
const DONE_WASH = { background: 'var(--teal-50)', border: '1px solid #99f6e4', borderRadius: RADIUS.md };

// Payment-method icons: lucide in a 36px radius-12 tinted chip, one tint
// family per list (DESIGN.md: ICONS). PAYMENT_OPTIONS itself ships emoji for
// the phone screens; this surface maps the ids instead of rendering them.
function PayIcon({ id, color }) {
  const icon = id === 'ach' ? <Landmark size={18} color={color} aria-hidden />
    : id === 'card' ? <CreditCard size={18} color={color} aria-hidden />
    : <AppleLogo size={18} color={color} />;
  return (
    <span aria-hidden style={{
      width: 36, height: 36, borderRadius: RADIUS.sm, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: `${color}14`,
    }}>
      {icon}
    </span>
  );
}

const STEPS = [
  { id: 'account', label: 'Create your account' },
  { id: 'card', label: 'Card to track' },
  { id: 'payment', label: 'Payment method' },
  { id: 'review', label: 'Review & confirm' },
];

// The four-step wizard has no in-UI back control between its own steps
// (StepList above is a read-only progress rail, not a nav) - so its own
// definition of order, STEPS, IS the only "back" semantics that already
// exist for hardware back to mirror. 'account' (the first of the four) has
// no entry here on purpose: going further back means leaving the wizard
// entirely, which is handled as a special case in stepBack below.
const PREV_STEP = Object.fromEntries(STEPS.map((s, i) => [s.id, STEPS[i - 1]?.id ?? null]));

// The numbered step list. `idx` of -1 (the join step, which is not one of the
// four) leaves every row muted, so the rail reads as "here is what is ahead".
function StepList({ idx }) {
  // Active step marker follows the bound org's brand color (item B), same
  // fallback navy before an org exists.
  const brand = useTheme();
  const activeColor = brand !== DEFAULT_BRAND ? (brand.primary ?? NAVY) : NAVY;
  return (
    <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 22px', display: 'grid', gap: 2 }}>
      {STEPS.map((s, i) => {
        const done = i < idx;
        const active = i === idx;
        return (
          <li key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
            <span style={{
              width: 22, height: 22, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 13, fontWeight: 700, flexShrink: 0,
              background: done ? 'var(--teal-ui)' : active ? activeColor : 'var(--line)',
              color: done || active ? '#fff' : INK.subtle,
            }}>
              {done ? <Check size={13} strokeWidth={3} aria-label="Done" /> : i + 1}
            </span>
            <span style={{ fontSize: 15, fontWeight: active ? 700 : 500, color: active ? INK.primary : done ? INK.secondary : INK.subtle }}>
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StepRail({ current, org }) {
  const idx = STEPS.findIndex(s => s.id === current);
  return (
    <aside style={{ position: 'sticky', top: 90 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        {org && <OrgLogo nonprofit={org} size={12} rounded="xl" />}
        <div>
          {/* The QR / join-link landing greeting (owner punch-list item 2):
              this surface is the nonprofit's round-up MICROSITE, named for
              the org the donor just scanned - never generic app-first copy. */}
          <p style={{ margin: 0, fontWeight: 800, fontSize: 18, color: INK.primary, lineHeight: 1.25 }} data-testid="web-rail-welcome">
            Welcome to the {org?.name ?? 'your nonprofit'} round-up microsite
          </p>
          <p style={{ margin: 0, fontSize: 14, color: INK.subtle }}>Their own giving program  -  and you&apos;re in.</p>
        </div>
      </div>
      <p style={{ margin: '0 0 20px', fontSize: 15, lineHeight: 1.6, color: INK.secondary }}>
        Round up your everyday purchases and your spare change quietly adds up
        for {org?.shortName ?? 'your cause'}  -  one small monthly charge, straight to them.
      </p>
      <StepList idx={idx} />
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: INK.subtle, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <Lock size={14} aria-hidden style={{ flexShrink: 0, marginTop: 4 }} />
        <span>Bank connection is read-only via Plaid. Payments are processed by
        Stripe  -  {org?.shortName ?? 'your nonprofit'} is who charges you, never us. No passwords, ever.</span>
      </p>
    </aside>
  );
}

// Rail for the join and sign-in steps: no nonprofit is bound yet, so it carries
// the PocketCache pitch instead of the org's, and previews the four steps that
// follow. Same geometry as StepRail so the page does not jump when the code
// lands and the rail switches over to the nonprofit's own story.
function JoinRail({ preview = true }) {
  return (
    <aside style={{ position: 'sticky', top: 90 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <CoinMark size={44} />
        <div>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 18, color: INK.primary, lineHeight: 1.25 }}>Round-up giving</p>
          <p style={{ margin: 0, fontSize: 14, color: INK.subtle }}>for the nonprofit you already care about.</p>
        </div>
      </div>
      <p style={{ margin: '0 0 20px', fontSize: 15, lineHeight: 1.6, color: INK.secondary }}>
        Your nonprofit hands out a short code  -  it is on their flyer, their
        email, their website. Enter it and your everyday purchases round up to
        the nearest dollar, with the spare change going straight to them in one
        small monthly charge.
      </p>
      {preview && (
        <>
          <p style={{ ...CAPS_LABEL, margin: '0 0 8px' }}>
            Then, about two minutes
          </p>
          <StepList idx={-1} />
        </>
      )}
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: INK.subtle, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <Lock size={14} aria-hidden style={{ flexShrink: 0, marginTop: 4 }} />
        <span>Bank connection is read-only via Plaid. Payments are processed by
        Stripe  -  your nonprofit is who charges you, never us. No passwords, ever.</span>
      </p>
    </aside>
  );
}

// "For Nonprofits" first, donor path below  -  the phone gate's order
// (Onboarding.jsx OrgGateScreen ~319), so the two surfaces lead with the same
// thing. goToOnboardingStep('nonprofit-signup') is what App.jsx's WebExperience
// latches on to route to the desktop nonprofit signup wizard instead of here.
/**
 * The "I am nonprofit staff, not a donor" door.
 *
 * `placement` decides which side the divider sits on, because this block is
 * used both above the donor content (account step) and below it (join step).
 * On the join step the donor path leads - that step is what "Start giving as a
 * donor" lands on, so opening with a nonprofit CTA answered a question the
 * visitor had not asked.
 */
function NonprofitCta({ onSignup, placement = 'above' }) {
  const below = placement === 'below';
  const divider = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: below ? '0 0 16px' : '16px 0 0' }}>
      <span style={RULE} />
      <span style={RULE_LABEL}>
        {below ? 'Are you the nonprofit?' : 'Looking to support a nonprofit?'}
      </span>
      <span style={RULE} />
    </div>
  );
  return (
    <div style={{ marginBottom: below ? 0 : 16, marginTop: below ? 24 : 0 }}>
      {below && divider}
      <p style={CAPS_LABEL}>
        For Nonprofits
      </p>
      <Button surface="web" onClick={onSignup} data-testid="web-nonprofit-cta">
        Create your nonprofit page
      </Button>
      <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.55, color: INK.subtle }}>
        Run a nonprofit? List it on PocketCache and get your own round-up program  -  live in minutes.
      </p>
      {!below && divider}
    </div>
  );
}

function PanelTitle({ title, sub }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.3px', lineHeight: 1.2, color: INK.primary }}>{title}</h2>
      {sub && <p style={{ margin: '4px 0 0', fontSize: 15, color: INK.secondary, lineHeight: 1.55 }}>{sub}</p>}
    </div>
  );
}

// The wizard's page CTA: the shared Button (web pill, 52px, one disabled
// token with aria-disabled) wearing the bound nonprofit's gradient.
function PrimaryButton({ children, onClick, disabled, ...rest }) {
  // Org theme parity (item B): once a nonprofit is bound, the wizard's CTAs
  // follow its brand palette exactly as the app's buttons do. Before one is
  // bound (join/sign-in steps) the PocketCache navy stays. The brand fill is
  // only layered on while enabled, so the disabled token always wins.
  const brand = useTheme();
  const themed = brand !== DEFAULT_BRAND;
  return (
    <Button
      surface="web"
      onClick={onClick}
      disabled={disabled}
      style={!disabled && themed ? { background: brand.headerGradient ?? brand.gradient } : undefined}
      {...rest}
    >
      {children}
    </Button>
  );
}

// Custom-drawn checkbox over a real (visually hidden) native input, so it is
// focusable, toggles with Space and reads as a checkbox to assistive tech.
// The native input handles the click, so the label has no onClick of its own
// (a label click already forwards to the input - a second handler toggled it
// twice). Links inside the label stop propagation so following one does not
// also flip the box.
function Checkbox({ checked, onChange, children }) {
  // The native input is off-screen, so its keyboard focus ring is drawn on the
  // visible box instead (only for :focus-visible, never on a mouse click).
  const [focusRing, setFocusRing] = useState(false);
  return (
    <label style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', fontSize: 15, color: INK.secondary, lineHeight: 1.55, position: 'relative', minHeight: 24 }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        onFocus={e => { try { setFocusRing(e.target.matches(':focus-visible')); } catch { setFocusRing(true); } }}
        onBlur={() => setFocusRing(false)}
        style={{ position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, border: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}
      />
      <span aria-hidden style={{
        width: 20, height: 20, borderRadius: RADIUS.xs, flexShrink: 0, marginTop: 2, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: `2px solid ${checked ? NAVY : 'var(--muted)'}`, background: checked ? NAVY : '#fff',
        outline: focusRing ? '3px solid var(--teal-ui)' : 'none', outlineOffset: 3,
        transition: 'background-color 120ms ease, border-color 120ms ease',
      }}>
        {checked && <Check size={13} strokeWidth={3} color="#fff" />}
      </span>
      <span onClick={e => { if (e.target.tagName === 'A') e.stopPropagation(); }}>{children}</span>
    </label>
  );
}

export default function WebOnboarding({ entryOrg, entryCode, entryIntent, onAdminSignIn }) {
  const {
    selectedNonprofit, setSelectedNonprofit, hasAccount, accountStatus,
    setHasAccount, setAccountStatus, setLastMode, setTrackedCard, setPaymentMethod,
    setPage, feeMonths, monthlyCap, setMonthlyCap,
    initialOnboardingStep, clearInitialOnboardingStep, goToOnboardingStep,
    coverProcessing, setCoverProcessing, adminRole, setAdminRole, lastMode,
    demoMode, startAdminPreview,
  } = useApp();
  const { adoptOrgById } = useNp();
  const brand = useTheme();
  const org = selectedNonprofit ?? entryOrg;
  const npShort = org?.shortName ?? org?.name ?? 'your nonprofit';
  // Demo-only affordances (the BGCA code hint, the admin preview, the typed-in
  // card, the simulated bank debit) render only on a demo surface. Keyed on
  // the donor's demoMode toggle, NOT demoActive: demoActive is also true for
  // anyone without an account yet, which is every visitor to this wizard.
  const showDemo = useShowDemoAffordances(demoMode);

  // A draft from a prior mount of THIS wizard in the same tab (see
  // DONOR_DRAFT_KEY above) - restored below wherever it beats the plain
  // default, so the mobile/desktop breakpoint swap does not reset progress.
  const [draft] = useState(loadDonorDraft);

  // No nonprofit yet means one extra question first. Decided once, on mount: the
  // join step binds the org itself, and re-deriving this would bounce the donor
  // straight back out of the step they just completed.
  const [step, setStep] = useState(() => {
    // Returning here after an Apple/Google sign-in redirect (see
    // src/lib/donorAuth.js) - land back on the account step so it can pick up
    // the completed session instead of dumping the donor at the join step,
    // even if a stale draft from before the redirect suggests otherwise.
    if (new URLSearchParams(window.location.search).get('authResume') === 'web') return 'account';
    if (draft?.step) return draft.step;
    // entryIntent: the marketing site's device-aware ?signin=1 / ?join=1 links
    // (see App.jsx's WebExperience). A returning donor's "Sign in" click opens
    // straight on this wizard's own sign-in door instead of the join/code
    // step; "Start giving" opens on the join/code step explicitly, same as the
    // default below, but without depending on `org` being unset.
    if (entryIntent === 'signin') return 'signin';
    if (entryIntent === 'join') return 'join';
    return org ? 'account' : 'join';
  });
  // Join step. A join link whose code this device cannot resolve prefills the
  // input and explains itself rather than failing silently  -  same behaviour as
  // the phone gate (Onboarding.jsx OrgGateScreen ~216).
  const [code, setCode] = useState(() => draft?.code ?? (WT_WEB ? WT_JOIN_CODE : (entryCode && !findOrgByCode(entryCode) ? entryCode.toUpperCase() : '')));
  const [codeError, setCodeError] = useState(() => (
    entryCode && !findOrgByCode(entryCode) ? 'Code not found. Ask your nonprofit for their PocketCache code.' : null
  ));
  // Sign-in step
  const [ssoChosen, setSsoChosen] = useState(null);
  const [signInEmail, setSignInEmail] = useState(WT_WEB ? WT_DONOR.email : '');
  const [signInEmailError, setSignInEmailError] = useState(null);
  // Account step
  const [selectedState, setSelectedState] = useState(() => draft?.selectedState ?? (WT_WEB ? WT_DONOR.state : ''));
  const [agreedTerms, setAgreedTerms] = useState(() => draft?.agreedTerms ?? false);
  const [commsOptin, setCommsOptin] = useState(() => draft?.commsOptin ?? true);
  const [chosen, setChosen] = useState(null);
  const [provider, setProvider] = useState(() => draft?.provider ?? 'demo');
  // Real donor sign-in (email code, plus Apple/Google once configured) - see
  // src/lib/donorAuth.js for the shared logic behind both signup surfaces.
  // Deliberately NOT draft-restored: a code mid-verification is single-use and
  // short-lived, so a remount here always re-shows a clean "send code" form.
  const donorAuth = useDonorAuth({ resumeKey: 'web' });
  const [emailInput, setEmailInput] = useState(WT_WEB ? WT_DONOR.email : '');
  const [emailInputError, setEmailInputError] = useState(null);
  // Bumped when the donor taps "Email me a code" while it is disabled, so the
  // hint under it turns amber instead of the tap doing visibly nothing.
  const [gateHintNudge, setGateHintNudge] = useState(0);
  // Restored so a remount past the account step (signup already verified, but
  // AppContext's hasAccount is not set until handleConfirm on the review step)
  // does not strand the donor on 'card'/'payment'/'review' with no identity.
  const [signupIdentity, setSignupIdentity] = useState(() => draft?.signupIdentity ?? null);
  // Card step
  const [connected, setConnected] = useState(() => draft?.connected ?? null);
  // Manual "type your card" entry, the same simulated tracking-card form the
  // app's connect-card step has (item 10a). Toggled open under the Plaid
  // button; never restored from draft (it holds nothing worth keeping).
  const [manualEntry, setManualEntry] = useState(false);
  // Payment step
  const [paymentSel, setPaymentSel] = useState(() => draft?.paymentSel ?? null);
  const [showApplePay, setShowApplePay] = useState(false);
  // The explicitly-authorized bank source for the "Bank account" payment
  // method (item 2) - null until the donor confirms one via BankPaymentAuth.
  const [achSource, setAchSource] = useState(() => draft?.achSource ?? null);
  // Whether web Apple Pay could actually exist in THIS browser (item 1).
  // Computed once - the browser does not change mid-wizard.
  const [applePayOk] = useState(webApplePayAvailable);
  // "What should we call you?" (item 7c) - asked on the account step, folded
  // into the verified identity so every greeting uses it.
  const [displayName, setDisplayName] = useState(() => draft?.displayName ?? (WT_WEB ? WT_DONOR.name : ''));
  // Visible failure channel for the review step's confirm (item 5): any
  // reason "Start giving" cannot finish shows here - never a silent no-op.
  const [confirmError, setConfirmError] = useState(null);
  // Real card details, captured through Stripe Elements when the donor picks
  // "Credit or Debit Card" - the wizard used to store last4: null no matter what.
  const [cardEntry, setCardEntry] = useState(false);
  const [cardInfo, setCardInfo] = useState(() => draft?.cardInfo ?? null);
  // "Code sent" feedback for the Resend code buttons below (the 'signin' step
  // and the 'account' step each have their own code form, but both share this
  // one donorAuth instance/stage, so one flag covers whichever is mounted).
  // Auto-clears. Loading (donorAuth.sendingCode) and failure incl. rate-limit
  // (donorAuth.sendError) already come from the shared hook.
  const [justResent, setJustResent] = useState(false);
  async function handleResend(addr, opts) {
    const ok = await donorAuth.sendCode(addr, opts);
    if (ok) {
      setJustResent(true);
      setTimeout(() => setJustResent(false), 3000);
    }
  }
  // Review step.
  // `coverProcessing` is NOT local state here. It was, and that is exactly the
  // bug: the checkbox below is pre-checked, the donor agrees to cover the
  // nonprofit's card-processing cost, and the moment onboarding finished the
  // value was thrown away with the component - so no monthly charge on either
  // surface ever included it. It now reads and writes the persisted preference in
  // AppContext (`pc_cover_processing`), the same store the app's checkout writes,
  // so the consent survives signup and both dashboards bill it.

  const isCA = selectedState === 'CA';
  // The full gate (owner punch-list item 4): BOTH checkboxes AND a state
  // selection before "Email me a code" or any SSO button is usable.
  const canContinue = agreedTerms && commsOptin && selectedState !== '' && !isCA;

  // Persist a draft of wizard progress to sessionStorage on every meaningful
  // change, so the mobile/desktop breakpoint remount (see DONOR_DRAFT_KEY
  // above) can restore it on the other surface's mount.
  useEffect(() => {
    saveDonorDraft({
      step, code, selectedState, agreedTerms, commsOptin, provider,
      signupIdentity, connected, paymentSel, cardInfo, achSource, displayName,
    });
  }, [step, code, selectedState, agreedTerms, commsOptin, provider,
    signupIdentity, connected, paymentSel, cardInfo, achSource, displayName]);

  // Hardware/browser back for this wizard's OWN step transitions - mirrors
  // exactly what already moves the donor backward on this surface: the
  // explicit "← Back" button on 'signin' (setStep('join')), and PREV_STEP's
  // order (the same order StepList already renders) for the four-step
  // account/card/payment/review sequence, which has no in-UI back button of
  // its own to mirror. 'join' is excluded below (see `active`) - it is this
  // wizard's own landing screen, same as Onboarding.jsx's 'gate'.
  function stepBack() {
    if (step === 'signin') { setStep('join'); donorAuth.resetToEmail(); return; }
    let prev = PREV_STEP[step];
    // Once the account exists, back from the card step must NEVER return to
    // the account step (owner punch-list item 4) - it skips over it to the
    // join screen, the step that precedes account creation on this surface.
    if (prev === 'account' && (signupIdentity || hasAccount)) prev = null;
    // 'account' (PREV_STEP['account'] is null) has nothing before it in the
    // four-step sequence - back from here leaves the wizard for the join
    // screen, same landing spot 'signin' backs out to, and is an explicit
    // exit from the signup flow itself (not a breakpoint remount), so the
    // draft that exists only to survive THAT should not survive this.
    if (!prev) clearDonorDraft();
    setStep(prev ?? 'join');
  }
  useStepHistory(step, stepBack, { active: step !== 'join' });

  // Bind the org this page was reached from (replaces the app's gate auto-bind).
  // Never silently for a signed-in donor whose device already carries a
  // DIFFERENT cause: that is a switch, and AppContext's pending-org confirm
  // ("Switch your giving from X to Y?") owns it. The bind here is only for a
  // device with no binding at all.
  useEffect(() => {
    if (selectedNonprofit || !entryOrg) return;
    const boundId = loadKey('pc_cause_id');
    if (hasAccount && boundId && boundId !== entryOrg.id) return;
    setSelectedNonprofit(entryOrg);
  }, [selectedNonprofit, entryOrg, setSelectedNonprofit, hasAccount]);

  // Honor deep-links from Settings ("change payment method" etc.)
  useEffect(() => {
    if (initialOnboardingStep) {
      const mapped = DEEP_LINK_MAP[initialOnboardingStep];
      if (mapped) setStep(mapped);
      clearInitialOnboardingStep();
    }
  }, [initialOnboardingStep, clearInitialOnboardingStep]);

  // Join step: the real lookup, not a re-implementation of code matching  -
  // resolveOrgByCode is the same server-first resolver the phone gate, the
  // ?org= link and the vanity-URL forwarder all go through, so a code from
  // any device (not just the one that created the org) resolves here too.
  async function handleJoin(e) {
    e?.preventDefault?.();
    const np = await resolveOrgByCode(code);
    if (!np) {
      setCodeError('Code not found. Ask your nonprofit for their PocketCache code.');
      return;
    }
    if (isOrgPending(np)) {
      // The org exists but is still awaiting the platform owner's approval -
      // held back from donors until it flips to approved (org-approve).
      setCodeError(ORG_PENDING_MESSAGE);
      return;
    }
    setCodeError(null);
    setSelectedNonprofit(np);
    // A signed-in donor who was only missing the cause binding (the state a
    // fresh sign-in on a new browser lands in) is done the moment the code
    // resolves - straight to the dashboard, never back through signup.
    if (hasAccount && accountStatus === 'active') {
      setLastMode('giving');
      setPage('home');
      return;
    }
    // Mid-wizard identity already created (e.g. the donor backed out to the
    // join step after verifying) - the account step is done, skip it.
    if (signupIdentity) { setStep('card'); return; }
    setStep('account');
  }

  // One sign-in for every role, same routing as the app's gate
  // (Onboarding.jsx resumeSession ~2260): donor-only → giving, admin-only →
  // dashboard, both → last-used mode.
  //
  // With one addition the phone does not need: the donor dashboard is
  // per-nonprofit, so an identity that resolves with nothing bound on this
  // device has no dashboard to land on. It comes back to the join step for the
  // one question that is missing instead of being handed an empty one.
  // With no cause bound on THIS device, ask the server first (round-3 item
  // 4): donor_profiles.org_join_code is where every bind is mirrored, so a
  // returning donor in a fresh browser lands straight on a populated
  // dashboard - the join step only remains for an identity the server has
  // no binding for. (AppContext's profile-sync effect is the backstop for
  // paths that do not come through here.)
  async function bindFromServer() {
    // WEB DEMO: no server to ask, so a sign-in with no nonprofit on this page joins the sample one (as the phone demo does, Onboarding.jsx:3353).
    if (WT_WEB) { const np = findOrgByCode(WT_JOIN_CODE); setSelectedNonprofit(np); return np; }
    const me = await fetchRoundupsMe();
    const serverCode = me?.profile?.org_join_code;
    if (!serverCode) return null;
    const np = await resolveOrgByCode(serverCode);
    if (np) setSelectedNonprofit(np);
    return np;
  }

  async function resumeSession() {
    const donorOnly = hasAccount && !adminRole;
    const adminOnly = adminRole && !hasAccount;
    if (adminOnly) { setLastMode('admin'); setPage('np-dashboard'); return; }
    if (donorOnly) {
      if (!selectedNonprofit) {
        if (await bindFromServer()) { setLastMode('giving'); setPage('home'); return; }
        setStep('join'); return;
      }
      setLastMode('giving'); setPage('home'); return;
    }
    if (lastMode === 'admin' && adminRole) { setPage('np-dashboard'); return; }
    if (!selectedNonprofit) {
      if (await bindFromServer()) { setLastMode('giving'); setPage('home'); return; }
      setStep('join'); return;
    }
    setPage('home');
  }

  // Real sign-in, shared with the 'account' step's donorAuth instance (only
  // one step is mounted at a time, so sharing donorAuth.stage/email/codeInput
  // across them is safe - same pattern as the phone's GateSignInScreen).
  function finishSignIn(identity) {
    saveKey(IDENTITY_KEYS.identity, identity);
    setHasAccount(identity);
    setAccountStatus('active');
    setTimeout(() => resumeSession(), 500);
  }

  function handleSendSignInCode(e) {
    e?.preventDefault?.();
    const addr = signInEmail.trim();
    if (!addr.includes('@') || !addr.split('@')[1]?.includes('.')) {
      setSignInEmailError('Enter a valid email address.');
      return;
    }
    setSignInEmailError(null);
    // shouldCreateUser: false - this is a sign-in door, not a signup form.
    donorAuth.sendCode(addr, { shouldCreateUser: false });
  }

  async function handleVerifySignInCode(e) {
    e?.preventDefault?.();
    const identity = await donorAuth.verifyCode(donorAuth.codeInput);
    if (identity) finishSignIn(identity);
  }

  async function handleSignInSSO(p) {
    if (ssoChosen) return;
    setSsoChosen(p);
    // Native resolves with the identity (in-app browser round trip); web
    // navigates away on success, so past this line = failure or sheet closed.
    const identity = await donorAuth.startOAuth(p);
    if (identity) return finishSignIn(identity);
    setSsoChosen(null);
  }

  // Demo-only shortcut, carried over from the phone's sign-in empty state, so a
  // prospect can see the admin side without creating an org first. The store's
  // startAdminPreview is a non-persisted preview (no pc_admin_role written, so
  // the device does not become a BGCA admin for good); the old persisted
  // behaviour is the fallback only until that ships, and only on a demo surface.
  function previewAdminDashboard() {
    if (typeof startAdminPreview === 'function') { startAdminPreview(); return; }
    if (!showDemo) return;
    const orgId = adminRole?.orgId ?? 'bgca';
    if (!adminRole) setAdminRole({ orgId: 'bgca', joinCode: 'BGCA' });
    adoptOrgById(orgId);
    setLastMode('admin');
    setPage('np-dashboard');
  }

  async function handleSSO(p) {
    if (hasAccount) { setLastMode('giving'); setPage('home'); return; }
    if (!canContinue) return;
    if (chosen) return; // prevent double-tap while a native sheet is up
    setChosen(p);
    // Native resolves with the identity (in-app browser round trip); web
    // navigates away on success, so past this line = failure or sheet closed.
    const identity = await donorAuth.startOAuth(p);
    if (identity) return finishSignup(identity);
    setChosen(null);
  }

  // Writes pc_identity the same way for every sign-in path, then continues
  // the existing flow exactly as it already proceeded after signup. The typed
  // "What should we call you?" answer (item 7c) beats any guessed name;
  // AppContext's profile sync pushes it server-side once the account adopts.
  function finishSignup(identity) {
    const named = displayName.trim()
      ? { ...identity, name: displayName.trim().slice(0, 60), nameGuessed: false }
      : identity;
    saveKey(IDENTITY_KEYS.identity, named);
    setSignupIdentity(named);
    setProvider(named.provider);
    setChosen(named.provider);
    saveKey('pc_comms_optin', commsOptin);
    // The session exists from this moment - mirror the cause binding and the
    // typed name server-side NOW (item 4/7c), so even a donor who abandons
    // the wizard here signs in elsewhere to a bound, correctly-named account.
    pushDonorProfile({
      ...(org ? { org_join_code: (org.shortName || org.id || '').toUpperCase() } : {}),
      ...(displayName.trim() ? { display_name: displayName.trim().slice(0, 60) } : {}),
    });
    setTimeout(() => setStep('card'), 500);
  }

  function handleSendCode(e) {
    e?.preventDefault?.();
    if (hasAccount) { setLastMode('giving'); setPage('home'); return; }
    if (!canContinue) return;
    const addr = emailInput.trim();
    if (!addr.includes('@') || !addr.split('@')[1]?.includes('.')) {
      setEmailInputError('Enter a valid email address.');
      return;
    }
    setEmailInputError(null);
    donorAuth.sendCode(addr);
  }

  // A successful verify advances IMMEDIATELY (owner punch-list item 4): no
  // confirm-your-name stop, no second look at the SSO buttons - the account
  // exists, so the wizard moves straight to the card step. The display name
  // starts as the friendly guess from the email and is editable in Settings.
  async function handleVerifyCode(e) {
    e?.preventDefault?.();
    const identity = await donorAuth.verifyCode(donorAuth.codeInput);
    if (identity) finishSignup(identity);
  }

  // Signed-in users BYPASS the account step entirely (item 4): a live
  // Supabase session found while this step is showing - including the
  // Apple/Google redirect return trip (?authResume=web lands here) - adopts
  // the identity and advances automatically to the card step. No
  // "Continue as {email}" button exists any more, so a long address can
  // never wrap one. An app-level account routes to its dashboard instead.
  const [autoAdvanced, setAutoAdvanced] = useState(false);
  useEffect(() => {
    if (step !== 'account' || autoAdvanced) return;
    if (hasAccount && accountStatus === 'active') { setAutoAdvanced(true); setLastMode('giving'); setPage('home'); return; }
    // An identity created earlier in this wizard run means the account step is
    // simply done - advance without re-adopting.
    if (signupIdentity) { setAutoAdvanced(true); setStep('card'); return; }
    if (donorAuth.checkingSession || !donorAuth.existingSession) return;
    setAutoAdvanced(true);
    finishSignup(donorAuth.existingSession);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, donorAuth.checkingSession, donorAuth.existingSession, hasAccount, autoAdvanced]);

  // RESILIENT CONFIRM (round-3 item 5). "Start giving" used to be able to do
  // visibly nothing: with no nonprofit bound (the state a stale draft or a
  // lost localStorage binding produces), it flipped `page` to 'home', the
  // router declined the org-less dashboard and re-rendered THIS wizard at the
  // same review step - a perfect silent no-op. Every failure now either
  // routes to the step that can fix it or shows a visible message, and any
  // unexpected throw is caught and surfaced instead of swallowed.
  function handleConfirm() {
    setConfirmError(null);
    try {
      if (!org) {
        setConfirmError('We lost track of which nonprofit you are joining - pick it again and your other answers are saved.');
        setStep('join');
        return;
      }
      if (!paymentSel) {
        setConfirmError('Pick how to collect your round-ups first.');
        setStep('payment');
        return;
      }
      // Make sure the binding actually exists in the store the dashboard
      // reads - entryOrg arrives via props and is normally bound by the
      // mount effect, but the confirm must not depend on that having run.
      if (!selectedNonprofit) setSelectedNonprofit(org);
      // A real signup already wrote the verified identity (email code or
      // Apple/Google) above - use it here rather than overwrite it. The
      // DEMO_USER fallback only covers the old, no-longer-reachable
      // placeholder path so this never leaves hasAccount empty.
      setHasAccount(signupIdentity ?? {
        name: DEMO_USER.name,
        email: DEMO_USER.email,
        provider: provider || 'demo',
        joinedAt: new Date().toISOString(),
      });
      setAccountStatus('active');
      setLastMode('giving');
      if (connected) {
        // connected already carries the real institution/name/mask from Plaid
        // (or an equivalent shape from the offline practice-mode fallback) -
        // keep those fields instead of collapsing everything to the bank name.
        setTrackedCard({
          name: connected.name,
          last4: connected.last4,
          brand: connected.brand ?? connected.name,
          institution: connected.institution ?? connected.name,
        });
      }
      const opt = PAYMENT_OPTIONS.find(o => o.id === paymentSel);
      // A card's last4/brand come from the Stripe result; the bank method
      // carries its authorized account (item 2); Apple Pay has neither.
      if (opt) setPaymentMethod({
        type: opt.id,
        label: opt.label,
        last4: opt.id === 'card' ? (cardInfo?.last4 ?? null) : opt.id === 'ach' ? (achSource?.last4 ?? null) : null,
        ...(opt.id === 'card' && cardInfo?.brand ? { brand: cardInfo.brand } : {}),
        ...(opt.id === 'card' && cardInfo?.simulated ? { simulated: true } : {}),
        ...(opt.id === 'ach' && achSource ? { institution: achSource.institution, authorized: true } : {}),
      });
      // pc_page flips to 'home' IMMEDIATELY - this used to stay 'onboarding'
      // until the QR modal was dismissed, so a reload before that dismiss (or a
      // donor who never dismissed it) landed back on this step, not signed in.
      // Native never shows the QR popup at all; the popup itself is now a
      // one-shot flag (queueAppDownloadPrompt) consumed by AppDownloadPrompt once
      // WebDashboard mounts, so it still shows up "on top" of the dashboard even
      // though this wizard unmounts the instant `page` changes.
      if (!isNative()) queueAppDownloadPrompt();
      setPage('home');
      pcBeacon('donor signup', { org: org?.shortName, surface: 'web' });
      // Signup is done - the draft that exists only to survive a breakpoint
      // remount mid-wizard has nothing left to protect.
      clearDonorDraft();
    } catch (err) {
      console.error('[PocketCache] Start giving failed', err);
      setConfirmError('Something went wrong finishing your setup - nothing was charged. Try again, and if it keeps happening contact support@pocketcache.app.');
    }
  }

  // ILLUSTRATIVE EXAMPLE, NOT AN ESTIMATE (owner punch-list item 11). A
  // brand-new account has accrued NOTHING, so this step never presents a
  // figure as the donor's own current total - it walks through "here is how
  // a month could look" using the shared obviously-sample figure. Same
  // constants as the app's CheckoutConfirmScreen so the two surfaces cannot
  // drift. The fee and cover math still comes from lib/billing so the example
  // adds up exactly the way a real charge will.
  const exampleRoundUps = EXAMPLE_MONTH_ROUNDUPS;
  const processingCover = processingCoverFor(exampleRoundUps);
  const total = chargeTotal({
    pendingRoundUps: exampleRoundUps,
    feeMonths,
    processingCover: coverProcessing ? processingCover : 0,
  });
  const chargeOn = nextChargeLabel();
  const cardReady = paymentSel !== 'card' || !!cardInfo;
  // Bank account only counts as SET once a source is authorized (item 2).
  const achReady = paymentSel !== 'ach' || !!achSource;
  // Which methods this browser can actually offer. Bank debit is simulated
  // (no ACH mandate exists yet - see BankPaymentAuth's header and
  // PRELAUNCH.md), so it is a demo-only choice; real donors save a card
  // through the Stripe SetupIntent. Apple Pay is listed only where Safari's
  // ApplePaySession could exist, instead of as a second greyed-out control.
  const paymentOptions = PAYMENT_OPTIONS.filter(opt =>
    (opt.id !== 'ach' || showDemo) && (opt.id !== 'apple_pay' || applePayOk));
  // A draft can carry 'ach' from a demo session into a real one: drop it so
  // the donor is asked again rather than stuck on "Authorize a bank account".
  useEffect(() => {
    if (!showDemo && paymentSel === 'ach') { setPaymentSel(null); setAchSource(null); }
  }, [showDemo, paymentSel]);

  return (
    <div style={{position:'relative'}}>
    <div style={{ minHeight: '100dvh', background: 'var(--surface)', display: 'flex', flexDirection: 'column' }}>
      {/* Top nav  -  same webpage chrome as the dashboard */}
      <header style={{ background: '#fff', borderBottom: '1px solid var(--line)' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', padding: '0 32px', height: 76, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Brand-kit top bar (item 3a): with an org bound the nonprofit is
              the primary brand and PocketCache attribution renders as the
              coin-arrow WORDMARK ("powered by P(coin)cketCache"); without
              one, the PocketCache wordmark alone carries the bar - no
              redundant "powered by PocketCache" text beside its own logo. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {org ? (
              <>
                <OrgLogo nonprofit={org} size={9} rounded="lg" />
                <div style={{ lineHeight: 1.2, minWidth: 0 }}>
                  <p style={{ margin: 0, fontWeight: 800, fontSize: 16, color: INK.primary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{brand.appName ?? 'PocketCache'}</p>
                  <PoweredByWordmark size={11} />
                </div>
              </>
            ) : (
              <PocketCacheWordmark size={20} />
            )}
          </div>
          {org && (
            <a href={`/demo/?orgpage=${encodeURIComponent(org.shortName || org.id.toUpperCase())}`}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', margin: '0 -12px', borderRadius: RADIUS.sm, fontSize: 15, fontWeight: 600, color: NAVY, textDecoration: 'none' }}>
              About {npShort} →
            </a>
          )}
        </div>
      </header>

      <main style={{ flex: 1, width: '100%', maxWidth: 1040, margin: '0 auto', padding: '44px 32px 56px' }}>
        <div className="grid grid-cols-1 md:grid-cols-[300px_1fr]" style={{ display: 'grid', gap: 36, alignItems: 'start' }}>
          {step === 'join' || step === 'signin'
            ? <JoinRail preview={step === 'join'} />
            : <StepRail current={step} org={org} />}

          <AnimatePresence mode="wait">
            <motion.section
              key={step}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              style={{ ...PANEL, padding: 28 }}
            >
              {/* ── JOIN: which nonprofit? ──
                  Only for a donor who arrived without one. Everything the phone
                  gate offers, in the portal's own language.

                  ORDER MATTERS: the donor code comes FIRST. This step is what
                  "Start giving as a donor" on the marketing site lands on, and
                  leading with a full-width navy "Create your nonprofit page"
                  button answered a question the visitor did not ask. The
                  nonprofit door stays on the page, below, for the minority who
                  came here as staff. */}
              {step === 'join' && (
                <>
                  <PanelTitle
                    title="Which nonprofit are you giving to?"
                    sub="Enter the PocketCache code they gave you. It is short enough to say out loud  -  BGCA, for example."
                  />
                  {/* Carried over from a failed review confirm (item 5) so the
                      donor knows WHY they are back on this step. */}
                  {confirmError && (
                    <p data-testid="web-confirm-error" style={ERROR_CALLOUT}>
                      {confirmError}
                    </p>
                  )}
                  {/* Not a "continue as you" button, which is what the phone
                      gate offers: on THIS step there is by definition no
                      nonprofit bound, so there is nothing to continue to. It
                      greets the identity and names the one thing still missing.
                      This is also where a successful sign-in lands when the
                      account has no nonprofit on this device (resumeSession). */}
                  {hasAccount && accountStatus === 'active' && (
                    <div
                      data-testid="web-join-signed-in"
                      style={{ marginBottom: 16, padding: '12px 16px', borderRadius: RADIUS.sm, border: '1px solid var(--gold)', background: 'var(--warning-50)', fontSize: 15, fontWeight: 600, color: 'var(--warning)' }}
                    >
                      👋 Signed in as {greetingNameFor(hasAccount) ?? hasAccount.email}  -  pick your nonprofit to carry on.
                    </div>
                  )}
                  <form onSubmit={handleJoin}>
                    <label htmlFor="pc-join-code" style={CAPS_LABEL}>
                      Nonprofit code
                    </label>
                    <input
                      id="pc-join-code"
                      type="text"
                      autoComplete="off"
                      data-testid="web-join-code"
                      placeholder="BGCA"
                      value={code}
                      onChange={e => { setCode(e.target.value.toUpperCase()); setCodeError(null); }}
                      style={{
                        ...INPUT, ...(codeError ? INPUT_ERROR : {}),
                        padding: '10px 16px', fontFamily: 'monospace', fontSize: 19, letterSpacing: '0.14em', textTransform: 'uppercase',
                      }}
                    />
                    {codeError && (
                      <p data-testid="web-join-error" style={{ ...FIELD_ERROR, margin: '8px 0 0' }}>{codeError}</p>
                    )}
                    <p style={{ margin: '8px 0 16px', fontSize: 14, lineHeight: 1.55, color: INK.subtle }}>
                      {showDemo && 'Demo code: BGCA. '}Holding their flyer? Point your phone camera at
                      the QR code on it and it opens this page with the code already filled in.
                    </p>
                    <PrimaryButton disabled={!code} onClick={handleJoin} data-testid="web-join-continue">Continue →</PrimaryButton>
                  </form>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
                    <span style={RULE} />
                    <span style={RULE_LABEL}>Been here before?</span>
                    <span style={RULE} />
                  </div>
                  <Button variant="secondary" surface="web" onClick={() => setStep('signin')} data-testid="web-join-signin">
                    Already have an account? Sign in
                  </Button>
                  <NonprofitCta onSignup={() => goToOnboardingStep('nonprofit-signup')} placement="below" />
                </>
              )}

              {/* ── SIGN IN ──
                  The gate's universal door (Onboarding.jsx GateSignInScreen):
                  one identity, whichever roles it holds. */}
              {step === 'signin' && (
                <>
                  <PanelTitle title="Welcome back" sub="Sign in with the account you used before." />

                  {!donorAuth.checkingSession && donorAuth.existingSession && (
                    <button
                      type="button"
                      onClick={() => finishSignIn(donorAuth.existingSession)}
                      style={{ width: '100%', textAlign: 'left', marginBottom: 16, minHeight: 44, padding: '12px 16px', borderRadius: RADIUS.sm, border: '1px solid var(--gold)', background: 'var(--warning-50)', cursor: 'pointer', fontSize: 15, fontWeight: 600, color: 'var(--warning)', fontFamily: 'inherit' }}
                    >
                      👋 Continue as {donorAuth.existingSession.email} →
                    </button>
                  )}

                  {donorAuth.stage === 'code' ? (
                    <form onSubmit={handleVerifySignInCode}>
                      <p style={{ margin: '0 0 12px', fontSize: 15, color: INK.secondary }}>
                        We sent a 6-digit code to <strong style={{ color: INK.primary }}>{donorAuth.email}</strong>.
                      </p>
                      <input
                        type="text" inputMode="numeric" maxLength={6} value={donorAuth.codeInput}
                        aria-label="6-digit code"
                        onChange={e => donorAuth.setCodeInput(e.target.value.replace(/\D/g, ''))}
                        style={{
                          ...INPUT, ...(donorAuth.codeError ? INPUT_ERROR : {}),
                          fontFamily: 'monospace', fontSize: 22, letterSpacing: '0.4em', textAlign: 'center', marginBottom: 8,
                        }}
                      />
                      {donorAuth.codeError && <p style={{ ...FIELD_ERROR, margin: '0 0 12px' }}>{donorAuth.codeError}</p>}
                      <PrimaryButton onClick={handleVerifySignInCode} disabled={donorAuth.codeInput.length !== 6 || donorAuth.verifying}>
                        {donorAuth.verifying ? 'Checking…' : 'Verify code →'}
                      </PrimaryButton>
                      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 8 }}>
                        <button type="button" aria-disabled={donorAuth.sendingCode ? 'true' : undefined}
                          onClick={() => { if (!donorAuth.sendingCode) handleResend(donorAuth.email, { shouldCreateUser: false }); }}
                          style={{ ...TEXT_BTN, cursor: donorAuth.sendingCode ? 'default' : 'pointer', color: donorAuth.sendingCode ? INK.muted : INK.subtle }}>
                          {donorAuth.sendingCode ? 'Sending…' : justResent ? 'Code sent' : 'Resend code'}
                        </button>
                        <button type="button" onClick={donorAuth.resetToEmail} style={TEXT_BTN}>Change email</button>
                      </div>
                      {donorAuth.sendError && <p style={{ ...FIELD_ERROR, margin: '8px 0 0', textAlign: 'center' }}>{donorAuth.sendError}</p>}
                    </form>
                  ) : (
                    <form onSubmit={handleSendSignInCode} style={{ marginBottom: 16 }}>
                      <label htmlFor="pc-signin-email" style={CAPS_LABEL}>
                        Your email
                      </label>
                      <input
                        id="pc-signin-email"
                        type="email"
                        autoComplete="email"
                        value={signInEmail}
                        onChange={e => { setSignInEmail(e.target.value); setSignInEmailError(null); }}
                        placeholder="you@example.com"
                        data-testid="web-signin-email"
                        style={{ ...INPUT, ...(signInEmailError || donorAuth.sendError ? INPUT_ERROR : {}), marginBottom: 8 }}
                      />
                      {signInEmailError && <p style={FIELD_ERROR}>{signInEmailError}</p>}
                      {donorAuth.sendError && <p data-testid="web-signin-error" style={FIELD_ERROR}>{donorAuth.sendError}</p>}
                      <PrimaryButton onClick={handleSendSignInCode} disabled={!signInEmail.trim() || donorAuth.sendingCode}>
                        {donorAuth.sendingCode ? 'Sending…' : 'Email me a code →'}
                      </PrimaryButton>
                    </form>
                  )}

                  {/* Same SSO rule as the phone screens: web always, native
                      only when the shell can run the in-app OAuth flow (see
                      nativeSSOAvailable). WebOnboarding only ever renders on
                      desktop in practice - gated anyway so this screen cannot
                      drift from the phone screens' rule. */}
                  {(!isNative() || nativeSSOAvailable()) && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0 16px' }}>
                        <span style={RULE} />
                        <span style={RULE_LABEL}>or</span>
                        <span style={RULE} />
                      </div>
                      <SsoButtons onPress={handleSignInSSO} chosen={ssoChosen} errors={donorAuth.oauthErrors} />
                    </>
                  )}
                  <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.6, color: INK.subtle, textAlign: 'center' }}>
                    No passwords here  -  we&apos;ll email you a one-time code, or use Apple or Google.
                  </p>
                  {onAdminSignIn && (
                    <button
                      type="button"
                      onClick={onAdminSignIn}
                      data-testid="web-signin-admin"
                      style={{ ...TEXT_BTN, width: '100%', marginTop: 12, fontWeight: 500 }}
                    >
                      Nonprofit admin? <span style={{ fontWeight: 700, textDecoration: 'underline', color: NAVY, marginLeft: 4 }}>Sign in with your work email</span>
                    </button>
                  )}
                  {/* Demo-only shortcut so prospects can see the admin side
                      without creating an org - demo surfaces only. */}
                  {showDemo && !WT_WEB && (
                    <button
                      type="button"
                      onClick={previewAdminDashboard}
                      data-testid="web-signin-demo-admin"
                      style={{ ...TEXT_BTN, width: '100%', fontSize: 14, fontWeight: 500 }}
                    >
                      Demo: preview the BGCA admin dashboard →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setStep('join'); donorAuth.resetToEmail(); }}
                    data-testid="web-signin-back"
                    style={{ ...TEXT_BTN, width: '100%', marginTop: 4 }}
                  >
                    ← Back
                  </button>
                </>
              )}

              {step === 'account' && (
                <>
                  {/* ── FOR NONPROFITS (first, same as the phone gate) ──
                      A nonprofit admin who follows an org join link on a laptop
                      lands in THIS donor wizard (App.jsx routes ?org=CODE by
                      viewport width alone), and the desktop wizard had no way out:
                      the phone gate's OrgGateScreen leads with "For Nonprofits /
                      Create your nonprofit page" above the donor path, and this
                      had nothing. Same order, same words, web chrome. */}
                  <NonprofitCta onSignup={() => goToOnboardingStep('nonprofit-signup')} />
                  <PanelTitle title="Create your account" sub="Sign up in seconds. No payment required yet." />
                  <label htmlFor="pc-account-state" style={CAPS_LABEL}>
                    Your state
                  </label>
                  <select
                    id="pc-account-state"
                    value={selectedState}
                    onChange={e => setSelectedState(e.target.value)}
                    data-testid="web-account-state"
                    style={{ ...INPUT, marginBottom: 16, appearance: 'none', color: selectedState ? INK.primary : INK.subtle }}
                  >
                    <option value="">Select your state…</option>
                    {US_STATES.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </select>

                  {isCA && (
                    <div role="status" style={{ background: 'var(--warning-50)', border: '1px solid var(--gold)', borderRadius: RADIUS.sm, padding: '12px 16px', fontSize: 15, color: 'var(--warning)', marginBottom: 16 }}>
                      PocketCache isn&apos;t available in California yet  -  we&apos;re working on it. Ask {npShort} for updates.
                    </div>
                  )}

                  {/* Signed-in users never see the forms below again: the
                      auto-advance effect adopts a live session and moves to
                      the card step, so there is no "Continue as {email}"
                      button any more (item 4). The placeholder keeps the SSO
                      buttons from flashing while the session check runs. */}
                  {donorAuth.checkingSession || autoAdvanced ? (
                    <div data-testid="web-account-session-check" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '28px 0', color: INK.subtle, fontSize: 15 }}>
                      One moment…
                    </div>
                  ) : donorAuth.stage === 'code' ? (
                    <form onSubmit={handleVerifyCode}>
                      <p style={{ margin: '0 0 12px', fontSize: 15, color: INK.secondary }}>
                        We sent a 6-digit code to <strong style={{ color: INK.primary }}>{donorAuth.email}</strong>.
                      </p>
                      <input
                        type="text" inputMode="numeric" maxLength={6} value={donorAuth.codeInput}
                        aria-label="6-digit code"
                        onChange={e => donorAuth.setCodeInput(e.target.value.replace(/\D/g, ''))}
                        style={{
                          ...INPUT, ...(donorAuth.codeError ? INPUT_ERROR : {}),
                          fontFamily: 'monospace', fontSize: 22, letterSpacing: '0.4em', textAlign: 'center', marginBottom: 8,
                        }}
                      />
                      {donorAuth.codeError && <p style={{ ...FIELD_ERROR, margin: '0 0 12px' }}>{donorAuth.codeError}</p>}
                      <PrimaryButton onClick={handleVerifyCode} disabled={donorAuth.codeInput.length !== 6 || donorAuth.verifying}>
                        {donorAuth.verifying ? 'Checking…' : 'Verify code →'}
                      </PrimaryButton>
                      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 8 }}>
                        <button type="button" aria-disabled={donorAuth.sendingCode ? 'true' : undefined}
                          onClick={() => { if (!donorAuth.sendingCode) handleResend(donorAuth.email); }}
                          style={{ ...TEXT_BTN, cursor: donorAuth.sendingCode ? 'default' : 'pointer', color: donorAuth.sendingCode ? INK.muted : INK.subtle }}>
                          {donorAuth.sendingCode ? 'Sending…' : justResent ? 'Code sent' : 'Resend code'}
                        </button>
                        <button type="button" onClick={donorAuth.resetToEmail} style={TEXT_BTN}>Change email</button>
                      </div>
                      {donorAuth.sendError && <p style={{ ...FIELD_ERROR, margin: '8px 0 0', textAlign: 'center' }}>{donorAuth.sendError}</p>}
                    </form>
                  ) : (
                    <>
                      {/* "What should we call you?" (item 7c) - greetings use
                          THIS, never the email local part. Optional: an SSO
                          sign-up can bring its own name, and skipping it just
                          means the friendly one-time dashboard prompt asks
                          later. */}
                      <div style={{ marginBottom: 16 }}>
                        <label htmlFor="pc-display-name" style={CAPS_LABEL}>
                          What should we call you?
                        </label>
                        <input
                          id="pc-display-name"
                          type="text"
                          autoComplete="given-name"
                          value={displayName}
                          maxLength={60}
                          onChange={e => setDisplayName(e.target.value)}
                          placeholder="Your first name (optional)"
                          data-testid="web-account-name"
                          style={INPUT}
                        />
                      </div>
                      <form onSubmit={handleSendCode} style={{ marginBottom: 16 }}>
                        <label htmlFor="pc-account-email" style={CAPS_LABEL}>
                          Your email
                        </label>
                        <input
                          id="pc-account-email"
                          type="email"
                          autoComplete="email"
                          value={emailInput}
                          onChange={e => { setEmailInput(e.target.value); setEmailInputError(null); }}
                          placeholder="you@example.com"
                          data-testid="web-account-email"
                          style={{ ...INPUT, ...(emailInputError || donorAuth.sendError ? INPUT_ERROR : {}), marginBottom: 8 }}
                        />
                        {emailInputError && <p style={FIELD_ERROR}>{emailInputError}</p>}
                        {donorAuth.sendError && <p style={FIELD_ERROR}>{donorAuth.sendError}</p>}

                        {/* Consents sit between the fields and the CTA - the
                            same order as the phone's signup form (fields,
                            then consents, then the button). Both boxes stay
                            REQUIRED (owner decision). */}
                        <div style={{ display: 'grid', gap: 12, margin: '12px 0 16px' }}>
                          <Checkbox checked={agreedTerms} onChange={setAgreedTerms}>
                            I am at least 18 years old and agree to the{' '}
                            <a href="/legal/terms/" target="_blank" rel="noopener" style={{ color: NAVY, fontWeight: 600 }}>Terms of Service</a> and{' '}
                            <a href="/legal/privacy/" target="_blank" rel="noopener" style={{ color: NAVY, fontWeight: 600 }}>Privacy Policy</a>.
                          </Checkbox>
                          <Checkbox checked={commsOptin} onChange={setCommsOptin}>
                            {/* Tokenized to the joined nonprofit's FULL name (item
                                9a) - never a hardcoded org, graceful fallback
                                before one is bound. */}
                            PocketCache and {org?.name ?? 'your chosen nonprofit partner'} may contact me with account and giving updates  -  details in our{' '}
                            <a href="/legal/terms/#communications" target="_blank" rel="noopener" style={{ color: NAVY, fontWeight: 600 }}>Terms</a>.
                          </Checkbox>
                        </div>
                        {/* Disabled until the state + BOTH consent boxes above
                            are complete (item 4) - the hint below says which
                            part is still missing. A tap while disabled still
                            surfaces that hint (the Button forwards it). */}
                        <PrimaryButton onClick={handleSendCode} disabled={!canContinue || donorAuth.sendingCode}
                          onDisabledPress={() => setGateHintNudge(n => n + 1)} data-testid="web-account-send-code">
                          {donorAuth.sendingCode ? 'Sending…' : 'Email me a code →'}
                        </PrimaryButton>
                        {!canContinue && !isCA && (
                          <p style={{ margin: '8px 0 0', fontSize: 13, color: gateHintNudge ? 'var(--warning)' : INK.subtle, textAlign: 'center' }} data-testid="web-account-gate-hint" aria-live="polite">
                            {selectedState === ''
                              ? 'Select your state above to continue'
                              : 'Check both boxes above to continue'}
                          </p>
                        )}
                      </form>

                      {/* Same SSO rule as Onboarding.jsx's SignUpScreen: web
                          always, native only when the shell can run the in-app
                          OAuth flow (see nativeSSOAvailable). WebOnboarding only
                          ever renders on desktop in practice - gated anyway so
                          this screen cannot drift from the phone screens' rule. */}
                      {(!isNative() || nativeSSOAvailable()) && (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0 16px' }}>
                            <span style={RULE} />
                            <span style={RULE_LABEL}>or</span>
                            <span style={RULE} />
                          </div>

                          <div style={{ pointerEvents: chosen ? 'none' : 'auto' }}>
                            <SsoButtons onPress={handleSSO} chosen={chosen} disabled={!canContinue} errors={donorAuth.oauthErrors} />
                          </div>
                        </>
                      )}
                      <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.6, color: INK.subtle, textAlign: 'center' }}>
                        {isNative() && !nativeSSOAvailable()
                          ? `Sign in with your email  -  we'll send you a 6-digit code, no password needed. Tax receipts from ${npShort} go to your sign-in email.`
                          : `No passwords here  -  we'll email you a one-time code, or use Apple or Google. Tax receipts from ${npShort} go to your sign-in email.`}
                      </p>
                      {/* The sign-in door the join step has, for the donor an
                          org link dropped straight onto this step (the
                          micro-site's "Open your giving dashboard", a re-used
                          QR on a new device). Same placement as the join step:
                          below the form, behind the same divider. */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
                        <span style={RULE} />
                        <span style={RULE_LABEL}>Been here before?</span>
                        <span style={RULE} />
                      </div>
                      <Button variant="secondary" surface="web" onClick={() => setStep('signin')} data-testid="web-account-signin">
                        Already have an account? Sign in
                      </Button>
                    </>
                  )}
                </>
              )}

              {step === 'card' && (
                <>
                  <PanelTitle title="Which card should we track?" sub={`Every purchase on this card rounds up  -  the change goes straight to ${npShort}. This card is never charged, we only watch it.`} />
                  {connected ? (
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', ...DONE_WASH, padding: 16, marginBottom: 16 }}>
                      <CheckCircle size={22} color="var(--teal-ui)" aria-hidden />
                      <div>
                        <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: INK.primary }}>{connected.name} connected</p>
                        <p style={{ margin: 0, fontSize: 14, color: TEAL_INK }}>Card ending ····{connected.last4}  -  we&apos;ll track purchases and tally round-ups as they happen.</p>
                      </div>
                    </div>
                  ) : manualEntry ? (
                    <div style={{ ...GROUP, marginBottom: 12 }}>
                      <p style={{ ...CAPS_LABEL, marginBottom: 12 }}>
                        Enter your card manually
                      </p>
                      <ManualCardForm
                        variant="web"
                        onCancel={() => setManualEntry(false)}
                        onConnect={card => { setConnected(card); setManualEntry(false); }}
                      />
                    </div>
                  ) : (
                    <div style={{ marginBottom: 12 }}>
                      <PlaidBankConnect variant="web" onConnected={card => setConnected(card)} />
                      {/* Manual entry - the same simulated tracking-card form
                          the app has (item 10a). Demo surfaces only: nothing
                          is encrypted or sent anywhere, only the last 4 digits
                          are kept, so a real donor never sees it. */}
                      {showDemo && !WT_WEB && (
                        <button
                          type="button"
                          onClick={() => setManualEntry(true)}
                          data-testid="web-manual-card-entry"
                          style={{
                            width: '100%', marginTop: 12, minHeight: 52, padding: '12px 16px', borderRadius: RADIUS.md, cursor: 'pointer',
                            border: '2px dashed var(--line)', background: '#fff', textAlign: 'left', fontFamily: 'inherit',
                            display: 'flex', alignItems: 'center', gap: 12,
                          }}
                        >
                          <CreditCard size={18} color={TEAL_INK} aria-hidden />
                          <span>
                            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: INK.primary }}>Enter your card manually</span>
                            <span style={{ display: 'block', fontSize: 13, color: INK.subtle }}>Demo only - type a card number (we keep just the last 4)</span>
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                  <p style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, lineHeight: 1.55, color: INK.subtle, margin: '0 0 16px' }}>
                    <Lock size={14} aria-hidden style={{ flexShrink: 0, marginTop: 3 }} /> <span>Read-only access via Plaid · Never charged · Your credentials are never stored by PocketCache</span>
                  </p>
                  <PrimaryButton disabled={!connected} onClick={() => setStep('payment')} data-testid="web-card-continue">
                    {connected ? 'Continue →' : 'Select a card to continue'}
                  </PrimaryButton>
                </>
              )}

              {step === 'payment' && (
                <>
                  <PanelTitle title="How should we collect your round-ups?" sub="Once a month, your round-ups total into one clean charge  -  to the method you pick here." />
                  {confirmError && (
                    <p data-testid="web-confirm-error" style={ERROR_CALLOUT}>
                      {confirmError}
                    </p>
                  )}
                  {/* Apple Pay on the WEB (item 1): the black pill and its
                      divider render only where Safari's ApplePaySession could
                      really exist, and open the web-styled confirmation dialog
                      - never the phone's side-button sheet. Elsewhere there is
                      no greyed-out pill; one line under the list says where
                      Apple Pay would appear. */}
                  {applePayOk && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowApplePay(true)}
                        data-testid="web-apple-pay-pill"
                        className="pc-btn"
                        style={{
                          width: '100%', minHeight: 52, padding: '0 20px', borderRadius: RADIUS.pill, border: 'none', cursor: 'pointer',
                          background: '#000', color: '#fff', fontWeight: 700, fontSize: 16, fontFamily: 'inherit',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 8,
                        }}
                      >
                        <AppleLogo size={16} color="#fff" /> Pay
                      </button>
                      <p data-testid="web-apple-pay-note" style={{ margin: '0 0 16px', fontSize: 13, color: INK.subtle, textAlign: 'center' }}>
                        Fastest in Safari on your Apple devices
                      </p>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 16px' }}>
                        <span style={RULE} />
                        <span style={RULE_LABEL}>or choose another way to pay</span>
                        <span style={RULE} />
                      </div>
                    </>
                  )}
                  <div role="radiogroup" aria-label="Payment method" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
                    {paymentOptions.map(opt => {
                      const selected = paymentSel === opt.id;
                      return (
                      <button key={opt.id} type="button" role="radio" aria-checked={selected} data-testid={`web-pay-option-${opt.id}`} onClick={() => {
                        // Apple Pay goes through the web confirmation dialog,
                        // whether picked here or via the pill button above.
                        if (opt.id === 'apple_pay') { setShowApplePay(true); return; }
                        setPaymentSel(opt.id);
                        // Picking the card option opens the real Stripe form.
                        if (opt.id === 'card') { if (!cardInfo) setCardEntry(true); }
                        else { setCardEntry(false); }
                      }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 12, padding: 16, minHeight: 52, borderRadius: RADIUS.md,
                          cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
                          // Always 2px so the row does not shift when picked.
                          border: `2px solid ${selected ? 'var(--teal-ui)' : 'var(--line)'}`,
                          background: selected ? 'var(--teal-50)' : '#fff',
                          transition: 'border-color 120ms ease, background-color 120ms ease',
                        }}>
                        <PayIcon id={opt.id} color={brand !== DEFAULT_BRAND ? (brand.primary ?? NAVY) : NAVY} />
                        <span style={{ flex: 1 }}>
                          <span style={{ display: 'block', fontWeight: 700, fontSize: 15, color: INK.primary }}>{opt.label}</span>
                          <span style={{ display: 'block', fontSize: 13, color: INK.subtle }}>{opt.sub}</span>
                        </span>
                        <span aria-hidden style={{
                          width: 20, height: 20, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                          border: `2px solid ${selected ? 'var(--teal-ui)' : 'var(--muted)'}`, background: selected ? 'var(--teal-ui)' : 'transparent',
                        }}>
                          {selected && <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#fff' }} />}
                        </span>
                      </button>
                      );
                    })}
                  </div>
                  {!applePayOk && (
                    <p data-testid="web-apple-pay-note" style={{ margin: '-4px 0 16px', fontSize: 13, color: INK.subtle, textAlign: 'center' }}>
                      Apple Pay appears here in Safari on Apple devices.
                    </p>
                  )}
                  {/* Bank account requires an authorized SOURCE (item 2):
                      the linked tracking bank via an explicit confirm - only
                      when it is a real Plaid depository account, never a
                      typed-in or practice card - or a fresh Plaid connect
                      framed as payment authorization. Demo surfaces only
                      (see paymentOptions). */}
                  {paymentSel === 'ach' && showDemo && (
                    <div style={GROUP}>
                      <p style={{ ...CAPS_LABEL, marginBottom: 12 }}>
                        Bank account to charge
                      </p>
                      <BankPaymentAuth
                        variant="web"
                        linkedBank={isDebitableBank(connected) ? connected : null}
                        authorized={achSource}
                        onAuthorized={src => setAchSource(src)}
                        onClear={() => setAchSource(null)}
                      />
                    </div>
                  )}
                  {/* Real card capture  -  the same Stripe Elements form the app
                      uses (Onboarding.jsx CardEntryScreen). Web used to collect
                      nothing at all here and store last4: null. */}
                  {paymentSel === 'card' && (cardEntry || !cardInfo) && (
                    <div style={GROUP}>
                      <p style={{ ...CAPS_LABEL, marginBottom: 4 }}>
                        Payment card
                      </p>
                      <p style={{ margin: '0 0 12px', fontSize: 14, color: INK.secondary, lineHeight: 1.55 }}>
                        This is the card {npShort} charges once a month for your round-ups. Stripe handles it - PocketCache never sees the number.
                      </p>
                      <StripeCardForm
                        variant="web"
                        submitLabel="Save card →"
                        onSuccess={card => { setCardInfo(card); setCardEntry(false); }}
                      />
                    </div>
                  )}
                  {paymentSel === 'card' && cardInfo && !cardEntry && (
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', ...DONE_WASH, padding: 16, marginBottom: 16 }}>
                      <CheckCircle size={20} color="var(--teal-ui)" aria-hidden />
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0, fontWeight: 700, fontSize: 15, color: INK.primary }}>{cardInfo.brand} ····{cardInfo.last4} saved</p>
                        <p style={{ margin: 0, fontSize: 14, color: TEAL_INK }}>Your monthly round-up charge comes from this card.</p>
                      </div>
                      <Button variant="secondary" surface="web" size="md" fullWidth={false}
                        onClick={() => { setCardInfo(null); setCardEntry(true); }}
                        style={{ fontSize: 14, color: TEAL_INK, borderColor: '#99f6e4' }}
                      >Change</Button>
                    </div>
                  )}
                  <p style={{ fontSize: 14, color: INK.subtle, margin: '0 0 16px', textAlign: 'center' }}>
                    Change this anytime in Settings. Payments are processed by Stripe  -  not us.
                  </p>
                  {/* Quiet monthly-max opt-in  -  deliberately understated */}
                  <div style={GROUP}>
                    <CapControl subtle value={monthlyCap} onChange={setMonthlyCap} />
                  </div>
                  <PrimaryButton disabled={!paymentSel || !cardReady || !achReady} onClick={() => setStep('review')} data-testid="web-payment-continue">
                    {!paymentSel ? 'Choose a payment method' : !cardReady ? 'Add your card to continue' : !achReady ? 'Authorize a bank account to continue' : 'Continue →'}
                  </PrimaryButton>
                  {/* Web-styled confirmation - the phone's side-button sheet
                      (ApplePaySheet) never renders on this surface (item 1). */}
                  <WebApplePayConfirm
                    show={showApplePay}
                    payee={npShort}
                    contextLine="Charged once a month for your round-ups  -  set up now, nothing charges today."
                    onCancel={() => setShowApplePay(false)}
                    onSuccess={() => { setPaymentSel('apple_pay'); setCardEntry(false); setShowApplePay(false); }}
                  />
                </>
              )}

              {step === 'review' && (
                <>
                  <PanelTitle title="Review & confirm" sub={`Your round-ups are collected monthly by ${org?.name ?? 'your nonprofit'}.`} />
                  {/* Example card - an ILLUSTRATION, never the donor's own
                      total (item 11). Same framing, sample figure and
                      disclaimer as the app's confirm step. */}
                  {/* The one tinted callout on this step: it is the
                      sample-data disclosure. */}
                  <div style={{ background: '#f0f6ff', border: '1px solid #cce0f5', borderRadius: RADIUS.md, padding: 16, marginBottom: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                      <p style={{ ...CAPS_LABEL, margin: 0 }}>Here is how a month could look</p>
                      <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--warning)', background: 'var(--gold-50)', borderRadius: RADIUS.pill, padding: '2px 8px', flexShrink: 0 }}>Example</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, padding: '4px 0' }}>
                      <span style={{ color: INK.secondary }}>Round-ups in a sample month</span>
                      <span style={{ fontWeight: 700, color: 'var(--green)', fontVariantNumeric: 'tabular-nums' }} data-testid="web-confirm-roundups">${fmtMoney(exampleRoundUps)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, padding: '4px 0', color: INK.secondary }}>
                      <span>App fee  -  $1 × {feeMonths} month{feeMonths !== 1 ? 's' : ''} (not tax-deductible)</span>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>+${fmtMoney(feeMonths)}</span>
                    </div>
                    {feeMonths > 1 && (
                      <p style={{ margin: '4px 0 0', fontSize: 13, color: INK.secondary }}>
                        {feeMonths - 1} month{feeMonths - 1 !== 1 ? 's' : ''} of the $1 fee rolled over from a skipped month, so {feeMonths} land on the {chargeOn} charge.
                      </p>
                    )}
                    {coverProcessing && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, padding: '4px 0', color: INK.secondary }} data-testid="web-confirm-cover">
                        <span>Processing cover (goes to {npShort})</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>+${fmtMoney(processingCover)}</span>
                      </div>
                    )}
                    <div style={{ height: 1, background: 'var(--line)', margin: '8px 0' }} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 15, color: INK.primary }}>One charge from {npShort}</span>
                      <span style={{ fontWeight: 700, fontSize: 22, color: INK.primary, fontVariantNumeric: 'tabular-nums' }} data-testid="web-confirm-total">${fmtMoney(total)}</span>
                    </div>
                    {monthlyCap !== null && monthlyCap !== undefined && (
                      <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--warning)' }} data-testid="web-confirm-cap-note">
                        Your ${monthlyCap}/month cap applies  -  round-ups above it are simply never charged.
                      </p>
                    )}
                    <p style={{ margin: '8px 0 0', fontSize: 13, fontStyle: 'italic', color: INK.subtle }} data-testid="web-confirm-example-note">{EXAMPLE_DISCLAIMER}</p>
                  </div>

                  {/* Writes straight through to the persisted preference (the
                      AppContext setter takes a value, not an updater), so what
                      the donor leaves checked here is what every later charge
                      on BOTH surfaces bills. Settings carries the same standing
                      control if they change their mind. A real button with
                      role=checkbox, so Tab reaches it and Space flips it. */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={coverProcessing}
                    onClick={() => setCoverProcessing(!coverProcessing)}
                    data-testid="web-confirm-cover-toggle"
                    style={{
                      width: '100%', display: 'flex', gap: 12, padding: 16, borderRadius: RADIUS.md, cursor: 'pointer', marginBottom: 16, textAlign: 'left', fontFamily: 'inherit',
                      border: `2px solid ${coverProcessing ? 'var(--teal-ui)' : 'var(--line)'}`, background: '#fff',
                      transition: 'border-color 120ms ease',
                    }}>
                    <span aria-hidden style={{
                      width: 20, height: 20, borderRadius: RADIUS.xs, flexShrink: 0, marginTop: 2, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      border: `2px solid ${coverProcessing ? 'var(--teal-ui)' : 'var(--muted)'}`, background: coverProcessing ? 'var(--teal-ui)' : '#fff',
                      transition: 'background-color 120ms ease, border-color 120ms ease',
                    }}>
                      {coverProcessing && <Check size={13} strokeWidth={3} color="#fff" />}
                    </span>
                    <span>
                      <span style={{ display: 'block', fontWeight: 600, fontSize: 15, lineHeight: 1.45, color: INK.primary }}>
                        Cover {npShort}&apos;s card-processing costs too, so 100% of my round-ups reach them.
                      </span>
                      <span style={{ display: 'block', fontSize: 14, lineHeight: 1.5, color: INK.secondary, marginTop: 4 }}>
                        {coverProcessing
                          ? `The ~$${fmtMoney(processingCover)} in the example goes directly to ${npShort}  -  PocketCache never touches it. It counts as part of your donation and scales with your actual round-ups.`
                          : `${npShort} receives your round-ups minus standard card-processing costs, like any donation.`}
                      </span>
                    </span>
                  </button>

                  <p style={{ fontSize: 14, lineHeight: 1.6, color: INK.subtle, margin: '0 0 16px' }}>
                    Once a month, {org?.name ?? 'your nonprofit'} bundles your round-ups into one charge  -  you&apos;ll see
                    &ldquo;{npShort}&rdquo; on your statement, not PocketCache, and they send your tax receipt.{' '}
                    {ROLL_FORWARD_NOTE}{' '}
                    Tracking starts now; your round-ups total through the last day of the month, we email your{' '}
                    <strong style={{ color: INK.secondary }}>exact amount on the 1st</strong>, and the{' '}
                    <strong style={{ color: INK.secondary }}>charge runs on the 11th</strong>  -  a full 10 days to review it, and nothing before today ever counts.
                  </p>

                  {confirmError && (
                    <p data-testid="web-confirm-error" style={{ ...ERROR_CALLOUT, margin: '0 0 12px' }}>
                      {confirmError}
                    </p>
                  )}
                  <PrimaryButton onClick={handleConfirm} data-testid="web-confirm-start">Start Giving to {npShort}</PrimaryButton>
                  <p style={{ margin: '12px 0 0', fontSize: 13, color: INK.subtle, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <CoinMark size={13} /> Powered by PocketCache, LLC. Cancel anytime in Settings.
                  </p>
                </>
              )}
            </motion.section>
          </AnimatePresence>
        </div>
      </main>

      <footer style={{ padding: '0 24px 20px', textAlign: 'center' }}>
        <p style={{ color: INK.subtle, fontSize: 14, margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <CoinMark size={14} />
          Powered by PocketCache ·{' '}
          <a href="/legal/terms/" target="_blank" rel="noopener" style={{ color: INK.secondary, display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 4px' }}>Terms</a>{' '}
          <a href="/legal/privacy/" target="_blank" rel="noopener" style={{ color: INK.secondary, display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 4px' }}>Privacy</a>
        </p>
      </footer>
    </div>
    </div>
  );
}
