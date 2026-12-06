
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

export function assertSafetyInvariants(
  state: JunctionState,
): void {
  const northSouthGreen =
    state.signals[Direction.NORTH].actualState === SignalColor.GREEN ||
    state.signals[Direction.SOUTH].actualState === SignalColor.GREEN;

  const eastWestGreen =
    state.signals[Direction.EAST].actualState === SignalColor.GREEN ||
    state.signals[Direction.WEST].actualState === SignalColor.GREEN;

  if (northSouthGreen && eastWestGreen) {
    throw new SafetyInvariantError(
      "Conflicting GREEN signals detected between NORTH/SOUTH and EAST/WEST.",
    );
  }

  const desiredNorthSouthGreen =
    state.signals[Direction.NORTH].desiredState === SignalColor.GREEN ||
    state.signals[Direction.SOUTH].desiredState === SignalColor.GREEN;

  const desiredEastWestGreen =
    state.signals[Direction.EAST].desiredState === SignalColor.GREEN ||
    state.signals[Direction.WEST].desiredState === SignalColor.GREEN;

  if (desiredNorthSouthGreen && desiredEastWestGreen) {
    throw new SafetyInvariantError(
      "Conflicting desired GREEN signals detected.",
    );
  }

  for (const direction of Object.values(Direction)) {
    const queueCount = state.queues[direction];

    if (!Number.isInteger(queueCount) || queueCount < 0) {
      throw new SafetyInvariantError(
        `Invalid queue count for ${direction}.`,
      );
    }
  }
}
