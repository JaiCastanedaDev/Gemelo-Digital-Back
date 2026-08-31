import { z } from 'zod';

export const listAlertsQuerySchema = z.object({
  level: z.enum(['CRITICAL', 'WARNING', 'INFO']).optional(),
  acknowledged: z.enum(['true', 'false']).optional(),
});
