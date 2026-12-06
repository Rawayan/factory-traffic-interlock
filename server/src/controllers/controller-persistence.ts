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
   * Persist desired signal states and the command before
   * sending anything to the physical/simulated controller.
   */
  async recordIssued(command: DomainControllerCommand): Promise<void> {
    await prisma.$transaction(async (tx) => {
      for (const [direction, desiredState] of Object.entries(
        command.desiredStates,
      )) {
        if (!desiredState) continue;

        await tx.signalState.updateMany({
          where: {
            junctionId: command.junctionId,
            direction,
          },
          data: {
            desiredState,
          },
        });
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
   * Persist the controller response.
   * Actual signal states are changed only for a successful ACK.
   */
  async recordAcknowledgement(
    command: DomainControllerCommand,
    acknowledgement: ControllerAcknowledgement,
    actualState: JunctionState,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updateResult = await tx.controllerCommand.updateMany({
        where: {
          id: command.id,
          status: "PENDING",
        },
        data: {
          status: acknowledgement.status,
          responseMessage: acknowledgement.message,
          acknowledgedAt: acknowledgement.acknowledgedAt,
        },
      });

      if (updateResult.count === 0) {
        throw new Error(
          `Controller command ${command.id} is not pending.`,
        );
      }

      if (acknowledgement.status === "ACK") {
        for (const direction of Object.values(Direction)) {
          await tx.signalState.updateMany({
            where: {
              junctionId: command.junctionId,
              direction,
            },
            data: {
              actualState: actualState.signals[direction].actualState,
            },
          });
        }

        await tx.junction.update({
          where: {
            id: command.junctionId,
          },
          data: {
            controllerStatus: "ONLINE",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          junctionId: command.junctionId,
          eventType: `CONTROLLER_COMMAND_${acknowledgement.status}`,
          entityType: "CONTROLLER_COMMAND",
          entityId: command.id,
          direction: command.stage.direction ?? null,
          details: JSON.stringify({
            commandId: command.id,
            status: acknowledgement.status,
            message: acknowledgement.message,
            acknowledgedAt: acknowledgement.acknowledgedAt,
          }),
        },
      });
    });
  }

  /**
   * Persist NACK, OFFLINE, or TIMEOUT.
   * Never update actual signal states on failure.
   */
  async recordFailure(
    command: DomainControllerCommand,
    status: Exclude<PersistedCommandStatus, "ACK">,
    message: string,
    failedState: JunctionState,
    acknowledgedAt?: Date,
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updateResult = await tx.controllerCommand.updateMany({
        where: {
          id: command.id,
          status: "PENDING",
        },
        data: {
          status,
          responseMessage: message,
          acknowledgedAt: acknowledgedAt ?? null,
          timeoutAt: status === "TIMEOUT" ? new Date() : null,
        },
      });

      if (updateResult.count === 0) {
        throw new Error(
          `Controller command ${command.id} is not pending.`,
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
}

export const controllerPersistence = new ControllerPersistence();