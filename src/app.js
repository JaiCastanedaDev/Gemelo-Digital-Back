import 'express-async-errors'; // Debe ir antes de crear la app: parcha el router para propagar errores async.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { corsOrigins } from './config/env.js';
import logger from './utils/logger.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { authenticate } from './middlewares/authenticate.js';
import { auditLog } from './middlewares/auditLog.js';
import authRoutes from './routes/auth.routes.js';
import ingestRoutes from './routes/ingest.routes.js';
import sensorsRoutes from './routes/sensors.routes.js';
import alertsRoutes from './routes/alerts.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';

const app = express();

app.set('trust proxy', 1); // Caddy va delante en producción; sin esto req.ip sería el del proxy.
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));

app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// El guard va antes de cualquier router de /api/v1: consulta su propia lista
// blanca, así que todo lo montado después nace protegido por omisión (RS-B03).
app.use('/api/v1', authenticate);
app.use('/api/v1', auditLog);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/ingest', ingestRoutes);
app.use('/api/v1/sensors', sensorsRoutes);
app.use('/api/v1/alerts', alertsRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
