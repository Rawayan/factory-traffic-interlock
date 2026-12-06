
import { describe, expect, it } from "vitest";

import {
  ControllerStatus,
  Direction,
  JunctionMode,
  SignalColor,
} from "../models.js";

import {
  createInitialJunctionState,
  updateVehicleQueue,
} from "../junction-state.js";

import {
  assertSafetyInvariants,
  SafetyInvariantError,
} from "../safety-invariants.js";

import {
  ALL_RED_CLEARANCE_MS,
  createGreenTransitionPlan,
  YELLOW_CLEARANCE_MS,
  applyDesiredSignalStage,
} from "../state-machine.js";

describe("Junction domain state", () => {
  it("creates a junction with all signals RED and queues at zero", () => {
    const state = createInitialJunctionState(
      "junction-a",
      "Junction A",
    );

    expect(state.mode).toBe(JunctionMode.AUTOMATIC);
    expect(state.controllerStatus).toBe(ControllerStatus.ONLINE);

    for (const direction of Object.values(Direction)) {
      expect(state.signals[direction].actualState).toBe(
        SignalColor.RED,
      );

      expect(state.signals[direction].desiredState).toBe(
        SignalColor.RED,
      );

      expect(state.queues[direction]).toBe(0);
    }
  });

  it("increments and decrements a vehicle queue", () => {
    const initial = createInitialJunctionState("j-1", "Junction 1");

    const arrived = updateVehicleQueue(
      initial,
      Direction.NORTH,
      2,
    );

    expect(arrived.queues.NORTH).toBe(2);

    const cleared = updateVehicleQueue(
      arrived,
      Direction.NORTH,
      -1,
    );

    expect(cleared.queues.NORTH).toBe(1);
    expect(initial.queues.NORTH).toBe(0);
  });

  it("does not allow a negative queue", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    expect(() =>
      updateVehicleQueue(state, Direction.NORTH, -1),
    ).toThrow("Queue cannot be negative");
  });

  it("rejects conflicting actual GREEN signals", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;
    state.signals.EAST.actualState = SignalColor.GREEN;

    expect(() => assertSafetyInvariants(state)).toThrow(
      SafetyInvariantError,
    );
  });

  it("rejects conflicting desired GREEN signals", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.desiredState = SignalColor.GREEN;
    state.signals.WEST.desiredState = SignalColor.GREEN;

    expect(() => assertSafetyInvariants(state)).toThrow(
      SafetyInvariantError,
    );
  });

  it("rejects invalid queue values", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.queues.NORTH = -1;

    expect(() => assertSafetyInvariants(state)).toThrow(
      SafetyInvariantError,
    );
  });
});

describe("Traffic state machine", () => {
  it("creates the required GREEN to YELLOW to ALL_RED to GREEN sequence", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;

    const plan = createGreenTransitionPlan(
      state,
      Direction.EAST,
    );

    expect(plan.stages).toEqual([
      {
        phase: "YELLOW",
        direction: Direction.NORTH,
        durationMs: YELLOW_CLEARANCE_MS,
      },
      {
        phase: "ALL_RED",
        durationMs: ALL_RED_CLEARANCE_MS,
      },
      {
        phase: "GREEN",
        direction: Direction.EAST,
        durationMs: 0,
      },
    ]);
  });

  it("uses ALL_RED before GREEN when no signal is active", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    const plan = createGreenTransitionPlan(
      state,
      Direction.SOUTH,
    );

    expect(plan.stages.map((stage) => stage.phase)).toEqual([
      "ALL_RED",
      "GREEN",
    ]);
  });

  it("transitions an active same-axis signal through YELLOW", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;

    const plan = createGreenTransitionPlan(
      state,
      Direction.SOUTH,
    );

    expect(plan.stages.map((stage) => stage.phase)).toEqual([
      "YELLOW",
      "ALL_RED",
      "GREEN",
    ]);

    expect(plan.stages[0]).toMatchObject({
  direction: Direction.NORTH,
});
  });

  it("returns an empty plan when requested direction is already GREEN", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;

    const plan = createGreenTransitionPlan(
      state,
      Direction.NORTH,
    );

    expect(plan.stages).toEqual([]);
  });

  it("changes desired state without changing actual state", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    const next = applyDesiredSignalStage(state, {
      phase: "GREEN",
      direction: Direction.NORTH,
      durationMs: 0,
    });

    expect(next.signals.NORTH.desiredState).toBe(
      SignalColor.GREEN,
    );

    expect(next.signals.NORTH.actualState).toBe(
      SignalColor.RED,
    );
  });

  it("rejects direct GREEN when another actual signal is GREEN", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;

    expect(() =>
      applyDesiredSignalStage(state, {
        phase: "GREEN",
        direction: Direction.EAST,
        durationMs: 0,
      }),
    ).toThrow(SafetyInvariantError);
  });

  it("rejects ALL_RED before active GREEN becomes YELLOW", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.GREEN;

    expect(() =>
      applyDesiredSignalStage(state, {
        phase: "ALL_RED",
        durationMs: ALL_RED_CLEARANCE_MS,
      }),
    ).toThrow(SafetyInvariantError);
  });

  it("rejects YELLOW when the actual signal is not GREEN", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    expect(() =>
      applyDesiredSignalStage(state, {
        phase: "YELLOW",
        direction: Direction.NORTH,
        durationMs: YELLOW_CLEARANCE_MS,
      }),
    ).toThrow(SafetyInvariantError);
  });

  it("rejects GREEN while an actual signal is YELLOW", () => {
    const state = createInitialJunctionState("j-1", "Junction 1");

    state.signals.NORTH.actualState = SignalColor.YELLOW;

    expect(() =>
      applyDesiredSignalStage(state, {
        phase: "GREEN",
        direction: Direction.EAST,
        durationMs: 0,
      }),
    ).toThrow(SafetyInvariantError);
  });
});
