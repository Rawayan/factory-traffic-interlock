
import { Router } from "express";
import { z } from "zod";

import {
  requestManualGreen,
  returnToAutomatic,
} from "./arbitration.service.js";

const commandRouter = Router();

const commandSchema = z.discriminatedUnion("command", [
  z.object({
    command: z.literal("MANUAL_GREEN_REQUEST"),
    direction: z.enum(["NORTH", "SOUTH", "EAST", "WEST"]),
    requestedBy: z.string().max(100).optional(),
  }),
  z.object({
    command: z.literal("RETURN_TO_AUTOMATIC"),
  }),
]);

commandRouter.post("/:junctionId/commands", async (req, res) => {
  const validation = commandSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid junction command.",
      errors: validation.error.issues,
    });
  }

  try {
    const result =
      validation.data.command === "MANUAL_GREEN_REQUEST"
        ? await requestManualGreen(
            req.params.junctionId,
            validation.data.direction,
            validation.data.requestedBy,
          )
        : await returnToAutomatic(req.params.junctionId);

    return res.status(202).json({
      success: true,
      data: result,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Command failed.";

    const status =
      message === "Junction not found." ? 404 : 409;

    return res.status(status).json({
      success: false,
      message,
    });
  }
});

export default commandRouter;
