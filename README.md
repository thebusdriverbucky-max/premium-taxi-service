# Taxi System: Client Booking App, Driver Dispatch, and Real-Time Admin Panel

A fully functional taxi booking platform with Stripe, Admin Panel and CMS. This template is a complete transportation management ecosystem developed for taxi and transfer businesses who need to launch and scale their booking operations quickly. It provides a seamless transition from setup to first booking, combining a high-conversion booking interface with a powerful management suite allowing you to run a professional taxi service without extensive technical overhead.

## Customer Experience

The customer-facing storefront is designed to maximize booking conversions, featuring a multi-step booking form with real-time route mapping and automatic distance-based pricing. The payment flow is fully automated through Stripe integration, ensuring secure card payments alongside cash-on-arrival support, with promotional discount codes built in. To build passenger loyalty, the system includes dedicated user profiles where customers can manage their accounts and track their booking history in real-time.

## Operational Control

For operational control, the platform features a centralized Admin Dashboard with clear booking analytics. You can manage your entire fleet of vehicles through tariff plans, assign drivers to trips, and update booking statuses effortlessly. Additionally, the built-in CMS allows you to update informational pages FAQs, service areas, and legal documents directly from the interface without writing a single line of code.

## Performance & SEO

The platform is optimized for growth from day one: automated SEO generation and high-speed performance ensure your service is search-engine friendly and provides a premium experience on mobile, tablet, and desktop devices.

## Technical Stack & Infrastructure

- ⚡ **Framework:** Next.js 16 (App Router), React 19 & TypeScript
- 🗄️ **Database:** PostgreSQL with Prisma ORM
- 💳 **Payments:** Stripe Integration (PCI-compliant) + Cash on Arrival support
- 🔐 **Authentication:** NextAuth v5 (Email/Password, with optional Google sign-in)
- 📩 **Email:** Resend - automated booking confirmations for customers and admins
- 🚀 **Performance:** Optional rate limiting via Upstash Redis and built-in SEO optimization
- ☁️ **Deployment:** Fully optimized for Vercel and serverless environments

## Getting Started

To set up, run, and deploy this project, please refer to our official guides:

1. **First-Step Guide (Start Here):**  
   [https://www.ownyourwebsite.app/help](https://www.ownyourwebsite.app/help) — Read this first to quickly understand how the template works and get it running.

2. **Deployment Guide:**  
   [https://www.ownyourwebsite.app/docs/deploy](https://www.ownyourwebsite.app/docs/deploy) — Step-by-step instructions on deploying your website to production.

3. **Environment Variables Config:**  
   [https://www.ownyourwebsite.app/docs/env](https://www.ownyourwebsite.app/docs/env) — Information on which environment variables are required and how to obtain them.

### Supported toolchain

Use Node.js 22 (the exact tested release is recorded in `.nvmrc`) and npm 10.
Install the committed dependency graph with `npm ci`; keep `package-lock.json`
with the purchased source. The included Template CI workflow installs from the
lockfile, runs tests, TypeScript and ESLint, rehearses the production database build
contract on PostgreSQL 16, repeats the safe bootstrap, and rejects
migration/schema drift.

`AGENTS.md` is written by Next.js itself: it tells AI coding tools to read the
documentation of the installed version, which is newer than what they learned.

## Admin account setup (do this right after the first deploy)

The admin panel is unlocked by the `ADMIN_EMAIL` environment variable: whoever
signs in with exactly that email address receives the admin role. There is no
separate admin invite step, which keeps the setup short, but it means the order
of steps matters:

1. Set `ADMIN_EMAIL` to the address you will use as the site owner.
2. Deploy the site.
3. **Immediately** open `/register` on the deployed site and create an account
   with exactly that email address.
4. Only after that, connect your custom domain and share the site URL.

Until the admin account exists, anyone who knows the deployment URL could
register with that email address first. If you find an admin account you did
not create, contact support (see [Support](#support)) and we will help you
remove it in your database SQL editor. Afterwards, generate a new
`NEXTAUTH_SECRET` and redeploy: sessions are signed with that secret and stay
valid for up to 30 days, so rotating it is what signs out an existing
unauthorized session (all users will need to sign in again).

## Database deployment contract

After the environment variables are configured, the production `build` command
generates Prisma Client, applies committed migrations with
`prisma migrate deploy`, runs the safe database bootstrap, and builds the app.
There is no separate manual production seed step.

The bootstrap is idempotent. A clean database receives store settings, required
CMS/legal pages, an FAQ item, and one active starter tariff. Repeat deployments
leave owner-edited settings, content, and tariffs unchanged. It can also be run
explicitly with `npm run db:bootstrap` (or `npm run db:seed`).

The included legal text and tariff prices are editable starting points, not
business or legal advice. Review company details, service area, all prices,
payment methods, cancellation terms, and legal pages before accepting bookings.

Use separate Preview and Production databases. Never point Preview at the
Production database, because each deployment applies migrations to the database
configured for that environment.

`DATABASE_URL` is the pooled runtime connection. `DIRECT_URL` must be a direct,
unpooled connection to the same PostgreSQL database, branch, and schema; Prisma
uses it when applying migrations during deployment.

## Stripe payment contract

Stripe is optional for a cash-only deployment. To accept card payments, configure
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and a stable
`STRIPE_DEPLOYMENT_ID`, then register the exact webhook URL and event list
documented in [STRIPE_SETUP.md](./STRIPE_SETUP.md). This template creates Stripe
Checkout Sessions on the server and does not require a publishable Stripe key in
the browser. The deployment ID isolates this site when one Stripe account serves
multiple websites; keep it unchanged after accepting payments.

The signed webhook at `/api/stripe/webhooks` is the primary source of truth for
payment settlement. The success page sends a JSON `POST` request to
`/api/stripe/confirm` as a browser-return recovery path; it is not a webhook
destination and there is no mutating confirmation `GET` endpoint.

The included `vercel.json` also schedules `/api/cron/reconcile-stripe` daily at
04:15 UTC. Set `CRON_SECRET` so Vercel can authenticate that request. The cron
checks unresolved card trips from the last 7 days in batches of 50, oldest
first, and leaves out checkouts Stripe already reported as expired. It recovers from a delayed or
missed browser return/webhook, but it does not replace the webhook. It also cancels
card bookings whose Stripe Checkout never started (older than one hour), so a
failed attempt does not stay pending in the admin panel. Vercel Hobby cron
jobs can run at most once per day and their execution time may vary, so payment
confirmation must never depend on the cron running immediately.

Vercel Hobby is suitable for personal, non-commercial demos and previews. Use a
commercially permitted Vercel plan or another suitable host for a production
taxi business site.

The first successful settlement also creates a durable booking-email delivery
record in the same database transaction. Webhook, browser confirmation, and cron
delivery attempts reuse deterministic provider idempotency keys. A failed email
therefore remains retryable without reverting or duplicating payment settlement.

### Refunds

The admin panel has no refund button. Issue card refunds in the Stripe Dashboard
(Payments → select the payment → Refund). The `charge.refunded` webhook then
updates the trip automatically: a partial refund marks the payment as partially
refunded, and a full refund marks both the payment and the trip as refunded.
Cash payments are settled outside the site, so refund them directly to the
customer and update the trip status in the admin panel if needed.

## Email delivery

Email is sent through [Resend](https://resend.com) and is optional for a first
deploy, but without it the site cannot send booking confirmations, password
reset links, contact form messages, or trip status updates.

- **`RESEND_API_KEY` is not set:** nothing is sent. The contact form and the
  forgot-password page tell visitors that email is unavailable and show the
  phone number and email from Admin → Settings, so fill those in. The admin
  area shows a warning banner.
- **`RESEND_API_KEY` is set but `EMAIL_FROM` is not:** mail is sent from
  Resend's test sender (`onboarding@resend.dev`), which Resend delivers only to
  your own Resend account email. Customers receive nothing, and the admin
  banner says so.
- **Both are set:** `EMAIL_FROM` must use a domain verified in Resend. The admin
  panel can only check that the variables are present, so make a test booking
  to confirm delivery.

Card booking confirmations are kept in the email outbox and retried by the daily
cron while the booking is recent (48 hours) or the ride is still upcoming, so
configuring email shortly after a booking still delivers it. Cash booking
emails are sent once, when the booking is made.

## Capacity, limits and scaling

These numbers come from a load test of a production build in December 2026.
The app ran as one Node.js process limited to one CPU core, with PostgreSQL 16
in Docker (4 cores unless noted). Stripe, Google Routes and Resend were replaced
by local mocks with realistic latency. Treat the results as orders of magnitude:
your hosting, region and traffic will differ.

### Traffic

- **Bookings:** one CPU core handled 10 bookings per second (half card, half
  cash, card bookings paid at once) without errors, and 95% of them finished
  in under 0.9 s. It saturates at about 16–24 bookings per second. Offered
  four times that, with the database limited to a quarter of a core, it kept
  serving about 24 per second: requests waited longer (about 3 s for a
  booking, up to about 20 s for a payment confirmation), but none failed.
  10 bookings per second is 36,000 per hour, far more than a taxi business
  receives, and Vercel adds instances as traffic grows, so the provider limits
  below are reached long before this one.
- **Double clicks and races:** repeated submissions, simultaneous webhooks and
  browser returns produced one trip per booking, one payment settlement and
  one email per message. Booking numbers can skip a value when duplicate
  submissions race.
- **Pages:** about 140 home page views per second per core when self-hosted.
  On Vercel the public pages are prerendered. Every page view also runs
  `proxy.ts` (license check and session), about 5 ms of CPU each.
- **Trip status page:** it checks the payment status every 3 seconds only while
  a card payment is in progress, and stops after 2 minutes.

### Data growth

Each trip takes about 1.2 KB of database storage, indexes included. With
1.1 million trips:

- **Admin → Analytics** loads in about 0.5 s. Its popular routes chart covers
  the last 90 days.
- **Admin → Trips** loads its first pages in 0.1–0.3 s. The last pages take
  about 6 s because the list uses offset pagination. The list has no search.

On the smallest database size (0.25 CPU, 1 GB RAM) the analytics page took
about 10 s with 1.1 million trips. Bookings made at the same time slowed to
1–4 s but did not fail.

### Provider limits you reach first

Free plans are fine for a demo. A business that takes daily orders outgrows
them quickly. Limits and prices below are as of December 2026; check each
provider's pricing page.

| Provider | Free plan | What it means for this template |
| --- | --- | --- |
| Resend | 100 emails per day, 3,000 per month, 10 requests per second | Each booking sends two emails (customer and owner), and each status change you make in the admin sends the customer one more (usually three per trip), so the free plan covers roughly 20–50 bookings per day. Cash booking emails are sent once: if Resend rejects them (daily cap or rate limit), nobody receives them. Card booking emails wait in the outbox for the daily cron. Move to a paid plan (Pro: 50,000 emails per month, no daily cap) before you take daily orders. |
| Neon (PostgreSQL) | 100 compute hours per month, 1 GB storage | The database suspends after 5 minutes without queries. A site that gets visits all day (customers, search crawlers, uptime monitors) keeps it awake: the smallest size running all month uses about 180 compute hours, so compute stops before the month ends. 1 GB holds roughly 700,000–800,000 trips. Use a paid plan in production. |
| Vercel | Hobby: non-commercial use only; 1 million function invocations and 4 hours of active CPU per month; cron once a day | Use Pro or another commercially permitted host for a business. Put the functions in the same region as the database: a booking makes 6–8 database round trips one after another, a Stripe webhook about 18. |
| Google Maps Platform | Free monthly usage per API, then billed per 1,000 calls | Costs follow booking-page visitors, not only bookings: each visit loads the map, each chosen address is a Place Details call, each displayed route a Directions call, and each booking one Routes API call on the server. Place Details costs the most (5,000 free per month, then $17 per 1,000). Set API quotas and a budget alert in Google Cloud. |
| Stripe | Live mode: 100 requests per second, 25 per second per endpoint | One Checkout Session per card booking, so this is not a practical limit. Do not load-test against Stripe; test mode allows 25 requests per second in total. |
| Upstash (optional) | 500,000 commands per month | Without Upstash there is no rate limiting, so automated booking spam costs Google Routes calls and emails. Configure it before launch. |

### Daily cron

Each run of `/api/cron/reconcile-stripe` checks at most 50 card payments and
retries at most 50 booking emails, and Vercel Hobby runs it once a day.
Stripe's `checkout.session.expired` webhook normally closes abandoned
checkouts, so few payments are left for the cron. If more than 50 card
checkouts are often open at once, recovering a missed webhook can take more
than a day; paid Vercel plans can run the cron more often.

### Before you scale

1. Move to paid Vercel, Neon and Resend plans.
2. Configure Upstash rate limiting.
3. Keep the Vercel functions and the database in the same region.
4. Set Google Maps API quotas and a budget alert.
5. Register the Stripe webhook as documented; the cron is only a backup.

## Support

Questions, setup problems, or an admin account you did not create:

- Contact form: [https://www.ownyourwebsite.app/contact](https://www.ownyourwebsite.app/contact)
- Email: [support@ownyourwebsite.app](mailto:support@ownyourwebsite.app)

## License Configuration

Your `LICENSE_KEY` arrives by email right after the purchase. Paste it into your
environment variables; the license needs no other setting.

The site checks the key with our license server about once an hour. If the
server cannot be reached, the site keeps working. Without a valid key visitors
see the page "License Required" instead of the site.

A license covers one domain: the first real one the site runs on, taken from
`NEXT_PUBLIC_APP_URL`. Test addresses such as `localhost`, `*.vercel.app`
and `*.netlify.app` do not count. Write to support@ownyourwebsite.app to move the
license to another domain.
