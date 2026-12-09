// src/walkthrough/WebDemoStart.jsx
//
// WEB DEMO only (pocketcache.app/web-demo/). The demo's own start screen: two big cards that open
// the two sign-up flows, two "skip ahead" buttons that open the two dashboards already signed in
// on sample data, and two links to the sign-in pages.
// Rendered by WebDemoShell.jsx. Never exported from index.js. Nothing runs when the file loads.
import { useState } from 'react';
import { useApp } from '../store/AppContext';
import { useNp, DEFAULT_NP_ORG } from '../store/NpContext';
import { findOrgByCode } from '../store/orgStore';
import { buildIdentity } from '../lib/donorAuth';
import PocketCacheWordmark from '../components/PocketCacheWordmark';
import { WT_DONOR, WT_ADMIN_EMAIL, WT_JOIN_CODE } from './sample.js';

export default function WebDemoStart({ onEnter }) {
  const { setSelectedNonprofit, setHasAccount, setAccountStatus, setLastMode, setPage, setAdminRole } = useApp();
  const { setNpOrg, setNpTab } = useNp();
  // Measured once, when the start screen mounts.
  const [narrow] = useState(() => {
    try { return window.innerWidth < 1024; } catch { return false; }
  });

  // Each entry sets the stores and switches the view in the SAME click, so the page mounts already in state.
  const donorSignup = () => onEnter({ donorIntent: 'join' });
  const nonprofitSignup = () => onEnter({ npsignup: true });
  const donorSignIn = () => onEnter({ donorIntent: 'signin' });
  const adminSignIn = () => onEnter({ npsignin: true });
  const donorDashboard = () => {
    setSelectedNonprofit(findOrgByCode(WT_JOIN_CODE));
    setHasAccount(buildIdentity({ email: WT_DONOR.email, name: WT_DONOR.name, provider: 'email' }));
    setAccountStatus('active');
    setLastMode('giving');
    setPage('home');
    onEnter({});
  };
  const nonprofitDashboard = () => {
    setNpOrg({ ...DEFAULT_NP_ORG, adminEmail: WT_ADMIN_EMAIL });
    setAdminRole({ orgId: 'bgca', joinCode: WT_JOIN_CODE }); // role BEFORE page (NpWebShell.jsx:42-45 bounces without it)
    setLastMode('admin');
    setNpTab('overview');
    setPage('np-dashboard');
    onEnter({});
  };

  return (
    <div className="pc-wt-web-start" data-testid="wt-web-start">
      <div className="pc-wt-web-start-col">
        <PocketCacheWordmark size={30} tone="light" />
        <h1 className="pc-wt-web-start-title">Web demo</h1>
        <p className="pc-wt-web-start-lede">
          Click through the computer version of PocketCache. Everything here is sample data - nothing is
          saved, charged or sent.
        </p>

        <div className="pc-wt-web-start-cards">
          <button type="button" className="pc-wt-web-start-card" data-testid="wt-web-start-donor" onClick={donorSignup}>
            <span className="pc-wt-web-start-card-title">Create a donor account</span>
            <span className="pc-wt-web-start-card-sub">Sign up as a donor, then look around the donor dashboard.</span>
          </button>
          <button type="button" className="pc-wt-web-start-card" data-testid="wt-web-start-nonprofit" onClick={nonprofitSignup}>
            <span className="pc-wt-web-start-card-title">Create a nonprofit account</span>
            <span className="pc-wt-web-start-card-sub">Set up a nonprofit page, then look around the admin dashboard.</span>
          </button>
        </div>

        <p className="pc-wt-web-start-label">Skip ahead</p>
        <div className="pc-wt-web-start-row">
          <button type="button" className="pc-wt-web-start-jump" data-testid="wt-web-jump-donor" onClick={donorDashboard}>
            Donor dashboard
          </button>
          <button type="button" className="pc-wt-web-start-jump" data-testid="wt-web-jump-nonprofit" onClick={nonprofitDashboard}>
            Nonprofit dashboard
          </button>
        </div>

        <div className="pc-wt-web-start-row pc-wt-web-start-links">
          <button type="button" className="pc-wt-web-start-link" data-testid="wt-web-start-donor-signin" onClick={donorSignIn}>
            Donor sign-in page
          </button>
          <button type="button" className="pc-wt-web-start-link" data-testid="wt-web-start-admin-signin" onClick={adminSignIn}>
            Nonprofit admin sign-in page
          </button>
        </div>

        <p className="pc-wt-web-start-foot">
          Use &quot;Back to demo start&quot; at the top of any page to come back here. Refreshing the page also starts over.
        </p>
        {narrow && (
          <p className="pc-wt-web-start-foot" data-testid="wt-web-start-narrow">
            Best on a computer with a wide window. On a phone the pages are shown in their computer layout,
            zoomed out; in a small window they keep that layout and scroll sideways.
          </p>
        )}
      </div>
    </div>
  );
}
