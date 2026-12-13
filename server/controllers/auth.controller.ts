import type { Request, Response } from "express";
import {
  COOKIE_NAMES,
  clearAuthCookies,
  ensureCsrfCookie,
  setAuthCookies,
} from "../config/security";
import { authService } from "../services/auth.service";
import { usersService } from "../services/users.service";
import { sendSuccess } from "../utils/api-response";
import { UnauthorizedError } from "../utils/errors";
import { verifyAccessToken } from "../utils/crypto";
import { sessionsRepository } from "../repositories/sessions.repository";

function getClientMeta(req: Request) {
  return {
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 512) : null,
    ipAddress: req.ip ? req.ip.slice(0, 64) : null,
  };
}

export const authController = {
  getCsrf(req: Request, res: Response): void {
    const csrfToken = ensureCsrfCookie(req, res);
    sendSuccess(res, { csrfToken });
  },

  async session(req: Request, res: Response): Promise<void> {
    const csrfToken = ensureCsrfCookie(req, res);
    const accessToken = req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN];
    const hasRefresh = typeof req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN] === "string";

    if (typeof accessToken === "string" && accessToken) {
      try {
        const claims = verifyAccessToken(accessToken);
        const active = await sessionsRepository.findActiveById(claims.sid);
        if (active && active.userId === claims.sub) {
          const user = await usersService.getMe(claims.sub);
          sendSuccess(res, { user, csrfToken, canRefresh: false });
          return;
        }
      } catch {
        // Fall through to silent unauthenticated / refresh hint
      }
    }

    sendSuccess(res, { user: null, csrfToken, canRefresh: hasRefresh });
  },

  async register(req: Request, res: Response): Promise<void> {
    const result = await authService.register(req.body, getClientMeta(req));
    const csrfToken = ensureCsrfCookie(req, res);
    setAuthCookies(res, result.accessToken, result.refreshToken, csrfToken);
    sendSuccess(res, { user: result.user }, 201);
  },

  async login(req: Request, res: Response): Promise<void> {
    const result = await authService.login(req.body, getClientMeta(req));
    const csrfToken = ensureCsrfCookie(req, res);
    setAuthCookies(res, result.accessToken, result.refreshToken, csrfToken);
    sendSuccess(res, { user: result.user }, 200);
  },

  async refresh(req: Request, res: Response): Promise<void> {
    const rawRefreshToken = req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN];
    if (typeof rawRefreshToken !== "string" || !rawRefreshToken) {
      clearAuthCookies(res);
      throw new UnauthorizedError("Refresh token missing", "INVALID_REFRESH_TOKEN");
    }

    try {
      const result = await authService.refresh(rawRefreshToken, getClientMeta(req));
      const csrfToken = ensureCsrfCookie(req, res);
      setAuthCookies(res, result.accessToken, result.refreshToken, csrfToken);
      sendSuccess(res, { user: result.user }, 200);
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  },

  async logout(req: Request, res: Response): Promise<void> {
    const accessToken = req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN];
    const refreshToken = req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN];

    let revoked = false;
    if (typeof accessToken === "string" && accessToken) {
      try {
        const claims = verifyAccessToken(accessToken);
        await authService.logout(claims.sid);
        revoked = true;
      } catch {
        // Fallback to refresh token revocation if access token expired
      }
    }

    if (!revoked && typeof refreshToken === "string" && refreshToken) {
      await authService.logoutByRefreshToken(refreshToken);
    }

    clearAuthCookies(res);
    sendSuccess(res, { loggedOut: true }, 200);
  },

  async logoutAll(req: Request, res: Response): Promise<void> {
    await authService.logoutAll(req.auth!.userId);
    clearAuthCookies(res);
    sendSuccess(res, { loggedOutAll: true }, 200);
  },

  async me(req: Request, res: Response): Promise<void> {
    const user = await usersService.getMe(req.auth!.userId);
    const csrfToken = ensureCsrfCookie(req, res);
    sendSuccess(res, { user, csrfToken }, 200);
  },

  async listSessions(req: Request, res: Response): Promise<void> {
    const sessions = await authService.listSessions(req.auth!.userId, req.auth!.sessionId);
    sendSuccess(res, { sessions }, 200);
  },

  async revokeSession(req: Request, res: Response): Promise<void> {
    await authService.revokeSession(req.auth!.userId, req.params.sessionId);
    if (req.params.sessionId === req.auth!.sessionId) {
      clearAuthCookies(res);
    }
    sendSuccess(res, { revoked: true }, 200);
  },

  async changePassword(req: Request, res: Response): Promise<void> {
    await authService.changePassword(
      req.auth!.userId,
      req.body.currentPassword,
      req.body.newPassword,
    );
    clearAuthCookies(res);
    sendSuccess(res, { passwordChanged: true }, 200);
  },

  async deleteAccount(req: Request, res: Response): Promise<void> {
    await authService.deleteAccount(req.auth!.userId, req.body.password);
    clearAuthCookies(res);
    sendSuccess(res, { deleted: true }, 200);
  },
};
