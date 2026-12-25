import assert from "node:assert/strict";
import test from "node:test";
import * as zod from "zod";

import { loadIsolated } from "./test-support/load-isolated";
import { shouldPollTrip, TRIP_MAX_POLLS } from "./trip-status-polling";

test("trip page polls only while a card payment can still settle", () => {
  const card = { paymentMethod: "STRIPE", status: "PENDING" };

  assert.equal(shouldPollTrip({ ...card, paymentStatus: "UNPAID" }, 0), true);
  assert.equal(shouldPollTrip({ ...card, paymentStatus: "PENDING" }, 0), true);
  assert.equal(shouldPollTrip({ ...card, paymentStatus: "FAILED" }, 0), true, "a declined attempt can still be paid");

  assert.equal(shouldPollTrip({ ...card, paymentStatus: "PAID" }, 0), false);
  assert.equal(shouldPollTrip({ ...card, paymentStatus: "REFUNDED" }, 0), false);
  assert.equal(shouldPollTrip({ ...card, paymentStatus: "PARTIALLY_REFUNDED" }, 0), false);
  assert.equal(
    shouldPollTrip({ paymentMethod: "STRIPE", status: "CANCELLED", paymentStatus: "FAILED" }, 0),
    false,
    "an expired Checkout Session never settles",
  );
});

test("cash trips never poll: their payment status stays pending until the ride", () => {
  for (const status of ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED"]) {
    assert.equal(shouldPollTrip({ paymentMethod: "CASH", status, paymentStatus: "PENDING" }, 0), false);
  }
  assert.equal(shouldPollTrip({ status: "PENDING", paymentStatus: "PENDING" }, 0), false, "unknown method");
  assert.equal(shouldPollTrip(null, 0), false);
});

test("polling stops after a bounded number of attempts", () => {
  const awaiting = { paymentMethod: "STRIPE", status: "PENDING", paymentStatus: "UNPAID" };
  assert.equal(shouldPollTrip(awaiting, TRIP_MAX_POLLS - 1), true);
  assert.equal(shouldPollTrip(awaiting, TRIP_MAX_POLLS), false);
  assert.ok(TRIP_MAX_POLLS * 3 <= 180, "the window stays within a few minutes");
});

test("a guest's limited trip view carries the payment method, price and trip size, not personal data", async () => {
  const trip = {
    id: "trip-guest",
    tripNumber: "#2026-000042",
    userId: null,
    status: "PENDING",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    basePrice: "42.00",
    discountAmount: "3.50",
    total: "38.50",
    currency: "EUR",
    passengerCount: 2,
    pickupDateTime: new Date("2027-01-10T08:00:00.000Z"),
    scheduledAt: new Date("2027-01-10T08:00:00.000Z"),
    flightNumber: "CY123",
    notes: "Gate code 1234",
    driverName: "Driver",
    driverPhone: "+357 99 111111",
    passengerEmail: "guest@example.org",
    passengerName: "Guest Passenger",
    passengerPhone: "+357 99 000000",
    pickupAddress: "Home address",
    dropoffAddress: "Larnaca International Airport",
    stripeCheckoutSessionId: null,
    tariffPlan: { name: "Standard" },
    vehicle: null,
  };
  const route = loadIsolated("app/api/trips/[id]/route.ts", {
    "@/lib/auth": { auth: async () => null },
    "@/lib/db": { db: { trip: { findUnique: async () => trip } } },
    "next/server": { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    "@/lib/email-templates": {},
    "@/lib/email": {},
    zod,
  });

  const response = await route.GET(
    { nextUrl: { searchParams: new URLSearchParams() } },
    { params: Promise.resolve({ id: trip.id }) },
  );

  assert.equal(response.status, 200);
  // The route runs in an isolated VM realm, so compare plain JSON.
  assert.deepEqual(JSON.parse(JSON.stringify(response.body)), {
    id: "trip-guest",
    tripNumber: "#2026-000042",
    status: "PENDING",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    basePrice: "42.00",
    discountAmount: "3.50",
    total: "38.50",
    currency: "EUR",
    passengerCount: 2,
    pickupDateTime: "2027-01-10T08:00:00.000Z",
    tariffPlan: { name: "Standard" },
  });
});
