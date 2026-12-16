-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "dedupe_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "notifications_recipient_guardian_id_dedupe_key_key" ON "notifications"("recipient_guardian_id", "dedupe_key");
