
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';

import User, {
  AccountStatus,
  EmploymentStatus,
  UserRole,
  ManagerScope,
} from '../modules/users/models/user.model.js';

import { verifyAccessToken } from '../modules/auth/services/token.service.js';
import { AuthError } from '../modules/auth/errors/auth.error.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: UserRole;
    departmentId: string | null;
    managerScope?: ManagerScope;
    tokenVersion: number;
    mustChangePassword: boolean;
  };
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthError(
        'INVALID_TOKEN',
        'Authentication is required.',
        401,
      );
    }

    const accessToken = authHeader.slice(7).trim();

    if (!accessToken) {
      throw new AuthError(
        'INVALID_TOKEN',
        'Authentication token is missing.',
        401,
      );
    }

    const payload = verifyAccessToken(accessToken);

    if (!mongoose.isValidObjectId(payload.sub)) {
      throw new AuthError(
        'INVALID_TOKEN',
        'Invalid authentication token.',
        401,
      );
    }

    const user = await User.findById(payload.sub)
      .select(
        'firstName lastName email role departmentId managerScope accountStatus employmentStatus tokenVersion mustChangePassword',
      )
      .lean();

    if (!user) {
      throw new AuthError(
        'INVALID_TOKEN',
        'User account could not be found.',
        401,
      );
    }

    // Preserve compatibility with accounts created before these fields existed.
    const currentTokenVersion = user.tokenVersion ?? 0;
    const mustChangePassword = user.mustChangePassword ?? false;

    if (
      user.accountStatus !== AccountStatus.ACTIVE ||
      user.employmentStatus !== EmploymentStatus.ACTIVE
    ) {
      throw new AuthError(
        'ACCOUNT_INACTIVE',
        'Your account is not active or your employment status does not permit access.',
        403,
      );
    }

    if (payload.tokenVersion !== currentTokenVersion) {
      throw new AuthError(
        'INVALID_TOKEN',
        'Your authentication session is no longer valid. Please sign in again.',
        401,
      );
    }

    const isPasswordChangeRoute =
      req.path === '/me' || req.path === '/change-password';

    if (mustChangePassword && !isPasswordChangeRoute) {
      throw new AuthError(
        'PASSWORD_CHANGE_REQUIRED',
        'You must change your temporary password before continuing.',
        403,
      );
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      departmentId: user.departmentId?.toString() ?? null,
      managerScope: user.managerScope,
      tokenVersion: currentTokenVersion,
      mustChangePassword,
    };

    next();
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
      return;
    }

    console.error('Authentication middleware error:', error);

    res.status(500).json({
      success: false,
      message: 'An unexpected authentication error occurred.',
    });
  }
}
