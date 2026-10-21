import { useState, useEffect, useCallback } from 'react';
import BrandMark from '../components/BrandMark';
import { brand } from '../lib/brand';
import {
  listDealerships, listVehicles, listOrders, listBookings,
  updateDealership, deleteDealership, signOut, PLANS,
  listPlatformAdmins, grantPlatformAdmin, revokePlatformAdmin, LIVE,
  paymentsMode, setPaymentsProvider, setCommission, setPaymentOptions, listPayments, listAuditLog,
  assistantEnabled, setAssistantEnabled, listRenewals, runRenewalsNow, listVisits,
  videoUploadsEnabled, setVideoUploads, platformMoney, listAccountManagers,
} from '../backend';
import { Link, navigate } from '../lib/router';
import { storeHref } from '../lib/site';
import { Loading, Empty, Confirm, Spinner, toast } from '../components/Ui';
import {
  IStore, ICar, ICard, IChart, ILogout, IExternal, ITrash, ISearch, IUsers, IPlus, IShield, IArrow, ICheck,
  ICal, IGlobe, IChat, IVideo, IBook, IMenu, IClose, IGauge, IClock, IMail,
} from '../components/Icons';
import Mark from '../components/Mark';
import { date, tint } from '../lib/format';
import { money, compactMoney } from '../lib/money';
import { isOut } from '../components/Availability';
import { setAdminTenant } from './adminTenant';
import Identity from './Identity';
import Activity from './Activity';
import Accounts from './Accounts';
import Domains from './Domains';
import TenantCare from './TenantCare';
import SupportSettings from './SupportSettings';
import PlatformKeys from './PlatformKeys';
import PlanPricing from './PlanPricing';
import { downgradeConsequences, planChangePatch } from '../lib/plans';
import { ALL_PAYMENT_OPTIONS } from '../lib/payouts';
import { planPrice, planCurrency } from '../lib/planPricing';

/**
 * The console is one long page; the sidebar is its table of contents, the
 * same sidebar the dealer dashboard has. Each link jumps to its section,
 * and the one on screen is lit as you scroll.
 */
const SECTIONS = [
  { group: 'Overview', items: [
    { id: 'overview', label: 'Overview', icon: <IGauge /> },
    { id: 'activity', label: 'Activity', icon: <IChart /> },
    { id: 'renewals', label: 'Renewals', icon: <ICal /> },
  ] },
  { group: 'Business', items: [
    { id: 'tenants', label: 'Tenants', icon: <IStore /> },
    { id: 'accounts', label: 'Accounts', icon: <IUsers /> },
    { id: 'payments', label: 'Payments', icon: <ICard /> },
  ] },
  { group: 'Settings', items: [
    { id: 'identity', label: 'Name & legal', icon: <IBook /> },
    { id: 'domain', label: 'Addresses', icon: <IGlobe /> },
    { id: 'support', label: 'Support', icon: <IMail /> },
    { id: 'assistant', label: 'Assistant', icon: <IChat /> },
    { id: 'video', label: 'Video uploads', icon: <IVideo /> },
    { id: 'staff', label: 'Staff', icon: <IShield /> },
    { id: 'audit', label: 'Audit log', icon: <IClock /> },
  ] },
];
const SECTION_IDS = SECTIONS.flatMap((g) => g.items.map((i) => i.id));

/**
 * Who collects for the platform itself: plan subscriptions, and any
 * dealership that hasn't set its own up. Stripe is not one of them: it stays
 * available to a dealership on its own keys, but the platform bills through
 * Paystack or Flutterwave.
 */
const PROVIDERS = [
  { id: 'paystack', name: 'Paystack', mark: '💳', note: 'Cards and Pay with Transfer, and renews plans on a kept card. Naira-first.', env: 'PAYSTACK_SECRET_KEY' },
  { id: 'flutterwave', name: 'Flutterwave', mark: '🌊', note: 'Cards and bank transfer across Africa, and renews plans on a kept card.', env: 'FLUTTERWAVE_SECRET_KEY' },
];
const DAY = 86_400_000;

/** What a dealership may pick from on its own "Getting paid" page. */
const OPTIONS = [
  { id: 'bank', mark: '🏦', name: 'Straight into their bank', note: `${brand()}’s Paystack pays each payment in. Naira storefronts only.` },
  { id: 'paystack', mark: '💳', name: 'Their own Paystack', note: 'Their keys, their account, their dashboard.' },
  { id: 'flutterwave', mark: '🌊', name: 'Their own Flutterwave', note: 'The other Nigerian option, and much of Africa.' },
  { id: 'stripe', mark: '🌍', name: 'Their own Stripe', note: 'For dealerships outside Paystack and Flutterwave’s reach.' },
];

const Stat = ({ label, value, note, icon }) => (
  <div className="stat-card">
    <div className="stat-top"><span className="stat-k">{label}</span><span className="stat-ic">{icon}</span></div>
    <div className="stat-v mono">{value}</div>
    {note && <div className="stat-note">{note}</div>}
  </div>
);

/** Forecourt's own console: every tenant, their plan, and what they are worth. */
export default function Platform({ session, onSignOut }) {
  const [rows, setRows] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [managers, setManagers] = useState({});
  const [care, setCare] = useState(null);
  const [confirmName, setConfirmName] = useState('');   // typed back, for a delete
  const [confirmSuspend, setConfirmSuspend] = useState(null);
  const [confirmAssistant, setConfirmAssistant] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [confirmVideo, setConfirmVideo] = useState(false);
  const [confirmPlan, setConfirmPlan] = useState(null); // { dealership, plan, consequences }
  const [dropAdmin, setDropAdmin] = useState(null);
  const [invite, setInvite] = useState('');
  const [inviting, setInviting] = useState(false);
  const [busy, setBusy] = useState(null);
  const [provider, setProvider] = useState('simulated');
  // Which provider to come back to when Live is switched on again, so the
  // choice is not lost every trip through test mode.
  const [lastProvider, setLastProvider] = useState('paystack');
  const [confirmLive, setConfirmLive] = useState(null);
  const [options, setOptions] = useState(ALL_PAYMENT_OPTIONS);
  const [optionDraft, setOptionDraft] = useState(ALL_PAYMENT_OPTIONS);
  const [commission, setCommissionState] = useState(0);
  const [commissionDraft, setCommissionDraft] = useState('0');
  const [assistantOn, setAssistantOn] = useState(false);
  const [payments, setPayments] = useState([]);
  const [deals, setDeals] = useState({ orders: [], bookings: [] });
  const [auditLog, setAuditLog] = useState([]);
  const [renewals, setRenewals] = useState([]);
  const [visits, setVisits] = useState([]);
  const [realMoney, setRealMoney] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [current, setCurrent] = useState('overview');

  // The section in the band just under the header is the one being read.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const els = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver((entries) => {
      entries.filter((e) => e.isIntersecting).forEach((e) => setCurrent(e.target.id));
    }, { rootMargin: '-90px 0px -60% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [loading]);

  const jump = (id) => {
    setMenuOpen(false);
    setCurrent(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const load = useCallback(async () => {
    const [dealers, vehicles, orders, bookings, cash, mgrs] = await Promise.all([
      listDealerships(), listVehicles(), listOrders(), listBookings(),
      // A database without platform_money yet: null, and the old figures.
      platformMoney().catch(() => null),
      listAccountManagers().catch(() => []),
    ]);
    setManagers(Object.fromEntries(mgrs.map((m) => [m.dealershipId, m])));
    setRealMoney(Boolean(cash));
    const byDealer = new Map((cash || []).map((c) => [c.dealershipId, c]));
    setRows(dealers.map((d) => {
      const m = byDealer.get(d.id);
      const mine = vehicles.filter((v) => v.dealershipId === d.id);
      const sales = orders.filter((o) => o.dealershipId === d.id);
      const rents = bookings.filter((b) => b.dealershipId === d.id);
      return {
        ...d,
        listings: mine.length,
        live: mine.filter((v) => !isOut(v)).length,
        _vehicles: mine, // kept for downgradeConsequences() below, not shown anywhere
        // Money really received, test payments left out. Before platform_money
        // existed it was the price of every order, paid or not.
        gmv: m ? m.realPaid : sales.reduce((s, o) => s + Number(o.amount || 0), 0)
           + rents.reduce((s, b) => s + Number(b.total || 0), 0),
        testPaid: m ? m.testPaid : 0,
        realPlan: m ? m.realPlan : true,
        isDemo: Boolean(d.isDemo || m?.isDemo),
        deals: sales.length + rents.length,
        pending: sales.filter((o) => o.status === 'pending').length
               + rents.filter((b) => b.status === 'pending').length,
      };
    }));
    setDeals({ orders, bookings });

    try { setAdmins(await listPlatformAdmins()); }
    catch (err) { console.warn('listPlatformAdmins:', err.message); }

    try {
      const [mode, rows] = await Promise.all([paymentsMode(), listPayments()]);
      setProvider(mode.provider);
      if (mode.provider !== 'simulated') setLastProvider(mode.provider);
      const opts = mode.options?.length ? mode.options : ALL_PAYMENT_OPTIONS;
      setOptions(opts);
      setOptionDraft(opts);
      setCommissionState(Number(mode.commission) || 0);
      setCommissionDraft(String(Number(mode.commission) || 0));
      setPayments(rows);
    } catch (err) { console.warn('payments:', err.message); }

    try { setAssistantOn(await assistantEnabled()); }
    catch (err) { console.warn('assistantEnabled:', err.message); }
    try { setVideoOn(await videoUploadsEnabled()); }
    catch (err) { console.warn('videoUploadsEnabled:', err.message); }

    try { setAuditLog(await listAuditLog(50)); }
    catch (err) { console.warn('listAuditLog:', err.message); }

    const [tries, seen] = await Promise.all([
      listRenewals(null, 300).catch(() => []),
      listVisits(new Date(Date.now() - 366 * DAY).toISOString()).catch(() => []),
    ]);
    setRenewals(tries);
    setVisits(seen);

    setLoading(false);
  }, []);

  useEffect(() => { load(); document.title = `Platform console · ${brand()}`; }, [load]);

  // Suspending takes a live business offline, so it says what that costs in
  // their own numbers first. Putting one back costs nothing, so it just goes.
  const askStatus = (d) => {
    if (d.status !== 'active') { setStatus(d, 'active'); return; }
    setConfirmSuspend(d);
  };

  const setStatus = async (d, status) => {
    setConfirmSuspend(null);
    setBusy(d.id);
    try {
      await updateDealership(d.id, { status });
      await load();
      toast(status === 'active' ? `${d.name} reactivated` : `${d.name} suspended`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const changePlan = (d, planId) => {
    if (planId === d.plan) return;
    const plan = PLANS[planId];
    const consequences = downgradeConsequences(d, d._vehicles, plan);
    // A plan picked at sign-up and never paid for keeps the storefront shut.
    // Any plan set from here opens it, and a paid one is then a gift: always
    // said out loud before it happens.
    if (d.planStatus === 'unpaid') {
      consequences.unshift(planPrice(plan.id) > 0
        ? `They signed up for ${PLANS[d.plan]?.name || d.plan} and have not paid. This gives them ${plan.name} for nothing, with no renewal date, so they are never billed for it until you change it. Their storefront opens now.`
        : 'Their storefront opens now, on Free.');
    }
    if (consequences.length > 0) { setConfirmPlan({ dealership: d, plan, consequences }); return; }
    applyPlan(d, plan);
  };

  const applyPlan = async (d, plan) => {
    setConfirmPlan(null);
    setBusy(d.id);
    try {
      await updateDealership(d.id, { ...planChangePatch(d, plan), ...(d.planStatus === 'unpaid' ? { staffPlanStatus: 'active' } : {}) });
      await load();
      toast(`${d.name} → ${plan.name}`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const saveCommission = async () => {
    const pct = Number(commissionDraft);
    if (!Number.isFinite(pct) || pct < 0 || pct > 20) { toast('Between 0 and 20 percent', 'error'); return; }
    setBusy('commission');
    try {
      const saved = await setCommission(pct);
      setCommissionState(saved);
      setCommissionDraft(String(saved));
      toast(saved > 0 ? `${brand()} now keeps ${saved}% of each bank-paid dealer payment` : 'No commission. Dealers keep every payment', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const remove = async (d) => {
    await deleteDealership(d.id);
    toast(`${d.name} removed from the platform`, 'info');
    setConfirm(null);
    load();
  };

  /** Step into a tenant's own dashboard — inventory, orders, settings, all of it. */
  const manage = (d) => {
    setAdminTenant(d.id);
    navigate('/dashboard/overview');
  };

  const addAdmin = async (e) => {
    e.preventDefault();
    const email = invite.trim();
    if (!email) return;
    setInviting(true);
    try {
      const outcome = await grantPlatformAdmin(email);
      setInvite('');
      await load();
      toast(outcome === 'invited'
        ? `${email} becomes an admin the moment they sign up`
        : `${email} is now a platform admin`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setInviting(false);
  };

  const removeAdmin = async (a) => {
    try {
      await revokePlatformAdmin(a.email);
      setDropAdmin(null);
      await load();
      toast(`${a.email} is no longer platform staff`, 'info');
    } catch (err) { toast(err.message, 'error'); setDropAdmin(null); }
  };

  const toggleAssistant = async (on) => {
    setConfirmAssistant(false);
    setBusy('assistant');
    try {
      await setAssistantEnabled(on);
      setAssistantOn(on);
      toast(on ? 'Assistant on for Scale storefronts' : 'Assistant switched off everywhere', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const toggleVideo = async (on) => {
    setConfirmVideo(false);
    setBusy('video');
    try {
      await setVideoUploads(on);
      setVideoOn(on);
      toast(on ? 'Growth and Scale dealers can upload video files' : 'Video uploads off. Videos already up stay up', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const switchProvider = async (next) => {
    setBusy('payments');
    try {
      await setPaymentsProvider(next);
      await load();
      toast(next === 'simulated'
        ? 'Back to test mode. No card will be charged'
        : `Payments now go through ${next}`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  // Going live starts charging real cards; going back to test stops every
  // payment mid-flight from ever settling. Both deserve a sentence first.
  const goLive = () => setConfirmLive({
    live: true,
    provider: lastProvider,
  });

  const saveOptions = async () => {
    setBusy('options');
    try {
      await setPaymentOptions(optionDraft);
      await load();
      toast('Saved. Dealerships see these on their Getting paid page', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const toggleOption = (id) => setOptionDraft((cur) => (
    cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
  ));

  const leave = async () => { await signOut(); onSignOut(); navigate('/'); };

  const renewNow = async () => {
    setBusy('renewals');
    try {
      const r = await runRenewalsNow();
      await load();
      toast(r.tried === 0
        ? 'Nothing was due. Every plan with a card is either paid up or already tried today'
        : `Tried ${r.tried}: ${r.paid || 0} renewed, ${(r.tried || 0) - (r.paid || 0)} did not go through`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  if (loading) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Loading the platform…" /></div>;

  // The real figures leave out the demo showrooms, and any plan or payment
  // that was only ever test money. Until the first real dealership signs up
  // the demos are all there is, so they stand in, labelled as such.
  const demoOnly = rows.length > 0 && rows.every((d) => d.isDemo);
  const real = demoOnly ? rows : rows.filter((d) => !d.isDemo);
  const demos = demoOnly ? 0 : rows.length - real.length;
  const active = real.filter((d) => d.status === 'active');
  const mrr = active.filter((d) => d.planStatus === 'active' && d.realPlan).reduce((s, d) => s + planPrice(d.plan), 0);
  const testTotal = real.reduce((s, d) => s + (d.testPaid || 0), 0);

  // Tenants price in their own currencies, so a single total would be adding
  // naira to pounds. Report the largest pot and say how many are left out.
  const pots = real.reduce((acc, d) => {
    const c = d.currency || 'USD';
    acc[c] = (acc[c] || 0) + d.gmv;
    return acc;
  }, {});
  const [topCurrency, topVolume] = Object.entries(pots).sort((a, b) => b[1] - a[1])[0] || ['USD', 0];
  const otherPots = Math.max(0, Object.keys(pots).length - 1);
  const shown = rows.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()) || d.slug.includes(q.toLowerCase()));

  // Visitors in the last 30 days, per dealership.
  const monthAgo = Date.now() - 30 * DAY;
  const seen30 = visits.reduce((acc, v) => {
    if (Date.parse(v.hour) >= monthAgo) acc[v.dealershipId] = (acc[v.dealershipId] || 0) + v.visitors;
    return acc;
  }, {});

  // Renewals that did not go through, one row per dealership: the latest try
  // at the date they are due now. Paid ones drop off by themselves, because
  // paying moves the date.
  const struggling = rows.map((d) => {
    const at = Date.parse(d.planRenewsAt || '');
    const last = renewals.find((r) => r.dealershipId === d.id && Date.parse(r.periodEnds) === at);
    if (!last || ['paid', 'pending'].includes(last.outcome)) return null;
    const tries = renewals.filter((r) => r.dealershipId === d.id && Date.parse(r.periodEnds) === at).length;
    const stage = Date.now() > at + 14 * DAY ? 'stopped' : Date.now() > at + 2 * DAY ? 'paused' : 'grace';
    return { d, last, tries, stage };
  }).filter(Boolean);
  const renewedLately = renewals.filter((r) => r.outcome === 'paid' && Date.parse(r.attemptedAt) >= monthAgo).length;
  // Test payments (test mode, or a staging sandbox key) are never "collected".
  const isTest = (p) => p.provider === 'simulated' || p.detail?.test_mode === true;
  const paid = payments.filter((p) => p.status === 'paid' && !isTest(p));
  const testPaidCount = payments.filter((p) => p.status === 'paid' && isTest(p)).length;
  const pending = payments.filter((p) => p.status === 'pending');
  const settled = paid.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return (
    <div className="dash">
      {menuOpen && <div className="side-scrim" onClick={() => setMenuOpen(false)} />}
      <aside className={`side${menuOpen ? ' open' : ''}`} aria-label="Console sections">
        <div className="side-hd">
          <Link to="/" className="mk-logo" style={{ fontSize: 15 }}>
            <BrandMark size={22} />{brand()}
          </Link>
          <div className="side-plan" style={{ marginTop: 4, textTransform: 'none' }}>Staff console</div>
        </div>
        <nav className="side-nav">
          {SECTIONS.map((g) => (
            <div key={g.group}>
              <div className="side-sec">{g.group}</div>
              {g.items.map((s) => (
                <button key={s.id} type="button" className={`side-link${current === s.id ? ' on' : ''}`}
                  onClick={() => jump(s.id)} aria-current={current === s.id ? 'true' : undefined}>
                  {s.icon}{s.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-ft">
          <button type="button" className="side-link" onClick={leave}><ILogout />Sign out</button>
        </div>
      </aside>

      <div className="dash-main">
        <header className="dash-top">
          <button type="button" className="mini side-toggle" onClick={() => setMenuOpen((v) => !v)} aria-label="Sections">
            {menuOpen ? <IClose /> : <IMenu />}
          </button>
          <Link to="/" className="mk-logo plat-top-logo" style={{ fontSize: 15 }}>
            <BrandMark size={22} />{brand()}
          </Link>
          <span className="pill pill-violet">Staff console</span>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
            {session?.email && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{session.email}</span>}
          </div>
        </header>

        <div className="dash-body plat-body">
          <div className="stats" id="overview">
            <Stat label="Dealerships" value={real.length} icon={<IStore />}
              note={demoOnly
                ? `All demo showrooms, no real dealership yet · ${active.length} active`
                : `${active.length} active · ${real.length - active.length} suspended${demos ? ` · ${demos} demo not counted` : ''}`} />
            <Stat label="Monthly recurring" value={money(mrr, { currency: planCurrency() })} icon={<ICard />}
              note={realMoney ? 'Real, paid plans only. Test-mode and given plans left out' : 'From active subscriptions'} />
            <Stat label="Vehicles listed" value={real.reduce((s, d) => s + d.listings, 0)} icon={<ICar />}
              note={`${real.reduce((s, d) => s + d.live, 0)} available now`} />
            <Stat label={realMoney ? 'Real money received' : 'Volume transacted'} value={compactMoney(topVolume, topCurrency)} icon={<IChart />}
              note={`${real.reduce((s, d) => s + d.deals, 0)} orders and bookings${otherPots ? ` · ${otherPots} other currenc${otherPots === 1 ? 'y' : 'ies'} not counted` : ''}${realMoney && testTotal > 0 ? ' · test payments left out' : ''}`} />
          </div>

          <div id="activity">
            <Activity dealerships={rows} orders={deals.orders} bookings={deals.bookings} visits={visits}
              live={provider !== 'simulated'} />
          </div>

          {/* ── Renewals ──────────────────────────────────────────── */}
          <div className="sec" id="renewals">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Renewals</div>
                <div className="sec-s">
                  Plans with a card renew by themselves at 08:00 Lagos time on their renewal day. A card that does not go
                  through is tried once a day for 14 days; the storefront stays up for the first two.
                  {renewedLately > 0 && ` ${renewedLately} renewed by themselves in the last 30 days.`}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={renewNow} disabled={busy === 'renewals'}>
                {busy === 'renewals' ? <Spinner size={13} /> : 'Run renewals now'}
              </button>
            </div>
            {struggling.length === 0 ? (
              <div className="sec-bd"><p className="hint" style={{ margin: 0 }}>Nothing needs you. Every renewal due has gone through, or has not come round yet.</p></div>
            ) : (
              <div className="sec-bd flush">
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl stack">
                    <thead>
                      <tr><th>Dealership</th><th>Plan</th><th>Was due</th><th>Last tried</th><th>What the bank said</th><th>Where it stands</th></tr>
                    </thead>
                    <tbody>
                      {struggling.map(({ d, last, tries, stage }) => (
                        <tr key={d.id}>
                          <td className="wide" data-label="Dealership"><strong>{d.name}</strong><div style={{ fontSize: 12, color: 'var(--muted)' }}>/d/{d.slug}</div></td>
                          <td data-label="Plan">{PLANS[d.plan]?.name || d.plan}</td>
                          <td data-label="Was due" style={{ whiteSpace: 'nowrap' }}>{date(d.planRenewsAt)}</td>
                          <td data-label="Last tried" style={{ whiteSpace: 'nowrap' }}>{date(last.attemptedAt)} · {tries} tr{tries === 1 ? 'y' : 'ies'}</td>
                          <td data-label="What the bank said" style={{ fontSize: 12.5 }}>
                            {last.outcome === 'needs_you' ? 'The bank wants the dealer to approve it themselves.' : last.message || 'No reason given.'}
                          </td>
                          <td data-label="Where it stands">
                            <span className={`pill ${stage === 'grace' ? 'pill-amber' : 'pill-red'}`}>
                              <span className="pill-dot" />
                              {stage === 'grace' ? 'Retrying, still live' : stage === 'paused' ? 'Retrying, paused' : 'Stopped trying'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="sec" id="tenants">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Tenants</div>
                <div className="sec-s">Every dealership on the platform. Open one to work inside it.</div>
              </div>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <ISearch />
                <input className="input" placeholder="Search dealerships…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>

            {shown.length === 0 ? (
              <Empty icon="🏢" title="No dealerships" message="Nothing matches that search." />
            ) : (
              <div className="sec-bd flush">
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl stack">
                    <thead>
                      <tr>
                        <th>Dealership</th><th>Listings</th><th>Visitors</th>
                        <th>Volume</th><th>Plan</th><th className="hide-md">Joined</th><th>Status</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((d) => (
                        <tr key={d.id}>
                          <td className="wide">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <Mark
                                dealership={d}
                                className="store-card-mark"
                                style={{ width: 32, height: 32, fontSize: 15, background: tint(d.accent, 0.12), color: d.accent, flexShrink: 0 }}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 650 }}>
                                  {d.name}
                                  {d.isDemo && <span className="pill pill-grey" style={{ marginLeft: 6 }}>demo</span>}
                                </div>
                                {/* What it does rides under its address — one column fewer to fit. */}
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  /d/{d.slug} · {d.modes.sale && d.modes.rent ? 'Sales & rentals' : d.modes.rent ? 'Rentals' : 'Sales'}
                                </div>
                                {(managers[d.id] || d.customPhotoLimit || d.customVideoUploads) && (
                                  <div className="care-tags">
                                    {managers[d.id] && (
                                      <span title={managers[d.id].linked ? 'Signed in' : 'Has not signed up yet'}>
                                        Manager: {managers[d.id].name || managers[d.id].email}{managers[d.id].linked ? '' : ' (invited)'}
                                      </span>
                                    )}
                                    {(d.customPhotoLimit || d.customVideoUploads) && (
                                      <span>Custom: {[d.customPhotoLimit && `${d.customPhotoLimit} photos`, d.customVideoUploads && 'video'].filter(Boolean).join(' · ')}</span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="mono" data-label="Listings">{d.live} / {d.listings}</td>
                          <td className="mono" data-label="Visitors (30 days)" title="People in the last 30 days, each counted once a day">
                            {(seen30[d.id] || 0).toLocaleString('en-US')}
                          </td>
                          <td className="mono" data-label="Volume" style={{ fontWeight: 650 }}>
                            {compactMoney(d.gmv, d.currency)}
                            {d.pending ? <span className="pill pill-amber" style={{ marginLeft: 6 }}>{d.pending} pending</span> : null}
                            {d.testPaid > 0 && (
                              <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--muted)' }} title="Paid in test mode: no real money moved">
                                + {compactMoney(d.testPaid, d.currency)} test
                              </div>
                            )}
                          </td>
                          <td data-label="Plan">
                            <select
                              className="input" style={{ padding: '6px 26px 6px 9px', fontSize: 12.5, minWidth: 108 }}
                              value={d.plan} disabled={busy === d.id}
                              onChange={(e) => changePlan(d, e.target.value)}
                              aria-label={`Plan for ${d.name}`}
                            >
                              {Object.values(PLANS).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            {d.planStatus === 'unpaid' && (
                              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }} title="Signed up for this plan and has not paid, so the storefront is closed">
                                Not paid yet
                              </div>
                            )}
                          </td>
                          <td className="hide-md" data-label="Joined" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(d.createdAt)}</td>
                          <td data-label="Status">
                            <button
                              className={`pill ${d.status === 'active' ? 'pill-green' : 'pill-grey'}`}
                              onClick={() => askStatus(d)} disabled={busy === d.id}
                              title={d.status === 'active' ? 'Suspend this dealership' : 'Reactivate'}
                            >
                              <span className="pill-dot" />{d.status}
                            </button>
                          </td>
                          <td className="wide">
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              <button className="btn btn-ghost btn-sm" onClick={() => manage(d)} title="Work inside this dealership">
                                Open<IArrow />
                              </button>
                              <button className="mini" onClick={() => setCare(d)} title="Account manager and custom limits"><IUsers /></button>
                              <Link to={storeHref(d.slug)} className="mini" title="Open storefront"><IExternal /></Link>
                              <button className="mini danger" onClick={() => { setConfirmName(''); setConfirm(d); }} title="Remove tenant"><ITrash /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div id="accounts"><Accounts /></div>

          {/* ── Payments ────────────────────────────────────────── */}
          <div className="sec" id="payments">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Payments</div>
                <div className="sec-s">
                  One switch for the whole platform. Each dealership then picks how its own money reaches it,
                  from whatever you leave on below.
                </div>
              </div>
              <span className={`pill ${provider === 'simulated' ? 'pill-amber' : 'pill-green'}`}>
                <span className="pill-dot" />{provider === 'simulated' ? 'test mode' : 'live'}
              </span>
            </div>

            <div className="sec-bd">
              <div className="live-switch" role="group" aria-label="Payment mode">
                <button type="button" className={provider === 'simulated' ? 'on' : ''}
                  onClick={() => (provider === 'simulated' ? null : setConfirmLive({ live: false }))}
                  disabled={busy === 'payments' || !LIVE} aria-pressed={provider === 'simulated'}>
                  🧪 Test mode
                </button>
                <button type="button" className={provider !== 'simulated' ? 'on' : ''}
                  onClick={() => (provider === 'simulated' ? goLive() : null)}
                  disabled={busy === 'payments' || !LIVE} aria-pressed={provider !== 'simulated'}>
                  💳 Live payments
                </button>
              </div>

              <div className="notice quiet" style={{ marginTop: 14 }}>
                <span>
                  {provider === 'simulated' ? (
                    <>
                      <strong>Nothing is being charged.</strong> Checkout runs end to end and every payment is a
                      real row with a real reference. Only the card step is simulated. Before going live, deploy{' '}
                      <span className="mono">supabase/functions/payments</span> and set the secret key for
                      whichever provider {brand()} will collect through.
                    </>
                  ) : (
                    <>
                      <strong>Live.</strong> Real cards are being charged, and only a provider’s own webhook can
                      mark a payment settled, never the browser. Test mode is one click away.
                    </>
                  )}
                </span>
              </div>

              {provider !== 'simulated' && (
                <>
                  <div className="label" style={{ marginTop: 20, marginBottom: 8 }}>
                    {brand()} collects through
                  </div>
                  <p className="hint" style={{ marginTop: -4, marginBottom: 10 }}>
                    Plan subscriptions, and any dealership that hasn’t set up its own account yet.
                  </p>
                  <div className="provider-picks">
                    {PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`provider-pick${provider === p.id ? ' on' : ''}`}
                        onClick={() => switchProvider(p.id)}
                        disabled={busy === 'payments' || provider === p.id || !LIVE}
                        aria-pressed={provider === p.id}
                      >
                        <span className="provider-mark">{p.mark}</span>
                        <span>
                          <strong>{p.name}</strong>
                          <span className="hint">{p.note} Needs <span className="mono">{p.env}</span>.</span>
                        </span>
                        {provider === p.id && <ICheck />}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <PlatformKeys provider={provider === 'simulated' ? null : provider} />

              <PlanPricing onSaved={load} />

              {/* The menu every dealership sees on its own Getting paid page.
                  Turning one off here does not disturb a dealership already on
                  it — it only stops anyone else choosing it. */}
              <div className="label" style={{ marginTop: 22, marginBottom: 8 }}>
                What dealerships can choose from
              </div>
              <div className="provider-picks">
                {OPTIONS.map((o) => {
                  const on = optionDraft.includes(o.id);
                  return (
                    <button key={o.id} type="button" className={`provider-pick${on ? ' on' : ''}`}
                      onClick={() => toggleOption(o.id)} disabled={busy === 'options' || !LIVE} aria-pressed={on}>
                      <span className="provider-mark">{o.mark}</span>
                      <span>
                        <strong>{o.name}</strong>
                        <span className="hint">{o.note}</span>
                      </span>
                      {on && <ICheck />}
                    </button>
                  );
                })}
              </div>
              {optionDraft.join() !== options.join() && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={saveOptions}
                    disabled={busy === 'options' || optionDraft.length === 0}>
                    {busy === 'options' ? <Spinner size={13} /> : 'Save what they can choose'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOptionDraft(options)}
                    disabled={busy === 'options'}>Undo</button>
                  {optionDraft.length === 0 && (
                    <span className="hint" style={{ color: 'var(--red)' }}>
                      Leave at least one, or no dealership can be paid at all.
                    </span>
                  )}
                </div>
              )}

              {/* Forecourt's cut of a dealer's online payment. Only possible where the
                  money passes through Forecourt's Paystack on its way to the dealer's
                  bank — a dealer on their own keys is paid by their provider directly. */}
              <div className="commission">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 650, fontSize: 13.5 }}>Commission on dealer payments</div>
                  <div className="hint">
                    {commission > 0 ? `${brand()} keeps ${commission}% of each payment to a dealer paid into their bank.` : 'Off. Dealers keep every payment, and plans are the business.'}
                    {' '}A dealership on its own keys is paid by its provider directly, so it is never charged one.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ position: 'relative' }}>
                    <input className="input mono" type="number" min={0} max={20} step={0.5} value={commissionDraft}
                      onChange={(e) => setCommissionDraft(e.target.value)} disabled={busy === 'commission'}
                      style={{ width: 92, paddingRight: 26 }} aria-label="Commission percent" />
                    <span style={{ position: 'absolute', right: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', fontSize: 13 }}>%</span>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={saveCommission}
                    disabled={busy === 'commission' || Number(commissionDraft) === commission}>
                    {busy === 'commission' ? <Spinner size={13} /> : 'Save'}
                  </button>
                </div>
              </div>

              <div className="stats" style={{ marginTop: 18 }}>
                <Stat label="Collected" value={compactMoney(settled)} icon={<ICard />}
                  note={`${paid.length} real payment${paid.length !== 1 ? 's' : ''}${testPaidCount ? ` · ${testPaidCount} test not counted` : ''}`} />
                <Stat label="Awaiting settlement" value={String(pending.length)} icon={<IChart />}
                  note="Started but not confirmed" />
              </div>

              {payments.length > 0 && (
                <div className="tbl-wrap" style={{ marginTop: 16 }}>
                  <table className="tbl stack">
                    <thead>
                      <tr><th>Reference</th><th>Dealership</th><th>For</th><th>Amount</th><th>Status</th><th>When</th></tr>
                    </thead>
                    <tbody>
                      {payments.slice(0, 12).map((p) => (
                        <tr key={p.id}>
                          <td className="mono wide" data-label="Reference" style={{ whiteSpace: 'nowrap' }}>{p.reference}</td>
                          <td data-label="Dealership">{rows.find((d) => d.id === p.dealershipId)?.name || '—'}</td>
                          <td data-label="For">
                            {p.kind === 'plan' ? 'Subscription' : p.detail?.vehicle || p.kind}
                            {p.detail?.overpaid && p.status === 'paid' && <span className="pill pill-red" style={{ marginLeft: 6 }}>paid twice</span>}
                          </td>
                          <td className="mono" data-label="Amount">{money(p.amount, { currency: p.currency })}</td>
                          <td data-label="Status">
                            <span className={`pill ${p.status === 'paid' ? 'pill-green' : ['pending', 'refunding'].includes(p.status) ? 'pill-amber' : 'pill-grey'}`}>
                              <span className="pill-dot" />{p.status === 'refunding' ? 'refund in progress' : p.status}
                            </span>
                          </td>
                          <td data-label="When" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(p.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div id="identity"><Identity /></div>
          <Domains example={(real[0] || rows[0])?.slug} />
          <SupportSettings />

          {/* ── Storefront assistant ───────────────────────────── */}
          <div className="sec" id="assistant">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Storefront assistant</div>
                <div className="sec-s">
                  The chat assistant on Scale storefronts. Every message is a call to Groq on {brand()}’s key,
                  so it has its own switch, capped per visitor, per dealership and platform-wide.
                </div>
              </div>
              <span className={`pill ${assistantOn ? 'pill-green' : 'pill-grey'}`}>
                <span className="pill-dot" />{assistantOn ? 'on' : 'off'}
              </span>
            </div>
            <div className="sec-bd">
              {provider === 'simulated' && !assistantOn && (
                <div className="notice" style={{ marginBottom: 12 }}>
                  <span>
                    Payments are still in test mode, where anyone can &ldquo;pay&rdquo; for Scale without paying, so switching
                    this on would give the assistant away. Go live with a payment provider first.
                  </span>
                </div>
              )}
              <button type="button" className={`btn ${assistantOn ? 'btn-ghost' : 'btn-primary'}`}
                disabled={busy === 'assistant'} onClick={() => (assistantOn ? setConfirmAssistant(true) : toggleAssistant(true))}>
                {busy === 'assistant' ? <Spinner size={14} /> : assistantOn ? 'Switch it off' : 'Switch it on'}
              </button>
              <p className="hint" style={{ marginTop: 10 }}>
                Needs the <span className="mono">assistant</span> function deployed with a{' '}
                <span className="mono">GROQ_API_KEY</span>. Until then the button shows but answers that it isn&rsquo;t set up.
              </p>
            </div>
          </div>

          {/* ── Video uploads ───────────────────────────────────── */}
          <div className="sec" id="video">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Video uploads</div>
                <div className="sec-s">
                  Whether Growth and Scale dealers can upload walkaround video files, up to 50 MB each. A YouTube or
                  Vimeo link works either way, costs {brand()} nothing to serve, and suits buyers on mobile data.
                </div>
              </div>
              <span className={`pill ${videoOn ? 'pill-green' : 'pill-grey'}`}>
                <span className="pill-dot" />{videoOn ? 'on' : 'off'}
              </span>
            </div>
            <div className="sec-bd">
              <button type="button" className={`btn ${videoOn ? 'btn-ghost' : 'btn-primary'}`}
                disabled={busy === 'video'} onClick={() => (videoOn ? toggleVideo(false) : setConfirmVideo(true))}>
                {busy === 'video' ? <Spinner size={14} /> : videoOn ? 'Switch uploads off' : 'Switch uploads on'}
              </button>
              <p className="hint" style={{ marginTop: 10 }}>
                Switching off stops new uploads only. Videos already uploaded keep playing.
              </p>
            </div>
          </div>

          {/* ── Platform staff ──────────────────────────────────── */}
          <div className="sec" id="staff">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Platform staff</div>
                <div className="sec-s">
                  Admins see every tenant and can work inside any of them. Grant it to an email. If
                  they have no account yet, it applies the moment they sign up.
                </div>
              </div>
            </div>

            <div className="sec-bd">
              <form onSubmit={addAdmin} className="admin-add">
                <input
                  className="input" type="email" placeholder="colleague@yourcompany.com"
                  value={invite} onChange={(e) => setInvite(e.target.value)} disabled={inviting}
                  aria-label="Email of the admin to add"
                />
                <button className="btn btn-primary" type="submit" disabled={inviting || !invite.trim()}>
                  {inviting ? <><Spinner size={14} />Adding…</> : <><IPlus />Add admin</>}
                </button>
              </form>

              {!LIVE && (
                <p className="hint" style={{ marginTop: 10 }}>
                  Demo mode has no accounts, so this list is local to this browser. With Supabase configured
                  these are real memberships.
                </p>
              )}

              <div className="tbl-wrap" style={{ marginTop: 14 }}>
                <table className="tbl stack">
                  <thead>
                    <tr><th>Admin</th><th>Status</th><th>Added</th><th /></tr>
                  </thead>
                  <tbody>
                    {admins.length === 0 && (
                      <tr><td colSpan={4} style={{ color: 'var(--muted)' }}>No platform admins yet.</td></tr>
                    )}
                    {admins.map((a) => (
                      <tr key={a.email}>
                        <td className="wide">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="store-card-mark" style={{ width: 30, height: 30, background: 'var(--surface-2)', color: 'var(--muted)' }}>
                              <IUsers />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 620 }}>{a.email}</div>
                              {(a.isOwner || session?.email === a.email) && (
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  {[a.isOwner && 'Owner', session?.email === a.email && 'That is you'].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td data-label="Status">
                          <span className={`pill ${a.pending ? 'pill-amber' : 'pill-violet'}`}>
                            <span className="pill-dot" />{a.pending ? 'invited' : 'admin'}
                          </span>
                        </td>
                        <td data-label="Added" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(a.createdAt)}</td>
                        <td className="wide">
                          {/* The owner can't be removed by anyone, and nobody removes themselves:
                              the database refuses both, so the button isn't offered. */}
                          {!a.isOwner && session?.email !== a.email && (
                            <button className="mini danger" title="Remove admin" onClick={() => setDropAdmin(a)}>
                              <ITrash />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="hint" style={{ marginTop: 12, display: 'flex', gap: 7, alignItems: 'flex-start' }}>
                <IShield />
                <span>
                  Being an admin is a membership row in Postgres, not a flag in the browser, and every read and
                  write is still checked by row-level security.
                </span>
              </p>
            </div>
          </div>

          {/* ── Audit log ─────────────────────────────────────── */}
          <div className="sec" id="audit">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Audit log</div>
                <div className="sec-s">
                  Who suspended a tenant, moved a plan, or appointed another admin. Written by the database
                  itself, not the browser, so nothing here can be edited or deleted.
                </div>
              </div>
            </div>
            <div className="sec-bd flush">
              {auditLog.length === 0 ? (
                <Empty icon="🗒️" title="Nothing logged yet" message="Administrative actions will appear here as they happen." />
              ) : (
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl stack">
                    <thead>
                      <tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>Detail</th></tr>
                    </thead>
                    <tbody>
                      {auditLog.map((l) => (
                        <tr key={l.id}>
                          <td data-label="When" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(l.createdAt)}</td>
                          <td className="mono" data-label="Who">{l.actorEmail}</td>
                          <td data-label="Action">{l.action}</td>
                          <td className="mono" data-label="On">{l.target || '—'}</td>
                          <td data-label="Detail" style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {l.detail?.from !== undefined ? `${l.detail.from} → ${l.detail.to}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {confirmSuspend && (
        <Confirm
          title={`Take ${confirmSuspend.name} offline?`}
          message={
            <>
              Their storefront stops answering straight away:
              <br />
              • {confirmSuspend.listings} listing{confirmSuspend.listings !== 1 ? 's' : ''} stop showing, and
              {' '}<strong>/d/{confirmSuspend.slug}</strong> shows nothing at all.
              <br />
              • No new orders, bookings or enquiries can be placed.
              {confirmSuspend.pending > 0 && (
                <>
                  <br />
                  • <strong>{confirmSuspend.pending} order{confirmSuspend.pending !== 1 ? 's' : ''} still waiting
                  on them</strong> can’t be completed until they are back.
                </>
              )}
              <br />
              Nothing is deleted, and putting them back is one click.
            </>
          }
          confirmLabel="Suspend them"
          onConfirm={() => setStatus(confirmSuspend, 'suspended')}
          onCancel={() => setConfirmSuspend(null)}
        />
      )}

      {care && (
        <TenantCare
          dealership={rows.find((r) => r.id === care.id) || care}
          manager={managers[care.id] || null}
          onClose={() => setCare(null)}
          onSaved={() => { load(); }}
        />
      )}

      {confirmVideo && (
        <Confirm
          title="Let dealers upload video files?"
          message={
            <>
              Growth and Scale dealers get an upload button beside the video link, for files up to 50 MB. Every file
              uses your Supabase storage, and every play uses your downloads: on the free plan, one 30 MB video
              watched 150 times is half the month. Switch this on once you’re on a paid Supabase plan.
            </>
          }
          confirmLabel="Switch uploads on"
          onConfirm={() => toggleVideo(true)}
          onCancel={() => setConfirmVideo(false)}
        />
      )}

      {confirmAssistant && (
        <Confirm
          title="Switch the assistant off everywhere?"
          message={
            <>
              Every Scale storefront loses its chat assistant immediately. The button disappears, and a
              conversation someone is part-way through stops answering. Dealerships aren’t told, and their
              plan doesn’t change, so they will notice before they hear from you. Switching it back on is
              one click.
            </>
          }
          confirmLabel="Switch it off"
          onConfirm={() => toggleAssistant(false)}
          onCancel={() => setConfirmAssistant(false)}
        />
      )}

      {confirm && (
        <Confirm
          title={`Delete ${confirm.name} for good?`}
          message={
            <>
              This erases <strong>{confirm.listings} listing{confirm.listings !== 1 ? 's' : ''}</strong>,
              {' '}<strong>{confirm.deals} order{confirm.deals !== 1 ? 's' : ''} and booking{confirm.deals !== 1 ? 's' : ''}</strong>
              {confirm.gmv > 0 && <> worth {compactMoney(confirm.gmv)}</>}, their storefront at{' '}
              <strong>/d/{confirm.slug}</strong>, and every customer record attached to them.
              <br /><br />
              <strong>It cannot be undone.</strong> If you only want them off the air for a while, suspend
              them instead, which keeps all of it. Type their name to confirm.
              <input className="input" style={{ marginTop: 12 }} autoFocus value={confirmName}
                placeholder={confirm.name} onChange={(e) => setConfirmName(e.target.value)} />
            </>
          }
          confirmLabel="Delete permanently"
          confirmDisabled={confirmName.trim() !== confirm.name}
          onConfirm={() => remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {dropAdmin && (
        <Confirm
          title={`Remove ${dropAdmin.email}?`}
          message="They lose the console and any access to tenants they do not own."
          confirmLabel="Remove admin"
          onConfirm={() => removeAdmin(dropAdmin)}
          onCancel={() => setDropAdmin(null)}
        />
      )}

      {confirmPlan && (
        <Confirm
          title={`Move ${confirmPlan.dealership.name} to ${confirmPlan.plan.name}?`}
          message={
            <>
              This changes what their storefront can do:
              <br />
              {confirmPlan.consequences.map((c, i) => <span key={i}>• {c}<br /></span>)}
            </>
          }
          confirmLabel={`Yes, move to ${confirmPlan.plan.name}`}
          onConfirm={() => applyPlan(confirmPlan.dealership, confirmPlan.plan)}
          onCancel={() => setConfirmPlan(null)}
        />
      )}

      {confirmLive && (
        <Confirm
          title={confirmLive.live ? 'Start charging real cards?' : 'Go back to test mode?'}
          message={confirmLive.live ? (
            <>
              From the moment you do this, every checkout on every storefront takes real money, through{' '}
              <strong>{PROVIDERS.find((p) => p.id === confirmLive.provider)?.name}</strong> unless the dealership
              has set up its own account. Make sure that provider’s secret key and webhook are already on the
              payments function, or checkout will fail for everyone.
            </>
          ) : (
            <>
              Checkout keeps working, but nothing will be charged. Any payment a customer is part-way through
              right now will never settle, and their order will sit unpaid until someone sorts it out by hand.
            </>
          )}
          confirmLabel={confirmLive.live ? 'Yes, go live' : 'Back to test mode'}
          onConfirm={() => { switchProvider(confirmLive.live ? confirmLive.provider : 'simulated'); setConfirmLive(null); }}
          onCancel={() => setConfirmLive(null)}
        />
      )}
    </div>
  );
}
