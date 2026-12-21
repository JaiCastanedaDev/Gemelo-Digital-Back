import { prisma } from './prismaClient.js';
import { towerWhere } from '../utils/towerScope.js';

export const maintenanceRepository = {
  list: ({ buildingId, status, scope }) =>
    prisma.maintenanceTask.findMany({
      where: { buildingId, isActive: true, ...towerWhere(scope), ...(status ? { status } : {}) },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    }),

  create: (data) => prisma.maintenanceTask.create({ data }),

  findById: (id) => prisma.maintenanceTask.findUnique({ where: { id } }),

  complete: ({ id, userId, evidenceUrl }) =>
    prisma.maintenanceTask.update({
      where: { id },
      data: {
        status: 'DONE',
        completedAt: new Date(),
        completedBy: userId,
        ...(evidenceUrl ? { evidenceUrl } : {}),
      },
    }),
};
