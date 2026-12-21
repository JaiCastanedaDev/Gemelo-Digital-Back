import 'express-async-errors'; // Debe ir antes de crear la app: parcha el router para propagar errores async.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { openapiSpec } from './docs/openapi.js';
import { corsOrigins, env } from './config/env.js';
import logger from './utils/logger.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { authenticate } from './middlewares/authenticate.js';
import { authorize } from './middlewares/authorize.js';
import { auditLog } from './middlewares/auditLog.js';
import { ROLES } from './config/constants.js';
import authRoutes from './routes/auth.routes.js';
import ingestRoutes from './routes/ingest.routes.js';
import sensorsRoutes from './routes/sensors.routes.js';
import alertsRoutes from './routes/alerts.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import maintenanceRoutes from './routes/maintenance.routes.js';
import towersRoutes from './routes/towers.routes.js';
import reportsRoutes from './routes/reports.routes.js';

const app = express();

app.set('trust proxy', 1); // Caddy va delante en producción; sin esto req.ip sería el del proxy.
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));

app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Documentación pública: queda fuera del prefijo /api/v1, así que el guard JWT
// no la toca (RS-B03). El spec se sirve también como JSON crudo.
app.get('/api/docs.json', (req, res) => res.json(openapiSpec));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

// El guard va antes de cualquier router de /api/v1: consulta su propia lista
// blanca, así que todo lo montado después nace protegido por omisión (RS-B03).
app.use('/api/v1', authenticate);
app.use('/api/v1', auditLog);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/ingest', ingestRoutes);
app.use('/api/v1/sensors', sensorsRoutes);
app.use('/api/v1/alerts', alertsRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/maintenance', maintenanceRoutes);
app.use('/api/v1/reports', reportsRoutes);
app.use('/api/v1/towers', towersRoutes);
// Las evidencias quedan detrás del guard de /api/v1 y además restringidas a ADMIN.
app.use('/api/v1/uploads', authorize(ROLES.ADMIN), express.static(env.UPLOAD_DIR));

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
