-- CreateTable
CREATE TABLE "ManualOverride" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ManualOverride_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ManualOverride_junctionId_status_idx" ON "ManualOverride"("junctionId", "status");

-- CreateIndex
CREATE INDEX "ManualOverride_expiresAt_idx" ON "ManualOverride"("expiresAt");
