import { IWhatsApp } from '../components/Icons';
import { carWhatsapp, whatsappLabel } from '../lib/social';
import { recordWhatsappTap } from '../backend';
import { storeUrl } from '../lib/site';

/** The address of one car on its storefront, the link WhatsApp shows a photo for. */
export const carLink = (dealership, vehicle) => storeUrl(dealership.slug, vehicle.id);

/**
 * The WhatsApp line under a car ("Ask about this car", or the words the
 * dealer picked): a line of text, not another button, that opens a chat
 * with the dealer's own number and the message already typed. A plain link, so a phone hands it straight to the WhatsApp app; the
 * count is sent alongside and never holds it up. Nothing at all when the
 * dealer has no usable number or has switched it off.
 */
export default function WhatsAppLink({ dealership, vehicle, mode, className = '' }) {
  const href = carWhatsapp({ dealership, vehicle, mode, link: carLink(dealership, vehicle) });
  if (!href) return null;
  return (
    <a className={`wa-link ${className}`.trim()} href={href} target="_blank" rel="noopener noreferrer"
      onClick={(e) => { e.stopPropagation(); recordWhatsappTap(vehicle.id); }}>
      <IWhatsApp aria-hidden="true" />
      <span>{whatsappLabel(dealership)}</span>
    </a>
  );
}
