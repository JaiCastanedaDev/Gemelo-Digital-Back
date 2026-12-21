import { prisma } from './prismaClient.js';

export const towerRepository = {
  listByBuilding: (buildingId) =>
    prisma.tower.findMany({
      where: { buildingId },
      orderBy: { order: 'asc' },
      include: { floors: { orderBy: { order: 'asc' } } },
    }),

  findInBuilding: (id, buildingId) => prisma.tower.findFirst({ where: { id, buildingId } }),
};
