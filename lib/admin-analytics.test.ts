import assert from "node:assert/strict";
import test from "node:test";

import { Prisma } from "@prisma/client";

import * as jsx from "react/jsx-runtime";

import { getAdminAnalytics, POPULAR_ROUTES_WINDOW_DAYS } from "./admin-analytics";
import { loadIsolated } from "./test-support/load-isolated";

type AnalyticsClient = Parameters<typeof getAdminAnalytics>[0];

const NOW = new Date("2026-10-26T13:55:00.000Z");

type StatusRow = { status: string; count: number; revenue: Prisma.Decimal | null };

function createClient(overrides: {
  statusRows?: StatusRow[];
  revenueRows?: { week: string; revenue: Prisma.Decimal }[];
  routeRows?: { pickupAddress: string; dropoffAddress: string; _count: { _all: number } }[];
  onCall?: (name: string) => Promise<void>;
} = {}) {
  const calls: Record<string, unknown[]> = {};
  const record = async (name: string, arg?: unknown) => {
    (calls[name] ??= []).push(arg);
    await overrides.onCall?.(name);
  };

  const client = {
    trip: {
      count: async (arg?: unknown) => {
        await record("count", arg);
        return 7;
      },
      aggregate: async (arg: unknown) => {
        await record("aggregate", arg);
        throw new Error("aggregate must not be used: totals come from the status pass");
      },
      groupBy: async (arg: { by: string[] }) => {
        await record(`groupBy:${arg.by.join(",")}`, arg);
        return overrides.routeRows ?? [];
      },
    },
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join("?");
      if (/GROUP BY "status"/.test(sql)) {
        await record("queryRaw:status", { sql, values });
        return overrides.statusRows ?? [
          { status: "COMPLETED", count: 3, revenue: new Prisma.Decimal("10.01") },
          { status: "PENDING", count: 39, revenue: new Prisma.Decimal("500.00") },
        ];
      }
      await record("queryRaw:revenue", { sql, values });
      return overrides.revenueRows ?? [];
    },
  };

  return { client: client as unknown as AnalyticsClient, calls };
}

test("getAdminAnalytics keeps the response shape, number types and rounding", async () => {
  const { client } = createClient({
    revenueRows: [
      { week: "2026-10-12", revenue: new Prisma.Decimal("1234.50") },
      { week: "2026-10-19", revenue: new Prisma.Decimal("0") },
    ],
    routeRows: [
      { pickupAddress: "Airport", dropoffAddress: "Hotel", _count: { _all: 9 } },
      { pickupAddress: "Hotel", dropoffAddress: "Airport", _count: { _all: 4 } },
    ],
  });

  const result = await getAdminAnalytics(client, NOW);

  assert.deepEqual(result, {
    totalTrips: 42,
    completedTrips: 3,
    totalRevenue: 10.01,
    avgTripValue: 3.34,
    tripsThisMonth: 7,
    tripsByStatus: [
      { status: "COMPLETED", count: 3 },
      { status: "PENDING", count: 39 },
    ],
    revenueByWeek: [
      { week: "2026-10-12", revenue: 1234.5 },
      { week: "2026-10-19", revenue: 0 },
    ],
    popularRoutes: [
      { name: "Airport → Hotel", count: 9 },
      { name: "Hotel → Airport", count: 4 },
    ],
  });
});

test("getAdminAnalytics returns zeros when there are no completed trips", async () => {
  const { client } = createClient({
    statusRows: [{ status: "PENDING", count: 2, revenue: null }],
  });

  const result = await getAdminAnalytics(client, NOW);

  assert.equal(result.totalTrips, 2);
  assert.equal(result.completedTrips, 0);
  assert.equal(result.totalRevenue, 0);
  assert.equal(result.avgTripValue, 0);
  assert.deepEqual(result.revenueByWeek, []);
  assert.deepEqual(result.popularRoutes, []);

  const empty = await getAdminAnalytics(createClient({ statusRows: [] }).client, NOW);
  assert.equal(empty.totalTrips, 0);
  assert.deepEqual(empty.tripsByStatus, []);
});

test("getAdminAnalytics reads all trips once and bounds popular routes to a recent window", async () => {
  const { client, calls } = createClient();

  await getAdminAnalytics(client, NOW);

  const [{ sql: statusSql }] = calls["queryRaw:status"] as { sql: string }[];
  assert.match(statusSql, /COUNT\(\*\)/);
  assert.match(statusSql, /SUM\("total"\)/);
  assert.doesNotMatch(statusSql, /WHERE/, "the status pass covers every trip");
  assert.equal(calls.aggregate, undefined);
  assert.equal(calls["groupBy:status"], undefined);
  assert.deepEqual(calls.count, [{ where: { createdAt: { gte: new Date(2026, 9, 1) } } }], "only the month count remains");

  assert.equal(POPULAR_ROUTES_WINDOW_DAYS, 90);
  assert.deepEqual(calls["groupBy:pickupAddress,dropoffAddress"], [
    {
      by: ["pickupAddress", "dropoffAddress"],
      where: { createdAt: { gte: new Date("2026-07-28T13:55:00.000Z") } },
      _count: { _all: true },
      orderBy: [
        { _count: { pickupAddress: "desc" } },
        { pickupAddress: "asc" },
        { dropoffAddress: "asc" },
      ],
      take: 5,
    },
  ]);

  const [{ sql, values }] = calls["queryRaw:revenue"] as { sql: string; values: unknown[] }[];
  assert.match(sql, /date_trunc\('week', "createdAt"\)/);
  assert.match(sql, /SUM\("total"\)/);
  assert.equal(values[0], "COMPLETED");
  assert.deepEqual(values[1], new Date("2026-08-31T13:55:00.000Z"));
});

test("getAdminAnalytics runs its queries in parallel", async () => {
  const expectedQueries = 4;
  let started = 0;
  let release!: () => void;
  const allStarted = new Promise<void>((resolve) => {
    release = resolve;
  });

  const { client } = createClient({
    onCall: async () => {
      started += 1;
      if (started === expectedQueries) release();
      await allStarted;
    },
  });

  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("queries did not start concurrently")), 1000).unref();
  });

  await Promise.race([getAdminAnalytics(client, NOW), timeout]);
  assert.equal(started, expectedQueries);
});

test("a reload of the analytics page waits for the session instead of leaving", () => {
  const open = (session: object | null, status: string) => {
    const redirects: string[] = [];
    const page = loadIsolated("app/(dashboard)/admin/analytics/page.tsx", {
      react: { useState: (initial: unknown) => [initial, () => {}], useEffect() {} },
      "react/jsx-runtime": jsx,
      "next-auth/react": { useSession: () => ({ data: session, status }) },
      "next/navigation": { redirect: (url: string) => { redirects.push(url); } },
      recharts: {},
    });
    page.default();
    return redirects;
  };

  assert.deepEqual(open(null, "loading"), []);
  assert.deepEqual(open({ user: { role: "ADMIN" } }, "authenticated"), []);
  assert.deepEqual(open({ user: { role: "CUSTOMER" } }, "authenticated"), ["/"]);
  assert.deepEqual(open(null, "unauthenticated"), ["/"]);
});
