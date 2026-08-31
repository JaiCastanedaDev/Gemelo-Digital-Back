import { prisma } from './prismaClient.js';

export const maintenanceRepository = {
  list: ({ buildingId, status }) =>
    prisma.maintenanceTask.findMany({
      where: { buildingId, isActive: true, ...(status ? { status } : {}) },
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
