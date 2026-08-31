import { prisma } from './prismaClient.js';

export const userRepository = {
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),

  findById: (id) => prisma.user.findUnique({ where: { id } }),

  registerLoginAttempt: ({ email, ip, success }) =>
    prisma.loginAttempt.create({ data: { email, ip, success } }),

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
