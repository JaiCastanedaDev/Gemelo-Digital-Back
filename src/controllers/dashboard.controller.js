import { dashboardService } from '../services/dashboard.service.js';
import { resolveTowerScope } from '../services/towers.service.js';
import { towerQuerySchema } from '../validators/towers.validators.js';

/** Resuelve ?tower= contra el conjunto del token: undefined = todo, null = zonas comunes. */
const scopeOf = (req) => resolveTowerScope(req.user.buildingId, towerQuerySchema.parse(req.query).tower);

export const dashboardController = {
  async general(req, res) {
    res.json(await dashboardService.general(req.user.buildingId, await scopeOf(req)));
  },

  async structural(req, res) {
    res.json(await dashboardService.structural(req.user.buildingId, await scopeOf(req)));
  },

  async consumption(req, res) {
    res.json(await dashboardService.consumption(req.user.buildingId, await scopeOf(req)));
  },

  async consumptionDaily(req, res) {
    res.json(await dashboardService.consumptionDaily(req.user.buildingId, await scopeOf(req)));
  },

  async comfort(req, res) {
    res.json(await dashboardService.comfort(req.user.buildingId, req.user.role, await scopeOf(req)));
  },
};
