import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

// The address of the site can come from three settings with the same value.
const settings = ["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SITE_URL", "NEXTAUTH_URL"];
const saved = new Map(settings.map((name) => [name, process.env[name]]));

beforeEach(() => settings.forEach((name) => delete process.env[name]));
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test("robots.txt and the sitemap carry the owner's address, whichever setting holds it", () => {
  for (const name of settings) {
    process.env[name] = "https://taxi.example.test/";
    assert.equal(robots().sitemap, "https://taxi.example.test/sitemap.xml", name);
    const addresses = sitemap().map((page) => page.url);
    assert.equal(addresses[0], "https://taxi.example.test", name);
    assert.ok(addresses.includes("https://taxi.example.test/booking"), name);
    delete process.env[name];
  }
});

test("without an address no other domain is named", () => {
  for (const value of ["", "yourdomain", "javascript:alert(1)"]) {
    process.env.NEXT_PUBLIC_APP_URL = value;
    assert.equal(robots().sitemap, undefined);
    assert.deepEqual(sitemap(), []);
  }
});

test("search engines may load the styles and scripts, but not the private pages", () => {
  const rules = robots().rules;
  assert.ok(!Array.isArray(rules));
  assert.deepEqual(rules.disallow, ["/admin", "/api", "/dashboard"]);
});
