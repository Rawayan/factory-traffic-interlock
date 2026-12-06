
export type Direction = "NORTH" | "SOUTH" | "EAST" | "WEST";

export type SignalColor = "RED" | "YELLOW" | "GREEN" | "ALL_RED";

export type JunctionMode =
  | "AUTOMATIC"
  | "MANUAL"
  | "EMERGENCY"
  | "DEGRADED"
  | "FAIL_SAFE";

export type ControllerStatus = "ONLINE" | "OFFLINE" | "DEGRADED";

export type VehicleType =
  | "EMERGENCY"
  | "TRUCK"
  | "FORKLIFT"
  | "EMPLOYEE_VEHICLE";

export type TelemetryEventType = "VEHICLE_ARRIVED" | "VEHICLE_CLEARED";

export interface SignalState {
  id: string;
  junctionId: string;
  direction: Direction;
  desiredState: SignalColor;
  actualState: SignalColor;
  updatedAt: string;
}

export interface VehicleQueue {
  id: string;
  junctionId: string;
  direction: Direction;
  count: number;
  updatedAt: string;
}

export interface TransitionRecord {
  id: string;
  junctionId: string;
  direction: Direction;
  fromState: string;
  toState: string;
  phase: string;
  status: string;
  startedAt: string | null;
  scheduledFor: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface ControllerCommand {
  id: string;
  junctionId: string;
  commandType: string;
  direction: Direction | null;
  desiredState: string | null;
  status: string;
  responseMessage: string | null;
  issuedAt: string;
  acknowledgedAt: string | null;
  timeoutAt: string | null;
  manuallyAckable?: boolean;
}

export interface ManualOverrideRecord {
  id: string;
  junctionId: string;
  direction: Direction;
  status: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface JunctionState {
  id: string;
  name: string;
  code: string;
  mode: JunctionMode;
  controllerStatus: ControllerStatus;
  isActive: boolean;
  signals: SignalState[];
  queues: VehicleQueue[];
  activeTransition: TransitionRecord | null;
  pendingCommand: ControllerCommand | null;
  activeOverride: ManualOverrideRecord | null;
  updatedAt: string;
}

export interface JunctionSummary {
  id: string;
  name: string;
  code: string;
  location: string | null;
  mode: JunctionMode;
  controllerStatus: ControllerStatus;
  isActive: boolean;
  signals: SignalState[];
  queues: VehicleQueue[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogItem {
  id: string;
  junctionId: string;
  eventType: string;
  entityType: string;
  entityId: string | null;
  direction: Direction | null;
  mode: string | null;
  details: string | null;
  createdAt: string;
}

export interface AuditHistoryPage {
  junctionId: string;
  total: number;
  limit: number;
  offset: number;
  items: AuditLogItem[];
}

export interface TelemetryEventInput {
  event_id: string;
  junction_id: string;
  vehicle_id: string;
  vehicle_type: VehicleType;
  event_type: TelemetryEventType;
  direction: Direction;
  sequence_no: number;
  timestamp: string;
}

export interface TelemetryResult {
  status: string;
  message?: string;
  event_id?: string;
  queue_count?: number;
}

export interface SimulationConfig {
  mode: "ACK" | "NACK" | "OFFLINE" | "DELAYED_ACK" | "MANUAL_ACK";
  delayMs?: number;
}
