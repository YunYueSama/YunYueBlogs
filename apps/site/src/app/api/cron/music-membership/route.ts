import { ensureKugouMembership, hasSvip, membershipMessage } from '@/lib/music-sources/kugou-membership';

export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== 'Bearer ' + secret)
    return Response.json({ error: '未授权' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const result = await ensureKugouMembership();
  const ok = hasSvip(result) && result.row?.rewardType === 'svip';
  return Response.json({ ok, message: membershipMessage(result) }, {
    status: result.busy ? 202 : ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' },
  });
}
