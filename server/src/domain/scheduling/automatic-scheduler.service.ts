
import prisma from "../../config/prisma.js";

import {
  ControllerStatus,
  Direction,
  JunctionMode,
  SignalColor,
  VehicleType,
} from "../models.js";

import { ALL_DIRECTIONS } from "../directions.js";

import { junctionActor } from "../junction-actor.js";

import { selectTrafficPhase } from "./deterministic-scheduler.js";

import {
  getHighestPriorityVehicleType,
} from "./vehicle-priority.js";

import type {
  DirectionDemand,
  ScheduleDecision,
} from "./scheduling.types.js";

import {
  startGreenTransition,
} from "../../transitions/transition.service.js";

type ActiveVehicle = {
  vehicleId: string;
  direction: Direction;
  vehicleType: VehicleType;
  arrivedAt: Date;
};

type SchedulingResult = {
  status:
    | "SCHEDULED"
    | "NO_DEMAND"
    | "SKIPPED"
    | "TRANSITION_IN_PROGRESS"
    | "NO_CHANGE";
  junctionId: string;
  selectedDirection?: Direction;
  reason?: string;
  decision?: ScheduleDecision;
};

const VALID_VEHICLE_TYPES = Object.values(VehicleType);

function isVehicleType(value: string): value is VehicleType {
  return VALID_VEHICLE_TYPES.includes(value as VehicleType);
}

/**
 * Build a current vehicle snapshot from processed telemetry.
 *
 * The latest processed event for each vehicle determines
 * whether that vehicle is currently waiting in a queue.
 */
async function getActiveVehicles(
  junctionId: string,
): Promise<ActiveVehicle[]> {
  const events = await prisma.telemetryEvent.findMany({
    where: {
      junctionId,
      processingStatus: "PROCESSED",
    },
   orderBy: [
  { vehicleId: "asc" },
  { sequenceNo: "desc" },
],
    select: {
      vehicleId: true,
      vehicleType: true,
      eventType: true,
      direction: true,
      occurredAt: true,
    },
  });

  const latestEventByVehicle = new Map<
    string,
    (typeof events)[number]
  >();

  for (const event of events) {
    if (!latestEventByVehicle.has(event.vehicleId)) {
      latestEventByVehicle.set(event.vehicleId, event);
    }
  }

  const activeVehicles: ActiveVehicle[] = [];

  for (const event of latestEventByVehicle.values()) {
    if (event.eventType !== "VEHICLE_ARRIVED") {
      continue;
    }

    if (
      !Object.values(Direction).includes(
        event.direction as Direction,
      )
    ) {
      continue;
    }

    if (!isVehicleType(event.vehicleType)) {
      continue;
    }

    activeVehicles.push({
      vehicleId: event.vehicleId,
      direction: event.direction as Direction,
      vehicleType: event.vehicleType,
      arrivedAt: event.occurredAt,
    });
  }

  return activeVehicles;
}

async function buildSchedulingDemands(
  junctionId: string,
): Promise<DirectionDemand[]> {
  const [queues, activeVehicles] = await Promise.all([
    prisma.vehicleQueue.findMany({
      where: { junctionId },
    }),
    getActiveVehicles(junctionId),
  ]);

  const demands: DirectionDemand[] = [];

  for (const direction of ALL_DIRECTIONS) {
    const queue = queues.find(
      (item) => item.direction === direction,
    );

    const vehiclesInDirection = activeVehicles.filter(
      (vehicle) => vehicle.direction === direction,
    );

    const highestPriorityVehicleType =
      getHighestPriorityVehicleType(
        vehiclesInDirection.map(
          (vehicle) => vehicle.vehicleType,
        ),
      );

    const oldestVehicle = vehiclesInDirection.reduce<
      ActiveVehicle | undefined
    >((oldest, current) => {
      if (!oldest || current.arrivedAt < oldest.arrivedAt) {
        return current;
      }

      return oldest;
    }, undefined);

    demands.push({
      direction,
      queueCount: queue?.count ?? 0,
      ...(highestPriorityVehicleType
        ? { highestPriorityVehicleType }
        : {}),
      ...(oldestVehicle
        ? {
            oldestVehicleArrivedAtMs:
              oldestVehicle.arrivedAt.getTime(),
          }
        : {}),
    });
  }

  return demands;
}

function selectDirection(
  decision: ScheduleDecision,
): Direction | undefined {
  if (decision.selectedDirections.length === 0) {
    return undefined;
  }

  const candidates = decision.scores.filter(
    (score) =>
      decision.selectedDirections.includes(score.direction),
  );

  const eligible =
    decision.reason === "STARVATION_PROTECTION"
      ? candidates.filter((score) => score.isStarved)
      : candidates;

  return [...eligible]
    .sort((first, second) => {
      if (first.totalScore !== second.totalScore) {
        return second.totalScore - first.totalScore;
      }

      return (
        ALL_DIRECTIONS.indexOf(first.direction) -
        ALL_DIRECTIONS.indexOf(second.direction)
      );
    })[0]?.direction;
}

/**
 * Runs the automatic scheduler for one junction.
 *
 * Calls are serialized by JunctionActor so simultaneous
 * telemetry events cannot independently start conflicting plans.
 */
export async function runAutomaticScheduling(
  junctionIdentifier: string,
): Promise<SchedulingResult> {
  const junction = await prisma.junction.findFirst({
    where: {
      isActive: true,
      OR: [
        { id: junctionIdentifier },
        { code: junctionIdentifier },
      ],
    },
    select: {
      id: true,
      mode: true,
      controllerStatus: true,
    },
  });

  if (!junction) {
    throw new Error("Junction not found or inactive.");
  }

  return junctionActor.run<SchedulingResult>(
  junction.id,
  async (): Promise<SchedulingResult> => {
    const currentJunction = await prisma.junction.findUnique({
      where: { id: junction.id },
      select: {
        id: true,
        mode: true,
        controllerStatus: true,
        signals: {
          select: {
            direction: true,
            actualState: true,
          },
        },
      },
    });

    if (!currentJunction) {
      throw new Error("Junction not found.");
    }

    if (currentJunction.mode !== JunctionMode.AUTOMATIC) {
      return {
        status: "SKIPPED",
        junctionId: junction.id,
        reason: `Junction mode is ${currentJunction.mode}.`,
      };
    }

    if (
      currentJunction.controllerStatus !==
      ControllerStatus.ONLINE
    ) {
      return {
        status: "SKIPPED",
        junctionId: junction.id,
        reason: "Controller is not ONLINE.",
      };
    }

    const demands = await buildSchedulingDemands(junction.id);

    const decision = selectTrafficPhase({
      demands,
      nowMs: Date.now(),
    });

    const selectedDirection = selectDirection(decision);

    await prisma.auditLog.create({
      data: {
        junctionId: junction.id,
        eventType: "SCHEDULING_DECISION",
        entityType: "SCHEDULER",
        direction: selectedDirection ?? null,
        mode: currentJunction.mode,
        details: JSON.stringify({
          reason: decision.reason,
          selectedAxis: decision.selectedAxis,
          selectedDirections: decision.selectedDirections,
          selectedDirection: selectedDirection ?? null,
          scores: decision.scores,
          generatedAtMs: decision.generatedAtMs,
        }),
      },
    });

    if (!selectedDirection) {
      return {
        status: "NO_DEMAND",
        junctionId: junction.id,
        reason: decision.reason,
        decision,
      };
    }

    const currentlyGreen = currentJunction.signals.find(
      (signal) =>
        signal.actualState === SignalColor.GREEN,
    );

    if (currentlyGreen?.direction === selectedDirection) {
      return {
        status: "NO_CHANGE",
        junctionId: junction.id,
        selectedDirection,
        reason: "Selected direction is already GREEN.",
        decision,
      };
    }

    try {
      await startGreenTransition(
        junction.id,
        selectedDirection,
      );

      return {
        status: "SCHEDULED",
        junctionId: junction.id,
        selectedDirection,
        reason: decision.reason,
        decision,
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to start transition.";

      if (message.includes("already running")) {
        return {
          status: "TRANSITION_IN_PROGRESS",
          junctionId: junction.id,
          selectedDirection,
          reason: message,
          decision,
        };
      }

      throw error;
    }
  });
}
