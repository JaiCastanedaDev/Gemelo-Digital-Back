import { dashboardService } from '../services/dashboard.service.js';

export const dashboardController = {
  async general(req, res) {
    res.json(await dashboardService.general(req.user.buildingId));
  },

  async structural(req, res) {
    res.json(await dashboardService.structural(req.user.buildingId));
  },
};
