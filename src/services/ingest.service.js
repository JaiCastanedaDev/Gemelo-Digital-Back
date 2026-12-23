import { readingRepository } from '../repositories/reading.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { rulesService } from './rules.service.js';
import { unprocessable } from '../utils/errors.js';

export const ingestService = {
  async ingest({ device, payloads }) {
    const desalineado = payloads.find((p) => p.sensor_type !== device.sensorType);
    if (desalineado) {
      throw unprocessable(
        `El sensor_type "${desalineado.sensor_type}" no coincide con el registrado para ${device.deviceId} ("${device.sensorType}")`
      );
    }

    const ajeno = payloads.find((p) => p.building_id !== device.buildingId);
    if (ajeno) {
      throw unprocessable(`El building_id "${ajeno.building_id}" no corresponde al conjunto de ${device.deviceId}`);
    }

    const rows = payloads.map((p) => ({
      deviceId: device.deviceId,
      timestamp: new Date(p.timestamp),
      unit: p.unit,
      values: p.values,
      batteryPct: p.battery_pct ?? null,
    }));

    const insertadas = await readingRepository.createManyReturning(rows);

    // Solo cuentan las lecturas que de verdad entraron: un reintento del Gateway
    // (lecturas ya guardadas) no debe volver a disparar reglas ni inflar
    // occurrence_count. Si el lote repite un timestamp, vale la primera aparición,
    // que es la que insertó la base.
    const nuevasTs = new Set(insertadas.map((r) => r.timestamp.getTime()));
    const nuevas = [];
    for (const p of payloads) {
      const ts = new Date(p.timestamp).getTime();
      if (nuevasTs.delete(ts)) nuevas.push(p);
    }
    nuevas.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    if (nuevas.length > 0) {
      // El "último valor conocido" es el de la lectura nueva más reciente (el Gateway
      // puede enviarlas desordenadas), y solo se aplica si avanza en el tiempo.
      const masReciente = nuevas.at(-1);
      await deviceRepository.updateLastKnownIfNewer(device.deviceId, {
        lastValues: masReciente.values,
        lastSeenAt: new Date(masReciente.timestamp),
        lastBatteryPct: masReciente.battery_pct ?? null,
        firmwareVersion: masReciente.firmware_version ?? device.firmwareVersion,
      });
    }

    // Se evalúa cada lectura en secuencia (y en orden cronológico) y no en paralelo:
    // la deduplicación consulta y escribe la misma fila de alerta.
    let alertsGenerated = 0;
    for (const p of nuevas) {
      const { created } = await rulesService.evaluate({ device, payload: p });
      alertsGenerated += created.length;
    }

    return {
      accepted: insertadas.length,
      duplicates: payloads.length - insertadas.length,
      alertsGenerated,
    };
  },
};
