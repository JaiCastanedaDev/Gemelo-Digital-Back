import { Router } from 'express';
import { deviceAuth } from '../middlewares/deviceAuth.js';
import { ingestController } from '../controllers/ingest.controller.js';

const router = Router();

router.post('/', deviceAuth, ingestController.ingest);

export default router;
