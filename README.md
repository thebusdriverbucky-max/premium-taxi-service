# Taxi booking website with an admin panel

A complete website for a taxi or airport transfer company. Customers see the price, book a ride and pay online. You run trips, drivers, cars and prices from one admin panel.

**[Live demo](https://taxi-project-sage.vercel.app)** (storefront only) · **[Get this website](https://www.ownyourwebsite.app/websites/taxi-service)** · **[Setup guide](https://www.ownyourwebsite.app/help)**

<p>
  <img src="docs/images/home.jpg" width="49%" alt="Home page with a Book Your Ride button">
  <img src="docs/images/cars-and-prices.jpg" width="49%" alt="Car classes with photos, base fares and prices per kilometre">
  <img src="docs/images/admin-trips.png" width="49%" alt="Admin panel: list of trips with status, payment and total">
  <img src="docs/images/admin-analytics.png" width="49%" alt="Admin panel: number of trips, revenue by week and trips by status">
</p>

*Top: what customers see. Bottom: the admin panel. The data is invented.*

## What it does

- **Price before booking.** The customer picks a car class and two addresses, sees the route on a map and knows the price right away.
- **Card or cash.** Cards are charged through Stripe, cash goes to the driver. You can switch either one off.
- **Emails without your effort.** The customer gets a confirmation and a message when the trip status changes. You get a notice about every new booking.
- **Everything in one admin panel.** Assign a driver and a car to each trip. Set fares per car class, extra charges and promo codes. Approve reviews, see revenue by week.
- **Your brand, no code.** Logo, photos, home page texts, FAQ, legal pages and contacts are edited in the settings.
- **Ready for phones and search engines.** Customers can book from a phone, and the sitemap and link previews are built from your settings.

## Getting started

1. [Buy a license](https://www.ownyourwebsite.app/websites/taxi-service). The key arrives by email.
2. Follow the [deployment guide](https://www.ownyourwebsite.app/docs/deploy?project=taxi). The [environment builder](https://www.ownyourwebsite.app/env-builder?project=taxi) helps you collect the settings.
3. Create the admin account **right after the first deploy**, before you share the address: [how and why](docs/deployment.md#admin-account).

Need another design or extra features? [Order a custom version](https://www.ownyourwebsite.app/custom-order).

## Under the hood

Next.js 16 (App Router), React 19, TypeScript, PostgreSQL with Prisma, NextAuth v5 (email and password, optional Google sign-in), Stripe Checkout, Google Maps, Resend, Tailwind CSS.

- **The server sets the price.** It measures the route through the Google Routes API and never trusts a price from the browser.
- **One booking, one payment.** Double clicks, repeated webhooks and a browser coming back at the same moment still give one trip, one payment and one email. A daily job finds payments whose webhook never arrived.
- **Load tested.** One CPU core takes 10 bookings a second (36,000 an hour) without errors, 95% of them in under 0.9 s. [Results and limits](docs/scaling.md)
- **More than 130 tests** run on every push, together with type checks, lint, a production build on PostgreSQL 16 and a check that migrations match the schema.
- **Safe updates.** Migrations run during the deploy, and starter content never overwrites what the owner has edited.

## Documentation

[Deployment](docs/deployment.md) · [Card payments](docs/stripe.md) · [Email](docs/email.md) · [Capacity and scaling](docs/scaling.md)

## License and support

The code is open to read, but it is not open source: a website that uses it needs a license. One license covers one website. See [LICENSE](LICENSE).

Questions: [contact form](https://www.ownyourwebsite.app/contact) or [support@ownyourwebsite.app](mailto:support@ownyourwebsite.app).
