import { sensorsService } from '../services/sensors.service.js';
import { historyQuerySchema } from '../validators/sensors.validators.js';
import { towerQuerySchema } from '../validators/towers.validators.js';
import { resolveTowerScope } from '../services/towers.service.js';

export const sensorsController = {
  async list(req, res) {
    const { tower } = towerQuerySchema.parse(req.query);
    const scope = await resolveTowerScope(req.user.buildingId, tower);
    const data = await sensorsService.list(req.user.buildingId, scope);
    res.json({ count: data.length, data });
  },

  async history(req, res) {
    const { desde, hasta, limit } = historyQuerySchema.parse(req.query);
    const result = await sensorsService.history({
      deviceId: req.params.id,
      buildingId: req.user.buildingId,
      desde: desde ? new Date(desde) : undefined,
      hasta: hasta ? new Date(hasta) : undefined,
      limit,
    });
    res.json(result);
  },
};
