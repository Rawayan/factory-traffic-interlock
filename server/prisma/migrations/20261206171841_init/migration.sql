-- CreateTable
CREATE TABLE "Junction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "location" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "controllerStatus" TEXT NOT NULL DEFAULT 'ONLINE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SignalState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "desiredState" TEXT NOT NULL DEFAULT 'ALL_RED',
    "actualState" TEXT NOT NULL DEFAULT 'ALL_RED',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SignalState_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VehicleQueue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VehicleQueue_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TelemetryEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "junctionId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "sequenceNo" INTEGER NOT NULL,
    "occurredAt" DATETIME NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
    "payloadJson" TEXT,
    CONSTRAINT "TelemetryEvent_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "direction" TEXT,
    "mode" TEXT,
    "details" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ControllerCommand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "commandType" TEXT NOT NULL,
    "direction" TEXT,
    "desiredState" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "responseMessage" TEXT,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" DATETIME,
    "timeoutAt" DATETIME,
    CONSTRAINT "ControllerCommand_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Transition" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "junctionId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "fromState" TEXT NOT NULL,
    "toState" TEXT NOT NULL,
    "phase" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "startedAt" DATETIME,
    "scheduledFor" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Transition_junctionId_fkey" FOREIGN KEY ("junctionId") REFERENCES "Junction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Junction_name_key" ON "Junction"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Junction_code_key" ON "Junction"("code");

-- CreateIndex
CREATE INDEX "Junction_mode_idx" ON "Junction"("mode");

-- CreateIndex
CREATE INDEX "Junction_isActive_idx" ON "Junction"("isActive");

-- CreateIndex
CREATE INDEX "SignalState_junctionId_idx" ON "SignalState"("junctionId");

-- CreateIndex
CREATE UNIQUE INDEX "SignalState_junctionId_direction_key" ON "SignalState"("junctionId", "direction");

-- CreateIndex
CREATE INDEX "VehicleQueue_junctionId_idx" ON "VehicleQueue"("junctionId");

-- CreateIndex
CREATE UNIQUE INDEX "VehicleQueue_junctionId_direction_key" ON "VehicleQueue"("junctionId", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "TelemetryEvent_eventId_key" ON "TelemetryEvent"("eventId");

-- CreateIndex
CREATE INDEX "TelemetryEvent_junctionId_receivedAt_idx" ON "TelemetryEvent"("junctionId", "receivedAt");

-- CreateIndex
CREATE INDEX "TelemetryEvent_vehicleId_sequenceNo_idx" ON "TelemetryEvent"("vehicleId", "sequenceNo");

-- CreateIndex
CREATE INDEX "TelemetryEvent_eventType_idx" ON "TelemetryEvent"("eventType");

-- CreateIndex
CREATE UNIQUE INDEX "TelemetryEvent_vehicleId_sequenceNo_key" ON "TelemetryEvent"("vehicleId", "sequenceNo");

-- CreateIndex
CREATE INDEX "AuditLog_junctionId_createdAt_idx" ON "AuditLog"("junctionId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_eventType_idx" ON "AuditLog"("eventType");

-- CreateIndex
CREATE INDEX "AuditLog_direction_idx" ON "AuditLog"("direction");

-- CreateIndex
CREATE INDEX "AuditLog_mode_idx" ON "AuditLog"("mode");

-- CreateIndex
CREATE INDEX "ControllerCommand_junctionId_issuedAt_idx" ON "ControllerCommand"("junctionId", "issuedAt");

-- CreateIndex
CREATE INDEX "ControllerCommand_status_idx" ON "ControllerCommand"("status");

-- CreateIndex
CREATE INDEX "Transition_junctionId_status_idx" ON "Transition"("junctionId", "status");

-- CreateIndex
CREATE INDEX "Transition_scheduledFor_idx" ON "Transition"("scheduledFor");
