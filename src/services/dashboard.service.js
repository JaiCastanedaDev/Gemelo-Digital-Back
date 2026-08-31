import { alertRepository } from '../repositories/alert.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { deviceStatus } from './sensors.service.js';
import { SCORE_PENALTIES } from '../config/constants.js';

/**
 * Score 0–100 (sección 9.1 del spec). Función pura: recibe los datos ya
 * consultados para poder testearse con casos numéricos exactos.
 */
export function calcularScore({ alertas, sensoresOffline }) {
  const descuento =
    alertas.reduce((acc, a) => acc + (SCORE_PENALTIES[a.level] ?? 0), 0) +
    sensoresOffline * SCORE_PENALTIES.OFFLINE;

  return Math.max(0, 100 - descuento);
}

function resumirPorNivel(alertas) {
  const resumen = { CRITICAL: 0, WARNING: 0, INFO: 0, total: alertas.length };
  alertas.forEach((a) => { resumen[a.level] += 1; });
  return resumen;
}

/** Carga los datos que comparten todos los dashboards, filtrados por categoría. */
async function contexto(buildingId, category) {
  const [devices, alertas] = await Promise.all([
    deviceRepository.listByBuilding(buildingId),
    alertRepository.listActive({ buildingId, category }),
  ]);

  const relevantes = category ? devices.filter((d) => d.category === category) : devices;
  const offline = relevantes.filter((d) => deviceStatus(d, []) === 'OFFLINE');

  return { devices: relevantes, alertas, offline };
}

export const dashboardService = {
  async general(buildingId) {
    const { devices, alertas, offline } = await contexto(buildingId);

    return {
      building_id: buildingId,
      health_score: calcularScore({ alertas, sensoresOffline: offline.length }),
      alerts_summary: resumirPorNivel(alertas),
      sensors: {
        total: devices.length,
        online: devices.length - offline.length,
        offline: offline.length,
      },
      generated_at: new Date().toISOString(),
    };
  },

  async structural(buildingId) {
    const { alertas, offline } = await contexto(buildingId, 'structural');

    const enAlerta = [...new Set(alertas.map((a) => a.deviceId))].map((deviceId) => {
      const suyas = alertas.filter((a) => a.deviceId === deviceId);
      const peor = ['CRITICAL', 'WARNING', 'INFO'].find((n) => suyas.some((a) => a.level === n));
      return { sensor_id: deviceId, level: peor, alerts: suyas.length };
    });

    return {
      building_id: buildingId,
      structural_score: calcularScore({ alertas, sensoresOffline: offline.length }),
      sensors_in_alert: enAlerta,
      generated_at: new Date().toISOString(),
    };
  },
};
