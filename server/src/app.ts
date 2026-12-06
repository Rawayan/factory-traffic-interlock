import express from "express";
import cors from "cors";

import telemetryRouter from "./telemetry/telemetry.routes.js";
import junctionRouter from "./junctions/junction.routes.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check.
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Factory Traffic Interlock API is running",
    timestamp: new Date().toISOString(),
  });
});

// Junction management APIs.
app.use("/api/junctions", junctionRouter);

// Telemetry ingestion API.
app.use("/api/telemetry", telemetryRouter);

// Global fallback for unknown routes.
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

export default app;