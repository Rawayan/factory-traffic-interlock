
import {
  ControllerStatus,
  Direction,
  JunctionMode,
  JunctionQueues,
  JunctionSignals,
  JunctionState,
  SignalColor,
} from "./models.js";
import { assertSafetyInvariants } from "./safety-invariants.js";


export function createInitialJunctionState(
  id: string,
  name: string,
): JunctionState {
  if (!id.trim()) {
    throw new Error("Junction id is required.");
  }

  if (!name.trim()) {
    throw new Error("Junction name is required.");
  }

  const signals: JunctionSignals = {
    [Direction.NORTH]: {
      desiredState: SignalColor.RED,
      actualState: SignalColor.RED,
    },
    [Direction.SOUTH]: {
      desiredState: SignalColor.RED,
      actualState: SignalColor.RED,
    },
    [Direction.EAST]: {
      desiredState: SignalColor.RED,
      actualState: SignalColor.RED,
    },
    [Direction.WEST]: {
      desiredState: SignalColor.RED,
      actualState: SignalColor.RED,
    },
  };

  const queues: JunctionQueues = {
    [Direction.NORTH]: 0,
    [Direction.SOUTH]: 0,
    [Direction.EAST]: 0,
    [Direction.WEST]: 0,
  };

  const state: JunctionState = {
    id,
    name,
    mode: JunctionMode.AUTOMATIC,
    controllerStatus: ControllerStatus.ONLINE,
    signals,
    queues,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(state);

  return state;
}

export function updateVehicleQueue(
  state: JunctionState,
  direction: Direction,
  change: number,
): JunctionState {
  if (!Number.isInteger(change)) {
    throw new Error("Queue change must be an integer.");
  }

  const nextCount = state.queues[direction] + change;

  if (nextCount < 0) {
    throw new Error(
      `Queue cannot be negative for direction ${direction}.`,
    );
  }

  const nextState: JunctionState = {
    ...state,
    queues: {
      ...state.queues,
      [direction]: nextCount,
    },
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}

export function setJunctionMode(
  state: JunctionState,
  mode: JunctionMode,
): JunctionState {
  const nextState: JunctionState = {
    ...state,
    mode,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}

export function setControllerStatus(
  state: JunctionState,
  controllerStatus: ControllerStatus,
): JunctionState {
  const nextState: JunctionState = {
    ...state,
    controllerStatus,
    updatedAt: new Date(),
  };

  assertSafetyInvariants(nextState);

  return nextState;
}
