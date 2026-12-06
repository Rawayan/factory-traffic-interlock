
import {
  Direction,
  JunctionState,
  SignalColor,
  TransitionPlan,
  TransitionStage,
} from "./models.js";

import { assertSafetyInvariants, SafetyInvariantError } from "./safety-invariants.js";

export const YELLOW_CLEARANCE_MS = 5_000;
export const ALL_RED_CLEARANCE_MS = 2_000;

/**
 * Validates whether a stage is allowed based on the current
 * physical (actual) signal states.
 *
 * This prevents callers from skipping the mandatory sequence.
 */
export function assertStagePreconditions(
  state: JunctionState,
  stage: TransitionStage,
): void {
  if (
    stage.phase !== "ALL_RED" &&
    !stage.direction
  ) {
    throw new SafetyInvariantError(
      `${stage.phase} stage requires a direction.`,
    );
  }

  if (
    stage.direction &&
    !Object.values(Direction).includes(stage.direction)
  ) {
    throw new SafetyInvariantError(
      "Invalid direction supplied for transition stage.",
    );
  }

  if (
    !Number.isInteger(stage.durationMs) ||
    stage.durationMs < 0
  ) {
    throw new SafetyInvariantError(
      "Transition duration must be a non-negative integer.",
    );
  }

  if (stage.phase === "YELLOW") {
    const direction = stage.direction!;

    if (
      state.signals[direction].actualState !== SignalColor.GREEN
    ) {
      throw new SafetyInvariantError(
        `Cannot change ${direction} to YELLOW because its actual state is not GREEN.`,
      );
    }

    return;
  }

  if (stage.phase === "ALL_RED") {
    const hasActualGreen = Object.values(Direction).some(
      (direction) =>
        state.signals[direction].actualState === SignalColor.GREEN,
    );

    if (hasActualGreen) {
      throw new SafetyInvariantError(
        "ALL_RED cannot be applied while an actual GREEN signal exists. Complete YELLOW clearance first.",
      );
    }

    return;
  }

  if (stage.phase === "GREEN") {
    const hasNonRedActualSignal = Object.values(Direction).some(
      (direction) =>
        state.signals[direction].actualState !== SignalColor.RED,
    );

    if (hasNonRedActualSignal) {
      throw new SafetyInvariantError(
        "GREEN cannot be applied until every actual signal is RED.",
      );
    }
  }
}

export function createGreenTransitionPlan(
  state: JunctionState,
  requestedDirection: Direction,
): TransitionPlan {
  assertSafetyInvariants(state);

  if (!Object.values(Direction).includes(requestedDirection)) {
    throw new SafetyInvariantError(
      "Invalid requested direction.",
    );
  }

  const currentlyGreen = Object.values(Direction).filter(
    (direction) =>
      direction !== requestedDirection &&
      state.signals[direction].actualState === SignalColor.GREEN,
  );

  // The requested direction is already GREEN and no other
  // direction is GREEN, so no transition is necessary.
  if (
    currentlyGreen.length === 0 &&
    state.signals[requestedDirection].actualState === SignalColor.GREEN
  ) {
    return {
      junctionId: state.id,
      requestedDirection,
      stages: [],
    };
  }

  const stages: TransitionStage[] = [];

  // Every currently active direction must first become YELLOW.
  for (const direction of currentlyGreen) {
    stages.push({
      phase: "YELLOW",
      direction,
      durationMs: YELLOW_CLEARANCE_MS,
    });
  }

  // Mandatory ALL_RED clearance.
  stages.push({
    phase: "ALL_RED",
    durationMs: ALL_RED_CLEARANCE_MS,
  });

  // GREEN is permitted only after actual ALL_RED is confirmed.
  stages.push({
    phase: "GREEN",
    direction: requestedDirection,
    durationMs: 0,
  });

  return {
    junctionId: state.id,
    requestedDirection,
    stages,
  };
}

export function applyDesiredSignalStage(
  state: JunctionState,
  stage: TransitionStage,
): JunctionState {
  assertSafetyInvariants(state);
  assertStagePreconditions(state, stage);

  const nextSignals = {
    ...state.signals,
    [Direction.NORTH]: { ...state.signals[Direction.NORTH] },
    [Direction.SOUTH]: { ...state.signals[Direction.SOUTH] },
    [Direction.EAST]: { ...state.signals[Direction.EAST] },
    [Direction.WEST]: { ...state.signals[Direction.WEST] },
  };

  if (stage.phase === "ALL_RED") {
    for (const direction of Object.values(Direction)) {
      nextSignals[direction].desiredState = SignalColor.RED;
    }
  } else if (stage.phase === "YELLOW") {
    nextSignals[stage.direction!].desiredState = SignalColor.YELLOW;
  } else {
    nextSignals[stage.direction!].desiredState = SignalColor.GREEN;
  }

  const nextState: JunctionState = {
    ...state,
    signals: nextSignals,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}
