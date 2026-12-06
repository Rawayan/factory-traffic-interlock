
import prisma from "../config/prisma.js";

import {
  Direction,
  JunctionState,
} from "../domain/models.js";

import type {
  ControllerAcknowledgement,
  ControllerCommand as DomainControllerCommand,
} from "./controller-types.js";

export type PersistedCommandStatus =
  | "ACK"
  | "NACK"
  | "OFFLINE"
  | "TIMEOUT";

export class ControllerPersistence {
  /**
   * Save desired states and command before controller dispatch.
   */
  async recordIssued(
    command: DomainControllerCommand,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      for (const [direction, desiredState] of Object.entries(
        command.desiredStates,
      )) {
        if (!desiredState) continue;

        const result = await tx.signalState.updateMany({
          where: {
            junctionId: command.junctionId,
            direction,
          },
          data: {
            desiredState,
          },
        });

        if (result.count !== 1) {
          throw new Error(
            `Signal state not found: ${direction}`,
          );
        }
      }

      await tx.controllerCommand.create({
        data: {
          id: command.id,
          junctionId: command.junctionId,
          commandType: "SET_SIGNAL_STAGE",
          direction: command.stage.direction ?? null,
          desiredState: JSON.stringify(command.desiredStates),
          status: "PENDING",
          issuedAt: command.issuedAt,
        },
      });

      await tx.auditLog.create({
        data: {
          junctionId: command.junctionId,
          eventType: "CONTROLLER_COMMAND_ISSUED",
          entityType: "CONTROLLER_COMMAND",
          entityId: command.id,
          direction: command.stage.direction ?? null,
          details: JSON.stringify({
            commandId: command.id,
            phase: command.stage.phase,
            desiredStates: command.desiredStates,
            status: "PENDING",
          }),
        },
      });
    });
  }

  /**
   * Save successful ACK and update actual signal states.
   */
  async recordAcknowledgement(
    command: DomainControllerCommand,
    acknowledgement: ControllerAcknowledgement,
    actualState: JunctionState,
  ): Promise<void> {
    if (acknowledgement.status !== "ACK") {
      throw new Error(
        "recordAcknowledgement only accepts ACK responses.",
      );
    }

    await prisma.$transaction(async (tx) => {
      const result = await tx.controllerCommand.updateMany({
        where: {
          id: command.id,
          junctionId: command.junctionId,
          status: "PENDING",
        },
        data: {
          status: "ACK",
          responseMessage: acknowledgement.message,
          acknowledgedAt: acknowledgement.acknowledgedAt,
        },
      });

      if (result.count !== 1) {
        throw new Error(
          `Command ${command.id} is not pending or does not exist.`,
        );
      }

      for (const direction of Object.values(Direction)) {
        const signal = actualState.signals[direction];

        await tx.signalState.updateMany({
          where: {
            junctionId: command.junctionId,
            direction,
          },
          data: {
            actualState: signal.actualState,
            desiredState: signal.desiredState,
          },
        });
      }

      // Do not persist `mode` here. The mode is owned by the
      // arbitration/recovery layers and was captured when the plan
      // started; writing it back on every ACK could resurrect a mode
      // that changed mid-transition (for example EMERGENCY after the
      // emergency was cleared).
      await tx.junction.update({
        where: {
          id: command.junctionId,
        },
        data: {
          controllerStatus: "ONLINE",
        },
      });

      await tx.auditLog.create({
        data: {
          junctionId: command.junctionId,
          eventType: "CONTROLLER_COMMAND_ACK",
          entityType: "CONTROLLER_COMMAND",
          entityId: command.id,
          direction: command.stage.direction ?? null,
          details: JSON.stringify({
            commandId: command.id,
            status: "ACK",
            message: acknowledgement.message,
            acknowledgedAt: acknowledgement.acknowledgedAt,
            actualStates: actualState.signals,
          }),
        },
      });
    });
  }

  /**
   * Save NACK, OFFLINE, or TIMEOUT.
   * Actual signal states must remain unchanged.
   */
  async recordFailure(
    command: DomainControllerCommand,
    status: Exclude<PersistedCommandStatus, "ACK">,
    message: string,
    failedState: JunctionState,
    acknowledgedAt?: Date,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const result = await tx.controllerCommand.updateMany({
        where: {
          id: command.id,
          junctionId: command.junctionId,
          status: "PENDING",
        },
        data: {
          status,
          responseMessage: message,
          acknowledgedAt: acknowledgedAt ?? null,
          timeoutAt:
            status === "TIMEOUT" ? new Date() : null,
        },
      });

      if (result.count !== 1) {
        throw new Error(
          `Command ${command.id} is not pending or does not exist.`,
        );
      }

      await tx.junction.update({
        where: {
          id: command.junctionId,
        },
        data: {
          mode: failedState.mode,
          controllerStatus: failedState.controllerStatus,
        },
      });

      await tx.auditLog.create({
        data: {
          junctionId: command.junctionId,
          eventType: `CONTROLLER_COMMAND_${status}`,
          entityType: "CONTROLLER_COMMAND",
          entityId: command.id,
          direction: command.stage.direction ?? null,
          mode: failedState.mode,
          details: JSON.stringify({
            commandId: command.id,
            status,
            message,
            actualStatesUnchanged: true,
          }),
        },
      });
    });
  }

  /**
   * Check whether a command is still pending.
   */
  async isCommandPending(commandId: string): Promise<boolean> {
    const command = await prisma.controllerCommand.findFirst({
      where: {
        id: commandId,
        status: "PENDING",
      },
      select: {
        id: true,
      },
    });

    return command !== null;
  }

  /**
   * List persisted commands that are still awaiting acknowledgement.
   */
  async getPendingCommands(junctionId?: string) {
    return prisma.controllerCommand.findMany({
      where: {
        status: "PENDING",
        ...(junctionId ? { junctionId } : {}),
      },
      orderBy: { issuedAt: "desc" },
      take: 100,
    });
  }

  /**
   * Persist simulated controller online/offline status.
   */
  async recordControllerStatus(
    status: "ONLINE" | "OFFLINE",
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const junctions = await tx.junction.findMany({
        select: {
          id: true,
        },
      });

      await tx.junction.updateMany({
        data: {
          controllerStatus: status,
        },
      });

      if (junctions.length > 0) {
        await tx.auditLog.createMany({
          data: junctions.map((junction) => ({
            junctionId: junction.id,
            eventType: `CONTROLLER_${status}`,
            entityType: "CONTROLLER",
            details: JSON.stringify({
              controllerStatus: status,
              source: "SIMULATION",
            }),
          })),
        });
      }
    });
  }

  /**
   * Retrieve persisted controller and signal information.
   */
  async getControllerStatus(junctionId: string) {
    return prisma.junction.findUnique({
      where: {
        id: junctionId,
      },
      select: {
        id: true,
        name: true,
        code: true,
        mode: true,
        controllerStatus: true,
        signals: {
          orderBy: {
            direction: "asc",
          },
          select: {
            direction: true,
            desiredState: true,
            actualState: true,
          },
        },
      },
    });
  }
}

export const controllerPersistence =
  new ControllerPersistence();
