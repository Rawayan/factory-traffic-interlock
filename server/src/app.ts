import express from "express";
import cors from "cors";

import telemetryRouter from "./telemetry/telemetry.routes.js";
import junctionRouter from "./junctions/junction.routes.js";
import controllerRouter from "./controllers/controller.routes.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Factory Traffic Interlock API is running",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/junctions", junctionRouter);
app.use("/api/telemetry", telemetryRouter);
app.use("/api/controller", controllerRouter);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

export default app;