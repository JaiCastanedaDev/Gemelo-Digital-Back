import { towersService } from '../services/towers.service.js';

export const towersController = {
  async list(req, res) {
    res.json(await towersService.list(req.user.buildingId));
  },
};
