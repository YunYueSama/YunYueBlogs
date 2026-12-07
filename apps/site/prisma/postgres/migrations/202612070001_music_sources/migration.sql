CREATE TABLE "MusicSourceFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "platforms" TEXT NOT NULL,
    "hosts" TEXT NOT NULL,
    "code" TEXT NOT NULL
);
ALTER TABLE "SiteSetting" ADD COLUMN "musicProvider" TEXT NOT NULL DEFAULT 'deployment';
ALTER TABLE "SiteSetting" ADD COLUMN "musicAccountFallback" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SiteSetting" ADD COLUMN "musicScriptId" TEXT REFERENCES "MusicSourceFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
