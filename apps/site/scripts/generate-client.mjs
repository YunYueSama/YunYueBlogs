import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { appRoot } from './assets.mjs';
import { generatePgSchema } from './postgres.mjs';

const pg = /^postgres(?:ql)?:/.test(process.env.DATABASE_URL || '');
if (process.env.VERCEL === '1' && !pg)
  throw new Error('Vercel 构建需要指向持久 PostgreSQL 的 DATABASE_URL。');
if (pg) await generatePgSchema();
const schema = pg ? 'prisma/postgres/schema.prisma' : 'prisma/schema.prisma';
const command = process.argv[2] === 'deploy' ? ['migrate', 'deploy'] : ['generate'];
const result = spawnSync(
  process.execPath,
  [join(appRoot, 'node_modules/prisma/build/index.js'), ...command, '--schema', schema],
  { stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
