import { Prisma } from "@prisma/client";
import prisma from "../config/prisma.js";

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

  return {
    id: junction.id,
    name: junction.name,
    code: junction.code,
    mode: junction.mode,
    controllerStatus: junction.controllerStatus,
    isActive: junction.isActive,
    signals: junction.signals,
    queues: junction.queues,
    updatedAt: junction.updatedAt,
  };
}