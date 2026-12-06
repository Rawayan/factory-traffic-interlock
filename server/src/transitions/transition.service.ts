
import prisma from "../config/prisma.js";
import type { Prisma } from "@prisma/client";


import {
  Direction,
  JunctionMode,
  ControllerStatus,
  SignalColor,
  JunctionState,
  TransitionStage,
} from "../domain/models.js";

import {
  createGreenTransitionPlan,
  applyDesiredSignalStage,
} from "../domain/state-machine.js";

import { applyActualSignalStage } from "../controllers/controller-state.js";
import { persistentControllerService } from "../controllers/controller-service.js";

import { resolveJunction } from "../junctions/resolve-junction.js";

interface TransitionControl {
  cancelRequested: boolean;
}

interface ActivePlanRecord {
  control: TransitionControl;
  promise: Promise<void>;
}

const activePlans = new Map<string, ActivePlanRecord>();

const DIRECTIONS = Object.values(Direction);

export function isTransitionActive(junctionId: string): boolean {
  return activePlans.has(junctionId);
}

/**
 * Requests cooperative cancellation of the plan currently running
 * for a junction. The running plan checks this flag between stages,
 * so cancellation is only applied at a safe stage boundary.
 */
export function requestTransitionCancellation(
  junctionId: string,
): boolean {
  const record = activePlans.get(junctionId);

  if (!record) {
    return false;
  }

  record.control.cancelRequested = true;

  return true;
}

/**
 * Waits until no plan is running for the junction. Used by emergency
 * preemption so the replacement plan starts from a settled state.
 */
export async function waitForTransitionIdle(
  junctionId: string,
): Promise<void> {
  let guard = 0;

  while (activePlans.has(junctionId) && guard < 2000) {
    const record = activePlans.get(junctionId)!;

    await record.promise.catch(() => undefined);

    if (activePlans.get(junctionId) === record) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    guard++;
  }
}

function parseSignal(value: string): SignalColor {
  // Support the legacy database value used during junction creation.
  if (value === "ALL_RED") return SignalColor.RED;

  if (!Object.values(SignalColor).includes(value as SignalColor)) {
    throw new Error(`Invalid persisted signal state: ${value}`);
  }

  return value as SignalColor;
}

async function loadJunctionState(
  junctionId: string,
): Promise<JunctionState> {
  const junction = await prisma.junction.findUnique({
    where: { id: junctionId },
    include: {
      signals: true,
      queues: true,
    },
  });

  if (!junction) {
    throw new Error("Junction not found.");
  }

  const signalMap = new Map(
    junction.signals.map((signal) => [signal.direction, signal]),
  );

  const queueMap = new Map(
    junction.queues.map((queue) => [queue.direction, queue.count]),
  );

  for (const direction of DIRECTIONS) {
    if (!signalMap.has(direction) || !queueMap.has(direction)) {
      throw new Error(
        `Junction is missing signal or queue data for ${direction}.`,
      );
    }
  }

  return {
    id: junction.id,
    name: junction.name,
    mode: junction.mode as JunctionMode,
    controllerStatus: junction.controllerStatus as ControllerStatus,
    updatedAt: junction.updatedAt,
    signals: {
      [Direction.NORTH]: {
        desiredState: parseSignal(signalMap.get(Direction.NORTH)!.desiredState),
        actualState: parseSignal(signalMap.get(Direction.NORTH)!.actualState),
      },
      [Direction.SOUTH]: {
        desiredState: parseSignal(signalMap.get(Direction.SOUTH)!.desiredState),
        actualState: parseSignal(signalMap.get(Direction.SOUTH)!.actualState),
      },
      [Direction.EAST]: {
        desiredState: parseSignal(signalMap.get(Direction.EAST)!.desiredState),
        actualState: parseSignal(signalMap.get(Direction.EAST)!.actualState),
      },
      [Direction.WEST]: {
        desiredState: parseSignal(signalMap.get(Direction.WEST)!.desiredState),
        actualState: parseSignal(signalMap.get(Direction.WEST)!.actualState),
      },
    },
    queues: {
      [Direction.NORTH]: queueMap.get(Direction.NORTH)!,
      [Direction.SOUTH]: queueMap.get(Direction.SOUTH)!,
      [Direction.EAST]: queueMap.get(Direction.EAST)!,
      [Direction.WEST]: queueMap.get(Direction.WEST)!,
    },
  };
}

function delay(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

async function cancelRemainingTransitions(ids: string[]) {
  if (ids.length === 0) return;

  await prisma.transition.updateMany({
    where: {
      id: { in: ids },
      status: "PENDING",
    },
    data: {
      status: "CANCELLED",
      completedAt: new Date(),
    },
  });
}

async function executeTransitionPlan(
  junctionId: string,
  initialState: JunctionState,
  stages: TransitionStage[],
  transitionIds: string[],
  control: TransitionControl,
): Promise<void> {
  let currentState = initialState;

  try {
    for (let index = 0; index < stages.length; index++) {
  const stage = stages[index];
  const transitionId = transitionIds[index];

  if (!stage || !transitionId) {
    throw new Error(`Invalid transition plan at index ${index}.`);
  }

      if (control.cancelRequested) {
        await cancelRemainingTransitions(
          transitionIds.slice(index),
        );

        await prisma.auditLog.create({
          data: {
            junctionId,
            eventType: "TRANSITION_PLAN_PREEMPTED",
            entityType: "TRANSITION",
            details: JSON.stringify({
              cancelledFromIndex: index,
              cancelledTransitionIds: transitionIds.slice(index),
            }),
          },
        });

        return;
      }

      await prisma.transition.update({
        where: { id: transitionId },
        data: {
          status: "RUNNING",
          startedAt: new Date(),
        },
      });

      const result = await persistentControllerService.executeStage(
        currentState,
        stage,
      );

      if (!result.success) {
        await prisma.transition.update({
          where: { id: transitionId },
          data: {
            status: "FAILED",
            completedAt: new Date(),
          },
        });

        await cancelRemainingTransitions(
          transitionIds.slice(index + 1),
        );

        return;
      }

      currentState = result.state;

      await prisma.transition.update({
        where: { id: transitionId },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });

      // Non-blocking timer: no synchronous sleep or busy waiting.
      if (stage.durationMs > 0) {
        await delay(stage.durationMs);
      }
    }
  } catch (error) {
    const remainingIds = transitionIds;

    await cancelRemainingTransitions(remainingIds);

    console.error(
      `Transition orchestration failed for junction ${junctionId}:`,
      error,
    );
  }
}

export async function startGreenTransition(
  junctionIdOrCode: string,
  requestedDirection: Direction,
) {
  const resolved = await resolveJunction(junctionIdOrCode);

  if (!resolved) {
    throw new Error("Junction not found.");
  }

  const junctionId = resolved.id;

  // Reserve the junction before building the plan so two concurrent
  // callers cannot both execute a plan for the same junction. The
  // check and reservation remain synchronous after resolution.
  if (activePlans.has(junctionId)) {
    throw new Error(
      "A transition is already running for this junction.",
    );
  }

  const control: TransitionControl = {
    cancelRequested: false,
  };

  const reservation: ActivePlanRecord = {
    control,
    promise: Promise.resolve(),
  };

  activePlans.set(junctionId, reservation);

  try {
    const state = await loadJunctionState(junctionId);

    if (!state) {
      throw new Error("Junction not found.");
    }

    if (state.controllerStatus !== ControllerStatus.ONLINE) {
      throw new Error(
        "Cannot start a transition while the controller is not ONLINE.",
      );
    }

    if (state.mode === JunctionMode.FAIL_SAFE) {
      throw new Error(
        "Cannot start a transition while the junction is in FAIL_SAFE mode.",
      );
    }

    const plan = createGreenTransitionPlan(
      state,
      requestedDirection,
    );

    if (plan.stages.length === 0) {
      activePlans.delete(junctionId);

      return {
        status: "NO_CHANGE",
        junctionId,
        direction: requestedDirection,
        transitions: [],
      };
    }

    // Predict each stage after a successful controller ACK.
    let predictedState = state;
    let offsetMs = 0;

    const transitionRows: Prisma.TransitionCreateManyInput[] = [];

    for (const stage of plan.stages) {
      const fromState = predictedState;

      const desiredState = applyDesiredSignalStage(
        predictedState,
        stage,
      );

      const nextState = applyActualSignalStage(
        desiredState,
        stage,
      );

      transitionRows.push({
        junctionId,
        direction: stage.direction ?? requestedDirection,
        fromState: JSON.stringify(fromState.signals),
        toState: JSON.stringify(nextState.signals),
        phase: stage.phase,
        status: "PENDING",
        scheduledFor: new Date(Date.now() + offsetMs),
      });

      predictedState = nextState;
      offsetMs += stage.durationMs;
    }

    // Persist the complete plan before executing any stage.
    const createdTransitions = await prisma.$transaction(
      async (tx) => {
        const records = [];

        for (const row of transitionRows) {
          const record = await tx.transition.create({
            data: row,
          });

          records.push(record);
        }

        await tx.auditLog.create({
          data: {
            junctionId,
            eventType: "TRANSITION_PLAN_CREATED",
            entityType: "TRANSITION",
            details: JSON.stringify({
              requestedDirection,
              transitionIds: records.map((record) => record.id),
              stages: plan.stages,
            }),
          },
        });

        return records;
      },
    );

    const transitionIds = createdTransitions.map(
      (transition) => transition.id,
    );

    const execution = executeTransitionPlan(
      junctionId,
      state,
      plan.stages,
      transitionIds,
      control,
    ).finally(() => {
      if (activePlans.get(junctionId) === reservation) {
        activePlans.delete(junctionId);
      }
    });

    reservation.promise = execution;

    void execution;

    return {
      status: "STARTED",
      junctionId,
      direction: requestedDirection,
      transitions: createdTransitions,
    };
  } catch (error) {
    if (activePlans.get(junctionId) === reservation) {
      activePlans.delete(junctionId);
    }

    throw error;
  }
}

export async function getTransitionHistory(
  junctionIdOrCode: string,
  status?: string,
) {
  const junction = await resolveJunction(junctionIdOrCode);

  if (!junction) {
    throw new Error("Junction not found.");
  }

  return prisma.transition.findMany({
    where: {
      junctionId: junction.id,
      ...(status ? { status } : {}),
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}
