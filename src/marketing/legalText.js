/**
 * The Terms and Privacy Policy that ship with the platform.
 *
 * Plain text rather than JSX, because the platform console can load these
 * into an editor, and whatever comes back out is what the page renders.
 * A light formatting subset is understood: `## ` starts a heading, `- `
 * starts a list item, `**bold**` is bold, and a blank line ends a paragraph.
 *
 * Written Nigeria-first — the NDPA is the backbone and the GDPR wording is
 * there for dealerships trading in the UK and EU — but in the same plain
 * voice as the rest of the product, not in the voice of a template.
 *
 * Filled in for the operator, Adenekan Okikioluwa Ilyass, an individual in Lagos trading
 * as the platform until it is registered as a company. It should still be
 * read by someone qualified to say whether it holds up. It is a serious
 * draft, not advice. LEGAL_PLACEHOLDERS stays so a console edit that brings
 * a [bracketed] gap back is still caught.
 */

/** Where to reach the operator. Also Get help's address until the console sets one. */
export const CONTACT_EMAIL = 'okikiadenekan3@gmail.com';

export const LEGAL_PLACEHOLDERS = [
  '[date]', '[company name and address]', '[support email]', '[jurisdiction]',
];

/** True when the text still carries a placeholder nobody has filled in. */
export const missingPlaceholders = (text) =>
  LEGAL_PLACEHOLDERS.filter((p) => String(text || '').includes(p));

export const defaultTerms = (name) => `# Terms of Service

Last updated **21 October 2026** · Effective for accounts on ${name} and every storefront it hosts.

${name} is run by **Adenekan Okikioluwa Ilyass**, an individual based in Lagos, Nigeria, trading as ${name}. ${name} is not yet a registered company. When it becomes one, these terms will name the company, which will take over running the service. Contact: **okikiadenekan3@gmail.com**.

${name} is a platform that lets independent vehicle dealerships run their own branded storefront, listing cars for sale, for hire, or both, and lets shoppers browse, enquire, reserve and pay across any of them from one account. These terms cover three different people who use it: a **dealership** running a storefront, a **customer** buying or hiring from one, and ${name}'s own **platform staff**. Which parts apply to you depends on which of those you are, and most of this page tells you.

## 1. What ${name} is, and is not

${name} provides the software: storefronts, inventory, checkout, payments infrastructure and the dashboard a dealership manages it all from. **${name} is not the seller or the renter of any vehicle listed on it.** Every sale and every hire is a contract between the dealership and the customer directly.

A dealership is responsible for the accuracy of its own listings, for the condition and legal roadworthiness of its own vehicles, and for holding whatever licences or insurance its jurisdiction requires it to hold to sell or rent vehicles. ${name} does not inspect, warrant or take title to any vehicle passing through it. It does not act as a dealership's agent, and it does not promise that any sale or hire will go through.

None of this takes away any responsibility ${name} has under the law, or for the parts of the service it provides itself: the software, the checkout and the handling of your data.

## 2. Dealership accounts

Only a real vehicle business, or a person trading as one, may open a storefront, and what you tell us about who you are must be true. We may ask you to prove it at any time: your business registration (with the Corporate Affairs Commission, if you trade in Nigeria), a government ID for the person running the account, and your trading address. Until we have it, we may keep online payments switched off for your storefront, or pause it.

Opening a storefront gives you your own address, branding, inventory and order book, kept separate from every other dealership by the database itself, not just by the interface. You are responsible for what you list, the prices and terms you set (deposits, finance, hire terms, cancellation windows), and for keeping your own login secure.

When you list a vehicle, you are confirming that you own it or have the owner's permission to sell or hire it, that its papers are genuine, and that the listing is honest about it, including any accident or flood damage and any money still owed on it that you know about.

You must keep your prices, mileage, availability and terms accurate, honour the orders and bookings you accept, deal with complaints fairly, and follow the consumer-protection, tax, vehicle-safety and data-protection laws that apply to you. You must not use ${name} for fraud, misleading listings, unlawful sales, payment abuse or misuse of a customer's information.

A customer's name, email and phone number reach you so you can deal with their order or booking. Use them for that, and for nothing else the customer has not agreed to. Once they reach you, you are responsible for them under the Nigeria Data Protection Act 2023, or the data protection law where you trade.

${name} may suspend a storefront that lists something illegal, misrepresents a vehicle, or is used to defraud a customer; where reasonably possible we will tell you why before or promptly after doing so.

## 3. Plans, billing and what happens if you stop paying

Plans and pricing are shown at sign-up and in your dashboard's Plan & billing section. A subscription runs for 31 days at a time, or a year if you pay yearly, from the day it is paid for. There is no free trial: a storefront on a paid plan opens once its first payment goes through, and the Free plan costs nothing.

**Renewing by hand.** The plan you are on can be paid for again from four days before it runs out, or once it has; the new period starts when the current one ends, so nothing is lost by paying early in that window.

**Automatic renewal.** When you pay for a plan by card and tick "Renew automatically", that card is charged the plan's price on each renewal date, and we email you a week before each charge. You can take the card off, or cancel, at any time in Plan & billing; nothing is charged after that. A plan paid by bank transfer, or with the box unticked, does not renew by itself.

**If a renewal does not go through.** We email you on the day, and keep trying the card once a day for 14 days. Your storefront stays public for the first two days after the renewal date. After that it is paused: customers see a short notice instead of your cars, and no new orders or bookings can be placed. The moment a payment goes through, by that card or any other, it is back. After 14 days we stop trying and tell you so. A plan with no card follows the same two days of grace. **Nothing is deleted.** Your inventory, your orders and your settings stay exactly as they were, your dashboard stays open, and paying puts the storefront back straight away. Only ${name} staff can delete a dealership, by hand, and only after contacting you.

**Changing plan.** Moving to a bigger plan takes effect when it is paid for, and the unused part of the period you had already paid for comes off its price. Moving to a smaller plan is only possible once the paid time has stopped, by cancelling or by running out, and once your inventory fits the smaller plan's listing limit. There are no refunds for part of a period, unless the law where you operate requires one.

**Cancelling** hides your storefront straight away and stops any renewal. It can be done once every 30 days. While time you have already paid for is still running, you can switch the storefront back on for nothing.

## 4. Customer accounts

One account works across every dealership on ${name}. You do not need a separate login for each storefront you buy or hire from. That account is yours: a dealership you have never dealt with cannot see it exists, and one you have ordered from sees only the order itself, not your activity anywhere else on the platform.

You can close your account at any time from Account settings. It is closed straight away: you are signed out everywhere and cannot sign in again, and your saved vehicles are cleared. The rest of the account is kept for **90 days** and then deleted, so that it is still there if it is needed to look into fraud, a payment dispute or a request from the authorities. During those 90 days the same email address cannot be used to open a new account. Orders and bookings you already placed are **not** deleted. The dealership keeps its own record of the sale, as any business is entitled to for its accounts and tax obligations, and records of payments are kept as long as accounting and tax law requires.

## 5. Enquiries, reservations and orders

A storefront may let you enquire about a vehicle (no payment, no obligation on either side), put a deposit down to hold it, or pay in full, depending on what that dealership has switched on. An enquiry does not take a vehicle off the market. A confirmed order or a paid deposit does, until the dealership cancels it or the sale completes. Where a deposit is described as refundable, that description is set by the dealership and shown to you before you pay.

## 6. Payments and refunds

Card and bank transfer payments are processed by a licensed payment provider: Paystack or Flutterwave, or a dealership's own Stripe. **${name} does not store your card number and never holds your money.** Payment goes to the dealership's own account, or into their bank through the provider, without passing through an account ${name} controls.

**Direct bank transfers.** Some payments are too large for a card or an online transfer; Paystack, for one, stops at 10,000,000 in a single payment. A dealership can take these by transfer straight to its own bank account. You are shown its account details on your own order, and only there. A direct transfer counts as paid once the dealership has seen it arrive and recorded it, not when you send it, and you are emailed when they do. Only send to the account shown on your order in ${name}. If anyone gives you different details, by phone, WhatsApp or email, do not pay, and contact the dealership on the number on its storefront. ${name} cannot recover a transfer sent to the wrong account.

A payment counts as made only once ${name}'s server has checked with the payment provider that the money arrived, for the right amount and currency. A page saying "success", or a screenshot of one, is not proof of payment.

A refund, when one is due, is issued back through the same provider to the same card or account, and is started by the dealership from their dashboard. Whether a refund is due, and how much, depends on the terms of that sale or hire, who it was with, what the provider can do, and the law. Nothing here removes a right to a refund or to cancel that the law gives you. A direct transfer is refunded by the dealership from its own bank. ${name} keeps a record of every payment and refund attempt for reconciliation and dispute purposes, whether or not it succeeds.

Where the platform is still running in test mode, no real card is charged and no real money moves. The checkout looks and behaves the same, but nothing you enter reaches a bank.

## 7. Buying safely

${name} can check that a dealership is a real business, but it does not inspect cars, and a check on a business is not a promise about anything it sells. Before you pay the balance on a vehicle:

- See it in person, or send someone you trust, at the dealership's own address.
- Ask for its papers and check they match the car: proof of ownership, the vehicle licence and, for an imported car, its customs papers. The chassis number (VIN) on the car should be the one on the papers.
- Pay only through the checkout, or to the account shown on your order in ${name}. Never pay a person directly, or an account someone sends you in a message.

If anything feels wrong, stop, and contact us at **okikiadenekan3@gmail.com** before you pay.

## 8. What you agree not to do

- List or attempt to buy a vehicle you know to be stolen, unroadworthy and undeclared, or otherwise unlawful to sell where the listing appears.
- Use another person's account, payment method, or identity without their permission.
- Attempt to circumvent a storefront's pricing, availability or payment controls, including scripting orders, or exploiting a fault in the platform rather than reporting it.
- Scrape, resell, or republish another dealership's listings, photos or pricing without their consent.

## 9. When something goes wrong

If you think a dealership or a customer is trying to defraud you, tell us at **okikiadenekan3@gmail.com** with the order reference. We can pause a storefront while we look into it, and we keep records of the orders and payments made on the platform, which may help you.

We acknowledge every complaint sent to us, look into it, and tell you what we found and what we can do. We do not act as judge between a dealership and a customer, and we cannot reverse a payment ourselves. A card payment can be disputed with your bank; a direct transfer has to be recovered from whoever received it. Where the law requires it, or to report a crime, we share what we hold with the police, the Economic and Financial Crimes Commission, a court, or another authority entitled to ask.

## 10. Availability and security

We take reasonable care to keep ${name} secure and available, but it relies on other services (hosting, payment providers, email) and will sometimes be interrupted, for maintenance, a provider's fault, a network failure or something else outside our control. We may suspend an account or a storefront where it is reasonably necessary to look into suspected fraud, protect other users, deal with a security incident or comply with the law, and we will tell you when we can.

## 11. Your content

What you put on ${name}, your listings, photos, descriptions and branding, stays yours. You give ${name} a licence to host, copy, display and process it as far as is needed to run the service, show it to shoppers and keep the platform secure, for as long as it is on ${name}. You must have the right to everything you upload. We may take down content we reasonably believe is unlawful or infringes someone's rights.

## 12. Liability

${name} is provided as infrastructure, as it is and as it is available. To the extent permitted by law, ${name} is not liable for the condition of a vehicle, the accuracy of a dealership's listing, a dealership's failure to honour a sale, or a customer's failure to complete one. Those disputes are between the dealership and the customer.

Nothing in these terms excludes or limits liability that the law does not allow to be excluded or limited, such as for fraud, for misrepresentation, for negligence causing death or injury, for breaking data-protection law, or under a consumer's mandatory rights, including under the Federal Competition and Consumer Protection Act. Subject to that, ${name}'s liability for a fault in the platform itself is limited to the fees you have paid ${name} in the twelve months before the claim arose.

As far as the law allows, a dealership is responsible for any claim, loss or reasonable cost that comes from its own listings, its vehicles, its failing to complete its sales or hires, its misuse of customers' data, or its breaking these terms, except where ${name}'s own acts or omissions caused it.

## 13. Changes, and ending your use

We may update these terms as the platform changes. A material change is announced in a reasonable way before it takes effect, applies from then on and not to anything already done, and is shown here with a new date. You can stop using ${name} at any time, and close a customer account or cancel a plan as these terms describe. Ending your use does not cancel a payment already owed, a refund already due, or anything that has to continue by law.

## 14. Complaints, contact and governing law

A complaint about a sale or a hire should go to the dealership first. If that does not settle it, or it is about ${name} itself, write to **okikiadenekan3@gmail.com**. ${name} is run by Adenekan Okikioluwa Ilyass, Lagos, Nigeria. These terms are governed by the laws of the **Federal Republic of Nigeria**, and disputes go to the courts of Lagos State, without taking away any mandatory right or choice of court that the law gives you. Nothing here stops you using your legal rights, or going to a regulator or a court.`;

export const defaultPrivacy = (name) => `# Privacy Policy

Last updated **21 October 2026** · Effective for accounts on ${name} and every storefront it hosts.

This describes what ${name} collects, why, and who it is shared with: for a dealership running a storefront, a customer using one, and anyone just browsing. It is written to match what the platform actually stores, not a general template.

It is written to meet the Nigeria Data Protection Act 2023 and the NDPR, and to be honest under the UK and EU GDPR for dealerships trading there.

## 1. Who is responsible for your data

Two different people are, for different things.

**${name}**, run by Adenekan Okikioluwa Ilyass in Lagos, Nigeria (okikiadenekan3@gmail.com), is the data controller for your account itself: your login, your profile, your saved vehicles, and the records of what you paid.

**The dealership you deal with** is the data controller for the order or booking you placed with them, and for anything they do with it afterwards: calling you, arranging a viewing, keeping their own sales records. ${name} is their data processor for that, and only handles it on their instructions.

If you want something corrected or deleted and it concerns one specific order, the dealership is who to ask. For your account, ask us.

## 2. What we collect

**If you sign up as a customer:** your email, and whatever you choose to add to your profile, meaning your name and phone number, which is filled in for you at checkout so you only type it once. If you enquire, reserve or pay without those saved, we collect the name, email and phone number you enter for that specific order.

**If you open a dealership storefront:** your business's name, contact details, address, and whatever branding, vehicle listings and descriptions you add. If you connect your own payment account, we keep the last four characters of the key and nothing else. The key itself is encrypted and can only be read by the payment function at the moment a payment needs it. Bank details for payouts are held by the payment provider, not by us; we keep the bank's name and the last four digits so you can recognise the account. If you take direct bank transfers, we keep the account details you give us for that, and show them only to a buyer with an open order with you. If we ask you to prove who you are (section 2 of the Terms), what you send is used for that check only, and kept with your account records.

If your plan renews automatically, the card number stays with Paystack or Flutterwave. We keep the token they give us for charging it again, encrypted in the same way as a payment key, and the card's brand, last four digits and expiry so you can recognise it. Taking the card off in Plan & billing, or moving to the Free plan, deletes all of that.

**Just browsing:** almost nothing. Saving a vehicle, ordering, booking and enquiring all need an account; until you sign in, a storefront only remembers which dealership you last visited, in your own browser, so your account page can look like theirs.

We count how many people visit each storefront, once per person per day, so the dealership and ${name} can see how busy it is. To tell one visitor from another for that day, we keep a scrambled form of your connection and browser, made with a secret only our database holds and thrown away after two days. It cannot be turned back into your IP address, and it is never linked to your account or to anything you do. What we keep afterwards is only a number per hour.

**If you use a dealership's chat assistant:** the messages you type, sent to generate a reply. If you are signed out, we do not keep a copy on our servers: the conversation is kept in your browser for up to 24 hours, so you can pick it back up if you return. If you are signed in, we keep your conversation with each dealership on our servers, so you can carry on from any device. Each dealership's conversation is kept separately, and the dealership cannot read it. Either way, you can clear it at any time with the assistant's "New conversation" button. We also keep a count of how many messages were sent, so the service can't be abused; if you are signed out that count is tied to a scrambled form of your connection, never your actual IP address. If the assistant offers to pass feedback on and you press Send, that message, and any contact details you add, are kept for the dealership.

## 3. Why we are allowed to hold it

- **To do what you asked.** Running the order, booking or enquiry you placed, and signing you in. This is performance of a contract with you.
- **Because we have to.** Keeping records of payments for accounting, tax and dispute purposes. This is a legal obligation.
- **Because it is reasonably necessary.** Fraud prevention, keeping the platform working, and reviewing an unusual pattern of orders or payment attempts. This is our legitimate interest, and yours.
- **Because you said so.** Anything optional, which you can withdraw at any time without losing access to the rest.

We do not sell your data, and we do not use it for advertising anywhere off this platform.

## 4. Who it is shared with

A dealership sees only the orders and bookings placed with *them*, never your history with any other dealership on ${name}.

Payment providers (Paystack, Flutterwave, and Stripe for a dealership using its own) receive what they need to process a transaction, under their own privacy policies. Our database and hosting run on Supabase, secured by row-level rules enforced by the database itself, not only by the app on top of it. Messages you send to a dealership's chat assistant are processed by Groq, which runs the AI model that writes the reply, along with that dealership's public listings and, if you are signed in, your own orders with them, under Groq's own terms and privacy policy.

Beyond them, we share data only when the law requires it, or to report a crime: with the police, the Economic and Financial Crimes Commission, a court, or another authority entitled to ask. We do not sell or share it with anyone else.

## 5. Where your data is kept

Supabase and Groq run their services outside Nigeria, mostly in the United States and the European Union, so your data is transferred and stored there. Both are bound by their own contractual data-protection commitments, and we rely on those safeguards for the transfer. If you would rather your data never left Nigeria, we cannot offer that today, and you should not use the platform.

## 6. How long we keep it

A customer profile is kept until you close your account. Closing it signs you out everywhere and clears your saved vehicles and assistant conversations at once; the account itself is kept for 90 days, so it is there if it is needed to look into fraud, a payment dispute or a lawful request, and is then deleted for good.

A dealership's record of a completed order is kept as their own business record even after the buyer's account is deleted, because the sale itself is the dealership's, not just data about you. It is no longer linked back to any account once that account is gone. Records of payments are kept for as long as accounting and tax law requires, usually six years. A dealership's own account and listing data are kept while their storefront is active, and for a reasonable period after closure for accounting purposes.

A signed-in customer's chat assistant conversation with a dealership is deleted 90 days after its last message, sooner if they press "New conversation" or delete their account; a signed-out visitor's is never kept on our servers. Message counts are deleted within three days; feedback you chose to send stays with that dealership until they delete it, or until your account is deleted, when it is no longer linked to you. The scrambled marks used to count visitors are deleted after two days; the hourly counts are kept. A card kept for renewing a plan is deleted when it is taken off or the dealership moves to Free.

## 7. Keeping it safe, and if something goes wrong

Who can reach your data is decided by rules in the database itself, so a dealership can only reach its own orders and a customer only their own. Payment keys and card tokens are encrypted, and only the payment function can read them.

If there is ever a breach that puts your data at risk, we will tell the Nigeria Data Protection Commission within 72 hours of finding out, and tell you directly, without delay, if it is likely to harm you.

## 8. Your rights

You can see and correct your own name, phone and saved vehicles at any time from your account. You can close your account yourself, from **Account settings → Close account**, with no support ticket required; it is deleted 90 days later, as section 6 explains.

You also have the right to ask for a copy of what we hold on you, to have it corrected, to object to how we use it, and to ask us to stop. Write to **okikiadenekan3@gmail.com** and we will answer within 30 days.

If you are in Nigeria and you are not satisfied with how we have handled a request, you can complain to the Nigeria Data Protection Commission. If you are in the UK or the EU, complain to your own supervisory authority.

## 9. Cookies and local storage

${name} uses your browser's local storage to keep you signed in and to remember small preferences: which vehicles you saved before creating an account, which dealership you last visited, an unsent chat message, and the day you last visited a storefront, so you are not counted twice. We do not use third-party advertising or tracking cookies.

## 10. Children

${name} is not directed at children, and accounts should only be created by someone old enough to enter into a purchase or hire agreement in their own jurisdiction.

## 11. Changes to this policy

If how we handle data changes meaningfully, this page will be updated with a new date, and where the change is significant we will make it more prominent than just this footnote.

## 12. Contact

Questions, corrections, or a request to see or delete your data: **okikiadenekan3@gmail.com**. ${name} is run by Adenekan Okikioluwa Ilyass, Lagos, Nigeria.`;
