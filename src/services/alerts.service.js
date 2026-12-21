import { alertRepository } from '../repositories/alert.repository.js';
import { renderMessage } from './rules.service.js';
import { bus, EVENTS } from '../events/bus.js';
import { notFound } from '../utils/errors.js';

const bump = (id, valueTriggered, lastOccurrenceAt) =>
  alertRepository.bumpOccurrence({ id, valueTriggered, lastOccurrenceAt });

export const alertsService = {
  /**
   * Deduplicación (RF-B03, sección 7.2 del spec): mientras exista una alerta sin
   * reconocer para el mismo par (device, rule) no se crea otra. Sin esto, un
   * sensor que reporta cada 10 s por encima del umbral generaría 8.640 alertas al día.
   */
  async createOrUpdate({ device, rule, value, timestamp }) {
    const activa = await alertRepository.findActive({
      deviceId: device.deviceId,
      ruleId: rule.id,
    });

    if (activa) {
      return { alert: await bump(activa.id, value, timestamp), created: false };
    }

    try {
      const alert = await alertRepository.create({
        buildingId: device.buildingId,
        deviceId: device.deviceId,
        // Se copian del sensor: la alerta conserva dónde ocurrió aunque el sensor se reasigne.
        towerId: device.towerId ?? null,
        floorId: device.floorId ?? null,
        ruleId: rule.id,
        level: rule.level,
        category: rule.category,
        message: renderMessage(rule.messageTemplate, {
          device: device.deviceId,
          value,
          threshold: rule.threshold,
          unit: device.unit,
        }),
        valueTriggered: value,
        thresholdConfigured: rule.threshold,
        timestamp,
        lastOccurrenceAt: timestamp,
      });

      // El servicio no conoce Socket.io: solo publica. El suscriptor de la Task 9
      // es quien traduce esto a una emisión.
      bus.emit(EVENTS.ALERT_CREATED, alert);

      return { alert, created: true };
    } catch (err) {
      // Carrera: otra ingesta concurrente creó la alerta activa entre nuestro
      // findActive y el create. El índice único parcial (migración
      // alert_active_unique) la rechaza con P2002; en vez de duplicar,
      // incrementamos la que acaba de ganar la carrera. No se emite: ya se emitió
      // al crearla.
      if (err?.code === 'P2002') {
        const ganadora = await alertRepository.findActive({
          deviceId: device.deviceId,
          ruleId: rule.id,
        });
        if (ganadora) return { alert: await bump(ganadora.id, value, timestamp), created: false };
      }
      throw err;
    }
  },

  list: ({ buildingId, level, acknowledged, scope }) =>
    alertRepository.list({ buildingId, level, acknowledged, scope }),

  /** Resuelve por el alert_id público (alrt-YYYYMMDD-NNNNN), no por el UUID interno. */
  async acknowledge({ alertCode, userId, buildingId }) {
    const alerta = await alertRepository.findByCode(alertCode);
    if (!alerta || alerta.buildingId !== buildingId) throw notFound('Alerta no encontrada');
    if (alerta.acknowledged) return alerta;
    return alertRepository.acknowledge(alerta.id, userId);
  },
};
