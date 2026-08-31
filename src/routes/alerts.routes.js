import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { alertsController } from '../controllers/alerts.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/', authorize(ROLES.ADMIN, ROLES.RESIDENTE), alertsController.list);
router.post('/:id/ack', authorize(ROLES.ADMIN), alertsController.ack);

export default router;
