ALTER TABLE "Media" ADD COLUMN "deletedAt" TIMESTAMP(3);
CREATE INDEX "Media_deletedAt_createdAt_id_idx" ON "Media"("deletedAt", "createdAt", "id");

CREATE TABLE "ImagebedSetting" (
  "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
  "name" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  "encryptedToken" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1
);
