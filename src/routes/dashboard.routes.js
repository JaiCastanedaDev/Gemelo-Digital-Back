import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { dashboardController } from '../controllers/dashboard.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// RF-B04.3: el RESIDENTE accede a "estado general" y a calidad de aire de zonas
// comunes; lo estructural y el consumo son solo de ADMIN.
router.get('/general', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.general);
router.get('/structural', authorize(ROLES.ADMIN), dashboardController.structural);
router.get('/consumption', authorize(ROLES.ADMIN), dashboardController.consumption);
router.get('/comfort', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.comfort);

export default router;
