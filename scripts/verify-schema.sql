-- ═══════════════════════════════════════════════════════════════════════════
-- Did schema.sql actually take?
--
-- Paste this whole file into the Supabase SQL editor and run it, any time
-- after running schema.sql. It reads only — it creates nothing, changes
-- nothing and deletes nothing — and returns one row per thing that should be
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
    ('table: dealer_payouts',          'public.dealer_payouts',          'Dealerships cannot set up how they get paid.')
  ) as v(thing, ident, detail)
),
-- Does a column exist on a table?
c as (
  select * from (values
    ('column: platform_settings.plan_prices',   'platform_settings', 'plan_prices',   'Plan prices are not editable; the console will error.'),
    ('column: platform_settings.plan_currency', 'platform_settings', 'plan_currency', 'Billing currency cannot be changed.'),
    ('column: platform_settings.yearly_months', 'platform_settings', 'yearly_months', 'The yearly discount has nowhere to live.'),
    ('column: platform_settings.brand_name',    'platform_settings', 'brand_name',    'Renaming the platform will fail.'),
    ('column: platform_settings.payment_options','platform_settings','payment_options','Dealerships see every payment option regardless.'),
    ('column: dealerships.plan_cancelled_at',   'dealerships',       'plan_cancelled_at', 'Cancelling cannot be limited to once a month.'),
    ('column: dealerships.plan_renews_at',      'dealerships',       'plan_renews_at','Subscriptions never expire.'),
    ('column: payments.collected_by',           'payments',          'collected_by',  'Refunds may go through the wrong account.')
  ) as v(thing, tbl, col, detail)
),
-- Does a function exist, with exactly these argument types?
f as (
  select * from (values
    ('function: plan_price(text, text)',      'plan_price',           'text, text',              'Yearly pricing will not work.'),
    ('function: plan_currency()',             'plan_currency',        '',                        'Plan payments will be refused as the wrong currency.'),
    ('function: set_plan_pricing(...)',       'set_plan_pricing',     'jsonb, text, integer',    'Saving prices in the console will fail.'),
    ('function: cancel_plan()',               'cancel_plan',          '',                        'Dealerships cannot cancel.'),
    ('function: resume_plan()',               'resume_plan',          '',                        'A cancelled dealership cannot switch back on.'),
    ('function: plan_emails_due()',           'plan_emails_due',      '',                        'The nightly sweep has nothing to ask.'),
    ('function: plan_lapsed(...)',            'plan_lapsed',          'text, timestamp with time zone, text', 'Lapsed storefronts stay public.'),
    ('function: set_brand_name(text)',        'set_brand_name',       'text',                    'Renaming the platform will fail.'),
    ('function: set_legal(text, text)',       'set_legal',            'text, text',              'Editing the legal pages will fail.'),
    ('function: record_assistant_gap(...)',   'record_assistant_gap', 'uuid, text',              'The assistant cannot record what it could not answer.')
  ) as v(thing, fname, args, detail)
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
  select f.thing,
         exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = f.fname
                    and pg_get_function_identity_arguments(p.oid) = f.args),
         f.detail
    from f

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
  select 'a paid plan with no renewal date never lapses',
         not public.plan_lapsed('scale', null, 'active'),
         'Seeded showrooms would go dark.'

  -- ── The nightly sweep ──────────────────────────────────────────────────
  union all
  select 'extension: pg_cron', exists (select 1 from pg_extension where extname = 'pg_cron'),
         'Turn it on in Database -> Extensions, then re-run schema.sql.'
  union all
  select 'extension: pg_net', exists (select 1 from pg_extension where extname = 'pg_net'),
         'Turn it on in Database -> Extensions, then re-run schema.sql.'
  union all
  select 'setting: app.notify_url', coalesce(current_setting('app.notify_url', true), '') <> '',
         'Run the alter database line, open a NEW SQL tab, re-run schema.sql.'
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
-- Run this separately, and only once pg_cron says OK above. It is a separate
-- statement for the reason in the comment beside that check.
--
--   select jobname, schedule, active from cron.job where jobname = 'forecourt-plan-emails';
--
-- One row, active = true, schedule = '0 8 * * *' is what you want.
--
-- ── Has anything been emailed yet? ────────────────────────────────────────
--
--   select kind, key, sent_at from public.sent_emails order by sent_at desc limit 20;
--
-- Empty is right until a dealership is within a week of renewing.
