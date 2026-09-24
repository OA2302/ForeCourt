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
| `/dashboard` | A dealership's staff | Inventory, orders, rentals, words, branding, plan |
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

A dealership toggles `sells` / `rents` in **Storefront settings**; each vehicle
then carries its own `for_sale` / `for_rent` flags, and the two offers are
priced and governed separately. The same Cayman can sit on the forecourt at
£68,900 *and* go out at £295 a day with its own deposit, mileage cap and
minimum age — the vehicle form shows a panel per offer, and switching one off
hides its fields rather than leaving blanks to guess at.

**Rate cards.** A hire takes a daily rate, and optionally a weekly and monthly
one. [`rentalQuote`](src/lib/pricing.js) fills the longest tiers first, then
checks whether rounding the remainder up is cheaper for the customer — six days
at the daily rate usually loses to seven at the weekly one, and quoting the
higher number loses the booking. The saving is shown in the checkout.

**Finance.** Turn it on and set a representative APR, a minimum deposit and the
terms you offer. Listings gain a monthly figure, the detail view gains a
calculator with a deposit slider, and the representative example underneath is
the line a real dealer has to show. Buyers can attach a finance request to an
order, and it arrives in the dashboard with the deposit and term they picked.

**Photos.** Drag a folder of shots onto the vehicle form. They are shrunk to
1920px in the browser, uploaded to the `photos` bucket under the dealership's
own folder, and reordered by dragging — the first is the cover. Pasting a URL
still works, but it is the side door now.

---

## Making a storefront theirs

Everything above the cars is editable in **Storefront → Your words**: the
eyebrow (yes, "Used car sales" is a field), the headline, the opening
paragraph, three highlights, an about section, address and opening hours, and
the terms shown at checkout. Each falls back to a sensible default when blank.

A storefront also sets the browser tab, the favicon (their emoji or uploaded
logo) and the phone status-bar colour, and restores all three on the way out —
so `/d/verde-rentals` reads as Verde's own site, not a page on ours.

Prices are per-dealership: each one picks NGN, USD, GBP, EUR and five others in
settings, and every figure on the storefront, the dashboard and the order book
follows it. Forecourt bills its own plans in one currency, separately.

---

## Payments

Two decisions, made in two different places.

**The platform decides whether money is real.** One switch in the staff
console — Test mode or Live — and a tick list of which ways of getting paid a
dealership may choose from.

| Mode | What happens |
|---|---|
| **Test mode** (default) | The full flow runs — a real `payments` row, a real reference, a real settled status — with a simulated card step. No keys, no account. |
| **Live** | The same buttons redirect to a hosted checkout, and only the provider's webhook may settle a payment. |

**Each dealership decides where its own money lands**, on its Getting paid
page. The money is never held by the platform.

| Route | How it works |
|---|---|
| **Straight into their bank** | The platform's Paystack takes the payment into a subaccount and settles to their account, usually next working day. Naira storefronts only — it is the platform's own Paystack, which settles in one country's currency. Nothing for the dealer to sign up for. |
| **Their own Paystack / Flutterwave / Stripe** | They paste their secret key. (Stripe is only ever a dealership's own account; the platform itself bills through Paystack or Flutterwave.) It is checked with the provider, sealed with AES-GCM, and read back only at the moment a payment needs it — never shown again, not even to them. Money lands in their own account and shows in their own dashboard. |
| **Nothing set up** | The platform collects and pays out by hand. |

The route is decided **server-side on every checkout**, from what the
dealership has saved — never from anything the browser sends. An earlier
version trusted a subaccount code out of the request body, which is a stranger
choosing where the money goes.

Going live is deployment, not a rewrite:

```bash
supabase functions deploy payments --no-verify-jwt

# Optional, set once: the key that seals every pasted key in the vault.
# Without it the service-role key is used, so rotating that would lock them out.
supabase secrets set PAYMENT_KEYS_SECRET=$(openssl rand -hex 32)

# point the provider's webhook at <project>.functions.supabase.co/payments
# then add the platform's own key and flip the switch in /platform → Payments
```

The platform's own keys are pasted into the console, under Payments, the same
way a dealership pastes its own: checked with the provider, sealed in the same
vault, and never readable again — the page only ever learns the last four
characters. They can also be set as environment variables, which is what
existing deployments use:

```bash
supabase secrets set PAYSTACK_SECRET_KEY=sk_live_…
supabase secrets set FLUTTERWAVE_SECRET_KEY=FLWSECK-… FLUTTERWAVE_WEBHOOK_HASH=…
```

A key set in the console wins over the matching variable, so one can be
replaced without a redeploy; the variable stays as the fallback, and the
console says which of the two is actually doing the work rather than leaving
a configured deployment looking empty.

A dealership on its own keys points its provider at
`…/functions/v1/payments?dealer=<their id>`, which the Getting paid page shows
them with a Copy button.

Each provider proves a webhook differently, and each is handled on its own
terms. **Stripe** signs with a second secret issued when you register the
endpoint — `STRIPE_SECRET_KEY` authenticates *to* Stripe, `STRIPE_WEBHOOK_SECRET`
is what tells a genuine webhook from anyone who found the URL. **Paystack**
signs with its API key directly, so it needs nothing extra. **Flutterwave**
signs nothing at all: it echoes back whatever secret hash you typed into its
dashboard, so that is compared in fixed time, and an unset hash never matches.

Flutterwave also talks in whole naira where the other two talk in kobo and
cents; that converts at the boundary, so one comparison still decides whether
what was paid is what was owed.

**Forecourt's cut** is 0% by default — plans are the business. It can be set in
the console, and is taken by Paystack at the moment it splits the payment, so
only dealerships paid into their bank through the platform's own Paystack can
be charged one. A dealership on its own keys is paid directly by its provider
and is never charged.

### Bank transfers

Two kinds, for two sizes of payment.

**Pay with Transfer, confirmed by the provider.** At checkout a buyer picks
Card or Bank transfer. Transfer opens Paystack's (or Flutterwave's) own page
with a one-time account number; the buyer sends exactly the amount from their
banking app, and the provider confirms it through the same verified webhook a
card uses. Nothing to confirm by hand, nothing to fake. Paystack's limits are
the same as a card's, 100 to 10,000,000 per payment, in naira or cedis;
Flutterwave's start much lower, from around 200,000 to 500,000 naira until
raised. The `methods` action works out what a payment can use from the account
it would go into, never from the browser.

**Direct transfer to the dealership, confirmed by the dealership.** For what no
provider can carry: a ₦51,000,000 deposit on a ₦510,000,000 car. A dealership
adds its account on Getting paid, checked with the bank through the platform's
Paystack where it can be, so buyers see the name the bank gives back. A buyer
with an open order sees those details there, and only there, through
`transfer_details_for()`, with the order's reference to put in the narration
and a warning never to pay details given any other way. "I've sent it" is only
a note for the dealer: nothing a buyer does can mark anything paid. The dealer
checks their own bank, then chooses **Record a bank transfer** on the order;
`record_transfer()` turns it into a payment like any other, capped at what is
still owed, and the buyer gets a receipt. Every change to the account details
is emailed to the dealership, because changing them is how a stolen login would
steal money. Monnify reserved accounts and Paystack dedicated accounts were
considered and left for later: both need extra sign-up and KYC per dealer, and
the money would land in the platform's account rather than the dealer's.

### Plans that renew themselves

Paying for a plan by card offers "Renew automatically with this card". The
provider hands back a token (Paystack's `authorization_code`, Flutterwave's
card token); the payments function seals it in `plan_card_secrets`, which no
browser can read, and keeps the brand, last four and expiry in `plan_cards`
for the dealer to see. At **07:00 UTC** pg_cron posts to
`payments?sweep=<secret>` (the notify address with the function swapped), which
charges every plan due that day, confirms the amount with the provider, and
records each try in `plan_renewals`. A decline is tried again once a day for
**14 days**. The storefront stays up for **2 days** after the renewal date, then
pauses until something goes through; after 14 days the tries stop and platform
staff are emailed. Staff can run the same thing from the console with **Run
renewals now**. In test mode a card ending `0002` is declined, to see the failure
path; a test-mode card is never charged once payments are live.

**Moving between plans.** Up any time, with the unused share of the period
already paid for taken off the price, and the new period starting that day.
Down only once the paid time has stopped, by cancelling or by running out, and
only if the inventory fits the smaller plan. `start_payment()`,
`switch_to_free()` and the billing trigger all enforce it; Billing explains it
before anyone tries.

**Visitors.** Each storefront counts people, once per visitor per day, with the
dealership's own team and anything that calls itself a bot left out.
`record_visit()` tells visitors apart by a salted hash of their connection and
browser, thrown away after two days; only hourly counts are kept. The console
shows them per dealership, beside what share went on to order or book.

The client cannot fake a payment once that switch moves: `settle_payment()`
refuses outright when a real provider is configured, and only the edge function
holds the service-role key that bypasses it. A webhook is only acted on once
its signature checks out against that secret — the body is never trusted on
its shape alone, and even then the amount is re-confirmed against the
provider's own API rather than read out of the event. See
[`supabase/functions/payments`](supabase/functions/payments/index.ts).

**What a buyer writes, the database rewrites.** A buyer inserts their own order
or hire (RLS allows it, so checkout works), but nothing about money on it is
taken from them. `price_customer_order()` and `price_customer_booking()` set
the price from the car, the hire total from its rate card (`rental_quote()`,
the SQL twin of `rentalQuote()` in `src/lib/pricing.js`), the deposit, the
currency and the buyer's own email, and always start it pending and unpaid.
A dealer entering an order themselves is left alone. The same goes for plan
features: `keep_to_plan()` switches off deposits, hire and finance on plans
that lack them, whatever writes the row.

**Server-only functions stay server-only.** Supabase grants every new function
in `public` straight to `anon` and `authenticated`, so revoking from `PUBLIC`
is not enough on its own. Each security-definer function is revoked from all
three, then granted back only to whoever should call it, and
`verify-schema.sql` checks that the server-only ones are shut.

Dealerships choose what customers may do — enquire (always), pay a deposit, or
pay in full — and the customer picks from what is offered. Deposits are a
percentage or a flat amount, set per dealership.

**Refunds.** Every deposit is described to a customer as refundable, so there
is a real way to give one back: a **refund** link next to any paid order or
booking in the dealer dashboard, gated to the dealership that owns it (or
platform staff) and checked from the caller's own session, not from anything
the request claims. Test mode refunds instantly in Postgres; a live provider
goes through the edge function's `refund` action, which calls Paystack's
`/refund` or looks up the Stripe PaymentIntent behind the Checkout Session and
refunds that. Cancelling a paid order does **not** refund it by itself — the
dashboard stops you and asks, rather than leaving the money collected with no
record it is owed back.

---

## Shoppers have accounts

Buying or booking means being signed in. That is enforced in the database, not
just the UI: `orders_insert` now requires `customer_id = auth.uid()`, which also
closes a hole — the old policy accepted a row from anyone holding the anon key,
so a stranger could push junk orders into any active storefront.

**One Forecourt account, not one per dealership.** Supabase Auth has a single
user pool per project, so per-dealership logins would mean a project per tenant
or a hand-rolled password table. Neither is worth owning, and neither is needed:
row-level security already keeps a dealership to its own orders, so Northgate
never learns their buyer also rents in Lisbon. The sign-in renders inside the
storefront in that dealership's colours, so it still reads as theirs.

**Email and password**, the same as staff use — [`CustomerAuth`](src/customer/CustomerAuth.js)
is a small sign-in-or-create-account form that folds into the checkout as a
step, pops in a modal from the storefront nav, or stands alone on `/account`.
It shares `signUp()` / `signIn()` / `resetPassword()` with the dealer and
platform flows in [the backend facade](src/backend/index.js) — nothing
customer-specific in the account itself, only the `customer_profiles` and
`saved_vehicles` rows that go with it. A signup can still need email
confirmation, depending on the project's settings, and `CustomerAuth` handles
that the same way a dealer's own signup does, with a "check your inbox" screen.

The account lives at `/account`: your details, **Orders** (purchases only) and
**Rentals** (bookings only) kept as two separate sections rather than one
blended list, saved vehicles, and an **Account settings** panel to change your
password without a reset email — the same [`AccountSettings`](src/components/AccountSettings.js)
component also sits in a dealer's own dashboard under Settings → Account,
since it is really "change the password on this session", not a
customer-specific thing. Saving a car asks you to sign in first — a heart kept
in a browser belongs to nobody, and cannot follow you to your phone.

Demo mode keeps its own small password store in `localStorage` — not real
security, but demo mode already keeps everything in the clear, so it is no
different a promise than anything else there. The whole flow is testable with
no Supabase project at all.

**Deleting an account** is a genuine self-service button in Account settings,
not just a support request — removing `auth.users` needs the admin API, which
the client's own key cannot call, so it goes through a small
[`account`](supabase/functions/account/index.ts) edge function the same way a
refund goes through the payments one: authorised from the caller's own session
token, nothing the request claims. Scoped to customers on purpose — a dealer
or platform account is attached to a storefront other people may depend on,
and gets told to contact support instead of a button. Past orders are not
deleted; `customer_id` just goes back to null, so the dealer keeps their record
of the sale.

```bash
supabase functions deploy account --no-verify-jwt
```

---

## Availability is derived, never decremented

The original build decremented `stock` the moment an order row was written, so
an unpaid enquiry marked a car **Sold Out** and cancelling never gave it back —
nothing incremented the counter again. Counting was the mistake.

A vehicle is unavailable now because something is *holding* it:

| | A unit is held when |
|---|---|
| **Sale** | an order is confirmed or completed, or a deposit or full payment has landed |
| **Hire** | a live booking overlaps the dates asked for, or the dealer blocked them by hand |

Cancel the order and it is free again, with no second write to remember. The
sums live in three security-definer functions in [schema.sql](schema.sql) —
`dealership_availability`, `rental_conflicts` and `rental_blocked_days` — which
return **counts only**, because shoppers cannot read other people's orders and
should not be able to.

That also gives hire proper date logic: a car booked Tuesday to Friday is free
again on Saturday, two people cannot take the same week, and a dealer can block
dates for servicing from the vehicle form. Shoppers see **Reserved** rather than
Sold out when someone got there first — deals fall through, and that customer is
worth an enquiry.

---

## How a car actually gets sold

Nobody card-pays ₦385m on a website. A used-car sale runs on a small refundable
**holding deposit** that takes the car off the market for a day or two, then
finance or a bank transfer for the balance, settled in person — and finance is
the majority of sales, where the dealer is not the lender but the introducer. So
the storefront offers what a forecourt offers:

- **Enquire** — always available, changes nothing.
- **Book a test drive** — a time the buyer picks and the dealer confirms.
- **Reserve · ₦X** — the deposit, with how long it holds the car and whether it
  is refundable written on the button.
- **Apply for finance** — a decision in principle, not a charge.
- **Buy outright** — only where a dealer has deliberately switched it on.

Part exchange is asked for the way every dealer asks: a tick, a registration and
a mileage, attached to the enquiry.

Hire is different and does take money up front, so it keeps deposit and
pay-in-full, and shows the things renters actually ask about first — excess,
fuel policy, mileage allowance, minimum age and the free-cancellation window.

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

**Then set the redirect URLs**, or confirmation emails land nowhere. In
Supabase → Authentication → URL Configuration:

- **Site URL** — the deployed app, e.g. `https://fore-court.vercel.app`
- **Redirect URLs** — `https://fore-court.vercel.app/**` and
  `http://localhost:3000/**` (plus `https://fore-court-*-oa2302.vercel.app/**`
  if you want branch previews to sign in)

Dealer signup sends people to `/auth/callback`, which finishes the exchange,
creates the tenant and drops them in the dashboard. Without those entries
Supabase sends them to whatever Site URL says, which is how a confirmation link
ends up opening nothing.

### Email, and why you need your own SMTP

Supabase's built-in mailer is for development only. Two things follow from that,
and both bite in production:

- **It is rate limited to a handful of emails an hour** (Authentication → Rate
  Limits shows the exact number). With accounts required at checkout, that alone
  makes a live storefront unusable.
- **Templates cannot be edited until custom SMTP is configured.** The Emails page
  says so at the top. Until then you get Supabase's stock templates.

So set up SMTP — Resend, Brevo, Mailgun and SendGrid all have free tiers big
enough to start, and Supabase takes the host, port, user and password under
Authentication → Emails → SMTP Settings. This matters more than it might look:
every signup that needs confirming and every password reset is an email, and
the built-in mailer's rate limit is the kind of thing that only shows up once
real customers are signing up.

### Receipts — the emails Supabase does not send

Signup confirmations and password resets are Supabase Auth's job; a receipt
for an order, a payment, or a refund is not — without
[`supabase/functions/notify`](supabase/functions/notify/index.ts), placing an
order or having a deposit refunded produced nothing but an in-app toast, which
is not what anyone expects after paying for a car.

```bash
supabase functions deploy notify --no-verify-jwt
supabase secrets set RESEND_API_KEY=re_…
supabase secrets set SITE_URL=https://yourdomain.com     # so the emails can link back in
```

Uses Resend's plain HTTP API rather than SMTP — if you set up Resend for the
step above, this is the same account, one more key. Until `RESEND_API_KEY` is
set the function quietly does nothing rather than erroring, so a checkout is
never blocked by a receipt failing to send. Receipts are sent by the server the moment a
payment settles, however it was paid, and once only; a sweep catches any that
did not go:

| When | Customer gets | Dealer gets |
|---|---|---|
| An order or booking is placed | "We have your enquiry/request" | "New enquiry/booking request" |
| A payment settles | A receipt | "Payment received" |
| A refund is issued | "Refund issued" | — |

### The dealership's own emails, and the nightly sweep

A second set, about the dealership's account rather than one customer's order:
a **welcome** when they first reach their dashboard, a **receipt** when they pay
for a plan, a note when they **cancel**, and the three that matter most —
**renews in a week**, **ran out today**, **storefront is paused**. With a card on
the plan the ladder is **renews in a week** (and which card), **the renewal didn't
go through**, **paused, still trying**, and **we've stopped trying**, which also
goes to platform staff. A change to a dealership's transfer details is always
emailed to it, and a buyer saying they have sent a transfer is emailed to the
dealer with a reminder to check their bank first.

Those last three cannot come from the app. The dealership drifting toward a
lapse is exactly the one that has stopped opening its dashboard, so on day 24
there is no browser running and nothing fires. The database wakes up instead:

```bash
supabase functions deploy notify --no-verify-jwt
supabase secrets set NOTIFY_SWEEP_SECRET=$(openssl rand -hex 16)
```

Then, once, in the SQL editor — and this is the only place the secret lives,
which is why it is not in `schema.sql`:

```sql
select vault.create_secret(
  'https://<project-ref>.functions.supabase.co/notify?sweep=<that secret>',
  'forecourt_notify_url',
  'Where the nightly subscription-email sweep posts');
```

Supabase's Vault, rather than `alter database … set app.notify_url`, which is
the obvious answer and fails with a permission error: the SQL editor's role is
not allowed to set a database parameter. That setting is still read as a
fallback for anyone self-hosting with the rights to use it.

Turn on **pg_cron** and **pg_net** in Database → Extensions and re-run
`schema.sql`. It schedules the 07:00 UTC renewal run and the 08:00 UTC email
sweep, and says so; if either
extension is off or no address is stored it raises a notice and skips, so the
file stays safe to re-run either way.

[`scripts/verify-schema.sql`](scripts/verify-schema.sql) checks all of this
afterwards — every table, column and function, plus behavioural and security
checks — and is read-only.

`plan_emails_due()` is the whole of the job's thinking — it returns who has
crossed into a stage nobody has emailed them about. `sent_emails` is what makes
"nobody has" true: one row per dealership per kind per renewal date, so the
same reminder cannot go out three nights running, and moving a renewal date
legitimately earns a fresh one.

Every email is built from a fresh read of the order/dealership in the
database, never from anything the request claims — the same caution as the
payments function's webhook handling.

### The storefront assistant (Scale plan)

A chat button on Scale storefronts, answering from that dealership's own
listings, terms and — for a signed-in customer — their own orders with them.
Every message is a call to **Groq** on Forecourt's own key, so it is metered
and ships switched off.

```bash
supabase functions deploy assistant --no-verify-jwt
supabase secrets set GROQ_API_KEY=…
```

Then **Platform console → Storefront assistant → Switch it on.** Leave it off
while payments are in test mode: there, anyone can "pay" for Scale without
paying, which would hand them a bill you pay.

**Groq's free tier has limits** — requests and tokens per minute and per day,
for the whole account (the Limits page in the Groq console shows yours). Past
them Groq refuses, and the assistant tells the visitor to call or email the
dealership instead. Keep `ASSISTANT_PLATFORM_DAY` inside your daily allowance.

If it answers with "I couldn't get an answer just now", the function's logs
say why in Groq's own words — an invalid key, a model it doesn't have, or a
limit reached.

Optional secrets, all with sensible defaults:

| Secret | Default | What it is |
|---|---|---|
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | The model. A secret rather than code, so a retired model is a one-line fix. If the one set doesn't exist, the function picks one Groq lists and logs which, so it can be pinned. |
| `ASSISTANT_VISITOR_HOUR` | 30 | Messages one visitor can send one storefront per hour. The storefront's own staff and platform admins aren't held to this |
| `ASSISTANT_VISITOR_DAY` | 100 | …and per day |
| `ASSISTANT_DEALER_DAY` | 400 | Messages one storefront can take per day, across all its visitors |
| `ASSISTANT_PLATFORM_DAY` | 5000 | The ceiling for the whole platform per day — your worst-case bill |

On a paid Groq plan the daily caps are the cost ceiling: multiply
`ASSISTANT_PLATFORM_DAY` by the price of one message (a few thousand tokens in,
~250 out, at Groq's rate for your model) and that is the most a day can cost.
For a hard stop that holds even if the code is wrong, also set a spending limit
in the Groq console.

What it will not do: take payment, book, change an order, quote anything not
in the listing, or see anyone else's orders — its prompt only ever contains
that storefront's public listing plus the signed-in caller's own rows, read
with their own session so row-level security still applies. No conversation is
stored; feedback reaches the dealer's **Feedback** tab only when the customer
presses Send on it.

### Subscriptions, and what happens when one lapses

A plan runs 31 days. `plan_renews_at` is written by `apply_payment()` and is
the only source of truth — there is no scheduled job, and nothing to drift out
of step, because the state is derived from the date every time it is read.

| When | What the dealer sees | What customers see |
|---|---|---|
| 7 days out | Amber bar across the dashboard with the date and the amount | Nothing |
| The date passes | Red bar: renew today or the storefront goes dark tomorrow | Nothing |
| 1 day later | Red bar: your storefront is offline | A short "not taking enquiries right now" page |

The last row is enforced by RLS, not by the browser: `plan_lapsed()` gates the
vehicles read policy and the order and booking insert policies, so a lapsed
dealership serves no listings and accepts no orders whatever the client
believes. `planState()` in `src/lib/subscription.js` says the same thing for
the warnings, and the two have to change together.

**Nothing is ever deleted.** The dashboard stays fully open, the inventory and
orders stay exactly as they were, and renewing puts the storefront back at
once. Only platform staff delete a dealership, by hand.

**Renewing by hand opens four days before the end.** Until then the plan
already running is just "Current plan" in Billing, and `start_payment()`
refuses to take money for it, so nobody stacks month on month without meaning
to. From four days out, or once it has run out, it is a Renew button, and the
new period starts when the old one ends. The renewal job charges on the day
itself, inside the window.

**There is no free month.** Signing up on a paid plan creates the dealership
with `plan_status = 'unpaid'`: the storefront is closed, exactly like a paused
one, until the first payment, which starts the 31 days. The dealer can move to
Free instead at any point and open straight away. Staff setting a plan from the
console open it too, and the console says first that a paid plan set that way
is a gift with no renewal date. Free plans, and seeded or staff-granted ones
with no renewal date, never lapse.

**Cancelling** is the dealer's own version of the same thing: the storefront
goes dark, the dashboard and everything behind it stays. Paying again brings it
back; while the time already paid for is still running they can switch back on
for nothing. It is limited to **once every 30 days**, because without that it
is a free pause button — cancel on the 2nd, resume for the weekend a buyer
turns up, cancel again on the 5th.

`plan_lapsed()` counts `cancelled` the same as `lapsed`, and so does
`planState()`. Those two saying different things is a real bug and was one
here: the database hid the listings while the browser carried on drawing the
storefront.

### What the plans cost

Prices are **not in the code**. They were in `seed.js` *and* in `plan_price()`,
so changing one was a deploy and forgetting the other was a way to sell Scale
for the price of Starter. They live in `platform_settings.plan_prices`, with
the currency and the size of the yearly discount, editable in the console under
Payments. `seed.js` keeps only what each plan *includes* — a product decision,
not a number.

A year costs `yearly_months` months rather than twelve — 11 by default, so one
month free. `start_payment()` and `apply_payment()` both price the term
themselves rather than trusting the browser, and a yearly payment adds 365 days
instead of 31.

**The amount set is the amount charged.** A plan at 20 takes 20, which is how
you test with something small; note that providers enforce their own minimum
per transaction. Changing the currency converts nothing — 49 dollars becomes 49
naira — so the console says that in a confirmation before it saves, not after.

### Plans are enforced by the database, not just the UI

A dealer can only move to a *cheaper* plan themselves. `guard_dealership_billing`
(a trigger on `dealerships`) refuses any client-side upgrade, and any direct
change to `status`, `plan_status`, `plan_renews_at` or `plan_reference`; an
upgrade has to arrive through `apply_payment`, which `start_payment` only
opens for the plan's full price in USD. Plan prices live in two places that
must agree: `PLANS` in `src/backend/seed.js` and `plan_price()` in `schema.sql`.

One deployment note: [`vercel.json`](vercel.json) rewrites every path to
`index.html`. This app does its own routing, so without that rewrite anything
but `/` — a storefront link, `/auth/callback`, `/pay/return` — 404s on a hard
refresh.

Both adapters expose the same functions with the same shapes, so no screen
changes.

### Teaching the assistant, and hearing what it couldn't answer

The assistant knows the inventory and the storefront settings, and nothing
else. A dealership writes the rest — part exchange, parking, warranty, whatever
customers actually ask — on its own **The assistant** page, in its own words.
Those notes ride in a `<house_notes>` block on every message and outrank the
model's general knowledge. They are capped at 30, because every note is on
every message and that is a real bill.

Deliberately notes, not an editable system prompt. Facts are one thing; a
tenant writing instructions is an invitation to talk the assistant out of its
own rules, and those rules are what stop it quoting a price nobody listed.

When it does have to turn a fair question away it ends its reply with a marker
the function records in `assistant_gaps`, deduplicated and counted. The same
page lists them, most-asked first — the only honest answer to "what should I
write about next", since every line is something a real visitor wanted.
`record_assistant_gap()` is service-role only: nothing from a browser should
be able to plant a question a dealer then answers in good faith.

### Renaming the platform, and the legal pages

Everything user-facing says `brand()` rather than a hardcoded name, so the
platform can be called something else from the console. The name is read
synchronously from a copy in the browser — it appears in titles and headings
that render before any request returns — and re-renders only if the fetched
value actually differs. Renaming asks for the new name to be typed a second
time.

The Terms and Privacy pages live as plain text in
[`src/marketing/legalText.js`](src/marketing/legalText.js) and are editable
from the console, which loads the shipped wording into the editor rather than
a blank box. An empty override means "use what ships", so there is no way to
end up with a blank privacy policy. The renderer understands headings, bullets
and bold and nothing else.

The wording is Nigeria-first — the NDPA as the backbone, GDPR-aware for
dealerships trading in the UK and EU — and every `[bracketed]` placeholder is
listed back in the console until it is filled in. It is a serious first draft,
not legal advice.

One thing renaming does **not** reach: the `<title>`, description and noscript
line in `public/index.html`, which are served before any JavaScript runs, so a
search engine reads them as written. Edit those by hand.

### Seeding real content into production

[`scripts/seed-production.mjs`](scripts/seed-production.mjs) writes three real
dealerships straight to your live Supabase project — real accounts, real
storefront copy, real vehicles with real photos — the same path an actual
dealer signing up would take (`create_dealership()`, the `photos` bucket),
nothing shortcut through a service-role key. The car names, years, body types
and reference prices come from CrownAuto's own `CarsData.js`; the photos are
the same 50 files already sitting in `src/images/`.

```bash
node --env-file=.env scripts/seed-production.mjs
```

Needs **Confirm email: off** (Authentication → Sign In / Providers → Email) —
otherwise `signUp()` returns no session and each dealership is skipped with a
clear warning rather than a silent half-write. Prints the three dealer
accounts' email/password and storefront URLs when it finishes; re-running
signs into an already-created account instead of failing, but does not
de-duplicate vehicles, so delete a tenant from the platform console first if
you want a clean re-seed.

### Full showrooms

[`scripts/showrooms/`](scripts/showrooms/) fills five demo showrooms with around
ninety more cars — for sale and for hire, priced in dollars (Vertex, Miami),
pounds (Skyline and Marlowe & Finch, London) and naira (Marina and Eko Crown,
Lagos) — and opens the two that don't exist yet.

- `inventory.mjs` — the showrooms' settings and every car: real specs, local
  prices, hire terms and copy. `REVIEWED` holds what changed once the photos
  were looked at (the colour each car really is); `PHOTO_PICKS` which photos
  show the same car.
- `photos.mjs` — finds freely licensed photos of each exact model on
  Wikimedia Commons and writes `photos.json` with each photographer's name and
  licence. A listing only ever shows one physical car. Entries marked
  `locked` were checked by eye and are kept on re-runs.
- `seed.mjs` — signs in as each showroom's own account (the same password as
  `seed-production.mjs`), saves the settings, uploads the photos to that
  showroom's storage and adds the cars. Every listing credits its photographer
  at the end of its description, as the licences ask.

```bash
node --env-file=.env scripts/showrooms/seed.mjs            # all five
node --env-file=.env scripts/showrooms/seed.mjs --only=eko # just one
```

Safe to re-run: a car already on a showroom is skipped, photos upload to fixed
paths, and a car whose photos didn't all upload waits for the next run rather
than going up without them. The new showrooms need **Confirm email: off** for
their first sign-up, like `seed-production.mjs`.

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
| `customer` | none at all | Their own orders, bookings and saved cars |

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

**Every administrative action is logged** — appointing or removing an admin,
suspending a tenant, moving its plan — visible at **/platform → Audit log**.
Suspending and plan changes are caught by a database trigger on `dealerships`
rather than a call each admin action has to remember to make, so it is logged
however the change happened; it only fires when staff act on a dealership that
is not their own, so a dealer moving their own plan through Billing is not
flagged as an administrative action. `audit_log` has no client-side insert
policy at all — only `log_action()`, called from inside these functions, can
write to it.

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
  components/   icons, toasts, modals, uploader, payment sheet, availability pill
  lib/          tiny history router, money, rate-card and finance maths, image prep
  marketing/    the public Forecourt site + signup
  storefront/   a tenant's public storefront
  dashboard/    a tenant's admin: inventory, orders, rentals, branding, plan
  platform/     Forecourt's own staff console
  styles/       design tokens + one stylesheet per surface
supabase/
  functions/    the payments edge function (checkout, verify, webhook)
```

## Design notes

Light, warm-neutral palette (`#f8f8f6` ground rather than pure white) with soft,
low elevation — light UI should not float. Everything is driven by tokens in
[`tokens.css`](src/styles/tokens.css), which is what makes per-tenant theming a
four-line hook rather than a rewrite. Status colours are darkened from their
usual values so they hold contrast against light surfaces.
