import { alertRuleRepository } from '../repositories/alertRule.repository.js';
import { alertsService } from './alerts.service.js';
import logger from '../utils/logger.js';

/**
 * Reduce el objeto `values` a un escalar comparable.
 * - "magnitude": norma euclidiana de todas las componentes numéricas (vectores triaxiales).
 * - cualquier otro valor: la llave con ese nombre.
 * Devuelve null si no hay un número que comparar.
 */
export function extractMetric(values, metric) {
  if (!values || typeof values !== 'object') return null;

  if (metric === 'magnitude') {
    const componentes = Object.values(values).filter((v) => typeof v === 'number');
    if (componentes.length === 0) return null;
    return Math.sqrt(componentes.reduce((acc, v) => acc + v * v, 0));
  }

  const valor = values[metric];
  return typeof valor === 'number' ? valor : null;
}

export function crossesThreshold(value, operator, threshold) {
  return operator === 'gt' ? value > threshold : value < threshold;
}

export function renderMessage(template, { device, value, threshold, unit }) {
  const reemplazos = { device, value, threshold, unit };
  return template.replace(/\{(device|value|threshold|unit)\}/g, (match, clave) =>
    reemplazos[clave] === undefined ? match : String(reemplazos[clave])
  );
}

export const rulesService = {
  /** Evalúa una lectura contra todas las reglas aplicables. */
  async evaluate({ device, payload }) {
    const reglas = await alertRuleRepository.findApplicable({
      buildingId: device.buildingId,
      sensorType: device.sensorType,
      deviceId: device.deviceId,
    });

    const timestamp = new Date(payload.timestamp);
    const creadas = [];

    for (const regla of reglas) {
      const valor = extractMetric(payload.values, regla.metric);

      if (valor === null) {
        // Métrica ausente: es un desajuste de configuración, no un error de la
        // lectura. Se advierte y se sigue con las demás reglas.
        logger.warn(
          { deviceId: device.deviceId, metric: regla.metric, ruleId: regla.id },
          'La métrica configurada no existe en el payload; regla omitida'
        );
        continue;
      }

      if (!crossesThreshold(valor, regla.operator, regla.threshold)) continue;

      const { alert, created } = await alertsService.createOrUpdate({
        device, rule: regla, value: valor, timestamp,
      });
      if (created) creadas.push(alert);
    }

    return { created: creadas };
  },
};
