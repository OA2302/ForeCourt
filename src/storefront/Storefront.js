import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { brand } from '../lib/brand';
import {
  getDealership, listVehicles, listSavedVehicles, saveVehicle, unsaveVehicle, dealershipAvailability,
  myBookings, assistantEnabled, recordVisit,
} from '../backend';
import { Link } from '../lib/router';
import { storeHref, mainHref, hostSlug } from '../lib/site';
import { Loading, Empty, Modal, toast } from '../components/Ui';
import { ISearch, IHeart, ICheck, ICal, IGlobe, IUser, ICar, ISort, IPhone } from '../components/Icons';
import Mark from '../components/Mark';
import BrandMark from '../components/BrandMark';
import { compactMoney } from '../lib/money';
import { isOut } from '../components/Availability';
import useBrand, { useSiteIdentity } from './useBrand';
import { visibleIds, planFor } from '../lib/plans';
import { isLapsed, planState } from '../lib/subscription';
import { rememberDealer } from '../lib/lastDealer';
import { contactLinks } from '../lib/social';
import CustomerAuth from '../customer/CustomerAuth';
import VehicleCard from './VehicleCard';
import VehicleDetail from './VehicleDetail';
import CheckoutModal from './CheckoutModal';
import Assistant from './Assistant';
import Pager, { usePaged } from '../components/Pager';
import useMediaQuery from '../lib/useMediaQuery';
import { conditionsFor, shortCondition } from '../lib/conditions';

// `short` is what fits a phone's filter bar, a third of the width.
const SORTS = [
  { value: 'featured', label: 'Featured first', short: 'Featured' },
  { value: 'price-asc', label: 'Price: low to high', short: 'Lowest price' },
  { value: 'price-desc', label: 'Price: high to low', short: 'Highest price' },
  { value: 'year-desc', label: 'Newest year', short: 'Newest' },
  { value: 'miles-asc', label: 'Lowest mileage', short: 'Lowest mileage' },
];

export default function Storefront({ slug, car = null, session, onSession }) {
  // One definition of signed in, shared with the checkout. Two different
  // answers in two places is what let a dealer be offered a Sign in button
  // while the order form already knew who they were.
  const signedIn = Boolean(session?.userId);
  // The width the CSS calls a phone: the filters take their short words there.
  const phone = useMediaQuery('(max-width: 680px)');
  const [dealership, setDealership] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  const [mode, setMode] = useState('sale');
  const [q, setQ] = useState('');
  const [body, setBody] = useState('');
  const [cond, setCond] = useState('');
  const [sort, setSort] = useState('featured');
  const [favs, setFavs] = useState(() => new Set());
  const [held, setHeld] = useState({});
  const [showFavsOnly, setShowFavsOnly] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [myBooked, setMyBooked] = useState(() => new Set());
  // What a signed-out shopper was trying to do when we asked them to sign in,
  // so it opens by itself once they have — rather than dropping them back on
  // the grid to find the car and press the button a second time.
  const [pendingAct, setPendingAct] = useState(null);
  const [assistantOn, setAssistantOn] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  const [detail, setDetail] = useState(null);
  const gridTop = useRef(null);
  const openedCar = useRef(false);

  // A link to one car (/d/:slug/car/:id, the one a WhatsApp message carries)
  // opens that car once the cars are in, on the side of it that exists.
  useEffect(() => {
    if (!car || openedCar.current || !vehicles.length) return;
    openedCar.current = true;
    const v = vehicles.find((x) => x.id === car);
    if (!v) return;
    if (v.forSale && !v.forRent) setMode('sale');
    else if (v.forRent && !v.forSale) setMode('rent');
    setDetail(v);
  }, [car, vehicles]);

  // The address bar follows the open car, so copying it shares that car. On
  // the storefront's own subdomain that is /car/<id>; elsewhere, /d/<slug>/car/<id>.
  useEffect(() => {
    if (!dealership) return;
    const own = storeHref(slug, detail?.id || null);
    const want = own.startsWith('/') ? own : `/d/${slug}${detail ? `/car/${detail.id}` : ''}`;
    if (window.location.pathname !== want) window.history.replaceState({}, '', want + window.location.search);
  }, [detail, dealership, slug]);
  const [checkout, setCheckout] = useState(null);

  useBrand(dealership);
  useSiteIdentity(dealership);

  const load = useCallback(async () => {
    setLoading(true);
    const d = await getDealership(slug);
    if (!d) { setMissing(true); setLoading(false); return; }
    setDealership(d);
    setMode(d.modes.sale ? 'sale' : 'rent');
    rememberDealer(d.slug);
    const [rows, availability] = await Promise.all([
      listVehicles(d.id),
      dealershipAvailability(d.id),
    ]);
    // Over the plan's listing cap? The storefront only ever shows the ones
    // that fit — featured first, then newest — never the dealer's full count.
    const ids = visibleIds(rows, d);
    setVehicles(rows.filter((v) => ids.has(v.id)));
    setHeld(availability || {});
    setLoading(false);
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  // One visitor, counted once a day per storefront. The database decides who
  // counts and ignores the dealership's own team; this only saves it being
  // asked on every page load, and never counts a browser driven by a script.
  const dealerId = dealership?.id;
  useEffect(() => {
    if (!dealerId || navigator.webdriver) return;
    const key = `forecourt.visit.${dealerId}`;
    const today = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem(key) === today) return; localStorage.setItem(key, today); } catch { /* private mode: count anyway */ }
    recordVisit(dealerId);
  }, [dealerId]);

  // The platform's own on/off switch for the assistant — it costs real money
  // per message, so it can be off for everyone regardless of plan.
  useEffect(() => {
    let cancelled = false;
    assistantEnabled().then((on) => { if (!cancelled) setAssistantOn(Boolean(on)); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /**
   * After a checkout, stock and hold counts need re-fetching, but nothing
   * else about the page should move — load() used to run wholesale here too,
   * which meant finishing a rental booking snapped the Buy/Rent switch back
   * to Buy (it always reset mode to the dealership's default) and dropped the
   * whole grid behind a full-page spinner for what should be a quiet update.
   */
  const refreshAvailability = useCallback(async () => {
    if (!dealership) return;
    const [rows, availability] = await Promise.all([
      listVehicles(dealership.id),
      dealershipAvailability(dealership.id),
    ]);
    // Same plan cap as the first load — without it, finishing any checkout
    // brought back every listing the plan was hiding.
    const ids = visibleIds(rows, dealership);
    setVehicles(rows.filter((v) => ids.has(v.id)));
    setHeld(availability || {});
  }, [dealership]);

  // Saved cars belong to an account — nothing is kept for a browser that has
  // no way to prove whose browser it is.
  useEffect(() => {
    if (!signedIn) { setFavs(new Set()); return undefined; }
    let cancelled = false;
    listSavedVehicles()
      .then((ids) => { if (!cancelled) setFavs(new Set(ids)); })
      .catch(() => { /* saved cars are a nicety, never a blocker */ });
    return () => { cancelled = true; };
  }, [signedIn]);

  /**
   * Which of these the shopper has booked themselves. "Booked" is only a
   * useful word when it is your own booking — somebody else's is just a few
   * days off the calendar, not a closed door.
   */
  useEffect(() => {
    if (!signedIn) { setMyBooked(new Set()); return undefined; }
    let cancelled = false;
    myBookings()
      .then((rows) => {
        if (cancelled) return;
        const live = rows.filter((b) => !['cancelled', 'returned', 'refunded'].includes(b.status));
        setMyBooked(new Set(live.map((b) => b.vehicleId)));
      })
      .catch(() => { /* a nicety, never a blocker */ });
    return () => { cancelled = true; };
  }, [signedIn]);

  /**
   * Every way into a checkout comes through here. Ordering, booking and
   * enquiring all need an account, so a signed-out shopper is asked first —
   * before they have typed anything — the same way saving a car already works.
   */
  const act = useCallback((vehicle, action, extra) => {
    if (!signedIn) { setPendingAct({ vehicle, action, ...extra }); setAuthOpen(true); return; }
    setCheckout({ vehicle, action, ...extra });
  }, [signedIn]);

  // Sign-in finishing only *starts* a session refresh up in App — it lands a
  // render later. Opening the checkout the moment the sheet closes would mount
  // it with the old signed-out session: empty email, and a second sign-in
  // prompt at the end. So this waits for the session to actually be there.
  useEffect(() => {
    if (signedIn && pendingAct) { setCheckout(pendingAct); setPendingAct(null); }
  }, [signedIn, pendingAct]);

  // The assistant hands over a car + action (and dates, for a hire) once a
  // customer has settled on one in chat. This goes through the same `act()`
  // every "Buy now"/"Rent now" button already uses — same sign-in gate, same
  // checkout — the assistant just pre-fills what a human would have typed.
  const onAssistantOffer = useCallback((offer) => {
    const vehicle = vehicles.find((v) => v.id === offer.vehicleId);
    if (!vehicle) { toast("That car isn't available anymore. Have a look at the listings.", 'error'); return; }
    setMode(offer.action === 'rent' ? 'rent' : 'sale');
    // Everything the chat settled — hire dates, a test-drive slot, what the
    // visitor said it's for — arrives filled in, still theirs to change.
    act(vehicle, offer.action, {
      from: offer.action === 'rent' ? offer.from || '' : '',
      to: offer.action === 'rent' ? offer.to || '' : '',
      driveAt: offer.action === 'test_drive' ? offer.driveAt || '' : '',
      note: offer.note || '',
    });
  }, [vehicles, act]);

  // A photo card in the chat opens the full listing — on the side of the car
  // that exists, when it's only for sale or only for hire.
  const onAssistantCar = useCallback((vehicle, side) => {
    if (vehicle.forSale && !vehicle.forRent) setMode('sale');
    else if (vehicle.forRent && !vehicle.forSale) setMode('rent');
    else if (side === 'rent' || side === 'sale') setMode(side);   // the side the chat was about
    setDetail(vehicle);
  }, []);

  const toggleFav = useCallback((id) => {
    if (!signedIn) { setAuthOpen(true); return; }
    setFavs((prev) => {
      const next = new Set(prev);
      const had = next.has(id);
      if (had) next.delete(id); else next.add(id);
      (had ? unsaveVehicle(id) : saveVehicle(id)).catch(() => {});
      return next;
    });
  }, [signedIn]);

  // Sale and hire are separate offers on a vehicle, so a car shows up in the
  // Buy column, the Rent column, or both, exactly as the dealer set it.
  const inMode = useCallback(
    (v) => (mode === 'rent'
      ? (v.forRent ?? v.dailyRate != null) && Number(v.dailyRate) > 0
      : (v.forSale ?? v.price != null) && Number(v.price) > 0),
    [mode]
  );

  const bodyTypes = useMemo(
    () => [...new Set(vehicles.filter(inMode).map((v) => v.bodyType))].sort(),
    [vehicles, inMode]
  );

  // Conditions only filter what is for sale, and only when the stock has more
  // than one of them: a chip row with a single chip is just a label.
  const conditions = useMemo(() => {
    if (mode === 'rent') return [];
    const have = new Set(vehicles.filter(inMode).map((v) => v.condition).filter(Boolean));
    const known = conditionsFor(dealership?.currency).filter((c) => have.has(c));
    const rest = [...have].filter((c) => !known.includes(c)).sort();
    const all = [...known, ...rest];
    return all.length > 1 ? all : [];
  }, [vehicles, inMode, mode, dealership]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    let rows = vehicles.filter(inMode).filter((v) => {
      const hitsSearch = !term
        || v.name.toLowerCase().includes(term)
        || v.brand.toLowerCase().includes(term)
        || v.bodyType.toLowerCase().includes(term);
      const hitsBody = !body || v.bodyType === body;
      const hitsCond = !cond || mode === 'rent' || v.condition === cond;
      const hitsFav = !showFavsOnly || favs.has(v.id);
      return hitsSearch && hitsBody && hitsCond && hitsFav;
    });

    const priceOf = (v) => Number(mode === 'rent' ? v.dailyRate : v.price) || 0;
    const by = {
      'price-asc': (a, b) => priceOf(a) - priceOf(b),
      'price-desc': (a, b) => priceOf(b) - priceOf(a),
      'year-desc': (a, b) => b.year - a.year,
      'miles-asc': (a, b) => (a.mileage || 0) - (b.mileage || 0),
      featured: (a, b) => Number(b.featured) - Number(a.featured),
    }[sort];
    rows = [...rows].sort(by);

    // Whatever the sort, anything unavailable sinks to the bottom.
    return rows.sort((a, b) => Number(isOut(a, held[a.id], mode)) - Number(isOut(b, held[b.id], mode)));
  }, [vehicles, inMode, q, body, cond, sort, showFavsOnly, favs, mode, held]);

  // A change to any of these makes it a different list, so paging starts over.
  const paged = usePaged(shown, `${mode}|${q}|${body}|${cond}|${sort}|${showFavsOnly}`);

  const priceRange = useMemo(() => {
    const live = vehicles.filter(inMode).filter((v) => !isOut(v, held[v.id], mode));
    if (!live.length) return null;
    const values = live.map((v) => Number(mode === 'rent' ? v.dailyRate : v.price) || 0);
    return Math.min(...values);
  }, [vehicles, inMode, mode, held]);

  const currency = dealership?.currency || 'USD';

  if (loading) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Opening storefront…" /></div>;

  if (missing) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <Empty
          icon="🔍"
          title="No dealership at that address"
          message={`Nothing is published at ${hostSlug() ? window.location.host : `/d/${slug}`}. It may have been renamed or closed.`}
          action={<Link to={mainHref('/')} className="btn btn-primary">Back to {brand()}</Link>}
        />
      </div>
    );
  }

  // A lapsed subscription takes the storefront down quietly. The database has
  // already hidden the listings; this is so a visitor gets a sentence instead
  // of an empty shop, and it says nothing about money — that is between the
  // dealership and Forecourt. The owner and platform staff see the same page
  // as everyone else, plus one line explaining why, because a dealer checking
  // their own storefront should see exactly what their customers see.
  if (isLapsed(dealership)) {
    const theirs = session?.admin || (Boolean(session?.dealershipId) && session.dealershipId === dealership.id);
    const why = planState(dealership).state;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <Empty
          icon="🌙"
          title={`${dealership.name} isn’t open right now`}
          message={
            !theirs
              ? 'This showroom isn’t taking enquiries at the moment. Do check back soon.'
              : why === 'cancelled'
                ? 'You cancelled your subscription, so customers see this page instead of your cars. Switch it back on in your dashboard and the storefront returns straight away. Nothing has been deleted.'
                : why === 'unpaid'
                  ? 'Customers see this page until your plan is paid for. Pay for it in your dashboard, or move to Free, and your storefront opens straight away.'
                  : 'Your plan has run out, so customers see this page instead of your cars. Renew in your dashboard and your storefront is back straight away. Nothing has been deleted.'
          }
          action={
            theirs
              ? <Link to="/dashboard/billing" className="btn btn-primary">
                  {why === 'cancelled' ? 'Turn it back on' : why === 'unpaid' ? 'Pay for your plan' : 'Renew your plan'}
                </Link>
              : <Link to={mainHref('/')} className="btn btn-primary">Browse other dealerships</Link>
          }
        />
      </div>
    );
  }

  const both = dealership.modes.sale && dealership.modes.rent;
  const rentOnly = !dealership.modes.sale && dealership.modes.rent;

  // You cannot buy a car from yourself. Without this a dealer signed in on the
  // same browser gets a checkout prefilled with their own email, and an order
  // in their own dashboard.
  const isOwner = Boolean(session?.dealershipId) && session.dealershipId === dealership.id;
  const contacts = contactLinks(dealership);

  return (
    <div className="store">
      {isOwner && (
        <div className="preview-bar-top">
          <span>Preview: this is your storefront, seen the way a customer sees it.</span>
          <Link to="/dashboard/inventory" className="btn btn-sm">Back to your dashboard</Link>
        </div>
      )}
      {/* ── Nav ─────────────────────────────────────────────── */}
      <header className="store-nav">
        <div className="wrap store-nav-in">
          <div className="store-brand">
            <Mark dealership={dealership} className="store-logo" />
            <div style={{ minWidth: 0 }}>
              <div className="store-brand-name">{dealership.name}</div>
              <div className="store-brand-city">{dealership.city}</div>
            </div>
          </div>

          <nav className="store-nav-links">
            <a className="store-nav-link on" href="#inventory">Inventory</a>
            {contacts.length > 0 && (
              <button type="button" className="store-nav-link" onClick={() => setContactOpen(true)}>Contact</button>
            )}
          </nav>

          {/* Stays put on a phone, where the links above are hidden — most
              people shopping for a car are holding one. */}
          <div className="store-nav-acts">
            {signedIn ? (
              <>
                <Link to="/account/orders" className="btn btn-ghost btn-sm nav-orders">Orders</Link>
                <Link to="/account" className="icon-pill" title={session.email} aria-label="Your account">
                  <IUser />
                </Link>
              </>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setAuthOpen(true)}>Sign in</button>
            )}

            {contacts.length > 0 && (
              <button type="button" className="icon-pill nav-contact" onClick={() => setContactOpen(true)}
                aria-label={`Contact ${dealership.name}`} title="Contact">
                <IPhone />
              </button>
            )}

            <button
              className={`icon-pill${showFavsOnly ? ' on' : ''}`}
              onClick={() => setShowFavsOnly((v) => !v)}
              aria-pressed={showFavsOnly}
              title={showFavsOnly ? 'Show everything' : 'Show saved only'}
            >
              <IHeart filled={favs.size > 0} />
              {favs.size > 0 && <span className="count-dot">{favs.size}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="store-hero">
        <div className="wrap">
          <div className="eyebrow">
            {dealership.heroEyebrow || (rentOnly ? 'Vehicle rental' : both ? 'Buy or rent' : 'Car sales')}
          </div>
          <h1>{dealership.heroTitle || dealership.name}</h1>
          <p className="store-hero-sub">{dealership.heroBlurb || dealership.tagline}</p>

          <div className="store-hero-meta">
            <div>
              <div className="hero-stat-n mono">{vehicles.filter((v) => !isOut(v, held[v.id], mode)).length}</div>
              <div className="hero-stat-l">{rentOnly ? 'In the fleet' : 'In stock'}</div>
            </div>
            {priceRange != null && (
              <div>
                <div className="hero-stat-n mono">{compactMoney(priceRange, currency)}{mode === 'rent' ? '/day' : ''}</div>
                <div className="hero-stat-l">Starting from</div>
              </div>
            )}
            <div>
              <div className="hero-stat-n">{dealership.phone}</div>
              <div className="hero-stat-l">Call the desk</div>
            </div>
          </div>

          {dealership.highlights?.length > 0 && (
            <div className="usps">
              {dealership.highlights.filter(Boolean).map((h) => (
                <span className="usp" key={h}><ICheck />{h}</span>
              ))}
            </div>
          )}

          {both && (
            <div className="mode-switch" style={{ marginTop: 26 }}>
              <button className={`mode-btn${mode === 'sale' ? ' on' : ''}`} onClick={() => { setMode('sale'); setBody(''); setCond(''); }}>Buy</button>
              <button className={`mode-btn${mode === 'rent' ? ' on' : ''}`} onClick={() => { setMode('rent'); setBody(''); setCond(''); }}>Rent</button>
            </div>
          )}
        </div>
      </section>

      {/* ── Filters ─────────────────────────────────────────── */}
      <div className="filters" id="inventory">
        <div className="wrap filters-in">
          <div className={`search-box${q ? ' has-q' : ''}`}>
            <ISearch />
            <input className="input" placeholder={phone ? 'Make or model…' : 'Search make, model or body style…'}
              value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          </div>
          <div className="select-box">
            <ICar />
            <select className="input" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body type">
              <option value="">{phone ? 'All types' : 'All body types'}</option>
              {bodyTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="select-box">
            <ISort />
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{phone ? s.short : s.label}</option>)}
            </select>
          </div>
        </div>
        {conditions.length > 0 && (
          <div className="wrap cond-chips" role="group" aria-label="Condition">
            <button className={`cond-chip${!cond ? ' on' : ''}`} aria-pressed={!cond} onClick={() => setCond('')}>All</button>
            {conditions.map((c) => (
              <button key={c} className={`cond-chip${cond === c ? ' on' : ''}`} aria-pressed={cond === c} onClick={() => setCond(cond === c ? '' : c)}>
                {phone ? shortCondition(c) : c}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Grid ────────────────────────────────────────────── */}
      <main className="wrap" style={{ flex: 1 }} ref={gridTop}>
        {shown.length === 0 ? (
          <Empty
            icon={showFavsOnly ? '💙' : '🔎'}
            title={showFavsOnly ? 'Nothing saved yet' : 'No matches'}
            message={showFavsOnly
              ? 'Tap the heart on a vehicle to keep it here.'
              : 'Try a different search, or clear the filters.'}
            action={(q || body || cond || showFavsOnly) && (
              <button className="btn btn-ghost" onClick={() => { setQ(''); setBody(''); setCond(''); setShowFavsOnly(false); }}>
                Clear filters
              </button>
            )}
          />
        ) : (
          <>
            <div className="v-grid">
              {paged.slice.map((v) => (
                <VehicleCard
                  key={v.id}
                  vehicle={v}
                  dealership={dealership}
                  held={held[v.id] || 0}
                  mine={myBooked.has(v.id)}
                  isOwner={isOwner}
                  mode={mode}
                  isFav={favs.has(v.id)}
                  onFav={toggleFav}
                  onOpen={setDetail}
                  onAct={act}
                />
              ))}
            </div>
            <Pager
              {...paged}
              label={mode === 'rent' ? 'to hire' : 'cars'}
              onMove={() => gridTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
          </>
        )}
      </main>

      {/* ── In their own words ──────────────────────────────── */}
      {(dealership.aboutBody || dealership.hours || dealership.address) && (
        <section className="store-about">
          <div className="wrap store-about-in">
            {dealership.aboutBody && (
              <div>
                <h2 className="about-h">{dealership.aboutTitle || `About ${dealership.name}`}</h2>
                <p className="about-p">{dealership.aboutBody}</p>
              </div>
            )}
            <div className="about-facts">
              {dealership.address && (
                <div className="about-fact">
                  <span className="about-fact-k"><IGlobe />Where to find us</span>
                  <span>{dealership.address}</span>
                </div>
              )}
              {dealership.hours && (
                <div className="about-fact">
                  <span className="about-fact-k"><ICal />Opening hours</span>
                  <span>{dealership.hours}</span>
                </div>
              )}
              {(mode === 'rent' ? dealership.rentalTerms : dealership.saleTerms) && (
                <div className="about-fact">
                  <span className="about-fact-k"><ICheck />{mode === 'rent' ? 'Hire terms' : 'Every car comes with'}</span>
                  <span>{mode === 'rent' ? dealership.rentalTerms : dealership.saleTerms}</span>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="store-foot">
        <div className="wrap">
          <div className="store-foot-top">
            <div className="store-foot-id">
              <div className="store-foot-name">{dealership.name}</div>
              <div>{dealership.address || dealership.city}</div>
              {dealership.hours && <div>{dealership.hours}</div>}
            </div>

            {/* Just the icons here — the names and numbers are in the Contact
                sheet. Each still says what it is on hover and to a screen reader. */}
            {contacts.length > 0 && (
              <div className="store-foot-icons">
                {contacts.map(({ key, label, href, display, Icon, external }) => (
                  <a key={key} href={href} className="store-foot-icon"
                    aria-label={`${label}: ${display}`} title={`${label}: ${display}`}
                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                    <Icon width={17} height={17} />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="store-foot-bar">
            <span>© {new Date().getFullYear()} {dealership.name}</span>
            <nav className="store-foot-legal" aria-label="Legal">
              <Link to="/terms" className="link-quiet">Terms</Link>
              <Link to="/privacy" className="link-quiet">Privacy</Link>
              <Link to={mainHref('/')} className="powered"><BrandMark size={12} />Powered by {brand()}</Link>
            </nav>
          </div>
        </div>
      </footer>

      {detail && (
        <VehicleDetail
          vehicle={detail}
          dealership={dealership}
          held={held[detail.id] || 0}
          isOwner={isOwner}
          mode={mode}
          isFav={favs.has(detail.id)}
          onFav={toggleFav}
          onAct={(v, action) => { setDetail(null); act(v, action); }}
          onClose={() => setDetail(null)}
        />
      )}

      {contactOpen && (
        <Modal
          title={`Contact ${dealership.name}`}
          subtitle="Pick whichever suits you."
          onClose={() => setContactOpen(false)}
        >
          <div className="contact-list">
            {contacts.map(({ key, label, href, display, Icon, external }) => (
              <a key={key} href={href} className="store-contact"
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                <span className="store-contact-ic"><Icon width={16} height={16} /></span>
                <span className="store-contact-t">
                  <span className="store-contact-k">{label}</span>
                  <strong>{display}</strong>
                </span>
              </a>
            ))}
          </div>
          {(dealership.address || dealership.hours) && (
            <div className="contact-where">
              {dealership.address && <div><IGlobe width={14} height={14} />{dealership.address}</div>}
              {dealership.hours && <div><ICal width={14} height={14} />{dealership.hours}</div>}
            </div>
          )}
        </Modal>
      )}

      {authOpen && (
        <Modal
          title={pendingAct ? 'Sign in to carry on' : 'Your account'}
          subtitle={pendingAct
            ? `You need an account to ${pendingAct.action === 'rent' ? 'book' : pendingAct.action === 'enquiry' ? 'ask about' : 'go ahead with'} the ${pendingAct.vehicle.name}. It keeps your order and lets ${dealership.name} reach you.`
            : `Sign in, or create an account, to order or book from ${dealership.name}.`}
          onClose={() => { setAuthOpen(false); setPendingAct(null); }}
        >
          <CustomerAuth
            dealership={dealership}
            onDone={() => { setAuthOpen(false); onSession?.(); }}
          />
        </Modal>
      )}

      {/* Out of the way while a drawer or modal owns the screen. */}
      {assistantOn && planFor(dealership).assistant && !detail && !checkout && !authOpen && (
        <Assistant dealership={dealership} signedIn={signedIn} vehicles={vehicles} mode={mode}
          onOffer={onAssistantOffer} onOpenCar={onAssistantCar} />
      )}

      {checkout && (
        <CheckoutModal
          vehicle={checkout.vehicle}
          action={checkout.action}
          dealership={dealership}
          session={session}
          mode={mode}
          initialFrom={checkout.from || ''}
          initialTo={checkout.to || ''}
          initialDriveAt={checkout.driveAt || ''}
          initialNote={checkout.note || ''}
          onClose={() => setCheckout(null)}
          onDone={refreshAvailability}
        />
      )}
    </div>
  );
}
