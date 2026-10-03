import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { IClose, ICheck, IHeart, IShield, IKey, ICal, ICard, ITag, IArrow, IShare } from '../components/Icons';
import { toast } from '../components/Ui';
import Availability, { isOut } from '../components/Availability';
import { distance, distanceUnit } from '../lib/format';
import { moneyIn } from '../lib/money';
import { rateCard, rentalTerms, financeQuote, depositDue, saleActions } from '../lib/pricing';
import WhatsAppLink, { carLink } from './WhatsAppLink';
import PhotoViewer from './PhotoViewer';
import { planFor } from '../lib/plans';
import { videoEmbedUrl } from '../lib/video';
import { imagesFor, descriptionFor, videoFor, stockFor } from '../lib/offer';

const IFuelPolicy = () => <ICheck />;

export default function VehicleDetail({
  vehicle, dealership, mode, held = 0, isOwner, isFav, onFav, onAct, onClose,
}) {
  const [i, setI] = useState(0);
  const [tab, setTab] = useState('details');
  const [viewing, setViewing] = useState(null);   // the photo open bigger, or null
  const images = imagesFor(vehicle, mode);
  const blurb = descriptionFor(vehicle, mode);
  const clip = videoFor(vehicle, mode);
  const out = isOut(vehicle, held, mode);
  const can = saleActions(dealership, vehicle);
  const rent = mode === 'rent';
  const money = moneyIn(dealership?.currency);

  // A hire has one way in — dates — so it keeps a single button and no tabs.
  // A sale has up to five, which is what made the old footer a wall.
  const showTabs = !rent && !out && !isOwner;

  const primary = can.reserve
    ? { action: 'reserve', icon: <IKey />, label: `Reserve · ${money(depositDue(dealership, vehicle.price))}` }
    : can.full
      ? { action: 'full', icon: <ICard />, label: `Buy now · ${money(vehicle.price)}` }
      : { action: 'enquiry', icon: <ITag />, label: 'Enquire about this' };

  /**
   * The gallery is a scroll-snap track rather than one <img> whose src gets
   * swapped. That is what makes it swipeable on a phone — the browser's own
   * touch scrolling, with its momentum and rubber-banding — and it slides on
   * a laptop for the same reason, since the arrows just scroll it. The index
   * follows the scroll position rather than driving it, so a swipe, an arrow,
   * a thumbnail and an arrow key all end up in the same place.
   */
  const track = useRef(null);
  const goTo = useCallback((n) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' });
  }, []);

  const prev = useCallback(() => goTo((i - 1 + images.length) % images.length), [goTo, i, images.length]);
  const next = useCallback(() => goTo((i + 1) % images.length), [goTo, i, images.length]);

  // Switching between the sale and hire photo sets is a different gallery.
  useEffect(() => {
    setI(0);
    if (track.current) track.current.scrollLeft = 0;
  }, [mode]);

  const onScroll = useCallback(() => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const n = Math.round(el.scrollLeft / el.clientWidth);
    setI((cur) => (n === cur ? cur : Math.max(0, Math.min(images.length - 1, n))));
  }, [images.length]);

  useEffect(() => {
    const h = (e) => {
      if (viewing !== null) return;   // the photo viewer has the keys while it is open
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && images.length > 1) prev();
      if (e.key === 'ArrowRight' && images.length > 1) next();
    };
    window.addEventListener('keydown', h);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prevOverflow; };
  }, [onClose, prev, next, images.length, viewing]);

  // A phone opens its own share menu (WhatsApp, status, messages). A laptop
  // mostly has none, so it copies the link and says so.
  const share = async () => {
    const url = carLink(dealership, vehicle);
    const title = [vehicle.year, vehicle.name].filter(Boolean).join(' ');
    if (navigator.share) {
      try { await navigator.share({ title, text: `${title} at ${dealership.name}`, url }); } catch { /* closed the menu */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied. Paste it anywhere to share this car.');
    } catch {
      window.prompt('Copy this link to share the car', url);
    }
  };

  /**
   * One scroll for the whole panel, so the photo moves out of the way and the
   * reading gets the screen. On the way down the tabs stop at the top, then
   * the car's name stops under them and stacks there while the rest carries
   * on beneath. The dock with WhatsApp and the buttons never moves.
   *
   * The tabs' height is measured, not assumed: a phone set to large text
   * makes them taller, and the name has to stop exactly under them.
   */
  const scroller = useRef(null);
  const tabsBar = useRef(null);
  const tabsMark = useRef(null);
  const nameMark = useRef(null);
  const [stickTop, setStickTop] = useState(0);
  const [stacked, setStacked] = useState(false);

  useLayoutEffect(() => {
    const el = tabsBar.current;
    if (!el) { setStickTop(0); return undefined; }
    const measure = () => setStickTop(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showTabs]);

  // Stacked once the name's marker, which never sticks, has gone past the
  // line the name stops at. Only then does the name get its shadow.
  const onBodyScroll = useCallback(() => {
    const box = scroller.current;
    const mark = nameMark.current;
    if (!box || !mark) return;
    const line = box.getBoundingClientRect().top + stickTop;
    const next = mark.getBoundingClientRect().bottom < line - 0.5;
    setStacked((cur) => (cur === next ? cur : next));
  }, [stickTop]);
  useEffect(() => { onBodyScroll(); }, [onBodyScroll, tab]);

  // A tab picked while scrolled down starts at its top, just under the tabs,
  // rather than somewhere in its middle.
  const pickTab = (next) => {
    setTab(next);
    const box = scroller.current;
    const mark = tabsMark.current;
    if (box && mark && box.scrollTop > mark.offsetTop) box.scrollTop = mark.offsetTop;
  };

  const specs = [
    ['Year', vehicle.year],
    ['Body', vehicle.bodyType],
    ['Mileage', distance(vehicle.mileage, dealership)],
    ['Transmission', vehicle.transmission],
    ['Fuel', vehicle.fuelType],
    ['Seats', vehicle.seats],
    vehicle.doors ? ['Doors', vehicle.doors] : null,
    vehicle.colour ? ['Colour', vehicle.colour] : null,
    vehicle.engine ? ['Engine', vehicle.engine] : null,
    !rent && vehicle.condition ? ['Condition', vehicle.condition] : null,
    !rent && vehicle.owners ? ['Owners', vehicle.owners] : null,
    !rent && vehicle.reg ? ['Reg / VIN', vehicle.reg] : null,
  ].filter(Boolean);

  const reduced = !rent && vehicle.wasPrice > 0 && vehicle.wasPrice > vehicle.price;
  const card = rent ? rateCard(vehicle) : [];
  const terms = rent ? rentalTerms(vehicle, dealership) : null;

  return (
    <>
      <div className="detail-scrim" onClick={onClose} />
      <aside className="detail" role="dialog" aria-modal="true" aria-label={vehicle.name}>
        <div ref={scroller} onScroll={onBodyScroll} style={{ '--stick-top': `${stickTop}px` }}
          className={`detail-scroll${showTabs ? ' has-tabs' : ''}${stacked ? ' stacked' : ''}`}>
          {/* Stuck to the top of the scroll, so it is always there to close the
              panel, and inside it, so it never sits on a laptop's scrollbar. */}
          <div className="detail-x-hold">
            <button className="detail-x" onClick={onClose} aria-label="Close"><IClose /></button>
          </div>
          <div className="detail-gal">
            {images.length > 0 ? (
              <div className="gal-track" ref={track} onScroll={onScroll}
                aria-roledescription="carousel" aria-label={`${vehicle.name}, ${images.length} photos`}>
                {images.map((src, n) => (
                  <div className="gal-slide" key={src + n} aria-hidden={n !== i}>
                    <button type="button" className="gal-open" onClick={() => setViewing(n)}
                      tabIndex={n === i ? 0 : -1} aria-label={`Show photo ${n + 1} bigger`}>
                      <img src={src} alt={`${vehicle.name}, view ${n + 1} of ${images.length}`}
                        loading={n === 0 ? 'eager' : 'lazy'} draggable={false} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><span className="empty-icon">🚗</span></div>
            )}

            {images.length > 1 && (
              <>
                <button className="gal-arrow gal-prev" onClick={prev} aria-label="Previous image">‹</button>
                <button className="gal-arrow gal-next" onClick={next} aria-label="Next image">›</button>
                <div className="gal-dots">
                  {images.map((_, n) => (
                    <button key={n} type="button" className={`gal-dot${n === i ? ' on' : ''}`}
                      onClick={() => goTo(n)} aria-label={`Photo ${n + 1} of ${images.length}`} />
                  ))}
                </div>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="detail-thumbs">
              {images.map((src, n) => (
                <button key={src + n} className={`thumb${n === i ? ' on' : ''}`} onClick={() => goTo(n)}
                  aria-label={`Show photo ${n + 1}`}>
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}

          <div ref={tabsMark} />
          {showTabs && (
            <div className="detail-tabs" ref={tabsBar}>
              <button type="button" className={`detail-tab${tab === 'details' ? ' on' : ''}`}
                onClick={() => pickTab('details')}>Details</button>
              <button type="button" className={`detail-tab${tab === 'options' ? ' on' : ''}`}
                onClick={() => pickTab('options')}>Ways to buy</button>
            </div>
          )}

          <div className="detail-body">
            {showTabs && tab === 'options' ? (
              <>
              <div className="detail-name-mark" ref={nameMark} />
              <h2 className="detail-name">{vehicle.name}</h2>
              <div className="opt-list">
                <p className="opt-intro">
                  Four ways to take this further with {dealership.name}. Nothing here commits you to the car.
                  The form asks for your details first.
                </p>

                {can.reserve && (
                  <button type="button" className="opt" onClick={() => onAct(vehicle, 'reserve')}>
                    <span className="opt-ic"><IKey /></span>
                    <span>
                      <strong>Reserve it · {money(depositDue(dealership, vehicle.price))}</strong>
                      <span className="hint">
                        {dealership.reserveRefundable === false ? 'A' : 'A refundable'} deposit takes it off the
                        market for {dealership.reserveHoldHours || 48} hours while you arrange the rest.
                      </span>
                    </span>
                  </button>
                )}

                {can.testDrive && (
                  <button type="button" className="opt" onClick={() => onAct(vehicle, 'test_drive')}>
                    <span className="opt-ic"><ICal /></span>
                    <span>
                      <strong>Book a test drive</strong>
                      <span className="hint">Pick a time; they confirm it or offer the nearest slot. Free.</span>
                    </span>
                  </button>
                )}

                {can.finance && (
                  <button type="button" className="opt" onClick={() => onAct(vehicle, 'finance')}>
                    <span className="opt-ic"><ICard /></span>
                    <span>
                      <strong>Apply for finance</strong>
                      <span className="hint">
                        Send them the deposit and term you want. A decision in principle, and no credit check yet.
                      </span>
                    </span>
                  </button>
                )}

                {can.full && (
                  <button type="button" className="opt" onClick={() => onAct(vehicle, 'full')}>
                    <span className="opt-ic"><ICard /></span>
                    <span>
                      <strong>Buy outright online · {money(vehicle.price)}</strong>
                      <span className="hint">Pay the full price now and arrange collection with them.</span>
                    </span>
                  </button>
                )}

                <button type="button" className="opt" onClick={() => onAct(vehicle, 'enquiry')}>
                  <span className="opt-ic"><ITag /></span>
                  <span>
                    <strong>Just ask a question</strong>
                    <span className="hint">No payment, no commitment. They get back to you by email.</span>
                  </span>
                </button>
              </div>
              </>
            ) : (
            <>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <Availability vehicle={vehicle} mode={mode} held={held} />
              {vehicle.featured && <span className="pill pill-accent">Featured</span>}
              <span className="pill pill-grey">{vehicle.bodyType}</span>
              {!rent && vehicle.warrantyMonths > 0 && (
                <span className="pill pill-green">{vehicle.warrantyMonths}-month warranty</span>
              )}
            </div>

            <div className="detail-name-mark" ref={nameMark} />
            <h2 className="detail-name">{vehicle.name}</h2>
            <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{vehicle.year} · {vehicle.brand}</div>

            <div className="detail-price mono">
              {rent ? money(vehicle.dailyRate) : money(vehicle.price)}
              {rent && <small> / day</small>}
              {reduced && <span className="detail-was">{money(vehicle.wasPrice)}</span>}
            </div>

            {blurb && <p className="detail-desc">{blurb}</p>}

            {/* If their plan no longer includes video, the file stays but stops
                showing — see downgradeConsequences() in lib/plans.js. */}
            {clip && planFor(dealership).video && (
              <>
                <div className="block-h">Walkaround video</div>
                <div className="video-preview">
                  {videoEmbedUrl(clip)
                    ? <iframe src={videoEmbedUrl(clip)} title={`${vehicle.name} walkaround`} allowFullScreen />
                    : <video src={clip} controls />}
                </div>
              </>
            )}

            {/* ── Rate card ─────────────────────────────────── */}
            {rent && card.length > 1 && (
              <>
                <div className="block-h">Rate card</div>
                <div className="rate-card">
                  {card.map((r) => (
                    <div className="rate-row" key={r.key}>
                      <span className="rate-k">{r.label}</span>
                      <span className="rate-v mono">{money(r.rate)}</span>
                      <span className="rate-note">
                        {r.days > 1 ? `${money(Math.round(r.perDay))} a day` : 'Standard rate'}
                        {r.saving > 0.02 && <em> · save {Math.round(r.saving * 100)}%</em>}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="rate-foot">
                  Longer hires are charged at the best rate automatically. Pick your dates and the quote does the maths.
                </p>
              </>
            )}

            {rent && terms && (
              <div className="terms-grid">
                {terms.deposit > 0 && <div><span>Security deposit</span><strong>{money(terms.deposit)}</strong></div>}
                {terms.mileage && <div><span>Mileage</span><strong>{terms.mileage} {distanceUnit(dealership)} a day</strong></div>}
                <div><span>Minimum hire</span><strong>{terms.minDays} day{terms.minDays !== 1 ? 's' : ''}</strong></div>
                <div><span>Minimum age</span><strong>{terms.minAge}</strong></div>
                <div><span>Insurance</span><strong>{terms.insurance ? 'Included' : 'Bring your own'}</strong></div>
                {dealership?.rentalExcess > 0 && (
                  <div><span>Excess</span><strong>{money(dealership.rentalExcess)}</strong></div>
                )}
                {dealership?.rentalCancelHours > 0 && (
                  <div>
                    <span>Free cancellation</span>
                    <strong>Up to {dealership.rentalCancelHours}h before</strong>
                  </div>
                )}
              </div>
            )}

            {rent && dealership?.rentalFuelPolicy && (
              <p className="detail-note"><IFuelPolicy />{dealership.rentalFuelPolicy}</p>
            )}

            {/* ── Finance ───────────────────────────────────── */}
            {!rent && dealership?.financeEnabled && vehicle.financeAvailable && vehicle.price > 0 && (
              <FinanceBlock vehicle={vehicle} dealership={dealership} money={money} />
            )}

            <div className="spec-grid">
              {specs.map(([k, v]) => (
                <div className="spec-cell" key={k}>
                  <div className="spec-k">{k}</div>
                  <div className="spec-v">{v}</div>
                </div>
              ))}
            </div>

            {vehicle.serviceHistory && (
              <p className="detail-note"><IShield />{vehicle.serviceHistory}</p>
            )}

            {vehicle.features?.length > 0 && (
              <>
                <div className="block-h">What's included</div>
                <div className="feat-list">
                  {vehicle.features.map((f) => <span className="feat" key={f}><ICheck />{f}</span>)}
                </div>
              </>
            )}

            {(rent ? dealership?.rentalTerms : dealership?.saleTerms) && (
              <p className="detail-terms">{rent ? dealership.rentalTerms : dealership.saleTerms}</p>
            )}
            </>
            )}
          </div>
        </div>

        {/* Pinned under the scroll: WhatsApp, which most buyers here would rather
            use, then one action, never five. The rest live under "Ways to buy". */}
        <div className="detail-dock">
          {!isOwner && !out && (
            <div className="detail-wa">
              <WhatsAppLink dealership={dealership} vehicle={vehicle} mode={mode} />
            </div>
          )}
          <div className="detail-foot">
            <button className={`btn btn-ghost${isFav ? ' on' : ''}`} onClick={() => onFav(vehicle.id)}
              style={{ color: isFav ? 'var(--red)' : undefined }} title={isFav ? 'Saved' : 'Save this one'}>
              <IHeart filled={isFav} />
            </button>
            <button className="btn btn-ghost" onClick={share} title="Share this car" aria-label="Share this car">
              <IShare />
            </button>

            {isOwner ? (
              <span className="detail-foot-note">This is your own listing.</span>
            ) : out ? (
              <div className="detail-acts">
                <span className="detail-foot-note">
                  {rent ? 'Not available on those dates.'
                    : stockFor(vehicle, mode) > 0 ? 'Reserved by another buyer, though deals do fall through.'
                    : 'This one has sold.'}
                </span>
                <button className="btn btn-ghost btn-block" onClick={() => onAct(vehicle, 'enquiry')}>
                  Ask about it anyway
                </button>
              </div>
            ) : rent ? (
              <button className="btn btn-primary grow" onClick={() => onAct(vehicle, 'rent')}>
                <ICal />Rent now
              </button>
            ) : showTabs && tab === 'details' ? (
              <button className="btn btn-primary grow" onClick={() => pickTab('options')}>
                Ways to buy this<IArrow />
              </button>
            ) : (
              <button className="btn btn-primary grow" onClick={() => onAct(vehicle, primary.action)}>
                {primary.icon}{primary.label}
              </button>
            )}
          </div>
        </div>
      </aside>

      {viewing !== null && (
        <PhotoViewer images={images} start={viewing} name={vehicle.name} onClose={() => setViewing(null)} />
      )}
    </>
  );
}

/**
 * The calculator every forecourt has on the windscreen card: move the deposit
 * and the term, watch the monthly figure. The representative example underneath
 * is the line a real dealer is required to show, and it keeps the numbers honest.
 */
function FinanceBlock({ vehicle, dealership, money }) {
  const terms = dealership.financeTerms?.length ? dealership.financeTerms : [24, 36, 48, 60];
  const minDeposit = Math.round((vehicle.price * (dealership.financeDepositPct || 10)) / 100);

  const [deposit, setDeposit] = useState(minDeposit);
  const [months, setMonths] = useState(terms[Math.min(2, terms.length - 1)]);

  const quote = financeQuote({ price: vehicle.price, deposit, apr: dealership.financeApr, months });

  return (
    <>
      <div className="block-h">Finance this car</div>
      <div className="finance">
        <div className="finance-figure">
          <span className="finance-monthly mono">{money(quote.monthly, { cents: true })}</span>
          <span className="finance-per">per month</span>
        </div>

        <label className="finance-ctl">
          <span>Deposit <strong className="mono">{money(deposit)}</strong></span>
          <input
            type="range"
            min={minDeposit}
            max={Math.round(vehicle.price * 0.6)}
            step={Math.max(50, Math.round(vehicle.price / 200))}
            value={deposit}
            onChange={(e) => setDeposit(Number(e.target.value))}
            aria-label="Deposit"
          />
        </label>

        <div className="finance-terms">
          {terms.map((t) => (
            <button key={t} type="button" className={`term-btn${t === months ? ' on' : ''}`} onClick={() => setMonths(t)}>
              {t} mo
            </button>
          ))}
        </div>

        <p className="finance-rep">
          Representative example: {money(quote.financed)} borrowed over {quote.months} months at{' '}
          {quote.apr}% APR. {quote.months} payments of {money(quote.monthly, { cents: true })}, total payable{' '}
          {money(quote.totalPayable)}. Subject to status. {dealership.name} will confirm the final figures.
        </p>
      </div>
    </>
  );
}
