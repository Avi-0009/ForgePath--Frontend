import { z } from "zod";

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Username or email is required.").max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Password is required.").max(128, "Password cannot exceed 128 characters."),
});

export const signupSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required.").max(100, "Full name cannot exceed 100 characters."),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, "Username must use 3-20 lowercase letters, numbers, or underscores."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254, "Email is too long."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128, "Password cannot exceed 128 characters."),
});

export const resetEmailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254, "Email is too long.");

export const resetPasswordSchema = z.object({
  otp: z.string().regex(/^[0-9]{6}$/, "Enter the 6-digit code."),
  newPassword: z.string().min(8, "Password must be at least 8 characters.").max(128, "Password cannot exceed 128 characters."),
});
