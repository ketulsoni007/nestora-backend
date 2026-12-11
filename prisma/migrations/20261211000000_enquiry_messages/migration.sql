-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('text', 'status');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('image', 'document');

-- AlterTable
ALTER TABLE "enquiries" ADD COLUMN     "agent_cleared_at" TIMESTAMP(3),
ADD COLUMN     "agent_last_read_at" TIMESTAMP(3),
ADD COLUMN     "buyer_cleared_at" TIMESTAMP(3),
ADD COLUMN     "buyer_last_read_at" TIMESTAMP(3),
ADD COLUMN     "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "phone_shared" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "enquiry_messages" (
    "id" TEXT NOT NULL,
    "enquiry_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "kind" "MessageKind" NOT NULL DEFAULT 'text',
    "body" VARCHAR(2000),
    "status_change" "EnquiryStatus",
    "edited_at" TIMESTAMP(3),
    "original_body" VARCHAR(2000),
    "deleted_at" TIMESTAMP(3),
    "deleted_by_id" TEXT,
    "hidden_for_buyer_at" TIMESTAMP(3),
    "hidden_for_agent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enquiry_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_attachments" (
    "id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "storage_path" VARCHAR(500) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "enquiry_messages_enquiry_id_created_at_idx" ON "enquiry_messages"("enquiry_id", "created_at");

-- CreateIndex
CREATE INDEX "enquiry_messages_sender_id_idx" ON "enquiry_messages"("sender_id");

-- CreateIndex
CREATE UNIQUE INDEX "message_attachments_storage_path_key" ON "message_attachments"("storage_path");

-- CreateIndex
CREATE INDEX "message_attachments_message_id_sort_order_idx" ON "message_attachments"("message_id", "sort_order");

-- CreateIndex
CREATE INDEX "enquiries_user_id_last_message_at_idx" ON "enquiries"("user_id", "last_message_at");

-- CreateIndex
CREATE INDEX "enquiries_agent_id_last_message_at_idx" ON "enquiries"("agent_id", "last_message_at");

-- AddForeignKey
ALTER TABLE "enquiry_messages" ADD CONSTRAINT "enquiry_messages_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "enquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiry_messages" ADD CONSTRAINT "enquiry_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquiry_messages" ADD CONSTRAINT "enquiry_messages_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "enquiry_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: existing enquiries become conversations.
-- The buyer's enquiry text is the first message; an agent reply becomes the second.
INSERT INTO "enquiry_messages" ("id", "enquiry_id", "sender_id", "kind", "body", "created_at")
SELECT gen_random_uuid()::text, e."id", e."user_id", 'text', e."message", e."created_at"
FROM "enquiries" e;

INSERT INTO "enquiry_messages" ("id", "enquiry_id", "sender_id", "kind", "body", "created_at")
SELECT gen_random_uuid()::text, e."id", e."agent_id", 'text', e."reply", e."replied_at"
FROM "enquiries" e
WHERE e."reply" IS NOT NULL AND e."replied_at" IS NOT NULL;

UPDATE "enquiries"
SET "last_message_at" = COALESCE("replied_at", "created_at"),
    -- Each side has read up to its own last message; an agent reply shows as unread to the buyer.
    "buyer_last_read_at" = "created_at",
    "agent_last_read_at" = "replied_at";
