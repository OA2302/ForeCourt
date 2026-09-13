# Forecourt

A multi-tenant platform for car dealerships. Each dealership gets its own
branded storefront to **sell** vehicles, **rent** them, or both — with the
inventory, orders and bookings handled behind it.

Built on the same shape as CrownAuto (Create React App + Supabase), rebuilt as
a SaaS: one codebase, many dealerships.

```
npm install
npm start        # http://localhost:3000
```

It runs immediately on demo data — no Supabase account needed.

---

## The three surfaces

| Route | Who it is for | What it does |
|---|---|---|
| `/` | Prospective dealerships | Marketing site, pricing, signup |
| `/d/:slug` | Car buyers and renters | A dealership's public storefront |
| `/dashboard` | A dealership's staff | Inventory, orders, rentals, branding, plan |
| `/platform` | Forecourt staff | Every tenant, their plan, MRR, suspend/remove, and the admin list |

**Try it:** from the home page, *Sign in* → pick a demo dealership → you land in
their dashboard. Or *Start free* to create your own storefront in two steps and
watch it appear at its own URL.

The three demo tenants each exercise a different business model:

- **Northgate Motors** (`/d/northgate-motors`) — sales only
- **Verde Rentals** (`/d/verde-rentals`) — rentals only
- **Apex Performance** (`/d/apex-performance`) — both, so the storefront shows a Buy/Rent switch

---

## How multi-tenancy works

**Data.** Every row in `vehicles`, `orders` and `bookings` carries a
`dealership_id`. Nothing is queried without it.

**Branding.** A dealership stores an accent colour and a mark.
[`useBrand`](src/storefront/useBrand.js) writes that colour into the CSS custom
properties the entire stylesheet already reads (`--accent`, and the tints
derived from it), so one stylesheet serves every tenant and each storefront
looks like its own site. Text colour on the accent is chosen by luminance, so a
pale brand colour still gets readable buttons.

**Isolation.** With Supabase configured, [`schema.sql`](schema.sql) enforces it
in the database with row-level security: a `memberships` row ties a user to one
dealership, and every policy checks it. Shoppers can read active storefronts and
place orders; they cannot read anyone's order book.

---

## Sell, rent, or both

A dealership toggles `sells` / `rents` in **Storefront settings**. That single
choice drives:

- which price field the vehicle form asks for (sale price, daily rate, or both)
- whether the storefront shows a Buy/Rent switch
- whether the customer flow asks for dates
- which sections appear in the dashboard sidebar

A vehicle with only a `price` never shows up in the rent view, and one with only
a `dailyRate` never shows in the buy view — which is what you want for a lot
that sells some cars and rents others.

---

## Stock is private

Carried over from CrownAuto and made a first-class rule: **customers never see
the unit count.** They see a status pill —

| Dealer sets | Shopper sees (sale) | Shopper sees (rental) |
|---|---|---|
| stock ≥ 1 | 🟢 Available | 🟢 Available |
| stock ≥ 1 + *high demand* | 🟠 Selling fast *(pulsing)* | 🟠 Books up fast |
| stock 0 | 🔴 Sold out | ⚪ Fully booked |

"High demand" is a per-vehicle flag the dealer sets — in the vehicle form, or
with the ⚡ button on the inventory card. The exact number stays in the
dashboard, where the stepper shows and edits it.

---

## Backends

The app talks to one facade, [`src/backend/index.js`](src/backend/index.js),
which picks an implementation at import time:

- **Demo** (default) — [`demo.js`](src/backend/demo.js), localStorage-backed.
  Your edits survive a refresh. "Reset" in the top bar restores the seed.
- **Supabase** — [`supabaseAdapter.js`](src/backend/supabaseAdapter.js), used
  automatically once the env vars are present.

To go live:

```bash
# 1. Run schema.sql in the Supabase SQL editor (it is idempotent — safe to re-run)
# 2. Create .env in the project root — .env.example is NOT read by CRA:
REACT_APP_SUPABASE_URL=https://yourproject.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key
# 3. Restart `npm start` — env vars are read at build time
```

Both adapters expose the same functions with the same shapes, so no screen
changes.

---

## Accounts and roles

Signing up creates a Supabase auth user **and** the tenant, in that order —
row-level security refuses a dealership row with no signed-in user behind it.
The tenant and the `memberships` row that grants access to it are written
together by `create_dealership()` in Postgres, so a half-made account cannot
exist. If your project confirms emails before issuing a session, the storefront
details ride along in the user's metadata and `claim_membership()` turns them
into a real tenant at first sign-in.

| Role | Membership row | Sees |
|---|---|---|
| `dealer` | `dealership_id` set | Their own storefront, inventory, orders |
| `platform` | `dealership_id` null | Every tenant, and the inside of any of them |

**Appoint the first platform admin** — create the account (sign up in the app,
or Supabase → Authentication → Users → Add user), then in the SQL editor:

```sql
select public.grant_platform_admin('you@example.com');
```

That call trusts the SQL editor because it connects as `postgres`. If your
editor runs as something else and it refuses you, write the row directly:

```sql
insert into public.memberships (user_id, dealership_id, role)
select id, null, 'platform' from auth.users where email = 'you@example.com'
on conflict (user_id) do update set role = 'platform', dealership_id = null;
```

After that, admins add each other from **/platform → Platform staff**. Granting
an address that has no account yet is held as an invite and applies the moment
they sign up. From the console, *Open* on any tenant puts an admin inside that
dealership's own dashboard — inventory, orders, settings and all — with a
banner saying whose data they are in.

Nobody can hand themselves the role from the browser: `memberships` has no
client-side insert policy, and every grant goes through a security-definer
function that checks the caller is already staff.

---

## Branding: emoji or a real logo

`dealerships.logo` holds either an emoji or a URL. **Storefront → Branding**
takes an upload (PNG, JPG, WEBP or SVG); it is shrunk to 512px in the browser
by [`lib/image.js`](src/lib/image.js), stored in the public `brand` bucket under
`<dealership_id>/…`, and every place a mark appears renders
[`<Mark>`](src/components/Mark.js), which picks image or emoji for itself.

Storage policies mirror the table policies — a dealership can only write files
in its own folder. If the SQL editor refuses to create policies on
`storage.objects` (it needs owner rights on that table), add the same four
rules through Storage → Policies in the dashboard instead.

---

## Layout

```
src/
  backend/      demo store, Supabase adapter, and the facade that picks one
  components/   icons, toasts, modals, the availability pill
  lib/          tiny history router, formatting helpers
  marketing/    the public Forecourt site + signup
  storefront/   a tenant's public storefront
  dashboard/    a tenant's admin: inventory, orders, rentals, branding, plan
  platform/     Forecourt's own staff console
  styles/       design tokens + one stylesheet per surface
```

## Design notes

Light, warm-neutral palette (`#f8f8f6` ground rather than pure white) with soft,
low elevation — light UI should not float. Everything is driven by tokens in
[`tokens.css`](src/styles/tokens.css), which is what makes per-tenant theming a
four-line hook rather than a rewrite. Status colours are darkened from their
usual values so they hold contrast against light surfaces.
