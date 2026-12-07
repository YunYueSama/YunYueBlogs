import assert from 'node:assert/strict';
import test from 'node:test';
import { firstPlayback } from '../src/components/public/first-playback';

// Browser tests mock the address endpoint. These cases exercise the two real
// resolver completion orders behind it, including rejection after a winner.
test('a fast direct address needs no account lookup', async () => {
  let calls = 0;
  const result = await firstPlayback(Promise.resolve('direct'), async () => { calls++; return 'account'; });
  assert.equal(result, 'direct');
  assert.equal(calls, 0);
});

test('a stalled direct lookup yields to the account and a late failure is handled', async () => {
  const direct = Promise.withResolvers<string>();
  assert.equal(await firstPlayback(direct.promise, async () => 'account', 0, 0), 'account');
  direct.reject(new Error('late'));
});

test('a direct address that finishes alongside account metadata avoids the relay', async () => {
  const direct = Promise.withResolvers<string>();
  const result = await firstPlayback(direct.promise, async () => {
    setImmediate(() => direct.resolve('direct'));
    return 'account';
  }, 0, 500);
  assert.equal(result, 'direct');
});

test('one unavailable provider cannot hide the successful one, both failing surfaces the account error', async () => {
  const direct = Promise.withResolvers<string>();
  const result = firstPlayback(direct.promise, async () => {
    setImmediate(() => direct.resolve('direct'));
    throw new Error('account');
  }, 0);
  assert.equal(await result, 'direct');
  assert.equal(await firstPlayback(Promise.reject(new Error('direct')), async () => 'account'), 'account');
  await assert.rejects(firstPlayback(Promise.reject(new Error('direct')),
    async () => { throw new Error('account'); }), /^Error: account$/);
});
