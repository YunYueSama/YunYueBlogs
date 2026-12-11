CREATE TABLE "KugouMembership" (
    "accountKey" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unknown',
    "rewardType" TEXT NOT NULL DEFAULT '',
    "expiresAt" DATETIME,
    "checkedAt" DATETIME,
    "checkAfter" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimState" TEXT NOT NULL DEFAULT 'idle',
    "upgradeState" TEXT NOT NULL DEFAULT 'idle',
    "leaseToken" TEXT,
    "leaseUntil" DATETIME,
    PRIMARY KEY ("accountKey", "day")
);
