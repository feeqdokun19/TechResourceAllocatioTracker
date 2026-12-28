
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

import { AuthError } from '../errors/auth.error.js';

import { loginSchema } from '../validators/auth.validator.js';
import { changePasswordSchema } from '../validators/auth.validator.js';

import { loginUser } from '../services/auth.service.js';
import { rotateRefreshToken } from '../services/refresh-token.service.js';
import { logoutUser } from '../services/logout.service.js';
import { changeUserPassword } from '../services/password-change.service.js';

import { verifyRefreshToken } from '../services/token.service.js';

import {
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../validators/auth.validator.js';

import {
  requestPasswordReset,
  resetUserPassword,
} from '../services/password-recovery.service.js';

const REFRESH_COOKIE_NAME = 'trat_refresh_token';

const isProduction = process.env.NODE_ENV === 'production';

const refreshCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict' as const,
  path: '/api/v1/auth',
};

function setRefreshCookie(res: Response, token: string): void {
  const payload = verifyRefreshToken(token);

  if (!payload.exp) {
    throw new Error('Refresh token expiration could not be determined');
  }

  const maxAge = payload.exp * 1000 - Date.now();

  if (maxAge <= 0) {
    throw new Error('Cannot set an expired refresh token cookie');
  }

  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...refreshCookieOptions,
    maxAge,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
}

function getRefreshToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];

  if (typeof cookieToken === 'string') {
    return cookieToken;
  }

  return undefined;
}

export async function loginController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid login details',
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await loginUser(validation.data);

    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Unable to complete login',
    });
  }
}

export async function refreshController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const refreshToken = getRefreshToken(req);

    if (!refreshToken) {
      clearRefreshCookie(res);

      res.status(401).json({
        success: false,
        message: 'Refresh token is required',
        code: 'INVALID_TOKEN',
      });
      return;
    }

    const result = await rotateRefreshToken(refreshToken);

    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      clearRefreshCookie(res);

      res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
      return;
    }

    // Preserve the cookie so the client can retry after a server failure.
    res.status(500).json({
      success: false,
      message: 'Unable to refresh session. Please try again later.',
    });
  }
}

export async function logoutController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const refreshToken = getRefreshToken(req);

    if (refreshToken) {
      await logoutUser(refreshToken);
    }

    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      message: 'Logout successful',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      // An invalid or expired token cannot be used as an active session.
      clearRefreshCookie(res);

      res.status(200).json({
        success: true,
        message: 'Logout completed',
      });
      return;
    }

    // Do not clear the cookie when revocation fails due to a server error.
    res.status(500).json({
      success: false,
      message: 'Unable to complete logout. Please try again.',
    });
  }
}


export async function changePasswordController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const authenticatedRequest = req as AuthenticatedRequest;
    const authenticatedUser = authenticatedRequest.user;

    if (!authenticatedUser) {
      res.status(401).json({
        success: false,
        message: 'Authentication is required.',
        code: 'INVALID_TOKEN',
      });
      return;
    }

    const validation = changePasswordSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid password-change details.',
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    await changeUserPassword({
      userId: authenticatedUser.id,
      input: validation.data,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      message: 'Password changed successfully. Please sign in again.',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Unable to change password. Please try again later.',
    });
  }
}

export async function forgotPasswordController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validation = forgotPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const message = await requestPasswordReset({
      input: validation.data,
    });

    res.status(200).json({
      success: true,
      message,
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Unable to process your request. Please try again later.',
    });
  }
}

export async function resetPasswordController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validation = resetPasswordSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid password reset details.',
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    await resetUserPassword({
      input: validation.data,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.status(200).json({
      success: true,
      message: 'Password reset successfully. Please sign in with your new password.',
    });
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
        code: error.code,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: 'Unable to reset password. Please try again later.',
    });
  }
}
