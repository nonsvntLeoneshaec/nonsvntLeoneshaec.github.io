#!/usr/bin/env node
/**
 * Add an everyday photo to the site, with all metadata (EXIF, GPS location, camera info) removed.
 *
 *   npm run add-photo -- <image> --alt "What is in the photo" [--caption "..."] [--date 2026-12-17]
 *                        [--place "Kyoto"] [--name short-name]
 *
 * Creates src/content/photos/<date>-<name>/ with:
 *   photo.jpg  re-encoded copy: rotated upright, longest side at most 2400 px, no metadata
 *   index.md   date, alt text, optional caption / place
 * The original file is never modified or copied.
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    alt: { type: 'string' },
    caption: { type: 'string' },
    date: { type: 'string' },
    place: { type: 'string' },
    name: { type: 'string' },
  },
});

const input = positionals[0];
if (!input || !values.alt) {
  console.error('Usage: npm run add-photo -- <image> --alt "description" [--caption ...] [--date YYYY-MM-DD] [--place ...] [--name ...]');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const date = values.date ?? today;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error(`--date must look like 2026-12-17 (got "${date}")`);
  process.exit(1);
}

const slugify = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const name = slugify(values.name ?? path.parse(input).name) || 'photo';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let dir = path.join(root, 'src', 'content', 'photos', `${date}-${name}`);
for (let n = 2; ; n++) {
  try {
    await access(dir);
    dir = path.join(root, 'src', 'content', 'photos', `${date}-${name}-${n}`);
  } catch {
    break;
  }
}
await mkdir(dir, { recursive: true });

// .rotate() applies the EXIF orientation; sharp drops all metadata unless asked to keep it.
const info = await sharp(input)
  .rotate()
  .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
  .jpeg({ quality: 85, mozjpeg: true })
  .toFile(path.join(dir, 'photo.jpg'));

const check = await sharp(path.join(dir, 'photo.jpg')).metadata();
if (check.exif || check.xmp || check.iptc) {
  console.error('Metadata is still present in the output — aborting. Check the file manually.');
  process.exit(1);
}

const yaml = (s) => JSON.stringify(s); // JSON strings are valid YAML scalars
const lines = [
  '---',
  `date: ${date}`,
  'image: ./photo.jpg',
  `alt: ${yaml(values.alt)}`,
  values.caption ? `caption: ${yaml(values.caption)}` : null,
  values.place ? `place: ${yaml(values.place)}` : null,
  '---',
  '',
].filter((l) => l !== null);
await writeFile(path.join(dir, 'index.md'), lines.join('\n'), 'utf8');

console.log(`Added ${path.relative(root, dir)} (${info.width}×${info.height}, metadata removed)`);
