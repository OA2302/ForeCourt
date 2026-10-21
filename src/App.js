import { useState, useEffect, useCallback } from 'react';
import { brand, applyBrand } from './lib/brand';
import { applyPricing } from './lib/planPricing';
import { useRoute, navigate, Link } from './lib/router';
import { applySite, needsSite, site, hostSlug, onMainDomain, storeUrl, mainHref } from './lib/site';
import { loadSession, signOut, platformBrand } from './backend';
import { ToastHost, Loading, Empty } from './components/Ui';
import ErrorBoundary from './components/ErrorBoundary';
import Landing from './marketing/Landing';
import SignupModal from './marketing/SignupModal';
import Storefront from './storefront/Storefront';
import Dashboard from './dashboard/Dashboard';
import Platform from './platform/Platform';
import AuthCallback from './marketing/AuthCallback';
import PayReturn from './marketing/PayReturn';
import AccountPage from './customer/AccountPage';
import Legal from './marketing/Legal';
import { getAdminTenant, setAdminTenant, getManagerTenant, setManagerTenant } from './platform/adminTenant';
import ManagerPicker from './dashboard/ManagerPicker';
import ManagerJoin from './marketing/ManagerJoin';

import './styles/tokens.css';
import './styles/marketing.css';
import './styles/storefront.css';
import './styles/dashboard.css';

export default function App() {
  const route = useRoute();
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [opening, setOpening] = useState(false);
  // A first visit straight to a storefront's subdomain can't be routed until
  // the platform's domain is known; every other visit routes at once.
  const [placed, setPlaced] = useState(() => !needsSite());

  const [, bumpBrand] = useState(0);

  const refresh = useCallback(async () => {
    setSession(await loadSession());
    setReady(true);
  }, []);

  // The platform's name is rendered from a copy kept in this browser, so the
  // first paint never flickers. This fetches the real one and re-renders only
  // if it has actually changed — which, for almost every visit, it has not.
  useEffect(() => {
    platformBrand()
      .then((s) => {
        const moved = applyBrand(s.name);
        // Prices ride on the same call; either changing is worth one re-render.
        const priced = applyPricing({ prices: s.prices, currency: s.currency, yearlyMonths: s.yearlyMonths });
        // So does where storefronts live, which the router reads.
        const sited = applySite({ domain: s.domain, subdomains: s.subdomains });
        setPlaced(true);
        if (moved || priced || sited) bumpBrand((n) => n + 1);
      })
      .catch(() => { setPlaced(true); /* what we already have is good enough */ });
  }, []);

  // A number input scrolled over while focused silently changes its value —
  // a long-standing browser quirk, not a feature. Blurring it the moment a
  // wheel event reaches it means scrolling the page never edits a field
  // someone did not mean to touch; typing is unaffected.
  useEffect(() => {
    const onWheel = (e) => {
      if (document.activeElement?.type === 'number') document.activeElement.blur();
    };
    document.addEventListener('wheel', onWheel, { passive: true });
    return () => document.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // The console moving storefronts to subdomains changes every storefront link.
  useEffect(() => {
    const h = () => bumpBrand((n) => n + 1);
    window.addEventListener('forecourt:site', h);
    return () => window.removeEventListener('forecourt:site', h);
  }, []);

  // Sign-in and signup happen deep in the tree; they announce themselves here.
  useEffect(() => {
    const h = () => refresh();
    window.addEventListener('forecourt:session', h);
    return () => window.removeEventListener('forecourt:session', h);
  }, [refresh]);

  if (!ready || !placed) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label={`Starting ${brand()}…`} /></div>;
  }

  // With storefronts on subdomains, an old /d/ link on the platform's own
  // domain forwards to the storefront's new address. And the dashboard and
  // console stay on the platform's domain, where their sign-in lives.
  // (Previews and local copies are left alone, so they stay testable.)
  if (route.name === 'store' && site().subdomains && onMainDomain()) {
    window.location.replace(storeUrl(route.slug, route.car) + window.location.search);
    return <Centered><Loading label="One moment…" /></Centered>;
  }
  if (hostSlug() && (route.name === 'dashboard' || route.name === 'platform')) {
    window.location.replace(mainHref(window.location.pathname + window.location.search));
    return <Centered><Loading label="One moment…" /></Centered>;
  }

  const dashboard = () => {
    // A shopper who lands on the dealer dashboard wants their own orders.
    // They can still open a storefront from there if they turn out to be a dealer.
    if (session?.role === 'customer') return <Redirect to="/account" />;

    // Platform staff can stand in any tenant's dashboard — RLS lets them, and
    // the console is where they choose which one.
    if (session?.role === 'platform') {
      const tenant = getAdminTenant();
      if (!tenant) {
        return (
          <Centered>
            <Empty
              icon="🏢"
              title="Pick a dealership first"
              message="Open a tenant from the platform console and you will land in their dashboard."
              action={<button className="btn btn-primary" onClick={() => navigate('/platform')}>Platform console</button>}
            />
          </Centered>
        );
      }
      return (
        <Dashboard
          session={{ ...session, role: 'dealer', dealershipId: tenant, admin: true }}
          tab={route.tab}
          openId={route.id}
          onSignOut={() => { setAdminTenant(null); refresh(); }}
        />
      );
    }

    // An account manager opens the dealership they look after, picking one
    // first if there are several. What they may do there is decided in the
    // database, by manages(); this only chooses which dashboard to draw.
    if (session?.role === 'manager') {
      const list = session.manages || [];
      if (!list.length) return <Redirect to="/manage" />;
      const chosen = list.find((d) => d.id === getManagerTenant()) || (list.length === 1 ? list[0] : null);
      if (!chosen) {
        return (
          <ManagerPicker
            session={session}
            onPick={(id) => { setManagerTenant(id); bumpBrand((n) => n + 1); }}
            onSignOut={async () => { setManagerTenant(null); await signOut(); refresh(); navigate('/'); }}
          />
        );
      }
      return (
        <Dashboard
          session={{ ...session, role: 'dealer', dealershipId: chosen.id, manager: true }}
          tab={route.tab}
          openId={route.id}
          onSwitch={list.length > 1 ? () => { setManagerTenant(null); bumpBrand((n) => n + 1); } : null}
          onSignOut={() => { setManagerTenant(null); setSession(null); }}
        />
      );
    }

    // Signed in, but the storefront was never finished — offer to open it now.
    if (session?.role === 'none') {
      return (
        <Centered>
          <Empty
            icon="🏁"
            title="You have an account, not a storefront yet"
            message="Open one and you will land straight in the dashboard."
            action={
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={() => setOpening(true)}>Open my storefront</button>
                <button className="btn btn-ghost" onClick={async () => { await signOut(); refresh(); navigate('/'); }}>Sign out</button>
              </div>
            }
          />
        </Centered>
      );
    }

    if (!session || session.role !== 'dealer') return <SignedOut want="dealership dashboard" />;
    return <Dashboard session={session} tab={route.tab} openId={route.id} onSignOut={() => setSession(null)} />;
  };

  const page = () => {
    switch (route.name) {
      case 'store':
        return <Storefront slug={route.slug} car={route.car} session={session} onSession={refresh} />;

      // Emailed links and provider redirects land outside the signed-in shell.
      case 'auth':
        return <AuthCallback />;

      case 'pay':
        return <PayReturn />;

      case 'manage':
        return <ManagerJoin session={session?.userId ? session : null} onSession={refresh} />;

      case 'legal':
        return <Legal doc={route.doc} />;

      case 'account':
        return (
          <AccountPage
            session={session?.userId ? session : null}
            tab={route.tab}
            onSignOut={() => setSession(null)}
          />
        );

      case 'dashboard':
        return dashboard();

      case 'platform':
        if (!session || session.role !== 'platform') return <SignedOut want="platform console" />;
        return <Platform session={session} onSignOut={() => setSession(null)} />;

      case 'marketing':
        return <Landing anchor={route.anchor} session={session} />;

      default:
        return (
          <Centered>
            <Empty
              icon="🧭"
              title="Nothing at this address"
              message={`We could not find ${route.path}.`}
              action={<Link to="/" className="btn btn-primary">Back to {brand()}</Link>}
            />
          </Centered>
        );
    }
  };

  return (
    <ErrorBoundary>
      {page()}
      {opening && <SignupModal session={session} onClose={() => setOpening(false)} />}
      <ToastHost />
    </ErrorBoundary>
  );
}

const Centered = ({ children }) => (
  <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>{children}</div>
);

/** Navigates on mount — calling navigate() mid-render would fight React. */
function Redirect({ to }) {
  useEffect(() => { navigate(to, { replace: true }); }, [to]);
  return <Centered><Loading label="One moment…" /></Centered>;
}

function SignedOut({ want }) {
  return (
    <Centered>
      <Empty
        icon="🔑"
        title="You need to sign in"
        message={`The ${want} is behind a sign-in. Pick an account from the home page to continue.`}
        action={<button className="btn btn-primary" onClick={() => navigate('/')}>Go to sign in</button>}
      />
    </Centered>
  );
}
