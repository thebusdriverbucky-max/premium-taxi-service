import assert from "node:assert/strict";
import test from "node:test";
import { safeCallbackUrl } from "./safe-callback-url";

const SITE = "https://taxi.example.test";

test("after signing in people get to the page they asked for", () => {
  for (const [asked, page] of [
    [null, "/"],
    ["", "/"],
    ["/trips?page=2#last", "/trips?page=2#last"],
    [`${SITE}/admin/trips?status=PENDING`, "/admin/trips?status=PENDING"], // what next-auth writes
    [SITE, "/"],
  ] as const) {
    assert.equal(safeCallbackUrl(asked, SITE), SITE + page, String(asked));
  }
});

test("a link can lead neither to another site nor to a script", () => {
  for (const value of [
    "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "\\\\evil.example",
    `${SITE}.evil.example`, `${SITE}@evil.example`, `${SITE}:444`, "http://taxi.example.test/", "https:evil.example",
    "javascript:alert(1)", " JavaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", `blob:${SITE}/1`, "http://[",
  ]) {
    assert.equal(new URL(safeCallbackUrl(value, SITE), SITE).origin, SITE, value);
    assert.doesNotMatch(safeCallbackUrl(value, SITE), /script/i, value);
  }
  // Read as a path these are pages of this site, but on their own they name another one.
  for (const value of ["/.//evil.example", "/x/..//evil.example", `${SITE}//evil.example`]) {
    assert.equal(safeCallbackUrl(value, SITE), `${SITE}//evil.example`, value);
  }
});
