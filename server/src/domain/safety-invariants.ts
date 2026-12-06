
import {
  Direction,
  JunctionState,
  SignalColor,
} from "./models.js";

export class SafetyInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafetyInvariantError";
  }
}

/**
 * Validates actual signals, desired signals, and queue counts.
 *
 * NORTH/SOUTH may operate together.
 * EAST/WEST may operate together.
 * But both axes must never have GREEN at the same time.
 */
export function assertSafetyInvariants(
  state: JunctionState,
): void {
  const northSouthActualGreen =
    state.signals[Direction.NORTH].actualState === SignalColor.GREEN ||
    state.signals[Direction.SOUTH].actualState === SignalColor.GREEN;

  const eastWestActualGreen =
    state.signals[Direction.EAST].actualState === SignalColor.GREEN ||
    state.signals[Direction.WEST].actualState === SignalColor.GREEN;

  if (northSouthActualGreen && eastWestActualGreen) {
    throw new SafetyInvariantError(
      "Conflicting actual GREEN signals detected between NORTH/SOUTH and EAST/WEST.",
    );
  }

  const northSouthDesiredGreen =
    state.signals[Direction.NORTH].desiredState === SignalColor.GREEN ||
    state.signals[Direction.SOUTH].desiredState === SignalColor.GREEN;

  const eastWestDesiredGreen =
    state.signals[Direction.EAST].desiredState === SignalColor.GREEN ||
    state.signals[Direction.WEST].desiredState === SignalColor.GREEN;

  if (northSouthDesiredGreen && eastWestDesiredGreen) {
    throw new SafetyInvariantError(
      "Conflicting desired GREEN signals detected between NORTH/SOUTH and EAST/WEST.",
    );
  }

  for (const direction of Object.values(Direction)) {
    const signal = state.signals[direction];

    if (!Object.values(SignalColor).includes(signal.actualState)) {
      throw new SafetyInvariantError(
        `Invalid actual signal state for ${direction}.`,
      );
    }

    if (!Object.values(SignalColor).includes(signal.desiredState)) {
      throw new SafetyInvariantError(
        `Invalid desired signal state for ${direction}.`,
      );
    }

    const queueCount = state.queues[direction];

    if (!Number.isInteger(queueCount) || queueCount < 0) {
      throw new SafetyInvariantError(
        `Invalid queue count for ${direction}.`,
      );
    }
  }
}
