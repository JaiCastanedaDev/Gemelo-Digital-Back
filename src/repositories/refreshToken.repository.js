import { prisma } from './prismaClient.js';

export const refreshTokenRepository = {
  create: ({ userId, tokenHash, familyId, expiresAt }) =>
    prisma.refreshToken.create({ data: { userId, tokenHash, familyId, expiresAt } }),

  findByHash: (tokenHash) => prisma.refreshToken.findUnique({ where: { tokenHash } }),

  revoke: (id) => prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } }),

  /** Revoca solo si sigue activo (atómico). false = otra petición lo revocó primero. */
  revokeIfActive: async (id) => {
    const { count } = await prisma.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count === 1;
  },

  /** ¿Queda algún token vigente en la familia? (tras una rotación, el sucesor). */
  hasActiveInFamily: async (familyId) =>
    (await prisma.refreshToken.count({
      where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } },
    })) > 0,

  revokeFamily: (familyId) =>
    prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
};
