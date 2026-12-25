import assert from 'node:assert/strict';
import test from 'node:test';
import * as zod from 'zod';
import * as faqValidation from './validations/faq';
import * as cmsValidation from './cms-validation';
import * as validationErrors from './validation-errors';
import { loadIsolated } from './test-support/load-isolated';

// /faq and the other public CMS pages are prerendered at build time. Without a
// revalidation an admin's edits never reach the public page until a redeploy.
const FAQ_ID = 'ckfaqitem0000000000000001';

function loadFaqRoutes(role: string | null) {
  const revalidated: unknown[][] = [];
  const writes: string[] = [];
  const dependencies = {
    '@/lib/auth': { auth: async () => (role ? { user: { role } } : null) },
    '@/lib/db': { db: { faqItem: {
      create: async ({ data }: any) => { writes.push('create'); return { id: FAQ_ID, ...data }; },
      update: async ({ data }: any) => { writes.push('update'); return { id: FAQ_ID, ...data }; },
      delete: async () => { writes.push('delete'); },
    } } },
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    'next/cache': { revalidatePath: (...args: unknown[]) => { revalidated.push(args); } },
    '@/lib/validations/faq': faqValidation,
    zod,
  };
  return {
    list: loadIsolated('app/api/faq/route.ts', dependencies),
    item: loadIsolated('app/api/faq/[id]/route.ts', dependencies),
    revalidated,
    writes,
  };
}

const jsonRequest = (body: unknown) => ({ json: async () => body });

test('admin FAQ create, update and delete revalidate the prerendered /faq page', async () => {
  const routes = loadFaqRoutes('ADMIN');
  const params = { params: Promise.resolve({ id: FAQ_ID }) };

  assert.equal((await routes.list.POST(jsonRequest({ question: 'Do you take cards?', answer: 'Yes.' }))).status, 201);
  assert.equal((await routes.item.PATCH(jsonRequest({ isVisible: false }), params)).status, 200);
  assert.equal((await routes.item.DELETE(jsonRequest(null), params)).status, 200);

  assert.deepEqual(routes.writes, ['create', 'update', 'delete']);
  assert.deepEqual(JSON.parse(JSON.stringify(routes.revalidated)), [['/faq'], ['/faq'], ['/faq']]);
});

test('rejected FAQ writes do not revalidate anything', async () => {
  const guest = loadFaqRoutes(null);
  assert.equal((await guest.list.POST(jsonRequest({ question: 'Q', answer: 'A' }))).status, 403);
  assert.equal((await guest.item.DELETE(jsonRequest(null), { params: Promise.resolve({ id: FAQ_ID }) })).status, 403);

  const admin = loadFaqRoutes('ADMIN');
  assert.equal((await admin.list.POST(jsonRequest({ question: '', answer: 'A' }))).status, 400);
  assert.equal((await admin.item.PATCH(jsonRequest({}), { params: Promise.resolve({ id: FAQ_ID }) })).status, 400);

  assert.deepEqual(guest.writes.concat(admin.writes), []);
  assert.equal(guest.revalidated.length + admin.revalidated.length, 0);
});

test('creating missing CMS pages from the admin revalidates the public pages', async () => {
  const revalidated: unknown[][] = [];
  const created: string[] = [];
  const cms = loadIsolated('app/actions/cms.ts', {
    '@/lib/db': { db: { contentPage: { upsert: async ({ where }: any) => { created.push(where.slug); } } } },
    '@/lib/require-admin': { requireAdmin: async () => {} },
    'next/cache': { revalidatePath: (...args: unknown[]) => { revalidated.push(args); } },
    '@/lib/cms-validation': cmsValidation,
    '@/lib/validation-errors': validationErrors,
    zod,
  });

  assert.equal((await cms.createMissingCMSPages()).success, true);
  assert.ok(created.includes('faq'));
  assert.deepEqual(JSON.parse(JSON.stringify(revalidated)), [['/', 'layout']]);
});
