import { deviceRepository } from '../repositories/device.repository.js';
import { readingRepository } from '../repositories/reading.repository.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { serializeDevice, serializeReading } from '../utils/serializers.js';
import { OFFLINE_THRESHOLD_MS, HISTORY_DEFAULT_LIMIT } from '../config/constants.js';
import { notFound } from '../utils/errors.js';

const PRIORIDAD = ['CRITICAL', 'WARNING', 'INFO'];

/** Un sensor mudo es un problema aunque no tenga alertas, así que OFFLINE manda. */
export function deviceStatus(device, alertasActivas) {
  const visto = device.lastSeenAt?.getTime() ?? 0;
  if (Date.now() - visto > OFFLINE_THRESHOLD_MS) return 'OFFLINE';

  const suyas = alertasActivas.filter((a) => a.deviceId === device.deviceId);
  return PRIORIDAD.find((nivel) => suyas.some((a) => a.level === nivel)) ?? 'NORMAL';
}

export const sensorsService = {
  async list(buildingId, scope) {
    const [devices, activas] = await Promise.all([
      deviceRepository.listByBuilding(buildingId, scope),
      alertRepository.listActive({ buildingId, scope }),
    ]);
    return devices.map((d) => serializeDevice(d, deviceStatus(d, activas)));
  },

  /**
   * Una página de lecturas en orden ascendente. Se pide una fila de más para saber si
   * quedan otras; en ese caso `next_desde` es el instante siguiente a la última lectura
   * devuelta (los timestamps son únicos por sensor y con precisión de milisegundos, así
   * que la siguiente página empieza justo después, sin huecos ni repetidos).
   */
  async history({ deviceId, buildingId, desde, hasta, limit = HISTORY_DEFAULT_LIMIT }) {
    const device = await deviceRepository.findByDeviceId(deviceId);
    if (!device || device.buildingId !== buildingId || !device.isActive) {
      throw notFound(`Sensor no encontrado: ${deviceId}`);
    }

    const filas = await readingRepository.findRange({ deviceId, desde, hasta, limit: limit + 1 });
    const hasMore = filas.length > limit;
    const readings = hasMore ? filas.slice(0, limit) : filas;
    const ultima = readings.at(-1);

    return {
      sensor_id: device.deviceId,
      unit: device.unit,
      count: readings.length,
      data: readings.map(serializeReading),
      has_more: hasMore,
      next_desde: hasMore ? new Date(ultima.timestamp.getTime() + 1).toISOString() : null,
    };
  },
};
