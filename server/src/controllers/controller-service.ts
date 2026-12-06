import { randomUUID } from "node:crypto";

import {
  ControllerStatus,
  JunctionMode,
  JunctionState,
  SignalColor,
  TransitionStage,
  Direction,
} from "../domain/models.js";

import { applyDesiredSignalStage } from "../domain/state-machine.js";
import {
  setControllerStatus,
  setJunctionMode,
} from "../domain/junction-state.js";
import {
  junctionActor,
  JunctionActor,
} from "../domain/junction-actor.js";

import type { ControllerAdapter } from "./controller-adapter.js";
import {
  ControllerCommand,
  ControllerExecutionResult,
} from "./controller-types.js";

import { applyActualSignalStage } from "./controller-state.js";
import { simulatedController } from "./simulated-controller.js";
import {
  ControllerPersistence,
  controllerPersistence,
} from "./controller-persistence.js";

export class ControllerService {
  constructor(
    private readonly adapter: ControllerAdapter,
    private readonly acknowledgementTimeoutMs = 3000,
    private readonly actor: JunctionActor = junctionActor,
    private readonly persistence: ControllerPersistence | null = null,
  ) {
    if (
      !Number.isInteger(acknowledgementTimeoutMs) ||
      acknowledgementTimeoutMs <= 0
    ) {
      throw new Error(
        "Acknowledgement timeout must be a positive integer.",
      );
    }
  }

  async executeStage(
    state: JunctionState,
    stage: TransitionStage,
  ): Promise<ControllerExecutionResult> {
    return this.actor.run(state.id, async () => {
      const desiredState = applyDesiredSignalStage(state, stage);

      const command = this.createCommand(desiredState, stage);

      /*
       * STEP 1:
       * Persist command and desired states before dispatch.
       *
       * If persistence fails, do not send the command
       * to the controller.
       */
      if (this.persistence) {
        await this.persistence.recordIssued(command);
      }

      /*
       * STEP 2:
       * Dispatch and wait for controller acknowledgement.
       */
      let acknowledgement;

      try {
        await this.adapter.dispatch(command);

        acknowledgement =
          await this.adapter.waitForAcknowledgement(
            command.id,
            this.acknowledgementTimeoutMs,
          );
      } catch (error) {
        const failedState = this.enterFailSafe(
          desiredState,
          "TIMEOUT",
        );

        const message =
          error instanceof Error
            ? error.message
            : "Unknown controller error.";

        if (this.persistence) {
          await this.persistence.recordFailure(
            command,
            "TIMEOUT",
            message,
            failedState,
          );
        }

        return {
          success: false,
          state: failedState,
          command,
          error: message,
        };
      }

      /*
       * STEP 3:
       * NACK and OFFLINE must never update actual signals.
       */
      if (acknowledgement.status !== "ACK") {
        const failedState = this.enterFailSafe(
          desiredState,
          acknowledgement.status,
        );

        if (this.persistence) {
          await this.persistence.recordFailure(
            command,
            acknowledgement.status,
            acknowledgement.message,
            failedState,
            acknowledgement.acknowledgedAt,
          );
        }

        return {
          success: false,
          state: failedState,
          command,
          acknowledgement,
          error: acknowledgement.message,
        };
      }

      /*
       * STEP 4:
       * Update actual state only after a successful ACK.
       */
      const actualState = applyActualSignalStage(
        desiredState,
        stage,
      );

      const onlineState = setControllerStatus(
        actualState,
        ControllerStatus.ONLINE,
      );

      /*
       * STEP 5:
       * Persist acknowledged command and actual states.
       */
      if (this.persistence) {
        await this.persistence.recordAcknowledgement(
          command,
          acknowledgement,
          onlineState,
        );
      }

      return {
        success: true,
        state: onlineState,
        command,
        acknowledgement,
      };
    });
  }

  acknowledge(
    commandId: string,
    status: "ACK" | "NACK" | "OFFLINE",
    message?: string,
  ): void {
    this.adapter.acknowledge(commandId, status, message);
  }

  private createCommand(
    state: JunctionState,
    stage: TransitionStage,
  ): ControllerCommand {
    const desiredStates: Partial<
      Record<Direction, SignalColor>
    > = {};

    if (stage.phase === "ALL_RED") {
      for (const direction of Object.values(Direction)) {
        desiredStates[direction] = SignalColor.RED;
      }
    } else if (stage.direction) {
      desiredStates[stage.direction] =
        stage.phase === "YELLOW"
          ? SignalColor.YELLOW
          : SignalColor.GREEN;
    }

    return {
      id: randomUUID(),
      junctionId: state.id,
      stage,
      desiredStates,
      issuedAt: new Date(),
    };
  }

  private enterFailSafe(
    state: JunctionState,
    reason: "NACK" | "OFFLINE" | "TIMEOUT",
  ): JunctionState {
    const controllerStatus =
      reason === "OFFLINE"
        ? ControllerStatus.OFFLINE
        : ControllerStatus.DEGRADED;

    const withStatus = setControllerStatus(
      state,
      controllerStatus,
    );

    return setJunctionMode(
      withStatus,
      JunctionMode.FAIL_SAFE,
    );
  }
}

/*
 * Production service:
 * Uses the simulated controller adapter and Prisma persistence.
 */
export const persistentControllerService = new ControllerService(
  simulatedController,
  3000,
  junctionActor,
  controllerPersistence,
);