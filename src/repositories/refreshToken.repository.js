import { prisma } from './prismaClient.js';

export const refreshTokenRepository = {
  create: ({ userId, tokenHash, familyId, expiresAt }) =>
    prisma.refreshToken.create({ data: { userId, tokenHash, familyId, expiresAt } }),

  findByHash: (tokenHash) => prisma.refreshToken.findUnique({ where: { tokenHash } }),

  revoke: (id) => prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } }),

  revokeFamily: (familyId) =>
    prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
};
