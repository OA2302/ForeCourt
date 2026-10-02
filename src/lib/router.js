import { useState, useEffect, useCallback } from 'react';

/**
 * Minimal history router — no dependency, ~50 lines.
 *
 * Routes we care about:
 *   /                  marketing site
 *   /pricing           marketing site, scrolled to pricing
 *   /d/:slug           a dealership storefront
 *   /dashboard[/:tab]  dealer CMS for the signed-in dealership
 *   /platform          Forecourt staff console
 *   /account           a shopper's own details, saved vehicles and settings
 *   /account/orders    the same shopper's orders and rental bookings
 *   /auth/callback     where emailed confirm and reset links land
 *   /pay/return        where a hosted checkout sends the customer back
 */

let listeners = [];

export function navigate(to, { replace = false } = {}) {
  if (replace) window.history.replaceState({}, '', to);
  else window.history.pushState({}, '', to);
  listeners.forEach((fn) => fn(to));
  window.scrollTo(0, 0);
}

export function useRoute() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onChange = () => setPath(window.location.pathname);
    const listener = () => setPath(window.location.pathname);
    listeners.push(listener);
    window.addEventListener('popstate', onChange);
    return () => {
      listeners = listeners.filter((l) => l !== listener);
      window.removeEventListener('popstate', onChange);
    };
  }, []);

  return parse(path);
}

export function parse(path) {
  const parts = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'marketing', path };
  // /d/:slug/car/:id opens one car: the link a WhatsApp message carries.
  if (parts[0] === 'd' && parts[1]) return { name: 'store', slug: parts[1], car: parts[2] === 'car' ? parts[3] || null : null, path };
  // /dashboard/orders/:id opens one order on its own page rather than a row.
  if (parts[0] === 'dashboard') return { name: 'dashboard', tab: parts[1] || 'overview', id: parts[2] || null, path };
  if (parts[0] === 'platform') return { name: 'platform', path };
  if (parts[0] === 'account') return { name: 'account', tab: parts[1] === 'orders' ? 'orders' : 'profile', path };
  if (parts[0] === 'auth') return { name: 'auth', path };
  if (parts[0] === 'pay') return { name: 'pay', path };
  if (parts[0] === 'terms') return { name: 'legal', doc: 'terms', path };
  if (parts[0] === 'privacy') return { name: 'legal', doc: 'privacy', path };
  if (parts[0] === 'pricing') return { name: 'marketing', anchor: 'pricing', path };
  return { name: 'notfound', path };
}

/** An <a> that routes client-side but still behaves like a real link. */
export function Link({ to, children, className, style, onClick, ...rest }) {
  const handle = useCallback((e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let the browser do it
    e.preventDefault();
    if (onClick) onClick(e);
    navigate(to);
  }, [to, onClick]);

  return (
    <a href={to} onClick={handle} className={className} style={style} {...rest}>
      {children}
    </a>
  );
}
