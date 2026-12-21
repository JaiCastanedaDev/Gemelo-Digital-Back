-- Garantiza en la base el invariante de deduplicación (spec §7.2): como mucho una
-- alerta sin reconocer por par (deviceId, ruleId). Sin esto, dos ingestas
-- concurrentes del mismo sensor podían pasar ambas el chequeo `findActive` y crear
-- dos alertas activas, rompiendo la dedup justo al escalar a varios workers o
-- gateways.
--
-- Es un índice ÚNICO PARCIAL (solo filas con acknowledged = false): una vez
-- reconocida una alerta, puede abrirse otra para la misma condición. Prisma no
-- expresa índices parciales en schema.prisma, por eso vive aquí como SQL crudo.
-- `prisma migrate deploy` lo aplica sin problema; `prisma migrate dev` puede
-- advertir que no lo "ve" en el schema: es esperado y debe conservarse.

CREATE UNIQUE INDEX "alert_active_unique"
  ON "alerts" ("deviceId", "ruleId")
  WHERE "acknowledged" = false;
