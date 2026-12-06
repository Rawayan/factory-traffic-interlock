
import {
  Direction,
  JunctionState,
  SignalColor,
  TransitionPlan,
  TransitionStage,
} from "./models.js";
import { getConflictingDirections } from "./directions.js";
import { assertSafetyInvariants } from "./safety-invariants.js";

export const YELLOW_CLEARANCE_MS = 5_000;
export const ALL_RED_CLEARANCE_MS = 2_000;

export function createGreenTransitionPlan(
  state: JunctionState,
  requestedDirection: Direction,
): TransitionPlan {
  assertSafetyInvariants(state);

  const conflictingDirections =
    getConflictingDirections(requestedDirection);

  const currentlyGreen = conflictingDirections.filter(
    (direction) =>
      state.signals[direction].actualState === SignalColor.GREEN,
  );

  const stages: TransitionStage[] = [];

  // Conflicting active GREEN signals must first become YELLOW.
  for (const direction of currentlyGreen) {
    stages.push({
      phase: "YELLOW",
      direction,
      durationMs: YELLOW_CLEARANCE_MS,
    });
  }

  // The intersection must remain ALL_RED for the clearance period
  // before the requested direction receives GREEN.
  stages.push({
    phase: "ALL_RED",
    durationMs: ALL_RED_CLEARANCE_MS,
  });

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
  } else if (stage.phase === "YELLOW" && stage.direction) {
    nextSignals[stage.direction].desiredState = SignalColor.YELLOW;
  } else if (stage.phase === "GREEN" && stage.direction) {
    nextSignals[stage.direction].desiredState = SignalColor.GREEN;
  }

  const nextState: JunctionState = {
    ...state,
    signals: nextSignals,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}

/**
 * Actual signal state is deliberately not changed here.
 * Only a controller acknowledgement may confirm physical execution.
 */
