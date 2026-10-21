# Launch checklist

Everything to check before Forecourt takes a real dealership. Work top to
bottom and tick as you go. Sections 3 and 4 need no real money: section 3
runs in test mode, section 4 on Paystack's test keys. Real money only comes
in at section 6.

Anything that depends on a date (renewals, grace, pauses, emails) can be
tested today by moving the date. The SQL for that is at the bottom, under
**Moving time**.

Use your own email addresses for every test account, so you can see each
email arrive. Gmail lets you make as many as you like: `you+growth@gmail.com`,
`you+buyer@gmail.com`, and so on all land in your inbox.

---

## 1. Put the latest version up

- [ ] Vercel shows the latest commit as **Ready**, and https://fore-court.vercel.app loads it.
- [ ] **Database → Extensions:** `pg_cron` and `pg_net` are on.
- [ ] **SQL editor:** paste all of `schema.sql` and run it. It should finish with
      *Nightly subscription emails scheduled for 08:00 UTC* and *Daily plan
      renewals scheduled for 07:00 UTC*. If it says no sweep address is
      stored, do the Vault step below first, then run it again.
- [ ] **SQL editor:** run `scripts/verify-schema.sql`. Every row should say `OK`.
      Three rows are the security checks from the review on 24 Sep:
      *server-only functions cannot be called from a browser*, *orders and
      hires are priced by the database*, and *a plan's features follow the
      plan*. If any of them is not OK, stop and run `schema.sql` again.
- [ ] **Edge functions:** redeploy `payments`, `notify`, `assistant` and
      `account` from the files in `supabase/functions/`. For each one,
      **Enforce JWT verification** is off.
- [ ] **SQL editor:** run `scripts/demo-showrooms.sql` again. It puts your WhatsApp
      number on the five demo showrooms, so their WhatsApp links reach you.
- [ ] Two cron jobs exist: `select jobname, schedule from cron.job;` shows
      `forecourt-plan-renewals` at `0 7 * * *` and `forecourt-plan-emails` at `0 8 * * *`.

### Secrets (Edge Functions → Secrets)

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are there on their own. Add:

| Secret | What it is |
| --- | --- |
| `RESEND_API_KEY` | From Resend. Sends every email except sign-in ones. |
| `NOTIFY_FROM_EMAIL` | An address on a domain you verified in Resend, e.g. `Forecourt <hello@yourdomain.com>`. |
| `SITE_URL` | `https://fore-court.vercel.app`, or your own domain once you have one. Emails link back to it, and a finished checkout may only send people back to this address (or, on your own domain, its subdomains), so change it the same day you move domains. **Required:** without it live checkout refuses to start. |
| `NOTIFY_SWEEP_SECRET` | A **new** random string. Not the one pasted in chat earlier. |
| `PAYMENT_KEYS_SECRET` | A long random string. Set it **before** pasting any payment key, and never change it: changing it locks every saved key. **Required:** without it no key can be saved. Keys saved before it was set still work, and move onto it when saved again. |
| `PAYMENTS_TEST_KEYS` | **Never on the real site.** Only on a staging copy, set to `allow`, so test keys can take pretend payments. Without it, a test key (`sk_test_`, `FLWSECK_TEST`) is refused for saving, checkout, confirming and webhooks. |
| `GROQ_API_KEY` | For the chat assistant on Scale storefronts. |
| `PAYSTACK_SECRET_KEY` | Optional. You can paste it in the console instead (section 4). |
| `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH` | Only if you offer Flutterwave. |

- [ ] **Vault**, once, in the SQL editor, with your new sweep secret:

  ```sql
  delete from vault.secrets where name = 'forecourt_notify_url';
  select vault.create_secret(
    'https://mrwhzlighxrnyokdzsua.functions.supabase.co/notify?sweep=YOUR-NEW-SECRET',
    'forecourt_notify_url',
    'Where the nightly subscription-email sweep posts');
  ```

  Then run `schema.sql` again so the two cron jobs pick it up.

## 2. Sign-in emails (Supabase Auth)

- [ ] **Authentication → URL Configuration:** Site URL is the live site;
      Redirect URLs include `https://fore-court.vercel.app/**`.
- [ ] **Custom SMTP is set** (Authentication → Emails → SMTP Settings), so
      sign-in emails come from your domain and are not limited to a few an hour.
      Do this before or together with the next step, or new dealers may never
      get their confirmation email.
- [ ] **Confirm email is on.** Authentication → **Sign In / Providers** (just
      **Providers** in older layouts) → **Email** → turn on **Confirm email** →
      **Save**. Direct link:
      https://supabase.com/dashboard/project/mrwhzlighxrnyokdzsua/auth/providers
      (if the page looks different, search the dashboard for "Confirm email").
      The showroom seed script needs it off while it runs; if you ever run it
      again, turn it back on straight after.
- [ ] Sign up with a new address: the confirmation email arrives in the inbox
      (not spam), and its link opens the live site signed in.
- [ ] Forgot password: the email arrives and the link works.

## 3. A full run in test mode

The console's **Payments** section is on **Test mode**. Card payments are
simulated, the CVC must be `999`, and a card ending `0002` is always declined
when a renewal tries it.

### 3a. Signing up

- [ ] Sign up on **Free**. The storefront is live straight away, and the welcome email says *Your storefront is live*.
- [ ] On Free, the signup form's *I rent vehicles* is greyed out and says hire comes with Growth and Scale.
- [ ] Sign up on **Growth**. You land on Plan & billing, with an amber
      banner: *Your storefront is closed until your Growth plan is paid for*.
- [ ] Open that storefront in a private window, as a visitor: it says it isn't open right now. It is not in the landing page's dealer list.
- [ ] The welcome email says *Your dealership is set up* and that it opens once paid. Nothing mentions a free month.
- [ ] There is no Cancel section while the plan is unpaid.
- [ ] **Move to Free** from there: the storefront opens at once.
- [ ] Sign up on Growth again and **Pay for Growth**: the success screen says
      *You are on Growth*, the storefront opens, and a receipt email arrives.

### 3b. The Renew button (the 4-day rule)

- [ ] Straight after paying, the Growth card says **Current plan** in grey,
      with *Renewing opens on …* (four days before the end date) under it.
- [ ] Move the plan to **3 days left** (Moving time). Reload Billing: the
      button is now **Renew · price** and the banner says **Renew now**.
- [ ] Pay. The screen says *Your Growth plan is renewed*, about 34 days are
      left, and the button is back to grey **Current plan**.
- [ ] Move it to **6 days left** with no card on the plan: the banner says you
      can renew from a date, the button stays grey, and the week-ahead email
      (run the email sweep) gives the same date.
- [ ] Let it **run out** (Moving time): Renew is open again.

### 3c. Renewing automatically

- [ ] Pay with **Renew automatically with this card** ticked. Billing shows
      *Renews automatically* and the card's last four digits.
- [ ] Move it to **1 hour before renewal**, then in the console press **Run
      renewals now**. It says paid, the receipt says it renewed itself, and
      the end date moves on 31 days.
- [ ] Move to **3 days left** so paying is open, then pay with the card
      `4000 0000 0000 0002`, ticked to renew. (It pays by hand; only renewals decline it.)
- [ ] Move to **1 hour before renewal** and run renewals: it is declined. The
      *didn't go through* email arrives, Billing shows a red note with the
      bank's reason, and the storefront is still up.
- [ ] Move on **3 days** with the *after a declined renewal* snippet (not the
      plain date change, which would lose the declined try). Run renewals and
      the email sweep. The storefront is paused, and the *paused, still trying* email arrives.
- [ ] Move on **12 more days** the same way (15 in all), and run renewals and
      the email sweep. Nothing is tried, the dealer gets *we've stopped
      trying*, and platform staff get an email too.
- [ ] Pay by hand with `4242 4242 4242 4242`, ticked to renew: the storefront
      comes back at once, and Billing shows the **new** card's last four.
- [ ] **Remove** the card: it asks first, and nothing is charged after that.

### 3d. Upgrading and moving down

- [ ] On a paid Starter, halfway through the month, **Upgrade to Growth**. The
      amount taken off is shown before paying, the charge matches the button,
      and the new month starts today.
- [ ] On a paid Growth, Starter says **Cancel your plan first**.
- [ ] **Cancel**: it asks first and says what happens. The storefront hides and the cancel email arrives.
- [ ] **Put my storefront back** is free while paid time is left.
- [ ] Cancelling a second time within 30 days is refused.
- [ ] After cancelling, a smaller plan with fewer listings than your cars is
      blocked, and says how many to remove. Remove them and it is allowed.
- [ ] **Yearly**: the price is the months you set in the console, and it runs 365 days.

### 3e. Buying and hiring (as a customer, on another email)

- [ ] Send an enquiry. The dealer gets it.
- [ ] Reserve with a deposit, buy in full, apply for finance, book a hire with
      dates, book a test drive. A hire over dates already taken is refused.
- [ ] A CVC other than `999` is refused in test mode.
- [ ] After each payment a **success screen** stays up (not only a toast), with
      the amount and a reference. A receipt email arrives.
- [ ] The order shows in the dealer's dashboard and in the buyer's **Account → Orders**.
- [ ] Pay the balance from the account page.
- [ ] The dealer refunds a card payment. The buyer gets the refund email, and the order updates.
- [ ] Live: pay by card, and the page you come back to shows **Payment received**
      with the amount, the car, the dealership, the date and a reference you
      can copy and print. Pay by transfer and it waits, then updates by itself.
- [ ] With the order paid, try to pay it again from another tab. It says it is
      already paid instead of charging twice.
- [ ] A dealer cannot refund their own plan payment (only orders and hires).

### 3f. Bank transfers

- [ ] Dealer: **Getting paid → bank transfer details**. The bank check fills in
      the account name, and the dealership gets a *details changed* email.
- [ ] Buyer, on an open order: sees the bank, account number, name, the
      reference to put in the narration, and the warning about fake details.
- [ ] Buyer presses **I've sent it**: the dealer gets an email, the order says
      the buyer says they paid, and **nothing is marked paid**.
- [ ] Dealer: **Record a bank transfer** with the amount. The buyer gets a
      receipt. Recording more than is owed is refused.
- [ ] Refunding a transfer is refused in the app (the dealer refunds it from their own bank).
- [ ] Log in as a different buyer and open the first buyer's order link: nothing shows.

### 3g. Dealer dashboard

- [ ] Add a car with photos (and a video on Growth or Scale), edit it, mark it sold, delete it.
- [ ] Listing caps: Free 5, Starter 25, Growth 150. Cars over the cap stay in the dashboard but don't show on the storefront.
- [ ] Storefront settings (logo, colours, hours, phone, social links) show on the storefront.
- [ ] Change an order's or booking's status; the customer sees it on their account.

### 3h. Platform console

- [ ] **Accounts** lists everyone who has signed up: dealer or customer, their
      dealership, or where a customer signed up and which dealerships they used.
- [ ] Open a storefront in a private window. Its **Visitors** count goes up by one, once a day; your own visits don't count.
- [ ] Change the plan of an unpaid dealership. It asks first, and says the plan is given free with no renewal date.
- [ ] Suspend and reactivate a dealership. Delete one (it asks first).
- [ ] **Renewals** lists every try; **Run renewals now** works.
- [ ] The audit log shows the plan and status changes you just made.
- [ ] Change a plan's price: the landing page and Billing show the new price.
- [ ] On a Scale storefront, ask the assistant about a car. It answers (needs `GROQ_API_KEY`).
- [ ] Joke with it ("which car gets me the most baddies 😂"). It plays along and
      names cars, including one a step up, with photo cards. Ask "so only SUVs?"
      on Eko Crown: it says no and names a saloon.
- [ ] Ask why you can't negotiate. It never says "fixed price", and points to
      the link under the car by its real words ("Ask about this car").
- [ ] Signed in, chat, then open the same storefront on another device: the chat
      is there. On another storefront it isn't. **New conversation** clears it
      on both. Sign out: the chat leaves the screen.
- [ ] `scripts/verify-schema.sql` says OK for `assistant_chats` and for
      "a customer's saved assistant chat is readable only by the server".

- [ ] Car cards show the make's logo top right of the photo (a Toyota, a
      Mercedes, a Lamborghini). A make with no logo, such as Innoson, shows
      none and nothing breaks.

- [ ] The sidebar jumps to each section and lights the one you're reading. On
      a phone it opens from the menu button.
- [ ] **Staff**: you're marked **Owner**, with no remove button. A second
      admin you add can't remove you either.
- [ ] Still in test mode, buy something: **Real money received** stays the
      same, and the tenant row shows it as "+ … test". Demo showrooms are
      labelled and left out of the top figures.
- [ ] As a customer, **Close this account**. You're signed out and can't sign
      back in; **Accounts** shows them as Closed. They're deleted for good 90
      days later by the daily sweep.
- [ ] Pay for a car in full: the receipt page says "Congratulations, the … is
      yours", with the dealership's own message under it if they wrote one.

### 3i. WhatsApp on every car

- [ ] On your phone, open a demo showroom and tap **Ask about this car** under
      a car. WhatsApp opens on your number with the message typed: hello, the
      car, its price, "what's your last price?", and a link to the car. On a
      car for hire it asks "When is it available?" instead.
- [ ] A photo of the car shows in the chat once WhatsApp loads the link.
      (If you press send straight away, the link still works without it.)
- [ ] Tapping that link opens the storefront on that car.
- [ ] Settings, **The link says**: pick **Chat on WhatsApp**, save, and every
      car's link says that instead.
- [ ] The dashboard's **WhatsApp taps** goes up by one a few minutes later. It
      doesn't count you while you're signed in as that dealership, so test from a
      private window or another phone.
- [ ] Settings, WhatsApp number: type `0813…` and it says chats open on +234…;
      type something wrong and it says so. **Test it** opens the chat.
- [ ] Switch off "Show a WhatsApp link on every car": the link disappears.
- [ ] Open a car on your phone and scroll: the photo moves away, **Details /
      Ways to buy** stops at the top, the car's name stacks under it, and the
      WhatsApp line and buttons stay at the bottom the whole time.
- [ ] Open a car and tap a photo: it opens bigger. Swipe through them, and tap
      the dark around the photo or the cross to close.
- [ ] Open a car and tap the share button beside the heart. On a phone your share
      menu opens; on a laptop it says the link is copied.
- [ ] On your phone, add photos to a car: **Choose photos** opens your gallery,
      and a few photos straight from the camera upload.
- [ ] Mileage shows in **km** on naira storefronts. Checkout says **I have a car
      to swap** and asks for the **plate number**.
- [ ] A photo smaller than 1000px is refused with a message. On Free, a ninth
      photo on one car is refused.
- [ ] Video: only a YouTube or Vimeo link box shows, until you switch **Video
      uploads** on in the console.
- [ ] Paste a car link into https://www.opengraph.xyz : it shows the car's
      name, price and photo.

## 4. Paystack test keys (real checkout, no real money)

- [ ] In Paystack, in **Test** mode, copy the `sk_test_…` key. Paste it in the
      console → **Payments** → Paystack. After saving and reloading, only the last four characters show.
- [ ] Paystack → Settings → **API Keys & Webhooks**, the *test* webhook URL:
      `https://mrwhzlighxrnyokdzsua.supabase.co/functions/v1/payments`
- [ ] Paystack → Settings → **Preferences**: Card and Bank Transfer are both on.
- [ ] Switch the console from Test mode to **Paystack**. It asks first.
- [ ] Pay for a plan by card, with renewing ticked, using a test card from
      https://paystack.com/docs/payments/test-payments. It only shows paid
      once the webhook arrives. The receipt comes.
- [ ] Pay by bank transfer through Paystack's page, if its test mode offers it. It settles the same way.
- [ ] Close the Paystack page halfway through. The payment stays pending and
      nothing is switched on. Trying again works.
- [ ] Auto-renew on the real token: move to 1 hour before renewal and run
      renewals. The charge shows in Paystack's test dashboard, for the right amount.
- [ ] Refund a card payment from a dealer's orders. It shows in Paystack.
- [ ] A dealership on **its own** Paystack test key: paste it in Getting paid,
      set their webhook to the `…/payments?dealer=…` address (the Copy button
      gives it), and a buyer's payment lands in their Paystack, not yours.
- [ ] If you will offer Flutterwave, do the same with its test keys. Its
      webhook *secret hash* must match `FLUTTERWAVE_WEBHOOK_HASH`.
- [ ] Anything odd: **Edge Functions → payments → Logs**.

## 5. Clean up, and the legal pages

- [ ] Fill in the blanks in the Terms and Privacy pages: `[company name and address]` (3),
      `[date]` (3), `[jurisdiction]` (2), `[support email]` (6). The easiest way is the
      console's legal editor, which warns while any blank is left. If you ever saved
      your own copy there before 24 Sep, press **Reset** on each page first, or the
      new sections (checking dealerships, buying safely, fraud, breaches) won't show.
- [ ] Have a lawyer read both pages before real dealerships sign up. They are a
      careful first draft, not legal advice.
- [ ] Delete the five demo showrooms: `delete from public.dealerships where is_demo;`
- [ ] Delete their logins too, in **Authentication → Users** (the emails end in
      `@forecourt-seed.com`). Their password is written in the code, so they must not stay.
- [ ] Delete your own test dealerships and test customers, or keep one private one for support.
- [ ] Dealerships that signed up under the old free month keep their free days
      until their date, then pay like anyone else. Look them up in the console so none surprise you.
- [ ] The old Gemini key is revoked in Google AI Studio. It is in the git history.
- [ ] The sweep secret pasted in chat is replaced (section 1) and the Vault address uses the new one.
- [ ] Paystack has approved your business (compliance) and your settlement bank is added, so live keys work.
- [ ] **Hosting on paid plans.** Supabase's free plan pauses a project after a week
      without activity (every storefront goes offline) and holds 1 GB of photos.
      Move to **Supabase Pro** ($25 a month). Vercel's free Hobby plan doesn't allow
      commercial use: move to **Vercel Pro** (about $20 a month).
- [ ] **Only the admins you expect.** Confirm email was off while the showrooms
      were seeded, and a staff invite is claimed by whoever signs up with that
      address first. Check both lists, and remove anyone you don't know:

  ```sql
  select u.email from public.memberships m join auth.users u on u.id = m.user_id where m.role = 'platform';
  select email, created_at from public.platform_admin_invites;
  ```

- [ ] **No tampered orders from before the fix.** Until 24 Sep a buyer could set
      their own price or mark their own order paid. This lists any order whose
      price isn't the car's, or that says it's paid with no payment behind it.
      It should come back empty:

  ```sql
  select o.id, o.vehicle_name, o.amount, v.price, o.payment_status, o.created_at
    from public.orders o join public.vehicles v on v.id = o.vehicle_id
   where o.customer_id is not null
     and (o.amount <> coalesce(v.price, 0)
          or (o.payment_status <> 'unpaid'
              and not exists (select 1 from public.payments p where p.subject_id = o.id and p.status = 'paid')));
  ```

- [ ] **Plan limits on dealerships from before the fix.** A dealership on Free or
      Starter with hire, finance or online payments switched on keeps them until
      its settings are next saved. To apply every plan's limits now:
      `select public.fit_to_plan(id) from public.dealerships;`

## 6. Going live

- [ ] Paste the `sk_live_…` key in the console, and put the same webhook URL in Paystack's **live** webhook field.
- [ ] Switch the console to live Paystack. It asks first.
- [ ] On your own storefront (Starter or above, buy in full on), list a test
      car at ₦100. Buy it with your own card, then refund it from the dashboard.
      Check Paystack shows both, the receipts arrive, and the order updates.
- [ ] Next morning, check the first 07:00 UTC renewal run and the 08:00 UTC
      email sweep ran (the queries under **Moving time → did it run?**).

## 6a. Your own domain, and storefronts on subdomains

Only once you've bought a domain. Until then storefronts stay at `/d/<name>`.
The console's **Addresses** section has these steps too.

- [ ] Vercel → the project → Settings → Domains: add `yourdomain.ng` and
      `*.yourdomain.ng`. A wildcard needs Vercel to run the DNS: at the place
      you bought the domain, set the nameservers to `ns1.vercel-dns.com` and
      `ns2.vercel-dns.com`, then add your email records (MX, Resend's) again
      in Vercel's DNS.
- [ ] Supabase → Authentication → URL Configuration: Site URL
      `https://yourdomain.ng`; Redirect URLs `https://yourdomain.ng/**` and
      `https://*.yourdomain.ng/**`.
- [ ] Supabase → Edge Functions → Secrets: `SITE_URL` = `https://yourdomain.ng`.
      Checkouts return only to that domain and its subdomains.
- [ ] Console → **Addresses**: save the domain. Open
      `https://<a-dealership>.yourdomain.ng`: it shows that storefront.
- [ ] **Switch storefronts to subdomains**. Tenant links, emails and WhatsApp
      messages now use `<name>.yourdomain.ng`. An old `/d/<name>` link on
      `yourdomain.ng` forwards to it. `/dashboard` on a subdomain goes back to
      `yourdomain.ng`.
- [ ] Share a car's link in WhatsApp from the subdomain: the photo preview
      still shows.
- [ ] Buy something on a subdomain storefront with a Paystack test key: you
      come back to the receipt on the same subdomain.

## 7. Phones

- [ ] At phone width (390px, or a real phone): the landing page, a storefront,
      a car page, checkout, the success screen, Account → Orders, Plan &
      billing, and the console. Nothing scrolls sideways, and every button can be reached.
- [ ] iPhone Safari and Android Chrome. The copy buttons on transfer details work.

---

## Moving time

Run these in the SQL editor. Change `your-slug` to the dealership's web
address, the part after `/d/`. They change dates only, so nothing is charged
by running them.

```sql
-- Where it stands now
select slug, plan, plan_status, plan_renews_at, plan_reference
  from public.dealerships where slug = 'your-slug';

-- Renew button closed (10 days left) / open (3 days left)
update public.dealerships set plan_renews_at = now() + interval '10 days' where slug = 'your-slug';
update public.dealerships set plan_renews_at = now() + interval '3 days'  where slug = 'your-slug';

-- A week out: the "renews in a week" email
update public.dealerships set plan_renews_at = now() + interval '6 days'  where slug = 'your-slug';

-- Due now: a card on the plan gets charged by "Run renewals now"
update public.dealerships set plan_renews_at = now() + interval '1 hour'  where slug = 'your-slug';

-- Ran out yesterday (still up), three days ago (paused), 15 days ago (tries stop)
update public.dealerships set plan_renews_at = now() - interval '1 day'   where slug = 'your-slug';
update public.dealerships set plan_renews_at = now() - interval '3 days'  where slug = 'your-slug';
update public.dealerships set plan_renews_at = now() - interval '15 days' where slug = 'your-slug';

-- After a declined renewal, move on N days (here 3) with the tries kept
-- attached to the date. Change all three 3s together: 3 reaches "paused",
-- then 12 more reaches 15 days, when the tries stop.
update public.plan_renewals r
   set period_ends = r.period_ends - interval '3 days', attempted_at = r.attempted_at - interval '3 days'
  from public.dealerships d
 where d.slug = 'your-slug' and r.dealership_id = d.id and r.period_ends = d.plan_renews_at;
update public.dealerships set plan_renews_at = plan_renews_at - interval '3 days' where slug = 'your-slug';

-- A card is tried once a day. To try it again today:
update public.plan_renewals set attempted_at = attempted_at - interval '1 day'
 where dealership_id = (select id from public.dealerships where slug = 'your-slug');

-- Every try so far
select attempted_at, outcome, message from public.plan_renewals
 where dealership_id = (select id from public.dealerships where slug = 'your-slug')
 order by attempted_at desc;

-- Each email goes once per stage. To get one again for the same date:
delete from public.sent_emails
 where dealership_id = (select id from public.dealerships where slug = 'your-slug');

-- Run the 08:00 email sweep now, instead of waiting
do $$ declare c text; begin
  select command into c from cron.job where jobname = 'forecourt-plan-emails'; execute c;
end $$;

-- Run the 07:00 renewals now (the console's "Run renewals now" does the same)
do $$ declare c text; begin
  select command into c from cron.job where jobname = 'forecourt-plan-renewals'; execute c;
end $$;

-- Did it run?
select j.jobname, d.status, d.return_message, d.start_time
  from cron.job_run_details d join cron.job j using (jobid)
 order by d.start_time desc limit 10;
select status_code, content, created from net._http_response order by created desc limit 5;
```
