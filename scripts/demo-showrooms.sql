-- ─────────────────────────────────────────────────────────────────────────────
-- The five sample showrooms: one on every plan, all labelled as samples.
--
-- Paste the whole thing into the Supabase SQL editor and run it. It is safe to
-- run twice; it only ever sets values, never deletes anything.
--
-- What it does:
--   · marks all five as demos, so the landing page says so on the card
--   · puts one on each plan (Free, Starter, Growth) and two on Scale
--   · switches off whatever the new plan does not include, the same way the
--     dashboard would if the dealer downgraded themselves
--   · clears their renewal dates, because a permanent sample should never
--     lapse and take its storefront dark
--
-- When you are ready to be rid of them:
--   delete from public.dealerships where is_demo;
-- Their vehicles, orders and photos go with them.
-- ─────────────────────────────────────────────────────────────────────────────

-- In case schema.sql has not been re-run since this column was added.
alter table public.dealerships
  add column if not exists is_demo boolean not null default false;
alter table public.dealerships
  add column if not exists wa_on_cars boolean not null default true;

-- ── All five: samples, and never lapsing ────────────────────────────────────
update public.dealerships
   set is_demo        = true,
       -- The platform owner's own WhatsApp, so the WhatsApp link on any
       -- sample car opens a real chat to test with.
       social_whatsapp = '+2348134990495',
       wa_on_cars     = true,
       plan_status    = 'active',
       plan_renews_at = null,
       status         = 'active'
 where slug in (
   'marina-auto-traders',
   'vertex-performance-garage',
   'skyline-fleet-rentals',
   'marlowe-finch-supercars',
   'eko-crown-motors'
 );

-- Eko Crown's phone number was made up, but in the shape of a real Nigerian
-- mobile, so tapping it could ring a stranger. It rings the platform owner
-- instead, the same number as its WhatsApp. Only the made-up number is
-- replaced, so a phone you set yourself survives a re-run. Marlowe & Finch's
-- London number is in the range Ofcom keeps for drama, so it rings nobody.
update public.dealerships
   set phone = '+234 813 499 0495'
 where slug = 'eko-crown-motors'
   and phone = '+234 816 400 2211';

-- ── Marina Auto Traders → Free ──────────────────────────────────────────────
-- An enquiry storefront. No hire, no finance, nothing taken online, and only
-- the first five cars show to customers. The rest stay in the dashboard, which
-- is exactly what a dealer on Free would see.
update public.dealerships
   set plan            = 'free',
       rents           = false,
       finance_enabled = false,
       accept_deposit  = false,
       accept_full     = false,
       tagline    = 'Everyday cars and family SUVs, properly checked. Ask about any of them.',
       hero_blurb = 'Family cars, Prados and pick-ups bought locally and checked properly before they go back out. Tell us which one you are after and we will ring you back the same day. You settle it with us at the yard or by transfer.',
       highlights = array[
         'Every car road-tested before listing',
         'Part exchange valued the same day',
         '6 months warranty as standard',
         'Call or message before you come down'
       ]
 where slug = 'marina-auto-traders';

-- ── Vertex Performance Garage → Starter ─────────────────────────────────────
-- Sells and takes deposits online, up to 25 listings. No hire and no finance
-- calculator, so the copy stops promising both.
update public.dealerships
   set plan            = 'starter',
       rents           = false,
       finance_enabled = false,
       accept_deposit  = true,
       accept_full     = true,
       tagline    = 'Specialist performance cars, checked on our own dyno.',
       hero_blurb = 'Every car here has been through our workshop and onto the dyno before it went up. Reserve one online with a deposit and we will hold it while you sort the rest out with us.',
       highlights = array[
         'Every car dyno-checked before listing',
         'Reserve online with a deposit',
         'Part exchange valued the same day',
         'Delivery anywhere in Miami-Dade'
       ]
 where slug = 'vertex-performance-garage';

-- ── Skyline Fleet Rentals → Growth ──────────────────────────────────────────
-- Hire, the finance calculator and walkaround video, up to 150 listings.
-- Everything it already does, which is why it is the Growth example.
update public.dealerships
   set plan            = 'growth',
       rents           = true,
       sells           = true,
       finance_enabled = true
 where slug = 'skyline-fleet-rentals';

-- ── Marlowe & Finch, Eko Crown → Scale ──────────────────────────────────────
-- Unlimited listings and the chat assistant on the storefront.
update public.dealerships
   set plan  = 'scale',
       rents = true,
       sells = true
 where slug in ('marlowe-finch-supercars', 'eko-crown-motors');

-- ── What it looks like now ──────────────────────────────────────────────────
select d.slug,
       d.plan,
       d.is_demo,
       d.sells,
       d.rents,
       d.finance_enabled,
       d.accept_deposit,
       count(v.id) filter (where v.status = 'listed') as listed,
       case d.plan when 'free' then 5 when 'starter' then 25
                   when 'growth' then 150 else null end as cap
  from public.dealerships d
  left join public.vehicles v on v.dealership_id = d.id
 where d.is_demo
 group by d.id
 order by case d.plan when 'free' then 1 when 'starter' then 2
                      when 'growth' then 3 else 4 end;
