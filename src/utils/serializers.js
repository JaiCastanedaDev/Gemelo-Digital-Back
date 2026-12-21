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
    tower_id: alert.towerId ?? null,
    floor_id: alert.floorId ?? null,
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

export function serializeDevice(device, status) {
  return {
    sensor_id: device.deviceId,
    name: device.name,
    building_id: device.buildingId,
    tower_id: device.towerId ?? null,
    floor_id: device.floorId ?? null,
    sensor_type: device.sensorType,
    category: device.category,
    zone: device.zone,
    unit: device.unit,
    status,
    last_values: device.lastValues,
    last_battery_pct: device.lastBatteryPct,
    firmware_version: device.firmwareVersion,
    last_seen_at: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
  };
}

export function serializeReading(reading) {
  return {
    timestamp: reading.timestamp.toISOString(),
    unit: reading.unit,
    values: reading.values,
    battery_pct: reading.batteryPct,
  };
}

export function serializeTask(task) {
  return {
    id: task.id,
    building_id: task.buildingId,
    tower_id: task.towerId ?? null,
    description: task.description,
    status: task.status,
    due_date: task.dueDate ? task.dueDate.toISOString() : null,
    completed_at: task.completedAt ? task.completedAt.toISOString() : null,
    completed_by: task.completedBy ?? null,
    evidence_url: task.evidenceUrl ?? null,
  };
}
