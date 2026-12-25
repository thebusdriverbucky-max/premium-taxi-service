import assert from 'node:assert/strict';
import test from 'node:test';
import * as jsx from 'react/jsx-runtime';
import { redirect, unstable_rethrow } from 'next/navigation';
import * as zod from 'zod';

import { loadIsolated } from './test-support/load-isolated';

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const stored = {
  id: 'user-1', name: 'Ann', email: 'ann@example.test', role: 'CUSTOMER',
  password: 'stored-hash', createdAt: new Date('2026-03-01T10:00:00.000Z'),
};
/** Answers like Prisma: with `select` only the named columns, otherwise the whole row. */
const pick = (row: Record<string, unknown>, select?: Record<string, boolean>) =>
  select ? Object.fromEntries(Object.keys(select).map(key => [key, row[key]])) : row;

/** Runs a component without a browser. `state` holds its useState values in order. */
function component(file: string, name: string, dependencies: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const state: unknown[] = [];
  let cursor = 0;
  const loaded = loadIsolated(file, {
    react: { useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], (next: unknown) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
    } },
    'react/jsx-runtime': jsx,
    '@/components/ui/Button': { Button: 'button' },
    '@/components/ui/Input': { Input: 'input' },
    ...dependencies,
  }, globals);
  return { state, render: (props: object = {}) => { cursor = 0; return loaded[name](props); } };
}

function findAll(tree: any, type: string): any[] {
  if (Array.isArray(tree)) return tree.flatMap(node => findAll(node, type));
  if (!tree || typeof tree !== 'object') return [];
  return [...(tree.type === type ? [tree] : []), ...findAll(tree.props?.children, type)];
}

/** What the browser gets when a server action ends with a redirect. */
function redirected(url: string): unknown {
  try {
    return redirect(url);
  } catch (error) {
    return error;
  }
}

function pressDelete(result: unknown) {
  const alerts: string[] = [];
  const page = component('app/profile/profile-actions.tsx', 'ProfileActions', {
    'next-auth/react': { signOut: () => assert.fail('nobody asked to sign out') },
    'next/navigation': { unstable_rethrow },
    './actions': { deleteAccount: async () => { throw result; } },
  }, { window: { confirm: () => true }, alert: (text: string) => alerts.push(text) });
  const button = findAll(page.render(), 'button').at(-1);
  return { alerts, pressed: button.props.onClick() as Promise<void> };
}

test('a finished account deletion goes on to the home page and is not reported as failed', async () => {
  const home = redirected('/');
  const { alerts, pressed } = pressDelete(home);
  await assert.rejects(pressed, error => error === home, 'the redirect belongs to Next.js');
  assert.deepEqual(alerts, []);
});

test('a deletion that really failed is reported', async () => {
  const { alerts, pressed } = pressDelete(new Error('no connection'));
  await pressed;
  assert.deepEqual(alerts, ['Failed to delete account']);
});

function profileActions(options: { user?: object | null; session?: object | null; passwordMatches?: boolean } = {}) {
  const writes: any[] = [];
  const { user = stored, session = { user: { id: stored.id } }, passwordMatches = true } = options;
  const actions = loadIsolated('app/profile/actions.ts', {
    '@/lib/auth': { auth: async () => session, signOut: async () => assert.fail('nobody asked to sign out') },
    '@/lib/db': { db: { user: { findUnique: async () => user, update: async ({ data }: any) => { writes.push(data); } } } },
    bcryptjs: { __esModule: true, default: { compare: async () => passwordMatches, hash: async (value: string) => `hash of ${value}` } },
    'next/cache': { revalidatePath() {} },
  });
  return { updateProfile: actions.updateProfile as (data: object) => Promise<unknown>, writes };
}

test('refused profile changes return a readable reason and write nothing', async () => {
  const change = { name: 'Ann', currentPassword: 'mistyped', newPassword: 'new-password-1' };
  const cases: Array<[Parameters<typeof profileActions>[0], object, RegExp]> = [
    [{ passwordMatches: false }, change, /^Invalid current password$/],
    [{}, { ...change, newPassword: 'short' }, /at least 8 characters/],
    [{}, { ...change, currentPassword: undefined }, /Current password is required/],
    [{ user: { ...stored, password: null } }, change, /signs in with Google/],
    [{ session: null }, change, /sign in again/],
    [{ user: null }, change, /sign in again/],
  ];
  for (const [options, data, reason] of cases) {
    const { updateProfile, writes } = profileActions(options);
    const result = plain(await updateProfile(data));
    assert.equal(result.success, false);
    assert.match(result.error, reason);
    assert.deepEqual(writes, []);
  }

  const { updateProfile, writes } = profileActions();
  assert.deepEqual(plain(await updateProfile(change)), { success: true });
  assert.deepEqual(plain(writes), [{ name: 'Ann', password: 'hash of new-password-1' }]);
});

test('the profile form shows the reason, and its own words when the server cannot be reached', async () => {
  const submit = async (updateProfile: () => Promise<unknown>) => {
    const form = component('components/profile/profile-form.tsx', 'ProfileForm', {
      '@/app/profile/actions': { updateProfile },
      'next/navigation': { useRouter: () => ({ refresh() {} }) },
    });
    await findAll(form.render({ user: stored }), 'form')[0].props.onSubmit({ preventDefault() {} });
    const [isLoading, message] = form.state;
    assert.equal(isLoading, false);
    return plain(message);
  };

  assert.deepEqual(await submit(async () => ({ success: false, error: 'Invalid current password' })), { type: 'error', text: 'Invalid current password' });
  assert.deepEqual(await submit(async () => ({ success: true })), { type: 'success', text: 'Profile updated successfully' });
  const lost = await submit(async () => { throw new Error('Minified React error #441'); });
  assert.equal(lost.type, 'error');
  assert.match(lost.text, /Check your connection/);
});

test('the password hash never reaches the browser', async () => {
  const page = loadIsolated('app/profile/page.tsx', {
    'react/jsx-runtime': jsx,
    '@/lib/auth': { auth: async () => ({ user: { id: stored.id } }) },
    '@/lib/db': { db: { user: { findUnique: async ({ select }: any) => pick(stored, select) } } },
    'next/navigation': { redirect },
    './profile-actions': { ProfileActions: 'actions' },
    '@/components/profile/profile-form': { ProfileForm: 'profile-form' },
  });
  const [form] = findAll(await page.default(), 'profile-form');
  assert.deepEqual(Object.keys(form.props.user).sort(), ['createdAt', 'email', 'name', 'role']);

  const route = loadIsolated('app/api/trips/[id]/route.ts', {
    '@/lib/auth': { auth: async () => ({ user: { id: 'admin-1', role: 'ADMIN' } }) },
    '@/lib/db': { db: { trip: {
      findUnique: async () => ({ id: 'trip-1', status: 'PENDING' }),
      update: async ({ include }: any) => ({ id: 'trip-1', status: 'PENDING', user: pick(stored, include.user.select) }),
    } } },
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/email-templates': {},
    '@/lib/email': {},
    zod,
  });
  const response = await route.PATCH({ json: async () => ({ driverName: 'Bob' }) }, { params: Promise.resolve({ id: 'trip-1' }) });
  assert.equal(response.status, 200);
  assert.deepEqual(plain(response.body.user), { id: stored.id, name: stored.name, email: stored.email });
});
