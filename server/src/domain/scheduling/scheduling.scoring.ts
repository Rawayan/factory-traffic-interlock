
import {
  Direction,
  VehicleType,
} from "../models.js";

import {
  getVehiclePriorityScore,
} from "./vehicle-priority.js";

import type {
  DirectionDemand,
  DirectionScoreBreakdown,
} from "./scheduling.types.js";

export const QUEUE_SIZE_WEIGHT = 10;

export const WAIT_TIME_WEIGHT = 2;

export const MAX_WAIT_SCORE_SECONDS = 300;

export const STARVATION_THRESHOLD_MS = 120_000;

export const STARVATION_BASE_BONUS = 500;

export const STARVATION_EXTRA_SECOND_BONUS = 5;

export const MAX_STARVATION_EXTRA_SECONDS = 300;

export function calculateWaitTimeMs(
  oldestVehicleArrivedAtMs: number | undefined,
  nowMs: number,
): number {
  if (oldestVehicleArrivedAtMs === undefined) {
    return 0;
  }

  return Math.max(
    0,
    nowMs - oldestVehicleArrivedAtMs,
  );
}

export function calculateQueueScore(
  queueCount: number,
): number {
  return queueCount * QUEUE_SIZE_WEIGHT;
}

export function calculateWaitScore(
  waitMs: number,
): number {
  const waitSeconds = Math.floor(waitMs / 1000);

  return (
    Math.min(
      waitSeconds,
      MAX_WAIT_SCORE_SECONDS,
    ) * WAIT_TIME_WEIGHT
  );
}

export function calculateStarvationBonus(
  waitMs: number,
): number {
  if (waitMs < STARVATION_THRESHOLD_MS) {
    return 0;
  }

  const extraWaitSeconds = Math.floor(
    (waitMs - STARVATION_THRESHOLD_MS) / 1000,
  );

  const cappedExtraSeconds = Math.min(
    extraWaitSeconds,
    MAX_STARVATION_EXTRA_SECONDS,
  );

  return (
    STARVATION_BASE_BONUS +
    cappedExtraSeconds * STARVATION_EXTRA_SECOND_BONUS
  );
}

export function calculateDirectionScore(
  demand: DirectionDemand,
  nowMs: number,
): DirectionScoreBreakdown {
  const {
    direction,
    queueCount,
    highestPriorityVehicleType,
    oldestVehicleArrivedAtMs,
  } = demand;

  const waitMs =
    queueCount > 0
      ? calculateWaitTimeMs(
          oldestVehicleArrivedAtMs,
          nowMs,
        )
      : 0;

  const queueScore =
    calculateQueueScore(queueCount);

  const priorityScore =
    queueCount > 0
      ? getVehiclePriorityScore(
          highestPriorityVehicleType,
        )
      : 0;

  const waitScore =
    calculateWaitScore(waitMs);

  const starvationBonus =
    calculateStarvationBonus(waitMs);

  const totalScore =
    queueScore +
    priorityScore +
    waitScore +
    starvationBonus;

  return {
    direction,
    queueCount,
    vehiclePriorityType:
      highestPriorityVehicleType,
    queueScore,
    priorityScore,
    waitMs,
    waitScore,
    starvationBonus,
    totalScore,
    isStarved:
      queueCount > 0 &&
      waitMs >= STARVATION_THRESHOLD_MS,
  };
}

/**
 * Validates the external scheduling snapshot.
 */
export function validateSchedulingInput(
  demands: readonly DirectionDemand[],
  nowMs: number,
): void {
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new Error(
      "nowMs must be a finite non-negative number.",
    );
  }

  const seenDirections = new Set<Direction>();

  for (const demand of demands) {
    if (
      !Object.values(Direction).includes(
        demand.direction,
      )
    ) {
      throw new Error("Invalid direction in scheduling input.");
    }

    if (seenDirections.has(demand.direction)) {
      throw new Error(
        `Duplicate demand supplied for ${demand.direction}.`,
      );
    }

    seenDirections.add(demand.direction);

    if (
      !Number.isInteger(demand.queueCount) ||
      demand.queueCount < 0
    ) {
      throw new Error(
        `Queue count for ${demand.direction} must be a non-negative integer.`,
      );
    }

    if (
      demand.highestPriorityVehicleType !== undefined &&
      !Object.values(VehicleType).includes(
        demand.highestPriorityVehicleType,
      )
    ) {
      throw new Error(
        `Invalid vehicle priority type for ${demand.direction}.`,
      );
    }

    if (
      demand.oldestVehicleArrivedAtMs !== undefined &&
      (
        !Number.isFinite(
          demand.oldestVehicleArrivedAtMs,
        ) ||
        demand.oldestVehicleArrivedAtMs < 0
      )
    ) {
      throw new Error(
        `Invalid arrival timestamp for ${demand.direction}.`,
      );
    }
  }
}
