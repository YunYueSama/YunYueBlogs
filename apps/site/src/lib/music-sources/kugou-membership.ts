import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import type { PrismaClient, KugouMembership } from '@prisma/client';

type Body = Record<string, unknown>;
type Action = 'user_vip_detail' | 'youth_month_vip_record' | 'youth_day_vip' | 'youth_day_vip_upgrade';
export type AccountCall = (action: Action, params?: Body) => Promise<Body>;
export class MembershipUnavailable extends Error {}
class LeaseLost extends Error {}
const sdk = createRequire(import.meta.url);
const object = (value: unknown): Body => value && typeof value === 'object' && !Array.isArray(value) ? value as Body : {};

export function membershipDay(now: number) {
  return new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
}
function expiry(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return null;
  const time = Date.parse(value.replace(' ', 'T') + '+08:00');
  return Number.isFinite(time) ? new Date(time) : null;
}
function membership(body: Body, now: number) {
  const rows = object(body.data).busi_vip;
  if (body.status !== 1 || !Array.isArray(rows)) throw new MembershipUnavailable();
  const svip = rows.map(object).find(r => r.busi_type === 'concept' && r.product_type === 'svip');
  const expiresAt = expiry(svip?.vip_end_time);
  return {
    status: svip?.is_vip === 1 && expiresAt && expiresAt.getTime() > now ? 'active' : 'inactive',
    expiresAt,
  };
}
function reward(body: Body, day: string) {
  const rows = object(body.data).list;
  if (body.status !== 1 || !Array.isArray(rows)) throw new MembershipUnavailable();
  const record = rows.map(object).find(r => r.day === day && r.receive_vip === 1);
  // Unexpected reward types must not authorize an upgrade or mark renewal complete.
  if (record && !['tvip', 'svip'].includes(String(record.vip_type))) throw new MembershipUnavailable();
  return record ? String(record.vip_type) : '';
}

export type MembershipResult = { configured: boolean; row: KugouMembership | null; busy?: boolean };

/** Every instance uses the same database lease and persisted submission intents. */
export function createMembershipMaintainer(db: PrismaClient, call: AccountCall, now = Date.now) {
  return async (accountKey: string, manual = false): Promise<MembershipResult> => {
    const started = now();
    const day = membershipDay(started);
    const key = { accountKey, day };
    const where = { accountKey_day: key };
    await db.kugouMembership.create({ data: { ...key, checkAfter: new Date(started) } }).catch(error => {
      if (error.code !== 'P2002') throw error;
    });
    let row = await db.kugouMembership.findUniqueOrThrow({ where });
    if (!manual && row.checkAfter.getTime() > started) return { configured: true, row };
    const leaseToken = randomUUID();
    const acquired = await db.kugouMembership.updateMany({
      where: { ...key, OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date(started) } }],
        ...(!manual && { checkAfter: { lte: new Date(started) } }) },
      data: { leaseToken, leaseUntil: new Date(started + 120_000) },
    });
    if (!acquired.count) return { configured: true, row, busy: true };
    row = await db.kugouMembership.findUniqueOrThrow({ where });
    async function save(data: Partial<KugouMembership>) {
      const saved = await db.kugouMembership.updateMany({
        where: { ...key, leaseToken, leaseUntil: { gt: new Date(now()) } }, data,
      });
      if (!saved.count) throw new LeaseLost();
      row = { ...row, ...data };
    }
    async function submit(action: 'youth_day_vip' | 'youth_day_vip_upgrade', field: 'claimState' | 'upgradeState') {
      // A crashed/timed-out submission remains pending: subsequent runs only read
      // the platform's record. Manual checks may retry an explicit rejection.
      if (row[field] !== 'idle' && !(manual && row[field] === 'rejected')) return;
      await save({ [field]: 'pending' });
      const result = await call(action, action === 'youth_day_vip' ? { receive_day: day } : undefined);
      if (result.status !== 1 && result.status !== 0) throw new MembershipUnavailable();
      await save({ [field]: result.status === 1 ? 'accepted' : 'rejected' });
    }
    try {
      const [initial, history] = await Promise.all([call('user_vip_detail'), call('youth_month_vip_record')]);
      await save({ ...membership(initial, now()), rewardType: reward(history, day), checkedAt: new Date(now()) });
      if (!row.rewardType) {
        await submit('youth_day_vip', 'claimState');
        await save({ rewardType: reward(await call('youth_month_vip_record'), day) });
      }
      if (row.rewardType) await save({ claimState: 'confirmed' });
      // Today's TVIP still needs an upgrade even while yesterday's SVIP remains
      // active; otherwise it expires later in the day after the daily job finishes.
      if (row.rewardType === 'tvip') {
        await submit('youth_day_vip_upgrade', 'upgradeState');
        await save({ rewardType: reward(await call('youth_month_vip_record'), day) });
      }
      const checked = membership(await call('user_vip_detail'), now());
      if (row.rewardType === 'svip' && checked.status === 'active') await save({ upgradeState: 'confirmed' });
      const pending = [row.claimState, row.upgradeState].some(s => s === 'pending' || s === 'accepted');
      const delay = pending ? 60_000 : 1800_000;
      const next = checked.status === 'active' && checked.expiresAt
        ? Math.min(now() + delay, checked.expiresAt.getTime()) : now() + delay;
      await save({ ...checked, checkedAt: new Date(now()), checkAfter: new Date(next) });
    } catch (error) {
      if (error instanceof MembershipUnavailable) {
        await save({ status: 'unknown', checkedAt: new Date(now()), checkAfter: new Date(now() + 300_000) });
      } else if (!(error instanceof LeaseLost)) throw error;
    } finally {
      await db.kugouMembership.updateMany({ where: { ...key, leaseToken }, data: { leaseToken: null, leaseUntil: null } });
    }
    return { configured: true, row: await db.kugouMembership.findUniqueOrThrow({ where }) };
  };
}

function account() {
  const credential = process.env.KUGOU_MUSIC_COOKIE_JSON;
  if (!credential) return;
  let cookie: Body;
  try { cookie = object(JSON.parse(credential)); } catch { return; }
  if (!/^\d+$/.test(String(cookie.userid)) || typeof cookie.token !== 'string' || !cookie.token) return;
  return { cookie, key: createHash('sha256').update('kugou:' + cookie.userid).digest('hex') };
}
function accountCall(cookie: Body): AccountCall {
  return async (action, params) => {
    try {
      process.env.platform = 'lite';
      sdk('axios').defaults.timeout = 2500;
      const { createRequest } = sdk('kugoumusicapi/util/request.js');
      const response = await sdk('kugoumusicapi/module/' + action + '.js')({ ...params, cookie },
        (config: Body) => createRequest({ ...config, cookie: { ...cookie, ...object(config.cookie) } }));
      return object(response.body);
    } catch {
      // SDK errors contain signed requests and cookies; keep them out of logs/UI.
      throw new MembershipUnavailable();
    }
  };
}
export async function ensureKugouMembership(manual = false): Promise<MembershipResult> {
  const current = account();
  if (!current) return { configured: false, row: null };
  const { prisma } = await import('../prisma');
  return createMembershipMaintainer(prisma, accountCall(current.cookie))(current.key, manual);
}
export async function readKugouMembership(): Promise<MembershipResult> {
  const current = account();
  if (!current) return { configured: false, row: null };
  const { prisma } = await import('../prisma');
  const row = await prisma.kugouMembership.findFirst({ where: { accountKey: current.key }, orderBy: { day: 'desc' } });
  return { configured: true, row };
}
export function hasSvip(result: MembershipResult, now = Date.now()) {
  return result.row?.status === 'active' && !!result.row.expiresAt && result.row.expiresAt.getTime() > now;
}
export function membershipMessage(result: MembershipResult, now = Date.now()) {
  if (!result.configured) return '未配置有效的酷狗账号，请在服务端更新登录凭据。';
  if (result.busy) return '另一项权益核实正在进行，请稍后刷新查看结果。';
  const row = result.row;
  if (!row) return '尚未核实，可点击下方按钮检查并领取今日免费权益。';
  if (row.status === 'unknown') return '暂时无法核实平台权益，请稍后重试；持续失败时请在酷狗概念版确认登录状态。';
  if (hasSvip(result, now) && row.day === membershipDay(now) && row.rewardType === 'svip') return 'SVIP 已核实，今日免费续领已确认。';
  if ([row.claimState, row.upgradeState].some(s => s === 'pending' || s === 'accepted')) return '领取或升级结果尚未确认。系统会继续查验，不重复提交；也可在酷狗概念版核对。';
  if (hasSvip(result, now)) return '当前 SVIP 有效，今日续领尚未确认。可重新核实，或在酷狗概念版完成所需操作。';
  return '完整播放所需的 SVIP 尚未生效。可重新核实，或在酷狗概念版确认免费奖励资格。';
}
