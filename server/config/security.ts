import type { Request, Response } from "express";
import { getEnv } from "./env";
import { generateOpaqueToken } from "../utils/crypto";

export const COOKIE_NAMES = {
  ACCESS_TOKEN: "talko_access_token",
  REFRESH_TOKEN: "talko_refresh_token",
  CSRF_TOKEN: "talko_csrf_token",
} as const;

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
  csrfToken: string,
): void {
  const env = getEnv();
  const accessMaxAgeMs = env.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000;
  const refreshMaxAgeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

  res.cookie(COOKIE_NAMES.ACCESS_TOKEN, accessToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    maxAge: accessMaxAgeMs,
  });

  res.cookie(COOKIE_NAMES.REFRESH_TOKEN, refreshToken, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: refreshMaxAgeMs,
  });

  res.cookie(COOKIE_NAMES.CSRF_TOKEN, csrfToken, {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    maxAge: refreshMaxAgeMs,
  });
}

export function clearAuthCookies(res: Response): void {
  const env = getEnv();
  res.clearCookie(COOKIE_NAMES.ACCESS_TOKEN, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
  });
  res.clearCookie(COOKIE_NAMES.REFRESH_TOKEN, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/api/auth",
  });
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing = req.cookies?.[COOKIE_NAMES.CSRF_TOKEN];
  if (typeof existing === "string" && existing.length >= 16) {
    return existing;
  }

  const env = getEnv();
  const csrfToken = generateOpaqueToken(24);
  res.cookie(COOKIE_NAMES.CSRF_TOKEN, csrfToken, {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
  return csrfToken;
}

export function isAllowedOrigin(originHeader: string | undefined, hostHeader?: string): boolean {
  if (!originHeader) return true;
  const env = getEnv();

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  if (env.ALLOWED_ORIGINS.includes(originHeader) || env.ALLOWED_ORIGINS.includes("*")) {
    return true;
  }

  if (hostHeader && parsedOrigin.host === hostHeader) {
    return true;
  }

  return false;
}
