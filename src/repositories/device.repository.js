import { prisma } from './prismaClient.js';
import { towerWhere } from '../utils/towerScope.js';

export const deviceRepository = {
  findByApiKeyHash: (apiKeyHash) => prisma.device.findUnique({ where: { apiKeyHash } }),

  findByDeviceId: (deviceId) => prisma.device.findUnique({ where: { deviceId } }),

  listByBuilding: (buildingId, scope) =>
    prisma.device.findMany({
      where: { buildingId, isActive: true, ...towerWhere(scope) },
      orderBy: { deviceId: 'asc' },
    }),

  listByCategory: (buildingId, category, scope) =>
    prisma.device.findMany({ where: { buildingId, category, isActive: true, ...towerWhere(scope) } }),

  /**
   * Actualiza el último valor conocido solo si `data.lastSeenAt` es posterior al
   * guardado. La condición va en el WHERE (atómica): un lote viejo reenviado por el
   * Gateway, o una petición concurrente más lenta, nunca hace retroceder el estado.
   */
  updateLastKnownIfNewer: (deviceId, data) =>
    prisma.device.updateMany({
      where: { deviceId, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: data.lastSeenAt } }] },
      data,
    }),
};
