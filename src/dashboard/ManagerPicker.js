import { brand } from '../lib/brand';
import Mark from '../components/Mark';
import { IArrow, ILogout } from '../components/Icons';
import { tint } from '../lib/format';

/**
 * An account manager who looks after more than one dealership picks which
 * one to open. (With just one, the app opens it straight away.)
 */
export default function ManagerPicker({ session, onPick, onSignOut }) {
  const list = session.manages || [];
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ width: '100%', maxWidth: 460, padding: 24 }}>
        <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>The dealerships you look after</div>
        <p className="hint" style={{ marginTop: 4 }}>
          You are signed in as {session.email}, an account manager at {brand()}. Pick one to open.
        </p>
        <div style={{ display: 'grid', gap: 9, marginTop: 16 }}>
          {list.map((d) => (
            <button key={d.id} type="button" className="side-link"
              style={{ border: '1px solid var(--border)', padding: 12, borderRadius: 'var(--r-sm)' }}
              onClick={() => onPick(d.id)}>
              <Mark dealership={d} className="store-card-mark"
                style={{ width: 34, height: 34, fontSize: 16, background: tint(d.accent, 0.12), color: d.accent }} />
              <span style={{ textAlign: 'left', minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 650 }}>{d.name}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', textTransform: 'capitalize' }}>
                  {[d.city, `${d.plan} plan`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}><IArrow /></span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-quiet btn-sm" style={{ marginTop: 14 }} onClick={onSignOut}>
          <ILogout />Sign out
        </button>
      </div>
    </div>
  );
}
