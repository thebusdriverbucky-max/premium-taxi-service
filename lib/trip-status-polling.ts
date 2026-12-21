// The trip page re-fetches the trip only while a card payment can still
// settle (the Stripe webhook or the browser-return confirmation is pending),
// and only for a bounded time. Cash trips and settled, refunded or expired
// payments do not change on their own, so polling them would only add
// requests and keep the database from scaling to zero.
export const TRIP_POLL_INTERVAL_MS = 3_000;
// About two minutes. Reloading the page starts a new polling window.
export const TRIP_MAX_POLLS = 40;

interface PolledTrip {
  status?: string | null;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
}

export function shouldPollTrip(
  trip: PolledTrip | null | undefined,
  pollsSoFar: number,
): boolean {
  if (!trip || pollsSoFar >= TRIP_MAX_POLLS) return false;
  if (trip.paymentMethod !== "STRIPE") return false;
  if (trip.paymentStatus === "UNPAID" || trip.paymentStatus === "PENDING") return true;
  // A declined attempt can still be paid in the same open Checkout Session.
  return trip.paymentStatus === "FAILED" && trip.status === "PENDING";
}
