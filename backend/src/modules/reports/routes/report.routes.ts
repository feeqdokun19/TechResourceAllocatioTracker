import { Router } from "express";

import { authenticate } from "../../../middleware/auth.middleware.js";

import {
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

export default router;
