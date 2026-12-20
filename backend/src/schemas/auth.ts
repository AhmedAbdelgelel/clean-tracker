import { z } from 'zod';

export const registerBody = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  password: z.string().min(8).max(72),
});

export const loginBody = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(72),
});

export const forgotPasswordBody = z.object({ email: z.email().max(254) });

export const resetPasswordBody = z.object({
  access_token: z.string().trim().min(10).max(4096),
  password: z.string().min(8).max(72),
});

export const pushTokenBody = z.object({ token: z.string().trim().min(1).max(300) });
