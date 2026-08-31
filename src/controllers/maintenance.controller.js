import { maintenanceService } from '../services/maintenance.service.js';
import { listTasksQuerySchema, createTaskSchema } from '../validators/maintenance.validators.js';
import { serializeTask } from '../utils/serializers.js';

export const maintenanceController = {
  async list(req, res) {
    const { status } = listTasksQuerySchema.parse(req.query);
    const tareas = await maintenanceService.list({ buildingId: req.user.buildingId, status });
    const data = tareas.map(serializeTask);
    res.json({ count: data.length, data });
  },

  async create(req, res) {
    const { description, due_date: dueDate } = createTaskSchema.parse(req.body);
    const tarea = await maintenanceService.create({
      buildingId: req.user.buildingId,
      description,
      dueDate: dueDate ? new Date(dueDate) : null,
    });

    req.audit = { action: 'maintenance.create', entityType: 'MaintenanceTask', entityId: tarea.id };
    res.status(201).json(serializeTask(tarea));
  },

  async complete(req, res) {
    const tarea = await maintenanceService.complete({
      id: req.params.id,
      userId: req.user.id,
      buildingId: req.user.buildingId,
      evidenceUrl: req.file ? `/api/v1/uploads/${req.file.filename}` : undefined,
    });

    req.audit = {
      action: 'maintenance.complete',
      entityType: 'MaintenanceTask',
      entityId: tarea.id,
      context: { conEvidencia: Boolean(req.file) },
    };

    res.json(serializeTask(tarea));
  },
};
