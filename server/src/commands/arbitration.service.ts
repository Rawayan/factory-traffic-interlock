
import prisma from "../config/prisma.js";
import { junctionActor } from "../domain/junction-actor.js";
import {
  requestTransitionCancellation,
  startGreenTransition,
  waitForTransitionIdle,
} from "../transitions/transition.service.js";
import {
  resolveJunction,
  type ResolvedJunction,
} from "../junctions/resolve-junction.js";

const MANUAL_OVERRIDE_MS = 5 * 60 * 1000;

const DIRECTIONS = ["NORTH", "SOUTH", "EAST", "WEST"] as const;

type Direction = (typeof DIRECTIONS)[number];

const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();

function isDirection(value: string): value is Direction {
  return DIRECTIONS.includes(value as Direction);
}

async function requireJunction(
  idOrCode: string,
): Promise<ResolvedJunction> {
  const junction = await resolveJunction(idOrCode);

  if (!junction) {
    throw new Error("Junction not found.");
  }

  return junction;
}

async function writeAudit(
  junctionId: string,
  eventType: string,
  direction: string | null,
  details: Record<string, unknown>,
) {
  await prisma.auditLog.create({
    data: {
      junctionId,
      eventType,
      entityType: "ARBITRATION",
      direction,
      details: JSON.stringify(details),
    },
  });
}

async function expireManualOverride(
  junctionId: string,
  overrideId: string,
) {
  await junctionActor.run(junctionId, async () => {
    const override = await prisma.manualOverride.findFirst({
      where: {
        id: overrideId,
        junctionId,
        status: "ACTIVE",
      },
    });

    if (!override || override.expiresAt > new Date()) return;

    await prisma.$transaction([
      prisma.manualOverride.update({
        where: { id: override.id },
        data: { status: "EXPIRED" },
      }),
      prisma.junction.updateMany({
        where: {
          id: junctionId,
          mode: "MANUAL",
        },
        data: { mode: "AUTOMATIC" },
      }),
      prisma.auditLog.create({
        data: {
          junctionId,
          eventType: "MANUAL_OVERRIDE_EXPIRED",
          entityType: "MANUAL_OVERRIDE",
          entityId: override.id,
          direction: override.direction,
          mode: "AUTOMATIC",
          details: JSON.stringify({
            expiredAt: new Date().toISOString(),
          }),
        },
      }),
    ]);

    expiryTimers.delete(override.id);
  });
}

function scheduleExpiration(
  junctionId: string,
  overrideId: string,
  expiresAt: Date,
) {
  const existing = expiryTimers.get(overrideId);

  if (existing) clearTimeout(existing);

  const remaining = Math.max(
    0,
    expiresAt.getTime() - Date.now(),
  );

  const timer = setTimeout(() => {
    void expireManualOverride(junctionId, overrideId);
  }, remaining);

  expiryTimers.set(overrideId, timer);
}

/**
 * Re-arms override expiry timers after a restart. Active overrides
 * that are still in the future are scheduled again; already expired
 * ones are handled by the recovery service.
 */
export async function restoreManualOverrideTimers(): Promise<void> {
  const overrides = await prisma.manualOverride.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      junctionId: true,
      expiresAt: true,
    },
  });

  for (const override of overrides) {
    scheduleExpiration(
      override.junctionId,
      override.id,
      override.expiresAt,
    );
  }
}

export async function requestManualGreen(
  junctionIdOrCode: string,
  direction: Direction,
  requestedBy = "OPERATOR",
) {
  const resolved = await requireJunction(junctionIdOrCode);
  const junctionId = resolved.id;

  return junctionActor.run(junctionId, async () => {
    const junction = await prisma.junction.findUnique({
      where: { id: junctionId },
    });

    if (!junction) throw new Error("Junction not found.");

    if (junction.mode === "EMERGENCY") {
      throw new Error("Manual command rejected: emergency is active.");
    }

    if (junction.mode === "FAIL_SAFE") {
      throw new Error("Manual command rejected: junction is FAIL_SAFE.");
    }

    if (junction.controllerStatus !== "ONLINE") {
      throw new Error("Manual command rejected: controller is offline.");
    }

    const activeOverride = await prisma.manualOverride.findFirst({
      where: {
        junctionId,
        status: "ACTIVE",
        expiresAt: { gt: new Date() },
      },
    });

    if (activeOverride) {
      throw new Error("A manual override is already active.");
    }

    const expiresAt = new Date(Date.now() + MANUAL_OVERRIDE_MS);

    const override = await prisma.$transaction(async (tx) => {
      const created = await tx.manualOverride.create({
        data: {
          junctionId,
          direction,
          expiresAt,
        },
      });

      await tx.junction.update({
        where: { id: junctionId },
        data: { mode: "MANUAL" },
      });

      await tx.auditLog.create({
        data: {
          junctionId,
          eventType: "MANUAL_GREEN_REQUESTED",
          entityType: "MANUAL_OVERRIDE",
          entityId: created.id,
          direction,
          mode: "MANUAL",
          details: JSON.stringify({
            requestedBy,
            expiresAt,
          }),
        },
      });

      return created;
    });

    try {
      const transition = await startGreenTransition(
        junctionId,
        direction as never,
      );

      scheduleExpiration(junctionId, override.id, expiresAt);

      return {
        status: "ACCEPTED",
        override,
        transition,
      };
    } catch (error) {
      await prisma.$transaction([
        prisma.manualOverride.update({
          where: { id: override.id },
          data: { status: "CANCELLED" },
        }),
        prisma.junction.update({
          where: { id: junctionId },
          data: { mode: "AUTOMATIC" },
        }),
      ]);

      throw error;
    }
  });
}

export async function returnToAutomatic(junctionIdOrCode: string) {
  const resolved = await requireJunction(junctionIdOrCode);
  const junctionId = resolved.id;

  return junctionActor.run(junctionId, async () => {
    const junction = await prisma.junction.findUnique({
      where: { id: junctionId },
    });

    if (!junction) throw new Error("Junction not found.");

    if (junction.mode === "EMERGENCY") {
      throw new Error("Cannot return to automatic during an emergency.");
    }

    if (junction.mode === "FAIL_SAFE") {
      throw new Error("Cannot change mode while FAIL_SAFE is active.");
    }

    const overrides = await prisma.manualOverride.findMany({
      where: {
        junctionId,
        status: "ACTIVE",
      },
    });

    await prisma.$transaction(async (tx) => {
      await tx.manualOverride.updateMany({
        where: {
          junctionId,
          status: "ACTIVE",
        },
        data: { status: "CANCELLED" },
      });

      await tx.junction.update({
        where: { id: junctionId },
        data: { mode: "AUTOMATIC" },
      });

      await tx.auditLog.create({
        data: {
          junctionId,
          eventType: "RETURNED_TO_AUTOMATIC",
          entityType: "MANUAL_OVERRIDE",
          mode: "AUTOMATIC",
          details: JSON.stringify({
            cancelledOverrideIds: overrides.map((item) => item.id),
          }),
        },
      });
    });

    for (const override of overrides) {
      const timer = expiryTimers.get(override.id);
      if (timer) clearTimeout(timer);
      expiryTimers.delete(override.id);
    }

    return {
      status: "AUTOMATIC",
      junctionId,
    };
  });
}

/**
 * Emergency arbitration.
 * Emergency always takes precedence over manual mode.
 */
export async function requestEmergencyPreemption(
  junctionIdOrCode: string,
  direction: Direction,
  vehicleId: string,
) {
  const resolved = await requireJunction(junctionIdOrCode);
  const junctionId = resolved.id;

  const outcome = await junctionActor.run<
    { skipped: boolean }
  >(junctionId, async () => {
    const junction = await prisma.junction.findUnique({
      where: { id: junctionId },
    });

    if (!junction) throw new Error("Junction not found.");

    if (junction.controllerStatus !== "ONLINE") {
      throw new Error("Emergency transition blocked: controller is offline.");
    }

    // If the latest processed event for this vehicle is a clearance,
    // the arrival was already superseded (events arrived milliseconds
    // apart). Do not strand the junction in EMERGENCY for a vehicle
    // that is no longer present.
    const latestEvent = await prisma.telemetryEvent.findFirst({
      where: {
        junctionId,
        vehicleId,
        processingStatus: "PROCESSED",
      },
      orderBy: { sequenceNo: "desc" },
      select: { eventType: true },
    });

    if (latestEvent?.eventType === "VEHICLE_CLEARED") {
      return { skipped: true };
    }

    const overrides = await prisma.manualOverride.findMany({
      where: {
        junctionId,
        status: "ACTIVE",
      },
    });

    await prisma.$transaction(async (tx) => {
      await tx.manualOverride.updateMany({
        where: {
          junctionId,
          status: "ACTIVE",
        },
        data: { status: "CANCELLED" },
      });

      await tx.junction.update({
        where: { id: junctionId },
        data: { mode: "EMERGENCY" },
      });

      await tx.auditLog.create({
        data: {
          junctionId,
          eventType: "EMERGENCY_PREEMPTION_REQUESTED",
          entityType: "EMERGENCY",
          direction,
          mode: "EMERGENCY",
          details: JSON.stringify({
            vehicleId,
            cancelledOverrideIds: overrides.map((item) => item.id),
          }),
        },
      });
    });

    for (const override of overrides) {
      const timer = expiryTimers.get(override.id);
      if (timer) clearTimeout(timer);
      expiryTimers.delete(override.id);
    }

    // Ask the running plan to cancel at the next safe stage boundary.
    requestTransitionCancellation(junctionId);

    return { skipped: false };
  });

  if (outcome.skipped) {
    return {
      status: "SKIPPED",
      junctionId,
      direction,
      reason: "Vehicle already cleared; preemption not required.",
    };
  }

  // Wait outside the actor so the in-flight plan can finish its
  // current stage, then start the emergency plan from a settled
  // actual state. This preserves the mandatory clearance sequence.
  await waitForTransitionIdle(junctionId);

  return startGreenTransition(
    junctionId,
    direction as never,
  );
}

export async function finishEmergencyIfClear(
  junctionIdOrCode: string,
) {
  const resolved = await requireJunction(junctionIdOrCode);
  const junctionId = resolved.id;

  // Let any in-flight emergency transition settle before leaving
  // EMERGENCY, otherwise the plan and the mode change race.
  await waitForTransitionIdle(junctionId);

  return junctionActor.run(junctionId, async () => {
    const junction = await prisma.junction.findUnique({
      where: { id: junctionId },
      select: { mode: true },
    });

    if (!junction || junction.mode !== "EMERGENCY") return;

    const events = await prisma.telemetryEvent.findMany({
      where: {
        junctionId,
        vehicleType: "EMERGENCY",
        processingStatus: "PROCESSED",
      },
      orderBy: [
        { vehicleId: "asc" },
        { sequenceNo: "desc" },
      ],
      select: {
        vehicleId: true,
        eventType: true,
      },
    });

    const latestByVehicle = new Map<string, string>();

    for (const event of events) {
      if (!latestByVehicle.has(event.vehicleId)) {
        latestByVehicle.set(event.vehicleId, event.eventType);
      }
    }

    const emergencyStillActive = [...latestByVehicle.values()].some(
      (eventType) => eventType === "VEHICLE_ARRIVED",
    );

    if (emergencyStillActive) return;

    await prisma.junction.update({
      where: { id: junctionId },
      data: { mode: "AUTOMATIC" },
    });

    await writeAudit(
      junctionId,
      "EMERGENCY_CLEARED",
      null,
      { nextMode: "AUTOMATIC" },
    );
  });
}

export async function validateCommandDirection(value: unknown) {
  if (typeof value !== "string" || !isDirection(value)) {
    throw new Error("Invalid direction.");
  }

  return value;
}
