-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_VehicleSequenceCursor" (
    "vehicleId" TEXT NOT NULL PRIMARY KEY,
    "lastSequenceNo" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_VehicleSequenceCursor" ("lastSequenceNo", "updatedAt", "vehicleId") SELECT "lastSequenceNo", "updatedAt", "vehicleId" FROM "VehicleSequenceCursor";
DROP TABLE "VehicleSequenceCursor";
ALTER TABLE "new_VehicleSequenceCursor" RENAME TO "VehicleSequenceCursor";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
