import { z } from "zod";
import { loginInputSchema, registerInputSchema, strongPasswordSchema } from "@shared/types";

export const registerBodySchema = registerInputSchema;
export const loginBodySchema = loginInputSchema;

export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: strongPasswordSchema,
});

export const deleteAccountBodySchema = z.object({
  password: z.string().min(1, "Password is required").max(128),
  confirmation: z.literal("DELETE", {
    errorMap: () => ({ message: "Type DELETE to confirm account deletion" }),
  }),
});

export const sessionIdParamSchema = z.object({
  sessionId: z.string().uuid("Invalid session ID"),
});
