
import { z } from "zod";

export const vehicleTypes = [
  "EMERGENCY",
  "TRUCK",
  "FORKLIFT",
  "EMPLOYEE_VEHICLE",
] as const;

export const telemetryEventTypes = [
  "VEHICLE_ARRIVED",
  "VEHICLE_CLEARED",
] as const;

export const directions = [
  "NORTH",
  "SOUTH",
  "EAST",
  "WEST",
] as const;

export const telemetryEventSchema = z
  .object({
    event_id: z.string().trim().min(1).max(128),

    junction_id: z.string().trim().min(1).max(128),

    vehicle_id: z.string().trim().min(1).max(128),

    vehicle_type: z.enum(vehicleTypes),

    event_type: z.enum(telemetryEventTypes),

    direction: z.enum(directions),

    sequence_no: z.number().int().positive(),

    timestamp: z.string().refine(
      (value) => !Number.isNaN(Date.parse(value)),
      {
        message: "timestamp must be a valid date",
      }
    ),
  })
  .strict();

export type TelemetryEventInput = z.infer<
  typeof telemetryEventSchema
>;
