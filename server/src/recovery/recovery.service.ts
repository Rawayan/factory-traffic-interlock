
import prisma from "../config/prisma.js";
import { restoreManualOverrideTimers } from "../commands/arbitration.service.js";

export interface RecoverySummary {
  junctionsScanned: number;
  interruptedTransitions: number;
  timedOutCommands: number;
  expiredOverrides: number;
  failSafeJunctions: string[];
}

/**
 * Reconciles persisted state after an unclean shutdown.
 *
 * A crash can leave the system mid-transition: transition rows are
 * still PENDING/RUNNING and controller commands are still PENDING,
 * even though no actor is executing them. Because the last persisted
 * actual state may not match what the physical controller actually
 * did, the safe policy is to move every affected junction to
 * FAIL_SAFE + DEGRADED and require an operator reset.
 */
export async function recoverAfterRestart(): Promise<RecoverySummary> {
  const now = new Date();

  const junctions = await prisma.junction.findMany({
    select: { id: true },
  });

  const expiredOverrides = await prisma.manualOverride.updateMany({
    where: {
      status: "ACTIVE",
      expiresAt: { lte: now },
    },
    data: { status: "EXPIRED" },
  });

  const staleTransitions = await prisma.transition.findMany({
    where: { status: { in: ["PENDING", "RUNNING"] } },
    select: { id: true, junctionId: true },
  });

  const staleCommands = await prisma.controllerCommand.findMany({
    where: { status: "PENDING" },
    select: { id: true, junctionId: true },
  });

  if (
    staleTransitions.length === 0 &&
    staleCommands.length === 0
  ) {
    await restoreManualOverrideTimers();

    return {
      junctionsScanned: junctions.length,
      interruptedTransitions: 0,
      timedOutCommands: 0,
      expiredOverrides: expiredOverrides.count,
      failSafeJunctions: [],
    };
  }

  const affectedJunctions = new Set<string>();

  for (const transition of staleTransitions) {
    affectedJunctions.add(transition.junctionId);
  }

  for (const command of staleCommands) {
    affectedJunctions.add(command.junctionId);
  }

  await prisma.$transaction(async (tx) => {
    if (staleTransitions.length > 0) {
      await tx.transition.updateMany({
        where: { id: { in: staleTransitions.map((t) => t.id) } },
        data: {
          status: "INTERRUPTED",
          completedAt: now,
        },
      });
    }

    if (staleCommands.length > 0) {
      await tx.controllerCommand.updateMany({
        where: { id: { in: staleCommands.map((c) => c.id) } },
        data: {
          status: "TIMEOUT",
          timeoutAt: now,
          responseMessage:
            "Command was pending when the process restarted.",
        },
      });
    }

    for (const junctionId of affectedJunctions) {
      await tx.junction.update({
        where: { id: junctionId },
        data: {
          mode: "FAIL_SAFE",
          controllerStatus: "DEGRADED",
        },
      });

      await tx.auditLog.create({
        data: {
          junctionId,
          eventType: "CRASH_RECOVERY_FAIL_SAFE",
          entityType: "RECOVERY",
          mode: "FAIL_SAFE",
          details: JSON.stringify({
            reason:
              "Unclean shutdown detected while a transition/command was in flight.",
            interruptedTransitionIds: staleTransitions
              .filter((t) => t.junctionId === junctionId)
              .map((t) => t.id),
            timedOutCommandIds: staleCommands
              .filter((c) => c.junctionId === junctionId)
              .map((c) => c.id),
          }),
        },
      });
    }
  });

  await restoreManualOverrideTimers();

  return {
    junctionsScanned: junctions.length,
    interruptedTransitions: staleTransitions.length,
    timedOutCommands: staleCommands.length,
    expiredOverrides: expiredOverrides.count,
    failSafeJunctions: [...affectedJunctions],
  };
}
