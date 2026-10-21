import { useState, useEffect } from 'react';
import { brand } from '../lib/brand';
import { platformBrand, myAccountManager } from '../backend';
import { planFor } from '../lib/plans';
import { waNumber } from '../lib/social';
import { storeUrl } from '../lib/site';
import { CONTACT_EMAIL } from '../marketing/legalText';
import { Modal, Loading } from '../components/Ui';
import { IMail, IWhatsApp } from '../components/Icons';

/**
 * Get help: who to talk to, by plan, the way the pricing cards promise it.
 *
 *   Free, Starter  email support
 *   Growth         priority support: answered first, email or WhatsApp
 *   Scale          their account manager, by name, when one is assigned;
 *                  otherwise the same as Growth
 *
 * The platform's own email and WhatsApp are set in the console (Support).
 * Every message is pre-filled with the storefront and plan, so nobody has
 * to be asked "which dealership are you?" before they can be helped.
 */
export default function HelpPanel({ dealership, session, onClose, onPlans }) {
  const plan = planFor(dealership);
  const tier = plan.id === 'scale' ? 'scale' : plan.id === 'growth' ? 'priority' : 'email';
  const [support, setSupport] = useState(null);
  const [manager, setManager] = useState(undefined);

  useEffect(() => {
    let on = true;
    platformBrand()
      .then((s) => { if (on) setSupport({ email: s.supportEmail || CONTACT_EMAIL, whatsapp: s.supportWhatsapp || '' }); })
      .catch(() => { if (on) setSupport({ email: CONTACT_EMAIL, whatsapp: '' }); });
    // Only the dealership's own people are told who their manager is; staff
    // standing in, and the manager themselves, already know.
    if (tier === 'scale' && !session?.manager && !session?.admin) {
      myAccountManager().then((m) => { if (on) setManager(m); }).catch(() => { if (on) setManager(null); });
    } else {
      setManager(null);
    }
    return () => { on = false; };
  }, [tier, session?.manager, session?.admin]);

  const about = `Storefront: ${dealership.name}, ${storeUrl(dealership.slug)}\nPlan: ${plan.name}`;
  const mail = (to) => `mailto:${to}?subject=${encodeURIComponent(`Help with ${dealership.name}`)}`
    + `&body=${encodeURIComponent(`${about}\n\nWhat I need help with:\n`)}`;
  const chat = (raw) => {
    const n = waNumber(raw, { currency: 'NGN' });
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(`Hello, this is ${dealership.name} (${plan.name} plan). I need help with: `)}` : null;
  };

  const loading = !support || manager === undefined;
  const subtitle = {
    email: 'Email support comes with your plan.',
    priority: 'You have priority support: Growth and Scale dealerships are answered first.',
    scale: manager ? `${manager.name || 'Your account manager'} looks after your dealership.` : 'You have priority support: Scale dealerships are answered first.',
  }[tier];

  return (
    <Modal title="Get help" subtitle={subtitle} onClose={onClose}>
      {loading ? <Loading label="One moment…" /> : (
        <div className="help">
          {manager && (
            <div className="help-card help-manager">
              <div className="help-who">
                <span className="help-face" aria-hidden="true">{initials(manager.name || manager.email)}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="help-name">{manager.name || manager.email}</div>
                  <div className="help-role">Your account manager at {brand()}</div>
                </div>
              </div>
              <div className="help-acts">
                {manager.phone && chat(manager.phone) && (
                  <a className="btn btn-primary btn-sm" href={chat(manager.phone)} target="_blank" rel="noopener noreferrer">
                    <IWhatsApp width={15} height={15} />WhatsApp {firstName(manager.name)}
                  </a>
                )}
                <a className="btn btn-ghost btn-sm" href={mail(manager.email)}><IMail width={15} height={15} />{manager.email}</a>
              </div>
              <p className="help-note">
                {firstName(manager.name) || 'They'} can also open your dashboard to help set things up. They can't see your
                bank details, give refunds or change your plan.
              </p>
            </div>
          )}

          <div className="help-card">
            <div className="help-h">{manager ? `${brand()} support` : tier === 'email' ? 'Email support' : 'Priority support'}</div>
            <p className="help-p">
              {tier === 'email'
                ? 'Write to us and we will get back to you by email.'
                : 'You are first in the queue. Message us on WhatsApp or by email, whichever is easier.'}
            </p>
            <div className="help-acts">
              {tier !== 'email' && support.whatsapp && chat(support.whatsapp) && (
                <a className="btn btn-primary btn-sm" href={chat(support.whatsapp)} target="_blank" rel="noopener noreferrer">
                  <IWhatsApp width={15} height={15} />WhatsApp us
                </a>
              )}
              <a className={`btn btn-sm ${tier === 'email' || !support.whatsapp ? 'btn-primary' : 'btn-ghost'}`} href={mail(support.email)}>
                <IMail width={15} height={15} />{support.email}
              </a>
            </div>
          </div>

          <p className="help-tip">
            Say what you were trying to do, and add a screenshot if something looks wrong. Your storefront and plan are
            already in the message.
          </p>

          {tier === 'email' && onPlans && (
            <p className="help-tip">
              Need answers faster? Growth and Scale dealerships are answered first.{' '}
              <button type="button" className="link" onClick={onPlans}>See the plans</button>
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const initials = (s) => String(s || '?').trim().split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
