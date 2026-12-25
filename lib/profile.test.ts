import assert from 'node:assert/strict';
import test from 'node:test';
import * as jsx from 'react/jsx-runtime';
import { redirect, unstable_rethrow } from 'next/navigation';

import { loadIsolated } from './test-support/load-isolated';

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
