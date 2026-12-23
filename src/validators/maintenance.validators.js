import { z } from 'zod';
import { towerQuerySchema } from './towers.validators.js';

export const listTasksQuerySchema = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).optional(),
}).merge(towerQuerySchema);

export const createTaskSchema = z.object({
  description: z.string().min(3, 'La descripción es obligatoria').max(500, 'La descripción admite hasta 500 caracteres'),
  due_date: z.string().datetime().optional(),
  // null o ausente = tarea del conjunto. 'common' no es una torre: se rechaza en el controlador.
  tower_id: z.string().min(1).nullable().optional(),
});
