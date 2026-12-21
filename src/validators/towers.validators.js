import { z } from 'zod';

/** `tower`: id de torre o `common`. Se valida contra el conjunto en resolveTowerScope. */
export const towerQuerySchema = z.object({
  tower: z.string().min(1).optional(),
});
