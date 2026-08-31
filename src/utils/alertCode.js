/**
 * Genera alertCode con formato alrt-YYYYMMDD-NNNNN.
 * El upsert atómico sobre la clave primaria `day` garantiza correlatividad bajo
 * concurrencia; cada día estrena fila, así que el reinicio diario es automático
 * y no requiere ningún job de mantenimiento.
 * Debe ejecutarse dentro de la misma transacción que crea la alerta.
 */
export async function generateAlertCode(tx, date = new Date()) {
  const dia = date.toISOString().slice(0, 10); // YYYY-MM-DD

  const filas = await tx.$queryRaw`
    INSERT INTO alert_counters (day, counter)
    VALUES (${dia}::date, 1)
    ON CONFLICT (day) DO UPDATE SET counter = alert_counters.counter + 1
    RETURNING counter
  `;

  const contador = Number(filas[0].counter);
  return `alrt-${dia.replaceAll('-', '')}-${String(contador).padStart(5, '0')}`;
}
