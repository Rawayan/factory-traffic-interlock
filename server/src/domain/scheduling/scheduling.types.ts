
import {
  Direction,
  VehicleType,
} from "../models.js";

export type TrafficAxis =
  | "NORTH_SOUTH"
  | "EAST_WEST";

export type SchedulingReason =
  | "NO_DEMAND"
  | "STARVATION_PROTECTION"
  | "HIGHEST_SCORE";

/**
 * A snapshot of traffic demand for one direction.
 *
 * The scheduling engine does not access the database.
 * The caller supplies the current queue information.
 */
export interface DirectionDemand {
  direction: Direction;
  queueCount: number;
  highestPriorityVehicleType?: VehicleType;
  oldestVehicleArrivedAtMs?: number;
}

export interface SchedulingInput {
  demands: readonly DirectionDemand[];
  nowMs: number;
}

export interface DirectionScoreBreakdown {
  direction: Direction;
  queueCount: number;
  vehiclePriorityType?: VehicleType;
  queueScore: number;
  priorityScore: number;
  waitMs: number;
  waitScore: number;
  starvationBonus: number;
  totalScore: number;
  isStarved: boolean;
}

export interface ScheduleDecision {
  selectedAxis: TrafficAxis | null;
  selectedDirections: Direction[];
  reason: SchedulingReason;
  scores: DirectionScoreBreakdown[];
  generatedAtMs: number;
}