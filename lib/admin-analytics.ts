// File: lib/admin-analytics.ts

import { Prisma, TripStatus, type PrismaClient } from "@prisma/client";

type AnalyticsClient = Pick<PrismaClient, "trip" | "$queryRaw">;

const DAY_MS = 24 * 60 * 60 * 1000;
const REVENUE_WINDOW_MS = 56 * DAY_MS;
// Grouping every trip ever booked by address pair was the slowest query on the
// page and grew with the whole history, so popular routes cover recent trips.
export const POPULAR_ROUTES_WINDOW_DAYS = 90;
const POPULAR_ROUTES_LIMIT = 5;

const toNumber = (value: Prisma.Decimal | null | undefined) =>
  parseFloat(value?.toString() || "0");

type StatusRow = { status: TripStatus; count: number; revenue: Prisma.Decimal | null };

export async function getAdminAnalytics(client: AnalyticsClient, now = new Date()) {
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const revenueSince = new Date(now.getTime() - REVENUE_WINDOW_MS);
  const routesSince = new Date(now.getTime() - POPULAR_ROUTES_WINDOW_DAYS * DAY_MS);

  const [
    statusRows,
    tripsThisMonth,
    revenueByWeekRaw,
    popularRoutesRaw,
  ] = await Promise.all([
    // One pass over all trips gives the total, the completed count and revenue,
    // and the status chart.
    client.$queryRaw<StatusRow[]>`
      SELECT "status"::text AS status, COUNT(*)::int AS count, SUM("total") AS revenue
      FROM "Trip"
      GROUP BY "status"
      ORDER BY 1
    `,
    client.trip.count({ where: { createdAt: { gte: startOfMonth } } }),
    // "createdAt" is timestamp(3) without time zone holding UTC, so date_trunc yields UTC Monday weeks.
    // The cutoff is normalised to UTC as well so the comparison never depends on the session time zone.
    client.$queryRaw<{ week: string; revenue: Prisma.Decimal }[]>`
      SELECT to_char(date_trunc('week', "createdAt"), 'YYYY-MM-DD') AS week,
             COALESCE(SUM("total"), 0) AS revenue
      FROM "Trip"
      WHERE "status" = ${TripStatus.COMPLETED}::"TripStatus"
        AND "createdAt" >= (${revenueSince}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    client.trip.groupBy({
      by: ["pickupAddress", "dropoffAddress"],
      where: { createdAt: { gte: routesSince } },
      _count: { _all: true },
      orderBy: [
        { _count: { pickupAddress: "desc" } },
        { pickupAddress: "asc" },
        { dropoffAddress: "asc" },
      ],
      take: POPULAR_ROUTES_LIMIT,
    }),
  ]);

  const totalTrips = statusRows.reduce((sum, row) => sum + Number(row.count), 0);
  const completed = statusRows.find((row) => row.status === TripStatus.COMPLETED);
  const completedTrips = Number(completed?.count ?? 0);
  const totalRevenue = toNumber(completed?.revenue);
  const avgTripValue = completedTrips > 0 ? totalRevenue / completedTrips : 0;

  return {
    totalTrips,
    completedTrips,
    totalRevenue: parseFloat(totalRevenue.toFixed(2)),
    avgTripValue: parseFloat(avgTripValue.toFixed(2)),
    tripsThisMonth,
    tripsByStatus: statusRows.map((row) => ({
      status: row.status,
      count: Number(row.count),
    })),
    revenueByWeek: revenueByWeekRaw.map((row) => ({
      week: row.week,
      revenue: toNumber(row.revenue),
    })),
    popularRoutes: popularRoutesRaw.map((row) => ({
      name: `${row.pickupAddress} → ${row.dropoffAddress}`,
      count: row._count._all,
    })),
  };
}
