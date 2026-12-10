-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('new', 'in_progress', 'closed');

-- CreateTable
CREATE TABLE "enquiries" (
    "id" TEXT NOT NULL,
    "property_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "contact_phone" VARCHAR(20),
    "preferred_contact_method" "ContactMethod",
    "visit_date" DATE,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'new',
    "reply" VARCHAR(1000),
    "replied_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "enquiries_user_id_created_at_idx" ON "enquiries"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "enquiries_agent_id_status_created_at_idx" ON "enquiries"("agent_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "enquiries_property_id_user_id_status_idx" ON "enquiries"("property_id", "user_id", "status");

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
