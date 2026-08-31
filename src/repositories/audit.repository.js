import { prisma } from './prismaClient.js';

export const auditRepository = {
  record: (entry) => prisma.auditLog.create({ data: entry }),

  list: ({ limit = 100 } = {}) =>
    prisma.auditLog.findMany({ orderBy: { timestamp: 'desc' }, take: limit }),
};
