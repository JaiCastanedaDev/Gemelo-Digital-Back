import { prisma } from './prismaClient.js';

export const userRepository = {
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),

  findById: (id) => prisma.user.findUnique({ where: { id } }),

  registerLoginAttempt: ({ email, ip, success }) =>
    prisma.loginAttempt.create({ data: { email, ip, success } }),

  /** Instantes de los últimos intentos de un email, del más antiguo al más reciente. */
  recentLoginAttempts: async (email, take) => {
    const filas = await prisma.loginAttempt.findMany({
      where: { email },
      orderBy: { timestamp: 'desc' },
      take,
      select: { timestamp: true, success: true },
    });
    return filas.reverse();
  },

  incrementFailedAttempts: (userId) =>
    prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
    }),

  lockUntil: (userId, lockedUntil) =>
    prisma.user.update({ where: { id: userId }, data: { lockedUntil } }),

  resetFailedAttempts: (userId) =>
    prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    }),
};
