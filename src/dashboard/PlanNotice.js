import { PLANS } from '../backend';
import { ICard } from '../components/Icons';
import { planMoney, planPrice } from '../lib/planPricing';
import { date } from '../lib/format';
import { planState } from '../lib/subscription';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The bar across the top of a dealer's dashboard once their subscription
 * needs them: a week out, on the grace day, and every day after it lapses
 * until they renew.
 *
 * It says what happens and when, in dates and days rather than "action
 * required" — a dealer who reads this once should know exactly how long they
 * have and what they lose. The reassurance in the lapsed copy is the
 * important part and it is true: nothing is deleted, and the storefront comes
 * straight back.
 */
export default function PlanNotice({ dealership, onRenew }) {
  const { state, days, renewsAt } = planState(dealership);
  if (state === 'none' || state === 'active') return null;

  const plan = PLANS[dealership.plan] || PLANS.free;
  const cost = planPrice(dealership.plan) > 0 ? ` · ${planMoney(dealership.plan)}` : '';

  const copy = {
    due: <>Your <strong>{plan.name}</strong> plan renews in {plural(days, 'day')}, on {date(renewsAt)}{cost}.</>,
    grace: (
      <>
        Your <strong>{plan.name}</strong> plan ran out on {date(renewsAt)}. Renew today — tomorrow your
        storefront stops showing to customers.
      </>
    ),
    cancelled: (
      <>
        <strong>You cancelled this subscription.</strong> Your storefront is hidden from customers — everything
        behind it is untouched, and switching back on takes a moment.
      </>
    ),
    lapsed: (
      <>
        <strong>Your storefront is offline.</strong> Renew your {plan.name} plan to put it back — your cars,
        orders and settings are all still here, exactly as you left them.
      </>
    ),
  }[state];

  return (
    <div className={`plan-bar ${state === 'due' ? 'warn' : 'late'}`}>
      <ICard />
      <span>{copy}</span>
      <button type="button" className="btn btn-sm" onClick={onRenew}>
        {state === 'due' ? 'Renew early' : state === 'cancelled' ? 'Turn it back on' : 'Renew now'}
      </button>
    </div>
  );
}
