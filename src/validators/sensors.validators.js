import { z } from 'zod';
import { HISTORY_MAX_LIMIT } from '../config/constants.js';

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
  // Tamaño de página: si el rango tiene más lecturas, la respuesta trae has_more y
  // next_desde para pedir la siguiente (nunca se trunca en silencio).
  limit: z.coerce.number().int().min(1).max(HISTORY_MAX_LIMIT).optional(),
});
