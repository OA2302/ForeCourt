/**
 * Which tenant a platform admin is currently standing in. Kept in
 * sessionStorage so a refresh (or a deep link into /dashboard/orders) keeps
 * them where they were, and so it dies with the tab rather than lingering.
 *
 * This is a convenience only — it grants nothing. What an admin may touch is
 * decided by row-level security in Postgres, from their membership row.
 */
const KEY = 'forecourt.admin.tenant';

export function getAdminTenant() {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}

export function setAdminTenant(id) {
  try {
    if (id) sessionStorage.setItem(KEY, id);
    else sessionStorage.removeItem(KEY);
  } catch { /* private mode — the admin just has to pick again */ }
}
