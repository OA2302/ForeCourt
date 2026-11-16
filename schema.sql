-- ═══════════════════════════════════════════════════════════════════════════
-- FORECOURT — multi-tenant schema for Supabase / Postgres
--
-- Run this whole file in the Supabase SQL editor. It is idempotent: running it
-- again on an existing project is safe and upgrades the policies in place.
-- Then set REACT_APP_SUPABASE_URL and REACT_APP_SUPABASE_ANON_KEY in .env and
-- the app switches off demo data automatically.
--
-- The isolation rule: a dealership's staff can only ever touch rows whose
-- dealership_id matches a membership row for their user. Shoppers (anon) can
-- read active storefronts and place orders, and nothing else. Platform staff
-- (role = 'platform') see and manage everything.
--
-- ── After running this, make yourself the platform admin ───────────────────
--   1. Create your account: sign up in the app, or Supabase → Authentication
--      → Users → Add user.
--   2. Run:  select public.grant_platform_admin('you@example.com');
--      If that email has no account yet the grant is held as an invite and
--      applies the moment they sign up.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists "pgcrypto";

-- ── Tenants ───────────────────────────────────────────────────────────────
create table if not exists public.dealerships (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  tagline    text default '',
  city       text default '',
  email      text default '',
  phone      text default '',
  logo       text default '🚘',        -- an emoji, or a URL to an uploaded logo
  accent     text default '#2451d6',
  sells      boolean not null default true,
  rents      boolean not null default false,
  plan       text not null default 'starter',
  status     text not null default 'active',
  created_at timestamptz not null default now()
);

-- Everything a dealership can say and charge on its own storefront. Added
-- separately so an existing project upgrades in place.
alter table public.dealerships
  add column if not exists currency        text    not null default 'USD',
  -- The words on their storefront. Null means "use the sensible default".
  add column if not exists hero_eyebrow    text,
  add column if not exists hero_title      text,
  add column if not exists hero_blurb      text,
  add column if not exists highlights      text[]  not null default '{}',
  add column if not exists about_title     text,
  add column if not exists about_body      text,
  add column if not exists address         text    default '',
  add column if not exists hours           text    default '',
  add column if not exists sale_terms      text    default '',
  add column if not exists rental_terms    text    default '',
  -- Finance, the way a real forecourt advertises it.
  add column if not exists finance_enabled     boolean not null default false,
  add column if not exists finance_apr         numeric not null default 9.9,
  add column if not exists finance_deposit_pct int     not null default 10,
  add column if not exists finance_terms       int[]   not null default '{24,36,48,60}',
  -- Rental house rules, inherited by every vehicle that does not override them.
  add column if not exists rental_deposit    numeric,
  add column if not exists rental_min_days   int     not null default 1,
  add column if not exists rental_max_days   int,
  add column if not exists rental_min_age    int     not null default 21,
  add column if not exists rental_mileage    int,
  add column if not exists rental_insurance  boolean not null default true,
  -- What a customer may do at checkout. Enquiry is always allowed.
  add column if not exists accept_deposit  boolean not null default false,
  add column if not exists accept_full     boolean not null default false,
  add column if not exists deposit_pct     int     not null default 10,
  add column if not exists deposit_flat    numeric,
  -- Where their money lands once a provider is connected (Paystack subaccount
  -- code, Stripe account id). Null means the platform account collects.
  add column if not exists payout_account  text,
  -- Subscription state for their own plan.
  add column if not exists plan_status     text not null default 'active',
  add column if not exists plan_renews_at  timestamptz,
  add column if not exists plan_reference  text,
  -- When they last cancelled, so cancelling cannot be used as a switch to
  -- flick on and off. One a month; see cancel_plan().
  add column if not exists plan_cancelled_at timestamptz,
  -- A reservation is a promise with a clock on it, so say how long and whether
  -- the money comes back. Both appear on the button and in the confirmation.
  add column if not exists reserve_hold_hours int     not null default 48,
  add column if not exists reserve_refundable boolean not null default true,
  add column if not exists test_drives        boolean not null default true,
  add column if not exists part_exchange      boolean not null default true,
  -- The hire terms renters always ask about before they book.
  add column if not exists rental_excess      numeric,
  add column if not exists rental_fuel_policy text default 'Return it with the same fuel or charge you left with.',
  add column if not exists rental_cancel_hours int    not null default 24,
  -- What a day back late actually costs, stated as a number rather than left
  -- to whatever the dealer's free-text terms happen to say (or don't).
  add column if not exists rental_late_fee    numeric,
  -- The dealer's own words on the confirmation screen, under a headline the
  -- app picks from what actually happened (bought / reserved / hired / asked).
  add column if not exists success_message    text default '',
  -- Where else to find them. Each is a handle or a full link (WhatsApp takes
  -- a phone number); a blank one simply has no icon in the footer.
  add column if not exists social_instagram   text default '',
  add column if not exists social_facebook    text default '',
  add column if not exists social_tiktok      text default '',
  add column if not exists social_x           text default '',
  add column if not exists social_whatsapp    text default '',
  -- Marks the sample showrooms that ship with the platform, so the landing
  -- page can say so plainly and nobody mistakes one for a real trader. The
  -- flag is what makes them safe to delete later: nothing else depends on it.
  add column if not exists is_demo            boolean not null default false;

-- Who may operate which dealership. Platform staff hold a row with a null
-- dealership_id — they are not tied to one tenant, they oversee all of them.
create table if not exists public.memberships (
  user_id       uuid not null references auth.users(id) on delete cascade,
  dealership_id uuid references public.dealerships(id) on delete cascade,
  role          text not null default 'dealer',   -- 'dealer' | 'platform'
  created_at    timestamptz not null default now(),
  primary key (user_id)
);

-- A platform admin granted before they had an account. Claimed at first sign-in.
create table if not exists public.platform_admin_invites (
  email      text primary key,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ── Inventory ─────────────────────────────────────────────────────────────
create table if not exists public.vehicles (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  name          text not null,
  brand         text default '',
  year          int,
  body_type     text default 'Saloon',
  price         numeric,              -- null when the vehicle is rental-only
  daily_rate    numeric,              -- null when the vehicle is sale-only
  mileage       int default 0,
  fuel_type     text default 'Petrol',
  transmission  text default 'Automatic',
  seats         int default 5,
  stock         int not null default 0 check (stock >= 0),
  high_demand   boolean not null default false,
  featured      boolean not null default false,
  status        text not null default 'listed',
  description   text default '',
  features      text[] default '{}',
  images        text[] default '{}',
  created_at    timestamptz not null default now(),
  constraint has_a_price check (price is not null or daily_rate is not null)
);
create index if not exists vehicles_by_dealership on public.vehicles (dealership_id, created_at desc);

-- Sale and rental are independent offers on the same vehicle: a car can be for
-- sale, in the hire fleet, or both, and each side carries its own terms.
alter table public.vehicles
  add column if not exists for_sale   boolean not null default true,
  add column if not exists for_rent   boolean not null default false,
  -- Forecourt-standard sale detail.
  add column if not exists was_price        numeric,
  add column if not exists condition        text default 'Used',
  add column if not exists colour           text default '',
  add column if not exists doors            int,
  add column if not exists engine           text default '',
  add column if not exists reg              text default '',
  add column if not exists owners           int,
  add column if not exists service_history  text default '',
  add column if not exists warranty_months  int,
  add column if not exists finance_available boolean not null default true,
  -- Rate card and hire terms.
  add column if not exists weekly_rate       numeric,
  add column if not exists monthly_rate      numeric,
  add column if not exists security_deposit  numeric,
  add column if not exists mileage_allowance int,
  add column if not exists min_days          int,
  add column if not exists max_days          int,
  add column if not exists min_age           int,
  add column if not exists insurance_included boolean,
  -- A walkaround clip or a link to one — Growth plan and above, checked
  -- client-side in src/lib/plans.js the same way the other plan flags are.
  add column if not exists video             text,
  -- The hire side of a car that is also for sale, kept apart from the sale
  -- side. Two for sale and four in the hire fleet is two different numbers,
  -- and the shots you sell a car with are rarely the shots you hire it with.
  -- All four fall back to their sale counterpart when left empty, so a
  -- listing that does not want separate hire content never has to write it.
  add column if not exists rent_stock        int,
  add column if not exists rent_description  text,
  add column if not exists rent_images       text[],
  add column if not exists rent_video        text;

-- Older rows predate the flags: infer the offer from whichever price they hold.
update public.vehicles
   set for_sale = (price is not null),
       for_rent = (daily_rate is not null)
 where for_sale = true and for_rent = false and daily_rate is not null;

-- ── Sales ─────────────────────────────────────────────────────────────────
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  dealership_id  uuid not null references public.dealerships(id) on delete cascade,
  vehicle_id     uuid references public.vehicles(id) on delete set null,
  vehicle_name   text not null,
  customer_name  text not null,
  customer_email text not null,
  amount         numeric not null,
  status         text not null default 'pending',
  created_at     timestamptz not null default now()
);
create index if not exists orders_by_dealership on public.orders (dealership_id, created_at desc);

-- What the customer chose at checkout: enquire, put a deposit down, or pay in
-- full — and, if they asked for finance, the shape of the deal they want.
alter table public.orders
  add column if not exists currency         text not null default 'USD',
  add column if not exists intent           text not null default 'enquiry',  -- enquiry | deposit | full
  add column if not exists payment_status   text not null default 'unpaid',   -- unpaid | paid
  add column if not exists amount_paid      numeric not null default 0,
  add column if not exists payment_ref      text,
  add column if not exists payment_provider text,
  add column if not exists finance_wanted   boolean not null default false,
  add column if not exists finance_deposit  numeric,
  add column if not exists finance_term     int,
  add column if not exists finance_monthly  numeric,
  add column if not exists note             text default '',
  -- The two things every dealer asks that this did not: when do you want to
  -- drive it, and what are you trading in. `intent` gains 'test_drive'
  -- alongside enquiry, deposit and full.
  add column if not exists test_drive_at    timestamptz,
  add column if not exists px_wanted        boolean not null default false,
  add column if not exists px_reg           text default '',
  add column if not exists px_mileage       int,
  add column if not exists px_notes         text default '',
  -- The dealer's own word to the customer about this order — separate from
  -- `note`, which is what the customer told the dealer at checkout.
  add column if not exists dealer_note      text default '';

-- ── Rentals ───────────────────────────────────────────────────────────────
create table if not exists public.bookings (
  id             uuid primary key default gen_random_uuid(),
  dealership_id  uuid not null references public.dealerships(id) on delete cascade,
  vehicle_id     uuid references public.vehicles(id) on delete set null,
  vehicle_name   text not null,
  customer_name  text not null,
  customer_email text not null,
  starts_on      date not null,
  ends_on        date not null,
  days           int not null,
  total          numeric not null,
  status         text not null default 'pending',
  created_at     timestamptz not null default now(),
  constraint sane_dates check (ends_on > starts_on)
);
create index if not exists bookings_by_dealership on public.bookings (dealership_id, created_at desc);

-- `breakdown` keeps the rate card the quote was built from, so a booking can
-- still be explained to the customer months later even if the rates moved.
alter table public.bookings
  add column if not exists currency         text not null default 'USD',
  add column if not exists intent           text not null default 'enquiry',
  add column if not exists payment_status   text not null default 'unpaid',
  add column if not exists amount_paid      numeric not null default 0,
  add column if not exists payment_ref      text,
  add column if not exists payment_provider text,
  add column if not exists deposit_due      numeric,
  add column if not exists breakdown        jsonb,
  add column if not exists note             text default '',
  add column if not exists dealer_note      text default '';

-- ── Availability ──────────────────────────────────────────────────────────
-- A vehicle is unavailable because something is holding it, never because a
-- counter was decremented. Cancel the thing holding it and it is free again,
-- with no second write to get wrong — which is exactly what went wrong when an
-- unpaid enquiry marked a car sold out and cancelling never gave it back.
--
-- Shoppers cannot read orders or bookings, and must not be able to. So these
-- run as security definer and return counts, never a row belonging to someone.
create table if not exists public.vehicle_blocks (
  id         uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  reason     text default '',
  created_at timestamptz not null default now(),
  constraint sane_block check (ends_on >= starts_on)
);
create index if not exists blocks_by_vehicle on public.vehicle_blocks (vehicle_id, starts_on);

-- How many units of each vehicle on a storefront are spoken for right now. A
-- sale holds a unit once the dealer confirms it or money has actually arrived;
-- a hire holds one while a live booking covers today. This is what the grid's
-- Available/Reserved pill reads — it originally only looked at orders, so a
-- fully-booked rental car still showed "Available" on the storefront list
-- until you opened it and picked dates. The date-specific check for a
-- particular pick-up/return range is rental_conflicts(), below; this is its
-- "right now, at a glance" counterpart.
create or replace function public.dealership_availability(p_dealership uuid)
returns table (vehicle_id uuid, held int)
language sql
stable
security definer
set search_path = public
as $$
  select v.id,
         (select count(*)::int
            from public.orders o
           where o.vehicle_id = v.id
             and o.status <> 'cancelled'
             and (o.status in ('confirmed', 'completed')
                  or o.payment_status in ('deposit_paid', 'paid')))
         +
         (select count(*)::int
            from public.bookings b
           where b.vehicle_id = v.id
             and b.status not in ('cancelled', 'returned')
             and (b.status in ('confirmed', 'active')
                  or b.payment_status in ('deposit_paid', 'paid'))
             and b.starts_on <= current_date and b.ends_on > current_date)
    from public.vehicles v
   where v.dealership_id = p_dealership;
$$;

-- Units of one vehicle already taken across a date range: live bookings, plus
-- anything the dealer has blocked out by hand for servicing or an offline hire.
-- Bookings overlap on a half-open range, so a car returned on the 5th can go
-- out again on the 5th.
create or replace function public.rental_conflicts(p_vehicle uuid, p_from date, p_to date)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select (
    select count(*)::int
      from public.bookings b
     where b.vehicle_id = p_vehicle
       and b.status not in ('cancelled', 'returned')
       and (b.status in ('confirmed', 'active')
            or b.payment_status in ('deposit_paid', 'paid'))
       and b.starts_on < p_to
       and b.ends_on   > p_from
  ) + (
    select count(*)::int
      from public.vehicle_blocks k
     where k.vehicle_id = p_vehicle
       and k.starts_on <= p_to
       and k.ends_on   >= p_from
  );
$$;

-- The days a date picker should refuse, four months ahead.
create or replace function public.rental_blocked_days(p_vehicle uuid)
returns setof date
language sql
stable
security definer
set search_path = public
as $$
  with fleet as (
    -- The hire fleet, which is its own number: a car can be two for sale and
    -- four on hire. Falls back to stock when a dealer never split them.
    select greatest(coalesce(rent_stock, stock, 0), 0) as units
      from public.vehicles where id = p_vehicle
  ),
  days as (
    select generate_series(current_date, current_date + 120, interval '1 day')::date as d
  )
  select d
    from days, fleet
   where fleet.units = 0
      or public.rental_conflicts(p_vehicle, d, d + 1) >= fleet.units;
$$;

-- ── Shoppers ──────────────────────────────────────────────────────────────
-- A customer is an authenticated user with no membership row: nothing here
-- grants access to a dealership, only to their own orders and saved cars.
-- They sign in with a one-time code, so there is no password to store.
create table if not exists public.customer_profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text default '',
  phone      text default '',
  created_at timestamptz not null default now()
);

-- Who placed it. Null on orders taken before accounts were required, and on
-- anything a dealer enters on a customer's behalf.
alter table public.orders
  add column if not exists customer_id    uuid references auth.users(id),
  add column if not exists customer_phone text default '';
alter table public.bookings
  add column if not exists customer_id    uuid references auth.users(id),
  add column if not exists customer_phone text default '';
create index if not exists orders_by_customer   on public.orders (customer_id, created_at desc);
create index if not exists bookings_by_customer on public.bookings (customer_id, created_at desc);

-- customer_id above had no ON DELETE behaviour, which defaults to blocking
-- the delete outright — a customer who had ever ordered anything could not
-- have their account removed at all. The dealer's record of the sale should
-- outlive the account; only the link back to a now-gone person needs to go.
alter table public.orders   drop constraint if exists orders_customer_id_fkey;
alter table public.orders   add  constraint orders_customer_id_fkey   foreign key (customer_id) references auth.users(id) on delete set null;
alter table public.bookings drop constraint if exists bookings_customer_id_fkey;
alter table public.bookings add  constraint bookings_customer_id_fkey foreign key (customer_id) references auth.users(id) on delete set null;

-- Saved vehicles follow the customer between devices, rather than dying with
-- the browser tab they were saved in.
create table if not exists public.saved_vehicles (
  user_id    uuid not null references auth.users(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, vehicle_id)
);

-- ── Money that actually moved ─────────────────────────────────────────────
-- One row per attempt, written by the app when it starts a checkout and by the
-- provider webhook when it settles. Reconciliation lives here, not in the UI.
create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid references public.dealerships(id) on delete set null,
  kind          text not null,                    -- plan | order | booking
  subject_id    uuid,                             -- the order/booking it settles
  provider      text not null default 'simulated',
  reference     text unique not null,
  amount        numeric not null,
  currency      text not null default 'USD',
  status        text not null default 'pending',  -- pending | paid | failed | refunded
  email         text default '',
  detail        jsonb,
  created_at    timestamptz not null default now(),
  settled_at    timestamptz,
  refunded_at   timestamptz
);
create index if not exists payments_by_dealership on public.payments (dealership_id, created_at desc);

-- When a payment was acted on. apply_payment claims it by setting this, so a
-- payment moves an order, a hire or a plan along exactly once however many
-- times it is reported settled. Rows already paid before this column existed
-- are marked as applied, because they were.
alter table public.payments add column if not exists applied_at timestamptz;
update public.payments set applied_at = coalesce(settled_at, created_at)
 where status in ('paid', 'refunded') and applied_at is null;

-- refunded_at arrived after this table did, and `create table if not exists`
-- skips the whole block on a database that already has it — so any project
-- created before refunds existed never got the column, and every refund died
-- on "column refunded_at does not exist". Anything added to payments from
-- here on goes in this alter, not in the create above.
alter table public.payments
  add column if not exists settled_at  timestamptz,
  add column if not exists refunded_at timestamptz,
  add column if not exists email       text default '',
  add column if not exists detail      jsonb,
  -- Whose account took the money: 'platform' (Forecourt's, split to a dealer's
  -- bank or not) or 'dealer' (the dealer's own Paystack/Stripe keys). Checking
  -- and refunding a payment has to use the same account that took it.
  add column if not exists collected_by text not null default 'platform';

-- ── Stock decrement: removed ──────────────────────────────────────────────
-- decrement_stock() was security definer, granted to anon, and checked
-- nothing about who was calling. Anyone holding the anon key -- which ships
-- in the JavaScript bundle, as it is meant to -- could walk every vehicle id
-- on the platform and drive its stock to zero, putting every car on every
-- storefront out of stock. It had already stopped being called when orders
-- moved to derived availability, so it was dead code with a loaded gun in it.
--
-- Nothing replaces it: stock is edited through the dashboard, which goes
-- through the vehicles_write policy and is scoped to one dealership.
drop function if exists public.decrement_stock(uuid);

-- ── Payments ──────────────────────────────────────────────────────────────
-- One switch decides whether money is real. Until a provider is connected the
-- platform runs 'simulated': the same flow, the same rows, no card. Flip it to
-- 'paystack' or 'stripe' (platform console, or the statement below) once the
-- edge function holds a secret key, and the client code path does not change.
create table if not exists public.platform_settings (
  id                 int primary key default 1 check (id = 1),
  payments_provider  text not null default 'simulated',
  plan_currency      text not null default 'USD',
  updated_at         timestamptz not null default now()
);
insert into public.platform_settings (id) values (1) on conflict (id) do nothing;

create or replace function public.set_payments_provider(p_provider text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change the payments provider' using errcode = '42501';
  end if;
  -- Stripe stays available to a dealership on its own keys, but the
  -- platform itself bills through Paystack or Flutterwave.
  if p_provider not in ('simulated', 'paystack', 'flutterwave') then
    raise exception 'Unknown provider: %', p_provider;
  end if;
  update public.platform_settings set payments_provider = p_provider, updated_at = now() where id = 1;
  return p_provider;
end;
$$;

-- Which ways of getting paid a dealership may choose from. Forecourt's own
-- provider (above) is where plan subscriptions land and who collects for a
-- dealership that hasn't set anything up; this is the menu every dealership
-- sees on its own "Getting paid" page.
alter table public.platform_settings
  add column if not exists payment_options text[] not null
  default array['bank', 'paystack', 'stripe', 'flutterwave'];

-- The platform's own name, and its legal pages. Read by everyone (the
-- settings row is world-readable), written only by staff. Null legal text
-- means "use the wording that ships with the app" rather than "no policy" —
-- a blank privacy policy would be worse than the default one.
alter table public.platform_settings
  add column if not exists brand_name    text not null default 'Forecourt',
  add column if not exists legal_privacy text,
  add column if not exists legal_terms   text;

create or replace function public.set_brand_name(p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := btrim(coalesce(p_name, ''));
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can rename the platform' using errcode = '42501';
  end if;
  if char_length(clean) < 2 or char_length(clean) > 40 then
    raise exception 'A name is between 2 and 40 characters';
  end if;
  update public.platform_settings set brand_name = clean, updated_at = now() where id = 1;
  perform public.log_action('platform.rename', clean, jsonb_build_object('to', clean));
  return clean;
end;
$$;

create or replace function public.set_legal(p_privacy text, p_terms text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change the legal pages' using errcode = '42501';
  end if;
  update public.platform_settings
     set legal_privacy = nullif(btrim(coalesce(p_privacy, '')), ''),
         legal_terms   = nullif(btrim(coalesce(p_terms, '')), ''),
         updated_at    = now()
   where id = 1;
end;
$$;

create or replace function public.set_payment_options(p_options text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text[];
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change the payment options' using errcode = '42501';
  end if;
  select array_agg(distinct o order by o) into cleaned
    from unnest(p_options) as o
   where o in ('bank', 'paystack', 'stripe', 'flutterwave');
  -- Turning every option off would leave dealers no way to be paid at all
  -- and no explanation why, so it is refused rather than quietly allowed.
  if cleaned is null or array_length(cleaned, 1) = 0 then
    raise exception 'Leave at least one way for a dealership to get paid';
  end if;
  update public.platform_settings set payment_options = cleaned, updated_at = now() where id = 1;
  return cleaned;
end;
$$;

-- Forecourt's cut of a dealer's online payment, taken at the moment Paystack
-- splits it — only for dealers paid into their bank through Forecourt's own
-- Paystack. A dealer on their own keys is paid by their provider directly, so
-- there is nothing for Forecourt to take. Starts at 0: plans are the business.
alter table public.platform_settings
  add column if not exists commission_pct numeric not null default 0;

create or replace function public.set_commission(p_pct numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change the commission' using errcode = '42501';
  end if;
  if p_pct is null or p_pct < 0 or p_pct > 20 then
    raise exception 'Commission must be between 0 and 20 percent';
  end if;
  update public.platform_settings set commission_pct = round(p_pct, 2), updated_at = now() where id = 1;
  return round(p_pct, 2);
end;
$$;

-- The storefront chat assistant costs the platform money on every message, so
-- it has its own off switch and starts off. Leave it off while payments are
-- still in test mode — there, anyone can "pay" for Scale without paying.
alter table public.platform_settings
  add column if not exists assistant_enabled boolean not null default false;

create or replace function public.set_assistant_enabled(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can switch the assistant on or off' using errcode = '42501';
  end if;
  update public.platform_settings set assistant_enabled = coalesce(p_on, false), updated_at = now() where id = 1;
  return coalesce(p_on, false);
end;
$$;

-- Opens a payment attempt. Shoppers are anonymous, so this is deliberately
-- callable by anon — it only ever creates a pending row it just made up a
-- reference for, and settling is a separate, guarded step.
-- What each plan costs, and in what. Prices used to be written out here and
-- again in src/backend/seed.js, which meant changing one was a migration and
-- forgetting the other was a way to sell Scale for the price of Starter. They
-- live in platform_settings now, editable from the console; seed.js keeps only
-- what each plan *includes*, which is a product decision, not a number.
--
-- A year costs `yearly_months` months rather than twelve — one month on the
-- house by default, and the size of that discount is settable too.
alter table public.platform_settings
  add column if not exists plan_prices   jsonb not null default '{"starter": 49, "growth": 149, "scale": 399}'::jsonb,
  add column if not exists yearly_months int   not null default 11;

-- Dropped rather than replaced: the old one took a single argument, and a
-- defaulted second would leave two candidates for plan_price(text).
drop function if exists public.plan_price(text);

create or replace function public.plan_price(p_plan text, p_term text default 'month')
returns numeric
language sql
stable
as $$
  select coalesce(
    (select (s.plan_prices->>p_plan)::numeric
       * case when p_term = 'year' then greatest(s.yearly_months, 1) else 1 end
       from public.platform_settings s where s.id = 1),
    0);
$$;

create or replace function public.plan_currency()
returns text
language sql
stable
as $$
  select coalesce((select upper(plan_currency) from public.platform_settings where id = 1), 'USD');
$$;

-- Staff set both. A price is a whole number of whatever the currency is:
-- naira has no meaningful kobo at this size, and neither does a dollar plan.
create or replace function public.set_plan_pricing(p_prices jsonb, p_currency text, p_yearly_months int)
returns public.platform_settings
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.platform_settings;
  plan text;
  amount numeric;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change pricing' using errcode = '42501';
  end if;
  if p_yearly_months < 1 or p_yearly_months > 12 then
    raise exception 'A year has to cost between 1 and 12 months';
  end if;
  if coalesce(trim(p_currency), '') !~ '^[A-Za-z]{3}$' then
    raise exception 'A currency is three letters, like NGN or USD';
  end if;
  foreach plan in array array['starter', 'growth', 'scale'] loop
    if not (p_prices ? plan) then
      raise exception 'Missing a price for the % plan', plan;
    end if;
    amount := (p_prices->>plan)::numeric;
    if amount < 0 or amount <> round(amount) then
      raise exception 'The % price has to be a whole number, and not negative', plan;
    end if;
  end loop;

  update public.platform_settings
     set plan_prices   = jsonb_build_object(
           'starter', (p_prices->>'starter')::numeric,
           'growth',  (p_prices->>'growth')::numeric,
           'scale',   (p_prices->>'scale')::numeric),
         plan_currency = upper(trim(p_currency)),
         yearly_months = p_yearly_months,
         updated_at    = now()
   where id = 1
  returning * into row;
  perform public.log_action('platform.pricing', upper(trim(p_currency)), p_prices);
  return row;
end;
$$;

create or replace function public.plan_rank(p_plan text)
returns int
language sql
immutable
as $$
  select case p_plan when 'starter' then 1 when 'growth' then 2 when 'scale' then 3 else 0 end;
$$;

-- A subscription runs 31 days, then gets two days' grace, then the storefront
-- stops being public. Derived from the renewal date rather than flipped by a
-- scheduled job, because a date cannot drift out of step with itself the way
-- a status column can.
--
-- A free plan never lapses, and neither does a paid one with no renewal date
-- (seeded or staff-granted) — silence means "not billed", not "overdue".
-- plan_status = 'lapsed' is the manual override for staff; 'unpaid' is a paid
-- plan picked at sign-up that nobody has paid for yet.
create or replace function public.plan_lapsed(p_plan text, p_renews_at timestamptz, p_plan_status text)
returns boolean
language sql
stable
as $$
  select p_plan_status in ('lapsed', 'cancelled')
      or (public.plan_price(p_plan) > 0
          and (p_plan_status = 'unpaid'
               or (p_renews_at is not null and now() > p_renews_at + interval '2 days')));
$$;

-- ── Cancelling, and coming back ───────────────────────────────────────────
-- Cancelling hides the storefront the same way lapsing does, and keeps
-- everything: the cars, the orders, the settings, the dashboard. Paying again
-- brings it straight back, which is what apply_payment already does.
--
-- Limited to once every 30 days, because without that it is a free pause
-- button: cancel on the 2nd, resume for the weekend you have a buyer, cancel
-- again on the 5th. A dealership that genuinely wants to stop can stop; one
-- that wants to dip in and out pays for the month.
create or replace function public.cancel_plan()
returns public.dealerships
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.dealerships;
begin
  select * into d from public.dealerships where id = public.my_dealership();
  if not found then
    raise exception 'You do not run a dealership' using errcode = '42501';
  end if;
  if d.plan_status = 'cancelled' then
    raise exception 'This subscription is already cancelled';
  end if;
  if d.plan_status = 'unpaid' then
    raise exception 'There is nothing to cancel yet: this plan has not been paid for. Move to Free instead.' using errcode = '22023';
  end if;
  if d.plan_cancelled_at is not null and d.plan_cancelled_at > now() - interval '30 days' then
    raise exception 'You cancelled on % — cancelling is once a month, so the next time is %',
      to_char(d.plan_cancelled_at, 'DD Mon'), to_char(d.plan_cancelled_at + interval '30 days', 'DD Mon')
      using errcode = '22023';
  end if;

  update public.dealerships
     set plan_status = 'cancelled', plan_cancelled_at = now()
   where id = d.id
  returning * into d;
  return d;
end;
$$;

-- Coming back without paying: only possible while the time they already paid
-- for has not run out. Past that, apply_payment is the way back.
create or replace function public.resume_plan()
returns public.dealerships
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.dealerships;
begin
  select * into d from public.dealerships where id = public.my_dealership();
  if not found then
    raise exception 'You do not run a dealership' using errcode = '42501';
  end if;
  if d.plan_status <> 'cancelled' then
    return d;
  end if;
  if d.plan_renews_at is not null and d.plan_renews_at < now() then
    raise exception 'That subscription has run out — renewing it is a payment, not a switch'
      using errcode = '22023';
  end if;

  update public.dealerships set plan_status = 'active' where id = d.id returning * into d;
  return d;
end;
$$;

-- ── Upgrading part-way through a paid period ────────────────────────────
-- Moving up takes the unused share of the period already paid for off the
-- new plan: ten days left of a 31-day month at 49 is 15 off. A year works the
-- same way over 365 days. The new plan's period then starts on the day it is
-- paid for (see apply_payment), so the credit and the leftover days never
-- both count. It used to be a flat half off with 15 or more days left, which
-- gave nothing at 14 days and too little at 30.
--
-- Only money really taken counts. A dealership on its free first month has
-- paid nothing, gets nothing off, and keeps its free days on the new plan.
--
-- src/lib/upgrade.js carries the same rule for the demo and for showing the
-- figure early. This is the one that decides what is charged.
create or replace function public.upgrade_credit_for(p_dealership uuid, p_plan text)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d      public.dealerships;
  last   public.payments;
  left_d numeric;
  worth  numeric;
begin
  select * into d from public.dealerships where id = p_dealership;
  if not found then return 0; end if;
  if public.plan_rank(p_plan) <= public.plan_rank(d.plan) then return 0; end if;
  if d.plan_status <> 'active' or d.plan_renews_at is null or d.plan_reference is null then return 0; end if;

  select * into last from public.payments
   where reference = d.plan_reference and dealership_id = d.id
     and kind = 'plan' and status = 'paid';
  if not found or coalesce(last.detail->>'plan', '') <> d.plan then return 0; end if;
  if upper(last.currency) <> public.plan_currency() then return 0; end if;

  left_d := extract(epoch from (d.plan_renews_at - now())) / 86400.0;
  if left_d <= 0 then return 0; end if;

  -- What the running period was worth: the money, plus any credit that
  -- money was topped up with, unless that credit turned out to be spent.
  worth := last.amount + case when coalesce((last.detail->>'credit_void')::boolean, false) then 0
                              else coalesce((last.detail->>'credit')::numeric, 0) end;

  -- Only the latest payment counts. It covers the last stretch of whatever
  -- time is left, so its unused share is exact; an earlier early renewal is
  -- left out rather than guessed at. Whole units, rounded down, the way every
  -- price on the site is shown.
  return floor(least(worth, worth * left_d
    / case when coalesce(last.detail->>'term', 'month') = 'year' then 365.0 else 31.0 end));
end;
$$;

-- The same figure for whoever is signed in, so Billing can show it on the
-- button before anyone clicks. Nobody can ask about another dealership.
create or replace function public.upgrade_credit(p_plan text)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public.upgrade_credit_for(public.my_dealership(), p_plan);
end;
$$;

-- Whether the caller is one of the platform's own edge functions, holding the
-- service-role key. Read from the request's token, because inside a security
-- definer function current_user is always the owner, whoever called.
create or replace function public.is_service_call()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role';
$$;

create or replace function public.start_payment(
  p_kind text, p_dealership uuid, p_subject uuid,
  p_amount numeric, p_currency text, p_email text, p_detail jsonb default '{}'::jsonb
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  pay public.payments;
  subject_dealer   uuid;
  subject_customer uuid;
  subject_status   text;
  owed             numeric;
  still_due        numeric;
  cur              public.dealerships;
  v_credit         numeric := 0;
  v_block          text;
begin
  if p_kind not in ('plan', 'order', 'booking') then
    raise exception 'Unknown payment kind: %', p_kind;
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'A payment needs an amount';
  end if;

  -- The amount, the currency and the term all come from the browser. Without
  -- this, paying 1 of anything with detail.plan = 'scale' bought Scale. A plan
  -- is billed in the platform's own currency, at its full price, or not at all.
  if p_kind = 'plan' then
    -- Only the dealership's own people, platform staff, or the renewal run
    -- (the payments function, on the service key). Anyone could open a plan
    -- payment against any dealership before, and in test mode settle it for
    -- nothing: another showroom moved onto a smaller plan in two calls.
    if not (coalesce(p_dealership = public.my_dealership(), false)
            or public.is_platform_staff() or public.is_service_call()) then
      raise exception 'Only that dealership can pay for its plan' using errcode = '42501';
    end if;
    if coalesce(p_detail->>'plan', '') not in ('starter', 'growth', 'scale') then
      raise exception 'Unknown plan: %', p_detail->>'plan';
    end if;
    if coalesce(p_detail->>'term', 'month') not in ('month', 'year') then
      raise exception 'A plan is billed by the month or by the year';
    end if;
    v_block := public.move_down_blocked(p_dealership, p_detail->>'plan');
    if v_block is not null then
      raise exception '%', v_block using errcode = '22023';
    end if;
    -- An upgrade part-way through a paid month can have something taken off.
    -- The database works that out, and whatever the browser wrote in detail
    -- about a credit is thrown away and replaced, so apply_payment can trust
    -- what the row says. credit_from and credit_ref record where the
    -- dealership stood, so a credit that gets spent twice can be caught.
    -- The credit stops one unit short of the new price: a yearly plan with
    -- most of its year left can be worth more than a month of the next plan
    -- up, and a payment still has to be for something.
    select * into cur from public.dealerships where id = p_dealership;
    -- Paying for the plan already running only opens four days before its
    -- time runs out, or once it has. Earlier than that it would stack month
    -- on month with no end. The renewal job charges on the day itself, so it
    -- is always inside this. A cancelled plan with time left switches back
    -- on for nothing, through resume_plan(), rather than paying again.
    if cur.plan = p_detail->>'plan' and cur.plan_status in ('active', 'cancelled')
       and cur.plan_renews_at > now() + interval '4 days' then
      raise exception 'Your % plan is paid up to %. Renewing opens on %.',
        initcap(cur.plan), to_char(cur.plan_renews_at, 'FMDD Mon YYYY'),
        to_char(cur.plan_renews_at - interval '4 days', 'FMDD Mon YYYY') using errcode = '22023';
    end if;
    owed := public.plan_price(p_detail->>'plan', coalesce(p_detail->>'term', 'month'));
    v_credit := least(public.upgrade_credit_for(p_dealership, p_detail->>'plan'), greatest(owed - 1, 0));
    if upper(coalesce(nullif(p_currency, ''), public.plan_currency())) <> public.plan_currency()
       or p_amount + v_credit < owed then
      raise exception 'That is not the price of the % plan', p_detail->>'plan' using errcode = '22023';
    end if;
    p_detail := (coalesce(p_detail, '{}'::jsonb) - 'credit' - 'credit_from' - 'credit_ref' - 'credit_void')
             || jsonb_build_object('credit', v_credit, 'credit_from', cur.plan, 'credit_ref', cur.plan_reference);
  end if;

  -- An order or a hire is priced by the row it settles, never by the browser.
  -- Only plans were checked here: everything else took whatever amount the
  -- client sent, so a shopper could open a payment of 1 against a car worth
  -- millions, pay it for real, and have apply_payment mark the order
  -- confirmed -- which holds that vehicle on the storefront. Repeat it across
  -- the platform and every car reads as reserved.
  if p_kind in ('order', 'booking') then
    if p_subject is null then
      raise exception 'A payment for an % needs one to settle', p_kind;
    end if;

    -- What is owed, worked out in SQL rather than in an IF. PL/pgSQL parses
    -- an IF condition up to the first THEN it meets, and a CASE expression is
    -- full of THENs -- so `if x < case when ... then ... end then` is a
    -- syntax error, which is exactly how this arrived the first time.
    if p_kind = 'order' then
      select o.dealership_id, o.customer_id, o.status,
             case when o.intent = 'full' then o.amount
                  when coalesce(d.deposit_flat, 0) > 0 then least(d.deposit_flat, o.amount)
                  else round(o.amount * coalesce(d.deposit_pct, 10) / 100.0) end,
             o.amount - coalesce(o.amount_paid, 0)
        into subject_dealer, subject_customer, subject_status, owed, still_due
        from public.orders o
        join public.dealerships d on d.id = o.dealership_id
       where o.id = p_subject;
    else
      -- bookings.total is the hire subtotal; paying "in full" also collects
      -- the security deposit on top, so the subtotal is the floor either way.
      select b.dealership_id, b.customer_id, b.status,
             case when b.intent = 'full' then b.total
                  when coalesce(d.deposit_flat, 0) > 0 then least(d.deposit_flat, b.total)
                  else round(b.total * coalesce(d.deposit_pct, 10) / 100.0) end,
             b.total + coalesce(b.deposit_due, 0) - coalesce(b.amount_paid, 0)
        into subject_dealer, subject_customer, subject_status, owed, still_due
        from public.bookings b
        join public.dealerships d on d.id = b.dealership_id
       where b.id = p_subject;
    end if;

    if subject_dealer is null then
      raise exception 'No such order or booking';
    end if;
    -- A car with no price, or a hire with no total, has nothing to take money
    -- for; a payment against it would mark it paid for whatever was sent.
    if coalesce(owed, 0) <= 0 then
      raise exception 'There is nothing to pay on this %', p_kind using errcode = '22023';
    end if;
    -- The dealership is named by the browser too, and a payment filed against
    -- the wrong one lands in the wrong dashboard and the wrong account.
    if p_dealership is distinct from subject_dealer then
      raise exception 'That payment does not belong to that dealership' using errcode = '42501';
    end if;

    -- Paid for by the customer who placed it, its dealership, or staff.
    if not (coalesce(subject_customer = auth.uid(), false)
            or coalesce(subject_dealer = public.my_dealership(), false)
            or public.is_platform_staff() or public.is_service_call()) then
      raise exception 'That is not yours to pay for' using errcode = '42501';
    end if;
    if subject_status in ('cancelled', 'refunded') then
      raise exception 'That % has been cancelled, so there is nothing to pay', p_kind using errcode = '22023';
    end if;
    -- Never more than is still owed. A second checkout opened for the same
    -- order used to be for the whole price again, so a buyer with two tabs
    -- open could pay for one car twice.
    if coalesce(still_due, 0) <= 0.5 then
      raise exception 'This % is already paid', p_kind using errcode = '22023';
    end if;
    if p_amount > still_due + 0.5 then
      raise exception 'That is more than is still owed on this %', p_kind using errcode = '22023';
    end if;
    -- Half a unit of slack, the same rounding allowance apply_payment uses.
    -- What is left can be less than a deposit once some has been paid.
    if p_amount + 0.5 < least(coalesce(owed, 0), still_due) then
      raise exception 'That is less than is owed on this %', p_kind using errcode = '22023';
    end if;
  end if;

  insert into public.payments (dealership_id, kind, subject_id, provider, reference, amount, currency, email, detail)
  values (
    p_dealership, p_kind, p_subject,
    (select payments_provider from public.platform_settings where id = 1),
    -- gen_random_uuid() is native to Postgres (pg_catalog), unlike
    -- gen_random_bytes() which pgcrypto installs into Supabase's `extensions`
    -- schema — invisible to a function pinned to search_path = public, which
    -- these all are on purpose. Sidestepping the extension avoids relying on
    -- exactly where it happens to be installed.
    -- 24 hex characters of an md5 over a random uuid: 96 random bits. It is
    -- the key to a receipt link, so it must not be guessable.
    'FC-' || upper(left(md5(gen_random_uuid()::text || clock_timestamp()::text), 24)),
    p_amount, coalesce(nullif(p_currency, ''), 'USD'), coalesce(p_email, ''), coalesce(p_detail, '{}'::jsonb)
  )
  returning * into pay;
  return pay;
end;
$$;

-- Marks a payment settled and applies what it bought. Refuses outright once a
-- real provider is connected: from then on only the webhook (service role,
-- which bypasses RLS and this guard) may say that money arrived.
--
-- p_card is the test-mode card a dealer asked to renew their plan on. There
-- is no real card behind it, only what to show: brand, last four, expiry.
-- The old one-argument version goes first, or a call with one argument would
-- match both and fail as ambiguous.
drop function if exists public.settle_payment(text);
create or replace function public.settle_payment(p_reference text, p_card jsonb default null)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  pay      public.payments;
  provider text;
begin
  select payments_provider into provider from public.platform_settings where id = 1;
  if provider <> 'simulated' then
    raise exception 'Payments are live — only the provider webhook can settle a payment' using errcode = '42501';
  end if;

  -- Even in test mode, only whoever the payment is for: the buyer of an
  -- order or hire, or the dealership paying for its plan.
  select * into pay from public.payments where reference = p_reference;
  if pay.id is not null and not (
       public.is_platform_staff()
       or coalesce(pay.dealership_id = public.my_dealership(), false)
       or (pay.kind = 'order' and exists (select 1 from public.orders o where o.id = pay.subject_id and o.customer_id = auth.uid()))
       or (pay.kind = 'booking' and exists (select 1 from public.bookings b where b.id = pay.subject_id and b.customer_id = auth.uid()))) then
    raise exception 'That is not your payment' using errcode = '42501';
  end if;
  pay := null;

  update public.payments
     set status = 'paid', settled_at = now(),
         detail = case
           when p_card is not null and kind = 'plan' then coalesce(detail, '{}'::jsonb) || jsonb_build_object(
             'save_card', true,
             'card_brand', left(coalesce(p_card->>'brand', 'Card'), 20),
             'card_last4', right(regexp_replace(coalesce(p_card->>'last4', ''), '[^0-9]', '', 'g'), 4),
             'card_exp_month', p_card->>'exp_month',
             'card_exp_year', p_card->>'exp_year')
           else detail end
   where reference = p_reference and status = 'pending' and payments.provider = 'simulated'
  returning * into pay;

  if pay.id is null then
    raise exception 'No pending payment with that reference';
  end if;

  perform public.apply_payment(pay.id);
  select * into pay from public.payments where id = pay.id;
  return pay;
end;
$$;

-- A dealership's own settled payment, given back. Every deposit screen and
-- storefront toggle promises a shopper "refundable" — until this existed,
-- nothing in the app could actually honour that beyond a dealer cancelling
-- the order and the money staying collected with no record it was owed back.
-- Live payments refund through the payments edge function instead, the same
-- split as settling: only it holds a key a real provider will act on.
create or replace function public.refund_payment(p_kind text, p_subject uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  provider text;
  dealer   uuid;
  n        int;
  back     numeric;
begin
  select payments_provider into provider from public.platform_settings where id = 1;
  if provider <> 'simulated' then
    raise exception 'Payments are live — refund through the payments function, not this one' using errcode = '42501';
  end if;
  if p_kind not in ('order', 'booking') then
    raise exception 'Unknown payment kind: %', p_kind;
  end if;

  if p_kind = 'order' then select dealership_id into dealer from public.orders where id = p_subject;
  else select dealership_id into dealer from public.bookings where id = p_subject;
  end if;
  -- coalesce, because a caller with no dealership makes the comparison null,
  -- and `not (null or false)` is null, which IF treats as false: the refusal
  -- never fired, and anyone signed in could refund any dealership's payment.
  if dealer is null or not (coalesce(dealer = public.my_dealership(), false) or public.is_platform_staff()) then
    raise exception 'Not your order' using errcode = '42501';
  end if;

  -- A direct bank transfer was never taken online, so it is not given back
  -- here either: the dealer sends it back from their bank and marks it.
  with gone as (
    update public.payments pm
       set status = 'refunded', refunded_at = now()
     where pm.kind = p_kind and pm.subject_id = p_subject and pm.status = 'paid' and pm.provider <> 'transfer'
    returning pm.amount
  )
  select count(*), coalesce(sum(amount), 0) into n, back from gone;

  if n > 0 then
    -- Take off what went back, not everything: a card deposit refunded on an
    -- order whose balance came by transfer still has that balance paid.
    if p_kind = 'order' then
      update public.orders
         set amount_paid    = greatest(coalesce(amount_paid, 0) - back, 0),
             payment_status = case
               when greatest(coalesce(amount_paid, 0) - back, 0) + 0.5 >= amount
                    and greatest(coalesce(amount_paid, 0) - back, 0) > 0 then 'paid'
               when greatest(coalesce(amount_paid, 0) - back, 0) > 0.5 then 'deposit_paid'
               else 'refunded' end
       where id = p_subject;
    else
      update public.bookings
         set amount_paid    = greatest(coalesce(amount_paid, 0) - back, 0),
             payment_status = case
               when greatest(coalesce(amount_paid, 0) - back, 0) + 0.5 >= total
                    and greatest(coalesce(amount_paid, 0) - back, 0) > 0 then 'paid'
               when greatest(coalesce(amount_paid, 0) - back, 0) > 0.5 then 'deposit_paid'
               else 'refunded' end
       where id = p_subject;
    end if;
  end if;

  return n;
end;
$$;

-- A customer calling off their own order or booking.
--
-- RLS lets a shopper read their own rows but not update them, which is right —
-- they should not be able to mark a hire "returned" or an order "completed".
-- Cancelling their own is the one change that is genuinely theirs to make, so
-- it happens here, where the rules can be checked: it has to be their row, and
-- it has to be something not already under way. Money is deliberately left
-- alone; a refund is the dealer's decision, and the note says so.
create or replace function public.cancel_mine(p_kind text, p_subject uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if p_kind not in ('order', 'booking') then
    raise exception 'Unknown kind: %', p_kind;
  end if;

  if p_kind = 'order' then
    update public.orders
       set status = 'cancelled'
     where id = p_subject
       and customer_id = auth.uid()
       and status in ('pending', 'confirmed');
  else
    update public.bookings
       set status = 'cancelled'
     where id = p_subject
       and customer_id = auth.uid()
       and status in ('pending', 'confirmed')
       and starts_on > current_date;      -- once it has started, talk to the dealer
  end if;

  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- What a settled payment actually changes. Called by settle_payment above and
-- by the provider webhook once it has verified the charge.
create or replace function public.apply_payment(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p          public.payments;
  d          public.dealerships;
  term_days  int;
  n_days     int;
  v_price    numeric;
  v_credit   numeric;
  voided     boolean := false;
  starts_now boolean;
begin
  select * into p from public.payments where id = p_payment;
  if not found or p.status <> 'paid' then return; end if;

  -- Once, and only once. A customer coming back from checkout and the
  -- provider's webhook often land in the same second and both call this.
  -- Before, both went through: a hire marked paid twice over, a plan given
  -- two months for one payment. The update takes a row lock, so a second
  -- caller waits for the first, then finds the payment already claimed.
  update public.payments set applied_at = now()
   where id = p_payment and applied_at is null;
  if not found then return; end if;

  -- "Paid" follows the money that actually arrived, not what the payment was
  -- started as: the amount comes from the browser, so a payment begun as
  -- "full" for less than is owed used to mark the order paid. Now it's paid
  -- once the whole price has arrived, and a deposit otherwise (a finance
  -- deposit included — the rest is still owed) — with the real figure in
  -- amount_paid for the dealer to see.
  if p.kind = 'order' then
    -- Two checkouts for one order, both paid: the money is real, so it still
    -- counts, but the second is marked for the dealer to give back.
    if exists (select 1 from public.orders where id = p.subject_id and coalesce(amount_paid, 0) + 0.5 >= amount) then
      update public.payments set detail = coalesce(detail, '{}'::jsonb) || '{"overpaid": true}'::jsonb where id = p.id;
    end if;
    update public.orders
       set payment_status = case when coalesce(amount_paid, 0) + p.amount + 0.5 >= amount then 'paid' else 'deposit_paid' end,
           amount_paid    = coalesce(amount_paid, 0) + p.amount,
           payment_ref    = p.reference,
           payment_provider = p.provider,
           status         = case when status = 'pending' then 'confirmed' else status end
     where id = p.subject_id;

  elsif p.kind = 'booking' then
    if exists (select 1 from public.bookings where id = p.subject_id
                and coalesce(amount_paid, 0) + 0.5 >= total + coalesce(deposit_due, 0)) then
      update public.payments set detail = coalesce(detail, '{}'::jsonb) || '{"overpaid": true}'::jsonb where id = p.id;
    end if;
    update public.bookings
       set payment_status = case when coalesce(amount_paid, 0) + p.amount + 0.5 >= total then 'paid' else 'deposit_paid' end,
           amount_paid    = coalesce(amount_paid, 0) + p.amount,
           payment_ref    = p.reference,
           payment_provider = p.provider,
           status         = case when status = 'pending' then 'confirmed' else status end
     where id = p.subject_id;

  elsif p.kind = 'plan' then
    select * into d from public.dealerships where id = p.dealership_id;
    if not found or upper(p.currency) <> public.plan_currency() then return; end if;

    term_days := case when coalesce(p.detail->>'term', 'month') = 'year' then 365 else 31 end;
    v_price   := public.plan_price(p.detail->>'plan', coalesce(p.detail->>'term', 'month'));
    v_credit  := coalesce((p.detail->>'credit')::numeric, 0);

    -- A credit only counts if the dealership is still where it stood when the
    -- credit was worked out. Otherwise it has been spent already, say by two
    -- upgrade checkouts paid one after the other, and it is marked void.
    if v_credit > 0 and (d.plan is distinct from p.detail->>'credit_from'
                         or d.plan_reference is distinct from p.detail->>'credit_ref') then
      v_credit := 0;
      voided   := true;
      update public.payments set detail = detail || '{"credit_void": true}'::jsonb where id = p.id;
    end if;

    n_days := term_days;
    if p.amount + v_credit < v_price then
      -- Short and never had a credit: an older row, or a provider replaying
      -- something odd. It records the money and buys nothing, as before.
      if not voided then return; end if;
      -- Short because its credit was spent: the money was real, so it buys
      -- the days it covers rather than nothing.
      n_days := floor(term_days * p.amount / v_price);
      if n_days < 1 then return; end if;
    end if;

    -- An upgrade on time that was paid for starts today; the credit is what
    -- the leftover days were worth. Everything else, a renewal, a move down,
    -- or an upgrade during the free first month, adds on to what is left.
    -- Paying clears a cancellation, which is what resuming one means.
    starts_now := public.plan_rank(p.detail->>'plan') > public.plan_rank(d.plan)
                  and d.plan_reference is not null;

    update public.dealerships
       set plan           = coalesce(p.detail->>'plan', plan),
           plan_status    = 'active',
           plan_renews_at = case when starts_now then now()
                                 else greatest(now(), coalesce(plan_renews_at, now())) end
                          + interval '1 day' * n_days,
           plan_reference = p.reference
     where id = p.dealership_id;

    -- What the plan does not include is switched off here, not by the
    -- browser: a hosted checkout never comes back to the page that used to.
    perform public.fit_to_plan(p.dealership_id);

    -- Test mode keeps the card it was asked to, as a marker only: there is
    -- no real card behind a simulated payment. Live cards are kept by the
    -- payments function, which is the only thing that sees them.
    if p.provider = 'simulated' and coalesce((p.detail->>'save_card')::boolean, false) then
      insert into public.plan_cards (dealership_id, provider, brand, last4, exp_month, exp_year, saved_at)
      values (p.dealership_id, 'simulated', coalesce(p.detail->>'card_brand', 'Card'),
              right(coalesce(p.detail->>'card_last4', ''), 4),
              case when p.detail->>'card_exp_month' ~ '^[0-9]{1,2}$' then (p.detail->>'card_exp_month')::int end,
              case when p.detail->>'card_exp_year' ~ '^[0-9]{2,4}$' then (p.detail->>'card_exp_year')::int end, now())
      on conflict (dealership_id) do update
        set provider = excluded.provider, brand = excluded.brand, last4 = excluded.last4,
            exp_month = excluded.exp_month, exp_year = excluded.exp_year, saved_at = excluded.saved_at;
      insert into public.plan_card_secrets (dealership_id, secret, updated_at)
      values (p.dealership_id, 'sim:' || right(coalesce(p.detail->>'card_last4', ''), 4), now())
      on conflict (dealership_id) do update set secret = excluded.secret, updated_at = excluded.updated_at;
    end if;
  end if;
end;
$$;

-- A payment the provider has confirmed, settled and applied in one go. The
-- payments function used to mark it paid and then apply it as two writes: if
-- the second failed, every retry saw "paid" and stopped there, and the order
-- or plan was never moved on. Now both happen in one transaction, and a
-- payment an older version left paid but unapplied is applied on the next
-- try. True only for the call that moved it to paid, so the receipt and a
-- kept card happen once. Service role only: the provider's word, checked by
-- the payments function, is the one thing allowed to call it.
create or replace function public.settle_verified(p_reference text, p_provider_ref text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  pay public.payments;
begin
  update public.payments
     set status = 'paid', settled_at = now(),
         detail = coalesce(detail, '{}'::jsonb) || jsonb_build_object('provider_reference', p_provider_ref)
   where reference = p_reference and status in ('pending', 'failed')
  returning * into pay;
  if pay.id is not null then
    perform public.apply_payment(pay.id);
    return true;
  end if;
  select * into pay from public.payments where reference = p_reference;
  if pay.id is null then
    raise exception 'Unknown payment reference';
  end if;
  if pay.status = 'paid' then
    perform public.apply_payment(pay.id);    -- does nothing once applied
  end if;
  return false;
end;
$$;

-- A refund the provider has accepted, written down in one go: the payment
-- marked refunded and what it paid taken off its order or hire. These were
-- separate writes, so a failure between them left a refunded payment on an
-- order still reading as paid. Safe to call twice. Service role only.
create or replace function public.finish_refund(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.payments;
begin
  update public.payments set status = 'refunded', refunded_at = now()
   where id = p_payment and status in ('paid', 'refunding')
  returning * into p;
  if p.id is null then return; end if;

  if p.kind = 'order' then
    update public.orders
       set amount_paid    = greatest(coalesce(amount_paid, 0) - p.amount, 0),
           payment_status = case
             when greatest(coalesce(amount_paid, 0) - p.amount, 0) + 0.5 >= amount
                  and greatest(coalesce(amount_paid, 0) - p.amount, 0) > 0 then 'paid'
             when greatest(coalesce(amount_paid, 0) - p.amount, 0) > 0.5 then 'deposit_paid'
             else 'refunded' end
     where id = p.subject_id;
  elsif p.kind = 'booking' then
    update public.bookings
       set amount_paid    = greatest(coalesce(amount_paid, 0) - p.amount, 0),
           payment_status = case
             when greatest(coalesce(amount_paid, 0) - p.amount, 0) + 0.5 >= total
                  and greatest(coalesce(amount_paid, 0) - p.amount, 0) > 0 then 'paid'
             when greatest(coalesce(amount_paid, 0) - p.amount, 0) > 0.5 then 'deposit_paid'
             else 'refunded' end
     where id = p.subject_id;
  end if;
end;
$$;

-- What a receipt link shows, to whoever holds the reference: the long random
-- reference is the key, the way a provider's own receipt link is. A buyer
-- coming back from checkout could not read their payment before, because
-- only the dealership can read the payments table, so every one of them was
-- told it could not be found. Status, amount, what it was for and who was
-- paid; never the payer's email, the provider's keys or anything else of the
-- dealership's but its name and the message it wrote for its buyers.
-- It gained success_message, and a function's columns can't change in place.
drop function if exists public.payment_receipt(text);
create or replace function public.payment_receipt(p_reference text)
returns table (
  reference text, status text, kind text, amount numeric, currency text,
  created_at timestamptz, settled_at timestamptz, refunded_at timestamptz,
  method text, intent text, item text, plan text, term text, starts_on date, ends_on date,
  dealership_name text, dealership_slug text, total_price numeric, paid_so_far numeric, test_mode boolean,
  success_message text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.reference, p.status, p.kind, p.amount, p.currency, p.created_at, p.settled_at, p.refunded_at,
         coalesce(p.detail->>'method', case when p.provider = 'transfer' then 'direct' end),
         p.detail->>'intent',
         coalesce(o.vehicle_name, b.vehicle_name, p.detail->>'vehicle'),
         p.detail->>'plan', p.detail->>'term',
         b.starts_on, b.ends_on,
         d.name, d.slug,
         coalesce(o.amount, b.total + coalesce(b.deposit_due, 0)),
         coalesce(o.amount_paid, b.amount_paid),
         p.provider = 'simulated' or coalesce((p.detail->>'test_mode')::boolean, false),
         case when p.kind in ('order', 'booking') then nullif(trim(d.success_message), '') end
    from public.payments p
    left join public.dealerships d on d.id = p.dealership_id
    left join public.orders o   on p.kind = 'order'   and o.id = p.subject_id
    left join public.bookings b on p.kind = 'booking' and b.id = p.subject_id
   where p.reference = p_reference and length(p_reference) >= 10;
$$;

-- Counters for the payments function's limits: how often one person or one
-- connection may look up a bank account, start a checkout or check a
-- payment. Keyed by a user id or a hash of the IP, never the IP itself.
create table if not exists public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);

-- True while under the limit. Old windows are cleared now and then, so the
-- table stays small without a cron job.
create or replace function public.rate_hit(p_key text, p_window_seconds int, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1));
  n int;
begin
  insert into public.rate_limits (key, window_start, hits) values (left(p_key, 200), w, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into n;
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;
  return n <= p_limit;
end;
$$;

-- ── Who am I ──────────────────────────────────────────────────────────────
-- Helper: the dealership the current user operates, if any.
create or replace function public.my_dealership()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select dealership_id from public.memberships where user_id = auth.uid();
$$;

create or replace function public.is_platform_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.memberships where user_id = auth.uid() and role = 'platform');
$$;

-- ── Signing up ────────────────────────────────────────────────────────────
-- A tenant and its first membership must appear together or not at all, so
-- both happen inside one security-definer function rather than two client
-- round-trips that can half-fail. The client never inserts into dealerships.

-- The free slug nearest the one asked for: northgate, northgate-2, northgate-3…
create or replace function public.unique_slug(p_slug text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  base      text;
  candidate text;
  n         int := 1;
begin
  base := trim(both '-' from left(regexp_replace(lower(coalesce(p_slug, '')), '[^a-z0-9]+', '-', 'g'), 40));
  if base = '' then base := 'dealership'; end if;
  candidate := base;
  while exists (select 1 from public.dealerships where slug = candidate) or public.reserved_slug(candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end;
$$;

create or replace function public.new_dealership_for(p_user uuid, d jsonb)
returns public.dealerships
language plpgsql
security definer
set search_path = public
as $$
declare
  created public.dealerships;
begin
  -- Signing up picks a plan without paying for it. There is no free month:
  -- a paid plan starts 'unpaid', with its storefront closed, until its first
  -- payment opens it, and the dealer can move to Free at any point instead.
  -- Free is live at once and never has a renewal date.
  insert into public.dealerships (slug, name, tagline, city, email, phone, logo, accent, sells, rents, plan, plan_status, plan_renews_at)
  values (
    public.unique_slug(coalesce(nullif(d->>'slug', ''), d->>'name')),
    coalesce(nullif(trim(d->>'name'), ''), 'New dealership'),
    coalesce(d->>'tagline', ''),
    coalesce(d->>'city', ''),
    coalesce(d->>'email', ''),
    coalesce(d->>'phone', ''),
    coalesce(nullif(d->>'logo', ''), '🚘'),
    coalesce(nullif(d->>'accent', ''), '#2451d6'),
    coalesce((d->>'sells')::boolean, true),
    coalesce((d->>'rents')::boolean, false),
    coalesce(nullif(d->>'plan', ''), 'free'),
    case when public.plan_price(coalesce(nullif(d->>'plan', ''), 'free')) > 0 then 'unpaid' else 'active' end,
    null
  )
  returning * into created;

  insert into public.memberships (user_id, dealership_id, role)
  values (p_user, created.id, 'dealer')
  on conflict (user_id) do update set dealership_id = excluded.dealership_id, role = 'dealer';

  return created;
end;
$$;

-- Called by a signed-in user who does not run a dealership yet.
create or replace function public.create_dealership(payload jsonb)
returns public.dealerships
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  m   public.memberships;
begin
  if uid is null then
    raise exception 'Sign in before opening a storefront' using errcode = '42501';
  end if;

  select * into m from public.memberships where user_id = uid;
  if found and m.role = 'platform' then
    raise exception 'Platform staff manage tenants, they do not own one' using errcode = '42501';
  end if;
  if found and m.dealership_id is not null then
    raise exception 'This account already runs a dealership' using errcode = '42501';
  end if;

  return public.new_dealership_for(uid, payload);
end;
$$;

-- Called on every sign-in. Turns a bare auth user into a member:
--   • already a member          → nothing to do
--   • invited as platform staff → platform admin, invite consumed
--   • signed up with storefront details in their metadata → tenant created
-- This is what makes email-confirmation signups work: the storefront details
-- ride along in user metadata and become a real tenant at first sign-in.
create or replace function public.claim_membership()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  m       public.memberships;
  u       record;
  pending jsonb;
  d       public.dealerships;
begin
  if uid is null then return null; end if;

  select * into m from public.memberships where user_id = uid;
  if found then
    return jsonb_build_object('role', m.role, 'dealership_id', m.dealership_id);
  end if;

  select email, raw_user_meta_data, email_confirmed_at into u from auth.users where id = uid;

  if exists (select 1 from public.platform_admin_invites i where lower(i.email) = lower(u.email)) then
    insert into public.memberships (user_id, dealership_id, role)
    values (uid, null, 'platform')
    on conflict (user_id) do update set role = 'platform', dealership_id = null;
    delete from public.platform_admin_invites where lower(email) = lower(u.email);
    return jsonb_build_object('role', 'platform', 'dealership_id', null);
  end if;

  pending := u.raw_user_meta_data -> 'pending_dealership';
  if pending is not null then
    d := public.new_dealership_for(uid, pending);
    update auth.users set raw_user_meta_data = raw_user_meta_data - 'pending_dealership' where id = uid;
    return jsonb_build_object('role', 'dealer', 'dealership_id', d.id);
  end if;

  -- An account manager: every dealership they were put on by email is linked
  -- to this account, once the address is confirmed (so nobody can claim one
  -- by signing up with somebody else's email). They get no membership, so
  -- they are never a dealer anywhere; manages() is what lets them in.
  if u.email_confirmed_at is not null then
    update public.account_managers set user_id = uid
     where user_id is null and email = lower(u.email);
  end if;
  if exists (select 1 from public.account_managers where user_id = uid) then
    return jsonb_build_object('role', 'manager', 'dealership_id', null);
  end if;

  -- Everyone else is a shopper. Give them a profile so the app has somewhere
  -- to keep their name and phone between orders.
  insert into public.customer_profiles (user_id, full_name)
  values (uid, coalesce(u.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;

  return jsonb_build_object('role', 'customer', 'dealership_id', null);
end;
$$;

-- ── Platform staff administration ─────────────────────────────────────────
-- Callable by an existing platform admin, or from the SQL editor (where the
-- session role is postgres) to bootstrap the very first one.
create or replace function public.grant_platform_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  addr   text := lower(trim(coalesce(p_email, '')));
  target uuid;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can appoint platform staff' using errcode = '42501';
  end if;
  if addr = '' then
    raise exception 'An email address is required';
  end if;

  select id into target from auth.users where lower(email) = addr limit 1;

  if target is null then
    insert into public.platform_admin_invites (email, invited_by) values (addr, auth.uid())
    on conflict (email) do nothing;
    perform public.log_action('admin.invited', addr);
    return 'invited';
  end if;

  insert into public.memberships (user_id, dealership_id, role)
  values (target, null, 'platform')
  on conflict (user_id) do update set role = 'platform', dealership_id = null;
  -- The very first admin becomes the owner.
  insert into public.platform_owner (id, user_id) values (1, target)
  on conflict (id) do update set user_id = excluded.user_id where public.platform_owner.user_id is null;
  perform public.log_action('admin.granted', addr);
  return 'granted';
end;
$$;

-- The platform's owner: the one admin nobody can remove, themselves
-- included, so adding a second admin can never cost the first their
-- access. It is the first platform admin there was. It has a table of its
-- own, readable by nobody but these functions, because the settings row is
-- world-readable. To hand it on, run in the SQL editor:
--   update public.platform_owner set user_id =
--     (select id from auth.users where lower(email) = 'new.owner@example.com') where id = 1;
create table if not exists public.platform_owner (
  id      int primary key default 1 check (id = 1),
  user_id uuid references auth.users(id) on delete set null
);
alter table public.platform_owner enable row level security;
revoke all on public.platform_owner from anon, authenticated;
insert into public.platform_owner (id, user_id)
select 1, (select m.user_id from public.memberships m where m.role = 'platform'
            order by m.created_at, m.user_id limit 1)
on conflict (id) do update set user_id = excluded.user_id where public.platform_owner.user_id is null;

create or replace function public.revoke_platform_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  addr   text := lower(trim(coalesce(p_email, '')));
  target uuid;
  admins int;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can remove platform staff' using errcode = '42501';
  end if;

  delete from public.platform_admin_invites where lower(email) = addr;

  select u.id into target from auth.users u where lower(u.email) = addr limit 1;
  if target is null then return 'revoked'; end if;
  if target = (select o.user_id from public.platform_owner o where o.id = 1) then
    raise exception 'That is the platform owner, and the owner can''t be removed' using errcode = '42501';
  end if;
  if target = auth.uid() then
    raise exception 'You can''t remove yourself. Another admin can, if it needs doing' using errcode = '42501';
  end if;

  select count(*) into admins from public.memberships where role = 'platform';
  if admins <= 1 and exists (select 1 from public.memberships where user_id = target and role = 'platform') then
    raise exception 'That is the last platform admin — appoint another one first';
  end if;

  delete from public.memberships where user_id = target and role = 'platform';
  perform public.log_action('admin.revoked', addr);
  return 'revoked';
end;
$$;

-- memberships holds no email (those live in auth.users), so the console reads
-- the staff list through here rather than querying the auth schema directly.
-- It gained is_owner, and a function's columns can't change in place.
drop function if exists public.list_platform_admins();
create or replace function public.list_platform_admins()
returns table (user_id uuid, email text, pending boolean, created_at timestamptz, is_owner boolean)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, u.email::text, false, m.created_at,
         u.id is not distinct from (select o.user_id from public.platform_owner o where o.id = 1)
    from public.memberships m
    join auth.users u on u.id = m.user_id
   where m.role = 'platform' and public.is_platform_staff()
  union all
  select null::uuid, i.email, true, i.created_at, false
    from public.platform_admin_invites i
   where public.is_platform_staff()
   order by 3, 4;
$$;

-- Real money, per dealership, for the console's figures. "Real" is a payment
-- settled through a live provider, or a bank transfer the dealer recorded;
-- a test-mode payment (simulated, or a staging sandbox key) is counted on its
-- own and never in the real figures, so turning payments on doesn't leave
-- every test checkout looking like income. real_plan says whether the plan
-- running now was paid for with real money. Demo showrooms are flagged for
-- the console to leave out. Refunded payments count for nothing.
create or replace function public.platform_money()
returns table (dealership_id uuid, currency text, real_paid numeric, test_paid numeric, real_plan boolean, is_demo boolean)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.currency,
         coalesce(sum(p.amount) filter (where p.kind in ('order', 'booking') and p.status = 'paid' and not p.test), 0),
         coalesce(sum(p.amount) filter (where p.kind in ('order', 'booking') and p.status = 'paid' and p.test), 0),
         exists (select 1 from public.payments pp
                  where pp.reference = d.plan_reference and pp.status = 'paid'
                    and pp.provider <> 'simulated' and not coalesce((pp.detail->>'test_mode')::boolean, false)),
         coalesce(d.is_demo, false)
    from public.dealerships d
    left join lateral (
      select pm.kind, pm.status, pm.amount,
             (pm.provider = 'simulated' or coalesce((pm.detail->>'test_mode')::boolean, false)) as test
        from public.payments pm where pm.dealership_id = d.id
    ) p on true
   where public.is_platform_staff()
   group by d.id, d.currency, d.plan_reference, d.is_demo;
$$;

-- A customer who deletes their account. It is closed at once (it can't sign
-- in again, and every session is signed out), and kept for 90 days before it
-- is deleted for good, in case it is needed to look into fraud or a payment
-- dispute. The account function closes it; the daily run deletes it once
-- purge_after has passed. Orders and payments are the dealerships' business
-- records and stay, no longer linked to anyone, as they always did.
create table if not exists public.account_closures (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       text,
  closed_at   timestamptz not null default now(),
  purge_after timestamptz not null default now() + interval '90 days'
);

-- Every account that has signed up, for platform staff only: what each one
-- is on the platform and which dealership it belongs to or has used. A
-- dealer is the dealership they run, or the one they started signing up
-- (dealer_pending: email not confirmed yet, so no storefront). A customer is
-- the storefront they signed up on, where that was recorded, and every
-- dealership they have ordered from, hired from or saved a car at.
create or replace function public.list_accounts()
returns table (
  user_id uuid, email text, full_name text, phone text,
  created_at timestamptz, last_sign_in_at timestamptz, confirmed boolean,
  role text, dealership_name text, dealership_slug text, signed_up_at text, used jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, u.email::text,
         coalesce(nullif(cp.full_name, ''), u.raw_user_meta_data->>'full_name', ''),
         coalesce(cp.phone, ''),
         u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null,
         case when exists (select 1 from public.account_closures c where c.user_id = u.id) then 'closed'
              when m.role = 'platform' then 'platform'
              when m.role = 'dealer' then 'dealer'
              when u.raw_user_meta_data ? 'pending_dealership' then 'dealer_pending'
              else 'customer' end,
         coalesce(d.name, u.raw_user_meta_data->'pending_dealership'->>'name'),
         d.slug,
         u.raw_user_meta_data->'signed_up_at'->>'name',
         coalesce((
           select jsonb_agg(jsonb_build_object('name', x.name, 'slug', x.slug, 'orders', x.orders,
                                               'bookings', x.bookings, 'saved', x.saved) order by x.last desc)
             from (
               select dd.name, dd.slug,
                      count(*) filter (where t.k = 'order')   as orders,
                      count(*) filter (where t.k = 'booking') as bookings,
                      count(*) filter (where t.k = 'saved')   as saved,
                      max(t.at) as last
                 from (
                   select 'order' as k, o.dealership_id as dealer, o.created_at as at
                     from public.orders o where o.customer_id = u.id
                   union all
                   select 'booking', b.dealership_id, b.created_at
                     from public.bookings b where b.customer_id = u.id
                   union all
                   select 'saved', v.dealership_id, s.created_at
                     from public.saved_vehicles s join public.vehicles v on v.id = s.vehicle_id
                    where s.user_id = u.id
                 ) t
                 join public.dealerships dd on dd.id = t.dealer
                group by dd.name, dd.slug
             ) x
         ), '[]'::jsonb)
    from auth.users u
    left join public.memberships m       on m.user_id = u.id
    left join public.dealerships d       on d.id = m.dealership_id
    left join public.customer_profiles cp on cp.user_id = u.id
   where public.is_platform_staff()
   order by u.created_at desc
   limit 5000;
$$;

-- ── Audit log ─────────────────────────────────────────────────────────────
-- Staff can suspend a dealership, move its plan, or appoint another admin —
-- none of it left a trace of who did it or when. Written only from inside a
-- security-definer function (grants below give no client any direct insert),
-- so this is a record of what the platform's own functions did, not a log a
-- client could forge entries into.
create table if not exists public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references auth.users(id) on delete set null,
  actor_email text default '',
  action     text not null,
  target     text default '',
  detail     jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_recent on public.audit_log (created_at desc);

create or replace function public.log_action(p_action text, p_target text, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_log (actor_id, actor_email, action, target, detail)
  values (auth.uid(), coalesce((select email from auth.users where id = auth.uid())::text, ''), p_action, p_target, p_detail);
end;
$$;

create or replace function public.list_audit_log(p_limit int default 100)
returns setof public.audit_log
language sql
stable
security definer
set search_path = public
as $$
  select * from public.audit_log
   where public.is_platform_staff()
   order by created_at desc
   limit greatest(1, least(p_limit, 500));
$$;

-- ── How each dealership gets paid ─────────────────────────────────────────
-- Two ways, the dealer's choice:
--   bank     — Forecourt's Paystack takes the payment and pays it straight into
--              the dealer's bank account (a Paystack subaccount). No keys.
--   paystack — the dealer's own Paystack or Stripe account, through keys they
--   stripe     paste in; the money never touches Forecourt's account at all.
-- No row means neither is set up: the platform account collects, as before.
--
-- Nothing here is written from the browser — only the payments function
-- (service role), after checking the bank account or key with the provider.
-- The dealer and platform staff can read what is set, never the keys: those
-- live apart in dealer_payment_secrets, encrypted, which nobody but the
-- service role can read at all.
create table if not exists public.dealer_payouts (
  dealership_id   uuid primary key references public.dealerships(id) on delete cascade,
  method          text not null check (method in ('bank', 'paystack', 'stripe')),
  subaccount_code text,
  bank_code       text,
  bank_name       text,
  account_last4   text,
  account_name    text,
  key_hint        text,
  live            boolean,
  updated_at      timestamptz not null default now()
);
-- Flutterwave was added as a dealer's own-keys option after this table was
-- made, and the check never learned it: saving Flutterwave keys failed here.
alter table public.dealer_payouts drop constraint if exists dealer_payouts_method_check;
alter table public.dealer_payouts add constraint dealer_payouts_method_check
  check (method in ('bank', 'paystack', 'stripe', 'flutterwave'));
-- Flutterwave's public key (FLWPUBK-…), for taking cards in its popup over
-- Forecourt instead of on its own page. Public by design, so not sealed.
alter table public.dealer_payouts add column if not exists public_key text;
alter table public.dealer_payouts enable row level security;
drop policy if exists dealer_payouts_read on public.dealer_payouts;
create policy dealer_payouts_read on public.dealer_payouts
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

create table if not exists public.dealer_payment_secrets (
  dealership_id  uuid primary key references public.dealerships(id) on delete cascade,
  secret_key     text not null,     -- AES-GCM ciphertext, sealed by the payments function
  webhook_secret text,              -- Stripe's signing secret, sealed the same way
  updated_at     timestamptz not null default now()
);
-- RLS on and no policies: no browser, however signed in, can read or write these.
alter table public.dealer_payment_secrets enable row level security;
revoke all on public.dealer_payment_secrets from anon, authenticated;

-- ── Cards kept for renewing a plan ────────────────────────────────────────
-- What a dealer may see about the card their plan renews on: never more than
-- the brand, the last four and the expiry. The token that can actually be
-- charged lives in plan_card_secrets, sealed by the payments function, in a
-- table no browser can read.
create table if not exists public.plan_cards (
  dealership_id uuid primary key references public.dealerships(id) on delete cascade,
  provider      text not null,                 -- paystack | flutterwave | simulated
  brand         text not null default '',
  last4         text not null default '',
  exp_month     int,
  exp_year      int,
  saved_at      timestamptz not null default now()
);
alter table public.plan_cards enable row level security;
drop policy if exists plan_cards_read on public.plan_cards;
create policy plan_cards_read on public.plan_cards
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

create table if not exists public.plan_card_secrets (
  dealership_id uuid primary key references public.dealerships(id) on delete cascade,
  secret        text not null,
  updated_at    timestamptz not null default now()
);
alter table public.plan_card_secrets enable row level security;
revoke all on public.plan_card_secrets from anon, authenticated;

-- ── Every attempt at renewing a plan by itself ────────────────────────────
-- One row per try, so the dealer can see what the bank said, the retries can
-- be spaced a day apart, and the emails know whether a renewal failed.
create table if not exists public.plan_renewals (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  period_ends   timestamptz not null,          -- the renewal date this try was for
  attempted_at  timestamptz not null default now(),
  outcome       text not null,                 -- paid | declined | needs_you | pending | error
  message       text not null default '',
  reference     text,
  amount        numeric,
  currency      text
);
create index if not exists plan_renewals_by_dealership on public.plan_renewals (dealership_id, period_ends desc, attempted_at desc);
alter table public.plan_renewals enable row level security;
drop policy if exists plan_renewals_read on public.plan_renewals;
create policy plan_renewals_read on public.plan_renewals
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

-- ── Paying a dealership by direct bank transfer ───────────────────────────
-- For amounts no card or online transfer can carry: the buyer sends it from
-- their own bank to the dealership's, and the dealership records it once the
-- money is in. Nothing a buyer does can mark anything paid. The details are
-- shown only to a buyer with an open order there, through
-- transfer_details_for(), never to the public.
create table if not exists public.dealer_transfer_accounts (
  dealership_id  uuid primary key references public.dealerships(id) on delete cascade,
  bank_name      text not null,
  bank_code      text,
  account_number text not null,
  account_name   text not null,
  verified       boolean not null default false,   -- the name came back from the bank itself
  enabled        boolean not null default true,
  updated_at     timestamptz not null default now()
);
alter table public.dealer_transfer_accounts enable row level security;
drop policy if exists dealer_transfer_accounts_read on public.dealer_transfer_accounts;
create policy dealer_transfer_accounts_read on public.dealer_transfer_accounts
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

-- When the buyer said they had sent it. Only ever a note for the dealer: the
-- order is not paid until the dealer records the money arriving.
alter table public.orders   add column if not exists transfer_sent_at timestamptz;
alter table public.bookings add column if not exists transfer_sent_at timestamptz;

-- ── Account managers (the table and its checks) ──────────────────────────
-- Defined here, ahead of every access rule that names a manager; the
-- functions that set them up are further down, with the console's others.
-- Limits Forecourt can agree with one dealership beyond its plan: more photos
-- per car, and video files even while uploads are off for everyone else.
-- Null and false mean "what the plan gives". Only staff set them, through
-- set_custom_limits(); the billing guard below refuses a dealer changing their own.
alter table public.dealerships
  add column if not exists custom_photo_limit   int,
  add column if not exists custom_video_uploads boolean not null default false;
alter table public.dealerships drop constraint if exists custom_photo_limit_range;
alter table public.dealerships add constraint custom_photo_limit_range
  check (custom_photo_limit is null or custom_photo_limit between 1 and 60);

create table if not exists public.account_managers (
  dealership_id uuid primary key references public.dealerships(id) on delete cascade,
  email         text not null,
  name          text not null default '',
  phone         text not null default '',
  -- Set once the person has an account with this email, confirmed.
  user_id       uuid references auth.users(id) on delete set null,
  assigned_at   timestamptz not null default now()
);
create index if not exists account_managers_by_user on public.account_managers (user_id);
create index if not exists account_managers_by_email on public.account_managers (email);
alter table public.account_managers enable row level security;
revoke all on public.account_managers from anon, authenticated;

-- Whether the caller is the account manager of that dealership. Used by the
-- access rules below, so it is callable by everyone, and it is false for
-- anyone who isn't.
create or replace function public.manages(p_dealership uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_dealership is not null and auth.uid() is not null and exists (
    select 1 from public.account_managers am
     where am.dealership_id = p_dealership and am.user_id = auth.uid());
$$;

-- The same, for a storage folder named after a dealership. Compared as text,
-- so a folder that isn't an id can never make the rule throw.
create or replace function public.manages_folder(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.account_managers am
     where am.user_id = auth.uid() and am.dealership_id::text = p_folder);
$$;

-- Video files are off for everyone until the platform turns them on, unless
-- a dealership has them as an agreed custom limit. (The switch itself is
-- explained further down, where uploads are; it is added here too because
-- this function reads it.)
alter table public.platform_settings add column if not exists video_uploads boolean not null default false;
create or replace function public.video_uploads_for(p_folder text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select video_uploads from public.platform_settings where id = 1), false)
      or exists (select 1 from public.dealerships d where d.id::text = p_folder and d.custom_video_uploads);
$$;

-- ── Storefront visitors ───────────────────────────────────────────────────
-- A count per dealership per hour, of people rather than page loads: each
-- visitor is counted once a day. Telling them apart uses a scrambled form of
-- their connection and browser, salted with a value only this database holds
-- and thrown away after two days. No address is ever stored.
create table if not exists public.platform_private (
  id         int primary key default 1 check (id = 1),
  visit_salt text not null default gen_random_uuid()::text
);
insert into public.platform_private (id) values (1) on conflict (id) do nothing;
alter table public.platform_private enable row level security;
revoke all on public.platform_private from anon, authenticated;

create table if not exists public.storefront_visit_marks (
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  day           date not null,
  visitor       text not null,
  primary key (dealership_id, day, visitor)
);
alter table public.storefront_visit_marks enable row level security;
revoke all on public.storefront_visit_marks from anon, authenticated;

create table if not exists public.storefront_visits (
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  hour          timestamptz not null,
  visitors      int not null default 0,
  primary key (dealership_id, hour)
);
alter table public.storefront_visits enable row level security;
drop policy if exists storefront_visits_read on public.storefront_visits;
create policy storefront_visits_read on public.storefront_visits
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- ── WhatsApp from a car ───────────────────────────────────────────────────
-- Each car can carry a WhatsApp link to the dealer's own number, with the
-- message already typed. The dealer can switch it off, and picks what it
-- says: 'ask' is "Ask about this car", 'chat' is "Chat on WhatsApp" and
-- 'dealer' is "WhatsApp the dealer" (WA_LABELS in src/lib/social.js).
alter table public.dealerships add column if not exists wa_on_cars boolean not null default true;
alter table public.dealerships
  add column if not exists wa_label text not null default 'ask' check (wa_label in ('ask', 'chat', 'dealer'));
-- The negotiable / fixed price tag a car could carry, since taken out.
alter table public.vehicles drop column if exists price_terms;

-- How many people opened a WhatsApp chat about each car, once per person per
-- car per day, told apart the same way visitors are and thrown away after two
-- days. We can count the chat being opened, not whether anything was sent.
create table if not exists public.whatsapp_tap_marks (
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  day        date not null,
  visitor    text not null,
  primary key (vehicle_id, day, visitor)
);
alter table public.whatsapp_tap_marks enable row level security;
revoke all on public.whatsapp_tap_marks from anon, authenticated;

create table if not exists public.whatsapp_taps (
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  vehicle_id    uuid not null references public.vehicles(id) on delete cascade,
  day           date not null,
  taps          int not null default 0,
  primary key (vehicle_id, day)
);
create index if not exists whatsapp_taps_by_dealership on public.whatsapp_taps (dealership_id, day);
alter table public.whatsapp_taps enable row level security;
drop policy if exists whatsapp_taps_read on public.whatsapp_taps;
create policy whatsapp_taps_read on public.whatsapp_taps
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- Video files are the most expensive thing to host: one 30 MB walkaround
-- watched 150 times is half a free Supabase plan's month of downloads. So
-- uploads stay off until the platform turns them on (after moving to a paid
-- plan); a YouTube or Vimeo link works either way and costs nothing.
alter table public.platform_settings add column if not exists video_uploads boolean not null default false;

-- ── Storefront addresses ──────────────────────────────────────────────────
-- A storefront is /d/<slug> on the platform's address. Once the platform has
-- a domain of its own, with a wildcard DNS record sending every subdomain to
-- the app, storefronts can live at <slug>.<domain> instead: store_domain is
-- that domain and store_subdomains the switch. The app, the emails and the
-- link previews all build storefront links from these two, and an old /d/
-- link forwards to the new address once the switch is on.
alter table public.platform_settings
  add column if not exists store_domain     text,
  add column if not exists store_subdomains boolean not null default false;

-- Addresses kept for the platform itself, which no dealership can take,
-- because as subdomains they are the platform's own (www, app, mail...).
-- src/lib/site.js keeps the same list.
create or replace function public.reserved_slug(p_slug text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_slug, '') = any (array[
    'www', 'app', 'api', 'admin', 'mail', 'email', 'smtp', 'ftp', 'dashboard', 'platform',
    'account', 'auth', 'pay', 'static', 'assets', 'cdn', 'help', 'support', 'blog', 'status', 'docs', 'd', 'car']);
$$;

-- A dealership's address has to work as a subdomain: lowercase letters,
-- numbers and dashes, not starting or ending with a dash, and not one of the
-- reserved ones. Checked only when the address is set or changed, so a
-- storefront that already has an unusual one keeps it.
create or replace function public.check_slug()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then return new; end if;
  if new.slug is null or new.slug !~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$' then
    raise exception 'A web address is lowercase letters, numbers and dashes, and doesn''t start or end with a dash';
  end if;
  if public.reserved_slug(new.slug) then
    raise exception '"%" is kept for the platform itself. Pick another web address', new.slug;
  end if;
  return new;
end;
$$;
drop trigger if exists dealerships_slug_ok on public.dealerships;
create trigger dealerships_slug_ok
  before insert or update of slug on public.dealerships
  for each row execute function public.check_slug();

-- Staff set the domain and the switch together. The switch can't be on
-- without a domain, and the domain has to be one the platform could own:
-- not a Vercel or Supabase address, whose subdomains aren't ours to point.
create or replace function public.set_store_domain(p_domain text, p_subdomains boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := lower(btrim(coalesce(p_domain, '')));
  use   boolean;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change where storefronts live' using errcode = '42501';
  end if;
  clean := regexp_replace(clean, '^https?://', '');
  clean := regexp_replace(clean, '/.*$', '');
  clean := regexp_replace(clean, '^www\.', '');
  clean := regexp_replace(clean, '\.$', '');
  if clean = '' then clean := null; end if;
  if clean is not null and (clean !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' or char_length(clean) > 200) then
    raise exception 'That is not a domain name. It looks like forecourt.ng, without https:// or a path';
  end if;
  if clean ~ '(^|\.)(vercel\.app|supabase\.co|localhost)$' then
    raise exception 'Use a domain you own. Vercel and Supabase addresses can''t have storefront subdomains';
  end if;
  if coalesce(p_subdomains, false) and clean is null then
    raise exception 'Add the domain first, then turn subdomains on';
  end if;
  use := coalesce(p_subdomains, false) and clean is not null;
  update public.platform_settings
     set store_domain = clean, store_subdomains = use, updated_at = now()
   where id = 1;
  perform public.log_action('platform.store_domain', coalesce(clean, ''),
    jsonb_build_object('domain', clean, 'subdomains', use));
  return jsonb_build_object('domain', clean, 'subdomains', use);
end;
$$;

-- ── Emails that were already sent ─────────────────────────────────────────
-- The nightly sweep asks the same question every night, so "renews in 7 days"
-- would go out on the 24th, the 25th and the 26th without this. The key is
-- whatever makes one email one email: for a renewal notice it is the renewal
-- date, so moving the date legitimately earns a fresh one.
create table if not exists public.sent_emails (
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  kind          text not null,
  key           text not null default '',
  sent_at       timestamptz not null default now(),
  primary key (dealership_id, kind, key)
);
-- Written only by the notify function with the service key; a dealer may see
-- what was sent to them, which is the honest answer to "did you email me?".
alter table public.sent_emails enable row level security;
drop policy if exists sent_emails_read on public.sent_emails;
create policy sent_emails_read on public.sent_emails
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

-- Who needs telling tonight. One row per dealership that has crossed into a
-- stage it has not been emailed about, which is the whole of the nightly job's
-- thinking — the function just sends what this returns.
--
-- With a card on file the ladder is: a week's notice that it will be charged,
-- then, only if the charge fails, "it didn't go through, we'll keep trying";
-- after two days "your storefront is paused, we're still trying"; after 14
-- "we've stopped", which platform staff hear about too. Without a card it is
-- the old ladder: a week's notice, "it ran out today", then offline.
create or replace function public.plan_emails_due()
returns table (dealership_id uuid, kind text, key text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  with base as (
    select d.id, d.plan_renews_at,
           public.has_renewal_card(d.id) as has_card,
           exists (select 1 from public.plan_renewals r
                    where r.dealership_id = d.id and r.period_ends = d.plan_renews_at
                      and r.outcome not in ('paid', 'pending')) as failed
      from public.dealerships d
     where d.status = 'active'
       and d.plan_status <> 'cancelled'
       and d.plan_renews_at is not null
       and public.plan_price(d.plan) > 0
  )
  select b.id, x.kind, to_char(b.plan_renews_at, 'YYYY-MM-DD')
    from base b
    cross join lateral (
      select case
        when now() > b.plan_renews_at + interval '14 days' and b.has_card and b.failed then 'plan_renew_stopped'
        when now() > b.plan_renews_at + interval '2 days'                           then 'plan_offline'
        when b.failed                                                               then 'plan_renew_failed'
        when now() > b.plan_renews_at and not b.has_card                            then 'plan_expired'
        when now() > b.plan_renews_at - interval '7 days' and now() <= b.plan_renews_at then 'plan_due'
      end as kind
    ) x
   where x.kind is not null
     and not exists (
       select 1 from public.sent_emails e
        where e.dealership_id = b.id and e.kind = x.kind
          and e.key = to_char(b.plan_renews_at, 'YYYY-MM-DD')
     );
end;
$$;

-- Every settled payment gets one receipt. The payments function asks for it
-- the moment a payment settles; this is the catch-up for any that did not go,
-- a bank transfer that confirmed after the buyer closed the page included.
create or replace function public.receipts_due()
returns table (reference text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select p.reference from public.payments p
   where p.status = 'paid'
     and p.dealership_id is not null
     and p.settled_at > now() - interval '3 days'
     and not exists (select 1 from public.sent_emails e
                      where e.dealership_id = p.dealership_id and e.kind = 'receipt' and e.key = p.reference);
end;
$$;
revoke all on function public.receipts_due() from public, anon, authenticated;

-- Payments settled before receipts were sent this way are already done; the
-- sweep must not suddenly mail every one of them.
insert into public.sent_emails (dealership_id, kind, key)
select p.dealership_id, 'receipt', p.reference from public.payments p
 where p.status in ('paid', 'refunded') and p.dealership_id is not null
   and p.settled_at < now() - interval '10 minutes'
on conflict do nothing;
revoke all on function public.plan_emails_due() from public, anon, authenticated;

-- ── The platform's own payment keys ───────────────────────────────────────
-- The same split as a dealership's: what may be shown lives in one table,
-- what must never be read back lives in another with no policies at all.
--
-- These keys move every payment the platform itself collects — plan
-- subscriptions, and anything for a dealership that has not set up its own —
-- so they are written only through the payments function, checked with the
-- provider first, and sealed with the same AES-GCM vault. A key set here
-- takes precedence over the matching environment variable, which stays as
-- the fallback so nothing already deployed stops working.
create table if not exists public.platform_payment_keys (
  provider     text primary key check (provider in ('paystack', 'stripe', 'flutterwave')),
  key_hint     text,             -- last four characters, all that is ever shown
  live         boolean,
  has_webhook  boolean not null default false,
  updated_at   timestamptz not null default now()
);
-- The platform's Flutterwave public key, for the card popup (see dealer_payouts).
alter table public.platform_payment_keys add column if not exists public_key text;
alter table public.platform_payment_keys enable row level security;
drop policy if exists platform_keys_read on public.platform_payment_keys;
create policy platform_keys_read on public.platform_payment_keys
  for select using (public.is_platform_staff());

create table if not exists public.platform_payment_secrets (
  provider       text primary key check (provider in ('paystack', 'stripe', 'flutterwave')),
  secret_key     text not null,   -- AES-GCM ciphertext, sealed by the payments function
  webhook_secret text,            -- Stripe's signing secret / Flutterwave's hash, sealed too
  updated_at     timestamptz not null default now()
);
-- RLS on and no policies: no browser, however signed in, reads or writes these.
alter table public.platform_payment_secrets enable row level security;
revoke all on public.platform_payment_secrets from anon, authenticated;

-- ── Storefront assistant (Scale plan) ─────────────────────────────────────
-- Every message costs the platform an AI call, so each one is counted
-- before it is sent. Only counters live here — never what anyone said. A
-- signed-out visitor is keyed by a hash of their IP, never the IP itself.
create table if not exists public.assistant_usage (
  key          text not null,          -- 'v:<visitor>:h' / 'v:<visitor>:d' / 'd:<dealership>' / 'p' / 'f:<visitor>'
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);

-- One call, all the limits, cheapest refusal first. A visitor over their own
-- limit is turned away without touching the dealership's or the platform's
-- counters, so one noisy visitor cannot spend everyone else's allowance.
-- Returns which limit was hit, or null when the message may go ahead.
create or replace function public.assistant_hit(
  p_dealership uuid, p_visitor text,
  p_visitor_hour int, p_visitor_day int, p_dealer_day int, p_platform_day int
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  hour_start timestamptz := date_trunc('hour', now());
  day_start  timestamptz := date_trunc('day', now());
  n int;
begin
  insert into public.assistant_usage (key, window_start, hits) values ('v:' || p_visitor || ':h', hour_start, 1)
    on conflict (key, window_start) do update set hits = assistant_usage.hits + 1 returning hits into n;
  if n > p_visitor_hour then return 'visitor'; end if;

  insert into public.assistant_usage (key, window_start, hits) values ('v:' || p_visitor || ':d', day_start, 1)
    on conflict (key, window_start) do update set hits = assistant_usage.hits + 1 returning hits into n;
  if n > p_visitor_day then return 'visitor'; end if;

  insert into public.assistant_usage (key, window_start, hits) values ('d:' || p_dealership, day_start, 1)
    on conflict (key, window_start) do update set hits = assistant_usage.hits + 1 returning hits into n;
  if n > p_dealer_day then return 'dealership'; end if;

  insert into public.assistant_usage (key, window_start, hits) values ('p', day_start, 1)
    on conflict (key, window_start) do update set hits = assistant_usage.hits + 1 returning hits into n;
  if n > p_platform_day then return 'platform'; end if;

  -- Keep the tables small without a cron job: now and then, clear old
  -- counters, and saved chats nobody has come back to in 90 days.
  if random() < 0.01 then
    delete from public.assistant_usage where window_start < now() - interval '3 days';
    delete from public.assistant_chats where updated_at < now() - interval '90 days';
  end if;
  return null;
end;
$$;

-- Feedback a visitor chose to send. The assistant only ever drafts it; nothing
-- lands here until the visitor presses Send, so a misfire or a message someone
-- typed to trick the bot cannot put words in their mouth.
create table if not exists public.dealer_feedback (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  customer_id   uuid references auth.users(id) on delete set null,
  category      text not null default 'other'
                check (category in ('praise', 'complaint', 'suggestion', 'other')),
  body          text not null check (char_length(body) between 1 and 1000),
  contact       text default '' check (char_length(contact) <= 200),
  status        text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at    timestamptz not null default now()
);
create index if not exists feedback_by_dealership on public.dealer_feedback (dealership_id, created_at desc);

-- ── What the dealership has told its assistant ───────────────────────────
-- Things the assistant could not know from the inventory or the storefront
-- settings: which banks they deal with, whether they take part-exchange on
-- bikes, where to park. The dealer writes them in their own words and the
-- assistant answers from them.
--
-- Deliberately not a "prompt" the dealer edits: they write facts, we decide
-- how the assistant uses them. A free-text system prompt in a tenant's hands
-- is an invitation to talk the assistant out of its own rules.
create table if not exists public.dealer_knowledge (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  topic         text not null check (char_length(topic) between 1 and 80),
  body          text not null check (char_length(body) between 1 and 600),
  enabled       boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists knowledge_by_dealership on public.dealer_knowledge (dealership_id, updated_at desc);

-- Questions the assistant had to turn away. Every one is something a real
-- visitor wanted to know and nobody had told it — which is the only honest
-- list of what to write a note about next.
create table if not exists public.assistant_gaps (
  id            uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  question      text not null check (char_length(question) between 1 and 200),
  asks          int  not null default 1,
  handled       boolean not null default false,
  created_at    timestamptz not null default now(),
  last_at       timestamptz not null default now()
);
-- The same question twice is one row with a bigger number, not two rows.
create unique index if not exists gaps_unique on public.assistant_gaps (dealership_id, lower(question));
create index if not exists gaps_by_dealership on public.assistant_gaps (dealership_id, last_at desc);

-- Called by the assistant function with the service key. An expression index
-- cannot be named in PostgREST's upsert, so the conflict is resolved here.
create or replace function public.record_assistant_gap(p_dealership uuid, p_question text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.assistant_gaps (dealership_id, question)
  values (p_dealership, left(trim(p_question), 200))
  on conflict (dealership_id, lower(question))
  do update set asks = public.assistant_gaps.asks + 1, last_at = now(), handled = false;
$$;

-- A signed-in customer's conversation with one dealership's assistant, so
-- they can carry on where they left off, on any device. One row per customer
-- per dealership: a chat with one showroom never turns up on another's. The
-- assistant function is the only thing that reads or writes it (RLS on, no
-- policies, nothing granted), so not even the dealership can read what a
-- customer asked. Kept 90 days from the last message; "New conversation"
-- deletes it, and so does deleting the account or the dealership.
-- Signed-out visitors are never saved here.
create table if not exists public.assistant_chats (
  user_id       uuid not null references auth.users(id) on delete cascade,
  dealership_id uuid not null references public.dealerships(id) on delete cascade,
  messages      jsonb not null default '[]'::jsonb,
  updated_at    timestamptz not null default now(),
  primary key (user_id, dealership_id)
);
create index if not exists assistant_chats_by_age on public.assistant_chats (updated_at);

-- Suspending a tenant or moving its plan happens as a plain table update from
-- the console (updateDealership()), not through a dedicated RPC — a trigger
-- catches it regardless of which code path made the change, rather than
-- relying on every future call site remembering to log itself. Only logs when
-- platform staff acted on somebody else's dealership; a dealer changing their
-- own plan through Billing is ordinary self-service, not something to flag.
create or replace function public.log_dealership_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_platform_staff() and new.id <> coalesce(public.my_dealership(), '00000000-0000-0000-0000-000000000000'::uuid) then
    if new.status is distinct from old.status then
      perform public.log_action('dealership.status', new.slug, jsonb_build_object('from', old.status, 'to', new.status));
    end if;
    if new.plan is distinct from old.plan then
      perform public.log_action('dealership.plan', new.slug, jsonb_build_object('from', old.plan, 'to', new.plan));
    end if;
  end if;
  -- An account manager acts on a dealership that isn't theirs, so what they
  -- change is written down field by field: the owner, and the console, can
  -- always see who changed, say, the WhatsApp number.
  if public.manages(new.id) and not public.is_platform_staff() then
    perform public.log_action('manager.edited', new.slug, jsonb_build_object('fields', (
      select coalesce(jsonb_agg(n.key order by n.key), '[]'::jsonb)
        from jsonb_each(to_jsonb(new)) n
       where n.key <> 'updated_at' and n.value is distinct from (to_jsonb(old) -> n.key))));
  end if;
  return new;
end;
$$;

drop trigger if exists dealership_change_audit on public.dealerships;
create trigger dealership_change_audit
  after update on public.dealerships
  for each row execute function public.log_dealership_change();


-- dealerships_write limits a dealer to their own row, but not to any columns
-- on it — so a dealer could open the browser console and give themselves
-- plan = 'scale', a renewal date in 2099, or undo a suspension. Every paid
-- feature has been free to anyone who tried. RLS cannot say "these columns
-- only", so a trigger does.
--
-- It only bites a signed-in dealer editing their own row directly
-- (current_user = 'authenticated'). apply_payment is security definer and runs
-- as its owner, so a real payment still upgrades a plan; platform staff are
-- exempt; and moving to a cheaper plan stays self-service.
--
-- Deliberately NOT security definer: it needs to see who is really calling.
create or replace function public.guard_dealership_billing()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' and not public.is_platform_staff() then
    if new.status is distinct from old.status then
      raise exception 'Only Forecourt can suspend or reinstate a storefront' using errcode = '42501';
    end if;
    -- A demo is one of ours: it is labelled as such on the landing page, and
    -- clearing the demos deletes every row that carries the flag.
    if new.is_demo is distinct from old.is_demo then
      raise exception 'Only Forecourt marks a storefront as a demo' using errcode = '42501';
    end if;
    if new.custom_photo_limit is distinct from old.custom_photo_limit
       or new.custom_video_uploads is distinct from old.custom_video_uploads then
      raise exception 'Custom limits are agreed with Forecourt, and set by them' using errcode = '42501';
    end if;
    if new.plan_status    is distinct from old.plan_status
       or new.plan_renews_at is distinct from old.plan_renews_at
       or new.plan_reference is distinct from old.plan_reference
       or new.plan_cancelled_at is distinct from old.plan_cancelled_at then
      raise exception 'Billing details only change through a payment' using errcode = '42501';
    end if;
    if public.plan_rank(new.plan) > public.plan_rank(old.plan) then
      raise exception 'Moving to a bigger plan goes through checkout' using errcode = '42501';
    end if;
    -- Moving down is a decision about money too: it goes through checkout,
    -- or switch_to_free(), both of which check the paid time and the stock.
    if public.plan_rank(new.plan) < public.plan_rank(old.plan) then
      raise exception 'Moving to a smaller plan goes through Plan & billing' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists dealership_billing_guard on public.dealerships;
create trigger dealership_billing_guard
  before update on public.dealerships
  for each row execute function public.guard_dealership_billing();

-- What a plan includes is enforced here, not only by the dashboard. The
-- dashboard greys out what a plan lacks, but a dealer can write their own row
-- through the API, and the storefront reads these switches as they stand. So
-- whatever writes the row, a plan without deposits has them off, and one
-- without hire or finance has those off: the rules fit_to_plan() applies.
create or replace function public.keep_to_plan()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  r int := public.plan_rank(new.plan);
begin
  if r < 2 then
    if new.rents then new.sells := true; end if;
    new.rents := false;
    new.finance_enabled := false;
  end if;
  if r < 1 then
    new.accept_deposit := false;
    new.accept_full := false;
  end if;
  return new;
end;
$$;

drop trigger if exists dealership_plan_features on public.dealerships;
create trigger dealership_plan_features
  before insert or update on public.dealerships
  for each row execute function public.keep_to_plan();

-- Photos per car, by plan. Mirrors `photos` in PLANS in src/backend/seed.js.
-- Storage is the platform's to pay for, so the cap is the database's to keep,
-- not only the photo picker's. A car that already has more (from before, or
-- from a bigger plan) keeps them; it just can't gain any.
create or replace function public.plan_photos(p_plan text)
returns int
language sql
immutable
as $$
  select case p_plan when 'scale' then 20 when 'growth' then 15 when 'starter' then 12 else 8 end;
$$;

create or replace function public.keep_photos_to_plan()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  cap int;
begin
  -- An agreed custom limit replaces the plan's.
  select coalesce(custom_photo_limit, public.plan_photos(plan)) into cap from public.dealerships where id = new.dealership_id;
  cap := coalesce(cap, 8);
  if coalesce(cardinality(new.images), 0) > cap
     and coalesce(cardinality(new.images), 0) > coalesce(cardinality(case when tg_op = 'UPDATE' then old.images end), 0) then
    raise exception 'This storefront takes up to % photos per car', cap using errcode = '22023';
  end if;
  if coalesce(cardinality(new.rent_images), 0) > cap
     and coalesce(cardinality(new.rent_images), 0) > coalesce(cardinality(case when tg_op = 'UPDATE' then old.rent_images end), 0) then
    raise exception 'This storefront takes up to % hire photos per car', cap using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_photos_to_plan on public.vehicles;
create trigger vehicle_photos_to_plan
  before insert or update on public.vehicles
  for each row execute function public.keep_photos_to_plan();

-- A hire priced off the rate card, the way rentalQuote() in src/lib/pricing.js
-- does it: fill months, then weeks, then check whether rounding what is left
-- up to the next tier is cheaper than the daily rate for it. The two have to
-- agree to the unit, because this is now the one that decides the price.
create or replace function public.rental_quote(p_daily numeric, p_weekly numeric, p_monthly numeric, p_days int)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  daily   numeric := coalesce(p_daily, 0);
  weekly  numeric := nullif(coalesce(p_weekly, 0), 0);
  monthly numeric := nullif(coalesce(p_monthly, 0), 0);
  n       int := greatest(1, coalesce(p_days, 1));
  rest    int;
  m_qty   int := 0;
  w_qty   int := 0;
  d_qty   int := 0;
  m_late  boolean := false;  -- a month bought for the remainder, listed last
  lines   jsonb := '[]'::jsonb;
  sub     numeric;
begin
  rest := n;
  if monthly is not null then m_qty := rest / 30; rest := rest - m_qty * 30; end if;
  if weekly  is not null then w_qty := rest / 7;  rest := rest - w_qty * 7;  end if;
  if rest > 0 then
    if weekly is not null and weekly < rest * daily then
      w_qty := w_qty + 1;
    elsif monthly is not null and monthly < rest * daily then
      if m_qty = 0 then m_late := true; end if;
      m_qty := m_qty + 1;
    else
      d_qty := rest;
    end if;
  end if;

  if m_qty > 0 and not m_late then
    lines := lines || jsonb_build_array(jsonb_build_object('key', 'month', 'label', 'Monthly rate', 'size', 30, 'rate', monthly, 'qty', m_qty, 'total', m_qty * monthly));
  end if;
  if w_qty > 0 then
    lines := lines || jsonb_build_array(jsonb_build_object('key', 'week', 'label', 'Weekly rate', 'size', 7, 'rate', weekly, 'qty', w_qty, 'total', w_qty * weekly));
  end if;
  if m_late then
    lines := lines || jsonb_build_array(jsonb_build_object('key', 'month', 'label', 'Monthly rate', 'size', 30, 'rate', monthly, 'qty', m_qty, 'total', m_qty * monthly));
  end if;
  if d_qty > 0 then
    lines := lines || jsonb_build_array(jsonb_build_object('key', 'day', 'label', 'Daily rate', 'size', 1, 'rate', daily, 'qty', d_qty, 'total', d_qty * daily));
  end if;

  sub := coalesce(m_qty * monthly, 0) + coalesce(w_qty * weekly, 0) + d_qty * daily;
  return jsonb_build_object('days', n, 'lines', lines, 'subtotal', sub, 'saved', greatest(0, n * daily - sub));
end;
$$;

-- A buyer writes their own order or hire, which RLS allows so checkout works.
-- Everything on it about money came from their browser, though: the price,
-- whether it was paid, its status. So a buyer could file a ₦50,000,000 car
-- at ₦100, or an order already marked paid in full, and the dealer would see
-- just that. For anyone who is not the dealership's own staff or platform
-- staff, the database sets those itself, from the car and the dealership.
-- The email is the one they signed in with, so nobody can use a checkout to
-- send our emails to a stranger's address.
create or replace function public.price_customer_order()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v      public.vehicles;
  d      public.dealerships;
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if current_user not in ('anon', 'authenticated')
     or coalesce(new.dealership_id = public.my_dealership(), false)
     or public.is_platform_staff() then
    return new;
  end if;

  select * into v from public.vehicles where id = new.vehicle_id and dealership_id = new.dealership_id;
  if not found then
    raise exception 'That car is not listed at this dealership' using errcode = '22023';
  end if;
  select * into d from public.dealerships where id = new.dealership_id;

  new.vehicle_name     := v.name;
  new.amount           := coalesce(v.price, 0);
  new.currency         := coalesce(nullif(d.currency, ''), new.currency);
  new.intent           := case when new.intent in ('enquiry', 'deposit', 'full', 'test_drive') then new.intent else 'enquiry' end;
  new.status           := 'pending';
  new.payment_status   := 'unpaid';
  new.amount_paid      := 0;
  new.payment_ref      := null;
  new.payment_provider := null;
  new.transfer_sent_at := null;
  new.dealer_note      := '';
  new.customer_id      := auth.uid();
  new.customer_email   := coalesce(nullif(claims->>'email', ''), new.customer_email);
  new.created_at       := now();
  return new;
end;
$$;

drop trigger if exists orders_priced_by_database on public.orders;
create trigger orders_priced_by_database
  before insert on public.orders
  for each row execute function public.price_customer_order();

create or replace function public.price_customer_booking()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v      public.vehicles;
  d      public.dealerships;
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  n      int;
  min_d  int;
  max_d  int;
  dep    numeric;
  q      jsonb;
begin
  if current_user not in ('anon', 'authenticated')
     or coalesce(new.dealership_id = public.my_dealership(), false)
     or public.is_platform_staff() then
    return new;
  end if;

  select * into v from public.vehicles where id = new.vehicle_id and dealership_id = new.dealership_id;
  if not found or coalesce(v.daily_rate, 0) <= 0 then
    raise exception 'That car is not for hire at this dealership' using errcode = '22023';
  end if;
  select * into d from public.dealerships where id = new.dealership_id;
  if not coalesce(d.rents, false) then
    raise exception '% does not take hire bookings', d.name using errcode = '22023';
  end if;
  if new.starts_on < current_date - 1 then
    raise exception 'That pick-up day has already passed' using errcode = '22023';
  end if;

  n := greatest(1, new.ends_on - new.starts_on);
  min_d := coalesce(nullif(v.min_days, 0), nullif(d.rental_min_days, 0), 1);
  max_d := nullif(coalesce(v.max_days, d.rental_max_days), 0);
  if n < min_d then
    raise exception '% hires this one for % days or more', d.name, min_d using errcode = '22023';
  end if;
  if max_d is not null and n > max_d then
    raise exception '% hires this one for up to % days at a time', d.name, max_d using errcode = '22023';
  end if;

  q   := public.rental_quote(v.daily_rate, v.weekly_rate, v.monthly_rate, n);
  dep := coalesce(v.security_deposit, d.rental_deposit, 0);

  new.vehicle_name     := v.name;
  new.days             := n;
  new.total            := (q->>'subtotal')::numeric;
  new.deposit_due      := nullif(dep, 0);
  new.breakdown        := jsonb_build_object('lines', q->'lines', 'subtotal', q->'subtotal', 'deposit', dep, 'saved', q->'saved');
  new.currency         := coalesce(nullif(d.currency, ''), new.currency);
  new.intent           := case when new.intent in ('enquiry', 'deposit', 'full') then new.intent else 'enquiry' end;
  new.status           := 'pending';
  new.payment_status   := 'unpaid';
  new.amount_paid      := 0;
  new.payment_ref      := null;
  new.payment_provider := null;
  new.transfer_sent_at := null;
  new.dealer_note      := '';
  new.customer_id      := auth.uid();
  new.customer_email   := coalesce(nullif(claims->>'email', ''), new.customer_email);
  new.created_at       := now();
  return new;
end;
$$;

drop trigger if exists bookings_priced_by_database on public.bookings;
create trigger bookings_priced_by_database
  before insert on public.bookings
  for each row execute function public.price_customer_booking();

-- ── What each plan allows, for checks the database has to make ────────────
-- Mirrors PLANS in src/backend/seed.js. Null means no limit.
create or replace function public.plan_cap(p_plan text)
returns int
language sql
immutable
as $$
  select case p_plan when 'free' then 5 when 'starter' then 25 when 'growth' then 150 else null end;
$$;

-- Switches off what a dealership's plan does not include: taking money
-- online from Starter up, hire and finance from Growth up. A storefront that
-- only rented and loses hire goes back to selling, rather than showing
-- nothing at all.
create or replace function public.fit_to_plan(p_dealership uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r int;
begin
  select public.plan_rank(plan) into r from public.dealerships where id = p_dealership;
  if r is null then return; end if;
  update public.dealerships
     set sells           = case when r < 2 and rents then true else sells end,
         rents           = case when r < 2 then false else rents end,
         finance_enabled = case when r < 2 then false else finance_enabled end,
         accept_deposit  = case when r < 1 then false else accept_deposit end,
         accept_full     = case when r < 1 then false else accept_full end
   where id = p_dealership;
end;
$$;

-- Why a dealership may not move down to p_plan right now, or null if it may.
-- The platform's rule: a smaller plan only once the paid time has stopped,
-- by cancelling or by running out, and only if the stock fits it. Moving
-- down part-way through a paid month would be a refund by another name.
create or replace function public.move_down_blocked(p_dealership uuid, p_plan text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  d    public.dealerships;
  cars int;
  cap  int;
begin
  select * into d from public.dealerships where id = p_dealership;
  if not found or public.plan_rank(p_plan) >= public.plan_rank(d.plan) then return null; end if;
  if not (d.plan_status = 'cancelled' or d.plan_renews_at is null or d.plan_renews_at < now()) then
    return format('Cancel your %s plan first, then choose a smaller one.', initcap(d.plan));
  end if;
  cap := public.plan_cap(p_plan);
  select count(*) into cars from public.vehicles where dealership_id = d.id;
  if cap is not null and cars > cap then
    return format('You have %s cars in your inventory and %s allows %s. Remove %s first.',
                  cars, initcap(p_plan), cap, cars - cap);
  end if;
  return null;
end;
$$;

-- Free costs nothing, so there is no payment to carry the move. The same
-- rule as any other move down, then the plan's limits, and the card goes:
-- nothing on Free will ever be charged, so there is no reason to hold it.
create or replace function public.switch_to_free()
returns public.dealerships
language plpgsql
security definer
set search_path = public
as $$
declare
  d       public.dealerships;
  v_block text;
begin
  select * into d from public.dealerships where id = public.my_dealership();
  if not found then
    raise exception 'You do not run a dealership' using errcode = '42501';
  end if;
  if d.plan = 'free' then return d; end if;
  v_block := public.move_down_blocked(d.id, 'free');
  if v_block is not null then
    raise exception '%', v_block using errcode = '22023';
  end if;
  update public.dealerships
     set plan = 'free', plan_status = 'active', plan_renews_at = null
   where id = d.id;
  perform public.fit_to_plan(d.id);
  delete from public.plan_card_secrets where dealership_id = d.id;
  delete from public.plan_cards where dealership_id = d.id;
  select * into d from public.dealerships where id = d.id;
  return d;
end;
$$;

-- ── Renewing by itself ────────────────────────────────────────────────────
-- A card the renewal job can actually use: a test-mode card only while the
-- platform is in test mode, a real one only while it is live. Switching test
-- mode off must never let a pretend card keep renewing for free.
create or replace function public.has_renewal_card(p_dealership uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.plan_cards c, public.platform_settings s
     where c.dealership_id = p_dealership and s.id = 1
       and (c.provider = 'simulated') = (s.payments_provider = 'simulated')
  );
$$;

-- Who to charge now. On the renewal day or up to 14 days after it, with a
-- usable card, not cancelled or suspended, and not tried in the last 20 hours
-- for this same renewal date, so a daily job tries once a day. Charging a
-- few hours early loses nothing: the new month is added to the old date.
create or replace function public.plan_renewals_due()
returns table (dealership_id uuid, name text, plan text, term text, amount numeric,
               currency text, card_provider text, period_ends timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select d.id, d.name, d.plan, t.term, public.plan_price(d.plan, t.term), public.plan_currency(),
         c.provider, d.plan_renews_at
    from public.dealerships d
    join public.plan_cards c on c.dealership_id = d.id
    left join public.payments last on last.reference = d.plan_reference
    cross join lateral (select coalesce(nullif(last.detail->>'term', ''), 'month') as term) t
   where d.status = 'active'
     and d.plan_status = 'active'
     and public.plan_price(d.plan) > 0
     and d.plan_renews_at is not null
     and d.plan_renews_at < now() + interval '1 day'
     and d.plan_renews_at > now() - interval '14 days'
     and public.has_renewal_card(d.id)
     and not exists (select 1 from public.plan_renewals r
                      where r.dealership_id = d.id and r.period_ends = d.plan_renews_at
                        and r.attempted_at > now() - interval '20 hours')
     -- A charge still processing at the bank may yet go through; charging
     -- again on top of it could take the money twice.
     and not exists (select 1 from public.payments p
                      where p.dealership_id = d.id and p.kind = 'plan' and p.status = 'pending'
                        and p.detail->>'auto' = 'true' and p.created_at > now() - interval '3 days');
end;
$$;

-- A dealer taking their card off. Renewing stops; paying by hand still works.
create or replace function public.remove_plan_card()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.my_dealership();
begin
  if me is null then
    raise exception 'You do not run a dealership' using errcode = '42501';
  end if;
  delete from public.plan_card_secrets where dealership_id = me;
  delete from public.plan_cards where dealership_id = me;
end;
$$;

-- ── Direct bank transfers ─────────────────────────────────────────────────
-- The buyer's side: the dealership's account, for their own open order and
-- nobody else's. Returns nothing at all otherwise, so it cannot be used to
-- read a dealership's details by guessing ids.
create or replace function public.transfer_details_for(p_kind text, p_subject uuid)
returns table (bank_name text, account_number text, account_name text, verified boolean, reference text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  dealer uuid;
begin
  if auth.uid() is null or p_kind not in ('order', 'booking') then return; end if;
  if p_kind = 'order' then
    select o.dealership_id into dealer from public.orders o
     where o.id = p_subject and o.customer_id = auth.uid() and o.status in ('pending', 'confirmed')
       and o.payment_status <> 'paid';
  else
    select b.dealership_id into dealer from public.bookings b
     where b.id = p_subject and b.customer_id = auth.uid() and b.status in ('pending', 'confirmed')
       and b.payment_status <> 'paid';
  end if;
  if dealer is null then return; end if;
  return query
  select a.bank_name, a.account_number, a.account_name, a.verified, upper(right(p_subject::text, 8))
    from public.dealer_transfer_accounts a
   where a.dealership_id = dealer and a.enabled;
end;
$$;

-- The buyer saying they have sent it. A note for the dealership and nothing
-- more: it cannot change what is owed, what is paid or what is confirmed.
create or replace function public.mark_transfer_sent(p_kind text, p_subject uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_kind = 'order' then
    update public.orders set transfer_sent_at = now()
     where id = p_subject and customer_id = auth.uid() and status in ('pending', 'confirmed')
       and payment_status <> 'paid'
    returning transfer_sent_at into v_at;
  elsif p_kind = 'booking' then
    update public.bookings set transfer_sent_at = now()
     where id = p_subject and customer_id = auth.uid() and status in ('pending', 'confirmed')
       and payment_status <> 'paid'
    returning transfer_sent_at into v_at;
  end if;
  if v_at is null then
    raise exception 'That is not an open order of yours' using errcode = '42501';
  end if;
  return v_at;
end;
$$;

-- The dealership's side: the money is in their account, so they record it.
-- It becomes a payment like any other, through apply_payment, so the order
-- is confirmed and the balance goes down exactly as a card payment would.
-- Only the dealership that owns the order, or platform staff, and never more
-- than is still owed.
create or replace function public.record_transfer(p_kind text, p_subject uuid, p_amount numeric)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  dealer   uuid;
  owed     numeric;
  cur      text;
  email    text;
  pay      public.payments;
begin
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'How much arrived?' using errcode = '22023';
  end if;
  if p_kind = 'order' then
    select o.dealership_id, o.amount - coalesce(o.amount_paid, 0), o.currency, o.customer_email
      into dealer, owed, cur, email
      from public.orders o where o.id = p_subject and o.status in ('pending', 'confirmed', 'completed');
  elsif p_kind = 'booking' then
    select b.dealership_id, b.total + coalesce(b.deposit_due, 0) - coalesce(b.amount_paid, 0), b.currency, b.customer_email
      into dealer, owed, cur, email
      from public.bookings b where b.id = p_subject and b.status in ('pending', 'confirmed', 'active', 'returned');
  end if;
  if dealer is null then
    raise exception 'No open order or booking with that id';
  end if;
  -- coalesce: a buyer has no dealership, the comparison is null, and without
  -- this a buyer could record their own order as paid.
  if not (coalesce(dealer = public.my_dealership(), false) or public.is_platform_staff()) then
    raise exception 'Only the dealership that took this can record its payments' using errcode = '42501';
  end if;
  if p_amount > owed + 0.5 then
    raise exception 'That is more than the % % still owed', cur, to_char(round(owed), 'FM999,999,999,999') using errcode = '22023';
  end if;

  insert into public.payments (dealership_id, kind, subject_id, provider, reference, amount, currency,
                               email, status, settled_at, collected_by, detail)
  values (dealer, p_kind, p_subject, 'transfer',
          'TR-' || upper(left(md5(gen_random_uuid()::text || clock_timestamp()::text), 24)),
          p_amount, cur, coalesce(email, ''), 'paid', now(), 'dealer',
          jsonb_build_object('method', 'direct', 'recorded_by', auth.uid()))
  returning * into pay;

  perform public.apply_payment(pay.id);
  if p_kind = 'order' then
    update public.orders set transfer_sent_at = null where id = p_subject;
  else
    update public.bookings set transfer_sent_at = null where id = p_subject;
  end if;
  perform public.log_action('transfer.recorded', pay.reference,
                            jsonb_build_object('kind', p_kind, 'amount', p_amount, 'currency', cur));
  select * into pay from public.payments where id = pay.id;
  return pay;
end;
$$;

-- ── Counting a storefront visit ───────────────────────────────────────────
-- Once per visitor per dealership per day. The dealership's own team and
-- platform staff are not counted, nor is anything that says it is a bot.
create or replace function public.record_visit(p_dealership uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hdrs json;
  ip   text;
  ua   text;
  salt text;
  who  text;
begin
  if p_dealership is null then return; end if;
  if public.my_dealership() = p_dealership or public.is_platform_staff() or public.manages(p_dealership) then return; end if;
  if not exists (select 1 from public.dealerships where id = p_dealership and status = 'active') then return; end if;

  begin
    hdrs := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    hdrs := null;
  end;
  ip := trim(split_part(coalesce(hdrs->>'x-forwarded-for', hdrs->>'cf-connecting-ip', ''), ',', 1));
  ua := coalesce(hdrs->>'user-agent', '');
  if ip = '' then return; end if;
  if ua ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse)' then return; end if;

  select visit_salt into salt from public.platform_private where id = 1;
  who := encode(sha256(convert_to(coalesce(salt, '') || '|' || current_date::text || '|' || ip || '|' || ua, 'UTF8')), 'hex');

  insert into public.storefront_visit_marks (dealership_id, day, visitor)
  values (p_dealership, current_date, who)
  on conflict do nothing;
  if not found then return; end if;

  insert into public.storefront_visits as v (dealership_id, hour, visitors)
  values (p_dealership, date_trunc('hour', now()), 1)
  on conflict (dealership_id, hour) do update set visitors = v.visitors + 1;

  -- Yesterday's marks are the only ones still needed; clear older ones now
  -- and then rather than on a schedule.
  if random() < 0.02 then
    delete from public.storefront_visit_marks where day < current_date - 1;
  end if;
end;
$$;

-- ── Counting a WhatsApp chat opened from a car ─────────────────────────────
-- The same rules as record_visit(): once per person per car per day, never
-- the dealership's own team or platform staff, never a bot, never a car on a
-- storefront that is closed.
create or replace function public.record_whatsapp_tap(p_vehicle uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hdrs     json;
  ip       text;
  ua       text;
  salt     text;
  who      text;
  v_dealer uuid;
begin
  if p_vehicle is null then return; end if;
  select v.dealership_id into v_dealer
    from public.vehicles v join public.dealerships d on d.id = v.dealership_id
   where v.id = p_vehicle and d.status = 'active'
     and not public.plan_lapsed(d.plan, d.plan_renews_at, d.plan_status);
  if v_dealer is null then return; end if;
  if coalesce(public.my_dealership() = v_dealer, false) or public.is_platform_staff() or public.manages(v_dealer) then return; end if;

  begin
    hdrs := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    hdrs := null;
  end;
  ip := trim(split_part(coalesce(hdrs->>'x-forwarded-for', hdrs->>'cf-connecting-ip', ''), ',', 1));
  ua := coalesce(hdrs->>'user-agent', '');
  if ip = '' then return; end if;
  if ua ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse)' then return; end if;

  select visit_salt into salt from public.platform_private where id = 1;
  who := encode(sha256(convert_to(coalesce(salt, '') || '|wa|' || current_date::text || '|' || ip || '|' || ua, 'UTF8')), 'hex');

  insert into public.whatsapp_tap_marks (vehicle_id, day, visitor)
  values (p_vehicle, current_date, who)
  on conflict do nothing;
  if not found then return; end if;

  insert into public.whatsapp_taps as t (dealership_id, vehicle_id, day, taps)
  values (v_dealer, p_vehicle, current_date, 1)
  on conflict (vehicle_id, day) do update set taps = t.taps + 1;

  if random() < 0.02 then
    delete from public.whatsapp_tap_marks where day < current_date - 1;
  end if;
end;
$$;

create or replace function public.set_video_uploads(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can switch video uploads on or off' using errcode = '42501';
  end if;
  update public.platform_settings set video_uploads = coalesce(p_on, false), updated_at = now() where id = 1;
  return coalesce(p_on, false);
end;
$$;

-- ── Support, account managers and custom limits ───────────────────────────
-- Where dealers get help: one email and one WhatsApp number for the
-- platform, set in the console. A dealership can also have an account
-- manager: a named person on Forecourt's side, with their own sign-in, who
-- can open that dealership's dashboard to help. Cars, photos, storefront
-- settings, orders and bookings, yes. Bank details, payment keys, refunds,
-- recording a transfer, the plan and the team, no: those rules simply don't
-- name managers. A manager is never put in memberships, so they are not a
-- dealer anywhere and the payments function, which checks memberships,
-- refuses them too.
alter table public.platform_settings
  add column if not exists support_email    text,
  add column if not exists support_whatsapp text;

create or replace function public.set_support_contact(p_email text, p_whatsapp text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  addr  text := lower(btrim(coalesce(p_email, '')));
  phone text := btrim(coalesce(p_whatsapp, ''));
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can change the support contacts' using errcode = '42501';
  end if;
  if addr <> '' and addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn''t look right';
  end if;
  if phone <> '' and regexp_replace(phone, '[^0-9]', '', 'g') !~ '^[0-9]{8,15}$' then
    raise exception 'A WhatsApp number is 8 to 15 digits, with the country code';
  end if;
  update public.platform_settings
     set support_email = nullif(addr, ''), support_whatsapp = nullif(phone, ''), updated_at = now()
   where id = 1;
  perform public.log_action('platform.support', addr, jsonb_build_object('whatsapp', nullif(phone, '')));
  return jsonb_build_object('email', nullif(addr, ''), 'whatsapp', nullif(phone, ''));
end;
$$;

create or replace function public.set_account_manager(p_dealership uuid, p_email text, p_name text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  addr   text := lower(btrim(coalesce(p_email, '')));
  target record;
  role   text;
  d      public.dealerships;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can assign account managers' using errcode = '42501';
  end if;
  select * into d from public.dealerships where id = p_dealership;
  if d.id is null then raise exception 'No such dealership'; end if;
  if addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn''t look right';
  end if;
  select id, email_confirmed_at into target from auth.users where lower(email) = addr limit 1;
  if target.id is not null then
    select m.role into role from public.memberships m where m.user_id = target.id;
    if role = 'platform' then
      raise exception 'That is a platform admin, who can already open every dealership';
    elsif role is not null then
      raise exception 'That email runs a dealership of its own. Use a different address for managing';
    end if;
  end if;
  insert into public.account_managers (dealership_id, email, name, phone, user_id, assigned_at)
  values (p_dealership, addr, left(btrim(coalesce(p_name, '')), 80), left(btrim(coalesce(p_phone, '')), 30),
          case when target.email_confirmed_at is not null then target.id end, now())
  on conflict (dealership_id) do update
    set email = excluded.email, name = excluded.name, phone = excluded.phone,
        user_id = excluded.user_id, assigned_at = now();
  perform public.log_action('manager.assigned', d.slug, jsonb_build_object('email', addr));
  return jsonb_build_object('dealership_id', p_dealership, 'email', addr, 'linked', target.email_confirmed_at is not null);
end;
$$;

create or replace function public.clear_account_manager(p_dealership uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  gone public.account_managers;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can remove account managers' using errcode = '42501';
  end if;
  delete from public.account_managers where dealership_id = p_dealership returning * into gone;
  if gone.dealership_id is not null then
    perform public.log_action('manager.removed', (select slug from public.dealerships where id = p_dealership),
      jsonb_build_object('email', gone.email));
  end if;
end;
$$;

-- Staff: every assignment, for the console.
create or replace function public.list_account_managers()
returns table (dealership_id uuid, email text, name text, phone text, linked boolean, assigned_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select am.dealership_id, am.email, am.name, am.phone, am.user_id is not null, am.assigned_at
    from public.account_managers am
   where public.is_platform_staff();
$$;

-- A dealership's own people: who their account manager is, for Get help.
create or replace function public.my_account_manager()
returns table (name text, email text, phone text)
language sql
stable
security definer
set search_path = public
as $$
  select am.name, am.email, am.phone
    from public.account_managers am
   where am.dealership_id = public.my_dealership();
$$;

-- A manager: the dealerships they look after.
create or replace function public.managed_dealerships()
returns table (id uuid, name text, slug text, plan text, logo text, accent text, city text)
language sql
stable
security definer
set search_path = public
as $$
  select d.id, d.name, d.slug, d.plan, d.logo, d.accent, d.city
    from public.account_managers am
    join public.dealerships d on d.id = am.dealership_id
   where am.user_id = auth.uid()
   order by d.name;
$$;

create or replace function public.set_custom_limits(p_dealership uuid, p_photos int, p_video boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.dealerships;
begin
  if not (public.is_platform_staff() or session_user in ('postgres', 'supabase_admin')) then
    raise exception 'Only platform staff can set custom limits' using errcode = '42501';
  end if;
  if p_photos is not null and (p_photos < 1 or p_photos > 60) then
    raise exception 'Photos per car is between 1 and 60';
  end if;
  update public.dealerships
     set custom_photo_limit = p_photos, custom_video_uploads = coalesce(p_video, false)
   where id = p_dealership
  returning * into d;
  if d.id is null then raise exception 'No such dealership'; end if;
  perform public.log_action('dealership.limits', d.slug,
    jsonb_build_object('photos', p_photos, 'video', coalesce(p_video, false)));
  return jsonb_build_object('photos', d.custom_photo_limit, 'video', d.custom_video_uploads);
end;
$$;

revoke all on function public.set_support_contact(text, text)               from public, anon, authenticated;
revoke all on function public.manages(uuid)                                 from public, anon, authenticated;
revoke all on function public.manages_folder(text)                          from public, anon, authenticated;
revoke all on function public.video_uploads_for(text)                       from public, anon, authenticated;
revoke all on function public.set_account_manager(uuid, text, text, text)   from public, anon, authenticated;
revoke all on function public.clear_account_manager(uuid)                   from public, anon, authenticated;
revoke all on function public.list_account_managers()                       from public, anon, authenticated;
revoke all on function public.my_account_manager()                          from public, anon, authenticated;
revoke all on function public.managed_dealerships()                         from public, anon, authenticated;
revoke all on function public.set_custom_limits(uuid, int, boolean)         from public, anon, authenticated;
-- The three predicates run inside access rules that anyone's request can hit,
-- a storefront visitor's included, so anyone may call them; they only ever
-- say "no" to someone who isn't a manager.
grant execute on function public.manages(uuid)                to anon, authenticated, service_role;
grant execute on function public.manages_folder(text)         to anon, authenticated, service_role;
grant execute on function public.video_uploads_for(text)      to anon, authenticated, service_role;
grant execute on function public.set_support_contact(text, text)             to authenticated;
grant execute on function public.set_account_manager(uuid, text, text, text) to authenticated;
grant execute on function public.clear_account_manager(uuid)                 to authenticated;
grant execute on function public.list_account_managers()                     to authenticated;
grant execute on function public.my_account_manager()                        to authenticated;
grant execute on function public.managed_dealerships()                       to authenticated;
grant execute on function public.set_custom_limits(uuid, int, boolean)       to authenticated;

-- Postgres grants EXECUTE to PUBLIC by default, and Supabase goes further:
-- every new function in this schema is also granted straight to anon and
-- authenticated. Revoking from PUBLIC alone left those two grants standing,
-- so functions meant only for the server (new_dealership_for, apply_payment,
-- the *_due lists) could be called by anyone with the public key. These are
-- all security definer, so each is shut to all three first, then handed back
-- only to whoever should have it.
-- new_dealership_for is never callable from outside — the two entry points
-- below are already running as its owner when they call it.
revoke all on function public.new_dealership_for(uuid, jsonb)  from public, anon, authenticated;
revoke all on function public.apply_payment(uuid)              from public, anon, authenticated;
revoke all on function public.start_payment(text, uuid, uuid, numeric, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.settle_payment(text, jsonb)      from public, anon, authenticated;
revoke all on function public.refund_payment(text, uuid)       from public, anon, authenticated;
revoke all on function public.cancel_mine(text, uuid)          from public, anon, authenticated;
revoke all on function public.set_payments_provider(text)      from public, anon, authenticated;
revoke all on function public.set_payment_options(text[])       from public, anon, authenticated;
revoke all on function public.set_plan_pricing(jsonb, text, int) from public, anon, authenticated;
revoke all on function public.cancel_plan()                    from public, anon, authenticated;
-- The inner one takes any dealership's id, so it stays uncallable from outside.
revoke all on function public.upgrade_credit_for(uuid, text)    from public, anon, authenticated;
revoke all on function public.upgrade_credit(text)              from public, anon, authenticated;
revoke all on function public.fit_to_plan(uuid)                 from public, anon, authenticated;
revoke all on function public.move_down_blocked(uuid, text)     from public, anon, authenticated;
revoke all on function public.switch_to_free()                  from public, anon, authenticated;
revoke all on function public.has_renewal_card(uuid)            from public, anon, authenticated;
revoke all on function public.plan_renewals_due()               from public, anon, authenticated;
revoke all on function public.remove_plan_card()                from public, anon, authenticated;
revoke all on function public.transfer_details_for(text, uuid)  from public, anon, authenticated;
revoke all on function public.mark_transfer_sent(text, uuid)    from public, anon, authenticated;
revoke all on function public.record_transfer(text, uuid, numeric) from public, anon, authenticated;
revoke all on function public.record_visit(uuid)                from public, anon, authenticated;
revoke all on function public.record_whatsapp_tap(uuid)         from public, anon, authenticated;
revoke all on function public.set_video_uploads(boolean)        from public, anon, authenticated;
revoke all on function public.resume_plan()                    from public, anon, authenticated;
revoke all on function public.set_brand_name(text)             from public, anon, authenticated;
revoke all on function public.set_legal(text, text)             from public, anon, authenticated;
revoke all on function public.set_commission(numeric)            from public, anon, authenticated;
revoke all on function public.create_dealership(jsonb)         from public, anon, authenticated;
revoke all on function public.claim_membership()               from public, anon, authenticated;
revoke all on function public.grant_platform_admin(text)       from public, anon, authenticated;
revoke all on function public.revoke_platform_admin(text)      from public, anon, authenticated;
revoke all on function public.list_platform_admins()           from public, anon, authenticated;
revoke all on function public.list_accounts()                  from public, anon, authenticated;
revoke all on function public.platform_money()                 from public, anon, authenticated;
revoke all on function public.set_store_domain(text, boolean)   from public, anon, authenticated;
revoke all on function public.log_action(text, text, jsonb)    from public, anon, authenticated;
revoke all on function public.list_audit_log(int)               from public, anon, authenticated;
revoke all on function public.set_assistant_enabled(boolean)     from public, anon, authenticated;
revoke all on function public.assistant_hit(uuid, text, int, int, int, int) from public, anon, authenticated;
-- No grant follows: only the assistant function, as the service role, records
-- a gap. A browser has nothing to say about what the assistant couldn't answer.
revoke all on function public.record_assistant_gap(uuid, text)   from public, anon, authenticated;
-- The payments function's own steps for real money: nobody else, ever.
revoke all on function public.settle_verified(text, text)        from public, anon, authenticated;
revoke all on function public.finish_refund(uuid)                from public, anon, authenticated;
revoke all on function public.rate_hit(text, int, int)           from public, anon, authenticated;
revoke all on function public.payment_receipt(text)              from public, anon, authenticated;

-- Availability is public information; the rows behind it are not.
grant execute on function public.dealership_availability(uuid)          to anon, authenticated;
grant execute on function public.rental_conflicts(uuid, date, date)     to anon, authenticated;
grant execute on function public.rental_blocked_days(uuid)              to anon, authenticated;
grant execute on function public.create_dealership(jsonb)     to authenticated;
grant execute on function public.claim_membership()           to authenticated;
grant execute on function public.grant_platform_admin(text)   to authenticated;
grant execute on function public.revoke_platform_admin(text)  to authenticated;
grant execute on function public.list_platform_admins()       to authenticated;
-- Staff only: the function itself returns nothing to anyone else.
grant execute on function public.list_accounts()              to authenticated;
grant execute on function public.platform_money()             to authenticated;
grant execute on function public.set_store_domain(text, boolean) to authenticated;
-- log_action stays uncallable from outside; only staff read the log it fills.
grant execute on function public.list_audit_log(int)          to authenticated;
grant execute on function public.set_payments_provider(text)  to authenticated;
grant execute on function public.set_payment_options(text[])   to authenticated;
grant execute on function public.set_plan_pricing(jsonb, text, int) to authenticated;
grant execute on function public.cancel_plan()                 to authenticated;
grant execute on function public.upgrade_credit(text)          to authenticated;
grant execute on function public.switch_to_free()              to authenticated;
grant execute on function public.remove_plan_card()            to authenticated;
grant execute on function public.transfer_details_for(text, uuid) to authenticated;
grant execute on function public.mark_transfer_sent(text, uuid) to authenticated;
grant execute on function public.record_transfer(text, uuid, numeric) to authenticated;
-- Anyone looking at a storefront counts, signed in or not.
grant execute on function public.record_visit(uuid)            to anon, authenticated;
grant execute on function public.record_whatsapp_tap(uuid)     to anon, authenticated;
grant execute on function public.set_video_uploads(boolean)    to authenticated;
-- The edge functions run as the service role. Supabase normally grants it
-- everything, but these say so outright rather than rely on that.
grant execute on function public.apply_payment(uuid)           to service_role;
grant execute on function public.start_payment(text, uuid, uuid, numeric, text, text, jsonb) to service_role;
grant execute on function public.plan_emails_due()             to service_role;
grant execute on function public.receipts_due()                to service_role;
grant execute on function public.plan_renewals_due()           to service_role;
grant execute on function public.assistant_hit(uuid, text, int, int, int, int) to service_role;
grant execute on function public.record_assistant_gap(uuid, text) to service_role;
grant execute on function public.settle_verified(text, text)    to service_role;
grant execute on function public.finish_refund(uuid)            to service_role;
grant execute on function public.rate_hit(text, int, int)       to service_role;
-- A receipt is for whoever holds its reference, signed in or not: a buyer
-- back from a hosted checkout may have lost their session on the way.
grant execute on function public.payment_receipt(text)          to anon, authenticated, service_role;
grant execute on function public.resume_plan()                 to authenticated;
grant execute on function public.set_brand_name(text)          to authenticated;
grant execute on function public.set_legal(text, text)         to authenticated;
grant execute on function public.set_assistant_enabled(boolean) to authenticated;
grant execute on function public.set_commission(numeric)      to authenticated;
-- Paying means being signed in: an order or a hire can only be placed signed
-- in, and a plan is a dealer's. So these two are not open to anon any more,
-- and each checks the payment is the caller's own. Neither can invent money:
-- start_payment only opens a pending row for what is still owed, and
-- settle_payment refuses the moment a real provider is connected.
grant execute on function public.start_payment(text, uuid, uuid, numeric, text, text, jsonb) to authenticated;
grant execute on function public.settle_payment(text, jsonb)  to authenticated;
-- Refunding is a dealer/platform action, never a shopper one — anon excluded
-- on purpose, and the function itself still checks ownership before doing anything.
grant execute on function public.refund_payment(text, uuid)   to authenticated;
-- Cancelling your own is a signed-in customer's call; the function checks the
-- row is actually theirs before it touches anything.
grant execute on function public.cancel_mine(text, uuid)      to authenticated;

-- ── Row-level security ────────────────────────────────────────────────────
alter table public.dealerships             enable row level security;
alter table public.memberships             enable row level security;
alter table public.platform_admin_invites  enable row level security;
alter table public.vehicles                enable row level security;
alter table public.orders                  enable row level security;
alter table public.bookings                enable row level security;
alter table public.payments                enable row level security;
alter table public.platform_settings       enable row level security;
alter table public.customer_profiles       enable row level security;
alter table public.saved_vehicles          enable row level security;
alter table public.vehicle_blocks          enable row level security;
alter table public.audit_log               enable row level security;
alter table public.assistant_usage         enable row level security;
alter table public.dealer_feedback         enable row level security;
alter table public.dealer_knowledge        enable row level security;
alter table public.assistant_gaps          enable row level security;
alter table public.assistant_chats         enable row level security;
revoke all on public.assistant_chats from anon, authenticated;
alter table public.rate_limits             enable row level security;
revoke all on public.rate_limits from anon, authenticated;
alter table public.account_closures        enable row level security;
revoke all on public.account_closures from anon, authenticated;

-- Staff can read what staff did. No insert/update/delete policy exists at
-- all — log_action() is the only way a row gets written, and it runs as its
-- owner regardless of RLS, so there is nothing here for a client to bypass.
-- Assistant counters and saved chats: no policies at all. Only the edge
-- function, running as the service role, reads or writes them.

-- Feedback belongs to the dealership it was sent to. They can read it and mark
-- it read or archived; nobody writes it from a browser — the assistant function
-- inserts it, and only once the visitor has pressed Send.
drop policy if exists feedback_read on public.dealer_feedback;
create policy feedback_read on public.dealer_feedback
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

drop policy if exists feedback_update on public.dealer_feedback;
create policy feedback_update on public.dealer_feedback
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- What a dealership has told its assistant is theirs to write, edit and
-- delete. The assistant function reads it with the service key, so nothing
-- public needs to see this table.
drop policy if exists knowledge_manage on public.dealer_knowledge;
create policy knowledge_manage on public.dealer_knowledge
  for all
  using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- Gaps are written only by record_assistant_gap(), which runs as its owner.
-- A dealer reads their own and marks one handled; there is no insert policy
-- because nothing should be able to plant a question from a browser.
drop policy if exists gaps_read on public.assistant_gaps;
create policy gaps_read on public.assistant_gaps
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

drop policy if exists gaps_update on public.assistant_gaps;
create policy gaps_update on public.assistant_gaps
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

drop policy if exists gaps_delete on public.assistant_gaps;
create policy gaps_delete on public.assistant_gaps
  for delete using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

drop policy if exists audit_log_read on public.audit_log;
create policy audit_log_read on public.audit_log
  for select using (public.is_platform_staff());

-- Blocked dates belong to the dealership. Shoppers feel them through
-- rental_conflicts(), and never see the reason a car is off the road.
drop policy if exists blocks_read on public.vehicle_blocks;
create policy blocks_read on public.vehicle_blocks
  for select using (
    exists (
      select 1 from public.vehicles v
       where v.id = vehicle_id
         and (v.dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(v.dealership_id))
    )
  );

drop policy if exists blocks_write on public.vehicle_blocks;
create policy blocks_write on public.vehicle_blocks
  for all
  using (
    exists (
      select 1 from public.vehicles v
       where v.id = vehicle_id
         and (v.dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(v.dealership_id))
    )
  )
  with check (
    exists (
      select 1 from public.vehicles v
       where v.id = vehicle_id
         and (v.dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(v.dealership_id))
    )
  );

-- A customer owns their profile and their saved list, and nobody else reads
-- either. The name, email and phone a dealership needs are copied onto the
-- order itself, so there is no reason to open this up to them.
drop policy if exists customer_profile_read on public.customer_profiles;
create policy customer_profile_read on public.customer_profiles
  for select using (user_id = auth.uid());

drop policy if exists customer_profile_write on public.customer_profiles;
create policy customer_profile_write on public.customer_profiles
  for insert with check (user_id = auth.uid());

drop policy if exists customer_profile_update on public.customer_profiles;
create policy customer_profile_update on public.customer_profiles
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists saved_read on public.saved_vehicles;
create policy saved_read on public.saved_vehicles
  for select using (user_id = auth.uid());

drop policy if exists saved_write on public.saved_vehicles;
create policy saved_write on public.saved_vehicles
  for insert with check (user_id = auth.uid());

drop policy if exists saved_delete on public.saved_vehicles;
create policy saved_delete on public.saved_vehicles
  for delete using (user_id = auth.uid());

-- Payments are written only through start_payment/settle_payment (or the
-- provider webhook, which runs as the service role and bypasses RLS).
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- Everyone needs to know whether money is real here; nobody but staff sets it.
drop policy if exists settings_read on public.platform_settings;
create policy settings_read on public.platform_settings for select using (true);

-- Dealerships: anyone may read an active storefront; only its own staff (or
-- platform staff) may change it. Creation goes through create_dealership(),
-- which also writes the membership row — so there is no direct client insert.
drop policy if exists dealerships_read on public.dealerships;
create policy dealerships_read on public.dealerships
  for select using (status = 'active' or id = public.my_dealership() or public.is_platform_staff() or public.manages(id));

drop policy if exists dealerships_write on public.dealerships;
create policy dealerships_write on public.dealerships
  for update using (id = public.my_dealership() or public.is_platform_staff() or public.manages(id))
  with check (id = public.my_dealership() or public.is_platform_staff() or public.manages(id));

drop policy if exists dealerships_insert on public.dealerships;
create policy dealerships_insert on public.dealerships
  for insert with check (public.is_platform_staff());

drop policy if exists dealerships_delete on public.dealerships;
create policy dealerships_delete on public.dealerships
  for delete using (public.is_platform_staff());

-- Memberships: you can see your own row; platform staff see all. Nobody writes
-- this table from the client — a self-insert would let any signed-in user hand
-- themselves role = 'platform'.
drop policy if exists memberships_read on public.memberships;
create policy memberships_read on public.memberships
  for select using (user_id = auth.uid() or public.is_platform_staff());

drop policy if exists memberships_insert on public.memberships;
drop policy if exists memberships_write  on public.memberships;

-- Invites are written only through the functions above.
drop policy if exists invites_read on public.platform_admin_invites;
create policy invites_read on public.platform_admin_invites
  for select using (public.is_platform_staff());

-- Vehicles: shoppers read listings from active storefronts; staff write their own.
drop policy if exists vehicles_read on public.vehicles;
create policy vehicles_read on public.vehicles
  for select using (
    exists (
      select 1 from public.dealerships d
       where d.id = dealership_id
         and d.status = 'active'
         and not public.plan_lapsed(d.plan, d.plan_renews_at, d.plan_status)
    )
    or dealership_id = public.my_dealership()
    or public.is_platform_staff()
    or public.manages(dealership_id)
  );

drop policy if exists vehicles_write on public.vehicles;
create policy vehicles_write on public.vehicles
  for all
  using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- Orders and bookings. Placing one means being signed in as the customer on
-- the row: an anonymous insert used to be accepted from anyone holding the
-- anon key, which let a stranger push junk into any active storefront.
-- Reading one afterwards is for the owning dealership, platform staff, or the
-- customer who placed it.
drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders
  for insert with check (
    exists (
      select 1 from public.dealerships d
       where d.id = dealership_id
         and d.status = 'active'
         and not public.plan_lapsed(d.plan, d.plan_renews_at, d.plan_status)
    )
    and (
      customer_id = auth.uid()                                  -- a shopper, signed in
      or dealership_id = public.my_dealership()                 -- or the dealer, entering one themselves
      or public.is_platform_staff()
    )
  );

drop policy if exists orders_manage on public.orders;
create policy orders_manage on public.orders
  for select using (
    dealership_id = public.my_dealership()
    or public.is_platform_staff()
    or public.manages(dealership_id)
    or customer_id = auth.uid()
  );

drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

drop policy if exists bookings_insert on public.bookings;
create policy bookings_insert on public.bookings
  for insert with check (
    exists (
      select 1 from public.dealerships d
       where d.id = dealership_id
         and d.status = 'active'
         and not public.plan_lapsed(d.plan, d.plan_renews_at, d.plan_status)
    )
    and (
      customer_id = auth.uid()
      or dealership_id = public.my_dealership()
      or public.is_platform_staff()
    )
  );

drop policy if exists bookings_manage on public.bookings;
create policy bookings_manage on public.bookings
  for select using (
    dealership_id = public.my_dealership()
    or public.is_platform_staff()
    or public.manages(dealership_id)
    or customer_id = auth.uid()
  );

drop policy if exists bookings_update on public.bookings;
create policy bookings_update on public.bookings
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id))
  with check (dealership_id = public.my_dealership() or public.is_platform_staff() or public.manages(dealership_id));

-- ── Storage: uploaded dealership logos ────────────────────────────────────
-- Public bucket, 2 MB, images only. Files live under <dealership_id>/… so the
-- same tenant rule that guards the tables guards the files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand', 'brand', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml','image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists brand_read on storage.objects;
create policy brand_read on storage.objects
  for select using (bucket_id = 'brand');

drop policy if exists brand_insert on storage.objects;
create policy brand_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'brand'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

drop policy if exists brand_update on storage.objects;
create policy brand_update on storage.objects
  for update to authenticated using (
    bucket_id = 'brand'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

drop policy if exists brand_delete on storage.objects;
create policy brand_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'brand'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

-- Vehicle photography. Same folder rule, roomier limit — these are car photos,
-- not 40px marks, though the browser shrinks them to 1600px before they land.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 6291456, array['image/png','image/jpeg','image/webp','image/avif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects
  for select using (bucket_id = 'photos');

drop policy if exists photos_insert on storage.objects;
create policy photos_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'photos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

drop policy if exists photos_update on storage.objects;
create policy photos_update on storage.objects
  for update to authenticated using (
    bucket_id = 'photos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

drop policy if exists photos_delete on storage.objects;
create policy photos_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'photos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

-- Vehicle walkaround videos — Growth plan and above (checked in the app, not
-- here; the bucket itself does not know about plans). 80 MB covers a couple
-- of minutes of phone-shot video at a reasonable bitrate.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 52428800, array['video/mp4','video/quicktime','video/webm'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists videos_read on storage.objects;
create policy videos_read on storage.objects
  for select using (bucket_id = 'videos');

drop policy if exists videos_insert on storage.objects;
create policy videos_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'videos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
    -- Off until the platform turns uploads on (platform_settings.video_uploads),
    -- or this dealership has them as an agreed custom limit.
    and public.video_uploads_for((storage.foldername(name))[1])
  );

drop policy if exists videos_update on storage.objects;
create policy videos_update on storage.objects
  for update to authenticated using (
    bucket_id = 'videos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

drop policy if exists videos_delete on storage.objects;
create policy videos_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'videos'
    and ((storage.foldername(name))[1] = public.my_dealership()::text or public.is_platform_staff() or public.manages_folder((storage.foldername(name))[1]))
  );

-- ── The nightly sweep ─────────────────────────────────────────────────────
-- Subscription reminders cannot come from the app: the dealership drifting
-- toward a lapse is exactly the one that has stopped opening its dashboard.
-- So the database wakes up once a day and pokes the notify function, which
-- asks plan_emails_due() who needs telling and sends only that.
--
-- Nothing here holds a secret. The address — including the sweep secret that
-- protects it — goes in Supabase's Vault, which is the only place the SQL
-- editor's own role is allowed to put one. Run this once, with your project
-- ref and a secret of your own:
--
--   select vault.create_secret(
--     'https://<project-ref>.functions.supabase.co/notify?sweep=<your-secret>',
--     'forecourt_notify_url',
--     'Where the nightly subscription-email sweep posts');
--
-- Then re-run this file. The same secret goes on the notify function as
-- NOTIFY_SWEEP_SECRET.
--
-- To change it later, delete and make it again:
--
--   delete from vault.secrets where name = 'forecourt_notify_url';
--
-- (`alter database postgres set app.notify_url = …` would have been simpler
-- and is what this used to say, but Supabase does not grant that role
-- permission to set a database parameter — it fails with 42501. The setting
-- is still read as a fallback for anyone self-hosting with the rights to set
-- one.)
--
-- Skipped entirely, with a notice, if pg_cron or pg_net is off or no address
-- has been stored — so this file stays safe to re-run either way.
do $$
declare
  url text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is off, so subscription emails will not send. Turn it on in Database -> Extensions.';
    return;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise notice 'pg_net is off, so nothing can call the notify function. Turn it on in Database -> Extensions.';
    return;
  end if;

  -- Read through dynamic SQL on purpose: naming vault.decrypted_secrets
  -- directly would fail when the statement is planned on a database that has
  -- no Vault, taking the whole file down for someone who never asked for any
  -- of this.
  if to_regclass('vault.decrypted_secrets') is not null then
    begin
      execute 'select decrypted_secret from vault.decrypted_secrets where name = $1'
        into url using 'forecourt_notify_url';
    exception when others then
      url := null;   -- no permission to read it, which is not fatal here
    end;
  end if;
  url := coalesce(nullif(url, ''), nullif(current_setting('app.notify_url', true), ''));

  if coalesce(url, '') = '' then
    raise notice 'No sweep address stored, so the nightly job was not scheduled. See the comment above this block.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'forecourt-plan-emails') then
    perform cron.unschedule('forecourt-plan-emails');
  end if;

  -- 08:00 UTC — morning in Lagos, and far from midnight, when a renewal
  -- date rolling over could otherwise be a coin toss.
  perform cron.schedule('forecourt-plan-emails', '0 8 * * *', format(
    'select net.http_post(url := %L, headers := ''{"Content-Type": "application/json"}''::jsonb, body := ''{}''::jsonb)',
    url));
  raise notice 'Nightly subscription emails scheduled for 08:00 UTC.';

  -- Renewals an hour before the emails, so a card that fails at 07:00 is in
  -- the 08:00 email the same morning. Same address, same secret, the other
  -- function: the payments one holds the keys that can charge a card.
  if exists (select 1 from cron.job where jobname = 'forecourt-plan-renewals') then
    perform cron.unschedule('forecourt-plan-renewals');
  end if;
  perform cron.schedule('forecourt-plan-renewals', '0 7 * * *', format(
    'select net.http_post(url := %L, headers := ''{"Content-Type": "application/json"}''::jsonb, body := ''{}''::jsonb)',
    replace(url, '/notify?', '/payments?')));
  raise notice 'Daily plan renewals scheduled for 07:00 UTC.';
end $$;
