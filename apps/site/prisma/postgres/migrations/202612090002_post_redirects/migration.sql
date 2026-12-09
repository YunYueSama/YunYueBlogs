CREATE TABLE "PostRedirect" (
    "slug" TEXT NOT NULL PRIMARY KEY,
    "postId" TEXT NOT NULL,
    CONSTRAINT "PostRedirect_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PostRedirect_postId_idx" ON "PostRedirect"("postId");
