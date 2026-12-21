import { alertRepository } from '../repositories/alert.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { readingRepository } from '../repositories/reading.repository.js';
import { deviceStatus } from './sensors.service.js';
import { SCORE_PENALTIES, CO2_BUENO_MAX, CO2_REGULAR_MAX, COMFORT_METRIC, ROLES } from '../config/constants.js';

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

/** Nivel de una torre: la peor alerta activa; INFO no cuenta. */
export function nivelDe(alertas) {
  if (alertas.some((a) => a.level === 'CRITICAL')) return 'CRITICAL';
  if (alertas.some((a) => a.level === 'WARNING')) return 'WARNING';
  return 'OK';
}

export function clasificarCO2(ppm) {
  if (ppm < CO2_BUENO_MAX) return 'BUENO';
  if (ppm <= CO2_REGULAR_MAX) return 'REGULAR';
  return 'MALO';
}

/** Mes en curso y el mismo número de días del mes anterior, para comparar peras con peras. */
function periodos(ahora = new Date()) {
  const inicioActual = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1));
  const inicioAnterior = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 1));
  const transcurrido = ahora.getTime() - inicioActual.getTime();

  return {
    actual: { desde: inicioActual, hasta: ahora },
    anterior: { desde: inicioAnterior, hasta: new Date(inicioAnterior.getTime() + transcurrido) },
  };
}

const totalDe = (filas) => filas.reduce((acc, f) => acc + Number(f.total ?? 0), 0);

export function resumirPorNivel(alertas) {
  const resumen = { CRITICAL: 0, WARNING: 0, INFO: 0, total: alertas.length };
  alertas.forEach((a) => { resumen[a.level] += 1; });
  return resumen;
}

/** Carga los datos que comparten todos los dashboards, filtrados por categoría. */
async function contexto(buildingId, category, scope) {
  const [devices, alertas] = await Promise.all([
    deviceRepository.listByBuilding(buildingId, scope),
    alertRepository.listActive({ buildingId, category, scope }),
  ]);

  const relevantes = category ? devices.filter((d) => d.category === category) : devices;
  const offline = relevantes.filter((d) => deviceStatus(d, []) === 'OFFLINE');

  return { devices: relevantes, alertas, offline };
}

export const dashboardService = {
  async general(buildingId, scope) {
    const { devices, alertas, offline } = await contexto(buildingId, undefined, scope);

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

  async structural(buildingId, scope) {
    const { alertas, offline } = await contexto(buildingId, 'structural', scope);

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

  async consumption(buildingId, scope) {
    const devices = await deviceRepository.listByCategory(buildingId, 'consumption', scope);
    const { actual, anterior } = periodos();

    // Se agrupa por unidad, nunca por sensor individual ni por apartamento (RS-B07).
    const unidades = [...new Set(devices.map((d) => d.unit))];

    const by_unit = await Promise.all(
      unidades.map(async (unit) => {
        const ids = devices.filter((d) => d.unit === unit).map((d) => d.deviceId);

        const [filasActual, filasAnterior] = await Promise.all([
          readingRepository.sumMetricInRange({ deviceIds: ids, metric: 'value', ...actual }),
          readingRepository.sumMetricInRange({ deviceIds: ids, metric: 'value', ...anterior }),
        ]);

        const current = totalDe(filasActual);
        const previous = totalDe(filasAnterior);

        return {
          unit,
          current_period: current,
          previous_period: previous,
          // Sin base de comparación no hay porcentaje que reportar: null, no 0 ni Infinity.
          variation_pct: previous === 0 ? null : ((current - previous) / previous) * 100,
        };
      })
    );

    return {
      building_id: buildingId,
      period: { from: actual.desde.toISOString(), to: actual.hasta.toISOString() },
      by_unit,
      generated_at: new Date().toISOString(),
    };
  },

  /** Consumo de los últimos 7 días (hoy incluido, hora de Bogotá) por unidad; los días sin lecturas valen 0. */
  async consumptionDaily(buildingId, scope, ahora = new Date()) {
    const OFFSET_MS = 5 * 3_600_000; // Bogotá = UTC-5
    const hoy = new Date(ahora.getTime() - OFFSET_MS);
    const inicioHoy = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());
    const fechas = Array.from({ length: 7 }, (_, i) => new Date(inicioHoy - (6 - i) * 86_400_000).toISOString().slice(0, 10));
    const desde = new Date(inicioHoy - 6 * 86_400_000 + OFFSET_MS);

    const devices = await deviceRepository.listByCategory(buildingId, 'consumption', scope);
    const unidades = [...new Set(devices.map((d) => d.unit))];

    const by_unit = await Promise.all(
      unidades.map(async (unit) => {
        const ids = devices.filter((d) => d.unit === unit).map((d) => d.deviceId);
        const filas = await readingRepository.sumDailyInRange({ deviceIds: ids, desde, hasta: ahora });
        const porDia = new Map(filas.map((f) => [f.day, Number(f.total ?? 0)]));
        return { unit, daily: fechas.map((date) => ({ date, total: porDia.get(date) ?? 0 })) };
      })
    );

    return { building_id: buildingId, days: 7, by_unit, generated_at: ahora.toISOString() };
  },

  async comfort(buildingId, role, scope) {
    const devices = await deviceRepository.listByCategory(buildingId, 'comfort', scope);

    const porZona = new Map();
    for (const d of devices) {
      const ppm = d.lastValues?.[COMFORT_METRIC];
      if (typeof ppm !== 'number') continue; // sensor que nunca ha reportado
      if (!porZona.has(d.zone)) porZona.set(d.zone, []);
      porZona.get(d.zone).push(ppm);
    }

    const zones = [...porZona.entries()].map(([zone, valores]) => {
      const promedio = valores.reduce((a, b) => a + b, 0) / valores.length;
      const base = { zone, index: clasificarCO2(promedio), sensors: valores.length };
      // El RESIDENTE recibe la etiqueta, nunca el número (RF-B02.3).
      return role === ROLES.RESIDENTE ? base : { ...base, ppm: promedio };
    });

    return { building_id: buildingId, zones, generated_at: new Date().toISOString() };
  },
};
