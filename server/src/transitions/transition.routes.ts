
import { Router } from "express";
import { z } from "zod";

import {
  Direction,
} from "../domain/models.js";

import {
  startGreenTransition,
  getTransitionHistory,
} from "./transition.service.js";

const transitionRouter = Router();

const greenRequestSchema = z.object({
  direction: z.enum([
    Direction.NORTH,
    Direction.SOUTH,
    Direction.EAST,
    Direction.WEST,
  ]),
});

const transitionStatusSchema = z.enum([
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "INTERRUPTED",
]);

// POST /api/junctions/:junctionId/transitions/green
transitionRouter.post(
  "/:junctionId/transitions/green",
  async (req, res) => {
    const validation = greenRequestSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transition request.",
        errors: validation.error.issues,
      });
    }

    try {
      const result = await startGreenTransition(
        req.params.junctionId,
        validation.data.direction,
      );

      return res.status(
        result.status === "NO_CHANGE" ? 200 : 202,
      ).json({
        success: true,
        message:
          result.status === "NO_CHANGE"
            ? "Requested direction is already GREEN."
            : "Transition plan accepted and execution started.",
        data: result,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to start transition.";

      const statusCode =
        message === "Junction not found." ? 404 :
        message.includes("already running") ? 409 :
        message.includes("controller") ||
        message.includes("FAIL_SAFE") ? 409 :
        400;

      return res.status(statusCode).json({
        success: false,
        message,
      });
    }
  },
);

// GET /api/junctions/:junctionId/transitions
transitionRouter.get(
  "/:junctionId/transitions",
  async (req, res) => {
    const statusValue = req.query.status;

    const validation =
      statusValue === undefined
        ? null
        : transitionStatusSchema.safeParse(statusValue);

    if (validation && !validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transition status filter.",
        errors: validation.error.issues,
      });
    }

    try {
      const transitions = await getTransitionHistory(
        req.params.junctionId,
        validation?.success ? validation.data : undefined,
      );

      return res.status(200).json({
        success: true,
        count: transitions.length,
        data: transitions,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to retrieve transition history.";

      return res.status(
        message === "Junction not found." ? 404 : 500,
      ).json({
        success: false,
        message,
      });
    }
  },
);

export default transitionRouter;
