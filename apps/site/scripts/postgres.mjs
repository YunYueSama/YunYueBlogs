import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appRoot } from './assets.mjs';

export async function generatePgSchema() {
  const main = await readFile(resolve(appRoot, 'prisma/schema.prisma'), 'utf8');
  const pg = main.replace('provider = "sqlite"', 'provider = "postgresql"');
  const directory = resolve(appRoot, 'prisma/postgres');
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, 'schema.prisma'), pg);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await generatePgSchema();
