import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/auth.middleware.js";

import { listManagedAccountsSchema } from "../validators/account-directory.validator.js";
import { listManagedAccounts } from "../services/account-directory.service.js";

export const listManagedAccountsController = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication is required.",
      });
      return;
    }

    const validation = listManagedAccountsSchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid account directory query parameters.",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
      return;
    }

    const result = await listManagedAccounts(validation.data);

    res.status(200).json({
      success: true,
      message: "Account directory retrieved successfully.",
      data: result,
    });
  } catch (error: unknown) {
    console.error("List managed accounts controller error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve account directory.",
    });
  }
};
