import { maintenanceRepository } from '../repositories/maintenance.repository.js';
import { notFound } from '../utils/errors.js';

export const maintenanceService = {
  list: ({ buildingId, status, scope }) => maintenanceRepository.list({ buildingId, status, scope }),

  create: ({ buildingId, description, dueDate, towerId }) =>
    maintenanceRepository.create({ buildingId, description, dueDate: dueDate ?? null, towerId: towerId ?? null }),

  async complete({ id, userId, buildingId, evidenceUrl }) {
    const tarea = await maintenanceRepository.findById(id);
    if (!tarea || tarea.buildingId !== buildingId || !tarea.isActive) {
      throw notFound('Tarea de mantenimiento no encontrada');
    }
    return maintenanceRepository.complete({ id, userId, evidenceUrl });
  },
};
