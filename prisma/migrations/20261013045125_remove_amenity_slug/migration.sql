/*
  Warnings:

  - You are about to drop the column `slug` on the `amenities` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "amenities_slug_key";

-- AlterTable
ALTER TABLE "amenities" DROP COLUMN "slug";
