import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceMatches, currentAudience, normalizeAudience, parseRows } from '../blocks/targeted-block/audience.js';
import { priceBookFor, setSession, clearSession, SESSION_EVENT } from '../scripts/account.js';

const cell = (text, href) => ({
  textContent: text,
  querySelector: () => (href ? { getAttribute: () => href } : null),
});
const row = (...cells) => ({ children: cells });

test('normalizeAudience defaults to all', () => {
  assert.equal(normalizeAudience(' Member '), 'member');
  assert.equal(normalizeAudience('bogus'), 'all');
  assert.equal(normalizeAudience(undefined), 'all');
});

test('guest and member see different content', () => {
  const guest = currentAudience(null, priceBookFor);
  const member = currentAudience({ shopper: { group: 'member' } }, priceBookFor);
  assert.equal(guest, 'guest');
  assert.equal(member, 'member');
  assert.equal(audienceMatches('member', member), true);
  assert.equal(audienceMatches('member', guest), false);
  assert.equal(audienceMatches('guest', guest), true);
  assert.equal(audienceMatches('guest', member), false);
  assert.equal(audienceMatches('all', guest) && audienceMatches('all', member), true);
});

test('parseRows reads config rows and uses the last other row as content', () => {
  const body = row(cell('Hello'));
  const r = parseRows([row(cell('Audience'), cell('Member')), row(cell('Fragment'), cell('x', '/f/vip')), body]);
  assert.equal(r.audience, 'member');
  assert.equal(r.fragment, '/f/vip');
  assert.equal(r.content, body);
});

test('session changes emit an event', () => {
  const calls = [];
  globalThis.window = { dispatchEvent: (e) => calls.push(e.type) };
  const store = { setItem() {}, removeItem() {} };
  setSession({ token: 't', expiresIn: 60, shopper: { group: 'member' } }, store);
  clearSession(store);
  delete globalThis.window;
  assert.deepEqual(calls, [SESSION_EVENT, SESSION_EVENT]);
});
