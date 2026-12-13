import {
  AppError,
  BadRequestError,
  ConflictError,
  ServiceUnavailableError,
} from "./errors";

interface PgErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
}

function asPgError(err: unknown): PgErrorLike | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  if (typeof record.code === "string") {
    return record as PgErrorLike;
  }
  if (record.cause && typeof record.cause === "object") {
    const cause = record.cause as Record<string, unknown>;
    if (typeof cause.code === "string") {
      return cause as PgErrorLike;
    }
  }
  return null;
}

export function mapDatabaseError(err: unknown): AppError | null {
  const pgErr = asPgError(err);
  if (!pgErr || !pgErr.code) return null;

  switch (pgErr.code) {
    case "23505": {
      const constraint = pgErr.constraint ?? "";
      if (constraint.includes("username")) {
        return new ConflictError("Username is already taken", "USERNAME_TAKEN");
      }
      if (constraint.includes("dm_key")) {
        return new ConflictError("Private conversation already exists", "DUPLICATE_CONVERSATION");
      }
      if (constraint.includes("idempotency")) {
        return new ConflictError("Duplicate message submission", "DUPLICATE_MESSAGE");
      }
      return new ConflictError("Resource already exists", "UNIQUE_VIOLATION");
    }
    case "23503":
      return new BadRequestError("Referenced resource does not exist", "FOREIGN_KEY_VIOLATION");
    case "23502":
      return new BadRequestError("Missing required field", "NOT_NULL_VIOLATION");
    case "23514":
      return new BadRequestError("Database constraint check failed", "CHECK_VIOLATION");
    case "22P02":
      return new BadRequestError("Invalid input format", "INVALID_INPUT_SYNTAX");
    case "57P01":
    case "57P02":
    case "57P03":
    case "08006":
    case "08001":
      return new ServiceUnavailableError("Database connection unavailable");
    default:
      return null;
  }
}

export function isUniqueViolation(err: unknown, constraintSubstring?: string): boolean {
  const pgErr = asPgError(err);
  if (!pgErr || pgErr.code !== "23505") return false;
  if (!constraintSubstring) return true;
  return (pgErr.constraint ?? "").includes(constraintSubstring);
}
