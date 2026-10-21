import { useState, useEffect, useCallback } from 'react';
import { brand } from '../lib/brand';
import { getDealership, listVehicles, listOrders, listBookings, listFeedback, signOut, notify } from '../backend';
import { navigate, Link } from '../lib/router';
import { storeHref } from '../lib/site';
import { Loading, Empty, toast } from '../components/Ui';
import { IChart, ICar, ITag, IKey, IStore, ICard, ILogout, IExternal, IMenu, IClose, IShield, IUsers, IChat, IBank, IBook, IMail } from '../components/Icons';
import Mark from '../components/Mark';
import useBrand from '../storefront/useBrand';
import AccountSettings from '../components/AccountSettings';
import Overview from './Overview';
import Inventory from './Inventory';
import Orders from './Orders';
import StoreSettings from './StoreSettings';
import Billing from './Billing';
import Feedback from './Feedback';
import Payouts from './Payouts';
import AssistantNotes from './AssistantNotes';
import PlanNotice from './PlanNotice';
import HelpPanel from './HelpPanel';
import { planFor } from '../lib/plans';

const TITLES = {
  overview: 'Overview', inventory: 'Inventory', orders: 'Sales orders',
  rentals: 'Rental bookings', storefront: 'Storefront', payouts: 'Getting paid', billing: 'Plan & billing', account: 'Account',
  feedback: 'Feedback', assistant: 'The assistant',
};

// What stays with a dealership's owner: an account manager never sees these.
const OWNER_ONLY = ['payouts', 'billing', 'account'];

export default function Dashboard({ session, tab, openId, onSignOut, onSwitch }) {
  const manager = Boolean(session.manager);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dealership, setDealership] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useBrand(dealership);

  const load = useCallback(async () => {
    const d = await getDealership(session.dealershipId);
    if (!d) { setLoading(false); return; }
    const [v, o, b, f] = await Promise.all([
      listVehicles(d.id), listOrders(d.id), listBookings(d.id),
      // Feedback is a nicety; a missing table (schema not re-run yet) must
      // not take the whole dashboard down with it.
      listFeedback(d.id).catch(() => []),
    ]);
    setDealership(d); setVehicles(v); setOrders(o); setBookings(b); setFeedback(f);
    setLoading(false);

    // The welcome email, sent the first time they reach their own dashboard
    // rather than at signup — a live signup only becomes a real dealership
    // once the address is confirmed, so there is nobody to write to until
    // here. Safe to call every load: the function records that it went and
    // refuses to send a second one.
    if (!session.manager && !session.admin) notify({ type: 'welcome', dealershipId: d.id });
  }, [session.dealershipId, session.manager, session.admin]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    document.title = dealership ? `${TITLES[tab] || 'Dashboard'} · ${dealership.name}` : `${brand()}`;
  }, [tab, dealership]);

  const go = (t) => { navigate(`/dashboard/${t}`); setMenuOpen(false); };

  // Platform staff stand in this dashboard on a tenant's behalf; leaving sends
  // them back to the console rather than signing them out of Forecourt.
  const leave = async () => {
    if (session.admin) { onSignOut(); navigate('/platform'); return; }
    await signOut();
    onSignOut();
    navigate('/');
    toast('Signed out', 'info');
  };

  if (loading) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Loading your dashboard…" /></div>;

  if (!dealership) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <Empty icon="🏚️" title="That dealership is gone"
          message="The account you were signed into no longer exists."
          action={<button className="btn btn-primary" onClick={leave}>Back to {brand()}</button>} />
      </div>
    );
  }

  const pendingOrders = orders.filter((o) => o.status === 'pending').length;
  const pendingRentals = bookings.filter((b) => b.status === 'pending').length;

  const nav = [
    { id: 'overview', label: 'Overview', icon: <IChart /> },
    { id: 'inventory', label: 'Inventory', icon: <ICar />, count: vehicles.length },
    dealership.modes.sale && { id: 'orders', label: 'Sales orders', icon: <ITag />, count: pendingOrders || null },
    dealership.modes.rent && { id: 'rentals', label: 'Rentals', icon: <IKey />, count: pendingRentals || null },
    // Shown on Scale, and still shown afterwards if feedback came in while they were.
    (planFor(dealership).assistant || feedback.length > 0)
      && { id: 'feedback', label: 'Feedback', icon: <IChat />, count: feedback.filter((x) => x.status === 'new').length || null },
    // Teaching it things only makes sense while it is actually answering people.
    planFor(dealership).assistant && { id: 'assistant', label: 'The assistant', icon: <IBook /> },
  ].filter(Boolean);

  const settingsNav = [
    { id: 'storefront', label: 'Storefront', icon: <IStore /> },
    { id: 'payouts', label: 'Getting paid', icon: <IBank /> },
    { id: 'billing', label: 'Plan & billing', icon: <ICard /> },
    { id: 'account', label: 'Account', icon: <IUsers /> },
  ].filter((item) => !(manager && OWNER_ONLY.includes(item.id)));

  const body = {
    overview: <Overview dealership={dealership} vehicles={vehicles} orders={orders} bookings={bookings} onGo={go} />,
    inventory: <Inventory dealership={dealership} vehicles={vehicles} orders={orders} bookings={bookings} reload={load} />,
    orders: <Orders kind="sale" rows={orders} dealership={dealership} reload={load} openId={openId} canMoney={!manager} />,
    rentals: <Orders kind="rent" rows={bookings} dealership={dealership} reload={load} openId={openId} canMoney={!manager} />,
    storefront: <StoreSettings dealership={dealership} reload={load} />,
    payouts: <Payouts dealership={dealership} />,
    billing: <Billing dealership={dealership} vehicles={vehicles} reload={load} />,
    account: <AccountSettings session={session} />,
    feedback: <Feedback rows={feedback} reload={load} />,
    assistant: <AssistantNotes dealership={dealership} />,
  }[tab] || <Empty icon="🧭" title="Nothing here" message="Pick a section from the sidebar." />;
  const shown = manager && OWNER_ONLY.includes(tab)
    ? <Empty icon="🔒" title={`That stays with ${dealership.name}`} message="Bank details, the plan and the team are for the dealership's owner, not its account manager." />
    : body;

  const Item = ({ item }) => (
    <button className={`side-link${tab === item.id ? ' on' : ''}`} onClick={() => go(item.id)}>
      {item.icon}{item.label}
      {item.count ? <span className="side-count">{item.count}</span> : null}
    </button>
  );

  return (
    <div className="dash">
      {/* Its own scrim: .detail-scrim sits at z-index 150, above the sidebar,
          which left the menu blurred and unclickable on a phone. */}
      {menuOpen && <div className="side-scrim" onClick={() => setMenuOpen(false)} />}

      <aside className={`side${menuOpen ? ' open' : ''}`}>
        <div className="side-hd">
          <div className="side-store">
            <Mark dealership={dealership} className="side-mark" />
            <div style={{ minWidth: 0 }}>
              <div className="side-name">{dealership.name}</div>
              <div className="side-plan">{dealership.plan} plan</div>
            </div>
          </div>
        </div>

        <nav className="side-nav">
          <div className="side-sec">Operations</div>
          {nav.map((item) => <Item key={item.id} item={item} />)}
          <div className="side-sec">Settings</div>
          {settingsNav.map((item) => <Item key={item.id} item={item} />)}
        </nav>

        <div className="side-ft">
          <button type="button" className="side-link" onClick={() => setHelpOpen(true)}><IMail />Get help</button>
          <Link to={storeHref(dealership.slug)} className="side-link"><IExternal />View storefront</Link>
          <button className="side-link" onClick={leave}>
            <ILogout />{session.admin ? 'Back to console' : 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="dash-main">
        {manager && (
          <div className="admin-bar">
            <IShield />
            <span>You're looking after <strong>{dealership.name}</strong> as their account manager. Bank details, refunds and the plan stay with the owner.</span>
            {onSwitch && <button className="btn btn-sm" onClick={onSwitch}>Switch dealership</button>}
          </div>
        )}
        {session.admin && (
          <div className="admin-bar">
            <IShield />
            <span>You are in <strong>{dealership.name}</strong> as {brand()} staff. Changes you make are theirs.</span>
            <button className="btn btn-sm" onClick={leave}>Back to console</button>
          </div>
        )}

        <PlanNotice dealership={dealership} onRenew={() => go('billing')} />

        <header className="dash-top">
          <button className="mini side-toggle" onClick={() => setMenuOpen((v) => !v)} aria-label="Toggle menu">
            {menuOpen ? <IClose /> : <IMenu />}
          </button>
          <div className="dash-title">{TITLES[tab] || 'Dashboard'}</div>
          <div style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--muted)' }}>{session.name}</div>
        </header>

        <div className="dash-body">{shown}</div>
      </div>

      {helpOpen && (
        <HelpPanel
          dealership={dealership}
          session={session}
          onClose={() => setHelpOpen(false)}
          onPlans={manager ? null : () => { setHelpOpen(false); go('billing'); }}
        />
      )}
    </div>
  );
}
