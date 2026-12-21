import { test } from 'node:test';
import assert from 'node:assert/strict';
import resolveProfile from '../blocks/xrayv2/profile.js';

const rows = [
  { key: 'ecid', value: '123' },
  { key: 'email', value: 'member@example.com' },
  { key: 'name', value: 'Morgan Member' },
  { key: 'loyalty-level', value: 'Ritual Gold' },
];

test('guest sees an anonymous profile on the guest price book', () => {
  const { state, profile } = resolveProfile(rows, null);
  assert.equal(state.status, 'Guest');
  assert.equal(state.priceBook, 'guest');
  assert.deepEqual(profile, { ecid: '123' });
});

test('member sees the persona on the member price book', () => {
  const session = { shopper: { group: 'member', name: 'Morgan Member', email: 'member@example.com' } };
  const { state, profile } = resolveProfile(rows, session);
  assert.equal(state.status, 'Signed in');
  assert.equal(state.priceBook, 'member');
  assert.equal(profile['loyalty-level'], 'Ritual Gold');
  assert.equal(profile.email, 'member@example.com');
});

test('non-member shopper keeps their own identity and the guest price book', () => {
  const session = { shopper: { group: 'basic', name: 'Sam', email: 'sam@example.com' } };
  const { state, profile } = resolveProfile(rows, session);
  assert.equal(state.priceBook, 'guest');
  assert.deepEqual(profile, { ecid: '123', name: 'Sam', email: 'sam@example.com' });
});
