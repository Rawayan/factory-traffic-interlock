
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
import { setControllerStatus, setJunctionMode } from "../domain/junction-state.js";
import { junctionActor, JunctionActor } from "../domain/junction-actor.js";

import type { ControllerAdapter } from "./controller-adapter.js";
import {
  ControllerCommand,
  ControllerExecutionResult,
} from "./controller-types.js";
import { applyActualSignalStage } from "./controller-state.js";

export class ControllerService {
  constructor(
    private readonly adapter: ControllerAdapter,
    private readonly acknowledgementTimeoutMs = 3000,
    private readonly actor: JunctionActor = junctionActor,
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

      const command = this.createCommand(
        desiredState,
        stage,
      );

      try {
        await this.adapter.dispatch(command);

        const acknowledgement =
          await this.adapter.waitForAcknowledgement(
            command.id,
            this.acknowledgementTimeoutMs,
          );

        if (acknowledgement.status !== "ACK") {
          const failedState = this.enterFailSafe(
            desiredState,
            acknowledgement.status,
          );

          return {
            success: false,
            state: failedState,
            command,
            acknowledgement,
            error: acknowledgement.message,
          };
        }

        const actualState = applyActualSignalStage(
          desiredState,
          stage,
        );

        const onlineState = setControllerStatus(
          actualState,
          ControllerStatus.ONLINE,
        );

        return {
          success: true,
          state: onlineState,
          command,
          acknowledgement,
        };
      } catch (error) {
        const failedState = this.enterFailSafe(
          desiredState,
          "TIMEOUT",
        );

        return {
          success: false,
          state: failedState,
          command,
          error:
            error instanceof Error
              ? error.message
              : "Unknown controller error.",
        };
      }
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
