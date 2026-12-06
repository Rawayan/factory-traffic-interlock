
import {
  Direction,
  SignalColor,
  TransitionStage,
} from "../domain/models.js";

export type ControllerAckStatus =
  | "ACK"
  | "NACK"
  | "OFFLINE";

export type SimulatedResponseMode =
  | "ACK"
  | "NACK"
  | "OFFLINE"
  | "DELAYED_ACK"
  | "MANUAL_ACK";

export interface ControllerCommand {
  id: string;
  junctionId: string;
  stage: TransitionStage;
  desiredStates: Partial<Record<Direction, SignalColor>>;
  issuedAt: Date;
}

export interface ControllerAcknowledgement {
  commandId: string;
  status: ControllerAckStatus;
  message: string;
  acknowledgedAt: Date;
}

export interface SimulatedResponseConfig {
  mode: SimulatedResponseMode;
  delayMs?: number;
}

export interface ControllerExecutionResult {
  success: boolean;
  state: import("../domain/models.js").JunctionState;
  command: ControllerCommand;
  acknowledgement?: ControllerAcknowledgement;
  error?: string;
}
