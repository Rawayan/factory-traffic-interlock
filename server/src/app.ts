
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";

import commandRouter from "./commands/command.routes.js";

import telemetryRouter from "./telemetry/telemetry.routes.js";
import junctionRouter from "./junctions/junction.routes.js";
import controllerRouter from "./controllers/controller.routes.js";
import transitionRouter from "./transitions/transition.routes.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Factory Traffic Interlock API is running",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/junctions", transitionRouter);
app.use("/api/junctions", junctionRouter);
app.use("/api/telemetry", telemetryRouter);
app.use("/api/controller", controllerRouter);
app.use("/api/junctions", commandRouter);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

app.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    console.error("Unhandled API error:", error);

    if (res.headersSent) {
      return;
    }

    res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Internal server error.",
    });
  },
);

export default app;
