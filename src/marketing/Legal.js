import { useEffect } from 'react';
import { Link } from '../lib/router';
import { IStore } from '../components/Icons';

/**
 * Terms of Service and Privacy Policy, in one file since they share a layout
 * and cross-reference each other constantly. Written to describe what this
 * app actually does — the multi-tenant model, how an order and a refund
 * actually move, what account deletion actually deletes — rather than a
 * generic template with the product name swapped in.
 *
 * Fill in the bracketed placeholders (company name, contact address,
 * governing jurisdiction) before this is meant to be relied on, and have it
 * read by someone qualified to say whether it holds up where you operate —
 * this is a serious first draft, not a substitute for that.
 */
export default function Legal({ doc = 'terms' }) {
  useEffect(() => {
    document.title = `${doc === 'privacy' ? 'Privacy Policy' : 'Terms of Service'} · Forecourt`;
    window.scrollTo(0, 0);
  }, [doc]);

  return (
    <div className="mk">
      <header className="mk-nav">
        <div className="wrap mk-nav-in">
          <Link to="/" className="mk-logo">
            <span className="mk-logo-mark"><IStore /></span>Forecourt
          </Link>
          <nav className="mk-nav-links">
            <Link to="/terms" className={`mk-nav-a${doc === 'terms' ? ' on' : ''}`}>Terms</Link>
            <Link to="/privacy" className={`mk-nav-a${doc === 'privacy' ? ' on' : ''}`}>Privacy</Link>
          </nav>
        </div>
      </header>

      <article className="legal">
        <div className="wrap legal-in">
          {doc === 'privacy' ? <Privacy /> : <Terms />}
        </div>
      </article>

      <footer className="mk-foot">
        <div className="wrap mk-foot-in">
          <div className="mk-logo" style={{ fontSize: 14 }}>
            <span className="mk-logo-mark" style={{ width: 24, height: 24 }}><IStore /></span>Forecourt
          </div>
          <div>
            <Link to="/terms" className="link-quiet">Terms</Link>
            {' · '}
            <Link to="/privacy" className="link-quiet">Privacy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

const Updated = () => (
  <p className="legal-updated">
    Last updated <strong>[date]</strong> · Effective for accounts on Forecourt and every storefront it hosts.
  </p>
);

function Terms() {
  return (
    <>
      <h1>Terms of Service</h1>
      <Updated />

      <p>
        Forecourt is a platform that lets independent vehicle dealerships run their own branded
        storefront — listing cars for sale, for hire, or both — and lets shoppers browse, enquire,
        reserve and pay across any of them from one account. These terms cover three different people
        who use it: a <strong>dealership</strong> running a storefront, a <strong>customer</strong>{' '}
        buying or hiring from one, and Forecourt's own <strong>platform staff</strong>. Which parts
        apply to you depends on which of those you are — most of this page tells you.
      </p>

      <h2>1. What Forecourt is, and is not</h2>
      <p>
        Forecourt provides the software: storefronts, inventory, checkout, payments infrastructure and
        the dashboard a dealership manages it all from. <strong>Forecourt is not the seller or the
        renter of any vehicle listed on it.</strong> Every sale and every hire is a contract between the
        dealership and the customer directly. A dealership is responsible for the accuracy of its own
        listings, for the condition and legal roadworthiness of its own vehicles, and for holding
        whatever licences or insurance its jurisdiction requires it to hold to sell or rent vehicles.
        Forecourt does not inspect, warrant or take title to any vehicle passing through it.
      </p>

      <h2>2. Dealership accounts</h2>
      <p>
        Opening a storefront means creating an account and, with it, a tenant on the platform — your
        own address, branding, inventory and order book, kept separate from every other dealership by
        the database itself, not just by the interface. You are responsible for what you list, the
        prices and terms you set (deposits, finance, hire terms, cancellation windows), and for keeping
        your own login secure. Forecourt may suspend a storefront that lists something illegal,
        misrepresents a vehicle, or is used to defraud a customer; where reasonably possible we will
        tell you why before or promptly after doing so.
      </p>
      <p>
        Plans and pricing are shown at sign-up and in your dashboard's Billing section. Changing plan
        takes effect immediately; we do not pro-rate a downgrade mid-cycle unless required to by law
        where you operate.
      </p>

      <h2>3. Customer accounts</h2>
      <p>
        One account works across every dealership on Forecourt — you do not need a separate login for
        each storefront you buy or hire from. That account is yours: a dealership you have never dealt
        with cannot see it exists, and one you have ordered from sees only the order itself, not your
        activity anywhere else on the platform.
      </p>
      <p>
        You can delete your account at any time from Account settings. Doing so removes your profile
        and saved vehicles permanently. Orders and bookings you already placed are <strong>not</strong>{' '}
        deleted — the dealership keeps its own record of the sale, as any business is entitled to for
        its accounts and tax obligations — but the record is disconnected from your account and cannot
        be traced back to you through Forecourt afterward.
      </p>

      <h2>4. Enquiries, reservations and orders</h2>
      <p>
        A storefront may let you enquire about a vehicle (no payment, no obligation on either side), put
        a deposit down to hold it, or pay in full, depending on what that dealership has switched on.
        An enquiry does not take a vehicle off the market. A confirmed order or a paid deposit does —
        until the dealership cancels it or the sale completes. Where a deposit is described as
        refundable, that description is set by the dealership and shown to you before you pay.
      </p>

      <h2>5. Payments and refunds</h2>
      <p>
        Card payments are processed by a third-party payment provider (Paystack or Stripe, depending on
        the dealership's own setup) — Forecourt does not store your card details. A refund, when one is
        due, is issued back through the same provider to the same card, initiated by the dealership from
        their dashboard. Forecourt keeps a record of every payment and refund attempt for reconciliation
        and dispute purposes, whether or not it succeeds.
      </p>
      <p>
        Where a dealership's storefront is still running in test mode, no real card is charged and no
        real money moves — the checkout looks and behaves the same, but nothing you enter reaches a
        bank.
      </p>

      <h2>6. What you agree not to do</h2>
      <ul className="legal-list">
        <li>List or attempt to buy a vehicle you know to be stolen, unroadworthy and undeclared, or otherwise unlawful to sell where the listing appears.</li>
        <li>Use another person's account, payment method, or identity without their permission.</li>
        <li>Attempt to circumvent a storefront's pricing, availability or payment controls — including scripting orders, or exploiting a fault in the platform rather than reporting it.</li>
        <li>Scrape, resell, or republish another dealership's listings, photos or pricing without their consent.</li>
      </ul>

      <h2>7. Liability</h2>
      <p>
        Forecourt is provided as infrastructure. To the extent permitted by law, Forecourt is not liable
        for the condition of a vehicle, the accuracy of a dealership's listing, a dealership's failure to
        honour a sale, or a customer's failure to complete one — those disputes are between the
        dealership and the customer. Forecourt's liability for a fault in the platform itself is limited
        to the fees you have paid Forecourt in the twelve months before the claim arose, except where a
        limitation like this is not permitted by law.
      </p>

      <h2>8. Changes to these terms</h2>
      <p>
        We may update these terms as the platform changes. Material changes will be reflected here with
        an updated date; continuing to use Forecourt after a change takes effect means you accept it.
      </p>

      <h2>9. Contact</h2>
      <p>
        Questions about these terms: <strong>[support email]</strong>. Registered address:
        <strong> [company name and address]</strong>. Governed by the laws of <strong>[jurisdiction]</strong>.
      </p>
    </>
  );
}

function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <Updated />

      <p>
        This describes what Forecourt collects, why, and who it is shared with — for a dealership
        running a storefront, a customer using one, and anyone just browsing. It is written to match
        what the platform actually stores, not a general template.
      </p>

      <h2>1. What we collect</h2>
      <p><strong>If you sign up as a customer:</strong> your email, and whatever you choose to add to
        your profile — name and phone number — which is filled in for you at checkout so you only type
        it once. If you enquire, reserve or pay without those saved, we collect the name, email and
        phone number you enter for that specific order.</p>
      <p><strong>If you open a dealership storefront:</strong> your business's name, contact details,
        address, and whatever branding, vehicle listings and descriptions you add. Payments your
        storefront takes are processed by your chosen provider (Paystack or Stripe); Forecourt keeps a
        record of the amount, status and reference, never full card details.</p>
      <p><strong>Just browsing:</strong> almost nothing. Saving a vehicle, ordering, booking and
        enquiring all need an account; until you sign in, a storefront only remembers which dealership you
        last visited, in your own browser, so your account page can look like theirs.</p>
      <p><strong>If you use a dealership's chat assistant:</strong> the messages you type, sent to
        generate a reply. We do not keep a copy on our servers — the conversation is kept in your browser
        for up to 24 hours, so you can pick it back up if you return, and you can clear it yourself at any
        time with the assistant's "New conversation" button. We keep only a count of how many messages were sent, so the service can't be abused;
        if you are signed out that count is tied to a scrambled form of your connection, never your
        actual IP address. If the assistant offers to pass feedback on and you press Send, that message,
        and any contact details you add, are kept for the dealership.</p>

      <h2>2. What it is used for</h2>
      <ul className="legal-list">
        <li>Running the order or booking you placed — the dealership sees the name, email and phone attached to it, and nothing else about your account.</li>
        <li>Signing you in, and remembering your details for next time so a repeat order does not ask twice.</li>
        <li>Fraud prevention — an unusual pattern of orders or payment attempts may be reviewed.</li>
        <li>Answering what you ask a dealership's chat assistant. If you are signed in, it can see your own orders and bookings <em>with that dealership only</em>, so it can tell you where they are.</li>
        <li>Nothing else. We do not sell your data, and we do not use it for advertising anywhere off this platform.</li>
      </ul>

      <h2>3. Who it is shared with</h2>
      <p>
        A dealership sees only the orders and bookings placed with <em>them</em> — never your history
        with any other dealership on Forecourt. Payment processors (Paystack, Stripe) receive what they
        need to process a transaction, governed by their own privacy policies. Our database and hosting
        run on Supabase infrastructure, secured by row-level rules enforced by the database itself, not
        only by the app on top of it. Messages you send to a dealership's chat assistant are processed by
        Google (Gemini) to produce the reply, along with that dealership's public listings and, if you are
        signed in, your own orders with them. This currently runs on Google's free-tier terms, under which
        Google may use this content to improve their own products — we will update this if that changes.
        We do not share data with anyone else.
      </p>

      <h2>4. How long we keep it</h2>
      <p>
        A customer profile and saved vehicles are kept until you delete your account, at which point
        they are removed permanently. A dealership's record of a completed order is kept as their own
        business record even after the buyer's account is deleted — the sale itself is the
        dealership's, not just data about you — but it is no longer linked back to any account once
        that account is gone. A dealership's own account and listing data are kept while their
        storefront is active, and for a reasonable period after closure for accounting purposes.
        Chat assistant conversations are not kept at all; message counts are deleted within three days;
        feedback you chose to send stays with that dealership until they delete it, or until your account
        is deleted, when it is no longer linked to you.
      </p>

      <h2>5. Your rights</h2>
      <p>
        You can see and correct your own name, phone and saved vehicles at any time from your account.
        You can delete your account entirely, yourself, from <strong>Account settings → Delete
        account</strong> — no support ticket required. Depending on where you are, you may also have a
        right to request a copy of what we hold on you; contact us and we will provide it.
      </p>

      <h2>6. Cookies and local storage</h2>
      <p>
        Forecourt uses your browser's local storage to keep you signed in and to remember small
        preferences (like which vehicles you saved before creating an account). We do not use
        third-party advertising or tracking cookies.
      </p>

      <h2>7. Children</h2>
      <p>
        Forecourt is not directed at children, and accounts should only be created by someone old enough
        to enter into a purchase or hire agreement in their own jurisdiction.
      </p>

      <h2>8. Changes to this policy</h2>
      <p>
        If how we handle data changes meaningfully, this page will be updated with a new date, and
        where the change is significant we will make it more prominent than just this footnote.
      </p>

      <h2>9. Contact</h2>
      <p>
        Questions, corrections, or a request to see or delete your data: <strong>[support email]</strong>.
      </p>
    </>
  );
}
