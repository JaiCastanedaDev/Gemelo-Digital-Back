import 'express-async-errors'; // Debe ir antes de crear la app: parcha el router para propagar errores async.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { corsOrigins } from './config/env.js';
import logger from './utils/logger.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import authRoutes from './routes/auth.routes.js';

const app = express();

app.set('trust proxy', 1); // Caddy va delante en producción; sin esto req.ip sería el del proxy.
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));

app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Las rutas de /api/v1 se montan aquí en tareas posteriores.
app.use('/api/v1/auth', authRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
