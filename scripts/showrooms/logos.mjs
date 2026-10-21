/**
 * Gives the demo showrooms their logos, and changes nothing else.
 *
 * The logos are files the site itself serves (public/showrooms/<slug>.svg),
 * so deploy first: a showroom pointed at a file that isn't live yet shows a
 * broken image until it is. Signs in as each showroom's own account, the
 * same way seed.mjs does, so no service key is needed.
 *
 * Run:   node --env-file=.env scripts/showrooms/logos.mjs
 *        node --env-file=.env scripts/showrooms/logos.mjs --check   (only reports)
 */

import { createClient } from '@supabase/supabase-js';
import { SHOWROOMS, PASSWORD } from './inventory.mjs';

const URL = process.env.REACT_APP_SUPABASE_URL;
const KEY = process.env.REACT_APP_SUPABASE_ANON_KEY;
const SITE = (process.env.SITE_URL || 'https://fore-court.vercel.app').replace(/\/+$/, '');
if (!URL || !KEY) { console.error('Run with --env-file=.env'); process.exit(1); }
const checkOnly = process.argv.includes('--check');

for (const s of SHOWROOMS) {
  const logo = s.update?.logo;
  if (!logo) continue;
  // The file has to be live before a storefront points at it.
  const res = await fetch(`${SITE}${logo}`, { method: 'HEAD' }).catch(() => null);
  if (!res?.ok || !/svg/.test(res.headers.get('content-type') || '')) {
    console.log(`✗ ${s.slug}: ${SITE}${logo} is not live yet (${res?.status ?? 'no answer'}). Deploy, then re-run.`);
    continue;
  }
  if (checkOnly) { console.log(`✓ ${s.slug}: ${logo} is live`); continue; }

  const sb = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: s.email, password: PASSWORD });
  if (error) { console.log(`✗ ${s.slug}: sign-in: ${error.message}`); continue; }
  const { data: m } = await sb.from('memberships').select('dealership_id').eq('user_id', data.user.id).maybeSingle();
  if (!m?.dealership_id) { console.log(`✗ ${s.slug}: this account has no dealership`); continue; }
  const { error: upErr } = await sb.from('dealerships').update({ logo }).eq('id', m.dealership_id);
  console.log(upErr ? `✗ ${s.slug}: ${upErr.message}` : `✓ ${s.slug}: logo set to ${logo}`);
  await sb.auth.signOut();
}
