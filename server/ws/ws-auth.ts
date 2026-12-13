import type { IncomingMessage } from "http";
import { COOKIE_NAMES, isAllowedOrigin } from "../config/security";
import { verifyAccessToken } from "../utils/crypto";
import { sessionsRepository } from "../repositories/sessions.repository";
import { usersRepository } from "../repositories/users.repository";
import type { PublicUser } from "@shared/types";

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export interface WsAuthResult {
  user: PublicUser;
  sessionId: string;
}

export async function authenticateWsUpgrade(req: IncomingMessage): Promise<WsAuthResult> {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!isAllowedOrigin(origin, host)) {
    throw new Error("Origin not allowed");
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const accessToken = cookies[COOKIE_NAMES.ACCESS_TOKEN];
  if (!accessToken) {
    throw new Error("Authentication cookie missing");
  }

  const claims = verifyAccessToken(accessToken);
  const session = await sessionsRepository.findActiveById(claims.sid);
  if (!session || session.userId !== claims.sub) {
    throw new Error("Session expired or revoked");
  }

  const user = await usersRepository.findPublicById(claims.sub);
  if (!user || !user.isActive) {
    throw new Error("User unavailable");
  }

  return { user, sessionId: claims.sid };
}
