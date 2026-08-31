import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { uploadEvidence } from '../middlewares/upload.js';
import { maintenanceController } from '../controllers/maintenance.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.use(authorize(ROLES.ADMIN));

router.get('/', maintenanceController.list);
router.post('/', maintenanceController.create);
router.post('/:id/complete', uploadEvidence, maintenanceController.complete);

export default router;
