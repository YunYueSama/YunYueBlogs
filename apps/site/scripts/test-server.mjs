import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const port = process.env.YUNYUE_TEST_PORT || '3193';
const directory = await mkdtemp(resolve(tmpdir(), 'yunyue-site-test-'));
const dbPath = resolve(directory, 'test.db');
await mkdir(directory, { recursive: true });
await (await open(dbPath, 'wx')).close();
const env = {
  ...process.env,
  DATABASE_URL: 'file:' + dbPath.replaceAll('\\', '/'),
  UPLOADS_DIRECTORY: resolve(directory, 'uploads'),
  SESSION_SECRET: randomBytes(44).toString('hex'),
  ADMIN_USERNAME: 'test-editor',
  ADMIN_PASSWORD: process.env.YUNYUE_TEST_PASSWORD,
  NEXT_TELEMETRY_DISABLED: '1',
  VERCEL: '0',
  R2_ACCOUNT_ID: '',
  R2_BUCKET_NAME: '',
  R2_ACCESS_KEY_ID: '',
  R2_SECRET_ACCESS_KEY: '',
  MEDIA_PUBLIC_BASE_URL: '',
  BLOB_READ_WRITE_TOKEN: '',
  BLOB_STORE_ID: '',
  DEEPSEEK_API_KEY: '',
};
// A test publish invalidates ISR pages on disk. Never share that cache with the reader preview.
env.YUNYUE_TEST_DIST = '.cache/e2e-' + randomBytes(6).toString('hex');
await cp('.next', env.YUNYUE_TEST_DIST, {
  recursive: true,
  filter: (source) =>
    source !== resolve('.next/cache') &&
    !source.replaceAll('\\', '/').endsWith('/.next/cache') &&
    !source.replaceAll('\\', '/').endsWith('.next/cache'),
});
if (!env.ADMIN_PASSWORD) throw new Error('请从 npm run test:e2e 启动测试。');
for (const [entry, ...args] of [
  ['prisma/build/index.js', 'migrate', 'deploy'],
  ['tsx/dist/cli.mjs', 'prisma/seed.ts'],
]) {
  const result = spawnSync(process.execPath, [resolve('node_modules', entry), ...args], {
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
const isolate = spawnSync(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `import {PrismaClient} from '@prisma/client'; const db=new PrismaClient(); try { await db.siteSetting.update({where:{id:'default'},data:{musicSourceUrl:''}}); } finally { await db.$disconnect(); }`,
  ],
  { env, stdio: 'inherit' },
);
if (isolate.status !== 0) process.exit(isolate.status || 1);
const server = spawn(
  process.execPath,
  [resolve('node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', port],
  { env, stdio: 'inherit' },
);
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.kill());
server.on('exit', (code) => {
  process.exitCode = code || 0;
});
