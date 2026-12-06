
import { describe, expect, it } from "vitest";

import {
  telemetryEventSchema,
} from "../telemetry.schema.js";

const validPayload = {
  event_id: "EVT-001",
  junction_id: "JUNCTION-A",
  vehicle_id: "VEH-001",
  vehicle_type: "TRUCK",
  event_type: "VEHICLE_ARRIVED",
  direction: "NORTH",
  sequence_no: 1,
  timestamp: "2026-12-07T10:00:00.000Z",
};

describe("Telemetry event schema", () => {
  it("accepts a valid vehicle arrival event", () => {
    const result = telemetryEventSchema.safeParse(validPayload);

    expect(result.success).toBe(true);
  });

  it("accepts a valid vehicle clearance event", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      event_type: "VEHICLE_CLEARED",
    });

    expect(result.success).toBe(true);
  });

  it("rejects a missing event ID", () => {
    const { event_id, ...payload } = validPayload;

    const result = telemetryEventSchema.safeParse(payload);

    expect(result.success).toBe(false);
  });

  it("rejects an invalid vehicle type", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      vehicle_type: "BUS",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid direction", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      direction: "NORTHWEST",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a non-positive sequence number", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      sequence_no: 0,
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid timestamp", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      timestamp: "not-a-date",
    });

    expect(result.success).toBe(false);
  });

  it("rejects unknown fields", () => {
    const result = telemetryEventSchema.safeParse({
      ...validPayload,
      unexpected_field: "invalid",
    });

    expect(result.success).toBe(false);
  });
});
