/**
 * Seeds 90 demo listings (10 per property type) for one agent, without images.
 *
 *   npm run seed:properties                       # default demo agent
 *   npm run seed:properties -- --agent=<user-id>  # another agent
 *   npm run seed:properties -- --dry-run          # check the data, write nothing
 *
 * Safe to run again: a listing whose title the agent already has is skipped.
 * Contact details are taken from the agent's own profile.
 * Images are left out on purpose: add them from the app's edit screen.
 */
import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../generated/prisma/client.js';
import { ListingStatus, PropertyType, UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { DEMO_LOCALITIES } from './demo-locations.js';
import { DEMO_LISTINGS, type DemoListing } from './demo-properties.data.js';

const DEFAULT_AGENT_ID = '932329cd-3c9c-4297-aaa1-38810348093a';
const PER_TYPE = 10;
/** Listings get publish dates spread over this many past days, so "newest" sorting looks natural. */
const SPREAD_DAYS = 60;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const agentId = args.find((arg) => arg.startsWith('--agent='))?.split('=')[1] ?? DEFAULT_AGENT_ID;

/** The same rules the API enforces, checked before anything is written. */
function validate(listings: DemoListing[]): string[] {
  const problems: string[] = [];
  const titles = new Set<string>();

  for (const type of Object.values(PropertyType)) {
    const count = listings.filter((l) => l.propertyType === type).length;
    if (count !== PER_TYPE) problems.push(`${type}: ${count} listings, expected ${PER_TYPE}`);
  }

  for (const l of listings) {
    const where = `"${l.title}"`;
    if (titles.has(l.title)) problems.push(`${where}: duplicate title`);
    titles.add(l.title);

    if (l.title.length < 10 || l.title.length > 200) problems.push(`${where}: title length`);
    if (l.price <= 0) problems.push(`${where}: price must be positive`);
    if (l.purpose === 'rent' && !l.rentPeriod) problems.push(`${where}: rent needs rentPeriod`);
    if (l.purpose === 'sale' && (l.rentPeriod || l.securityDeposit || l.preferredTenants || l.availableInDays !== undefined)) {
      problems.push(`${where}: rent-only fields on a sale listing`);
    }
    if (l.carpetArea != null && l.builtUpArea != null && l.carpetArea > l.builtUpArea) {
      problems.push(`${where}: carpet area above built-up area`);
    }
    if (l.floorNumber != null && l.totalFloors != null && l.floorNumber > l.totalFloors) {
      problems.push(`${where}: floor above total floors`);
    }
    if (l.reraNumber && l.reraNumber.length > 50) problems.push(`${where}: RERA number too long`);
    if (l.addressLine1.length > 200) problems.push(`${where}: address too long`);
    if (l.landmark && l.landmark.length > 150) problems.push(`${where}: landmark too long`);
  }

  return problems;
}

function dateOnly(daysFromNow: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date;
}

async function main() {
  const problems = validate(DEMO_LISTINGS);
  if (problems.length) {
    throw new Error(`Demo data is invalid:\n  - ${problems.join('\n  - ')}`);
  }
  console.log(`Demo data OK: ${DEMO_LISTINGS.length} listings.`);

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set (check backend/.env)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    const agent = await prisma.user.findFirst({
      where: { id: agentId, deletedAt: null },
      select: { id: true, role: true, status: true, fullName: true, phone: true, email: true },
    });
    if (!agent) throw new Error(`No user with id ${agentId}`);
    if (agent.role !== UserRole.agent) throw new Error(`${agent.fullName} is a ${agent.role}, not an agent`);
    if (agent.status !== UserStatus.active) throw new Error(`${agent.fullName} is ${agent.status}, not active`);

    const amenityRows = await prisma.amenity.findMany({ select: { id: true, name: true } });
    const amenityIdByName = new Map(amenityRows.map((row) => [row.name.toLowerCase(), row.id]));
    const missingAmenities = new Set(
      DEMO_LISTINGS.flatMap((l) => l.amenities).filter((name) => !amenityIdByName.has(name.toLowerCase())),
    );
    if (missingAmenities.size) {
      console.warn(`Amenities not found, they will be skipped: ${[...missingAmenities].join(', ')}`);
    }

    const existing = await prisma.property.findMany({
      where: { agentId: agent.id, deletedAt: null, title: { in: DEMO_LISTINGS.map((l) => l.title) } },
      select: { title: true },
    });
    const existingTitles = new Set(existing.map((row) => row.title));
    const toCreate = DEMO_LISTINGS.filter((l) => !existingTitles.has(l.title));

    console.log(
      `Agent: ${agent.fullName}. Already seeded: ${existingTitles.size}. To create: ${toCreate.length}.`,
    );
    if (dryRun) {
      console.log('Dry run: nothing written.');
      return;
    }

    let created = 0;
    for (const [index, l] of toCreate.entries()) {
      const place = DEMO_LOCALITIES[l.locality];
      const isRent = l.purpose === 'rent';
      // Spread publish dates, newest first in the list order, with a few hours of jitter.
      const publishedAt = new Date(Date.now() - ((index * SPREAD_DAYS) / toCreate.length) * 86_400_000 - (index % 5) * 3_600_000);
      const amenityIds = [...new Set(l.amenities)]
        .map((name) => amenityIdByName.get(name.toLowerCase()))
        .filter((id): id is string => !!id);

      await prisma.property.create({
        data: {
          agentId: agent.id,
          title: l.title,
          description: l.description,
          purpose: l.purpose,
          propertyType: l.propertyType,
          price: l.price,
          rentPeriod: isRent ? l.rentPeriod : null,
          priceNegotiable: l.priceNegotiable ?? false,

          bedrooms: l.bedrooms ?? null,
          bathrooms: l.bathrooms ?? null,
          balconies: l.balconies ?? null,
          carpetArea: l.carpetArea ?? null,
          builtUpArea: l.builtUpArea ?? null,
          areaUnit: l.areaUnit ?? 'sq_ft',
          floorNumber: l.floorNumber ?? null,
          totalFloors: l.totalFloors ?? null,
          propertyAgeYears: l.propertyAgeYears ?? null,
          parkingSpaces: l.parkingSpaces ?? 0,
          furnishing: l.furnishing ?? null,
          facing: l.facing ?? null,
          possessionStatus: isRent ? null : (l.possessionStatus ?? null),

          securityDeposit: isRent ? (l.securityDeposit ?? null) : null,
          maintenanceCharges: l.maintenanceCharges ?? null,
          availableFrom: isRent && l.availableInDays !== undefined ? dateOnly(l.availableInDays) : null,
          preferredTenants: isRent ? (l.preferredTenants ?? null) : null,

          reraNumber: l.reraNumber ?? null,

          addressLine1: l.addressLine1,
          addressLine2: l.addressLine2 ?? null,
          locality: place.locality,
          city: place.city,
          state: 'Gujarat',
          pinCode: place.pinCode,
          landmark: l.landmark ?? null,

          ownerType: l.ownerType ?? 'agent',
          contactName: agent.fullName,
          contactPhone: agent.phone,
          contactEmail: agent.email,
          visitAvailability: l.visitAvailability ?? null,
          preferredContactMethod: l.preferredContactMethod ?? null,

          status: ListingStatus.active,
          visibility: 'public',
          publishedAt,
          createdAt: publishedAt,

          amenities: amenityIds.length
            ? { createMany: { data: amenityIds.map((amenityId) => ({ amenityId })) } }
            : undefined,
        },
      });
      created += 1;
      process.stdout.write(`\rCreated ${created}/${toCreate.length}`);
    }
    if (created) process.stdout.write('\n');
    console.log(`Done. ${created} listings created as active, without images.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
