import { z } from 'zod';
import { towerQuerySchema } from './towers.validators.js';

export const listAlertsQuerySchema = z.object({
  level: z.enum(['CRITICAL', 'WARNING', 'INFO']).optional(),
  acknowledged: z.enum(['true', 'false']).optional(),
}).merge(towerQuerySchema);
