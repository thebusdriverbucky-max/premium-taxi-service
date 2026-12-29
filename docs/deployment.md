# Deployment

The [deployment guide](https://www.ownyourwebsite.app/docs/deploy?project=taxi)
leads you through hosting step by step. The
[list of settings](https://www.ownyourwebsite.app/docs/env?project=taxi) says where
to get each one, and the
[environment builder](https://www.ownyourwebsite.app/env-builder?project=taxi)
puts them together. This page explains how the template behaves during and after
a deploy.

## Admin account

**Create it right after the first deploy.**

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
not create, write to [support](mailto:support@ownyourwebsite.app) and we will
help you remove it in your database SQL editor. Afterwards, generate a new
`NEXTAUTH_SECRET` and redeploy: sessions are signed with that secret and stay
valid for up to 30 days, so rotating it is what signs out an existing
unauthorized session (all users will need to sign in again).

## Database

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

## License key

Your `LICENSE_KEY` arrives by email right after the purchase. Paste it into your
environment variables; the license needs no other setting.

The site checks the key with our license server about once an hour. If the
server cannot be reached, the site keeps working. Without a valid key visitors
see the page "License Required" instead of the site.

A license covers one domain: the first real one the site runs on, taken from
`NEXT_PUBLIC_APP_URL`. Test addresses such as `localhost`, `*.vercel.app`
and `*.netlify.app` do not count. Write to support@ownyourwebsite.app to move the
license to another domain.

## Supported versions

Use Node.js 22 (the exact tested release is recorded in `.nvmrc`) and npm 10.
Install the committed dependency graph with `npm ci`; keep `package-lock.json`
with the purchased source. The included Template CI workflow installs from the
lockfile, runs tests, TypeScript and ESLint, rehearses the production database build
contract on PostgreSQL 16, repeats the safe bootstrap, and rejects
migration/schema drift.

`AGENTS.md` is written by Next.js itself: it tells AI coding tools to read the
documentation of the installed version, which is newer than what they learned.

## Run it on your computer

You need Node.js 22, a PostgreSQL database for development, a license key and
Google Maps keys.

```sh
cp .env.example .env          # fill in the values, see the comments inside
npm ci                        # after .env: Prisma looks for the file here
npx prisma migrate deploy     # creates the tables
npm run db:bootstrap          # adds the starter settings, pages and tariff
npm run dev                   # http://localhost:3000
```

In `.env`, set `NEXT_PUBLIC_APP_URL=http://localhost:3000` and delete the example
values of services you don't use, such as `sk_live_...` and `re_...`.
