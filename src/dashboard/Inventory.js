import { useState, useMemo, useEffect } from 'react';
import { addVehicle, updateVehicle, deleteVehicle, removePhoto, listWhatsappTaps, PLANS } from '../backend';
import { Empty, Confirm, toast } from '../components/Ui';
import { ISearch, IEdit, ITrash, IBolt, IPlus, ITag, IKey, IWhatsApp } from '../components/Icons';
import { distance } from '../lib/format';
import { moneyIn } from '../lib/money';
import { isOut } from '../components/Availability';
import { navigate } from '../lib/router';
import { visibleIds } from '../lib/plans';
import { imagesFor, stockFor } from '../lib/offer';
import { cardSrcSet } from '../lib/image';
import VehicleForm from './VehicleForm';

export default function Inventory({ dealership, vehicles, orders = [], bookings = [], reload }) {
  const [editing, setEditing] = useState(null);   // vehicle | 'new' | null
  const [confirm, setConfirm] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  // Sale and hire are different listings on the same car, so they get
  // different lists — a dealer working through the hire fleet should not be
  // scrolling past sale-only stock to do it.
  const [offer, setOffer] = useState('all');

  const modes = dealership.modes;
  const money = moneyIn(dealership.currency);

  // How many people opened a WhatsApp chat about each car in the last 30
  // days: which cars are getting talked about, beyond who filled in a form.
  const [chats, setChats] = useState({});
  useEffect(() => {
    let live = true;
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    listWhatsappTaps(dealership.id, since).then((rows) => {
      if (!live) return;
      const by = {};
      for (const r of rows) by[r.vehicleId] = (by[r.vehicleId] || 0) + r.taps;
      setChats(by);
    }).catch(() => {});
    return () => { live = false; };
  }, [dealership.id]);

  // Plans cap how much stock a storefront may carry. Hit it and the way out is
  // an upgrade, not a silent failure on save.
  const plan = PLANS[dealership.plan] || PLANS.free;
  const atCap = vehicles.length >= plan.listings;

  // Over the cap, only some listings actually reach the storefront — this is
  // which ones, so a row can say so rather than a dealer finding out by
  // counting their own inventory against a plan they may not have memorised.
  const visible = useMemo(() => visibleIds(vehicles, dealership), [vehicles, dealership]);

  const forSale = (v) => (v.forSale ?? v.price != null);
  const forRent = (v) => (v.forRent ?? v.dailyRate != null);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const mode = offer === 'hire' ? 'rent' : 'sale';
    return vehicles.filter((v) => {
      if (offer === 'sale' && !forSale(v)) return false;
      if (offer === 'hire' && !forRent(v)) return false;
      const hit = !term || v.name.toLowerCase().includes(term) || (v.brand || '').toLowerCase().includes(term);
      const out = isOut(v, 0, mode);
      const pass =
        filter === 'all' ? true
        : filter === 'live' ? !out
        : filter === 'out' ? out
        : filter === 'featured' ? v.featured
        : filter === 'demand' ? v.highDemand && !out
        : true;
      return hit && pass;
    });
  }, [vehicles, q, filter, offer]);

  const save = async (data) => {
    if (editing === 'new') {
      if (atCap) { toast(`The ${plan.name} plan stops at ${plan.listings} listings.`, 'error'); return; }
      await addVehicle({ ...data, dealershipId: dealership.id });
      toast('Vehicle added', 'success');
    } else {
      await updateVehicle(editing.id, data);
      toast('Vehicle updated', 'success');
    }
    setEditing(null);
    reload();
  };

  const patch = async (id, changes, message) => {
    setBusyId(id);
    try {
      await updateVehicle(id, changes);
      await reload();
      if (message) toast(message, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusyId(null);
  };

  const remove = async (v) => {
    await deleteVehicle(v.id);
    // Their photos are no use to anyone now.
    await Promise.all((v.images || []).map((url) => removePhoto(url).catch(() => {})));
    toast(`${v.name} removed`, 'info');
    setConfirm(null);
    reload();
  };

  /** Customers with an unfinished order or hire on this car. */
  const OPEN = ['pending', 'confirmed', 'deposit_paid', 'paid', 'active'];
  const waitingOn = (v) => [...orders, ...bookings]
    .filter((r) => r.vehicleId === v.id && OPEN.includes(r.status)).length;

  if (editing) {
    return (
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">{editing === 'new' ? 'Add a vehicle' : `Edit ${editing.name}`}</div>
            <div className="sec-s">{editing === 'new' ? 'It goes live on your storefront as soon as you save.' : 'Changes appear on the storefront immediately.'}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>← Back</button>
        </div>
        <div className="sec-bd">
          <VehicleForm
            initial={editing === 'new' ? null : editing}
            dealership={dealership}
            modes={modes}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        </div>
      </div>
    );
  }

  const live = vehicles.filter((v) => !isOut(v)).length;

  return (
    <>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Inventory</div>
            <div className="sec-s">{vehicles.length} listing{vehicles.length !== 1 ? 's' : ''} · {live} available · {vehicles.length - live} out</div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')} disabled={atCap}>
            <IPlus />Add vehicle
          </button>
        </div>

        {atCap && (
          <div className="notice">
            <span>
              You are using all <strong>{plan.listings}</strong> listings on the {plan.name} plan.
              Upgrade to add more, or take one off sale.
            </span>
            <button className="btn btn-sm btn-primary" onClick={() => navigate('/dashboard/billing')}>See plans</button>
          </div>
        )}

        {modes.sale && modes.rent && (
          <div className="form-tabs" style={{ margin: '0 18px' }}>
            {[
              { id: 'all', label: `Everything (${vehicles.length})` },
              { id: 'sale', label: `For sale (${vehicles.filter(forSale).length})`, icon: <ITag /> },
              { id: 'hire', label: `For hire (${vehicles.filter(forRent).length})`, icon: <IKey /> },
            ].map((t) => (
              <button key={t.id} type="button" className={`form-tab${offer === t.id ? ' on' : ''}`}
                onClick={() => setOffer(t.id)}>
                {t.icon}{t.label}
              </button>
            ))}
          </div>
        )}

        <div className="toolbar">
          <div className="search-box">
            <ISearch />
            <input className="input" placeholder="Search your inventory…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
            <option value="all">All listings</option>
            <option value="live">Available</option>
            <option value="out">Out of stock</option>
            <option value="featured">Featured</option>
            <option value="demand">High demand</option>
          </select>
        </div>

        {shown.length === 0 ? (
          <Empty
            icon="🚗"
            title={vehicles.length === 0 ? 'No listings yet' : 'Nothing matches'}
            message={vehicles.length === 0
              ? 'Add your first vehicle and it appears on your storefront straight away.'
              : 'Try a different search or filter.'}
            action={vehicles.length === 0
              ? <button className="btn btn-primary" onClick={() => setEditing('new')}>Add a vehicle</button>
              : <button className="btn btn-ghost" onClick={() => { setQ(''); setFilter('all'); }}>Clear filters</button>}
          />
        ) : (
          <div className="inv-grid">
            {shown.map((v) => {
              const out = isOut(v);
              const busy = busyId === v.id;
              const shot = imagesFor(v, offer === 'hire' ? 'rent' : 'sale')[0];
              return (
                <div key={v.id} className={`inv-card${out ? ' out' : ''}`}>
                  <div className="inv-shot">
                    {shot
                      ? <img src={shot} alt={v.name} loading="lazy" decoding="async" {...cardSrcSet(shot)} />
                      : <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><span className="empty-icon">🚗</span></div>}
                    <div className="inv-tags">
                      {v.featured && <span className="pill pill-accent">Featured</span>}
                      {v.highDemand && !out && <span className="pill pill-amber">High demand</span>}
                      {!visible.has(v.id) && (
                        <span className="pill pill-red" title={`Over your ${plan.name} plan's ${plan.listings}-listing limit`}>
                          Hidden from storefront
                        </span>
                      )}
                      <span className={`pill ${out ? 'pill-red' : 'pill-green'}`} style={{ marginLeft: 'auto' }}>
                        {out ? 'Out' : 'Live'}
                      </span>
                    </div>
                  </div>

                  <div className="inv-bd">
                    <div>
                      <div className="inv-name">{v.name}</div>
                      <div className="inv-meta">{v.year} · {v.bodyType} · {distance(v.mileage, dealership)}</div>
                      {chats[v.id] > 0 && (
                        <div className="inv-meta" title="People who opened a WhatsApp chat about this car, last 30 days">
                          <IWhatsApp width={12} height={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                          {chats[v.id]} WhatsApp chat{chats[v.id] === 1 ? '' : 's'} in 30 days
                        </div>
                      )}
                    </div>

                    <div className="inv-prices">
                      {v.forSale && v.price > 0 && (
                        <div>
                          <div className="inv-price-k"><ITag />Sale</div>
                          <div className="inv-price-v mono">{money(v.price)}</div>
                        </div>
                      )}
                      {v.forRent && v.dailyRate > 0 && (
                        <div>
                          <div className="inv-price-k"><IKey />Per day</div>
                          <div className="inv-price-v mono">{money(v.dailyRate)}</div>
                          {v.weeklyRate > 0 && <div className="inv-price-note">{money(v.weeklyRate)}/week</div>}
                        </div>
                      )}
                    </div>

                    {/* On the hire tab this steps the hire fleet, not the
                        forecourt count — they are separate numbers now. */}
                    {(() => {
                      const hire = offer === 'hire';
                      const field = hire ? 'rentStock' : 'stock';
                      const count = stockFor(v, hire ? 'rent' : 'sale');
                      return (
                        <div className="spread" style={{ marginTop: 'auto' }}>
                          <span className="inv-price-k">{hire ? 'Hire fleet' : 'Stock'}</span>
                          <div className="stepper">
                            <button className="step-btn" disabled={busy || count <= 0}
                              onClick={() => patch(v.id, { [field]: Math.max(0, count - 1) })}
                              aria-label="Decrease">−</button>
                            <span className="step-v mono">{count}</span>
                            <button className="step-btn" disabled={busy}
                              onClick={() => patch(v.id, { [field]: count + 1 })}
                              aria-label="Increase">+</button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="inv-acts">
                    <button className="btn btn-ghost btn-sm grow" onClick={() => setEditing(v)}><IEdit />Edit</button>
                    <button
                      className={`mini star${v.featured ? ' on' : ''}`}
                      onClick={() => patch(v.id, { featured: !v.featured }, v.featured ? 'Unfeatured' : 'Featured on storefront')}
                      disabled={busy}
                      title={v.featured ? 'Remove from featured' : 'Feature on storefront'}
                    >★</button>
                    <button
                      className={`mini${v.highDemand ? ' on' : ''}`}
                      onClick={() => patch(v.id, { highDemand: !v.highDemand }, v.highDemand ? 'Shoppers see “Available”' : 'Shoppers see the urgency tag')}
                      disabled={busy}
                      title={v.highDemand ? 'Stop showing the urgency tag' : 'Mark as high demand'}
                    ><IBolt /></button>
                    <button className="mini danger" onClick={() => setConfirm(v)} disabled={busy} title="Delete listing"><ITrash /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirm && (
        <Confirm
          title={`Delete ${confirm.name}?`}
          message={
            <>
              The listing disappears from your storefront right away, and past orders keep their record of it.
              {waitingOn(confirm) > 0 && (
                <>
                  <br /><br />
                  <strong>{waitingOn(confirm)} customer{waitingOn(confirm) !== 1 ? 's are' : ' is'} still waiting on this
                  car</strong>, an order or hire that isn’t finished yet. Deleting it doesn’t cancel theirs,
                  and you will still have to sort it out with them.
                </>
              )}
            </>
          }
          onConfirm={() => remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
