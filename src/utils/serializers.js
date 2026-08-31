import { ROLES } from '../config/constants.js';

/**
 * Convierte una alerta al contrato público (sección 5.2 del spec).
 * `Alert.deviceId` se expone como `sensor_id`, y `alertCode` como `alert_id`.
 * Al RESIDENTE se le omiten los valores numéricos crudos (RF-B02.3).
 */
export function serializeAlert(alert, role = ROLES.ADMIN) {
  const base = {
    alert_id: alert.alertCode,
    building_id: alert.buildingId,
    sensor_id: alert.deviceId,
    level: alert.level,
    category: alert.category,
    message: alert.message,
    timestamp: alert.timestamp.toISOString(),
    acknowledged: alert.acknowledged,
  };

  if (role === ROLES.RESIDENTE) return base;

  return {
    ...base,
    value_triggered: alert.valueTriggered,
    threshold_configured: alert.thresholdConfigured,
    occurrence_count: alert.occurrenceCount,
    acknowledged_by: alert.acknowledgedBy ?? null,
    acknowledged_at: alert.acknowledgedAt ? alert.acknowledgedAt.toISOString() : null,
  };
}
