import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'El password es obligatorio'),
});

export const refreshSchema = z.object({
  refresh_token: z.string().min(1, 'El refresh token es obligatorio'),
});
