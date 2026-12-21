import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { loadIsolated } from './test-support/load-isolated';

// Public routes that call getPageBySlug('<slug>') render notFound() until that
// CMS page exists, so a fresh install must get each of them from the bootstrap.
function cmsPageSlugs(dir = 'app'): string[] {
  const slugs: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) slugs.push(...cmsPageSlugs(path));
    else if (entry.name === 'page.tsx') {
      for (const match of readFileSync(path, 'utf8').matchAll(/getPageBySlug\(\s*['"]([\w-]+)['"]\s*\)/g)) slugs.push(match[1]);
    }
  }
  return slugs;
}

async function runBootstrap() {
  const pageUpserts: any[] = [];
  let exitCode: number | undefined;
  await new Promise<void>((done) => {
    class PrismaClient {
      storeSettings = { findFirst: async () => ({ id: 'settings' }), upsert: async () => {} };
      contentPage = { upsert: async (args: any) => { pageUpserts.push(JSON.parse(JSON.stringify(args))); } };
      faqItem = { findFirst: async () => ({ id: 'faq-item' }), upsert: async () => {} };
      tariffPlan = { findFirst: async () => ({ id: 'tariff' }), upsert: async () => {} };
      async $disconnect() { done(); }
    }
    loadIsolated('prisma/seed.ts', { '@prisma/client': { PrismaClient } }, {
      process: { env: {}, exit(code: number) { exitCode = code; } },
    });
  });
  return { pageUpserts, exitCode };
}

test('bootstrap creates every CMS page a public route needs, so /faq and /contact do not 404 on a fresh install', async () => {
  const needed = cmsPageSlugs();
  assert.ok(needed.includes('faq') && needed.includes('contact'), 'route scan found the CMS-backed pages');

  const { pageUpserts, exitCode } = await runBootstrap();
  assert.equal(exitCode, undefined);
  const seeded = new Set(pageUpserts.map((args) => args.where.slug));
  for (const slug of needed) assert.ok(seeded.has(slug), `bootstrap must create the "${slug}" page`);
});

test('bootstrap pages are visible and never overwrite owner edits on repeat deploys', async () => {
  const { pageUpserts } = await runBootstrap();
  assert.ok(pageUpserts.length > 0);
  for (const args of pageUpserts) {
    assert.deepEqual(args.update, {});
    assert.equal(args.create.slug, args.where.slug);
    assert.equal(args.create.isVisible, true);
    assert.ok(args.create.title.trim() && args.create.content.trim());
  }
});
