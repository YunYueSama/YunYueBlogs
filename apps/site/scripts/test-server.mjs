import { randomBytes } from 'node:crypto';
import { cp, mkdir, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const port = process.env.YUNYUE_TEST_PORT || '3193';
const directory = process.env.YUNYUE_TEST_INSTALL;
if (!directory) throw new Error('请从 npm run test:e2e 启动测试。');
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
  ROBIN_AI_API_KEY: '',
  ROBIN_CHAT_SERVICE_URL: '',
  KUGOU_MUSIC_COOKIE_JSON: '',
  MUSIC_PLAYBACK_PROVIDER: 'account',
  MUSIC_DELIVERY_KEY: '',
  MUSIC_STREAM_ORIGIN: '',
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
  ['tsx/dist/cli.mjs', resolve('scripts/admin-password.ts'), '--initial'],
  ['tsx/dist/cli.mjs', 'prisma/seed.ts'],
]) {
  const bootstrap = args.includes('--initial');
  const result = spawnSync(process.execPath, [resolve('node_modules', entry), ...args], {
    env: bootstrap ? { ...env, ADMIN_USERNAME: '', ADMIN_PASSWORD: '' } : env,
    cwd: bootstrap ? directory : process.cwd(),
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status || 1);
}
const isolate = spawnSync(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `import {PrismaClient} from '@prisma/client'; import {hash} from 'bcryptjs';
     const db=new PrismaClient(); try {
       await db.user.create({data:{username:process.env.ADMIN_USERNAME,passwordHash:await hash(process.env.ADMIN_PASSWORD,12),nickname:'云月'}});
       await db.siteSetting.update({where:{id:'default'},data:{musicSourceUrl:''}});
     } finally { await db.$disconnect(); }`,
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
