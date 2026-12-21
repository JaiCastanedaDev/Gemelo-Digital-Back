import { sensorsService } from '../services/sensors.service.js';
import { historyQuerySchema } from '../validators/sensors.validators.js';

export const sensorsController = {
  async list(req, res) {
    const data = await sensorsService.list(req.user.buildingId);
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
