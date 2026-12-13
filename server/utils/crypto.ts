import crypto from "crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { getEnv } from "../config/env";
import { UnauthorizedError } from "./errors";

export interface AccessTokenClaims {
  sub: number;
  sid: string;
  username: string;
  type: "access";
}

export async function hashPassword(plainPassword: string): Promise<string> {
  const { BCRYPT_SALT_ROUNDS } = getEnv();
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(plainPassword: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, hash);
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function generateUuid(): string {
  return crypto.randomUUID();
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signAccessToken(userId: number, sessionId: string, username: string): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: userId,
      sid: sessionId,
      username,
      type: "access",
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: `${env.ACCESS_TOKEN_TTL_MINUTES}m`,
      algorithm: "HS256",
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ["HS256"],
    }) as unknown as Partial<AccessTokenClaims>;

    if (
      typeof decoded.sub !== "number" ||
      typeof decoded.sid !== "string" ||
      typeof decoded.username !== "string" ||
      decoded.type !== "access"
    ) {
      throw new UnauthorizedError("Invalid access token claims", "INVALID_TOKEN");
    }

    return {
      sub: decoded.sub,
      sid: decoded.sid,
      username: decoded.username,
      type: "access",
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError("Invalid or expired access token", "INVALID_TOKEN");
  }
}
