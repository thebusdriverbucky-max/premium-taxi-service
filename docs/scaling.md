# Capacity, limits and scaling

These numbers come from a load test of a production build in December 2026.
The app ran as one Node.js process limited to one CPU core, with PostgreSQL 16
in Docker (4 cores unless noted). Stripe, Google Routes and Resend were replaced
by local mocks with realistic latency. Treat the results as orders of magnitude:
your hosting, region and traffic will differ.

## Traffic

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

## Data growth

Each trip takes about 1.2 KB of database storage, indexes included. With
1.1 million trips:

- **Admin → Analytics** loads in about 0.5 s. Its popular routes chart covers
  the last 90 days.
- **Admin → Trips** loads its first pages in 0.1–0.3 s. The last pages take
  about 6 s because the list uses offset pagination. The list has no search.

On the smallest database size (0.25 CPU, 1 GB RAM) the analytics page took
about 10 s with 1.1 million trips. Bookings made at the same time slowed to
1–4 s but did not fail.

## Provider limits you reach first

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

## Daily cron

Each run of `/api/cron/reconcile-stripe` checks at most 50 card payments and
retries at most 50 booking emails, and Vercel Hobby runs it once a day.
Stripe's `checkout.session.expired` webhook normally closes abandoned
checkouts, so few payments are left for the cron. If more than 50 card
checkouts are often open at once, recovering a missed webhook can take more
than a day; paid Vercel plans can run the cron more often.

## Before you scale

1. Move to paid Vercel, Neon and Resend plans.
2. Configure Upstash rate limiting.
3. Keep the Vercel functions and the database in the same region.
4. Set Google Maps API quotas and a budget alert.
5. Register the Stripe webhook as documented; the cron is only a backup.
