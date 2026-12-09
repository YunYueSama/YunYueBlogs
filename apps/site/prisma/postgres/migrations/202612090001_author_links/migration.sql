-- Preserve the previously hardcoded public links for an existing installation.
ALTER TABLE "SiteSetting" ADD COLUMN "githubUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSetting" ADD COLUMN "contactEmail" TEXT NOT NULL DEFAULT '';
UPDATE "SiteSetting" SET "githubUrl" = 'https://github.com/YunYueSama', "contactEmail" = '1679476741@qq.com' WHERE "id" = 'default';
