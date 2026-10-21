/**
 * Closing an account — the one thing a signed-in customer could not do
 * themselves anywhere in the app. Needs its own function because banning
 * and deleting an auth.users row are admin-API operations; the
 * anon/authenticated keys the client holds cannot do either, on purpose.
 *
 * Deploy:  supabase functions deploy account --no-verify-jwt
 * Scope:   customers only, deliberately. Closing a dealer's account would
 *          also have to decide what happens to their storefront, inventory
 *          and the staff who share it — that is a support conversation, not
 *          a button. A dealer or platform account hitting this gets told so,
 *          not silently ignored. So the platform owner can never be removed
 *          this way either.
 *
 * Closed, not deleted. A deleted account used to be gone the moment the
 * button was pressed, which left nothing to go on if it had been used for
 * fraud or a payment was disputed afterwards. Now:
 *   { action: "delete" }  → closed at once: banned from signing in, signed
 *                           out everywhere, saved cars and assistant chats
 *                           cleared; recorded in account_closures
 *   …/account?sweep=<NOTIFY_SWEEP_SECRET> → deletes every account closed
 *                           90 days ago (called by the daily payments run)
 *
 * Authorization comes from the caller's own session token, the same pattern
 * as the payments function's refund action — never from anything the request
 * body claims.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SWEEP_SECRET = Deno.env.get('NOTIFY_SWEEP_SECRET') ?? '';
const KEEP_DAYS = 90;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Compared in fixed time, so the sweep secret can't be guessed a character at a time. */
function sameSecret(sent: string | null, expected: string) {
  if (!sent || !expected || sent.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < sent.length; i += 1) diff |= sent.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Every account whose 90 days are up, deleted. Their closure row goes with them (on delete cascade). */
async function deleteClosedAccounts() {
  const { data, error } = await db.from('account_closures').select('user_id')
    .lte('purge_after', new Date().toISOString()).limit(200);
  if (error) throw new Error(error.message);
  let deleted = 0;
  for (const row of data ?? []) {
    const { error: delErr } = await db.auth.admin.deleteUser(row.user_id);
    if (delErr) console.error('account: could not delete a closed account', row.user_id, delErr.message);
    else deleted += 1;
  }
  return deleted;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const sweep = new URL(req.url).searchParams.get('sweep');
    if (sweep !== null) {
      if (!SWEEP_SECRET || !sameSecret(sweep, SWEEP_SECRET)) return json({ error: 'Not for you' }, 403);
      return json({ deleted: await deleteClosedAccounts() });
    }

    const payload = await req.json().catch(() => ({}));
    if (payload.action !== 'delete') return json({ error: `Unknown action: ${payload.action}` }, 400);

    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Sign in required' }, 401);

    const { data: authData, error: authErr } = await db.auth.getUser(token);
    if (authErr || !authData?.user) return json({ error: 'Sign in required' }, 401);
    const userId = authData.user.id;

    const { data: member } = await db.from('memberships').select('role').eq('user_id', userId).maybeSingle();
    if (member) {
      return json({
        error: member.role === 'platform'
          ? 'Platform admin accounts are not self-deletable — hand off admin to someone else first, then ask another admin to remove yours.'
          : 'A dealership is attached to this account. Closing a storefront needs a decision about its inventory and orders — contact support rather than deleting here.',
      }, 409);
    }

    // Written down first: an account banned with no record of when to
    // delete it would be kept for ever.
    const purgeAfter = new Date(Date.now() + KEEP_DAYS * 86_400_000).toISOString();
    const { error: recErr } = await db.from('account_closures').upsert({
      user_id: userId, email: authData.user.email ?? '', closed_at: new Date().toISOString(), purge_after: purgeAfter,
    });
    if (recErr) throw new Error(`Could not close the account: ${recErr.message}`);

    // Can't sign in again. 100 years is Supabase's way of saying "until deleted".
    const { error: banErr } = await db.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
    if (banErr) throw new Error(banErr.message);

    // What only ever served the customer goes now, not in 90 days.
    await db.from('saved_vehicles').delete().eq('user_id', userId);
    await db.from('assistant_chats').delete().eq('user_id', userId);
    await db.auth.admin.signOut(token, 'global').catch(() => {});

    return json({ closed: true, deletedAfter: purgeAfter });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
