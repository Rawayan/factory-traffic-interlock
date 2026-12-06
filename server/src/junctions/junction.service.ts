import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";

import {
  requestTransitionCancellation,
  waitForTransitionIdle,
} from "../transitions/transition.service.js";

const DIRECTIONS = ["NORTH", "SOUTH", "EAST", "WEST"] as const;

export class JunctionNotFoundError extends Error {
  constructor(message = "Junction not found") {
    super(message);
    this.name = "JunctionNotFoundError";
  }
}

export class JunctionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JunctionConflictError";
  }
}

export interface CreateJunctionInput {
  name: string;
  code?: string;
  location?: string;
}

function createJunctionCode(name: string): string {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return slug || "JUNCTION";
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

const junctionInclude = {
  signals: {
    orderBy: { direction: "asc" as const },
  },
  queues: {
    orderBy: { direction: "asc" as const },
  },
};

export async function createJunction(input: CreateJunctionInput) {
  const code = input.code?.trim().toUpperCase()
    || createJunctionCode(input.name);

  try {
    return await prisma.$transaction(async (tx) => {
      const junction = await tx.junction.create({
        data: {
          name: input.name.trim(),
          code,
          location: input.location?.trim() || null,
          mode: "AUTOMATIC",
          controllerStatus: "ONLINE",
          isActive: true,
        },
      });

      await tx.signalState.createMany({
        data: DIRECTIONS.map((direction) => ({
          junctionId: junction.id,
          direction,
          desiredState: "ALL_RED",
          actualState: "ALL_RED",
        })),
      });

      await tx.vehicleQueue.createMany({
        data: DIRECTIONS.map((direction) => ({
          junctionId: junction.id,
          direction,
          count: 0,
        })),
      });

      await tx.auditLog.create({
        data: {
          junctionId: junction.id,
          eventType: "JUNCTION_CREATED",
          entityType: "JUNCTION",
          entityId: junction.id,
          mode: "AUTOMATIC",
          details: JSON.stringify({
            name: junction.name,
            code: junction.code,
            initializedDirections: DIRECTIONS,
            initialSignalState: "ALL_RED",
            initialQueueCount: 0,
          }),
        },
      });

      return tx.junction.findUniqueOrThrow({
        where: { id: junction.id },
        include: junctionInclude,
      });
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new JunctionConflictError(
        "A junction with this name or code already exists."
      );
    }

    throw error;
  }
}

export async function getJunctions(includeInactive = false) {
  return prisma.junction.findMany({
    where: includeInactive ? {} : { isActive: true },
    include: junctionInclude,
    orderBy: { createdAt: "asc" },
  });
}

export async function getJunctionById(idOrCode: string) {
  const junction = await prisma.junction.findFirst({
    where: {
      OR: [
        { id: idOrCode },
        { code: idOrCode.toUpperCase() },
      ],
    },
    include: junctionInclude,
  });

  if (!junction) {
    throw new JunctionNotFoundError();
  }

  return junction;
}

export async function getJunctionState(idOrCode: string) {
  const junction = await getJunctionById(idOrCode);

  const [activeTransition, pendingCommand, activeOverride] =
    await Promise.all([
      prisma.transition.findFirst({
        where: {
          junctionId: junction.id,
          status: { in: ["PENDING", "RUNNING"] },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.controllerCommand.findFirst({
        where: {
          junctionId: junction.id,
          status: "PENDING",
        },
        orderBy: { issuedAt: "desc" },
      }),
      prisma.manualOverride.findFirst({
        where: {
          junctionId: junction.id,
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

  return {
    id: junction.id,
    name: junction.name,
    code: junction.code,
    mode: junction.mode,
    controllerStatus: junction.controllerStatus,
    isActive: junction.isActive,
    signals: junction.signals,
    queues: junction.queues,
    activeTransition,
    pendingCommand,
    activeOverride,
    updatedAt: junction.updatedAt,
  };
}

/**
 * Operator-acknowledged recovery reset. The caller asserts the
 * physical intersection is clear. Forces every signal RED, cancels
 * in-flight work, and returns the junction to a clean AUTOMATIC state.
 */
export async function recoverJunction(idOrCode: string) {
  const junction = await getJunctionById(idOrCode);

  // Stop any in-flight plan at a safe stage boundary before forcing
  // every signal to RED. Otherwise the still-running plan could
  // re-apply a stage after the reset and undo the operator decision.
  requestTransitionCancellation(junction.id);
  await waitForTransitionIdle(junction.id);

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.signalState.updateMany({
      where: { junctionId: junction.id },
      data: { desiredState: "RED", actualState: "RED" },
    });

    await tx.transition.updateMany({
      where: {
        junctionId: junction.id,
        status: { in: ["PENDING", "RUNNING"] },
      },
      data: { status: "CANCELLED", completedAt: now },
    });

    await tx.controllerCommand.updateMany({
      where: {
        junctionId: junction.id,
        status: "PENDING",
      },
      data: {
        status: "TIMEOUT",
        timeoutAt: now,
        responseMessage: "Reset by operator.",
      },
    });

    await tx.manualOverride.updateMany({
      where: {
        junctionId: junction.id,
        status: "ACTIVE",
      },
      data: { status: "CANCELLED" },
    });

    await tx.junction.update({
      where: { id: junction.id },
      data: {
        mode: "AUTOMATIC",
        controllerStatus: "ONLINE",
      },
    });

    await tx.auditLog.create({
      data: {
        junctionId: junction.id,
        eventType: "OPERATOR_RECOVERY_RESET",
        entityType: "RECOVERY",
        mode: "AUTOMATIC",
        details: JSON.stringify({
          resetAt: now.toISOString(),
          forcedSignalState: "ALL_RED",
        }),
      },
    });
  });

  return getJunctionState(junction.id);
}

export interface AuditHistoryFilters {
  eventType?: string;
  direction?: string;
  mode?: string;
  entityType?: string;
  from?: Date;
  to?: Date;
  limit: number;
  offset: number;
}

export async function getJunctionHistory(
  idOrCode: string,
  filters: AuditHistoryFilters,
) {
  const junction = await getJunctionById(idOrCode);

  const where: Prisma.AuditLogWhereInput = {
    junctionId: junction.id,
    ...(filters.eventType ? { eventType: filters.eventType } : {}),
    ...(filters.direction ? { direction: filters.direction } : {}),
    ...(filters.mode ? { mode: filters.mode } : {}),
    ...(filters.entityType ? { entityType: filters.entityType } : {}),
    ...(filters.from || filters.to
      ? {
          createdAt: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: filters.offset,
      take: filters.limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    junctionId: junction.id,
    total,
    limit: filters.limit,
    offset: filters.offset,
    items,
  };
}