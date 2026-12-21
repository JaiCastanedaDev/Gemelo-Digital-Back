import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { dashboardController } from '../controllers/dashboard.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// RF-B04.3: el RESIDENTE accede a "estado general", consumo y calidad de aire de
// zonas comunes (el prototipo se los muestra); lo estructural es solo de ADMIN.
router.get('/general', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.general);
router.get('/structural', authorize(ROLES.ADMIN), dashboardController.structural);
router.get('/consumption', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.consumption);
router.get('/consumption/daily', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.consumptionDaily);
router.get('/comfort', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.comfort);

export default router;
