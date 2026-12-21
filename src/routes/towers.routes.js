import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { towersController } from '../controllers/towers.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/', authorize(ROLES.ADMIN, ROLES.RESIDENTE), towersController.list);

export default router;
