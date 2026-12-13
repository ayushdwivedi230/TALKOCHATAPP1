import type { NextFunction, Request, Response } from "express";
import { COOKIE_NAMES } from "../config/security";
import { verifyAccessToken } from "../utils/crypto";
import { UnauthorizedError } from "../utils/errors";
import { asyncHandler } from "../utils/async-handler";
import { sessionsRepository } from "../repositories/sessions.repository";

export interface AuthContext {
  userId: number;
  sessionId: string;
  username: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId?: string;
    }
  }
}

export const requireAuth = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN];
    if (typeof token !== "string" || !token) {
      throw new UnauthorizedError("Authentication required", "UNAUTHORIZED");
    }

    const claims = verifyAccessToken(token);
    const activeSession = await sessionsRepository.findActiveById(claims.sid);
    if (!activeSession || activeSession.userId !== claims.sub) {
      throw new UnauthorizedError("Session has expired or been revoked", "SESSION_REVOKED");
    }

    req.auth = {
      userId: claims.sub,
      sessionId: claims.sid,
      username: claims.username,
    };

    next();
  },
);
