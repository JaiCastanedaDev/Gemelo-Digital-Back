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

    const rows = payloads.map((p) => ({
      deviceId: device.deviceId,
      timestamp: new Date(p.timestamp),
      unit: p.unit,
      values: p.values,
      batteryPct: p.battery_pct ?? null,
    }));

    const { count } = await readingRepository.createMany(rows);

    // El "último valor conocido" es el de la lectura más reciente del lote,
    // no el del último elemento del arreglo: el Gateway puede enviarlas desordenadas.
    const masReciente = payloads.reduce((a, b) =>
      new Date(a.timestamp) >= new Date(b.timestamp) ? a : b
    );

    await deviceRepository.updateLastKnown(device.deviceId, {
      lastValues: masReciente.values,
      lastSeenAt: new Date(masReciente.timestamp),
      lastBatteryPct: masReciente.battery_pct ?? null,
      firmwareVersion: masReciente.firmware_version ?? device.firmwareVersion,
    });

    // Se evalúa cada payload en secuencia y no en paralelo: la deduplicación
    // consulta y escribe la misma fila de alerta, y ejecutarlas concurrentemente
    // produciría alertas duplicadas.
    let alertsGenerated = 0;
    for (const p of payloads) {
      const { created } = await rulesService.evaluate({ device, payload: p });
      alertsGenerated += created.length;
    }

    return { accepted: count, duplicates: payloads.length - count, alertsGenerated };
  },
};
