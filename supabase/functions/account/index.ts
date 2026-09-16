/**
 * Account deletion — the one thing a signed-in customer could not do
 * themselves anywhere in the app. Needs its own function because removing an
 * auth.users row is an admin-API operation; the anon/authenticated keys the
 * client holds cannot do it, on purpose.
 *
 * Deploy:  supabase functions deploy account --no-verify-jwt
 * Scope:   customers only, deliberately. Deleting a dealer's account would
 *          also have to decide what happens to their storefront, inventory
 *          and the staff who share it — that is a support conversation, not
 *          a button. A dealer or platform account hitting this gets told so,
 *          not silently ignored.
 *
 * Authorization comes from the caller's own session token, the same pattern
 * as the payments function's refund action — never from anything the request
 * body claims.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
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

    // customer_profiles and saved_vehicles cascade; orders and bookings keep
    // the sale on record but lose the link back to a person who no longer
    // has an account (customer_id -> null, set at the database level).
    const { error: delErr } = await db.auth.admin.deleteUser(userId);
    if (delErr) throw new Error(delErr.message);

    return json({ deleted: true });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
