
import { Router, type Request, type Response } from "express";
import { z } from "zod";

import { telemetryEventSchema } from "./telemetry.schema.js";
import {
  ingestTelemetryEvent,
  TelemetryConflictError,
  TelemetryNotFoundError,
} from "./telemetry.service.js";

import { runAutomaticScheduling } from "../domain/scheduling/automatic-scheduler.service.js";

import {
  requestEmergencyPreemption,
  finishEmergencyIfClear,
} from "../commands/arbitration.service.js";

const router = Router();

router.post("/events", async (req: Request, res: Response) => {
  const validation = telemetryEventSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid telemetry event.",
      errors: z.treeifyError(validation.error),
    });
  }

  try {
    const event = validation.data;

    const result = await ingestTelemetryEvent(event);

    if (result.status === "DUPLICATE") {
      return res.status(200).json({
        success: true,
        status: "DUPLICATE",
        message: "This telemetry event has already been processed.",
        data: result,
      });
    }

    if (result.status === "OUT_OF_ORDER") {
      return res.status(202).json({
        success: true,
        status: "OUT_OF_ORDER",
        message:
          "The telemetry event was received but ignored because it is out of order.",
        data: result,
      });
    }

    if (result.status === "REJECTED") {
      return res.status(409).json({
        success: false,
        status: "REJECTED",
        message: "The telemetry event could not be processed.",
        data: result,
      });
    }

    let scheduling: unknown = null;

    if (result.status === "PROCESSED") {
      try {
        if (event.vehicle_type === "EMERGENCY") {
          if (event.event_type === "VEHICLE_ARRIVED") {
            scheduling = await requestEmergencyPreemption(
              event.junction_id,
              event.direction,
              event.vehicle_id,
            );
          } else if (event.event_type === "VEHICLE_CLEARED") {
            await finishEmergencyIfClear(event.junction_id);

            scheduling = await runAutomaticScheduling(
              event.junction_id,
            );
          }
        } else {
          scheduling = await runAutomaticScheduling(
            event.junction_id,
          );
        }
      } catch (error) {
        scheduling = {
          status: "ERROR",
          message:
            error instanceof Error
              ? error.message
              : "Scheduling failed.",
        };
      }
    }

    return res.status(201).json({
      success: true,
      status: result.status,
      message: "Telemetry event processed successfully.",
      data: result,
      scheduling,
    });
  } catch (error) {
    if (error instanceof TelemetryNotFoundError) {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }

    if (error instanceof TelemetryConflictError) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Telemetry ingestion error:", error);

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Internal server error while processing telemetry.",
    });
  }
});

export default router;
