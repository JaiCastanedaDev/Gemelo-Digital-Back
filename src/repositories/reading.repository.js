import { prisma } from './prismaClient.js';

export const readingRepository = {
  /** skipDuplicates apoya la restricción única (deviceId, timestamp): el Gateway
   *  que reintenta tras estar offline no genera filas repetidas. */
  createMany: (rows) => prisma.reading.createMany({ data: rows, skipDuplicates: true }),

  findRange: ({ deviceId, desde, hasta, limit = 1000 }) =>
    prisma.reading.findMany({
      where: {
        deviceId,
        timestamp: {
          ...(desde ? { gte: desde } : {}),
          ...(hasta ? { lte: hasta } : {}),
        },
      },
      orderBy: { timestamp: 'asc' },
      take: limit,
      // id es BigInt y no serializa a JSON; nunca sale del repositorio.
      select: { deviceId: true, timestamp: true, unit: true, values: true, batteryPct: true },
    }),

  sumMetricInRange: ({ deviceIds, metric, desde, hasta }) =>
    prisma.$queryRaw`
      SELECT "deviceId", SUM((values ->> ${metric})::numeric) AS total
      FROM readings
      WHERE "deviceId" = ANY(${deviceIds})
        AND timestamp >= ${desde}
        AND timestamp < ${hasta}
      GROUP BY "deviceId"
    `,
};
