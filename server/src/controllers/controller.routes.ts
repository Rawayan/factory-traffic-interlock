import { Router } from "express";
import { z } from "zod";

import { persistentControllerService } from "./controller-service.js";
import { controllerPersistence } from "./controller-persistence.js";
import { simulatedController } from "./simulated-controller.js";

import { resolveJunction } from "../junctions/resolve-junction.js";

const controllerRouter = Router();

const simulationConfigSchema = z.object({
  mode: z.enum([
    "ACK",
    "NACK",
    "OFFLINE",
    "DELAYED_ACK",
    "MANUAL_ACK",
  ]),
  delayMs: z.number().int().min(0).max(60000).optional(),
});

const onlineSchema = z.object({
  online: z.boolean(),
});

const acknowledgementSchema = z.object({
  commandId: z.string().min(1),
  status: z.enum(["ACK", "NACK", "OFFLINE"]),
  message: z.string().max(500).optional(),
});

// Configure the next simulated controller response.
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
      message: "Controller simulation configured.",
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

// Set simulated controller online/offline and persist status.
controllerRouter.post("/simulation/online", async (req, res) => {
  const validation = onlineSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Expected an online boolean value.",
    });
  }

  const online = validation.data.online;

  try {
    simulatedController.setOnline(online);

    await controllerPersistence.recordControllerStatus(
      online ? "ONLINE" : "OFFLINE",
    );

    return res.status(200).json({
      success: true,
      message: online
        ? "Simulated controller is now online."
        : "Simulated controller is now offline.",
      data: {
        online: simulatedController.isOnline(),
      },
    });
  } catch (error) {
    console.error("Controller status persistence error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to persist controller status.",
    });
  }
});

// Submit ACK/NACK/OFFLINE for a pending command.
controllerRouter.post("/ack", async (req, res) => {
  const validation = acknowledgementSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid controller acknowledgement.",
      errors: validation.error.issues,
    });
  }

  const { commandId, status, message } = validation.data;

  try {
    const isPending =
      await controllerPersistence.isCommandPending(commandId);

    const isInMemoryPending =
      simulatedController.getPendingCommandIds().includes(commandId);

    if (!isPending || !isInMemoryPending) {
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

    return res.status(202).json({
      success: true,
      message: "Controller acknowledgement submitted.",
      data: {
        commandId,
        status,
      },
    });
  } catch (error) {
    console.error("Controller acknowledgement error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process controller acknowledgement.",
    });
  }
});

// List commands still awaiting an acknowledgement.
controllerRouter.get("/pending", async (req, res) => {
  const junctionIdInput =
    typeof req.query.junctionId === "string"
      ? req.query.junctionId
      : undefined;

  try {
    let junctionId: string | undefined;

    if (junctionIdInput) {
      const resolved = await resolveJunction(junctionIdInput);

      if (!resolved) {
        return res.status(404).json({
          success: false,
          message: "Junction not found.",
        });
      }

      junctionId = resolved.id;
    }

    const commands =
      await controllerPersistence.getPendingCommands(
        junctionId,
      );

    const inMemory = new Set(
      simulatedController.getPendingCommandIds(),
    );

    return res.status(200).json({
      success: true,
      count: commands.length,
      data: commands.map((command) => ({
        ...command,
        manuallyAckable: inMemory.has(command.id),
      })),
    });
  } catch (error) {
    console.error("Pending command lookup error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve pending commands.",
    });
  }
});

// Get persisted controller and signal status for a junction.
controllerRouter.get("/status/:junctionId", async (req, res) => {
  try {
    const resolved = await resolveJunction(req.params.junctionId);

    if (!resolved) {
      return res.status(404).json({
        success: false,
        message: "Junction not found.",
      });
    }

    const status = await controllerPersistence.getControllerStatus(
      resolved.id,
    );

    return res.status(200).json({
      success: true,
      data: status,
    });
  } catch (error) {
    console.error("Controller status lookup error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve controller status.",
    });
  }
});

export default controllerRouter;