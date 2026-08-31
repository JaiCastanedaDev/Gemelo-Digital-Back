import { prisma } from './prismaClient.js';
import { generateAlertCode } from '../utils/alertCode.js';

export const alertRepository = {
  findActive: ({ deviceId, ruleId }) =>
    prisma.alert.findFirst({ where: { deviceId, ruleId, acknowledged: false } }),

  // El frontend solo conoce el código público; el UUID interno nunca sale de la base.
  findByCode: (alertCode) => prisma.alert.findUnique({ where: { alertCode } }),

  /** Crea la alerta y su código correlativo en una sola transacción. */
  create: (data) =>
    prisma.$transaction(async (tx) => {
      const alertCode = await generateAlertCode(tx, data.timestamp);
      return tx.alert.create({ data: { ...data, alertCode } });
    }),

  bumpOccurrence: ({ id, valueTriggered, lastOccurrenceAt }) =>
    prisma.alert.update({
      where: { id },
      data: { occurrenceCount: { increment: 1 }, valueTriggered, lastOccurrenceAt },
    }),

  list: ({ buildingId, level, acknowledged }) =>
    prisma.alert.findMany({
      where: {
        buildingId,
        ...(level ? { level } : {}),
        ...(acknowledged === undefined ? {} : { acknowledged }),
      },
      orderBy: { timestamp: 'desc' },
      take: 500,
    }),

  countActiveByLevel: ({ buildingId, category }) =>
    prisma.alert.groupBy({
      by: ['level'],
      where: { buildingId, acknowledged: false, ...(category ? { category } : {}) },
      _count: { _all: true },
    }),

  listActive: ({ buildingId, category }) =>
    prisma.alert.findMany({
      where: { buildingId, acknowledged: false, ...(category ? { category } : {}) },
      orderBy: { timestamp: 'desc' },
    }),

  findById: (id) => prisma.alert.findUnique({ where: { id } }),

  acknowledge: (id, userId) =>
    prisma.alert.update({
      where: { id },
      data: { acknowledged: true, acknowledgedBy: userId, acknowledgedAt: new Date() },
    }),

  listInRange: ({ buildingId, category, desde, hasta }) =>
    prisma.alert.findMany({
      where: {
        buildingId,
        ...(category ? { category } : {}),
        timestamp: { gte: desde, lte: hasta },
      },
      orderBy: { timestamp: 'asc' },
    }),
};
