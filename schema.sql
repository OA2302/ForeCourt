-- ═══════════════════════════════════════════════════════════════════════════
-- FORECOURT — multi-tenant schema for Supabase / Postgres
--
-- Run once in the Supabase SQL editor. Then set REACT_APP_SUPABASE_URL and
-- REACT_APP_SUPABASE_ANON_KEY in .env and the app switches off demo data
-- automatically.
--
-- The isolation rule: a dealership's staff can only ever touch rows whose
-- dealership_id matches a membership row for their user. Shoppers (anon) can
-- read active storefronts and place orders, and nothing else.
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
  logo       text default '🚘',
  accent     text default '#2451d6',
  sells      boolean not null default true,
  rents      boolean not null default false,
  plan       text not null default 'starter',
  status     text not null default 'active',
  created_at timestamptz not null default now()
);

-- Who may operate which dealership.
create table if not exists public.memberships (
  user_id       uuid not null references auth.users(id) on delete cascade,
  dealership_id uuid references public.dealerships(id) on delete cascade,
  role          text not null default 'dealer',   -- 'dealer' | 'platform'
  created_at    timestamptz not null default now(),
  primary key (user_id)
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

-- ── Stock decrement that cannot race ──────────────────────────────────────
-- Two buyers hitting the last unit at once: the conditional update means only
-- one of them wins, and the loser gets 'out of stock' rather than a negative.
create or replace function public.decrement_stock(p_vehicle_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  affected int;
begin
  update public.vehicles
     set stock = stock - 1
   where id = p_vehicle_id and stock > 0;
  get diagnostics affected = row_count;
  if affected = 0 then
    raise exception 'vehicle is out of stock';
  end if;
end;
$$;

-- ── Row-level security ────────────────────────────────────────────────────
alter table public.dealerships enable row level security;
alter table public.memberships enable row level security;
alter table public.vehicles    enable row level security;
alter table public.orders      enable row level security;
alter table public.bookings    enable row level security;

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

-- Dealerships: anyone may read an active storefront; only its own staff (or
-- platform staff) may change it.
drop policy if exists dealerships_read on public.dealerships;
create policy dealerships_read on public.dealerships
  for select using (status = 'active' or id = public.my_dealership() or public.is_platform_staff());

drop policy if exists dealerships_write on public.dealerships;
create policy dealerships_write on public.dealerships
  for update using (id = public.my_dealership() or public.is_platform_staff());

drop policy if exists dealerships_insert on public.dealerships;
create policy dealerships_insert on public.dealerships
  for insert with check (auth.uid() is not null);

drop policy if exists dealerships_delete on public.dealerships;
create policy dealerships_delete on public.dealerships
  for delete using (public.is_platform_staff());

-- Memberships: you can see your own row; platform staff see all.
drop policy if exists memberships_read on public.memberships;
create policy memberships_read on public.memberships
  for select using (user_id = auth.uid() or public.is_platform_staff());

drop policy if exists memberships_insert on public.memberships;
create policy memberships_insert on public.memberships
  for insert with check (user_id = auth.uid());

-- Vehicles: shoppers read listings from active storefronts; staff write their own.
drop policy if exists vehicles_read on public.vehicles;
create policy vehicles_read on public.vehicles
  for select using (
    exists (select 1 from public.dealerships d where d.id = dealership_id and d.status = 'active')
    or dealership_id = public.my_dealership()
    or public.is_platform_staff()
  );

drop policy if exists vehicles_write on public.vehicles;
create policy vehicles_write on public.vehicles
  for all
  using (dealership_id = public.my_dealership() or public.is_platform_staff())
  with check (dealership_id = public.my_dealership() or public.is_platform_staff());

-- Orders and bookings: a shopper may create one; only the owning dealership
-- (or platform staff) may read or change them afterwards.
drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders for insert with check (true);

drop policy if exists orders_manage on public.orders;
create policy orders_manage on public.orders
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff());

drop policy if exists bookings_insert on public.bookings;
create policy bookings_insert on public.bookings for insert with check (true);

drop policy if exists bookings_manage on public.bookings;
create policy bookings_manage on public.bookings
  for select using (dealership_id = public.my_dealership() or public.is_platform_staff());

drop policy if exists bookings_update on public.bookings;
create policy bookings_update on public.bookings
  for update using (dealership_id = public.my_dealership() or public.is_platform_staff());

grant execute on function public.decrement_stock(uuid) to anon, authenticated;
