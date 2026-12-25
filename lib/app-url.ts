/**
 * Public address of the site without a trailing slash. All of these settings
 * hold the same address; NEXT_PUBLIC_APP_URL is the main one. Returns null when
 * none is set, so callers leave the link out instead of guessing a domain.
 */
export function getAppBaseUrl(): string | null {
  const address = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXTAUTH_URL ||
    ""
  ).trim();
  return /^https?:\/\/\S+$/i.test(address) ? address.replace(/\/+$/, "") : null;
}
