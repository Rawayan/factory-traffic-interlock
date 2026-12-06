
import type { ControllerAdapter } from "./controller-adapter.js";

import {
  ControllerAckStatus,
  ControllerAcknowledgement,
  ControllerCommand,
  SimulatedResponseConfig,
} from "./controller-types.js";

interface PendingCommand {
  timer?: ReturnType<typeof setTimeout>;
  acknowledgement?: ControllerAcknowledgement;
  resolve?: (value: ControllerAcknowledgement) => void;
  timeout?: ReturnType<typeof setTimeout>;
}

export class SimulatedController implements ControllerAdapter {
  private online = true;

  private nextResponse: SimulatedResponseConfig = {
    mode: "ACK",
  };

  private readonly pending = new Map<string, PendingCommand>();

  setNextResponse(config: SimulatedResponseConfig): void {
    if (
      config.delayMs !== undefined &&
      (!Number.isInteger(config.delayMs) || config.delayMs < 0)
    ) {
      throw new Error("delayMs must be a non-negative integer.");
    }

    this.nextResponse = config;
  }

  setOnline(online: boolean): void {
    this.online = online;
  }

  isOnline(): boolean {
    return this.online;
  }

  getPendingCommandIds(): string[] {
    return [...this.pending.keys()];
  }

  async dispatch(command: ControllerCommand): Promise<void> {
    if (this.pending.has(command.id)) {
      throw new Error(
        `Controller command ${command.id} was already dispatched.`,
      );
    }

    const pendingCommand: PendingCommand = {};

    this.pending.set(command.id, pendingCommand);

    if (!this.online) {
      this.scheduleAcknowledgement(
        command.id,
        "OFFLINE",
        "Simulated controller is offline.",
        0,
      );
      return;
    }

    const response = this.nextResponse;

    this.nextResponse = { mode: "ACK" };

    switch (response.mode) {
      case "ACK":
        this.scheduleAcknowledgement(
          command.id,
          "ACK",
          "Command executed successfully.",
          0,
        );
        break;

      case "NACK":
        this.scheduleAcknowledgement(
          command.id,
          "NACK",
          "Controller rejected the command.",
          0,
        );
        break;

      case "OFFLINE":
        this.scheduleAcknowledgement(
          command.id,
          "OFFLINE",
          "Simulated controller reported OFFLINE.",
          0,
        );
        break;

      case "DELAYED_ACK":
        this.scheduleAcknowledgement(
          command.id,
          "ACK",
          "Delayed command acknowledgement received.",
          response.delayMs ?? 1000,
        );
        break;

      case "MANUAL_ACK":
        // Wait for an external acknowledge() call.
        break;
    }
  }

  private scheduleAcknowledgement(
    commandId: string,
    status: ControllerAckStatus,
    message: string,
    delayMs: number,
  ): void {
    const pendingCommand = this.pending.get(commandId);

    if (!pendingCommand) {
      return;
    }

    pendingCommand.timer = setTimeout(() => {
      this.acknowledge(commandId, status, message);
    }, delayMs);
  }

  waitForAcknowledgement(
    commandId: string,
    timeoutMs: number,
  ): Promise<ControllerAcknowledgement> {
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
      return Promise.reject(
        new Error("timeoutMs must be a positive integer."),
      );
    }

    const pendingCommand = this.pending.get(commandId);

    if (!pendingCommand) {
      return Promise.reject(
        new Error(`Unknown controller command: ${commandId}`),
      );
    }

    if (pendingCommand.acknowledgement) {
      const acknowledgement = pendingCommand.acknowledgement;
      this.cleanup(commandId);

      return Promise.resolve(acknowledgement);
    }

    return new Promise((resolve, reject) => {
      pendingCommand.resolve = resolve;

      pendingCommand.timeout = setTimeout(() => {
        this.cleanup(commandId);

        reject(
          new Error(
            `Controller acknowledgement timed out for command ${commandId}.`,
          ),
        );
      }, timeoutMs);
    });
  }

  acknowledge(
    commandId: string,
    status: ControllerAckStatus,
    message = "Controller acknowledgement received.",
  ): void {
    const pendingCommand = this.pending.get(commandId);

    if (!pendingCommand) {
      // Ignore late or unknown acknowledgements.
      return;
    }

    const acknowledgement: ControllerAcknowledgement = {
      commandId,
      status,
      message,
      acknowledgedAt: new Date(),
    };

    pendingCommand.acknowledgement = acknowledgement;

    if (pendingCommand.resolve) {
      pendingCommand.resolve(acknowledgement);
      this.cleanup(commandId);
    }
  }

  private cleanup(commandId: string): void {
    const pendingCommand = this.pending.get(commandId);

    if (!pendingCommand) {
      return;
    }

    if (pendingCommand.timer) {
      clearTimeout(pendingCommand.timer);
    }

    if (pendingCommand.timeout) {
      clearTimeout(pendingCommand.timeout);
    }

    this.pending.delete(commandId);
  }
}

export const simulatedController = new SimulatedController();
