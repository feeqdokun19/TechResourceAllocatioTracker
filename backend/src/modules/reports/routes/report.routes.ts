import { Router } from "express";

import { authenticate } from "../../../middleware/auth.middleware.js";

import {
  getProjectResourceReportController,
  getProjectTaskBottleneckReportController,
  getProjectTaskSummaryReportController,
  listDepartmentUtilisationReportController,
  listEmployeeUtilisationReportController,
} from "../controllers/report.controller.js";

const router = Router();

/**
 * Employee utilisation report.
 *
 * Authentication is required.
 * The report access policy enforces role and department visibility.
 */
router.get(
  "/utilisation/employees",
  authenticate,
  listEmployeeUtilisationReportController,
);

/**
 * Department utilisation report.
 *
 * Authentication is required.
 * The report access policy enforces role and department visibility.
 */
router.get(
  "/utilisation/departments",
  authenticate,
  listDepartmentUtilisationReportController,
);

/**
 * Project task bottleneck report.
 *
 * Authentication is required.
 * The report access service enforces project visibility.
 */
router.get(
  "/tasks/bottlenecks",
  authenticate,
  getProjectTaskBottleneckReportController,
);

/**
 * Project task summary report.
 *
 * Authentication is required.
 * The report access service enforces project visibility.
 */
router.get(
  "/projects/tasks",
  authenticate,
  getProjectTaskSummaryReportController,
);

/**
 * Project resource report.
 *
 * Authentication is required.
 * The report access service enforces project visibility.
 */
router.get(
  "/projects/resources",
  authenticate,
  getProjectResourceReportController,
);

export default router;
