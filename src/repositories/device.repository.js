import { prisma } from './prismaClient.js';

export const deviceRepository = {
  findByApiKeyHash: (apiKeyHash) => prisma.device.findUnique({ where: { apiKeyHash } }),

  findByDeviceId: (deviceId) => prisma.device.findUnique({ where: { deviceId } }),

  listByBuilding: (buildingId) =>
    prisma.device.findMany({
      where: { buildingId, isActive: true },
      orderBy: { deviceId: 'asc' },
    }),

  listByCategory: (buildingId, category) =>
    prisma.device.findMany({ where: { buildingId, category, isActive: true } }),

  updateLastKnown: (deviceId, data) => prisma.device.update({ where: { deviceId }, data }),
};
