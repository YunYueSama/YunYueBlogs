import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { config } from 'dotenv';
import { appRoot, prepareAssets } from './assets.mjs';
import { generateDemoAudio } from './studio-music.mjs';

process.chdir(appRoot);
const envFile = join(appRoot, '.env');
let existing = '';
try {
  existing = await readFile(envFile, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
config({ path: envFile });
const fresh = {};
if (!process.env.SESSION_SECRET) fresh.SESSION_SECRET = randomBytes(48).toString('base64url');
if (!process.env.DATABASE_URL) fresh.DATABASE_URL = 'file:./data/site.db';
if (Object.keys(fresh).length) {
  const keep = existing
    .split(/\r?\n/)
    .filter((line) => !Object.keys(fresh).some((key) => line.startsWith(key + '=')));
  await writeFile(
    envFile,
    [...keep, ...Object.entries(fresh).map(([key, value]) => key + '=' + value), ''].join('\n'),
    { mode: 0o600 },
  );
  Object.assign(process.env, fresh);
}
await mkdir(join(appRoot, 'prisma/data'), { recursive: true });
await prepareAssets();
await generateDemoAudio();
function run(file, args) {
  const child = spawnSync(process.execPath, [join(appRoot, 'node_modules', file), ...args], {
    cwd: appRoot,
    stdio: 'inherit',
  });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status || 1);
}
const pg = /^postgres(?:ql)?:/.test(process.env.DATABASE_URL);
if (process.env.DATABASE_URL.startsWith('file:')) {
  const dbPath = resolve(
    appRoot,
    'prisma',
    decodeURIComponent(process.env.DATABASE_URL.slice(5).split('?')[0]),
  );
  await mkdir(dirname(dbPath), { recursive: true });
  // The Windows schema engine expects the SQLite file to exist even on a first deploy.
  await (await open(dbPath, 'a')).close();
}
if (pg) {
  const { generatePgSchema } = await import('./postgres.mjs');
  await generatePgSchema();
}
const schema = pg ? 'prisma/postgres/schema.prisma' : 'prisma/schema.prisma';
run('prisma/build/index.js', ['generate', '--schema', schema]);
run('prisma/build/index.js', ['migrate', 'deploy', '--schema', schema]);
run('tsx/dist/cli.mjs', ['prisma/seed.ts']);
