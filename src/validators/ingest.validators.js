import { z } from 'zod';
import { INGEST_MAX_BATCH, INGEST_FUTURE_SKEW_MS, INGEST_MAX_AGE_MS } from '../config/constants.js';

export const readingSchema = z.object({
  device_id: z.string().min(1),
  building_id: z.string().min(1),
  // .datetime() sin opciones exige sufijo Z: fuerza UTC, tal como pide RF-B01.3.
  timestamp: z.string().datetime({ message: 'timestamp debe ser ISO-8601 en UTC (sufijo Z)' }),
  sensor_type: z.string().min(1),
  unit: z.string().min(1),
  values: z.record(z.string(), z.number()).refine((v) => Object.keys(v).length > 0, {
    message: 'values no puede estar vacío',
  }),
  battery_pct: z.number().int().min(0).max(100).optional(),
  firmware_version: z.string().optional(),
}).superRefine((data, ctx) => {
  const ts = new Date(data.timestamp).getTime();
  const ahora = Date.now();

  if (ts > ahora + INGEST_FUTURE_SKEW_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['timestamp'],
      message: 'El timestamp está demasiado en el futuro (máx. 5 minutos de desfase de reloj)',
    });
  }

  // Se aceptan lecturas viejas hasta 7 días: es el contrato del buffer offline
  // del Gateway. Más allá se rechazan por considerarse no reconciliables.
  if (ts < ahora - INGEST_MAX_AGE_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['timestamp'],
      message: 'El timestamp tiene más de 7 días de antigüedad',
    });
  }
});

export const ingestPayloadSchema = z.union([
  readingSchema,
  z.array(readingSchema).min(1).max(INGEST_MAX_BATCH, {
    message: `Un lote no puede superar ${INGEST_MAX_BATCH} lecturas`,
  }),
]);
