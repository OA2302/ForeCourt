import { useState, useEffect } from 'react';
import { brand } from '../lib/brand';
import { planMoney, planPrice } from '../lib/planPricing';
import { listDealerships, listVehicles, PLANS, LIVE, resetDemo } from '../backend';
import { Link, navigate } from '../lib/router';
import {
  IStore, ICar, IKey, ICog, IChart, IGlobe, ICheck, IArrow, IShield, IExternal,
} from '../components/Icons';
import { money, tint, inkOn } from '../lib/format';
import { isOut } from '../components/Availability';
import { planFor, visibleIds } from '../lib/plans';
import Mark from '../components/Mark';
import SignupModal from './SignupModal';
import SignIn from './SignIn';

const FEATURES = [
  { icon: <IStore />, h: 'A storefront of your own', p: `Give your dealership its own address, colours and logo. Customers see your dealership, not ${brand()}.` },
  { icon: <ICar />, h: 'Sell, rent, or both', p: 'List vehicles for sale, for rent, or both. Set a sale price, a daily rental rate, or different options for different vehicles.' },
  { icon: <ICog />, h: 'Keep your stock private', p: 'Customers see whether a vehicle is available. Only your team sees your actual stock levels.' },
  { icon: <IChart />, h: 'Orders in one place', p: 'Sales and rental bookings land in one dashboard, with statuses you control.' },
  { icon: <IGlobe />, h: 'Nothing to install', p: 'Your storefront is live the moment you save. No hosting, no builds, no plugins.' },
  { icon: <IShield />, h: 'Your data stays yours', p: 'Each dealership gets its own secure workspace. Your inventory, orders, bookings and customer details stay private.' },
];

const STEPS = [
  { h: 'Claim your address', p: 'Pick your dealership name and web address. That’s the whole signup.' },
  { h: 'Add your vehicles', p: 'Photos, specs, prices or daily rates, and how many you have available.' },
  { h: 'Share your link', p: 'Send customers your storefront. Sales and bookings come straight back to your dashboard.' },
];

export default function Landing({ anchor, session }) {
  const [stores, setStores] = useState([]);
  const [counts, setCounts] = useState({});
  const [signup, setSignup] = useState(null);
  const [signIn, setSignIn] = useState(false);

  useEffect(() => {
    document.title = `${brand()} — storefronts for car dealerships`;
    listDealerships().then(async (list) => {
      const open = list.filter((d) => d.status === 'active');
      setStores(open);
      const all = await listVehicles();
      setCounts(
        open.reduce((acc, d) => {
          const mine = all.filter((v) => v.dealershipId === d.id && !isOut(v));
          // A plan's listing cap decides what a customer actually sees on the
          // storefront, so the count on the card has to respect it as well.
          const seen = visibleIds(mine, d);
          const shown = mine.filter((v) => seen.has(v.id));
          acc[d.id] = { live: shown.length, from: shown.length ? Math.min(...shown.map((v) => Number(v.price || v.dailyRate) || 0)) : 0 };
          return acc;
        }, {})
      );
    });
  }, []);

  useEffect(() => {
    if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
  }, [anchor]);

  return (
    <div className="mk">
      {!LIVE && (
        <div className="demo-bar">
          Running on <strong>demo data</strong> in your browser. Everything you change is saved locally.
          <button onClick={() => { resetDemo(); window.location.reload(); }}>Reset</button>
        </div>
      )}

      {/* ── Nav ─────────────────────────────────────────────── */}
      <header className="mk-nav">
        <div className="wrap mk-nav-in">
          <Link to="/" className="mk-logo">
            <span className="mk-logo-mark"><IStore /></span>{brand()}
          </Link>
          <nav className="mk-nav-links">
            <a className="mk-nav-a" href="#features">Features</a>
            <a className="mk-nav-a" href="#dealers">Live storefronts</a>
            <a className="mk-nav-a" href="#pricing">Pricing</a>
          </nav>
          <div className="mk-nav-cta">
            {session?.role === 'none' ? (
              <button className="btn btn-primary btn-sm" onClick={() => setSignup('free')}>
                Open your storefront<IArrow />
              </button>
            ) : session ? (
              <button className="btn btn-primary btn-sm" onClick={() => navigate(session.role === 'platform' ? '/platform' : '/dashboard/overview')}>
                Go to dashboard<IArrow />
              </button>
            ) : (
              <>
                <button className="btn btn-quiet btn-sm" onClick={() => setSignIn(true)}>Sign in</button>
                <button className="btn btn-primary btn-sm" onClick={() => setSignup('free')}>Start free</button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="mk-hero">
        <div className="wrap">
          <span className="mk-badge"><span className="pill-dot" style={{ background: 'var(--green)' }} />
            {stores.length} dealership{stores.length !== 1 ? 's' : ''} trading on {brand()}
          </span>
          <h1>Every dealership deserves a <em>proper storefront</em></h1>
          <p className="mk-hero-sub">
            {brand()} gives independent dealers a branded website to sell and rent vehicles online,
            while inventory, orders and bookings stay organised in one dashboard.
          </p>
          <div className="mk-hero-cta">
            <button className="btn btn-primary btn-lg" onClick={() => setSignup('free')}>Open your storefront<IArrow /></button>
            <a className="btn btn-ghost btn-lg" href="#dealers">See a live one</a>
          </div>
          <div className="mk-hero-note">Free plan, no card, ever · Paid plans get 31 days first</div>
        </div>
      </section>

      {/* ── Features ────────────────────────────────────────── */}
      <section className="mk-sec alt" id="features">
        <div className="wrap">
          <div className="mk-sec-hd">
            <div className="eyebrow">What you get</div>
            <h2 className="sec-title" style={{ marginTop: 8 }}>Built for how dealerships actually work</h2>
            <p className="sec-sub">Not a website builder. A place to run the lot.</p>
          </div>
          <div className="feat-grid">
            {FEATURES.map((f) => (
              <div className="feat-card" key={f.h}>
                <div className="feat-ic">{f.icon}</div>
                <div className="feat-h">{f.h}</div>
                <p className="feat-p">{f.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Steps ───────────────────────────────────────────── */}
      <section className="mk-sec">
        <div className="wrap">
          <div className="mk-sec-hd">
            <div className="eyebrow">How it works</div>
            <h2 className="sec-title" style={{ marginTop: 8 }}>Three steps to get online</h2>
          </div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div key={s.h}>
                <div className="step-n">{i + 1}</div>
                <div className="step-h">{s.h}</div>
                <p className="step-p">{s.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Live storefronts ────────────────────────────────── */}
      <section className="mk-sec alt" id="dealers">
        <div className="wrap">
          <div className="mk-sec-hd">
            <div className="eyebrow">Live on {brand()}</div>
            <h2 className="sec-title" style={{ marginTop: 8 }}>Real storefronts, running right now</h2>
            <p className="sec-sub">
              Every one is powered by {brand()}, but branded for the dealership behind it. Open any of them.
              {stores.some((d) => d.isDemo) && ' The ones marked Demo are ours, one on each plan, so you can see what a Free storefront looks like next to a Scale one.'}
            </p>
          </div>

          <div className="store-cards">
            {stores.map((d) => {
              const c = counts[d.id] || { live: 0, from: 0 };
              return (
                <div className="store-card" key={d.id}>
                  <div className="store-card-top">
                    <Mark
                      dealership={d}
                      className="store-card-mark"
                      style={{ background: tint(d.accent, 0.12), color: d.accent, border: `1px solid ${tint(d.accent, 0.28)}` }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className="store-card-name">{d.name}</div>
                      <div className="store-card-city">{d.city}</div>
                    </div>
                  </div>
                  <p className="store-card-tag">{d.tagline}</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {d.isDemo && (
                      <>
                        <span className="pill pill-amber">Demo</span>
                        <span className="pill pill-accent">{planFor(d).name}</span>
                      </>
                    )}
                    {d.modes.sale && <span className="pill pill-grey">Sales</span>}
                    {d.modes.rent && <span className="pill pill-grey">Rentals</span>}
                    <span className="pill pill-grey">{c.live} available</span>
                  </div>
                  <div className="store-card-ft">
                    <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {c.from > 0 && <>from <strong style={{ color: 'var(--ink)' }}>{money(c.from, { currency: d.currency })}</strong>{d.modes.rent && !d.modes.sale ? '/day' : ''}</>}
                    </span>
                    <Link
                      to={`/d/${d.slug}`}
                      className="btn btn-sm"
                      style={{ background: d.accent, color: inkOn(d.accent) }}
                    >
                      View storefront<IExternal />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Pricing ─────────────────────────────────────────── */}
      <section className="mk-sec" id="pricing">
        <div className="wrap">
          <div className="mk-sec-hd">
            <div className="eyebrow">Pricing</div>
            <h2 className="sec-title" style={{ marginTop: 8 }}>Pay for the size of your lot</h2>
            <p className="sec-sub">Every plan includes the storefront, the dashboard and unlimited orders. Start free, change or cancel whenever.</p>
          </div>

          <div className="price-grid">
            {Object.values(PLANS).map((p) => (
              <div className={`price-card${p.id === 'growth' ? ' hot' : ''}`} key={p.id}>
                {p.id === 'growth' && <span className="price-flag">Most popular</span>}
                <div className="price-n">{p.name}</div>
                <div className="price-v mono">
                  {p.price === 0 ? 'Free' : planMoney(p.id)}
                  {planPrice(p.id) > 0 && <span> /mo</span>}
                </div>
                <div className="plan-feats">
                  {p.features.map((f) => <span className="plan-feat" key={f}><ICheck />{f}</span>)}
                </div>
                <button
                  className={`btn btn-block ${p.id === 'growth' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ marginTop: 'auto' }}
                  onClick={() => setSignup(p.id)}
                >
                  {p.price === 0 ? 'Start free' : `Start on ${p.name}`}
                </button>
                {/* The thing that makes "nothing to pay today" true, said where
                    the person is deciding rather than buried in the terms. */}
                {planPrice(p.id) > 0 && (
                  <span className="hint" style={{ marginTop: 8, textAlign: 'center' }}>
                    First 31 days free. It asks for a card when they run out.
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────── */}
      <section className="mk-sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="cta-band">
            <h2>Put your dealership online today</h2>
            <p>Claim your address, add a few cars, and send customers the link. That's it.</p>
            <div style={{ marginTop: 24, display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-lg" onClick={() => setSignup('free')}>Open your storefront<IArrow /></button>
              <button className="btn btn-lg" style={{ color: '#fff', border: '1px solid rgba(255,255,255,.3)' }} onClick={() => setSignIn(true)}>
                {LIVE ? 'Sign in to your dashboard' : 'Sign in to a demo store'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="mk-foot">
        <div className="wrap mk-foot-in">
          <div className="mk-logo" style={{ fontSize: 14 }}>
            <span className="mk-logo-mark" style={{ width: 24, height: 24 }}><IStore /></span>{brand()}
          </div>
          <div>The platform behind every storefront on this page · {LIVE ? 'Supabase' : 'Demo mode'}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Link to="/terms" className="link-quiet">Terms</Link>
            <Link to="/privacy" className="link-quiet">Privacy</Link>
            <button className="btn btn-quiet btn-sm" onClick={() => navigate('/platform')}>
              <IKey />Platform console
            </button>
          </div>
        </div>
      </footer>

      {signup && <SignupModal plan={signup} session={session} onClose={() => setSignup(null)} />}
      {signIn && <SignIn stores={stores} onClose={() => setSignIn(false)} />}
    </div>
  );
}
