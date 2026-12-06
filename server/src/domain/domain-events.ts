
import {
  DomainEvent,
  DomainEventType,
  VehicleEventPayload,
} from "./models.js";

export function createDomainEvent<TPayload>(
  junctionId: string,
  type: DomainEventType,
  payload: TPayload,
): DomainEvent<TPayload> {
  if (!junctionId.trim()) {
    throw new Error("Junction id is required for a domain event.");
  }

  return {
    id: crypto.randomUUID(),
    junctionId,
    type,
    occurredAt: new Date(),
    payload,
  };
}

export function validateVehicleEventPayload(
  payload: VehicleEventPayload,
): void {
  if (!payload.eventId?.trim()) {
    throw new Error("eventId is required.");
  }

  if (!payload.vehicleId?.trim()) {
    throw new Error("vehicleId is required.");
  }

  if (!Number.isInteger(payload.sequenceNo) || payload.sequenceNo < 1) {
    throw new Error("sequenceNo must be a positive integer.");
  }

  if (Number.isNaN(Date.parse(payload.timestamp))) {
    throw new Error("timestamp must be a valid date.");
  }
}
