import { useState, useEffect, useMemo } from 'react';
import { listAccounts, LIVE } from '../backend';
import { Link } from '../lib/router';
import { storeHref } from '../lib/site';
import { Empty, Spinner } from '../components/Ui';
import { ISearch } from '../components/Icons';
import { date } from '../lib/format';
import Pager, { usePaged } from '../components/Pager';

const TYPES = [
  { id: 'all', label: 'All' },
  { id: 'dealer', label: 'Dealers' },
  { id: 'customer', label: 'Customers' },
  { id: 'platform', label: 'Staff' },
];

const PILL = {
  dealer: ['pill-accent', 'Dealer'],
  dealer_pending: ['pill-amber', 'Dealer, not set up'],
  customer: ['pill-grey', 'Customer'],
  platform: ['pill-green', 'Staff'],
  closed: ['pill-red', 'Closed'],
};

/** "2 orders, 1 hire, 3 saved", leaving out what is none. */
const usage = (u) => [
  u.orders && `${u.orders} order${u.orders === 1 ? '' : 's'}`,
  u.bookings && `${u.bookings} hire${u.bookings === 1 ? '' : 's'}`,
  u.saved && `${u.saved} saved`,
].filter(Boolean).join(', ');

/** Which dealership the account belongs to, or the ones it has used. */
function Where({ a }) {
  if (a.role === 'dealer' || a.role === 'dealer_pending') {
    if (!a.dealershipName) return <span className="hint">No dealership yet</span>;
    return a.dealershipSlug
      ? <Link to={storeHref(a.dealershipSlug)}>{a.dealershipName}</Link>
      : <span>{a.dealershipName} <span className="hint">(waiting for email confirmation)</span></span>;
  }
  if (a.role === 'platform') return <span className="hint">The platform</span>;
  if (a.role === 'closed') return <span className="hint">Closed by the customer. Deleted 90 days after closing.</span>;
  return (
    <div style={{ display: 'grid', gap: 3 }}>
      {a.signedUpAt && <div>Signed up at {a.signedUpAt}</div>}
      {a.used.map((u) => (
        <div key={u.slug} style={{ fontSize: 12.5 }}>
          <Link to={storeHref(u.slug)}>{u.name}</Link> <span className="hint">· {usage(u)}</span>
        </div>
      ))}
      {!a.signedUpAt && !a.used.length && <span className="hint">Not used a dealership yet</span>}
    </div>
  );
}

/**
 * Everyone who has signed up, for platform staff: dealer or customer, and
 * which dealership. A dealer is the dealership they run; a customer is where
 * they signed up and every dealership they have ordered from, hired from or
 * saved a car at. Answers "who opened that dealership?" without the database.
 */
export default function Accounts() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    let gone = false;
    listAccounts()
      .then((r) => { if (!gone) setRows(r); })
      .catch((e) => { if (!gone) { setError(e.message); setRows([]); } });
    return () => { gone = true; };
  }, []);

  const counts = useMemo(() => {
    const c = { all: 0, dealer: 0, customer: 0, platform: 0 };
    for (const a of rows || []) {
      c.all += 1;
      c[a.role === 'dealer_pending' ? 'dealer' : a.role] = (c[a.role === 'dealer_pending' ? 'dealer' : a.role] || 0) + 1;
    }
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows || []).filter((a) => {
      if (type !== 'all' && (a.role === 'dealer_pending' ? 'dealer' : a.role) !== type) return false;
      if (!needle) return true;
      return [a.email, a.name, a.phone, a.dealershipName, a.signedUpAt, ...a.used.map((u) => u.name)]
        .some((s) => String(s || '').toLowerCase().includes(needle));
    });
  }, [rows, type, q]);

  const { slice, page, pages, setPage, size, total } = usePaged(shown, `${type}|${q}`);

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Accounts</div>
          <div className="sec-s">Everyone who has signed up: dealer or customer, and which dealership.</div>
        </div>
      </div>

      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="chips">
          {TYPES.map((t) => (
            <button key={t.id} type="button" className={`chip${type === t.id ? ' on' : ''}`} onClick={() => setType(t.id)}>
              {t.label}{rows ? ` · ${counts[t.id] || 0}` : ''}
            </button>
          ))}
        </div>
        <div className="search-box">
          <ISearch />
          <input className="input" placeholder="Search email, name or dealership…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {rows === null ? (
        <div style={{ display: 'grid', placeItems: 'center', padding: 28 }}><Spinner size={22} /></div>
      ) : error ? (
        <Empty icon="⚠️" title="Accounts could not load" message={`${error}. Re-run schema.sql if list_accounts is missing.`} />
      ) : !LIVE ? (
        <Empty icon="👤" title="No sign-ups in demo mode" message="The accounts list reads the live database's sign-ups." />
      ) : shown.length === 0 ? (
        <Empty icon="👤" title="No accounts" message={q || type !== 'all' ? 'Nothing matches that.' : 'Nobody has signed up yet.'} />
      ) : (
        <div className="sec-bd flush">
          <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="tbl stack">
              <thead>
                <tr><th>Account</th><th>Type</th><th>Dealership</th><th className="hide-md">Joined</th><th>Last signed in</th></tr>
              </thead>
              <tbody>
                {slice.map((a) => {
                  const [pill, label] = PILL[a.role] || PILL.customer;
                  return (
                    <tr key={a.id}>
                      <td className="wide">
                        <div style={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{a.name || a.email}</div>
                        {a.name && <div style={{ fontSize: 12, color: 'var(--muted)', overflowWrap: 'anywhere' }}>{a.email}</div>}
                        {a.phone && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.phone}</div>}
                      </td>
                      <td data-label="Type">
                        <span className={`pill ${pill}`}>{label}</span>
                        {!a.confirmed && <div className="hint" style={{ marginTop: 4 }}>Email not confirmed</div>}
                      </td>
                      <td data-label="Dealership"><Where a={a} /></td>
                      <td className="hide-md" data-label="Joined" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(a.createdAt)}</td>
                      <td data-label="Last signed in" style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>
                        {a.lastSignInAt ? date(a.lastSignInAt) : 'Never'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={page} pages={pages} setPage={setPage} total={total} size={size} label="accounts" />
        </div>
      )}
    </div>
  );
}
