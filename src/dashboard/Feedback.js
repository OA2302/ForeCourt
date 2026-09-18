import { useState } from 'react';
import { markFeedback } from '../backend';
import { Empty, toast } from '../components/Ui';
import { dateTime } from '../lib/format';

const TONE = { praise: 'green', complaint: 'red', suggestion: 'accent', other: 'grey' };
const LABEL = { praise: 'Praise', complaint: 'Complaint', suggestion: 'Suggestion', other: 'Feedback' };

/**
 * What customers chose to tell this dealership through the storefront
 * assistant. Only ever what they pressed Send on — the assistant drafts it,
 * the customer decides, and no conversation around it is kept.
 */
export default function Feedback({ rows, reload }) {
  const [view, setView] = useState('open');
  const [busy, setBusy] = useState(null);

  const shown = rows.filter((f) => (view === 'open' ? f.status !== 'archived' : f.status === 'archived'));
  const unread = rows.filter((f) => f.status === 'new').length;

  const mark = async (f, status) => {
    setBusy(f.id);
    try { await markFeedback(f.id, status); await reload(); }
    catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Feedback</div>
          <div className="sec-s">
            Sent by customers from your storefront assistant. {unread > 0 ? `${unread} new.` : 'Nothing new.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`btn btn-sm ${view === 'open' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView('open')}>Open</button>
          <button type="button" className={`btn btn-sm ${view === 'archived' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setView('archived')}>Archived</button>
        </div>
      </div>

      {shown.length === 0 ? (
        <Empty
          icon="💬"
          title={view === 'open' ? 'No feedback yet' : 'Nothing archived'}
          message={view === 'open'
            ? 'When a customer tells your assistant something and chooses to send it to you, it lands here.'
            : 'Feedback you archive moves here.'}
        />
      ) : (
        <div className="sec-bd" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shown.map((f) => (
            <div key={f.id} className={`fb-card${f.status === 'new' ? ' new' : ''}`}>
              <div className="spread">
                <span className={`pill pill-${TONE[f.category] || 'grey'}`}>{LABEL[f.category] || 'Feedback'}</span>
                <span className="hint">{dateTime(f.createdAt)}</span>
              </div>
              <p className="fb-body">{f.body}</p>
              <div className="fb-foot">
                <span className="hint">
                  {f.contact ? <>Reach them: <strong style={{ color: 'var(--ink-2)' }}>{f.contact}</strong></> : f.customerId ? 'From a signed-in customer' : 'Anonymous'}
                </span>
                <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                  {f.status === 'new' && (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy === f.id} onClick={() => mark(f, 'read')}>Mark read</button>
                  )}
                  {f.status !== 'archived'
                    ? <button type="button" className="btn btn-quiet btn-sm" disabled={busy === f.id} onClick={() => mark(f, 'archived')}>Archive</button>
                    : <button type="button" className="btn btn-quiet btn-sm" disabled={busy === f.id} onClick={() => mark(f, 'read')}>Restore</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
