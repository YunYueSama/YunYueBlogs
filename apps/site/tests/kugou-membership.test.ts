import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createMembershipMaintainer, MembershipUnavailable, hasSvip, membershipMessage, type AccountCall } from '../src/lib/music-sources/kugou-membership';

async function fixture(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'yunyue-membership-'));
  const db = new PrismaClient({ datasources: { db: { url: 'file:' + join(folder, 'test.db').replaceAll('\\', '/') } } });
  await db.$executeRawUnsafe(await readFile(new URL('../prisma/migrations/202612110001_kugou_membership/migration.sql', import.meta.url), 'utf8'));
  t.after(async () => { await db.$disconnect(); assert.equal(dirname(resolve(folder)), resolve(tmpdir())); await rm(folder, { recursive: true }); });
  const state = { now: Date.parse('2026-12-11T12:00:00+08:00'), reward: '', active: false, claims: 0, upgrades: 0, expires: '2026-12-12 10:00:00' };
  const call: AccountCall = async (action, params) => {
    if (action === 'user_vip_detail') return { status: 1, data: { busi_vip: [{ busi_type: 'concept', product_type: 'svip', is_vip: state.active ? 1 : 0, vip_end_time: state.expires }] } };
    if (action === 'youth_month_vip_record') return { status: 1, data: { list: state.reward ? [{ day: '2026-12-11', receive_vip: 1, vip_type: state.reward }] : [] } };
    if (action === 'youth_day_vip') { assert.equal(params?.receive_day, '2026-12-11'); state.claims++; state.reward = 'tvip'; }
    if (action === 'youth_day_vip_upgrade') { state.upgrades++; state.reward = 'svip'; state.active = true; }
    return { status: 1 };
  };
  return { db, state, call, maintain: createMembershipMaintainer(db, call, () => state.now) };
}

test('领取普通会员后升级，并同时复核今日记录和有效 SVIP', async t => {
  const f = await fixture(t);
  const result = await f.maintain('account');
  assert.equal(hasSvip(result, f.state.now), true);
  assert.equal(result.row?.rewardType, 'svip');
  assert.equal(result.row?.claimState, 'confirmed');
  assert.equal(result.row?.upgradeState, 'confirmed');
  assert.deepEqual([f.state.claims, f.state.upgrades], [1, 1]);
  await f.maintain('account');
  assert.deepEqual([f.state.claims, f.state.upgrades], [1, 1], 'fresh checks reuse the result');
});

test('昨日 SVIP 仍有效也升级今日普通奖励，避免稍后到期断播', async t => {
  const f = await fixture(t); f.state.active = true; f.state.reward = 'tvip';
  const result = await f.maintain('account');
  assert.equal(result.row?.upgradeState, 'confirmed');
  assert.deepEqual([f.state.claims, f.state.upgrades], [0, 1]);
});

test('十个并发调用跨执行实例只提交一次，完成状态持久化', async t => {
  const f = await fixture(t);
  const second = createMembershipMaintainer(f.db, f.call, () => f.state.now);
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? second : f.maintain)('account')));
  assert.deepEqual([f.state.claims, f.state.upgrades], [1, 1]);
  const result = await second('account');
  assert.equal(hasSvip(result, f.state.now), true);
  assert.equal(result.row?.leaseToken, null);
});

test('领取请求超时且结果未知，重启与手动复核均不重复提交', async t => {
  const f = await fixture(t); let attempts = 0;
  const call: AccountCall = async (action, params) => {
    if (action === 'youth_day_vip') { attempts++; throw new MembershipUnavailable(); }
    return f.call(action, params);
  };
  await createMembershipMaintainer(f.db, call, () => f.state.now)('account');
  f.state.now += 600_000;
  const result = await createMembershipMaintainer(f.db, call, () => f.state.now)('account', true);
  assert.equal(attempts, 1);
  assert.equal(result.row?.claimState, 'pending');
  assert.equal(hasSvip(result, f.state.now), false);
});

test('升级已送达但响应丢失，后续只查询并确认真实权益', async t => {
  const f = await fixture(t); f.state.reward = 'tvip'; let attempts = 0;
  const call: AccountCall = async (action, params) => {
    const result = await f.call(action, params);
    if (action === 'youth_day_vip_upgrade') { attempts++; throw new MembershipUnavailable(); }
    return result;
  };
  await createMembershipMaintainer(f.db, call, () => f.state.now)('account');
  const result = await createMembershipMaintainer(f.db, call, () => f.state.now)('account', true);
  assert.equal(attempts, 1);
  assert.equal(result.row?.upgradeState, 'confirmed');
  assert.equal(hasSvip(result, f.state.now), true);
});

test('平台返回受理成功但权益未生效，不能显示续领完成', async t => {
  const f = await fixture(t); f.state.reward = 'tvip';
  const call: AccountCall = (action, params) => action === 'youth_day_vip_upgrade'
    ? Promise.resolve({ status: 1 }) : f.call(action, params);
  const result = await createMembershipMaintainer(f.db, call, () => f.state.now)('account');
  assert.equal(result.row?.upgradeState, 'accepted');
  assert.equal(hasSvip(result, f.state.now), false);
  assert.match(membershipMessage(result, f.state.now), /尚未确认/);
});

test('明确拒绝不自动重投，站长复核可以再次提交；普通访客不会循环领取', async t => {
  const f = await fixture(t); f.state.reward = 'tvip'; let rejected = true, attempts = 0;
  const call: AccountCall = (action, params) => {
    if (action === 'youth_day_vip_upgrade') { attempts++; if (rejected) return Promise.resolve({ status: 0 }); }
    return f.call(action, params);
  };
  const maintain = createMembershipMaintainer(f.db, call, () => f.state.now);
  assert.equal((await maintain('account')).row?.upgradeState, 'rejected');
  f.state.now += 3600_000;
  await maintain('account'); assert.equal(attempts, 1);
  rejected = false;
  assert.equal(hasSvip(await maintain('account', true), f.state.now), true);
  assert.equal(attempts, 2);
});

test('北京时间跨日使用新记录，旧记录保留；更换账号不复用权益', async t => {
  const f = await fixture(t);
  await f.maintain('account');
  f.state.now = Date.parse('2026-12-12T00:01:00+08:00');
  let nextClaims = 0;
  const call: AccountCall = async (action, params) => {
    if (action === 'youth_day_vip') { assert.equal(params?.receive_day, '2026-12-12'); nextClaims++; return { status: 0 }; }
    return f.call(action, params);
  };
  await createMembershipMaintainer(f.db, call, () => f.state.now)('account');
  assert.equal(nextClaims, 1);
  assert.equal(await f.db.kugouMembership.count({ where: { accountKey: 'account' } }), 2);
  await createMembershipMaintainer(f.db, call, () => f.state.now)('different-account');
  assert.equal(nextClaims, 2);
});

test('登录失效或记录格式异常时不提交奖励；过期执行者不能继续发起升级', async t => {
  const f = await fixture(t); let writes = 0;
  const invalid: AccountCall = async action => {
    if (action.startsWith('youth_day')) writes++;
    return { status: 0 };
  };
  assert.equal((await createMembershipMaintainer(f.db, invalid, () => f.state.now)('bad')).row?.status, 'unknown');
  assert.equal(writes, 0);
  const expired: AccountCall = async (action, params) => {
    const result = await f.call(action, params);
    if (action === 'youth_month_vip_record') f.state.now += 121_000;
    return result;
  };
  await createMembershipMaintainer(f.db, expired, () => f.state.now)('expired');
  assert.equal(f.state.claims, 0);
  assert.equal(f.state.upgrades, 0);
});

test('每日任务拒绝缺失或错误密钥，不触发账号操作', async t => {
  const { GET } = await import('../src/app/api/cron/music-membership/route');
  const before = process.env.CRON_SECRET; t.after(() => { if (before === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = before; });
  delete process.env.CRON_SECRET;
  assert.equal((await GET(new Request('http://localhost/api/cron/music-membership'))).status, 401);
  process.env.CRON_SECRET = 'test-secret';
  assert.equal((await GET(new Request('http://localhost/api/cron/music-membership', { headers: { authorization: 'Bearer wrong' } }))).status, 401);
});

test('完整取址遇到试听会恢复真实权益并重取一次，正常播放不执行领取', async t => {
  const f = await fixture(t);
  const originalEnv = { ...process.env };
  const global = globalThis as typeof globalThis & { yunyuePrisma?: PrismaClient };
  const previous = global.yunyuePrisma;
  global.yunyuePrisma = f.db;
  t.after(() => { process.env = originalEnv; global.yunyuePrisma = previous; });
  process.env.KUGOU_MUSIC_COOKIE_JSON = JSON.stringify({ userid: '42', token: 'fixture-only' });
  process.env.MUSIC_DELIVERY_KEY = 'ab'.repeat(32);
  process.env.MUSIC_STREAM_ORIGIN = 'https://audio.yunyuesama.cn';
  const require = createRequire(import.meta.url);
  for (const name of ['user_vip_detail', 'youth_month_vip_record', 'youth_day_vip', 'youth_day_vip_upgrade'] as const) {
    const path = require.resolve('kugoumusicapi/module/' + name + '.js'); require(path);
    t.mock.method(require.cache[path]!, 'exports', async (params: Record<string, unknown>) => ({ body: await f.call(name, params) }));
  }
  let lookups = 0;
  const path = require.resolve('kugoumusicapi/module/song_url.js'); require(path);
  t.mock.method(require.cache[path]!, 'exports', async () => {
    lookups++;
    return { body: f.state.active
      ? { url: ['http://fs.youthandroid2.kugou.com/fixture.mp3'], extName: 'mp3', bitRate: 320000, fileSize: 6422480, timeLength: 160 }
      : { status: 2, priv_status: 0, hash_offset: { end_ms: 60000 } } };
  });
  const { kugouPlayback } = await import('../src/components/public/kugou-playback');
  t.mock.method(Date, 'now', () => f.state.now);
  const address = await kugouPlayback('1809646618', true);
  assert.equal(address?.quality, '320 kbps');
  assert.equal(lookups, 2);
  assert.deepEqual([f.state.claims, f.state.upgrades], [1, 1]);
  await kugouPlayback('1809646618', true);
  assert.equal(lookups, 3);
  assert.deepEqual([f.state.claims, f.state.upgrades], [1, 1]);
});
