import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const legacyRoot = resolve(
  process.env.YUNYUE_LEGACY_ROOT || resolve(appRoot, '../../YunYueBlog'),
);

export async function prepareThemePortraits() {
  const files = {
    aoko: 'aoko-twilight-832c3b5a.webp',
    alice: 'alice-window-24d3c35e.webp',
    soujuurou: 'souju-classmates-official-606ec313.webp',
  };
  const portraits = {};
  for (const [theme, file] of Object.entries(files)) {
    // Keep the full frame so the mobile and desktop crops match during a slow load.
    const bytes = await sharp(resolve(appRoot, 'public/images/mahoyo', file))
      .resize({ height: 176 })
      .webp({ quality: 58, effort: 6 })
      .toBuffer();
    portraits[theme] = {
      src: '/images/mahoyo/' + file,
      preview: 'data:image/webp;base64,' + bytes.toString('base64'),
    };
  }
  await mkdir(resolve(appRoot, 'src/lib'), { recursive: true });
  await writeFile(resolve(appRoot, 'src/lib/generated-theme-portraits.json'), JSON.stringify(portraits));
}

async function prepareStudyImages() {
  // The mobile card is wide; the desktop card crops around object-position: 60% 42%.
  // Trim only pixels outside the widest desktop card, keeping the same focal point.
  const images = resolve(appRoot, 'public/images');
  const hero = sharp(resolve(images, 'home-hero.avif'));
  const { width, height } = await hero.metadata();
  const crop = Math.min(width, Math.ceil(height * 1.13));
  await Promise.all([
    hero.clone().resize({ width: 880, withoutEnlargement: true }).avif({ quality: 55 })
      .toFile(resolve(images, 'study-wide.avif')),
    hero.clone().extract({ left: Math.round((width - crop) * 0.6), top: 0, width: crop, height })
      .avif({ quality: 58 }).toFile(resolve(images, 'study-portrait.avif')),
  ]);
}

// Refresh local previews and responsive images without re-running database setup.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all([prepareThemePortraits(), prepareStudyImages()]);
}

export async function prepareAssets() {
  const dest = resolve(appRoot, 'public');
  await mkdir(dest, { recursive: true });
  await Promise.all(
    ['fonts', 'images'].map((name) =>
      cp(resolve(legacyRoot, 'public', name), resolve(dest, name), { recursive: true }),
    ),
  );
  await prepareThemePortraits();
  await mkdir(resolve(dest, 'brand'), { recursive: true });
  await sharp(resolve(dest, 'images/yunyue-avatar.webp'))
    .resize(48, 48)
    .png()
    .toFile(resolve(dest, 'brand/favicon.png'));
  await cp(
    resolve(appRoot, '../console/public/brand/studio-cover.webp'),
    resolve(dest, 'brand/studio-cover.webp'),
  );
  const fonts = await Promise.all(
    ['font-core.css', 'fonts.css'].map((name) =>
      readFile(resolve(legacyRoot, 'src/styles', name), 'utf8'),
    ),
  );
  await mkdir(resolve(appRoot, 'src/styles'), { recursive: true });
  await writeFile(resolve(appRoot, 'src/styles/generated-fonts.css'), fonts.join('\n'));
  await mkdir(resolve(appRoot, 'src/lib'), { recursive: true });
  await cp(
    resolve(legacyRoot, 'src/data/image-manifest.json'),
    resolve(appRoot, 'src/lib/generated-image-manifest.json'),
  );
}
