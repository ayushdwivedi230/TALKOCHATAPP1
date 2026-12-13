import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { ValidationError } from "../utils/errors";

function formatZodIssues(issues: { path: (string | number)[]; message: string }[]) {
  return issues.map((issue) => ({
    field: issue.path.join(".") || "root",
    message: issue.message,
  }));
}

export function validateBody<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = formatZodIssues(result.error.issues);
      next(new ValidationError(details[0]?.message ?? "Invalid request body", details));
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const details = formatZodIssues(result.error.issues);
      next(new ValidationError(details[0]?.message ?? "Invalid query parameters", details));
      return;
    }
    req.query = result.data;
    next();
  };
}

export function validateParams<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      const details = formatZodIssues(result.error.issues);
      next(new ValidationError(details[0]?.message ?? "Invalid path parameters", details));
      return;
    }
    req.params = result.data;
    next();
  };
}
