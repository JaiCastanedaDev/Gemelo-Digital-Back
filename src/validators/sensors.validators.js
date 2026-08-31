import { z } from 'zod';

const fechaOpcional = z
  .string()
  .datetime({ message: 'Debe ser una fecha ISO-8601 en UTC' })
  .optional();

export const historyQuerySchema = z.object({
  desde: fechaOpcional,
  hasta: fechaOpcional,
  // `intervalo` se acepta por compatibilidad con el contrato del frontend, pero
  // el MVP devuelve las lecturas sin agregación. Agregarlas es fase 2.
  intervalo: z.string().optional(),
});
