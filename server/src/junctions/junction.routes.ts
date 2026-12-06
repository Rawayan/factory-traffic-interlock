import { Router } from "express";
import { z } from "zod";

import {
  createJunction,
  getJunctions,
  getJunctionById,
  getJunctionState,
  JunctionConflictError,
  JunctionNotFoundError,
} from "./junction.service.js";

const junctionRouter = Router();

const createJunctionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  location: z.string().trim().max(150).optional(),
});

function handleRouteError(
  error: unknown,
  res: import("express").Response
) {
  if (error instanceof JunctionNotFoundError) {
    return res.status(404).json({
      success: false,
      message: error.message,
    });
  }

  if (error instanceof JunctionConflictError) {
    return res.status(409).json({
      success: false,
      message: error.message,
    });
  }

  console.error("Junction API error:", error);

  return res.status(500).json({
    success: false,
    message: "An unexpected junction API error occurred.",
  });
}

// POST /api/junctions
junctionRouter.post("/", async (req, res) => {
  const validation = createJunctionSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid junction information.",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  try {
    const junction = await createJunction(validation.data);

    return res.status(201).json({
      success: true,
      message: "Junction created successfully.",
      data: junction,
    });
  } catch (error) {
    return handleRouteError(error, res);
  }
});

// GET /api/junctions
junctionRouter.get("/", async (req, res) => {
  try {
    const includeInactive = req.query.includeInactive === "true";
    const junctions = await getJunctions(includeInactive);

    return res.status(200).json({
      success: true,
      count: junctions.length,
      data: junctions,
    });
  } catch (error) {
    return handleRouteError(error, res);
  }
});

// GET /api/junctions/:id/state
junctionRouter.get("/:id/state", async (req, res) => {
  try {
    const state = await getJunctionState(req.params.id);

    return res.status(200).json({
      success: true,
      data: state,
    });
  } catch (error) {
    return handleRouteError(error, res);
  }
});

// GET /api/junctions/:id
junctionRouter.get("/:id", async (req, res) => {
  try {
    const junction = await getJunctionById(req.params.id);

    return res.status(200).json({
      success: true,
      data: junction,
    });
  } catch (error) {
    return handleRouteError(error, res);
  }
});

export default junctionRouter;