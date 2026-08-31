import { deviceRepository } from '../repositories/device.repository.js';
import { readingRepository } from '../repositories/reading.repository.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { serializeDevice, serializeReading } from '../utils/serializers.js';
import { OFFLINE_THRESHOLD_MS } from '../config/constants.js';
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
  async list(buildingId) {
    const [devices, activas] = await Promise.all([
      deviceRepository.listByBuilding(buildingId),
      alertRepository.listActive({ buildingId }),
    ]);
    return devices.map((d) => serializeDevice(d, deviceStatus(d, activas)));
  },

  async history({ deviceId, buildingId, desde, hasta }) {
    const device = await deviceRepository.findByDeviceId(deviceId);
    if (!device || device.buildingId !== buildingId || !device.isActive) {
      throw notFound(`Sensor no encontrado: ${deviceId}`);
    }

    const readings = await readingRepository.findRange({ deviceId, desde, hasta });

    return {
      sensor_id: device.deviceId,
      unit: device.unit,
      count: readings.length,
      data: readings.map(serializeReading),
    };
  },
};
