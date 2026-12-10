/**
 * Gives every listing without photos a few photos of its own type, taken from
 * the folder `npm run images:download` fills. No app, no clicking.
 *
 *   npm run images:attach                          # 3 photos per listing
 *   npm run images:attach -- --per-listing=5       # up to 5 (the app's max)
 *   npm run images:attach -- --dir=D:/photos       # photos somewhere else
 *   npm run images:attach -- --dry-run             # show the plan, change nothing
 *
 * Only listings with NO photos are touched, so it never overwrites photos you
 * picked yourself, and running it again just skips what is already done.
 * Files go to the same bucket and folder layout as uploads from the app
 * (property-images/<propertyId>/...), so they can be removed or replaced there.
 */
import 'dotenv/config';

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';

import { PrismaPg } from '@prisma/adapter-pg';
import { createClient } from '@supabase/supabase-js';

import { PrismaClient } from '../../generated/prisma/client.js';
import { PropertyType } from '../../generated/prisma/enums.js';
import { MAX_PROPERTY_IMAGES, PROPERTY_IMAGES_BUCKET } from '../../modules/properties/properties.constants.js';

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
/** Same limit as uploads from the app. */
const MAX_FILE_BYTES = 3 * 1024 * 1024;

const args = process.argv.slice(2);
const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');

const dryRun = args.includes('--dry-run');
const perListing = Math.min(Math.max(Number(arg('per-listing') ?? 3) || 3, 1), MAX_PROPERTY_IMAGES);
const photosDir = arg('dir') ?? join(homedir(), 'Pictures', 'nestora-demo-images');

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (check backend/.env)`);
  return value;
}

/** Image files in <dir>/<type>/, sorted by name, skipping ones that are too big. */
function photosFor(type: string): string[] {
  const dir = join(photosDir, type);
  try {
    return readdirSync(dir)
      .filter((file) => CONTENT_TYPES[extname(file).toLowerCase()])
      .filter((file) => statSync(join(dir, file)).size <= MAX_FILE_BYTES)
      .sort()
      .map((file) => join(dir, file));
  } catch {
    return [];
  }
}

const uniqueName = (ext: string) =>
  `${Date.now()}-${Math.random().toString(36).substring(2, 10)}${ext === '.jpeg' ? '.jpg' : ext}`;

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env('DATABASE_URL') }) });
  const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SECRET_KEY'));
  const bucket = supabase.storage.from(PROPERTY_IMAGES_BUCKET);

  try {
    const listings = await prisma.property.findMany({
      where: { deletedAt: null, images: { none: {} } },
      select: { id: true, title: true, propertyType: true },
      orderBy: { referenceNumber: 'asc' },
    });

    if (listings.length === 0) {
      console.log('Every listing already has photos. Nothing to do.');
      return;
    }
    console.log(`Photos from: ${photosDir}`);
    console.log(`${listings.length} listings without photos; ${perListing} photos each.\n`);

    let attached = 0;
    let skipped = 0;

    for (const type of Object.values(PropertyType)) {
      const ofType = listings.filter((listing) => listing.propertyType === type);
      if (ofType.length === 0) continue;

      const photos = photosFor(type);
      if (photos.length === 0) {
        console.warn(`${type}: no photos in ${join(photosDir, type)}, ${ofType.length} listings skipped`);
        skipped += ofType.length;
        continue;
      }

      const count = Math.min(perListing, photos.length);
      // Listing n starts where listing n-1 stopped, so neighbours never share
      // photos and every photo is used before any repeats.
      for (const [n, listing] of ofType.entries()) {
        const chosen = Array.from({ length: count }, (_, k) => photos[(n * count + k) % photos.length]);

        if (dryRun) {
          console.log(`${listing.title}\n  ${chosen.map((file) => file.split(/[\\/]/).pop()).join(', ')}`);
          continue;
        }

        const uploaded: string[] = [];
        try {
          for (const file of chosen) {
            const ext = extname(file).toLowerCase();
            const path = `${listing.id}/${uniqueName(ext)}`;
            const { error } = await bucket.upload(path, readFileSync(file), {
              contentType: CONTENT_TYPES[ext],
              upsert: false,
            });
            if (error) throw new Error(`upload failed: ${error.message}`);
            uploaded.push(path);
          }

          await prisma.propertyImage.createMany({
            data: uploaded.map((path, index) => ({
              propertyId: listing.id,
              imageUrl: bucket.getPublicUrl(path).data.publicUrl,
              sortOrder: index,
              isCover: index === 0,
            })),
          });
          attached += 1;
          process.stdout.write(`\r${type.padEnd(18)} ${n + 1}/${ofType.length}   `);
        } catch (error) {
          // Don't leave orphan files behind for a listing that failed.
          if (uploaded.length) await bucket.remove(uploaded);
          skipped += 1;
          console.warn(`\n${listing.title}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (!dryRun) process.stdout.write(`\r${type.padEnd(18)} ${ofType.length} listings done\n`);
    }

    console.log(
      dryRun
        ? '\nDry run: nothing uploaded.'
        : `\nDone. Photos added to ${attached} listings${skipped ? `, ${skipped} skipped` : ''}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
