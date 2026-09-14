import { useState, useEffect, useCallback } from 'react';
import { listBlocks, addBlock, removeBlock } from '../backend';
import { Spinner, toast } from '../components/Ui';
import { IPlus, ITrash } from '../components/Icons';
import { today, addDays, shortDate } from '../lib/format';

/**
 * Dates this vehicle cannot go out: servicing, an MOT, a hire booked over the
 * phone. Storefront availability is derived, so blocking a range here is all it
 * takes — the date picker refuses those days and the booking form agrees,
 * without anything having to be marked out of stock.
 */
export default function BlockedDates({ vehicleId }) {
  const [rows, setRows] = useState([]);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(addDays(today(), 1));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { setRows(await listBlocks(vehicleId)); } catch (err) { toast(err.message, 'error'); }
    setLoading(false);
  }, [vehicleId]);

  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (new Date(to) < new Date(from)) { toast('The end date comes after the start', 'error'); return; }
    setBusy(true);
    try {
      await addBlock({ vehicleId, from, to, reason: reason.trim() });
      setReason('');
      await load();
      toast('Those dates are blocked', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  const drop = async (id) => {
    setBusy(true);
    try { await removeBlock(id); await load(); } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  return (
    <div className="blocks">
      <div className="form-sec-h">Dates this one cannot go out</div>
      <div className="form-sec-s">
        Servicing, an MOT, a hire someone booked over the phone. Customers simply
        cannot pick these days.
      </div>

      {loading ? <Spinner size={16} /> : rows.length > 0 && (
        <div className="block-list">
          {rows.map((b) => (
            <div className="block-row" key={b.id}>
              <span className="block-when">{shortDate(b.from)} → {shortDate(b.to)}</span>
              <span className="block-why">{b.reason || 'Unavailable'}</span>
              <button type="button" className="mini danger" onClick={() => drop(b.id)}
                disabled={busy} title="Unblock these dates"><ITrash /></button>
            </div>
          ))}
        </div>
      )}

      <div className="block-add">
        <input className="input" type="date" value={from} min={today()}
          onChange={(e) => setFrom(e.target.value)} disabled={busy} aria-label="Blocked from" />
        <input className="input" type="date" value={to} min={from}
          onChange={(e) => setTo(e.target.value)} disabled={busy} aria-label="Blocked until" />
        <input className="input" value={reason} placeholder="Why? (optional)"
          onChange={(e) => setReason(e.target.value)} disabled={busy} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={busy}>
          {busy ? <Spinner size={14} /> : <><IPlus />Block</>}
        </button>
      </div>
    </div>
  );
}
