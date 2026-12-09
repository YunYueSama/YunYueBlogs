-- Move the existing public contact links into the same settings record as the about page.
-- New installations have no contact links until their owner supplies them.
ALTER TABLE "SiteSetting" ADD COLUMN "githubUrl" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SiteSetting" ADD COLUMN "contactEmail" TEXT NOT NULL DEFAULT '';
UPDATE "SiteSetting" SET "githubUrl" = 'https://github.com/YunYueSama', "contactEmail" = '1679476741@qq.com' WHERE "id" = 'default';
