import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { basename, dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

test('Bangumi replaces only complete snapshots and keeps explicitly edited ratings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'yunyue-shelf-')),
    db = join(dir, 'shelf.db');
  await (await open(db, 'wx')).close();
  process.env.DATABASE_URL = 'file:' + db.replaceAll('\\', '/');
  execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    env: process.env,
    stdio: 'pipe',
  });
  const { prisma } = await import('../src/lib/prisma');
  const { syncBangumi } = await import('../src/components/admin/sync-bangumi');
  try {
    await prisma.siteSetting.create({ data: { id: 'default', siteName: '测试书架' } });
    const entry = (id: number, title: string) => ({
      type: 3,
      rate: 8,
      comment: '外部评价',
      ep_status: 3,
      subject: { id, name: title, eps: 12 },
    });
    const first = await syncBangumi('test', async () =>
      Response.json({ total: 1, data: [entry(21, '第一次')] }),
    );
    assert.equal(first.ok, true);
    await prisma.bangumiItem.update({
      where: { subjectId: 21 },
      data: { manualReview: true, score: 9, comment: '站长的评价' },
    });
    const before = await prisma.siteSetting.findUniqueOrThrow({ where: { id: 'default' } });
    let pages = 0;
    const failed = await syncBangumi('another', async () =>
      ++pages === 1
        ? Response.json({ total: 2, data: [entry(77, '临时条目')] })
        : new Response(null, { status: 503 }),
    );
    assert.equal(failed.ok, false);
    const after = await prisma.siteSetting.findUniqueOrThrow({ where: { id: 'default' } });
    assert.deepEqual(after.bangumiLastSyncedAt, before.bangumiLastSyncedAt);
    assert.equal(after.bangumiUsername, 'test');
    assert.match(after.bangumiSyncStatus, /^error/);
    assert.equal(await prisma.bangumiItem.count(), 1);
    const ok = await syncBangumi('test', async () =>
      Response.json({ total: 1, data: [entry(21, '新标题')] }),
    );
    assert.equal(ok.ok, true);
    const book = await prisma.bangumiItem.findUniqueOrThrow({ where: { subjectId: 21 } });
    assert.equal(book.title, '新标题');
    assert.equal(book.score, 9);
    assert.equal(book.comment, '站长的评价');
    const empty = await syncBangumi('test', async () => Response.json({ total: 0, data: [] }));
    assert.equal(empty.ok, true);
    assert.equal(await prisma.bangumiItem.count(), 0);
  } finally {
    await prisma.$disconnect();
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    assert.match(basename(dir), /^yunyue-shelf-/);
    await rm(dir, { recursive: true, force: true });
  }
});
