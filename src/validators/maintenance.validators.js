import { z } from 'zod';

export const listTasksQuerySchema = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).optional(),
});

export const createTaskSchema = z.object({
  description: z.string().min(3, 'La descripción es obligatoria'),
  due_date: z.string().datetime().optional(),
});
