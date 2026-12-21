import { alertsService } from '../services/alerts.service.js';
import { listAlertsQuerySchema } from '../validators/alerts.validators.js';
import { serializeAlert } from '../utils/serializers.js';
import { resolveTowerScope } from '../services/towers.service.js';

export const alertsController = {
  async list(req, res) {
    const { level, acknowledged, tower } = listAlertsQuerySchema.parse(req.query);
    const scope = await resolveTowerScope(req.user.buildingId, tower);
    const alertas = await alertsService.list({
      buildingId: req.user.buildingId,
      scope,
      level,
      acknowledged: acknowledged === undefined ? undefined : acknowledged === 'true',
    });
    const data = alertas.map((a) => serializeAlert(a, req.user.role));
    res.json({ count: data.length, data });
  },

  async ack(req, res) {
    const alerta = await alertsService.acknowledge({
      alertCode: req.params.id,
      userId: req.user.id,
      buildingId: req.user.buildingId,
    });

    req.audit = { action: 'alert.ack', entityType: 'Alert', entityId: alerta.alertCode };

    res.json(serializeAlert(alerta, req.user.role));
  },
};
