
import {
  Direction,
  JunctionState,
  SignalColor,
  TransitionStage,
} from "../domain/models.js";

import { assertSafetyInvariants } from "../domain/safety-invariants.js";

export function applyActualSignalStage(
  state: JunctionState,
  stage: TransitionStage,
): JunctionState {
  const signals = {
    ...state.signals,
    [Direction.NORTH]: { ...state.signals[Direction.NORTH] },
    [Direction.SOUTH]: { ...state.signals[Direction.SOUTH] },
    [Direction.EAST]: { ...state.signals[Direction.EAST] },
    [Direction.WEST]: { ...state.signals[Direction.WEST] },
  };

  if (stage.phase === "ALL_RED") {
    for (const direction of Object.values(Direction)) {
      signals[direction].actualState = SignalColor.RED;
    }
  } else if (stage.phase === "YELLOW") {
    if (!stage.direction) {
      throw new Error(
        "YELLOW stage requires a direction.",
      );
    }

    signals[stage.direction].actualState = SignalColor.YELLOW;
  } else {
    if (!stage.direction) {
      throw new Error(
        "GREEN stage requires a direction.",
      );
    }

    signals[stage.direction].actualState = SignalColor.GREEN;
  }

  const nextState: JunctionState = {
    ...state,
    signals,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}
