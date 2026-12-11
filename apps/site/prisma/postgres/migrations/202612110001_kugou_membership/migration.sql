CREATE TABLE "KugouMembership" (
    "accountKey" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unknown',
    "rewardType" TEXT NOT NULL DEFAULT '',
    "expiresAt" TIMESTAMP(3),
    "checkedAt" TIMESTAMP(3),
    "checkAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimState" TEXT NOT NULL DEFAULT 'idle',
    "upgradeState" TEXT NOT NULL DEFAULT 'idle',
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    CONSTRAINT "KugouMembership_pkey" PRIMARY KEY ("accountKey", "day")
);
