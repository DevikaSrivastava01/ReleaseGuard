
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
require("dotenv").config();

const connectDB = require("./config/db");
const apiRoutes = require("./routes/apiRoutes");
const openApiRoutes = require("./routes/openApiRoutes");
const releaseRoutes = require("./routes/releaseRoutes");
const { startMonitoring } = require("./services/monitorService");

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173"
  })
);

app.use(express.json({ limit: "2mb" }));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Welcome to ReleaseGuard API",
    version: "1.0.0"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "ReleaseGuard Backend",
    status: "healthy",
    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected",
    timestamp: new Date().toISOString()
  });
});

app.use("/api/services", apiRoutes);
app.use("/api/openapi", openApiRoutes);
app.use("/api/releases", releaseRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found"
  });
});

app.use((error, req, res, next) => {
  console.error("Backend error:", error.message);

  res.status(error.status || 500).json({
    success: false,
    message: error.message || "Internal server error"
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`ReleaseGuard backend running on port ${PORT}`);
      startMonitoring();
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
