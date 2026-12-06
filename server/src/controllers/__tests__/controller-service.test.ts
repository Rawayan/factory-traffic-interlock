
import { describe, expect, it } from "vitest";

import {
  ControllerStatus,
  Direction,
  JunctionMode,
  SignalColor,
} from "../../domain/models.js";

import { createInitialJunctionState } from "../../domain/junction-state.js";
import { JunctionActor } from "../../domain/junction-actor.js";

import { SimulatedController } from "../simulated-controller.js";
import { ControllerService } from "../controller-service.js";

describe("Controller integration", () => {
  it("updates actual state only after ACK", async () => {
    const adapter = new SimulatedController();
    adapter.setNextResponse({ mode: "ACK" });

    const service = new ControllerService(
      adapter,
      500,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const result = await service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.NORTH,
      durationMs: 0,
    });

    expect(result.success).toBe(true);
    expect(result.state.signals.NORTH.desiredState).toBe(
      SignalColor.GREEN,
    );
    expect(result.state.signals.NORTH.actualState).toBe(
      SignalColor.GREEN,
    );
    expect(result.state.controllerStatus).toBe(
      ControllerStatus.ONLINE,
    );
  });

  it("does not update actual state when controller returns NACK", async () => {
    const adapter = new SimulatedController();
    adapter.setNextResponse({ mode: "NACK" });

    const service = new ControllerService(
      adapter,
      500,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const result = await service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.NORTH,
      durationMs: 0,
    });

    expect(result.success).toBe(false);
    expect(result.state.signals.NORTH.desiredState).toBe(
      SignalColor.GREEN,
    );
    expect(result.state.signals.NORTH.actualState).toBe(
      SignalColor.RED,
    );
    expect(result.state.mode).toBe(JunctionMode.FAIL_SAFE);
    expect(result.state.controllerStatus).toBe(
      ControllerStatus.DEGRADED,
    );
  });

  it("enters FAIL_SAFE when controller is offline", async () => {
    const adapter = new SimulatedController();
    adapter.setNextResponse({ mode: "OFFLINE" });

    const service = new ControllerService(
      adapter,
      500,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const result = await service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.EAST,
      durationMs: 0,
    });

    expect(result.success).toBe(false);
    expect(result.state.mode).toBe(JunctionMode.FAIL_SAFE);
    expect(result.state.controllerStatus).toBe(
      ControllerStatus.OFFLINE,
    );
    expect(result.state.signals.EAST.actualState).toBe(
      SignalColor.RED,
    );
  });

  it("enters FAIL_SAFE when acknowledgement times out", async () => {
    const adapter = new SimulatedController();

    adapter.setNextResponse({
      mode: "DELAYED_ACK",
      delayMs: 200,
    });

    const service = new ControllerService(
      adapter,
      30,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const result = await service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.SOUTH,
      durationMs: 0,
    });

    expect(result.success).toBe(false);
    expect(result.state.mode).toBe(JunctionMode.FAIL_SAFE);
    expect(result.state.controllerStatus).toBe(
      ControllerStatus.DEGRADED,
    );
    expect(result.state.signals.SOUTH.actualState).toBe(
      SignalColor.RED,
    );
  });

  it("accepts a delayed ACK within the timeout", async () => {
    const adapter = new SimulatedController();

    adapter.setNextResponse({
      mode: "DELAYED_ACK",
      delayMs: 20,
    });

    const service = new ControllerService(
      adapter,
      500,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const result = await service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.WEST,
      durationMs: 0,
    });

    expect(result.success).toBe(true);
    expect(result.state.signals.WEST.actualState).toBe(
      SignalColor.GREEN,
    );
  });

  it("supports an externally supplied manual ACK", async () => {
    const adapter = new SimulatedController();

    adapter.setNextResponse({ mode: "MANUAL_ACK" });

    const service = new ControllerService(
      adapter,
      500,
      new JunctionActor(),
    );

    const initial = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    const execution = service.executeStage(initial, {
      phase: "GREEN",
      direction: Direction.NORTH,
      durationMs: 0,
    });

    // Allow dispatch and acknowledgement registration to complete.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const pendingCommandId =
  adapter.getPendingCommandIds()[0];

if (!pendingCommandId) {
  throw new Error("No pending controller command was found.");
}

service.acknowledge(
  pendingCommandId,
  "ACK",
  "Manually acknowledged in test.",
);

    const result = await execution;

    expect(result.success).toBe(true);
    expect(result.state.signals.NORTH.actualState).toBe(
      SignalColor.GREEN,
    );
  });
});
