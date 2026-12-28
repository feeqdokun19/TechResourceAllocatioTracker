import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";

import authRoutes from "./modules/auth/routes/auth.routes.js";
import departmentRoutes from "./modules/departments/routes/department.routes.js";
import projectRoutes from "./modules/projects/routes/project.routes.js";
import taskRoutes from "./modules/tasks/routes/task.routes.js";
import userRoutes from "./modules/users/routes/user.routes.js";
import devRoutes from "./modules/dev/routes/dev.routes.js";
import skillRoutes from "./modules/skills/routes/skill.routes.js";
import resourceRoutes from "./modules/resources/routes/resource.routes.js";
import notificationRoutes from "./modules/notifications/routes/notification.routes.js";
import auditRoutes from "./modules/audit/routes/audit.routes.js";
import reportRoutes from "./modules/reports/routes/report.routes.js";

const app = express();

// Trust exactly one reverse proxy (Nginx).
// Nginx overwrites X-Forwarded-For with the actual client IP.
app.set("trust proxy", 1);

// Security and request middleware
app.use(helmet());

app.use(cookieParser());

// CORS must run before body parsing and all API routes.
const allowedOrigins = [
  process.env.CLIENT_URL,
  ...(process.env.NODE_ENV === 'development'
    ? ['http://localhost:5173']
    : []),
  ].filter((origin): origin is string => Boolean(origin));

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));

// API routes
app.use("/api/v1/tasks", taskRoutes);

app.use("/api/v1/skills", skillRoutes);

app.use("/api/v1/resources", resourceRoutes);

app.use("/api/v1/notifications", notificationRoutes);

app.use("/api/v1/audit", auditRoutes);

app.use("/api/v1/reports", reportRoutes);

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/departments", departmentRoutes);
app.use("/api/v1/projects", projectRoutes);
app.use("/api/v1/users", userRoutes);

// Development-only routes. Never mounted in production.
if (process.env.NODE_ENV === "development") {
  app.use("/api/v1/dev", devRoutes);
}

// API health check
app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Tech Resource & Allocation Tracker API is running",
    timestamp: new Date().toISOString(),
  });
});

export default app;
