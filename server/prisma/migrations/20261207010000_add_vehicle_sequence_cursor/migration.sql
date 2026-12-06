
-- CreateTable
CREATE TABLE "VehicleSequenceCursor" (
    "vehicleId" TEXT NOT NULL PRIMARY KEY,
    "lastSequenceNo" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);
