/**
 * Downloads free photos to a local folder, sorted by property type, so they
 * can be picked from the app's photo picker.
 *
 *   npm run images:download                      # ~100 photos (12 per type)
 *   npm run images:download -- --per-type=20     # more per type
 *   npm run images:download -- --out=D:/photos   # another folder
 *
 * Source:
 *   - Pixabay when PIXABAY_API_KEY is set in backend/.env (free key, shown on
 *     https://pixabay.com/api/docs/ once you are logged in). Best quality.
 *   - Otherwise Openverse (no key): openly licensed photos that allow
 *     commercial use.
 *
 * Writes <out>/<type>/<type>-01.jpg ... and CREDITS.txt (author + licence).
 * Safe to run again: files that already exist are kept.
 */
import 'dotenv/config';

import { createWriteStream, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** A few searches per type, so the photos are varied (exteriors and interiors). */
const QUERIES = {
  apartment: ['apartment building', 'apartment living room', 'bedroom interior', 'modern kitchen'],
  villa: ['luxury villa', 'villa swimming pool', 'luxury house interior', 'modern house exterior'],
  independent_house: ['house exterior', 'family house', 'living room interior', 'suburban house'],
  plot: ['empty land', 'vacant lot', 'open field land', 'land for sale'],
  commercial: ['showroom interior', 'commercial building', 'restaurant interior', 'banquet hall'],
  office: ['office interior', 'office workspace', 'meeting room', 'office building'],
  shop: ['shop interior', 'store front', 'retail store', 'boutique interior'],
  warehouse: ['warehouse interior', 'industrial warehouse', 'warehouse shelves', 'industrial building'],
  other: ['farmhouse', 'countryside house', 'hostel room', 'garden venue'],
};

const args = process.argv.slice(2);
const arg = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');

const perType = Math.min(Math.max(Number(arg('per-type') ?? 12) || 12, 1), 60);
const outDir = arg('out') ?? join(homedir(), 'Pictures', 'nestora-demo-images');
const pixabayKey = process.env.PIXABAY_API_KEY;

const USER_AGENT = 'NestoraDemoImageDownloader/1.0';

/** @typedef {{ id: string, url: string, ext: string, credit: string }} Photo */

/** @returns {Promise<Photo[]>} */
async function searchPixabay(query, count) {
  const url = new URL('https://pixabay.com/api/');
  url.searchParams.set('key', pixabayKey);
  url.searchParams.set('q', query);
  url.searchParams.set('image_type', 'photo');
  url.searchParams.set('orientation', 'horizontal');
  url.searchParams.set('safesearch', 'true');
  url.searchParams.set('per_page', String(Math.min(Math.max(count, 3), 200)));

  const response = await fetch(url);
  if (response.status === 400) throw new Error('Pixabay rejected the request (check PIXABAY_API_KEY).');
  if (response.status === 429) throw new Error('Pixabay rate limit reached. Wait a minute and run again.');
  if (!response.ok) throw new Error(`Pixabay search "${query}" failed: ${response.status}`);
  const body = await response.json();
  return (body.hits ?? []).map((hit) => ({
    id: `pixabay-${hit.id}`,
    // largeImageURL is at most 1280px wide.
    url: hit.largeImageURL,
    ext: 'jpg',
    credit: `Image by ${hit.user} on Pixabay  ${hit.pageURL}`,
  }));
}

/** @returns {Promise<Photo[]>} */
async function searchOpenverse(query, count) {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('page_size', String(Math.min(count, 20)));
  url.searchParams.set('license_type', 'commercial');
  url.searchParams.set('category', 'photograph');
  url.searchParams.set('aspect_ratio', 'wide');
  url.searchParams.set('mature', 'false');

  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (response.status === 429) throw new Error('Openverse rate limit reached. Wait a while and run again.');
  if (!response.ok) throw new Error(`Openverse search "${query}" failed: ${response.status}`);
  const body = await response.json();
  return (body.results ?? [])
    .filter((item) => item.url && ['jpg', 'jpeg', 'png', 'webp'].includes((item.filetype ?? 'jpg').toLowerCase()))
    .map((item) => ({
      id: `openverse-${item.id}`,
      url: item.url,
      ext: (item.filetype ?? 'jpg').toLowerCase().replace('jpeg', 'jpg'),
      credit:
        `"${item.title ?? 'Untitled'}" by ${item.creator ?? 'unknown'}, ` +
        `${(item.license ?? '').toUpperCase()} ${item.license_version ?? ''}  ${item.foreign_landing_url ?? item.url}`,
    }));
}

async function download(url, file) {
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
}

async function main() {
  const source = pixabayKey ? 'Pixabay' : 'Openverse';
  const search = pixabayKey ? searchPixabay : searchOpenverse;

  mkdirSync(outDir, { recursive: true });
  console.log(`Source: ${source}. Saving ${perType} photos per type to ${outDir}\n`);

  const credits = [];
  const usedIds = new Set(); // never the same photo twice, even across types
  let downloaded = 0;
  let kept = 0;
  let failed = 0;

  for (const [type, queries] of Object.entries(QUERIES)) {
    const typeDir = join(outDir, type);
    mkdirSync(typeDir, { recursive: true });
    const existing = new Set(readdirSync(typeDir));

    // Extra results per query, to cover duplicates and failed downloads.
    const perQuery = Math.ceil(perType / queries.length) * 2 + 2;
    const pools = [];
    for (const query of queries) pools.push(await search(query, perQuery));

    let saved = 0;
    while (saved < perType && pools.some((pool) => pool.length)) {
      for (const pool of pools) {
        if (saved >= perType) break;
        const photo = pool.shift();
        if (!photo || usedIds.has(photo.id)) continue;
        usedIds.add(photo.id);

        const base = `${type}-${String(saved + 1).padStart(2, '0')}`;
        const already = [...existing].find((file) => file.startsWith(`${base}.`));
        if (already) {
          kept += 1;
          saved += 1;
          continue;
        }

        const name = `${base}.${photo.ext}`;
        try {
          await download(photo.url, join(typeDir, name));
          credits.push(`${type}/${name}  ${photo.credit}`);
          downloaded += 1;
          saved += 1;
          process.stdout.write(`\r${type.padEnd(18)} ${saved}/${perType}   `);
        } catch {
          failed += 1; // dead link on the source site: try the next photo
        }
      }
    }
    process.stdout.write(`\r${type.padEnd(18)} ${saved} photos      \n`);
  }

  if (credits.length) {
    writeFileSync(
      join(outDir, `CREDITS-${source.toLowerCase()}.txt`),
      `Photos from ${source}. Keep this file: it lists the author and licence of each photo.\n\n${credits.join('\n')}\n`,
      { flag: 'a' },
    );
  }

  console.log(
    `\nDone. ${downloaded} downloaded, ${kept} already there` +
      (failed ? `, ${failed} skipped (broken links)` : '') +
      `.\nFolder: ${outDir}`,
  );
}

main().catch((error) => {
  console.error(`\n${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
