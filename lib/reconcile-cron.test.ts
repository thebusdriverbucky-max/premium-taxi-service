import assert from "node:assert/strict";
import test from "node:test";

import { PaymentMethod, PaymentStatus, Prisma, TripStatus, type Trip } from "@prisma/client";

import * as reconciliation from "./stripe-trip-reconciliation";
import { loadIsolated } from "./test-support/load-isolated";

process.env.STRIPE_DEPLOYMENT_ID = "taxi-test";

const DAY = 24 * 60 * 60 * 1000;
const CRON_SECRET = "cron-secret-for-isolated-test";

// A small in-memory evaluator for the Prisma filters the cron and the
// settlement helpers use (equality, in, notIn, not, gte, lt, OR).
function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (key === "OR") return (condition as Record<string, unknown>[]).some((w) => matchesWhere(row, w));
    const value = row[key];
    const isDate = Object.prototype.toString.call(condition) === "[object Date]";
    if (condition === null || typeof condition !== "object" || isDate) return value === condition;
    const c = condition as { in?: unknown[]; notIn?: unknown[]; not?: unknown; gte?: Date; lt?: Date };
    if (c.in && !c.in.includes(value)) return false;
    if (c.notIn && c.notIn.includes(value)) return false;
    if ("not" in c && (c.not === null ? value === null : value === c.not)) return false;
    if (c.gte !== undefined && !((value as Date) >= c.gte)) return false;
    if (c.lt !== undefined && !((value as Date) < c.lt)) return false;
    return true;
  });
}

function cardTrip(id: string, overrides: Partial<Trip>): Trip {
  return {
    id,
    total: new Prisma.Decimal("42.50"),
    currency: "EUR",
    status: TripStatus.PENDING,
    paymentMethod: PaymentMethod.STRIPE,
    paymentStatus: PaymentStatus.UNPAID,
    stripeCheckoutSessionId: `cs_${id}`,
    stripePaymentIntentId: null,
    paidAmount: null,
    paidAt: null,
    refundedAmount: new Prisma.Decimal(0),
    refundedAt: null,
    ...overrides,
  } as Trip;
}

test("cron candidates are recent unresolved card checkouts, never expired ones", () => {
  const now = new Date();
  const where = reconciliation.reconciliationCandidatesWhere(now) as Record<string, unknown>;
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const cases: [string, Partial<Trip>, boolean][] = [
    ["unpaid yesterday", { paymentStatus: PaymentStatus.UNPAID, createdAt: ago(DAY) }, true],
    ["pending today", { paymentStatus: PaymentStatus.PENDING, createdAt: ago(60_000) }, true],
    ["declined, session open", { paymentStatus: PaymentStatus.FAILED, status: TripStatus.PENDING, createdAt: ago(3_600_000) }, true],
    ["expired session", { paymentStatus: PaymentStatus.FAILED, status: TripStatus.CANCELLED, createdAt: ago(2 * DAY) }, false],
    ["unpaid, older than the window", { paymentStatus: PaymentStatus.UNPAID, createdAt: ago(8 * DAY) }, false],
    ["paid", { paymentStatus: PaymentStatus.PAID, status: TripStatus.CONFIRMED, createdAt: ago(DAY) }, false],
    ["no Checkout Session", { stripeCheckoutSessionId: null, createdAt: ago(DAY) }, false],
    ["cash", { paymentMethod: PaymentMethod.CASH, paymentStatus: PaymentStatus.PENDING, createdAt: ago(DAY) }, false],
  ];
  for (const [name, overrides, expected] of cases) {
    const row = cardTrip("t", overrides) as unknown as Record<string, unknown>;
    assert.equal(matchesWhere(row, where), expected, name);
  }
});

test("abandoned checkouts no longer starve a paid trip whose webhook and browser return were lost", async () => {
  const now = Date.now();
  const at = (ms: number) => new Date(now - ms);
  const trips = new Map<string, Trip & { createdAt: Date; updatedAt: Date }>();
  const add = (trip: Trip, ageMs: number) =>
    trips.set(trip.id, { ...trip, createdAt: at(ageMs), updatedAt: at(ageMs) });

  // Sixty abandoned checkouts (expired sessions) that sort before the paid trip.
  for (let i = 0; i < 30; i++) {
    add(cardTrip(`old${i}`, { paymentStatus: PaymentStatus.FAILED, status: TripStatus.CANCELLED }), (30 + i) * DAY);
    add(cardTrip(`recent${i}`, { paymentStatus: PaymentStatus.FAILED, status: TripStatus.CANCELLED }), 2 * DAY + i * 60_000);
  }
  add(cardTrip("stuck", {}), DAY);

  const sessions: Record<string, unknown> = {};
  for (const id of trips.keys()) {
    sessions[`cs_${id}`] = {
      id: `cs_${id}`,
      object: "checkout.session",
      status: id === "stuck" ? "complete" : "expired",
      payment_status: id === "stuck" ? "paid" : "unpaid",
      amount_total: 4_250,
      currency: "eur",
      payment_intent: id === "stuck" ? "pi_stuck" : null,
      client_reference_id: id,
      metadata: { tripId: id, deploymentId: "taxi-test" },
    };
  }

  const tripDelegate = {
    async findMany(args: { where: Record<string, unknown>; orderBy: { updatedAt: "asc" }; take: number }) {
      return [...trips.values()]
        .filter((trip) => matchesWhere(trip as unknown as Record<string, unknown>, args.where))
        .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
        .slice(0, args.take)
        .map((trip) => ({ id: trip.id, stripeCheckoutSessionId: trip.stripeCheckoutSessionId }));
    },
    async findUnique(args: { where: { id: string } }) {
      const trip = trips.get(args.where.id);
      return trip ? { ...trip } : null;
    },
    async updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }) {
      const trip = trips.get(args.where.id as string);
      if (!trip || !matchesWhere(trip as unknown as Record<string, unknown>, args.where)) return { count: 0 };
      trips.set(trip.id, { ...trip, ...args.data, updatedAt: new Date() } as typeof trip);
      return { count: 1 };
    },
  };
  const tx = { trip: tripDelegate, bookingEmailDelivery: { upsert: async () => ({}) } };

  const route = loadIsolated("app/api/cron/reconcile-stripe/route.ts", {
    "next/server": { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    "@/lib/booking-email-outbox": {
      deliverPendingBookingEmails: async () => ({ checked: 0, sent: 0, alreadySent: 0, skipped: 0, failed: 0 }),
    },
    "@/lib/db": { db: { trip: tripDelegate, $transaction: async (run: (client: typeof tx) => unknown) => run(tx) } },
    "@/lib/stripe": {
      isStripeConfigured: () => true,
      getStripe: () => ({ checkout: { sessions: { retrieve: async (id: string) => sessions[id] } } }),
    },
    "@/lib/stripe-trip-reconciliation": reconciliation,
    "@/lib/trip-settlement": { ABANDONED_CHECKOUT_TRIP_MS: 3_600_000, releaseAbandonedCheckoutTrips: async () => 0 },
  }, { process: { env: { CRON_SECRET } } });

  const response = await route.GET({ headers: { get: () => `Bearer ${CRON_SECRET}` } });

  assert.equal(response.status, 200);
  assert.equal(trips.get("stuck")?.paymentStatus, PaymentStatus.PAID, "the paid trip is settled in the first run");
  assert.equal(trips.get("stuck")?.status, TripStatus.CONFIRMED);
  assert.equal(JSON.parse(JSON.stringify(response.body)).payments.checked, 1);
});
