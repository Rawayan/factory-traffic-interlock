
export enum Direction {
  NORTH = "NORTH",
  SOUTH = "SOUTH",
  EAST = "EAST",
  WEST = "WEST",
}

export enum SignalColor {
  RED = "RED",
  YELLOW = "YELLOW",
  GREEN = "GREEN",
}

export enum JunctionMode {
  AUTOMATIC = "AUTOMATIC",
  MANUAL = "MANUAL",
  EMERGENCY = "EMERGENCY",
  DEGRADED = "DEGRADED",
  FAIL_SAFE = "FAIL_SAFE",
}

export enum ControllerStatus {
  ONLINE = "ONLINE",
  OFFLINE = "OFFLINE",
  DEGRADED = "DEGRADED",
}

export enum VehicleType {
  EMERGENCY = "EMERGENCY",
  TRUCK = "TRUCK",
  FORKLIFT = "FORKLIFT",
  EMPLOYEE_VEHICLE = "EMPLOYEE_VEHICLE",
}

export enum DomainCommandType {
  MANUAL_GREEN_REQUEST = "MANUAL_GREEN_REQUEST",
  RETURN_TO_AUTOMATIC = "RETURN_TO_AUTOMATIC",
}

export enum DomainEventType {
  VEHICLE_ARRIVED = "VEHICLE_ARRIVED",
  VEHICLE_CLEARED = "VEHICLE_CLEARED",
  EMERGENCY_DETECTED = "EMERGENCY_DETECTED",
  MODE_CHANGED = "MODE_CHANGED",
  TRANSITION_REQUESTED = "TRANSITION_REQUESTED",
  CONTROLLER_STATE_CHANGED = "CONTROLLER_STATE_CHANGED",
}

export interface DirectionSignal {
  desiredState: SignalColor;
  actualState: SignalColor;
}

export interface JunctionQueues {
  [Direction.NORTH]: number;
  [Direction.SOUTH]: number;
  [Direction.EAST]: number;
  [Direction.WEST]: number;
}

export interface JunctionSignals {
  [Direction.NORTH]: DirectionSignal;
  [Direction.SOUTH]: DirectionSignal;
  [Direction.EAST]: DirectionSignal;
  [Direction.WEST]: DirectionSignal;
}

export interface JunctionState {
  id: string;
  name: string;
  mode: JunctionMode;
  controllerStatus: ControllerStatus;
  signals: JunctionSignals;
  queues: JunctionQueues;
  updatedAt: Date;
}

export interface DomainEvent<TPayload = unknown> {
  id: string;
  junctionId: string;
  type: DomainEventType;
  occurredAt: Date;
  payload: TPayload;
}

export interface VehicleEventPayload {
  eventId: string;
  vehicleId: string;
  vehicleType: VehicleType;
  direction: Direction;
  sequenceNo: number;
  timestamp: string;
}

export interface TransitionStage {
  phase: "YELLOW" | "ALL_RED" | "GREEN";
  durationMs: number;
  direction?: Direction;
}

export interface TransitionPlan {
  junctionId: string;
  requestedDirection: Direction;
  stages: TransitionStage[];
}
