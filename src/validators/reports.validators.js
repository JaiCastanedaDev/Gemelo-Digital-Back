import { z } from 'zod';

export const reportQuerySchema = z.object({
  desde: z.string().datetime({ message: 'desde debe ser ISO-8601 UTC' }).optional(),
  hasta: z.string().datetime({ message: 'hasta debe ser ISO-8601 UTC' }).optional(),
});
