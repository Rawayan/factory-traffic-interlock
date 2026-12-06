
import { Router } from "express";

import {
  telemetryEventSchema,
} from "./telemetry.schema.js";

import {
  ingestTelemetryEvent,
  TelemetryConflictError,
  TelemetryNotFoundError,
} from "./telemetry.service.js";

const telemetryRouter = Router();

telemetryRouter.post("/events", async (req, res) => {
  // 1. Validate incoming request.
  const validation = telemetryEventSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid telemetry payload",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  try {
    // 2. Process the event.
    const result = await ingestTelemetryEvent(validation.data);

    // 3. Return an appropriate HTTP status.
    switch (result.status) {
      case "PROCESSED":
        return res.status(201).json({
          success: true,
          ...result,
        });

      case "DUPLICATE":
        return res.status(200).json({
          success: true,
          ...result,
        });

      case "OUT_OF_ORDER":
        return res.status(202).json({
          success: true,
          ...result,
        });

      case "REJECTED":
        return res.status(409).json({
          success: false,
          ...result,
        });

      default:
        return res.status(500).json({
          success: false,
          message: "Unexpected telemetry processing result",
        });
    }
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
      message: "Failed to process telemetry event",
    });
  }
});

export default telemetryRouter;
