-- CreateEnum
CREATE TYPE "RentPeriod" AS ENUM ('monthly', 'yearly');

-- CreateEnum
CREATE TYPE "AreaUnit" AS ENUM ('sq_ft', 'sq_m', 'sq_yd', 'acre');

-- CreateEnum
CREATE TYPE "Facing" AS ENUM ('north', 'south', 'east', 'west', 'north_east', 'north_west', 'south_east', 'south_west');

-- CreateEnum
CREATE TYPE "PossessionStatus" AS ENUM ('ready_to_move', 'under_construction');

-- CreateEnum
CREATE TYPE "PreferredTenants" AS ENUM ('any', 'family', 'bachelors', 'company');

-- AlterTable
ALTER TABLE "properties" DROP COLUMN "latitude",
DROP COLUMN "longitude",
ADD COLUMN     "available_from" DATE,
ADD COLUMN     "facing" "Facing",
ADD COLUMN     "maintenance_charges" DECIMAL(12,2),
ADD COLUMN     "possession_status" "PossessionStatus",
ADD COLUMN     "preferred_tenants" "PreferredTenants",
ADD COLUMN     "price_negotiable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reference_number" SERIAL NOT NULL,
ADD COLUMN     "rejection_reason" VARCHAR(500),
ADD COLUMN     "rent_period" "RentPeriod",
ADD COLUMN     "rera_number" VARCHAR(50),
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_id" TEXT,
ADD COLUMN     "security_deposit" DECIMAL(14,2);

-- Convert area_unit from text to the enum in place (keeps existing values).
ALTER TABLE "properties" ALTER COLUMN "area_unit" DROP DEFAULT;
ALTER TABLE "properties" ALTER COLUMN "area_unit" TYPE "AreaUnit" USING (
  CASE WHEN "area_unit" IN ('sq_ft', 'sq_m', 'sq_yd', 'acre')
    THEN "area_unit"::"AreaUnit" ELSE 'sq_ft'::"AreaUnit" END
);
ALTER TABLE "properties" ALTER COLUMN "area_unit" SET DEFAULT 'sq_ft';

-- CreateIndex
CREATE UNIQUE INDEX "properties_reference_number_key" ON "properties"("reference_number");

-- CreateIndex
CREATE INDEX "properties_status_deleted_at_idx" ON "properties"("status", "deleted_at");

-- AddForeignKey
ALTER TABLE "properties" ADD CONSTRAINT "properties_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

