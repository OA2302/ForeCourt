import { useState, useEffect } from 'react';
import { PLANS, planCard, listRenewals } from '../backend';
import { ICard } from '../components/Icons';
import { planMoney, planPrice } from '../lib/planPricing';
import { date } from '../lib/format';
import { planState, renewal, RETRY_DAYS } from '../lib/subscription';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const DAY = 86_400_000;

/**
 * The bar across the top of a dealer's dashboard once their subscription
 * needs them: a week out, when a renewal did not go through, through the two
 * days of grace, and every day after it pauses until it is paid.
 *
 * It says what happens and when, in dates and days rather than "action
 * required". With a card on the plan the story is different, and so is the
 * copy: nothing to do a week out, and after a failed charge, when the next
 * try is and how long it keeps trying. The reassurance in the paused copy is
 * the important part and it is true: nothing is deleted, and the storefront
 * comes straight back. A paid plan picked at sign-up and not yet paid for
 * gets its own line: the storefront opens the moment it is.
 */
export default function PlanNotice({ dealership, onRenew }) {
  const { state, days, renewsAt, endsAt } = planState(dealership);
  const { open, opensAt } = renewal(dealership);
  const [card, setCard] = useState(null);
  const [lastTry, setLastTry] = useState(null);

  const watching = !['none', 'active'].includes(state);
  useEffect(() => {
    if (!watching) return undefined;
    let gone = false;
    Promise.all([planCard(dealership.id).catch(() => null), listRenewals(dealership.id, 5).catch(() => [])])
      .then(([c, tries]) => {
        if (gone) return;
        setCard(c);
        setLastTry(tries.find((r) => Date.parse(r.periodEnds) === Date.parse(dealership.planRenewsAt || '')) || null);
      });
    return () => { gone = true; };
  }, [watching, dealership.id, dealership.planRenewsAt]);

  if (!watching) return null;

  const plan = PLANS[dealership.plan] || PLANS.free;
  const cost = planPrice(dealership.plan) > 0 ? ` · ${planMoney(dealership.plan)}` : '';
  const failed = lastTry && !['paid', 'pending'].includes(lastTry.outcome);
  const cardName = card ? `${card.brand} ending ${card.last4}` : '';
  const stopsTrying = renewsAt ? renewsAt + RETRY_DAYS * DAY : null;
  const stillTrying = card && failed && stopsTrying && Date.now() < stopsTrying;
  // The bank's words, without their own full stop, since the sentence adds one.
  const bank = failed && lastTry.message ? ` The bank said: “${lastTry.message.replace(/[.\s]+$/, '')}”.` : '';

  // A card is tried on the morning of its renewal date, which is still inside
  // the "renews soon" week, so a failure there must not read "nothing to do".
  const failedCopy = <>We couldn’t renew your <strong>{plan.name}</strong> plan on {cardName || 'your card'}.{bank} Your storefront stays up until {date(endsAt)}, and we try again tomorrow.</>;
  const copy = {
    due: failed ? failedCopy : card
      ? <>Your <strong>{plan.name}</strong> plan renews on {date(renewsAt)}. We charge {cardName}{cost} that morning, nothing to do.</>
      : <>Your <strong>{plan.name}</strong> plan runs out in {plural(days, 'day')}, on {date(renewsAt)}{cost}. It will not renew by itself{open ? '' : `, and you can renew from ${date(opensAt)}`}.</>,
    grace: failed
      ? failedCopy
      : <>Your <strong>{plan.name}</strong> plan ran out on {date(renewsAt)}. Renew by {date(endsAt)}, or your storefront is paused.</>,
    unpaid: (
      <>
        <strong>Your storefront is closed until your {plan.name} plan is paid for.</strong> Pay for it, or move
        to Free, and it opens straight away.
      </>
    ),
    cancelled: (
      <>
        <strong>You cancelled this subscription.</strong> Your storefront is hidden from customers and nothing is charged.
        Everything behind it is untouched, and switching back on takes a moment.
      </>
    ),
    lapsed: stillTrying
      ? <><strong>Your storefront is paused.</strong> We are still trying {cardName} every day until {date(stopsTrying)}. Pay now to bring it straight back.</>
      : (
        <>
          <strong>Your storefront is paused.</strong> Renew your {plan.name} plan to put it back. Your cars,
          orders and settings are all still here, exactly as you left them.
        </>
      ),
  }[state];

  // Nothing to pay yet: a card will be charged, or renewing has not opened.
  const quiet = state === 'due' && !failed && (card || !open);
  return (
    <div className={`plan-bar ${(state === 'due' && !failed) || state === 'unpaid' ? 'warn' : 'late'}`}>
      <ICard />
      <span>{copy}</span>
      <button type="button" className="btn btn-sm" onClick={onRenew}>
        {quiet ? 'See billing' : failed ? 'Pay now' : state === 'due' ? 'Renew now' : state === 'cancelled' ? 'Turn it back on' : 'Pay now'}
      </button>
    </div>
  );
}
