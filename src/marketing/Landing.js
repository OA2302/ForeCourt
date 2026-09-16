import { useState, useEffect } from 'react';
import { listDealerships, listVehicles, PLANS, LIVE, resetDemo } from '../backend';
import { Link, navigate } from '../lib/router';
import {
  IStore, ICar, IKey, ICog, IChart, IGlobe, ICheck, IArrow, IShield, IExternal,
} from '../components/Icons';
import { money, tint, inkOn } from '../lib/format';
import { isOut } from '../components/Availability';
import Mark from '../components/Mark';
import SignupModal from './SignupModal';
import SignIn from './SignIn';

const FEATURES = [
  { icon: <IStore />, h: 'A storefront of your own', p: 'Every dealership gets its own address, colour and mark. Customers see your brand, not ours.' },
  { icon: <ICar />, h: 'Sell, rent, or both', p: 'Flip a switch and the same listing takes a sale price, a daily rate, or each on different cars.' },
  { icon: <ICog />, h: 'Stock stays private', p: 'Shoppers see Available or Sold out. Only you see how many you actually hold.' },
  { icon: <IChart />, h: 'Orders in one place', p: 'Sales and rental bookings land in the same dashboard, each with a status you control.' },
  { icon: <IGlobe />, h: 'Nothing to install', p: 'Your storefront is live the moment you save. No hosting, no builds, no plugins.' },
  { icon: <IShield />, h: 'Tenants stay separate', p: 'Row-level security in Postgres keeps one dealership out of another dealership’s data.' },
];

const STEPS = [
  { h: 'Claim your address', p: 'Pick a name and a URL. That is the whole signup.' },
  { h: 'Add your vehicles', p: 'Photos, specs, price or daily rate, and how many you hold.' },
  { h: 'Send people the link', p: 'Orders and bookings come back to your dashboard.' },
];

export default function Landing({ anchor, session }) {
  const [stores, setStores] = useState([]);
  const [counts, setCounts] = useState({});
  const [signup, setSignup] = useState(null);
  const [signIn, setSignIn] = useState(false);

  useEffect(() => {
    document.title = 'Forecourt — storefronts for car dealerships';
    listDealerships().then(async (list) => {
      const open = list.filter((d) => d.status === 'active');
      setStores(open);
      const all = await listVehicles();
      setCounts(
        open.reduce((acc, d) => {
          const mine = all.filter((v) => v.dealershipId === d.id && !isOut(v));
          acc[d.id] = { live: mine.length, from: mine.length ? Math.min(...mine.map((v) => Number(v.price || v.dailyRate) || 0)) : 0 };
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
          Running on <strong>demo data</strong> in your browser — everything you change is saved locally.
          <button onClick={() => { resetDemo(); window.location.reload(); }}>Reset</button>
        </div>
      )}

      {/* ── Nav ─────────────────────────────────────────────── */}
      <header className="mk-nav">
        <div className="wrap mk-nav-in">
          <Link to="/" className="mk-logo">
            <span className="mk-logo-mark"><IStore /></span>Forecourt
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
            {stores.length} dealership{stores.length !== 1 ? 's' : ''} trading on Forecourt
          </span>
          <h1>Every dealership deserves a <em>proper storefront</em></h1>
          <p className="mk-hero-sub">
            Forecourt gives independent dealers a branded site to sell and rent vehicles from —
            with the inventory, orders and bookings handled behind it.
          </p>
          <div className="mk-hero-cta">
            <button className="btn btn-primary btn-lg" onClick={() => setSignup('free')}>Open your storefront<IArrow /></button>
            <a className="btn btn-ghost btn-lg" href="#dealers">See a live one</a>
          </div>
          <div className="mk-hero-note">Free to try · No card · Live in about a minute</div>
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
            <h2 className="sec-title" style={{ marginTop: 8 }}>Three steps to trading</h2>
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
            <div className="eyebrow">Live on Forecourt</div>
            <h2 className="sec-title" style={{ marginTop: 8 }}>Real storefronts, running right now</h2>
            <p className="sec-sub">Each one is the same platform wearing a different set of clothes. Open any of them.</p>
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
                      Visit<IExternal />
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
                  {p.price === 0 ? 'Free' : money(p.price)}
                  {p.price > 0 && <span> /mo</span>}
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
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────── */}
      <section className="mk-sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="cta-band">
            <h2>Put your lot online this afternoon</h2>
            <p>Claim an address, add a few cars, and send customers the link. That is the whole job.</p>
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
            <span className="mk-logo-mark" style={{ width: 24, height: 24 }}><IStore /></span>Forecourt
          </div>
          <div>Multi-tenant dealership platform · {LIVE ? 'Supabase' : 'Demo mode'}</div>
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
