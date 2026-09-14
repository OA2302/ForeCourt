import { useEffect } from 'react';
import { tint, inkOn } from '../lib/format';
import { isImageLogo } from '../lib/image';

const faviconFor = (logo) => (isImageLogo(logo)
  ? logo
  : `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${logo || '🚘'}</text></svg>`
  )}`);

const setMeta = (name, content) => {
  let tag = document.querySelector(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', name);
    document.head.appendChild(tag);
  }
  const had = tag.getAttribute('content');
  tag.setAttribute('content', content);
  return had;
};

/**
 * Makes a storefront look like the dealership's own site rather than a page on
 * ours: their name in the tab, their mark as the favicon, their colour behind
 * the phone's status bar. Everything is restored on the way out, so navigating
 * back to Forecourt does not leave someone else's branding behind.
 */
export function useSiteIdentity(dealership) {
  useEffect(() => {
    if (!dealership) return undefined;

    const previousTitle = document.title;
    document.title = dealership.tagline
      ? `${dealership.name} — ${dealership.tagline}`.slice(0, 70)
      : dealership.name;

    let icon = document.querySelector('link[rel="icon"]');
    const hadIcon = icon?.getAttribute('href') || null;
    if (!icon) {
      icon = document.createElement('link');
      icon.setAttribute('rel', 'icon');
      document.head.appendChild(icon);
    }
    icon.setAttribute('href', faviconFor(dealership.logo));

    const hadTheme = setMeta('theme-color', dealership.accent || '#2451d6');
    const hadDesc = setMeta('description', dealership.heroBlurb || dealership.tagline || dealership.name);

    return () => {
      document.title = previousTitle;
      if (hadIcon) icon.setAttribute('href', hadIcon); else icon.remove();
      if (hadTheme !== null) setMeta('theme-color', hadTheme);
      if (hadDesc !== null) setMeta('description', hadDesc);
    };
  }, [dealership]);
}

/**
 * Paints a dealership's accent colour onto the CSS custom properties the whole
 * stylesheet already reads from. One stylesheet, every tenant branded — and it
 * reverts on unmount so the platform's own blue comes back.
 */
export default function useBrand(dealership) {
  useEffect(() => {
    if (!dealership?.accent) return undefined;
    const root = document.documentElement;
    const accent = dealership.accent;

    const applied = {
      '--accent': accent,
      '--accent-soft': tint(accent, 0.09),
      '--accent-line': tint(accent, 0.26),
      '--accent-ink': inkOn(accent),
    };
    Object.entries(applied).forEach(([k, v]) => root.style.setProperty(k, v));

    return () => Object.keys(applied).forEach((k) => root.style.removeProperty(k));
  }, [dealership?.accent]);
}
