
import express from "express";
import cors from "cors";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
  })
);

app.use(express.json());

app.use(express.urlencoded({ extended: true }));

// Initial health-check endpoint.
// Business APIs will be implemented in later steps.
app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Factory Traffic Interlock API is running",
    timestamp: new Date().toISOString(),
  });
});

// Global fallback for unknown routes.
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

export default app;
