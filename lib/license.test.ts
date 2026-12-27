import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { NextRequest } from 'next/server';
import { loadIsolated } from './test-support/load-isolated';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const yes = async () => Response.json({ valid: true, product: 'neo-taxi' });
const no = async () => Response.json({ valid: false, reason: 'revoked' });
const down = async () => { throw new TypeError('fetch failed'); };

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => mock.timers.reset());

/** Lets finished answers arrive; the clock stands still. */
const settle = () => new Promise((done) => setImmediate(done));

/** A freshly started site. `server` is what the license server does and can be replaced. */
function startSite(server: () => Promise<Response>, key = 'my-key') {
  const site = {
    server,
    questions: [] as any[],
    background: [] as Promise<unknown>[],
    patience: 0,
    /** Opens a page: true = the site, false = "License Required", undefined = still waiting. */
    async visit() {
      let opened: boolean | undefined;
      void isLicensed((work: Promise<unknown>) => site.background.push(work)).then((answer: boolean) => { opened = answer; });
      await settle();
      return { get opened() { return opened; } };
    },
  };
  const { isLicensed } = loadIsolated('lib/license.ts', {}, {
    process: { env: { LICENSE_KEY: key, NEXT_PUBLIC_APP_URL: 'https://www.client.test' } },
    fetch: (url: string, init: any) => { site.questions.push({ url, ...JSON.parse(init.body) }); return site.server(); },
    AbortSignal: { timeout: (ms: number) => { site.patience = ms; } },
    setTimeout, Date,
  });
  return site;
}

test('without a key the site is closed and nobody is asked', async () => {
  for (const key of ['', '  ']) {
    const site = startSite(yes, key);
    assert.equal((await site.visit()).opened, false);
    assert.equal(site.questions.length, 0);
  }
});

test('a good license is asked about once an hour, and nobody waits for the renewal', async () => {
  const site = startSite(yes);
  assert.equal((await site.visit()).opened, true);
  assert.deepEqual(site.questions, [{ url: 'https://license-server-phi-eight.vercel.app/api/validate', key: 'my-key', product: 'neo-taxi', domain: 'https://www.client.test' }]);

  mock.timers.tick(59 * MINUTE);
  await site.visit();
  assert.equal(site.questions.length, 1);

  mock.timers.tick(MINUTE);
  site.server = () => new Promise(() => {});
  assert.equal((await site.visit()).opened, true);
  assert.equal((await site.visit()).opened, true);
  assert.equal(site.questions.length, 2, 'two visitors share one question');
});

test('a revoked license closes the site within the hour, a returned one opens it within a minute', async () => {
  const site = startSite(yes);
  await site.visit();
  site.server = no;
  mock.timers.tick(60 * MINUTE);
  await site.visit();
  assert.equal((await site.visit()).opened, false);

  site.server = yes;
  assert.equal((await site.visit()).opened, false);
  mock.timers.tick(MINUTE);
  assert.equal((await site.visit()).opened, true);
});

test('an outage does not close a paid site, and the next question comes five minutes later', async () => {
  for (const outage of [
    down,
    async () => Response.json({ valid: false, error: 'database' }, { status: 503 }),
    async () => new Response('<html>Not found</html>', { status: 404 }),
    async () => Response.json({ error: 'too many requests' }, { status: 429 }),
  ]) {
    const site = startSite(outage);
    assert.equal((await site.visit()).opened, true);
    mock.timers.tick(5 * MINUTE - 1);
    assert.equal((await site.visit()).opened, true);
    assert.equal(site.questions.length, 1);
    mock.timers.tick(1);
    await site.visit();
    assert.equal(site.questions.length, 2);
  }
});

test('an outage does not open a revoked site', async () => {
  const site = startSite(no);
  assert.equal((await site.visit()).opened, false);
  site.server = down;
  for (let minute = 0; minute < 10; minute++) {
    mock.timers.tick(MINUTE);
    assert.equal((await site.visit()).opened, false);
  }
});

test('a slow server costs a visitor three seconds at most, and its late answer counts', async () => {
  let answer = (_: Response) => {};
  const site = startSite(() => new Promise((done) => { answer = done; }));
  const visitor = await site.visit();
  mock.timers.tick(3 * SECOND - 1);
  await settle();
  assert.equal(visitor.opened, undefined, 'still waiting');
  mock.timers.tick(1);
  await settle();
  assert.equal(visitor.opened, true);

  // After a quiet night the server itself needs three seconds to wake up.
  assert.ok(site.patience >= 10 * SECOND);
  assert.equal(site.background.length, 1, 'the question goes on after the page has been sent');
  answer(await no());
  await settle();
  assert.equal((await site.visit()).opened, false);
  assert.equal(site.questions.length, 1);
});

test('proxy: only the admin gets into /admin, on the very first visit as well, and no license closes everything but the exceptions', async () => {
  const saved = { ...process.env };
  const { fetch } = globalThis;
  Object.assign(process.env, { LICENSE_KEY: 'my-key', NEXTAUTH_SECRET: 'test-secret-at-least-32-characters-long' });
  let server = yes;
  globalThis.fetch = () => server();
  try {
    const { default: proxy } = await import('../proxy');
    const open = async (path: string) => {
      const response: Response = await proxy(new NextRequest(`http://localhost:3000${path}`), { waitUntil() {} } as any);
      return new URL(response.headers.get('location') ?? path, 'http://localhost:3000').pathname;
    };
    assert.equal(await open('/admin/trips'), '/login');
    assert.equal(await open('/booking'), '/booking');

    server = no;
    mock.timers.tick(60 * MINUTE);
    await open('/');
    await settle();
    for (const path of ['/', '/booking', '/admin', '/api/trips', '/license-required-not']) assert.equal(await open(path), '/license-required', path);
    for (const path of ['/license-required', '/api/auth/session', '/api/stripe/webhooks']) assert.equal(await open(path), path);
  } finally {
    globalThis.fetch = fetch;
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
  }
});
