import { useEffect } from 'react';
import { tint, inkOn } from '../lib/format';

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
