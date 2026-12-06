
import { Prisma } from "@prisma/client";

import prisma from "../config/prisma.js";

import type {
  TelemetryEventInput,
} from "./telemetry.schema.js";

export class TelemetryNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TelemetryNotFoundError";
  }
}

export class TelemetryConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TelemetryConflictError";
  }
}

export type TelemetryResultStatus =
  | "PROCESSED"
  | "DUPLICATE"
  | "OUT_OF_ORDER"
  | "REJECTED";

export interface TelemetryResult {
  status: TelemetryResultStatus;
  message: string;
  event_id: string;
  queue_count?: number;
}

function isPrismaUniqueError(
  error: unknown
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function ingestTelemetryEvent(
  input: TelemetryEventInput
): Promise<TelemetryResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      // 1. Check duplicate event ID.
      const existingEvent = await tx.telemetryEvent.findUnique({
        where: {
          eventId: input.event_id,
        },
      });

      if (existingEvent) {
        return {
          status: "DUPLICATE",
          message: "Event has already been processed",
          event_id: input.event_id,
        };
      }

      // 2. Find an active junction.
      // The API accepts either the junction database ID or its code.
      const junction = await tx.junction.findFirst({
        where: {
          isActive: true,
          OR: [
            { id: input.junction_id },
            { code: input.junction_id },
          ],
        },
      });

      if (!junction) {
        throw new TelemetryNotFoundError(
          "Junction not found or inactive"
        );
      }

      // 3. Create or load the vehicle sequence cursor.
      await tx.vehicleSequenceCursor.upsert({
        where: {
          vehicleId: input.vehicle_id,
        },
        create: {
          vehicleId: input.vehicle_id,
          lastSequenceNo: 0,
        },
        update: {},
      });

      // 4. Atomically advance the cursor only when the new
      // sequence number is greater than the previous number.
      const cursorUpdate =
        await tx.vehicleSequenceCursor.updateMany({
          where: {
            vehicleId: input.vehicle_id,
            lastSequenceNo: {
              lt: input.sequence_no,
            },
          },
          data: {
            lastSequenceNo: input.sequence_no,
          },
        });

      const isOutOfOrder = cursorUpdate.count === 0;

      // 5. Persist the incoming event.
      const event = await tx.telemetryEvent.create({
        data: {
          eventId: input.event_id,
          junctionId: junction.id,
          vehicleId: input.vehicle_id,
          vehicleType: input.vehicle_type,
          eventType: input.event_type,
          direction: input.direction,
          sequenceNo: input.sequence_no,
          occurredAt: new Date(input.timestamp),
          processingStatus: isOutOfOrder
            ? "OUT_OF_ORDER"
            : "RECEIVED",
          payloadJson: JSON.stringify(input),
        },
      });

      // 6. Out-of-order events are stored for traceability,
      // but they must not change queue counts.
      if (isOutOfOrder) {
        await tx.auditLog.create({
          data: {
            junctionId: junction.id,
            eventType: "TELEMETRY_OUT_OF_ORDER",
            entityType: "TELEMETRY_EVENT",
            entityId: event.id,
            direction: input.direction,
            mode: junction.mode,
            details: JSON.stringify({
              eventId: input.event_id,
              vehicleId: input.vehicle_id,
              receivedSequenceNo: input.sequence_no,
            }),
          },
        });

        return {
          status: "OUT_OF_ORDER",
          message:
            "Event sequence is older than or equal to the last accepted sequence",
          event_id: input.event_id,
        };
      }

      // 7. Process vehicle arrival.
      if (input.event_type === "VEHICLE_ARRIVED") {
        const queue = await tx.vehicleQueue.upsert({
          where: {
            junctionId_direction: {
              junctionId: junction.id,
              direction: input.direction,
            },
          },
          create: {
            junctionId: junction.id,
            direction: input.direction,
            count: 1,
          },
          update: {
            count: {
              increment: 1,
            },
          },
        });

        await tx.telemetryEvent.update({
          where: {
            id: event.id,
          },
          data: {
            processingStatus: "PROCESSED",
          },
        });

        await tx.auditLog.create({
          data: {
            junctionId: junction.id,
            eventType: "VEHICLE_ARRIVED",
            entityType: "VEHICLE",
            entityId: input.vehicle_id,
            direction: input.direction,
            mode: junction.mode,
            details: JSON.stringify({
              eventId: input.event_id,
              vehicleType: input.vehicle_type,
              sequenceNo: input.sequence_no,
              queueCount: queue.count,
            }),
          },
        });

        return {
          status: "PROCESSED",
          message: "Vehicle arrival processed successfully",
          event_id: input.event_id,
          queue_count: queue.count,
        };
      }

      // 8. Process vehicle clearance.
      // The count > 0 condition prevents queue underflow.
      const decrementResult =
        await tx.vehicleQueue.updateMany({
          where: {
            junctionId: junction.id,
            direction: input.direction,
            count: {
              gt: 0,
            },
          },
          data: {
            count: {
              decrement: 1,
            },
          },
        });

      if (decrementResult.count === 0) {
        await tx.telemetryEvent.update({
          where: {
            id: event.id,
          },
          data: {
            processingStatus: "REJECTED",
          },
        });

        await tx.auditLog.create({
          data: {
            junctionId: junction.id,
            eventType: "VEHICLE_CLEARANCE_REJECTED",
            entityType: "VEHICLE",
            entityId: input.vehicle_id,
            direction: input.direction,
            mode: junction.mode,
            details: JSON.stringify({
              eventId: input.event_id,
              reason: "Queue is already zero",
              sequenceNo: input.sequence_no,
            }),
          },
        });

        return {
          status: "REJECTED",
          message: "Cannot clear a vehicle from an empty queue",
          event_id: input.event_id,
          queue_count: 0,
        };
      }

      const updatedQueue = await tx.vehicleQueue.findUnique({
        where: {
          junctionId_direction: {
            junctionId: junction.id,
            direction: input.direction,
          },
        },
      });

      await tx.telemetryEvent.update({
        where: {
          id: event.id,
        },
        data: {
          processingStatus: "PROCESSED",
        },
      });

      await tx.auditLog.create({
        data: {
          junctionId: junction.id,
          eventType: "VEHICLE_CLEARED",
          entityType: "VEHICLE",
          entityId: input.vehicle_id,
          direction: input.direction,
          mode: junction.mode,
          details: JSON.stringify({
            eventId: input.event_id,
            vehicleType: input.vehicle_type,
            sequenceNo: input.sequence_no,
            queueCount: updatedQueue?.count ?? 0,
          }),
        },
      });

      return {
        status: "PROCESSED",
        message: "Vehicle clearance processed successfully",
        event_id: input.event_id,
        queue_count: updatedQueue?.count ?? 0,
      };
    });
  } catch (error) {
    // Unique constraints protect against concurrent duplicate events
    // and duplicate vehicle sequence numbers.
    if (isPrismaUniqueError(error)) {
      const duplicate = await prisma.telemetryEvent.findUnique({
        where: {
          eventId: input.event_id,
        },
      });

      if (duplicate) {
        return {
          status: "DUPLICATE",
          message: "Event has already been processed",
          event_id: input.event_id,
        };
      }

      throw new TelemetryConflictError(
        "This vehicle sequence number has already been used"
      );
    }

    throw error;
  }
}
