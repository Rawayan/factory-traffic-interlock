
import {
  ControllerAckStatus,
  ControllerAcknowledgement,
  ControllerCommand,
} from "./controller-types.js";

export interface ControllerAdapter {
  dispatch(command: ControllerCommand): Promise<void>;

  waitForAcknowledgement(
    commandId: string,
    timeoutMs: number,
  ): Promise<ControllerAcknowledgement>;

  acknowledge(
    commandId: string,
    status: ControllerAckStatus,
    message?: string,
  ): void;
}
