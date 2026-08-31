import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

// Única instancia en todo el proceso. Ningún otro módulo debe hacer `new PrismaClient()`.
export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});
