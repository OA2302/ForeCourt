import { useState, useEffect, useCallback } from 'react';
import { useRoute, navigate, Link } from './lib/router';
import { loadSession } from './backend';
import { ToastHost, Loading, Empty } from './components/Ui';
import Landing from './marketing/Landing';
import Storefront from './storefront/Storefront';
import Dashboard from './dashboard/Dashboard';
import Platform from './platform/Platform';

import './styles/tokens.css';
import './styles/marketing.css';
import './styles/storefront.css';
import './styles/dashboard.css';

export default function App() {
  const route = useRoute();
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    setSession(await loadSession());
    setReady(true);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // Sign-in and signup happen deep in the tree; they announce themselves here.
  useEffect(() => {
    const h = () => refresh();
    window.addEventListener('forecourt:session', h);
    return () => window.removeEventListener('forecourt:session', h);
  }, [refresh]);

  if (!ready) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Starting Forecourt…" /></div>;
  }

  const page = () => {
    switch (route.name) {
      case 'store':
        return <Storefront slug={route.slug} />;

      case 'dashboard':
        if (!session || session.role !== 'dealer') return <SignedOut want="dealership dashboard" />;
        return <Dashboard session={session} tab={route.tab} onSignOut={() => setSession(null)} />;

      case 'platform':
        if (!session || session.role !== 'platform') return <SignedOut want="platform console" />;
        return <Platform onSignOut={() => setSession(null)} />;

      case 'marketing':
        return <Landing anchor={route.anchor} session={session} />;

      default:
        return (
          <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
            <Empty
              icon="🧭"
              title="Nothing at this address"
              message={`We could not find ${route.path}.`}
              action={<Link to="/" className="btn btn-primary">Back to Forecourt</Link>}
            />
          </div>
        );
    }
  };

  return (
    <>
      {page()}
      <ToastHost />
    </>
  );
}

function SignedOut({ want }) {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Empty
        icon="🔑"
        title="You need to sign in"
        message={`The ${want} is behind a sign-in. Pick an account from the home page to continue.`}
        action={<button className="btn btn-primary" onClick={() => navigate('/')}>Go to sign in</button>}
      />
    </div>
  );
}
