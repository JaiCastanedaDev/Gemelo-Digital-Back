import { prisma } from './prismaClient.js';

export const readingRepository = {
  /** skipDuplicates apoya la restricción única (deviceId, timestamp): el Gateway
   *  que reintenta tras estar offline no genera filas repetidas. Devuelve SOLO las
   *  filas insertadas (INSERT … ON CONFLICT DO NOTHING RETURNING), así quien llama
   *  sabe cuáles eran nuevas aunque otra petición concurrente insertara las demás. */
  createManyReturning: (rows) =>
    prisma.reading.createManyAndReturn({
      data: rows,
      skipDuplicates: true,
      select: { timestamp: true },
    }),

  findRange: ({ deviceId, desde, hasta, limit }) =>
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
