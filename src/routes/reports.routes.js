import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { reportsController } from '../controllers/reports.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/:tipo', authorize(ROLES.ADMIN), reportsController.generate);

export default router;
