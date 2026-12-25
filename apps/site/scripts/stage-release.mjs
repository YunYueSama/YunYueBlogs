import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { appRoot, legacyRoot } from './assets.mjs';

// Each run gets a fresh folder so a previous deploy's .env or uploads cannot hitch a ride.
const releaseRoot = resolve(appRoot, '../../.release');
await mkdir(releaseRoot, { recursive: true });
const stage = await mkdtemp(join(releaseRoot, 'site-'));

function gitFiles(root, args) {
  return execFileSync('git', ['-C', root, 'ls-files', '-z', ...args], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
}

async function copy(root, file) {
  const destination = join(stage, file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(join(root, file), destination);
}

const runtime = gitFiles(appRoot, [
  '--cached', '--others', '--exclude-standard', '--',
  ':(glob)src/**/*.ts', ':(glob)src/**/*.tsx', ':(glob)src/**/*.css',
  'src/components/public/robin-chat-small.webp', 'src/lib/shelf-covers.json', 'public/shelf/*.avif', 'public/shelf/*.webp',
  'public/manor/*.avif', 'public/manor/*.webp',
  'public/folia/*.txt', 'public/folia/v2/*.js', 'public/folia/v1/*.js', 'public/folia/v1/*.wgsl',
  'public/nebbia/nebbia-strokes.*.bin.gz', 'public/nebbia/ARPHICPL.TXT',
  'public/nebbia/COPYING.txt', 'public/nebbia/NOTICE.txt',
  'public/type/*.woff2', 'public/type/OFL.txt', 'public/type/OFL-Noto-Serif-SC.txt',
  'prisma/migrations/*.toml', 'prisma/migrations/*/migration.sql',
  'prisma/postgres/migrations/*.toml', 'prisma/postgres/migrations/*/migration.sql',
]);
for (const file of [
  ...runtime,
  'package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'vercel.json',
  'postcss.config.mjs', 'tailwind.config.ts', 'prisma/schema.prisma',
  'scripts/assets.mjs', 'scripts/generate-client.mjs', 'scripts/postgres.mjs',
  'src/styles/generated-fonts.css', 'src/lib/generated-image-manifest.json', 'src/lib/generated-theme-portraits.json',
  'public/brand/favicon.png', 'public/brand/studio-cover.webp',
  'public/studio-audio/study-1.wav', 'public/studio-audio/study-2.wav', 'public/studio-audio/study-3.wav',
]) {
  await copy(appRoot, file);
}

// Share the catalogue adapters with the standalone music service. Do not stage its API or settings.
const catalogRoot = resolve(appRoot, '../../services/password-verifier');
for (const file of ['lib/music-catalog.mjs', 'THIRD_PARTY_NOTICES.md', 'third_party/LX-Music-Apache-2.0.txt']) {
  const destination = join(stage, 'shared-catalog', file.replace(/^lib\//, ''));
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(join(catalogRoot, file), destination);
}

// The legacy repository owns these public assets, including font licenses.
for (const file of gitFiles(legacyRoot, ['--cached', '--', 'public/fonts', 'public/images'])) {
  if (!file.startsWith('public/images/emotes/netease/')) await copy(legacyRoot, file);
}
console.log(stage);
