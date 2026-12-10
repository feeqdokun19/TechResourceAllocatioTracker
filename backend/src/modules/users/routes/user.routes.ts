import { Router } from "express";

import { authenticate } from "../../../middleware/auth.middleware.js";
import { authorize } from "../../../middleware/authorize.js";

import { UserRole } from "../models/user.model.js";

import { createAdministrativeUserController } from "../controllers/administrative-user.controller.js";

import {
  suspendAccountController,
  disableAccountController,
  restoreAccountController,
} from "../controllers/account-lifecycle.controller.js";

import {
  getResourceProfileController,
  updateResourceProfileController,
} from "../controllers/resource-profile.controller.js";

import { activateAdministrativeAccountController } from "../controllers/account-activation.controller.js";

import { listStaffDirectoryController } from "../controllers/staff-directory.controller.js";
import { resetUserPasswordController } from "../controllers/password-reset.controller.js";
import { listManagedAccountsController } from "../controllers/account-directory.controller.js";

const router = Router();

/**
 * Staff directory.
 *
 * Authentication is required.
 * The service policy enforces role and department visibility.
 */
router.get("/directory", authenticate, listStaffDirectoryController);

/**
 * Administrative account directory.
 *
 * Only SUPER_ADMIN and ADMIN can retrieve managed accounts.
 * This is separate from the staff directory and includes all account statuses.
 */
router.get(
  "/accounts",
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  listManagedAccountsController,
);

/**
 * Administrative user routes
 *
 * Only SUPER_ADMIN and ADMIN can create accounts.
 * The service enforces the specific roles each creator
 * is permitted to create.
 */

router.post(
  "/",
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  createAdministrativeUserController,
);

// Reset another user's password. The service enforces additional role restrictions.
router.post(
  "/:userId/reset-password",
  authenticate,
  authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  resetUserPasswordController,
);

router.patch(
  "/:userId/activate",
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  activateAdministrativeAccountController,
);

/**
 * Professional resource profile routes.
 *
 * Authentication is required.
 * The resource profile policy enforces role-based
 * and department-based access within the service layer.
 */

// Retrieve a professional profile.
router.get("/:userId/profile", authenticate, getResourceProfileController);

// Create or update a professional profile.
router.patch("/:userId/profile", authenticate, updateResourceProfileController);

/**
 * Account lifecycle management routes.
 *
 * Only SUPER_ADMIN can suspend, disable, or restore accounts.
 * The service enforces valid account-status transitions,
 * prevents self-management, and records audit events.
 */

router.patch(
  "/:userId/suspend",
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  suspendAccountController,
);

router.patch(
  "/:userId/disable",
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  disableAccountController,
);

router.patch(
  "/:userId/restore",
  authenticate,
  authorize(UserRole.SUPER_ADMIN),
  restoreAccountController,
);

export default router;
