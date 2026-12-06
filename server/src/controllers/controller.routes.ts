import { Router } from "express";
import { z } from "zod";

import { persistentControllerService } from "./controller-service.js";
import { simulatedController } from "./simulated-controller.js";

const controllerRouter = Router();

const simulationConfigSchema = z.object({
  mode: z.enum([
    "ACK",
    "NACK",
    "OFFLINE",
    "DELAYED_ACK",
    "MANUAL_ACK",
  ]),
  delayMs: z.number().int().min(0).optional(),
});

const onlineSchema = z.object({
  online: z.boolean(),
});

const acknowledgementSchema = z.object({
  commandId: z.string().min(1),
  status: z.enum(["ACK", "NACK", "OFFLINE"]),
  message: z.string().max(500).optional(),
});

// POST /api/controller/simulation/config
controllerRouter.post("/simulation/config", (req, res) => {
  const validation = simulationConfigSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid simulation configuration.",
      errors: validation.error.issues,
    });
  }

  try {
    simulatedController.setNextResponse(validation.data);

    return res.status(200).json({
      success: true,
      message: "Controller simulation response configured.",
      data: validation.data,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to configure controller.",
    });
  }
});

// POST /api/controller/simulation/online
controllerRouter.post("/simulation/online", (req, res) => {
  const validation = onlineSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Expected an online boolean value.",
    });
  }

  simulatedController.setOnline(validation.data.online);

  return res.status(200).json({
    success: true,
    message: validation.data.online
      ? "Simulated controller is now online."
      : "Simulated controller is now offline.",
    data: {
      online: simulatedController.isOnline(),
    },
  });
});

// POST /api/controller/ack
controllerRouter.post("/ack", (req, res) => {
  const validation = acknowledgementSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid controller acknowledgement.",
      errors: validation.error.issues,
    });
  }

  const { commandId, status, message } = validation.data;

  const pendingCommands =
    simulatedController.getPendingCommandIds();

  if (!pendingCommands.includes(commandId)) {
    return res.status(404).json({
      success: false,
      message: "Pending controller command not found.",
    });
  }

  persistentControllerService.acknowledge(
    commandId,
    status,
    message,
  );

  return res.status(200).json({
    success: true,
    message: "Controller acknowledgement submitted.",
    data: {
      commandId,
      status,
    },
  });
});

export default controllerRouter;