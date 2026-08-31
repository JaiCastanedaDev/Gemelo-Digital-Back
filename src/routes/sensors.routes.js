import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { sensorsController } from '../controllers/sensors.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// Ambas rutas son exclusivas de ADMIN: el RESIDENTE no accede a valores crudos
// (RF-B02.3). Lo que sí puede ver llega agregado por /dashboard/*.
router.get('/', authorize(ROLES.ADMIN), sensorsController.list);
router.get('/:id/data', authorize(ROLES.ADMIN), sensorsController.history);

export default router;
