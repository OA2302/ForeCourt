-- ═══════════════════════════════════════════════════════════════════════════
-- Did schema.sql actually take?
--
-- Paste this whole file into the Supabase SQL editor and run it, any time
-- after running schema.sql. It reads only: it creates nothing, changes
-- nothing and deletes nothing. It returns one row per thing that should be
-- true, with MISSING or WRONG first so problems are at the top.
--
-- Everything should say OK. Anything that does not is a thing to fix before
-- relying on it; the `detail` column says what to do.
-- ═══════════════════════════════════════════════════════════════════════════

with
-- Does a table exist?
t as (
  select * from (values
    ('table: sent_emails',             'public.sent_emails',             'Subscription emails would send every night, over and over.'),
    ('table: platform_payment_keys',   'public.platform_payment_keys',   'The console cannot show which payment keys are set.'),
    ('table: platform_payment_secrets','public.platform_payment_secrets','Pasting a platform payment key in the console will fail.'),
    ('table: dealer_knowledge',        'public.dealer_knowledge',        'The assistant page cannot save what you teach it.'),
    ('table: assistant_gaps',          'public.assistant_gaps',          'Questions the assistant could not answer are not recorded.'),
    ('table: assistant_chats',         'public.assistant_chats',         'Signed-in customers lose their assistant chat when they leave the page.'),
    ('table: rate_limits',             'public.rate_limits',             'The payments function cannot limit bank lookups or checkouts.'),
    ('table: account_closures',        'public.account_closures',        'Customers cannot close their account.'),
    ('table: platform_owner',          'public.platform_owner',          'Nothing stops the platform owner being removed as an admin.'),
    ('table: account_managers',        'public.account_managers',        'Account managers cannot be assigned.'),
    ('table: dealer_payouts',          'public.dealer_payouts',          'Dealerships cannot set up how they get paid.'),
    ('table: plan_cards',              'public.plan_cards',              'Plans cannot renew by themselves.'),
    ('table: plan_card_secrets',       'public.plan_card_secrets',       'A card cannot be kept for renewals.'),
    ('table: plan_renewals',           'public.plan_renewals',           'Renewal tries are not recorded, so retries and their emails cannot work.'),
    ('table: dealer_transfer_accounts','public.dealer_transfer_accounts','Dealerships cannot take direct bank transfers.'),
    ('table: storefront_visits',       'public.storefront_visits',       'Visitors are not counted.'),
    ('table: storefront_visit_marks',  'public.storefront_visit_marks',  'Visitors are not counted.'),
    ('table: platform_private',        'public.platform_private',        'Visitors are not counted.'),
    ('table: whatsapp_taps',           'public.whatsapp_taps',           'WhatsApp chats opened from a car are not counted.'),
    ('table: whatsapp_tap_marks',      'public.whatsapp_tap_marks',      'WhatsApp chats opened from a car are not counted.')
  ) as v(thing, ident, detail)
),
-- Does a column exist on a table?
c as (
  select * from (values
    ('column: platform_settings.plan_prices',   'platform_settings', 'plan_prices',   'Plan prices are not editable; the console will error.'),
    ('column: platform_settings.plan_currency', 'platform_settings', 'plan_currency', 'Billing currency cannot be changed.'),
    ('column: platform_settings.yearly_months', 'platform_settings', 'yearly_months', 'The yearly discount has nowhere to live.'),
    ('column: platform_settings.store_domain',  'platform_settings', 'store_domain',  'Storefronts cannot move to subdomains.'),
    ('column: platform_settings.support_email', 'platform_settings', 'support_email', 'Get help has no address to show.'),
    ('column: dealerships.custom_photo_limit',  'dealerships',       'custom_photo_limit', 'Custom photo limits cannot be set.'),
    ('column: platform_settings.brand_name',    'platform_settings', 'brand_name',    'Renaming the platform will fail.'),
    ('column: platform_settings.payment_options','platform_settings','payment_options','Dealerships see every payment option regardless.'),
    ('column: dealerships.plan_cancelled_at',   'dealerships',       'plan_cancelled_at', 'Cancelling cannot be limited to once a month.'),
    ('column: dealerships.plan_renews_at',      'dealerships',       'plan_renews_at','Subscriptions never expire.'),
    ('column: payments.collected_by',           'payments',          'collected_by',  'Refunds may go through the wrong account.'),
    ('column: dealerships.is_demo',             'dealerships',       'is_demo',       'The landing page cannot label the sample showrooms.'),
    ('column: payments.applied_at',             'payments',          'applied_at',    'One payment can be applied twice: a plan given two months, a hire paid twice over.'),
    ('column: orders.transfer_sent_at',         'orders',            'transfer_sent_at', 'A buyer cannot say they have sent a transfer.'),
    ('column: bookings.transfer_sent_at',       'bookings',          'transfer_sent_at', 'A buyer cannot say they have sent a transfer.'),
    ('column: dealerships.wa_on_cars',          'dealerships',       'wa_on_cars',    'Dealers cannot switch the WhatsApp link on cars off.'),
    ('column: dealerships.wa_label',            'dealerships',       'wa_label',      'Dealers cannot choose what the WhatsApp link on cars says.'),
    ('column: platform_settings.video_uploads', 'platform_settings', 'video_uploads', 'Video uploads cannot be switched on or off.')
  ) as v(thing, tbl, col, detail)
),
-- Does a function exist? By full signature, parsed by Postgres itself.
-- The first version of this compared pg_get_function_identity_arguments()
-- against a hand-written string, which reported every function that takes
-- arguments as missing while the behaviour checks below proved them working.
-- to_regprocedure() does the parsing properly and returns null rather than
-- raising when there is no such function.
f as (
  select * from (values
    ('function: plan_price(text, text)',    'public.plan_price(text, text)',                    'Yearly pricing will not work.'),
    ('function: plan_currency()',           'public.plan_currency()',                           'Plan payments will be refused as the wrong currency.'),
    ('function: set_plan_pricing(...)',     'public.set_plan_pricing(jsonb, text, int)',        'Saving prices in the console will fail.'),
    ('function: cancel_plan()',             'public.cancel_plan()',                             'Dealerships cannot cancel.'),
    ('function: resume_plan()',             'public.resume_plan()',                             'A cancelled dealership cannot switch back on.'),
    ('function: plan_emails_due()',         'public.plan_emails_due()',                         'The nightly sweep has nothing to ask.'),
    ('function: plan_lapsed(...)',          'public.plan_lapsed(text, timestamptz, text)',      'Lapsed storefronts stay public.'),
    ('function: set_brand_name(text)',      'public.set_brand_name(text)',                      'Renaming the platform will fail.'),
    ('function: set_legal(text, text)',     'public.set_legal(text, text)',                     'Editing the legal pages will fail.'),
    ('function: record_assistant_gap(...)', 'public.record_assistant_gap(uuid, text)',          'The assistant cannot record what it could not answer.'),
    ('function: set_commission(numeric)',   'public.set_commission(numeric)',                   'The commission cannot be changed.'),
    ('function: set_payment_options(...)',  'public.set_payment_options(text[])',               'Payment options cannot be narrowed.'),
    ('function: upgrade_credit_for(...)',   'public.upgrade_credit_for(uuid, text)',            'Upgrades get nothing off, and apply_payment may fail.'),
    ('function: upgrade_credit(text)',      'public.upgrade_credit(text)',                      'Billing cannot show what an upgrade costs.'),
    ('function: settle_payment(text, jsonb)', 'public.settle_payment(text, jsonb)',             'Test-mode payments cannot settle. This version of schema.sql has not run.'),
    ('function: switch_to_free()',          'public.switch_to_free()',                          'Nobody can move to Free.'),
    ('function: move_down_blocked(...)',    'public.move_down_blocked(uuid, text)',             'Moving to a smaller plan will fail.'),
    ('function: fit_to_plan(uuid)',         'public.fit_to_plan(uuid)',                         'Plan payments will fail to apply.'),
    ('function: plan_renewals_due()',       'public.plan_renewals_due()',                       'Nothing renews by itself.'),
    ('function: has_renewal_card(uuid)',    'public.has_renewal_card(uuid)',                    'Renewal emails cannot be worked out.'),
    ('function: remove_plan_card()',        'public.remove_plan_card()',                        'A dealer cannot take their card off.'),
    ('function: receipts_due()',            'public.receipts_due()',                            'A receipt that failed to send is never retried.'),
    ('function: transfer_details_for(...)', 'public.transfer_details_for(text, uuid)',          'Buyers cannot see where to send a transfer.'),
    ('function: mark_transfer_sent(...)',   'public.mark_transfer_sent(text, uuid)',            'Buyers cannot say they have sent a transfer.'),
    ('function: record_transfer(...)',      'public.record_transfer(text, uuid, numeric)',      'Dealers cannot record a transfer that arrived.'),
    ('function: record_visit(uuid)',        'public.record_visit(uuid)',                        'Visitors are not counted.'),
    ('function: record_whatsapp_tap(uuid)', 'public.record_whatsapp_tap(uuid)',                 'WhatsApp chats opened from a car are not counted.'),
    ('function: set_video_uploads(boolean)', 'public.set_video_uploads(boolean)',               'The console cannot switch video uploads.'),
    ('function: settle_verified(...)',     'public.settle_verified(text, text)',               'Live payments cannot settle. Re-run schema.sql before redeploying payments.'),
    ('function: finish_refund(uuid)',      'public.finish_refund(uuid)',                       'Live refunds cannot be recorded.'),
    ('function: payment_receipt(text)',    'public.payment_receipt(text)',                     'The page buyers come back to after paying cannot show their payment.'),
    ('function: rate_hit(...)',            'public.rate_hit(text, int, int)',                  'Bank lookups and checkouts are not limited.'),
    ('function: is_service_call()',        'public.is_service_call()',                         'Plan renewals cannot open their payment.'),
    ('function: list_accounts()',          'public.list_accounts()',                           'The console cannot list who has signed up.'),
    ('function: platform_money()',         'public.platform_money()',                          'The console counts test payments as real money.'),
    ('function: set_store_domain()',       'public.set_store_domain(text, boolean)',           'The console cannot move storefronts to subdomains.'),
    ('function: reserved_slug()',          'public.reserved_slug(text)',                       'A dealership could take www or app as its address.'),
    ('function: manages()',                'public.manages(uuid)',                             'Account managers cannot open the dealerships they look after.'),
    ('function: set_account_manager()',    'public.set_account_manager(uuid, text, text, text)', 'The console cannot assign account managers.'),
    ('function: managed_dealerships()',    'public.managed_dealerships()',                     'A manager signing in sees no dealerships.'),
    ('function: my_account_manager()',     'public.my_account_manager()',                      'Get help cannot name a dealer''s account manager.'),
    ('function: set_custom_limits()',      'public.set_custom_limits(uuid, int, boolean)',     'Custom photo and video limits cannot be set.'),
    ('function: set_support_contact()',    'public.set_support_contact(text, text)',           'The console cannot set the support email.')
  ) as v(thing, sig, detail)
),
results as (
  select t.thing, to_regclass(t.ident) is not null as ok, t.detail from t
  union all
  select c.thing,
         exists (select 1 from information_schema.columns i
                  where i.table_schema = 'public' and i.table_name = c.tbl and i.column_name = c.col),
         c.detail
    from c
  union all
  select f.thing, to_regprocedure(f.sig) is not null, f.detail from f

  -- ── Behaviour, not just shape ──────────────────────────────────────────
  union all
  select 'a paid plan has a price', public.plan_price('starter') > 0,
         'Set the prices in the platform console under Payments.'
  union all
  select 'a year costs less than 12 months',
         public.plan_price('starter', 'year') < public.plan_price('starter') * 12,
         'The yearly discount is not applied.'
  union all
  select 'the billing currency is three letters', public.plan_currency() ~ '^[A-Z]{3}$',
         'plan_currency is set to something odd.'
  union all
  select 'an overdue paid plan counts as lapsed',
         public.plan_lapsed('scale', now() - interval '3 days', 'active'),
         'A dealership that stopped paying would stay public.'
  union all
  select 'a cancelled plan counts as lapsed',
         public.plan_lapsed('scale', now() + interval '30 days', 'cancelled'),
         'A cancelled storefront would stay public.'
  union all
  select 'a free plan never lapses',
         not public.plan_lapsed('free', now() - interval '900 days', 'active'),
         'Free storefronts would be hidden. This is wrong.'
  union all
  select 'two days of grace after a plan runs out',
         not public.plan_lapsed('scale', now() - interval '47 hours', 'active')
         and public.plan_lapsed('scale', now() - interval '49 hours', 'active'),
         'The grace period is not two days. Re-run schema.sql.'
  union all
  select 'server-only functions cannot be called from a browser',
         not exists (
           select 1 from unnest(array[
             'public.new_dealership_for(uuid, jsonb)', 'public.apply_payment(uuid)',
             'public.upgrade_credit_for(uuid, text)', 'public.plan_emails_due()',
             'public.receipts_due()', 'public.plan_renewals_due()',
             'public.assistant_hit(uuid, text, integer, integer, integer, integer)',
             'public.record_assistant_gap(uuid, text)', 'public.fit_to_plan(uuid)',
             'public.settle_verified(text, text)', 'public.finish_refund(uuid)', 'public.rate_hit(text, int, int)',
             'public.move_down_blocked(uuid, text)', 'public.has_renewal_card(uuid)',
             'public.log_action(text, text, jsonb)']) f
            where to_regprocedure(f) is null
               or has_function_privilege('anon', f, 'execute')
               or has_function_privilege('authenticated', f, 'execute')),
         'Anyone with the public key can run functions meant only for the server. Re-run schema.sql.'
  union all
  select 'the platform has an owner who cannot be removed',
         coalesce((select user_id is not null from public.platform_owner where id = 1), false),
         'No owner is set. Make yourself platform staff, then re-run schema.sql.'
  union all
  select 'starting or settling a payment needs a signed-in account',
         coalesce(not has_function_privilege('anon', to_regprocedure('public.start_payment(text, uuid, uuid, numeric, text, text, jsonb)'), 'execute')
              and not has_function_privilege('anon', to_regprocedure('public.settle_payment(text, jsonb)'), 'execute'), false),
         'Anyone with the public key can open or settle payments. Re-run schema.sql.'
  union all
  select 'a customer''s saved assistant chat is readable only by the server',
         coalesce((select c.relrowsecurity
                     and not has_table_privilege('anon', c.oid, 'select')
                     and not has_table_privilege('authenticated', c.oid, 'select')
                     and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
                     from pg_class c where c.oid = to_regclass('public.assistant_chats')), false),
         'What customers asked the assistant could be read from a browser. Re-run schema.sql.'
  union all
  select 'orders and hires are priced by the database, not the buyer',
         (select count(*) = 2 from pg_trigger
           where tgname in ('orders_priced_by_database', 'bookings_priced_by_database') and not tgisinternal),
         'A buyer can set their own price, or mark their own order paid. Re-run schema.sql.'
  union all
  select 'a plan''s features follow the plan whatever writes the row',
         exists (select 1 from pg_trigger where tgname = 'dealership_plan_features' and not tgisinternal),
         'A dealer on a smaller plan can switch on what it does not include. Re-run schema.sql.'
  union all
  select 'photos per car follow the plan',
         public.plan_photos('free') = 8 and public.plan_photos('scale') = 20
         and exists (select 1 from pg_trigger where tgname = 'vehicle_photos_to_plan' and not tgisinternal),
         'A dealer can upload more photos than their plan allows. Re-run schema.sql.'
  union all
  select 'a video upload is at most 50 MB',
         coalesce((select file_size_limit <= 52428800 from storage.buckets where id = 'videos'), true),
         'Videos bigger than the free plan allows can be attempted. Re-run schema.sql.'
  union all
  select 'a plan nobody has paid for keeps its storefront closed',
         public.plan_lapsed('growth', null, 'unpaid'),
         'A dealership that signed up for a paid plan is open without paying. Re-run schema.sql.'
  union all
  select 'renewing only opens four days before the plan runs out',
         coalesce(pg_get_functiondef(
           to_regprocedure('public.start_payment(text, uuid, uuid, numeric, text, text, jsonb)')::oid)
           like '%Renewing opens on%', false),
         'A plan can be paid for again and again in advance. Re-run schema.sql.'
  union all
  select 'a smaller plan has the right number of listings', public.plan_cap('free') = 5 and public.plan_cap('starter') = 25,
         'Plan limits in the database disagree with the app. Re-run schema.sql.'
  union all
  select 'a paid plan with no renewal date never lapses',
         not public.plan_lapsed('scale', null, 'active'),
         'Seeded showrooms would go dark.'

  -- ── Security ───────────────────────────────────────────────────────────
  union all
  select 'decrement_stock is gone', to_regprocedure('public.decrement_stock(uuid)') is null,
         'Anyone with the anon key can zero every vehicle stock. Re-run schema.sql.'
  -- Reads the function's source for the guard, because calling it for real
  -- would write a payment row and this file promises to change nothing.
  -- It looks for the message the guard raises rather than a variable name:
  -- the first version of this checked for `owed_deposit`, which was renamed
  -- while fixing something else, and it cried wolf on a schema that was
  -- perfectly correct. A message is what the guard is *for*; a local variable
  -- is an implementation detail that may be renamed any day.
  union all
  select 'order payments are priced by the server',
         coalesce(pg_get_functiondef(
           to_regprocedure('public.start_payment(text, uuid, uuid, numeric, text, text, jsonb)')::oid)
           like '%is less than is owed%', false),
         'A shopper can pay 1 for any car and have the order confirmed. Re-run schema.sql.'
  union all
  select 'a payment cannot be filed against the wrong dealership',
         coalesce(pg_get_functiondef(
           to_regprocedure('public.start_payment(text, uuid, uuid, numeric, text, text, jsonb)')::oid)
           like '%does not belong to that dealership%', false),
         'Money could land in the wrong dashboard. Re-run schema.sql.'
  -- Behaviour, and safe to run: a dealership that does not exist is owed
  -- nothing, which proves the function answers without touching a row.
  union all
  select 'an unknown dealership gets no upgrade credit',
         coalesce(public.upgrade_credit_for(gen_random_uuid(), 'scale') = 0, false),
         'upgrade_credit_for is missing or broken. Re-run schema.sql.'
  union all
  select 'an upgrade is priced with its credit by the server',
         coalesce(pg_get_functiondef(
           to_regprocedure('public.start_payment(text, uuid, uuid, numeric, text, text, jsonb)')::oid)
           like '%upgrade_credit_for%', false),
         'Upgrades are charged full price, and the Billing page will quote less than that. Re-run schema.sql.'
  union all
  select 'nobody can write their own membership row',
         not exists (select 1 from pg_policies
                      where schemaname = 'public' and tablename = 'memberships' and cmd <> 'SELECT'),
         'Someone could make themselves platform staff. This is serious.'

  -- ── The nightly sweep ──────────────────────────────────────────────────
  union all
  select 'extension: pg_cron', exists (select 1 from pg_extension where extname = 'pg_cron'),
         'Turn it on in Database -> Extensions, then re-run schema.sql.'
  union all
  select 'extension: pg_net', exists (select 1 from pg_extension where extname = 'pg_net'),
         'Turn it on in Database -> Extensions, then re-run schema.sql.'
  -- Deliberately not "select from cron.job": naming a table that does not
  -- exist fails when the query is parsed, not when that branch runs, so it
  -- would take the whole report down for anyone who has not turned pg_cron
  -- on yet -- which is exactly the person running this.
  union all
  select 'the cron schedule is reachable', to_regclass('cron.job') is not null,
         'pg_cron is not installed yet. The three lines below check the job itself.'
)
select
  case when ok then 'OK' else 'MISSING' end as status,
  thing,
  case when ok then '' else detail end as what_it_means
from results
order by ok, thing;

-- ── Is the nightly job actually there? ────────────────────────────────────
-- Run these separately, and only once pg_cron says OK above. They are
-- separate statements for the reason in the comment beside that check:
-- naming a table that does not exist fails when the query is parsed.
--
--   select jobname, schedule, active from cron.job where jobname = 'forecourt-plan-emails';
--
-- One row, active = true, schedule = '0 8 * * *' is what you want. That row
-- existing is itself the proof that the sweep address was found, because
-- schema.sql only schedules the job once it has one.
--
-- ── Is the sweep address stored? ──────────────────────────────────────────
--
--   select name, description, created_at from vault.secrets where name = 'forecourt_notify_url';
--
-- To see the address itself, including the secret in it:
--
--   select decrypted_secret from vault.decrypted_secrets where name = 'forecourt_notify_url';
--
-- ── Is the daily renewal job there? ───────────────────────────────────────
--
--   select jobname, schedule, active from cron.job where jobname = 'forecourt-plan-renewals';
--
-- One row, active = true, schedule = '0 7 * * *'. It posts to the payments
-- function, an hour before the email job posts to notify.
--
-- ── What renewals have been tried lately? ─────────────────────────────────
--
--   select d.name, r.period_ends::date, r.attempted_at, r.outcome, r.message
--     from public.plan_renewals r join public.dealerships d on d.id = r.dealership_id
--    order by r.attempted_at desc limit 20;
--
-- ── Which showrooms are samples, and on what plan? ────────────────────────
-- Not part of the report above, because a database with no samples in it is
-- a perfectly good database and would have shown up there as a problem.
--
--   select slug, plan, sells, rents, accept_deposit, finance_enabled
--     from public.dealerships where is_demo order by plan;
--
-- Five rows after running scripts/demo-showrooms.sql: one free, one starter,
-- one growth, two scale. Empty means that file has not been run yet.
--
-- ── Has anything been emailed yet? ────────────────────────────────────────
--
--   select kind, key, sent_at from public.sent_emails order by sent_at desc limit 20;
--
-- Empty is right until a dealership is within a week of renewing.
