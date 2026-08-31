# Backend MVP · Gemelo Digital 3D — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir la API REST y el motor de ingesta IoT de un Gemelo Digital para conjuntos residenciales, con la cadena sensor → ingesta → reglas → alerta → WebSocket funcionando de punta a punta.

**Architecture:** Monolito Express en capas horizontales (routes → controllers → services → repositories), sobre PostgreSQL 16 con Prisma. Un `EventEmitter` de proceso desacopla la creación de alertas de su emisión por Socket.io, de modo que el motor de reglas se testea sin levantar servidor. Todo el acceso a datos pasa por `repositories/`.

**Tech Stack:** Node.js 22 (ESM), Express 4.21, Prisma 6, PostgreSQL 16, Socket.io 4, Vitest + Supertest, zod, jsonwebtoken, bcryptjs, pino, PDFKit, multer, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-08-31-gemelo-digital-backend-mvp-design.md`

## Global Constraints

Estas reglas aplican a **todas** las tareas. Los requisitos de cada tarea las incluyen implícitamente.

- **Módulos ESM.** `"type": "module"` en `package.json`. Siempre imports con extensión `.js`.
- **Ningún controlador importa Prisma.** El acceso a datos pasa por `src/repositories/`, invocado desde `src/services/`.
- **Ningún servicio importa Socket.io.** Los servicios publican en `src/events/bus.js`; solo `src/events/subscribers/` emite.
- **Deny-by-default.** Toda ruta bajo `/api/v1` exige JWT salvo la lista blanca explícita: `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/ingest`, `/health`, `/api/docs`.
- **Ningún endpoint `DELETE`** en toda la API. Baja lógica vía `isActive`.
- **Sin datos por apartamento.** No se crea ninguna tabla, campo ni respuesta que ligue un sensor a una unidad privada (RS-B07).
- **Formato de error uniforme:** `{ "error": { "code": "...", "message": "...", "details": [...] } }`.
- **Formato de la API en `snake_case`** (`access_token`, `sensor_id`, `value_triggered`). El código JavaScript usa `camelCase`; la conversión ocurre en los serializadores.
- **Timestamps siempre UTC ISO-8601** con milisegundos.
- **TDD estricto.** Ningún paso de implementación se escribe antes de su test fallando.
- **Commit al final de cada tarea**, con el mensaje indicado.
- Idioma: mensajes de error y de commit en español; nombres de código en inglés.

### Valores fijos (copiados del spec, verbatim)

| Constante | Valor |
|---|---|
| Penalización de score | `CRITICAL` 25, `WARNING` 10, `INFO` 2, offline 5 |
| Umbral de sensor offline | 15 minutos sin reportar |
| Umbrales de CO₂ | `BUENO` < 800 ppm, `REGULAR` 800–1200, `MALO` > 1200 |
| Access token | 15 minutos |
| Refresh token | 7 días |
| Bloqueo de login | 5 intentos fallidos → 15 minutos |
| Coste bcrypt | 12 (4 en tests, vía `BCRYPT_ROUNDS`) |
| Lote máximo de ingesta | 500 lecturas |
| Tolerancia de reloj futuro | 5 minutos |
| Antigüedad máxima de lectura | 7 días |
| Formato de `alert_id` | `alrt-YYYYMMDD-NNNNN` |

---

## Estructura de archivos

| Archivo | Responsabilidad | Tarea |
|---|---|---|
| `package.json`, `Dockerfile`, `docker-compose.yml` | Arranque y dependencias | 1 |
| `src/config/env.js` | Validación zod del entorno; falla al arrancar | 1 |
| `src/config/constants.js` | Todos los valores fijos de la tabla anterior | 1 |
| `src/utils/errors.js` | Clase `AppError` y constructores por código HTTP | 1 |
| `src/utils/logger.js` | pino con redacción de secretos | 1 |
| `src/middlewares/errorHandler.js` | Traduce `AppError` y zod al formato uniforme | 1 |
| `src/app.js` | Express: middlewares globales y montaje de rutas | 1 (crece en cada tarea) |
| `src/server.js` | Arranque HTTP + Socket.io, apagado ordenado | 1, 9 |
| `prisma/schema.prisma` | Esquema completo | 2 |
| `src/repositories/prismaClient.js` | Única instancia de `PrismaClient` | 2 |
| `src/repositories/*.repository.js` | Consultas por entidad | 2–15 |
| `src/services/auth.service.js` | Login, refresh rotativo, logout | 3, 4 |
| `src/middlewares/authenticate.js`, `authorize.js` | JWT y RBAC | 4 |
| `src/middlewares/auditLog.js` | Auditoría de rutas mutantes | 5 |
| `src/middlewares/deviceAuth.js` | API key SHA-256 de dispositivo | 6 |
| `src/services/ingest.service.js` | Persistencia idempotente de lecturas | 7 |
| `src/services/rules.service.js` | Extracción de métrica y evaluación de umbrales | 8 |
| `src/services/alerts.service.js` | Creación, deduplicación y `ack` de alertas | 8, 11 |
| `src/events/bus.js`, `src/events/subscribers/alertSocket.js` | Desacople alerta↔transporte | 9 |
| `src/realtime/socket.js` | Handshake JWT y salas por rol | 9 |
| `src/utils/serializers.js` | Serialización por rol de sensores y alertas | 10, 11 |
| `src/services/dashboard.service.js` | `computeScore` y los cuatro dashboards | 12, 13 |
| `src/services/maintenance.service.js` | CRUD mínimo de tareas | 14 |
| `src/services/report.service.js` | PDF `structural_health` | 15 |
| `prisma/seed.js`, `scripts/simulate.js` | Datos de demo y simulador | 16 |

---

## Task 1: Bootstrap — Express, entorno, errores, Docker y Vitest

**Files:**
- Create: `package.json`, `.env.example`, `.env`, `.env.test`, `Dockerfile`, `docker-compose.yml`, `vitest.config.js`
- Create: `src/config/env.js`, `src/config/constants.js`, `src/utils/errors.js`, `src/utils/logger.js`, `src/middlewares/errorHandler.js`, `src/app.js`, `src/server.js`
- Test: `tests/integration/health.test.js`

**Interfaces:**
- Consumes: nada (primera tarea).
- Produces: `app` (default export de `src/app.js`, instancia Express sin `listen`); `env` (named export de `src/config/env.js`); `AppError` y los constructores `badRequest/unauthorized/forbidden/notFound/unprocessable/tooManyRequests` desde `src/utils/errors.js`; `logger` (default export de `src/utils/logger.js`); todas las constantes de `src/config/constants.js`.

- [ ] **Step 1: Inicializar el proyecto e instalar dependencias**

```bash
npm init -y
npm pkg set type=module name=gemelo-digital-backend version=0.1.0
npm pkg set scripts.dev="node --watch src/server.js"
npm pkg set scripts.start="node src/server.js"
npm pkg set scripts.test="vitest run"
npm pkg set scripts.test:watch="vitest"

npm i express@4.21.2 express-async-errors helmet cors express-rate-limit zod \
      pino pino-http jsonwebtoken bcryptjs @prisma/client socket.io multer pdfkit \
      swagger-jsdoc swagger-ui-express dotenv
npm i -D prisma vitest supertest
```

`bcryptjs` en vez de `bcrypt`: es JavaScript puro, así que la imagen Alpine no necesita python3/make/g++ para compilar un módulo nativo. Implementa el mismo algoritmo.

- [ ] **Step 2: Escribir el test que falla**

Crear `tests/integration/health.test.js`:

```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';

describe('GET /health', () => {
  it('responde 200 con estado ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('devuelve el formato de error uniforme en una ruta inexistente', async () => {
    const res = await request(app).get('/no-existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
```

- [ ] **Step 3: Ejecutar el test y verificar que falla**

Crear `vitest.config.js` primero (sin él Vitest no encuentra el entorno):

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['./tests/setup.js'],
    // Un solo hilo: los tests de integración comparten una base de datos real
    // y correr en paralelo produciría carreras al truncar tablas.
    poolOptions: { threads: { singleThread: true } },
    fileParallelism: false,
  },
});
```

Crear `tests/setup.js`:

```js
import dotenv from 'dotenv';
dotenv.config({ path: '.env.test' });
```

Crear `.env.test`:

```
NODE_ENV=test
PORT=3001
DATABASE_URL=postgresql://gemelo:gemelo@localhost:5433/gemelo_test
JWT_SECRET=test-secret-de-al-menos-32-caracteres-ok
JWT_REFRESH_SECRET=test-refresh-secret-de-32-caracteres-ok
BCRYPT_ROUNDS=4
CORS_ORIGINS=http://localhost:5173
UPLOAD_DIR=./uploads-test
```

Run: `npx vitest run tests/integration/health.test.js`
Expected: FAIL — `Cannot find module '../../src/app.js'`

- [ ] **Step 4: Implementar configuración, errores y logger**

`src/config/env.js`:

```js
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET debe tener al menos 32 caracteres'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().default('./uploads'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // Falla ruidosamente al arrancar: un secreto ausente nunca debe llegar a runtime.
  console.error('Configuración de entorno inválida:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
```

`src/config/constants.js`:

```js
export const SCORE_PENALTIES = { CRITICAL: 25, WARNING: 10, INFO: 2, OFFLINE: 5 };
export const OFFLINE_THRESHOLD_MS = 15 * 60 * 1000;

export const CO2_BUENO_MAX = 800;
export const CO2_REGULAR_MAX = 1200;

export const ACCESS_TOKEN_TTL = '15m';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 7;

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

export const INGEST_MAX_BATCH = 500;
export const INGEST_FUTURE_SKEW_MS = 5 * 60 * 1000;
export const INGEST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const ROLES = { ADMIN: 'ADMIN', RESIDENTE: 'RESIDENTE' };
```

`src/utils/errors.js`:

```js
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'No autenticado') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'Acceso denegado') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Recurso no encontrado') => new AppError(404, 'NOT_FOUND', message);
export const unprocessable = (message, details) => new AppError(422, 'VALIDATION_ERROR', message, details);
export const tooManyRequests = (message, details) => new AppError(429, 'TOO_MANY_REQUESTS', message, details);
```

`src/utils/logger.js`:

```js
import pino from 'pino';
import { env } from '../config/env.js';

const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  // RS-B05: ningún secreto puede aparecer en los logs.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-device-key"]',
      'req.body.password',
      'req.body.refresh_token',
      '*.passwordHash',
      '*.apiKeyHash',
    ],
    censor: '[REDACTADO]',
  },
});

export default logger;
```

- [ ] **Step 5: Implementar el manejador de errores y la app**

`src/middlewares/errorHandler.js`:

```js
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Ruta no encontrada: ${req.method} ${req.path}`));
}

// eslint-disable-next-line no-unused-vars -- Express identifica el handler de error por su aridad de 4.
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Payload inválido',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  logger.error({ err }, 'Error no controlado');
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' },
  });
}
```

`src/app.js`:

```js
import 'express-async-errors'; // Debe ir antes de crear la app: parcha el router para propagar errores async.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { corsOrigins } from './config/env.js';
import logger from './utils/logger.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';

const app = express();

app.set('trust proxy', 1); // Caddy va delante en producción; sin esto req.ip sería el del proxy.
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));

app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Las rutas de /api/v1 se montan aquí en tareas posteriores.

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
```

`src/server.js`:

```js
import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import logger from './utils/logger.js';

const server = http.createServer(app);

server.listen(env.PORT, () => logger.info(`API escuchando en el puerto ${env.PORT}`));

function shutdown(signal) {
  logger.info(`${signal} recibido, cerrando servidor`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export { server };
```

- [ ] **Step 6: Ejecutar el test y verificar que pasa**

Run: `npx vitest run tests/integration/health.test.js`
Expected: PASS — 2 tests.

- [ ] **Step 7: Crear Docker Compose y Dockerfile**

`Dockerfile`:

```dockerfile
FROM node:22-alpine AS deps
# openssl es requerido por el motor de consultas de Prisma en Alpine.
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
EXPOSE 3000
CMD ["node", "src/server.js"]
```

`docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: gemelo
      POSTGRES_PASSWORD: gemelo
      POSTGRES_DB: gemelo
    ports: ['5432:5432']
    volumes: ['pgdata:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U gemelo']
      interval: 5s
      retries: 10

  db-test:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: gemelo
      POSTGRES_PASSWORD: gemelo
      POSTGRES_DB: gemelo_test
    ports: ['5433:5432']
    tmpfs: ['/var/lib/postgresql/data']  # base efímera: los tests arrancan siempre limpios
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U gemelo']
      interval: 5s
      retries: 10

  api:
    build: .
    depends_on:
      db: { condition: service_healthy }
    environment:
      DATABASE_URL: postgresql://gemelo:gemelo@db:5432/gemelo
      JWT_SECRET: ${JWT_SECRET}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET}
      PORT: 3000
    ports: ['3000:3000']
    volumes: ['uploads:/app/uploads']
    command: sh -c "npx prisma migrate deploy && node src/server.js"
    healthcheck:
      test: ['CMD-SHELL', 'wget -qO- http://localhost:3000/health || exit 1']
      interval: 10s
      retries: 5

volumes:
  pgdata:
  uploads:
```

`.env.example` (documenta las variables; `.env` es una copia con valores reales y está en `.gitignore`):

```
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://gemelo:gemelo@localhost:5432/gemelo
JWT_SECRET=cambiar-por-un-secreto-de-al-menos-32-caracteres
JWT_REFRESH_SECRET=cambiar-por-otro-secreto-de-32-caracteres-min
BCRYPT_ROUNDS=12
CORS_ORIGINS=http://localhost:5173
UPLOAD_DIR=./uploads
```

- [ ] **Step 8: Verificar que la base de datos levanta**

Run: `docker compose up -d db db-test && docker compose ps`
Expected: ambos servicios en estado `healthy`.

- [ ] **Step 9: Commit**

```bash
cp .env.example .env
git add package.json package-lock.json vitest.config.js Dockerfile docker-compose.yml .env.example src tests
git commit -m "feat: bootstrap de Express, configuración, errores y Docker Compose"
```

---

## Task 2: Esquema Prisma, migración inicial y cliente

**Files:**
- Create: `prisma/schema.prisma`, `src/repositories/prismaClient.js`, `tests/helpers/db.js`
- Test: `tests/integration/schema.test.js`

**Interfaces:**
- Consumes: `env` de Task 1.
- Produces: `prisma` (named export de `src/repositories/prismaClient.js`, instancia única de `PrismaClient`); `resetDb()` (named export async de `tests/helpers/db.js`, trunca todas las tablas). Modelos disponibles: `User`, `RefreshToken`, `Device`, `Reading`, `AlertRule`, `Alert`, `MaintenanceTask`, `LoginAttempt`, `AuditLog`, `AlertCounter`.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/integration/schema.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('esquema de base de datos', () => {
  it('crea un device con su categoría y zona', async () => {
    const device = await prisma.device.create({
      data: {
        deviceId: 'sensor-accel-col-A1-p1',
        name: 'Acelerómetro columna A1',
        apiKeyHash: 'a'.repeat(64),
        buildingId: 'conjunto-los-robles-bogota',
        sensorType: 'accelerometer_triaxial',
        category: 'structural',
        zone: 'columna-A1',
        unit: 'm/s2',
      },
    });
    expect(device.category).toBe('structural');
    expect(device.isActive).toBe(true);
  });

  it('rechaza dos lecturas con el mismo device y timestamp', async () => {
    await prisma.device.create({
      data: {
        deviceId: 'sensor-co2-lobby', name: 'CO2 lobby', apiKeyHash: 'b'.repeat(64),
        buildingId: 'conjunto-los-robles-bogota', sensorType: 'co2', category: 'comfort',
        zone: 'lobby', unit: 'ppm',
      },
    });
    const ts = new Date('2026-08-31T10:00:00.000Z');
    const base = { deviceId: 'sensor-co2-lobby', timestamp: ts, unit: 'ppm', values: { ppm: 620 } };

    await prisma.reading.create({ data: base });
    await expect(prisma.reading.create({ data: base })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

Run: `npx vitest run tests/integration/schema.test.js`
Expected: FAIL — `Cannot find module '../../src/repositories/prismaClient.js'`

- [ ] **Step 3: Escribir el esquema Prisma**

Crear `prisma/schema.prisma`. Los nombres de tabla van en `snake_case` vía `@@map` (para respetar el spec); las columnas quedan en `camelCase`, que es la convención de Prisma y evita cientos de `@map` sin aportar nada.

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Role           { ADMIN RESIDENTE }
enum AlertLevel     { CRITICAL WARNING INFO }
enum SensorCategory { structural consumption comfort }
enum RuleOperator   { gt lt }
enum TaskStatus     { PENDING IN_PROGRESS DONE }
enum ActorType      { USER DEVICE SYSTEM }

model User {
  id                  String         @id @default(uuid())
  email               String         @unique
  passwordHash        String
  role                Role
  buildingId          String
  failedLoginAttempts Int            @default(0)
  lockedUntil         DateTime?
  isActive            Boolean        @default(true)
  createdAt           DateTime       @default(now())
  refreshTokens       RefreshToken[]

  @@map("users")
}

model RefreshToken {
  id        String    @id @default(uuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id])
  tokenHash String    @unique
  familyId  String
  expiresAt DateTime
  revokedAt DateTime?
  createdAt DateTime  @default(now())

  @@index([userId])
  @@index([familyId])
  @@map("refresh_tokens")
}

model Device {
  id              String         @id @default(uuid())
  deviceId        String         @unique
  name            String
  apiKeyHash      String         @unique
  buildingId      String
  sensorType      String
  category        SensorCategory
  zone            String
  unit            String
  lastValues      Json?
  lastBatteryPct  Int?
  firmwareVersion String?
  lastSeenAt      DateTime?
  isActive        Boolean        @default(true)
  createdAt       DateTime       @default(now())
  readings        Reading[]
  alerts          Alert[]
  rules           AlertRule[]

  @@index([buildingId, category])
  @@map("devices")
}

model Reading {
  id         BigInt   @id @default(autoincrement())
  deviceId   String
  device     Device   @relation(fields: [deviceId], references: [deviceId])
  timestamp  DateTime
  unit       String
  values     Json
  batteryPct Int?
  createdAt  DateTime @default(now())

  @@unique([deviceId, timestamp])
  @@index([deviceId, timestamp(sort: Desc)])
  @@map("readings")
}

model AlertRule {
  id              String         @id @default(uuid())
  buildingId      String
  sensorType      String
  deviceId        String?
  device          Device?        @relation(fields: [deviceId], references: [deviceId])
  metric          String
  operator        RuleOperator
  threshold       Float
  level           AlertLevel
  category        SensorCategory
  messageTemplate String
  enabled         Boolean        @default(true)
  createdAt       DateTime       @default(now())

  @@index([buildingId, sensorType, enabled])
  @@map("alert_rules")
}

model Alert {
  id                  String     @id @default(uuid())
  alertCode           String     @unique
  buildingId          String
  deviceId            String
  device              Device     @relation(fields: [deviceId], references: [deviceId])
  ruleId              String
  level               AlertLevel
  category            SensorCategory
  message             String
  valueTriggered      Float
  thresholdConfigured Float
  occurrenceCount     Int        @default(1)
  lastOccurrenceAt    DateTime
  timestamp           DateTime
  acknowledged        Boolean    @default(false)
  acknowledgedBy      String?
  acknowledgedAt      DateTime?

  @@index([buildingId, acknowledged, level])
  @@index([deviceId, ruleId, acknowledged])
  @@map("alerts")
}

model MaintenanceTask {
  id          String     @id @default(uuid())
  buildingId  String
  description String
  status      TaskStatus @default(PENDING)
  dueDate     DateTime?
  completedAt DateTime?
  completedBy String?
  evidenceUrl String?
  isActive    Boolean    @default(true)
  createdAt   DateTime   @default(now())

  @@index([buildingId, status])
  @@map("maintenance_tasks")
}

model LoginAttempt {
  id        String   @id @default(uuid())
  email     String
  ip        String
  success   Boolean
  timestamp DateTime @default(now())

  @@index([email, timestamp])
  @@map("login_attempts")
}

model AuditLog {
  id         String    @id @default(uuid())
  actorType  ActorType
  actorId    String?
  action     String
  entityType String?
  entityId   String?
  context    Json?
  ip         String?
  timestamp  DateTime  @default(now())

  @@index([timestamp])
  @@map("audit_logs")
}

// Contador diario para generar alertCode = alrt-YYYYMMDD-NNNNN.
// El upsert atómico sobre la PK garantiza unicidad bajo concurrencia y el
// reinicio diario es automático (cada día es una fila nueva).
model AlertCounter {
  day     DateTime @id @db.Date
  counter Int      @default(0)

  @@map("alert_counters")
}
```

- [ ] **Step 4: Implementar el cliente y el helper de tests**

`src/repositories/prismaClient.js`:

```js
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

// Única instancia en todo el proceso. Ningún otro módulo debe hacer `new PrismaClient()`.
export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});
```

`tests/helpers/db.js`:

```js
import { prisma } from '../../src/repositories/prismaClient.js';

const TABLES = [
  'audit_logs', 'login_attempts', 'refresh_tokens', 'alerts', 'alert_rules',
  'readings', 'maintenance_tasks', 'devices', 'users', 'alert_counters',
];

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`
  );
}
```

- [ ] **Step 5: Generar la migración**

```bash
docker compose up -d db db-test
npx prisma migrate dev --name init
# Aplicar el mismo esquema a la base de pruebas:
DATABASE_URL=postgresql://gemelo:gemelo@localhost:5433/gemelo_test npx prisma migrate deploy
```

Añadir el script para no repetirlo cada vez:

```bash
npm pkg set scripts.test:setup="dotenv -e .env.test -- prisma migrate deploy"
npm pkg set scripts.db:migrate="prisma migrate dev"
```

Si `dotenv-cli` no está instalado, usar el prefijo `DATABASE_URL=... npx prisma migrate deploy` directamente.

- [ ] **Step 6: Ejecutar el test y verificar que pasa**

Run: `npx vitest run tests/integration/schema.test.js`
Expected: PASS — 2 tests. El segundo confirma que la restricción única `(deviceId, timestamp)` funciona, que es la base de la idempotencia del buffer offline.

- [ ] **Step 7: Commit**

```bash
git add prisma src/repositories tests
git commit -m "feat: esquema de base de datos y migración inicial"
```

---

## Task 3: Login con bcrypt, registro de intentos y bloqueo temporal

**Files:**
- Create: `src/repositories/user.repository.js`, `src/services/auth.service.js`, `src/controllers/auth.controller.js`, `src/routes/auth.routes.js`, `src/validators/auth.validators.js`, `src/middlewares/rateLimit.js`, `src/utils/jwt.js`
- Modify: `src/app.js` (montar `/api/v1/auth`)
- Test: `tests/integration/auth.login.test.js`

**Interfaces:**
- Consumes: `prisma`, `resetDb`, `AppError` y constructores, constantes `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MS`, `ACCESS_TOKEN_TTL`, `ACCESS_TOKEN_TTL_SECONDS`.
- Produces:
  - `userRepository.findByEmail(email)` → `Promise<User|null>`
  - `userRepository.registerLoginAttempt({ email, ip, success })` → `Promise<void>`
  - `userRepository.incrementFailedAttempts(userId)` → `Promise<User>`
  - `userRepository.resetFailedAttempts(userId)` → `Promise<void>`
  - `authService.login({ email, password, ip })` → `Promise<{ accessToken, user }>` (el refresh token se añade en Task 4)
  - `signAccessToken({ sub, role, buildingId })` → `string`
  - `verifyAccessToken(token)` → `{ sub, role, buildingId }` o lanza
  - Ruta `POST /api/v1/auth/login`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/auth.login.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';

const BUILDING = 'conjunto-los-robles-bogota';
const PASSWORD = 'Secreta123!';

beforeEach(async () => {
  await resetDb();
  await prisma.user.create({
    data: {
      email: 'admin@robles.co',
      passwordHash: bcrypt.hashSync(PASSWORD, 4),
      role: 'ADMIN',
      buildingId: BUILDING,
    },
  });
});

afterAll(async () => { await prisma.$disconnect(); });

const login = (body) => request(app).post('/api/v1/auth/login').send(body);

describe('POST /api/v1/auth/login', () => {
  it('devuelve un access token con credenciales válidas', async () => {
    const res = await login({ email: 'admin@robles.co', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(typeof res.body.access_token).toBe('string');
    expect(res.body.expires_in).toBe(900);
    expect(res.body.user.role).toBe('ADMIN');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('responde 422 si falta el password', async () => {
    const res = await login({ email: 'admin@robles.co' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('responde 401 genérico con password incorrecto', async () => {
    const res = await login({ email: 'admin@robles.co', password: 'incorrecta' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Credenciales inválidas');
  });

  it('responde 401 con el mismo mensaje si el email no existe (sin enumeración de usuarios)', async () => {
    const res = await login({ email: 'nadie@robles.co', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Credenciales inválidas');
  });

  it('registra cada intento en login_attempts', async () => {
    await login({ email: 'admin@robles.co', password: 'incorrecta' });
    await login({ email: 'admin@robles.co', password: PASSWORD });
    const attempts = await prisma.loginAttempt.findMany({ orderBy: { timestamp: 'asc' } });
    expect(attempts).toHaveLength(2);
    expect(attempts[0].success).toBe(false);
    expect(attempts[1].success).toBe(true);
  });

  it('bloquea la cuenta 15 minutos tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 5; i += 1) {
      await login({ email: 'admin@robles.co', password: 'incorrecta' });
    }
    const res = await login({ email: 'admin@robles.co', password: PASSWORD });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(res.body.error.details.retry_after).toBeGreaterThan(0);

    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });
    expect(user.lockedUntil).not.toBeNull();
  });

  it('reinicia el contador de fallos tras un login exitoso', async () => {
    await login({ email: 'admin@robles.co', password: 'incorrecta' });
    await login({ email: 'admin@robles.co', password: PASSWORD });
    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });
    expect(user.failedLoginAttempts).toBe(0);
  });
});
```

- [ ] **Step 2: Ejecutar los tests y verificar que fallan**

Run: `npx vitest run tests/integration/auth.login.test.js`
Expected: FAIL — todos con 404, porque la ruta aún no está montada.

- [ ] **Step 3: Implementar el repositorio de usuarios**

`src/repositories/user.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const userRepository = {
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),

  findById: (id) => prisma.user.findUnique({ where: { id } }),

  registerLoginAttempt: ({ email, ip, success }) =>
    prisma.loginAttempt.create({ data: { email, ip, success } }),

  incrementFailedAttempts: (userId) =>
    prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
    }),

  lockUntil: (userId, lockedUntil) =>
    prisma.user.update({ where: { id: userId }, data: { lockedUntil } }),

  resetFailedAttempts: (userId) =>
    prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    }),
};
```

- [ ] **Step 4: Implementar la utilidad de JWT**

`src/utils/jwt.js`:

```js
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ACCESS_TOKEN_TTL } from '../config/constants.js';
import { unauthorized } from './errors.js';

export function signAccessToken({ sub, role, buildingId }) {
  // role y buildingId viajan en el claim para no consultar la base en cada request.
  return jwt.sign({ role, buildingId }, env.JWT_SECRET, {
    subject: sub,
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw unauthorized('Token inválido o expirado');
  }
}
```

- [ ] **Step 5: Implementar el servicio de autenticación**

`src/services/auth.service.js`:

```js
import bcrypt from 'bcryptjs';
import { userRepository } from '../repositories/user.repository.js';
import { signAccessToken } from '../utils/jwt.js';
import { unauthorized, tooManyRequests } from '../utils/errors.js';
import { LOGIN_MAX_ATTEMPTS, LOGIN_LOCK_MS } from '../config/constants.js';

const CREDENCIALES_INVALIDAS = 'Credenciales inválidas';

export const authService = {
  async login({ email, password, ip }) {
    const user = await userRepository.findByEmail(email);

    // Mensaje idéntico exista o no el usuario: evita enumerar cuentas (RS-B06).
    if (!user || !user.isActive) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      throw unauthorized(CREDENCIALES_INVALIDAS);
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      const retryAfter = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
      throw tooManyRequests('Cuenta bloqueada temporalmente por intentos fallidos', {
        retry_after: retryAfter,
      });
    }

    const passwordOk = await bcrypt.compare(password, user.passwordHash);

    if (!passwordOk) {
      await userRepository.registerLoginAttempt({ email, ip, success: false });
      const updated = await userRepository.incrementFailedAttempts(user.id);
      if (updated.failedLoginAttempts >= LOGIN_MAX_ATTEMPTS) {
        await userRepository.lockUntil(user.id, new Date(Date.now() + LOGIN_LOCK_MS));
      }
      throw unauthorized(CREDENCIALES_INVALIDAS);
    }

    await userRepository.registerLoginAttempt({ email, ip, success: true });
    await userRepository.resetFailedAttempts(user.id);

    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, buildingId: user.buildingId }),
      user: { id: user.id, email: user.email, role: user.role, building_id: user.buildingId },
    };
  },
};
```

- [ ] **Step 6: Implementar validador, controlador, rate limit y rutas**

`src/validators/auth.validators.js`:

```js
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'El password es obligatorio'),
});
```

`src/middlewares/rateLimit.js`:

```js
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

// Límite por IP, complementario al bloqueo por usuario: el bloqueo por cuenta no
// detiene a alguien que rota emails desde la misma dirección.
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({
      error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiadas peticiones, intenta más tarde' },
    }),
});
```

El límite se eleva a 1000 en tests porque la suite de bloqueo por usuario hace seis logins seguidos y el límite por IP la haría fallar por la razón equivocada.

`src/controllers/auth.controller.js`:

```js
import { authService } from '../services/auth.service.js';
import { loginSchema } from '../validators/auth.validators.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../config/constants.js';

export const authController = {
  async login(req, res) {
    const { email, password } = loginSchema.parse(req.body);
    const { accessToken, user } = await authService.login({ email, password, ip: req.ip });
    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      user,
    });
  },
};
```

`src/routes/auth.routes.js`:

```js
import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { loginRateLimiter } from '../middlewares/rateLimit.js';

const router = Router();

router.post('/login', loginRateLimiter, authController.login);

export default router;
```

En `src/app.js`, añadir el import y montar la ruta justo antes de `app.use(notFoundHandler)`:

```js
import authRoutes from './routes/auth.routes.js';
// ...
app.use('/api/v1/auth', authRoutes);
```

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/auth.login.test.js`
Expected: PASS — 7 tests.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat: login con bcrypt, registro de intentos y bloqueo temporal"
```

---

## Task 4: Refresh rotativo, logout y middlewares de RBAC

**Files:**
- Create: `src/repositories/refreshToken.repository.js`, `src/middlewares/authenticate.js`, `src/middlewares/authorize.js`
- Modify: `src/services/auth.service.js`, `src/controllers/auth.controller.js`, `src/routes/auth.routes.js`, `src/validators/auth.validators.js`, `src/app.js`
- Test: `tests/integration/auth.refresh.test.js`, `tests/integration/rbac.test.js`, `tests/helpers/auth.js`

**Interfaces:**
- Consumes: todo lo de Task 3.
- Produces:
  - `authService.login(...)` ahora devuelve también `refreshToken`
  - `authService.refresh(rawToken)` → `Promise<{ accessToken, refreshToken }>`
  - `authService.logout(rawToken)` → `Promise<void>`
  - `authenticate` (middleware): pone `req.user = { id, role, buildingId }`
  - `authorize(...roles)` (middleware factory) → middleware que exige uno de esos roles
  - `hashToken(raw)` → `string` SHA-256 hex, exportado desde `src/utils/hash.js`
  - Helper de tests `loginAs(role)` → `Promise<string>` (access token)

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/helpers/auth.js`:

```js
import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';

export const BUILDING = 'conjunto-los-robles-bogota';
export const PASSWORD = 'Secreta123!';

export async function createUser(role, email = `${role.toLowerCase()}@robles.co`) {
  return prisma.user.create({
    data: { email, passwordHash: bcrypt.hashSync(PASSWORD, 4), role, buildingId: BUILDING },
  });
}

/** Crea el usuario si no existe y devuelve un access token para ese rol. */
export async function loginAs(role) {
  const email = `${role.toLowerCase()}@robles.co`;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) await createUser(role, email);
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  return res.body.access_token;
}
```

Crear `tests/integration/auth.refresh.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createUser, PASSWORD } from '../helpers/auth.js';

beforeEach(async () => {
  await resetDb();
  await createUser('ADMIN', 'admin@robles.co');
});
afterAll(async () => { await prisma.$disconnect(); });

async function loginRaw() {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@robles.co', password: PASSWORD });
  return res.body;
}

describe('refresh rotativo', () => {
  it('el login devuelve también un refresh token y lo persiste hasheado', async () => {
    const body = await loginRaw();
    expect(typeof body.refresh_token).toBe('string');
    const stored = await prisma.refreshToken.findMany();
    expect(stored).toHaveLength(1);
    // Nunca en claro: lo almacenado no puede ser igual al token entregado.
    expect(stored[0].tokenHash).not.toBe(body.refresh_token);
  });

  it('canjea un refresh válido por un par nuevo y revoca el anterior', async () => {
    const { refresh_token: first } = await loginRaw();
    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });

    expect(res.status).toBe(200);
    expect(typeof res.body.access_token).toBe('string');
    expect(res.body.refresh_token).not.toBe(first);

    const tokens = await prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });
    expect(tokens).toHaveLength(2);
    expect(tokens[0].revokedAt).not.toBeNull();
  });

  it('reutilizar un refresh ya revocado revoca toda la familia', async () => {
    const { refresh_token: first } = await loginRaw();
    await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });

    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });
    expect(res.status).toBe(401);

    const active = await prisma.refreshToken.findMany({ where: { revokedAt: null } });
    expect(active).toHaveLength(0);
  });

  it('el logout revoca el refresh token', async () => {
    const { access_token, refresh_token } = await loginRaw();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${access_token}`)
      .send({ refresh_token });

    expect(res.status).toBe(204);
    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refresh_token });
    expect(reuse.status).toBe(401);
  });

  it('rechaza un refresh token inventado', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: 'inventado' });
    expect(res.status).toBe(401);
  });
});
```

Crear `tests/integration/rbac.test.js`. Este archivo es el guardián permanente de RS-B03 y **se amplía en cada tarea que agregue rutas**:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs } from '../helpers/auth.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('deny-by-default', () => {
  it('rechaza con 401 una ruta protegida sin token', async () => {
    const res = await request(app).post('/api/v1/auth/logout').send({ refresh_token: 'x' });
    expect(res.status).toBe(401);
  });

  it('rechaza con 401 un token con firma inválida', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firmafalsa')
      .send({ refresh_token: 'x' });
    expect(res.status).toBe(401);
  });

  it('permite el login sin token (ruta en lista blanca)', async () => {
    const token = await loginAs('ADMIN');
    expect(typeof token).toBe('string');
  });
});
```

- [ ] **Step 2: Ejecutar los tests y verificar que fallan**

Run: `npx vitest run tests/integration/auth.refresh.test.js tests/integration/rbac.test.js`
Expected: FAIL — `refresh_token` es `undefined` y `/auth/refresh` responde 404.

- [ ] **Step 3: Implementar hashing de tokens y su repositorio**

`src/utils/hash.js`:

```js
import crypto from 'node:crypto';

/**
 * SHA-256 en hexadecimal. Se usa para refresh tokens y API keys de dispositivo:
 * ambos son valores aleatorios de alta entropía, así que no necesitan el coste
 * deliberado de bcrypt, y un hash rápido permite búsquedas indexadas directas.
 */
export const hashToken = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
```

`src/repositories/refreshToken.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const refreshTokenRepository = {
  create: ({ userId, tokenHash, familyId, expiresAt }) =>
    prisma.refreshToken.create({ data: { userId, tokenHash, familyId, expiresAt } }),

  findByHash: (tokenHash) => prisma.refreshToken.findUnique({ where: { tokenHash } }),

  revoke: (id) => prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } }),

  revokeFamily: (familyId) =>
    prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
};
```

- [ ] **Step 4: Extender el servicio de autenticación**

En `src/services/auth.service.js`, añadir los imports y las funciones nuevas, y devolver el refresh desde `login`:

```js
import crypto from 'node:crypto';
import { refreshTokenRepository } from '../repositories/refreshToken.repository.js';
import { hashToken, randomToken } from '../utils/hash.js';
import { REFRESH_TOKEN_TTL_DAYS } from '../config/constants.js';

async function issueRefreshToken(userId, familyId = crypto.randomUUID()) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await refreshTokenRepository.create({ userId, tokenHash: hashToken(raw), familyId, expiresAt });
  return raw;
}
```

Al final del `login` exitoso, reemplazar el `return` por:

```js
    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, buildingId: user.buildingId }),
      refreshToken: await issueRefreshToken(user.id),
      user: { id: user.id, email: user.email, role: user.role, building_id: user.buildingId },
    };
```

Y añadir al objeto `authService` los dos métodos nuevos:

```js
  async refresh(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (!stored) throw unauthorized('Refresh token inválido');

    // Reutilización de un token ya revocado: señal clásica de robo. Se corta
    // toda la familia, no solo este token.
    if (stored.revokedAt) {
      await refreshTokenRepository.revokeFamily(stored.familyId);
      throw unauthorized('Refresh token reutilizado; sesión revocada');
    }

    if (stored.expiresAt < new Date()) throw unauthorized('Refresh token expirado');

    const user = await userRepository.findById(stored.userId);
    if (!user || !user.isActive) throw unauthorized('Usuario inactivo');

    await refreshTokenRepository.revoke(stored.id);

    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role, buildingId: user.buildingId }),
      refreshToken: await issueRefreshToken(user.id, stored.familyId),
    };
  },

  async logout(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (stored && !stored.revokedAt) await refreshTokenRepository.revoke(stored.id);
  },
```

- [ ] **Step 5: Implementar los middlewares de autenticación y autorización**

`src/middlewares/authenticate.js`:

```js
import { verifyAccessToken } from '../utils/jwt.js';
import { unauthorized } from '../utils/errors.js';

// Rutas que NO exigen JWT. Cualquier ruta nueva queda protegida por omisión (RS-B03).
const PUBLIC_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/ingest',
]);

export function authenticate(req, res, next) {
  // originalUrl y no req.path: este middleware se monta sobre '/api/v1', y dentro
  // de un montaje req.path viene recortado ('/auth/login'), así que comparar
  // contra rutas absolutas nunca casaría y todo quedaría bloqueado.
  const ruta = req.originalUrl.split('?')[0].replace(/\/+$/, '');
  if (PUBLIC_PATHS.has(ruta)) return next();

  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized('Falta el token de acceso');

  const payload = verifyAccessToken(token);
  req.user = { id: payload.sub, role: payload.role, buildingId: payload.buildingId };
  return next();
}
```

`src/middlewares/authorize.js`:

```js
import { forbidden, unauthorized } from '../utils/errors.js';

/** Exige que req.user tenga uno de los roles indicados. */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) throw unauthorized('No autenticado');
    if (!roles.includes(req.user.role)) {
      throw forbidden('Tu rol no tiene permiso para acceder a este recurso');
    }
    return next();
  };
}
```

- [ ] **Step 6: Conectar rutas y el guard global**

En `src/validators/auth.validators.js` añadir:

```js
export const refreshSchema = z.object({
  refresh_token: z.string().min(1, 'El refresh token es obligatorio'),
});
```

En `src/controllers/auth.controller.js` añadir al objeto `authController`:

```js
  async refresh(req, res) {
    const { refresh_token: rawToken } = refreshSchema.parse(req.body);
    const { accessToken, refreshToken } = await authService.refresh(rawToken);
    res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
    });
  },

  async logout(req, res) {
    const { refresh_token: rawToken } = refreshSchema.parse(req.body);
    await authService.logout(rawToken);
    res.status(204).send();
  },
```

Actualizar también `login` para incluir `refresh_token: refreshToken` en la respuesta, y el import a `import { loginSchema, refreshSchema } from '../validators/auth.validators.js';`.

En `src/routes/auth.routes.js`:

```js
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
```

En `src/app.js`, montar el guard **antes** de las rutas de `/api/v1`:

```js
import { authenticate } from './middlewares/authenticate.js';
// ...
app.use('/api/v1', authenticate);
app.use('/api/v1/auth', authRoutes);
```

El orden importa: `authenticate` se registra sobre el prefijo `/api/v1` y consulta su propia lista blanca, de modo que cualquier router montado después nace protegido.

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run`
Expected: PASS — toda la suite, incluidos los 7 tests de login de la Task 3.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat: refresh token rotativo, logout y middlewares de RBAC"
```

---

## Task 5: Auditoría de acciones

**Files:**
- Create: `src/repositories/audit.repository.js`, `src/middlewares/auditLog.js`
- Modify: `src/app.js`
- Test: `tests/integration/audit.test.js`

**Interfaces:**
- Consumes: `prisma`, `authenticate` (para `req.user`).
- Produces:
  - `auditRepository.record({ actorType, actorId, action, entityType, entityId, context, ip })` → `Promise<void>`
  - `auditLog` (middleware): registra automáticamente toda petición mutante exitosa.
  - `req.audit = { action, entityType, entityId, context }` — cualquier controlador puede enriquecer el registro asignando este objeto.

Se implementa temprano, antes que las rutas de negocio, para que toda ruta creada de aquí en adelante quede auditada sin trabajo adicional.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/integration/audit.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs } from '../helpers/auth.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('auditoría', () => {
  it('registra una acción mutante exitosa con su actor', async () => {
    const token = await loginAs('ADMIN');
    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .send({ refresh_token: 'cualquiera' });

    const logs = await prisma.auditLog.findMany({ where: { action: { contains: 'logout' } } });
    expect(logs).toHaveLength(1);
    expect(logs[0].actorType).toBe('USER');
    expect(logs[0].actorId).toBe(user.id);
    expect(logs[0].ip).toBeTruthy();
  });

  it('no registra peticiones GET', async () => {
    await request(app).get('/health');
    const logs = await prisma.auditLog.findMany();
    expect(logs).toHaveLength(0);
  });

  it('no registra peticiones mutantes fallidas', async () => {
    await request(app).post('/api/v1/auth/login').send({ email: 'nadie@robles.co', password: 'x' });
    const logs = await prisma.auditLog.findMany();
    expect(logs).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

Run: `npx vitest run tests/integration/audit.test.js`
Expected: FAIL — el primer test encuentra 0 registros.

- [ ] **Step 3: Implementar el repositorio de auditoría**

`src/repositories/audit.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const auditRepository = {
  record: (entry) => prisma.auditLog.create({ data: entry }),

  list: ({ limit = 100 } = {}) =>
    prisma.auditLog.findMany({ orderBy: { timestamp: 'desc' }, take: limit }),
};
```

- [ ] **Step 4: Implementar el middleware**

`src/middlewares/auditLog.js`:

```js
import { auditRepository } from '../repositories/audit.repository.js';
import logger from '../utils/logger.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Registra en audit_logs toda petición mutante que termine con éxito (2xx).
 * Se engancha al evento 'finish' de la respuesta para conocer el status final
 * y para no añadir latencia a la respuesta del cliente.
 */
export function auditLog(req, res, next) {
  if (!MUTATING.has(req.method)) return next();

  res.on('finish', () => {
    if (res.statusCode >= 400) return;

    const entry = {
      actorType: req.user ? 'USER' : req.device ? 'DEVICE' : 'SYSTEM',
      actorId: req.user?.id ?? req.device?.deviceId ?? null,
      action: req.audit?.action ?? `${req.method} ${req.baseUrl}${req.path}`,
      entityType: req.audit?.entityType ?? null,
      entityId: req.audit?.entityId ?? null,
      context: req.audit?.context ?? null,
      ip: req.ip ?? null,
    };

    // La auditoría nunca debe tumbar una respuesta que ya salió bien.
    auditRepository.record(entry).catch((err) => logger.error({ err }, 'Fallo al auditar'));
  });

  return next();
}
```

- [ ] **Step 5: Montar el middleware y nombrar la acción de logout**

En `src/app.js`, después del guard `authenticate` y antes de montar los routers:

```js
import { auditLog } from './middlewares/auditLog.js';
// ...
app.use('/api/v1', authenticate);
app.use('/api/v1', auditLog);
app.use('/api/v1/auth', authRoutes);
```

En `src/controllers/auth.controller.js`, dentro de `logout`, antes del `res.status(204)`:

```js
    req.audit = { action: 'auth.logout', entityType: 'User', entityId: req.user?.id };
```

- [ ] **Step 6: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/audit.test.js`
Expected: PASS — 3 tests.

Nota: el primer test depende de que el listener `finish` haya corrido. Como `supertest` espera a que la respuesta termine y el `await` de la petición cede el turno del event loop, la escritura alcanza a completarse. Si el test resultara inestable, envolver la consulta en un `await new Promise((r) => setImmediate(r))` antes de leer `auditLog`.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: auditoría automática de acciones mutantes"
```

---

## Task 6: Autenticación de dispositivos por API key

**Files:**
- Create: `src/repositories/device.repository.js`, `src/middlewares/deviceAuth.js`
- Test: `tests/unit/deviceAuth.test.js`, `tests/helpers/devices.js`

**Interfaces:**
- Consumes: `hashToken`, `randomToken` de `src/utils/hash.js`; `prisma`.
- Produces:
  - `deviceRepository.findByApiKeyHash(hash)` → `Promise<Device|null>`
  - `deviceRepository.findByDeviceId(deviceId)` → `Promise<Device|null>`
  - `deviceRepository.listByBuilding(buildingId)` → `Promise<Device[]>`
  - `deviceRepository.updateLastKnown(deviceId, { lastValues, lastSeenAt, lastBatteryPct, firmwareVersion })` → `Promise<Device>`
  - `deviceAuth` (middleware): pone `req.device = Device`
  - Helper de tests `createDevice(overrides)` → `Promise<{ device, apiKey }>`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/helpers/devices.js`:

```js
import { prisma } from '../../src/repositories/prismaClient.js';
import { hashToken, randomToken } from '../../src/utils/hash.js';
import { BUILDING } from './auth.js';

/** Crea un device y devuelve también la API key en claro, que solo existe aquí. */
export async function createDevice(overrides = {}) {
  const apiKey = randomToken();
  const device = await prisma.device.create({
    data: {
      deviceId: 'sensor-accel-col-A1-p1',
      name: 'Acelerómetro columna A1',
      apiKeyHash: hashToken(apiKey),
      buildingId: BUILDING,
      sensorType: 'accelerometer_triaxial',
      category: 'structural',
      zone: 'columna-A1',
      unit: 'm/s2',
      ...overrides,
    },
  });
  return { device, apiKey };
}
```

Crear `tests/unit/deviceAuth.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { deviceAuth } from '../../src/middlewares/deviceAuth.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

/** Simula el trío (req, res, next) de Express para probar el middleware aislado. */
function fakeReq({ key, body }) {
  return { get: (h) => (h.toLowerCase() === 'x-device-key' ? key : undefined), body };
}
const run = (req) => new Promise((resolve, reject) => {
  deviceAuth(req, {}, (err) => (err ? reject(err) : resolve()));
});

describe('deviceAuth', () => {
  it('autentica con una API key válida y expone el device', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-accel-col-A1-p1' } });
    await run(req);
    expect(req.device.deviceId).toBe('sensor-accel-col-A1-p1');
  });

  it('rechaza con 401 si falta el header', async () => {
    await createDevice();
    await expect(run(fakeReq({ body: {} }))).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza con 401 una API key desconocida', async () => {
    await createDevice();
    const req = fakeReq({ key: 'clave-que-no-existe', body: { device_id: 'sensor-accel-col-A1-p1' } });
    await expect(run(req)).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza con 403 si el device_id del payload no es el del dispositivo autenticado', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-de-otro-vecino' } });
    await expect(run(req)).rejects.toMatchObject({ status: 403 });
  });

  it('rechaza con 403 si algún elemento del lote pertenece a otro dispositivo', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({
      key: apiKey,
      body: [
        { device_id: 'sensor-accel-col-A1-p1' },
        { device_id: 'sensor-de-otro-vecino' },
      ],
    });
    await expect(run(req)).rejects.toMatchObject({ status: 403 });
  });

  it('rechaza con 401 un dispositivo dado de baja', async () => {
    const { apiKey } = await createDevice({ isActive: false });
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-accel-col-A1-p1' } });
    await expect(run(req)).rejects.toMatchObject({ status: 401 });
  });
});
```

- [ ] **Step 2: Ejecutar los tests y verificar que fallan**

Run: `npx vitest run tests/unit/deviceAuth.test.js`
Expected: FAIL — `Cannot find module '../../src/middlewares/deviceAuth.js'`

- [ ] **Step 3: Implementar el repositorio de dispositivos**

`src/repositories/device.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const deviceRepository = {
  findByApiKeyHash: (apiKeyHash) => prisma.device.findUnique({ where: { apiKeyHash } }),

  findByDeviceId: (deviceId) => prisma.device.findUnique({ where: { deviceId } }),

  listByBuilding: (buildingId) =>
    prisma.device.findMany({
      where: { buildingId, isActive: true },
      orderBy: { deviceId: 'asc' },
    }),

  listByCategory: (buildingId, category) =>
    prisma.device.findMany({ where: { buildingId, category, isActive: true } }),

  updateLastKnown: (deviceId, data) => prisma.device.update({ where: { deviceId }, data }),
};
```

- [ ] **Step 4: Implementar el middleware**

`src/middlewares/deviceAuth.js`:

```js
import { deviceRepository } from '../repositories/device.repository.js';
import { hashToken } from '../utils/hash.js';
import { unauthorized, forbidden } from '../utils/errors.js';

/**
 * Autentica el Gateway por API key (RS-B04). La clave se guarda como SHA-256,
 * lo que permite resolver el dispositivo con un único lookup indexado en vez de
 * confiar primero en el device_id que viene en el cuerpo.
 */
export async function deviceAuth(req, res, next) {
  const rawKey = req.get('x-device-key');
  if (!rawKey) return next(unauthorized('Falta el header X-Device-Key'));

  const device = await deviceRepository.findByApiKeyHash(hashToken(rawKey));
  if (!device || !device.isActive) return next(unauthorized('API key de dispositivo inválida'));

  // Sin esta comprobación, un sensor con clave válida podría publicar lecturas
  // haciéndose pasar por cualquier otro sensor del conjunto.
  const payloads = Array.isArray(req.body) ? req.body : [req.body];
  const suplantacion = payloads.some(
    (p) => p?.device_id !== undefined && p.device_id !== device.deviceId
  );
  if (suplantacion) {
    return next(forbidden('El device_id del payload no corresponde al dispositivo autenticado'));
  }

  req.device = device;
  return next();
}
```

`deviceAuth` es `async`, y el test lo invoca resolviendo la promesa de `next`. En Express, `express-async-errors` (cargado en `app.js`) propaga el rechazo al `errorHandler`.

- [ ] **Step 5: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/unit/deviceAuth.test.js`
Expected: PASS — 6 tests.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: autenticación de dispositivos por API key SHA-256"
```

---

## Task 7: Ingesta de lecturas idempotente

**Files:**
- Create: `src/validators/ingest.validators.js`, `src/repositories/reading.repository.js`, `src/services/ingest.service.js`, `src/controllers/ingest.controller.js`, `src/routes/ingest.routes.js`
- Modify: `src/app.js`
- Test: `tests/integration/ingest.test.js`

**Interfaces:**
- Consumes: `deviceAuth`, `deviceRepository`, `createDevice` (helper), constantes `INGEST_MAX_BATCH`, `INGEST_FUTURE_SKEW_MS`, `INGEST_MAX_AGE_MS`.
- Produces:
  - `readingSchema` (zod) y `ingestPayloadSchema` (objeto o arreglo)
  - `readingRepository.createMany(rows)` → `Promise<{ count: number }>`
  - `readingRepository.findRange({ deviceId, desde, hasta, limit })` → `Promise<Reading[]>`
  - `ingestService.ingest({ device, payloads })` → `Promise<{ accepted, duplicates, alertsGenerated }>`
  - Ruta `POST /api/v1/ingest`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/ingest.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { BUILDING } from '../helpers/auth.js';

let apiKey;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
});
afterAll(async () => { await prisma.$disconnect(); });

const payload = (over = {}) => ({
  device_id: 'sensor-accel-col-A1-p1',
  building_id: BUILDING,
  timestamp: new Date().toISOString(),
  sensor_type: 'accelerometer_triaxial',
  unit: 'm/s2',
  values: { x: 0.0023, y: 0.0018, z: 9.8102 },
  battery_pct: 87,
  firmware_version: '1.4.2',
  ...over,
});

const post = (body) => request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send(body);

describe('POST /api/v1/ingest', () => {
  it('acepta una lectura válida y la persiste', async () => {
    const res = await post(payload());
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ accepted: 1, duplicates: 0 });

    const readings = await prisma.reading.findMany();
    expect(readings).toHaveLength(1);
    expect(readings[0].values).toEqual({ x: 0.0023, y: 0.0018, z: 9.8102 });
  });

  it('actualiza el último valor conocido del sensor', async () => {
    const ts = new Date().toISOString();
    await post(payload({ timestamp: ts }));

    const device = await prisma.device.findUnique({ where: { deviceId: 'sensor-accel-col-A1-p1' } });
    expect(device.lastValues).toEqual({ x: 0.0023, y: 0.0018, z: 9.8102 });
    expect(device.lastBatteryPct).toBe(87);
    expect(device.firmwareVersion).toBe('1.4.2');
    expect(device.lastSeenAt.toISOString()).toBe(ts);
  });

  it('ignora una lectura repetida en vez de duplicarla', async () => {
    const body = payload();
    await post(body);
    const res = await post(body);

    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ accepted: 0, duplicates: 1 });
    expect(await prisma.reading.count()).toBe(1);
  });

  it('acepta un lote y reporta cuántas entraron', async () => {
    const base = Date.now();
    const lote = [0, 1, 2].map((i) =>
      payload({ timestamp: new Date(base + i * 1000).toISOString() })
    );
    const res = await post(lote);

    expect(res.body.accepted).toBe(3);
    expect(await prisma.reading.count()).toBe(3);
  });

  it('responde 422 si el timestamp no es ISO-8601 UTC', async () => {
    const res = await post(payload({ timestamp: '24/06/2025 14:32' }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('responde 422 si faltan los values', async () => {
    const res = await post(payload({ values: undefined }));
    expect(res.status).toBe(422);
  });

  it('responde 422 si el timestamp está demasiado en el futuro', async () => {
    const futuro = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const res = await post(payload({ timestamp: futuro }));
    expect(res.status).toBe(422);
  });

  it('responde 422 si la lectura tiene más de 7 días', async () => {
    const viejo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const res = await post(payload({ timestamp: viejo }));
    expect(res.status).toBe(422);
  });

  it('acepta una lectura de 3 días de antigüedad (buffer offline del Gateway)', async () => {
    const hace3d = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const res = await post(payload({ timestamp: hace3d }));
    expect(res.status).toBe(202);
    expect(res.body.accepted).toBe(1);
  });

  it('responde 422 si el sensor_type no coincide con el registrado para el dispositivo', async () => {
    const res = await post(payload({ sensor_type: 'co2' }));
    expect(res.status).toBe(422);
  });

  it('responde 422 si el lote supera 500 elementos', async () => {
    const base = Date.now();
    const lote = Array.from({ length: 501 }, (_, i) =>
      payload({ timestamp: new Date(base + i * 1000).toISOString() })
    );
    const res = await post(lote);
    expect(res.status).toBe(422);
  });

  it('responde 401 sin el header X-Device-Key', async () => {
    const res = await request(app).post('/api/v1/ingest').send(payload());
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Ejecutar los tests y verificar que fallan**

Run: `npx vitest run tests/integration/ingest.test.js`
Expected: FAIL — 404 en todos, la ruta no existe.

- [ ] **Step 3: Implementar el validador**

`src/validators/ingest.validators.js`:

```js
import { z } from 'zod';
import { INGEST_MAX_BATCH, INGEST_FUTURE_SKEW_MS, INGEST_MAX_AGE_MS } from '../config/constants.js';

export const readingSchema = z.object({
  device_id: z.string().min(1),
  building_id: z.string().min(1),
  // .datetime() sin opciones exige sufijo Z: fuerza UTC, tal como pide RF-B01.3.
  timestamp: z.string().datetime({ message: 'timestamp debe ser ISO-8601 en UTC (sufijo Z)' }),
  sensor_type: z.string().min(1),
  unit: z.string().min(1),
  values: z.record(z.string(), z.number()).refine((v) => Object.keys(v).length > 0, {
    message: 'values no puede estar vacío',
  }),
  battery_pct: z.number().int().min(0).max(100).optional(),
  firmware_version: z.string().optional(),
}).superRefine((data, ctx) => {
  const ts = new Date(data.timestamp).getTime();
  const ahora = Date.now();

  if (ts > ahora + INGEST_FUTURE_SKEW_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['timestamp'],
      message: 'El timestamp está demasiado en el futuro (máx. 5 minutos de desfase de reloj)',
    });
  }

  // Se aceptan lecturas viejas hasta 7 días: es el contrato del buffer offline
  // del Gateway. Más allá se rechazan por considerarse no reconciliables.
  if (ts < ahora - INGEST_MAX_AGE_MS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['timestamp'],
      message: 'El timestamp tiene más de 7 días de antigüedad',
    });
  }
});

export const ingestPayloadSchema = z.union([
  readingSchema,
  z.array(readingSchema).min(1).max(INGEST_MAX_BATCH, {
    message: `Un lote no puede superar ${INGEST_MAX_BATCH} lecturas`,
  }),
]);
```

- [ ] **Step 4: Implementar el repositorio de lecturas**

`src/repositories/reading.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const readingRepository = {
  /** skipDuplicates apoya la restricción única (deviceId, timestamp): el Gateway
   *  que reintenta tras estar offline no genera filas repetidas. */
  createMany: (rows) => prisma.reading.createMany({ data: rows, skipDuplicates: true }),

  findRange: ({ deviceId, desde, hasta, limit = 1000 }) =>
    prisma.reading.findMany({
      where: {
        deviceId,
        timestamp: {
          ...(desde ? { gte: desde } : {}),
          ...(hasta ? { lte: hasta } : {}),
        },
      },
      orderBy: { timestamp: 'asc' },
      take: limit,
      // id es BigInt y no serializa a JSON; nunca sale del repositorio.
      select: { deviceId: true, timestamp: true, unit: true, values: true, batteryPct: true },
    }),

  sumMetricInRange: ({ deviceIds, metric, desde, hasta }) =>
    prisma.$queryRaw`
      SELECT "deviceId", SUM((values ->> ${metric})::numeric) AS total
      FROM readings
      WHERE "deviceId" = ANY(${deviceIds})
        AND timestamp >= ${desde}
        AND timestamp < ${hasta}
      GROUP BY "deviceId"
    `,
};
```

- [ ] **Step 5: Implementar el servicio de ingesta**

`src/services/ingest.service.js`:

```js
import { readingRepository } from '../repositories/reading.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { unprocessable } from '../utils/errors.js';

export const ingestService = {
  async ingest({ device, payloads }) {
    const desalineado = payloads.find((p) => p.sensor_type !== device.sensorType);
    if (desalineado) {
      throw unprocessable(
        `El sensor_type "${desalineado.sensor_type}" no coincide con el registrado para ${device.deviceId} ("${device.sensorType}")`
      );
    }

    const rows = payloads.map((p) => ({
      deviceId: device.deviceId,
      timestamp: new Date(p.timestamp),
      unit: p.unit,
      values: p.values,
      batteryPct: p.battery_pct ?? null,
    }));

    const { count } = await readingRepository.createMany(rows);

    // El "último valor conocido" es el de la lectura más reciente del lote,
    // no el del último elemento del arreglo: el Gateway puede enviarlas desordenadas.
    const masReciente = payloads.reduce((a, b) =>
      new Date(a.timestamp) >= new Date(b.timestamp) ? a : b
    );

    await deviceRepository.updateLastKnown(device.deviceId, {
      lastValues: masReciente.values,
      lastSeenAt: new Date(masReciente.timestamp),
      lastBatteryPct: masReciente.battery_pct ?? null,
      firmwareVersion: masReciente.firmware_version ?? device.firmwareVersion,
    });

    // La evaluación de reglas se conecta en la Task 8.
    return { accepted: count, duplicates: payloads.length - count, alertsGenerated: 0 };
  },
};
```

- [ ] **Step 6: Implementar controlador y rutas**

`src/controllers/ingest.controller.js`:

```js
import { ingestService } from '../services/ingest.service.js';
import { ingestPayloadSchema } from '../validators/ingest.validators.js';

export const ingestController = {
  async ingest(req, res) {
    const parsed = ingestPayloadSchema.parse(req.body);
    const payloads = Array.isArray(parsed) ? parsed : [parsed];

    const result = await ingestService.ingest({ device: req.device, payloads });

    req.audit = {
      action: 'reading.ingest',
      entityType: 'Device',
      entityId: req.device.deviceId,
      context: { accepted: result.accepted, duplicates: result.duplicates },
    };

    res.status(202).json({
      accepted: result.accepted,
      duplicates: result.duplicates,
      alerts_generated: result.alertsGenerated,
    });
  },
};
```

`src/routes/ingest.routes.js`:

```js
import { Router } from 'express';
import { deviceAuth } from '../middlewares/deviceAuth.js';
import { ingestController } from '../controllers/ingest.controller.js';

const router = Router();

router.post('/', deviceAuth, ingestController.ingest);

export default router;
```

En `src/app.js`, montar junto a las demás rutas:

```js
import ingestRoutes from './routes/ingest.routes.js';
// ...
app.use('/api/v1/ingest', ingestRoutes);
```

`/api/v1/ingest` ya está en la lista blanca de `authenticate` (Task 4), porque usa autenticación de dispositivo en vez de JWT.

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/ingest.test.js`
Expected: PASS — 12 tests.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat: ingesta de lecturas idempotente con validación estricta"
```

---

## Task 8: Motor de reglas y generación de alertas con deduplicación

**Files:**
- Create: `src/repositories/alertRule.repository.js`, `src/repositories/alert.repository.js`, `src/services/rules.service.js`, `src/services/alerts.service.js`, `src/utils/alertCode.js`, `src/events/bus.js`
- Modify: `src/services/ingest.service.js`
- Test: `tests/unit/rules.service.test.js`, `tests/integration/alerts.engine.test.js`, `tests/helpers/rules.js`

**Interfaces:**
- Consumes: `deviceRepository`, `prisma`, helper `createDevice`.
- Produces:
  - `extractMetric(values, metric)` → `number | null` (named export de `rules.service.js`)
  - `crossesThreshold(value, operator, threshold)` → `boolean`
  - `renderMessage(template, { device, value, threshold, unit })` → `string`
  - `rulesService.evaluate({ device, payload })` → `Promise<{ created: Alert[] }>`
  - `alertRuleRepository.findApplicable({ buildingId, sensorType, deviceId })` → `Promise<AlertRule[]>`
  - `alertRepository.findActive({ deviceId, ruleId })` → `Promise<Alert|null>`
  - `alertRepository.list({ buildingId, level, acknowledged })` → `Promise<Alert[]>`
  - `alertRepository.findById(id)` → `Promise<Alert|null>`
  - `alertRepository.findByCode(alertCode)` → `Promise<Alert|null>`
  - `alertRepository.acknowledge(id, userId)` → `Promise<Alert>`
  - `alertsService.acknowledge({ alertCode, userId, buildingId })` → `Promise<Alert>`
  - `alertsService.createOrUpdate({ device, rule, value, timestamp })` → `Promise<{ alert, created: boolean }>`
  - `generateAlertCode(tx, date)` → `Promise<string>` con formato `alrt-YYYYMMDD-NNNNN`
  - Helper de tests `createRule(overrides)` → `Promise<AlertRule>`

- [ ] **Step 1: Escribir los tests unitarios que fallan**

Crear `tests/unit/rules.service.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { extractMetric, crossesThreshold, renderMessage } from '../../src/services/rules.service.js';

describe('extractMetric', () => {
  it('devuelve el valor de la llave nombrada', () => {
    expect(extractMetric({ ppm: 620 }, 'ppm')).toBe(620);
  });

  it('calcula la norma euclidiana para metric = "magnitude"', () => {
    expect(extractMetric({ x: 3, y: 4, z: 0 }, 'magnitude')).toBeCloseTo(5, 10);
  });

  it('ignora llaves no numéricas al calcular magnitude', () => {
    expect(extractMetric({ x: 3, y: 4 }, 'magnitude')).toBeCloseTo(5, 10);
  });

  it('devuelve null si la llave no existe', () => {
    expect(extractMetric({ x: 1 }, 'mm')).toBeNull();
  });

  it('devuelve null si el valor no es numérico', () => {
    expect(extractMetric({ mm: 'alto' }, 'mm')).toBeNull();
  });
});

describe('crossesThreshold', () => {
  it('gt cruza cuando el valor supera el umbral', () => {
    expect(crossesThreshold(0.3, 'gt', 0.2)).toBe(true);
    expect(crossesThreshold(0.2, 'gt', 0.2)).toBe(false);
  });

  it('lt cruza cuando el valor queda por debajo del umbral', () => {
    expect(crossesThreshold(15, 'lt', 20)).toBe(true);
    expect(crossesThreshold(20, 'lt', 20)).toBe(false);
  });
});

describe('renderMessage', () => {
  it('sustituye los marcadores de la plantilla', () => {
    const msg = renderMessage('Fisura {device}: apertura {value}{unit} supera {threshold}{unit}', {
      device: 'sensor-crackmeter-viga-B2',
      value: 0.3,
      threshold: 0.2,
      unit: 'mm',
    });
    expect(msg).toBe('Fisura sensor-crackmeter-viga-B2: apertura 0.3mm supera 0.2mm');
  });

  it('deja intactos los marcadores desconocidos', () => {
    expect(renderMessage('Hola {otro}', { device: 'x' })).toBe('Hola {otro}');
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/unit/rules.service.test.js`
Expected: FAIL — `Cannot find module '../../src/services/rules.service.js'`

- [ ] **Step 3: Implementar las funciones puras del motor**

`src/services/rules.service.js`. En este paso el archivo contiene **solo funciones puras**, sin ningún import: así los tests unitarios corren sin tocar la base de datos. La función `evaluate`, con sus imports, se añade en el Step 8.

```js
/**
 * Reduce el objeto `values` a un escalar comparable.
 * - "magnitude": norma euclidiana de todas las componentes numéricas (vectores triaxiales).
 * - cualquier otro valor: la llave con ese nombre.
 * Devuelve null si no hay un número que comparar.
 */
export function extractMetric(values, metric) {
  if (!values || typeof values !== 'object') return null;

  if (metric === 'magnitude') {
    const componentes = Object.values(values).filter((v) => typeof v === 'number');
    if (componentes.length === 0) return null;
    return Math.sqrt(componentes.reduce((acc, v) => acc + v * v, 0));
  }

  const valor = values[metric];
  return typeof valor === 'number' ? valor : null;
}

export function crossesThreshold(value, operator, threshold) {
  return operator === 'gt' ? value > threshold : value < threshold;
}

export function renderMessage(template, { device, value, threshold, unit }) {
  const reemplazos = { device, value, threshold, unit };
  return template.replace(/\{(device|value|threshold|unit)\}/g, (match, clave) =>
    reemplazos[clave] === undefined ? match : String(reemplazos[clave])
  );
}
```

- [ ] **Step 4: Ejecutar los tests unitarios y verificar que pasan**

Run: `npx vitest run tests/unit/rules.service.test.js`
Expected: PASS — 9 tests. El archivo no importa nada todavía, así que estas pruebas no requieren base de datos ni servidor.

- [ ] **Step 5: Escribir el test de integración del motor**

Crear `tests/helpers/rules.js`:

```js
import { prisma } from '../../src/repositories/prismaClient.js';
import { BUILDING } from './auth.js';

export function createRule(overrides = {}) {
  return prisma.alertRule.create({
    data: {
      buildingId: BUILDING,
      sensorType: 'accelerometer_triaxial',
      deviceId: null,
      metric: 'magnitude',
      operator: 'gt',
      threshold: 10.5,
      level: 'WARNING',
      category: 'structural',
      messageTemplate: 'Vibración en {device}: {value} supera {threshold} {unit}',
      enabled: true,
      ...overrides,
    },
  });
}
```

Crear `tests/integration/alerts.engine.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { BUILDING } from '../helpers/auth.js';

let apiKey;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
});
afterAll(async () => { await prisma.$disconnect(); });

const payload = (z, tsOffset = 0) => ({
  device_id: 'sensor-accel-col-A1-p1',
  building_id: BUILDING,
  timestamp: new Date(Date.now() + tsOffset).toISOString(),
  sensor_type: 'accelerometer_triaxial',
  unit: 'm/s2',
  values: { x: 0, y: 0, z },
});

const post = (body) => request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send(body);

describe('motor de reglas', () => {
  it('no genera alerta cuando la lectura no cruza el umbral', async () => {
    await createRule();
    const res = await post(payload(9.81));
    expect(res.body.alerts_generated).toBe(0);
    expect(await prisma.alert.count()).toBe(0);
  });

  it('genera una alerta cuando la lectura cruza el umbral', async () => {
    await createRule();
    const res = await post(payload(12.0));

    expect(res.body.alerts_generated).toBe(1);
    const alerta = await prisma.alert.findFirst();
    expect(alerta.level).toBe('WARNING');
    expect(alerta.category).toBe('structural');
    expect(alerta.valueTriggered).toBeCloseTo(12.0, 6);
    expect(alerta.thresholdConfigured).toBe(10.5);
    expect(alerta.acknowledged).toBe(false);
    expect(alerta.message).toContain('sensor-accel-col-A1-p1');
    expect(alerta.alertCode).toMatch(/^alrt-\d{8}-\d{5}$/);
  });

  it('no duplica: una segunda lectura sobre el umbral incrementa el contador', async () => {
    await createRule();
    await post(payload(12.0, 0));
    const res = await post(payload(13.0, 1000));

    expect(res.body.alerts_generated).toBe(0);
    expect(await prisma.alert.count()).toBe(1);

    const alerta = await prisma.alert.findFirst();
    expect(alerta.occurrenceCount).toBe(2);
    expect(alerta.valueTriggered).toBeCloseTo(13.0, 6);
  });

  it('crea una alerta nueva si la anterior ya fue reconocida', async () => {
    await createRule();
    await post(payload(12.0, 0));
    await prisma.alert.updateMany({ data: { acknowledged: true, acknowledgedAt: new Date() } });

    const res = await post(payload(12.5, 1000));
    expect(res.body.alerts_generated).toBe(1);
    expect(await prisma.alert.count()).toBe(2);
  });

  it('evalúa varias reglas del mismo sensor de forma independiente', async () => {
    await createRule({ threshold: 10.5, level: 'WARNING' });
    await createRule({ threshold: 11.5, level: 'CRITICAL' });

    const res = await post(payload(12.0));
    expect(res.body.alerts_generated).toBe(2);

    const niveles = (await prisma.alert.findMany()).map((a) => a.level).sort();
    expect(niveles).toEqual(['CRITICAL', 'WARNING']);
  });

  it('ignora las reglas deshabilitadas', async () => {
    await createRule({ enabled: false });
    const res = await post(payload(12.0));
    expect(res.body.alerts_generated).toBe(0);
  });

  it('aplica una regla específica de dispositivo además de las del tipo', async () => {
    await createRule({ deviceId: 'sensor-accel-col-A1-p1', threshold: 11.0, level: 'CRITICAL' });
    const res = await post(payload(12.0));
    expect(res.body.alerts_generated).toBe(1);
    expect((await prisma.alert.findFirst()).level).toBe('CRITICAL');
  });

  it('omite sin fallar una regla cuya métrica no existe en el payload', async () => {
    await createRule({ metric: 'mm' });
    const res = await post(payload(12.0));
    expect(res.status).toBe(202);
    expect(res.body.alerts_generated).toBe(0);
  });

  it('numera los alertCode de forma correlativa dentro del mismo día', async () => {
    await createRule({ threshold: 10.5, level: 'WARNING' });
    await createRule({ threshold: 11.5, level: 'CRITICAL' });
    await post(payload(12.0));

    const codigos = (await prisma.alert.findMany()).map((a) => a.alertCode).sort();
    const sufijos = codigos.map((c) => Number(c.split('-')[2]));
    expect(sufijos).toEqual([1, 2]);
  });
});
```

- [ ] **Step 6: Ejecutar y verificar que falla**

Run: `npx vitest run tests/integration/alerts.engine.test.js`
Expected: FAIL — `alerts_generated` siempre 0 y no se crea ninguna alerta.

- [ ] **Step 7: Implementar repositorios, código de alerta y servicio de alertas**

`src/repositories/alertRule.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const alertRuleRepository = {
  /** Reglas del tipo de sensor (deviceId nulo) más las específicas de este dispositivo. */
  findApplicable: ({ buildingId, sensorType, deviceId }) =>
    prisma.alertRule.findMany({
      where: {
        buildingId,
        sensorType,
        enabled: true,
        OR: [{ deviceId: null }, { deviceId }],
      },
    }),
};
```

`src/utils/alertCode.js`:

```js
/**
 * Genera alertCode con formato alrt-YYYYMMDD-NNNNN.
 * El upsert atómico sobre la clave primaria `day` garantiza correlatividad bajo
 * concurrencia; cada día estrena fila, así que el reinicio diario es automático
 * y no requiere ningún job de mantenimiento.
 * Debe ejecutarse dentro de la misma transacción que crea la alerta.
 */
export async function generateAlertCode(tx, date = new Date()) {
  const dia = date.toISOString().slice(0, 10); // YYYY-MM-DD

  const filas = await tx.$queryRaw`
    INSERT INTO alert_counters (day, counter)
    VALUES (${dia}::date, 1)
    ON CONFLICT (day) DO UPDATE SET counter = alert_counters.counter + 1
    RETURNING counter
  `;

  const contador = Number(filas[0].counter);
  return `alrt-${dia.replaceAll('-', '')}-${String(contador).padStart(5, '0')}`;
}
```

`src/repositories/alert.repository.js`:

```js
import { prisma } from './prismaClient.js';
import { generateAlertCode } from '../utils/alertCode.js';

export const alertRepository = {
  findActive: ({ deviceId, ruleId }) =>
    prisma.alert.findFirst({ where: { deviceId, ruleId, acknowledged: false } }),

  // El frontend solo conoce el código público; el UUID interno nunca sale de la base.
  findByCode: (alertCode) => prisma.alert.findUnique({ where: { alertCode } }),

  /** Crea la alerta y su código correlativo en una sola transacción. */
  create: (data) =>
    prisma.$transaction(async (tx) => {
      const alertCode = await generateAlertCode(tx, data.timestamp);
      return tx.alert.create({ data: { ...data, alertCode } });
    }),

  bumpOccurrence: ({ id, valueTriggered, lastOccurrenceAt }) =>
    prisma.alert.update({
      where: { id },
      data: { occurrenceCount: { increment: 1 }, valueTriggered, lastOccurrenceAt },
    }),

  list: ({ buildingId, level, acknowledged }) =>
    prisma.alert.findMany({
      where: {
        buildingId,
        ...(level ? { level } : {}),
        ...(acknowledged === undefined ? {} : { acknowledged }),
      },
      orderBy: { timestamp: 'desc' },
      take: 500,
    }),

  countActiveByLevel: ({ buildingId, category }) =>
    prisma.alert.groupBy({
      by: ['level'],
      where: { buildingId, acknowledged: false, ...(category ? { category } : {}) },
      _count: { _all: true },
    }),

  listActive: ({ buildingId, category }) =>
    prisma.alert.findMany({
      where: { buildingId, acknowledged: false, ...(category ? { category } : {}) },
      orderBy: { timestamp: 'desc' },
    }),

  findById: (id) => prisma.alert.findUnique({ where: { id } }),

  acknowledge: (id, userId) =>
    prisma.alert.update({
      where: { id },
      data: { acknowledged: true, acknowledgedBy: userId, acknowledgedAt: new Date() },
    }),

  listInRange: ({ buildingId, category, desde, hasta }) =>
    prisma.alert.findMany({
      where: {
        buildingId,
        ...(category ? { category } : {}),
        timestamp: { gte: desde, lte: hasta },
      },
      orderBy: { timestamp: 'asc' },
    }),
};
```

`src/services/alerts.service.js`:

```js
import { alertRepository } from '../repositories/alert.repository.js';
import { renderMessage } from './rules.service.js';
import { bus, EVENTS } from '../events/bus.js';
import { notFound } from '../utils/errors.js';

export const alertsService = {
  /**
   * Deduplicación (RF-B03, sección 7.2 del spec): mientras exista una alerta sin
   * reconocer para el mismo par (device, rule) no se crea otra. Sin esto, un
   * sensor que reporta cada 10 s por encima del umbral generaría 8.640 alertas al día.
   */
  async createOrUpdate({ device, rule, value, timestamp }) {
    const activa = await alertRepository.findActive({
      deviceId: device.deviceId,
      ruleId: rule.id,
    });

    if (activa) {
      const alert = await alertRepository.bumpOccurrence({
        id: activa.id,
        valueTriggered: value,
        lastOccurrenceAt: timestamp,
      });
      return { alert, created: false };
    }

    const alert = await alertRepository.create({
      buildingId: device.buildingId,
      deviceId: device.deviceId,
      ruleId: rule.id,
      level: rule.level,
      category: rule.category,
      message: renderMessage(rule.messageTemplate, {
        device: device.deviceId,
        value,
        threshold: rule.threshold,
        unit: device.unit,
      }),
      valueTriggered: value,
      thresholdConfigured: rule.threshold,
      timestamp,
      lastOccurrenceAt: timestamp,
    });

    // El servicio no conoce Socket.io: solo publica. El suscriptor de la Task 9
    // es quien traduce esto a una emisión.
    bus.emit(EVENTS.ALERT_CREATED, alert);

    return { alert, created: true };
  },

  list: ({ buildingId, level, acknowledged }) =>
    alertRepository.list({ buildingId, level, acknowledged }),

  /** Resuelve por el alert_id público (alrt-YYYYMMDD-NNNNN), no por el UUID interno. */
  async acknowledge({ alertCode, userId, buildingId }) {
    const alerta = await alertRepository.findByCode(alertCode);
    if (!alerta || alerta.buildingId !== buildingId) throw notFound('Alerta no encontrada');
    if (alerta.acknowledged) return alerta;
    return alertRepository.acknowledge(alerta.id, userId);
  },
};
```

Crear también el bus, del que depende este servicio (`src/events/bus.js`):

```js
import { EventEmitter } from 'node:events';

export const EVENTS = { ALERT_CREATED: 'alert.created' };

/** Bus de proceso. Desacopla los servicios de cualquier transporte concreto. */
export const bus = new EventEmitter();
```

- [ ] **Step 8: Completar la evaluación en el motor de reglas**

Añadir al principio de `src/services/rules.service.js` los imports que faltaban:

```js
import { alertRuleRepository } from '../repositories/alertRule.repository.js';
import { alertsService } from './alerts.service.js';
import logger from '../utils/logger.js';
```

Y al final del archivo, la evaluación:

```js
export const rulesService = {
  /** Evalúa una lectura contra todas las reglas aplicables. */
  async evaluate({ device, payload }) {
    const reglas = await alertRuleRepository.findApplicable({
      buildingId: device.buildingId,
      sensorType: device.sensorType,
      deviceId: device.deviceId,
    });

    const timestamp = new Date(payload.timestamp);
    const creadas = [];

    for (const regla of reglas) {
      const valor = extractMetric(payload.values, regla.metric);

      if (valor === null) {
        // Métrica ausente: es un desajuste de configuración, no un error de la
        // lectura. Se advierte y se sigue con las demás reglas.
        logger.warn(
          { deviceId: device.deviceId, metric: regla.metric, ruleId: regla.id },
          'La métrica configurada no existe en el payload; regla omitida'
        );
        continue;
      }

      if (!crossesThreshold(valor, regla.operator, regla.threshold)) continue;

      const { alert, created } = await alertsService.createOrUpdate({
        device, rule: regla, value: valor, timestamp,
      });
      if (created) creadas.push(alert);
    }

    return { created: creadas };
  },
};
```

- [ ] **Step 9: Conectar el motor a la ingesta**

En `src/services/ingest.service.js`, importar `rulesService` y reemplazar el `return` final:

```js
import { rulesService } from './rules.service.js';
// ...
    let alertsGenerated = 0;
    for (const p of payloads) {
      const { created } = await rulesService.evaluate({ device, payload: p });
      alertsGenerated += created.length;
    }

    return { accepted: count, duplicates: payloads.length - count, alertsGenerated };
```

Se evalúa cada payload en secuencia y no en paralelo: la deduplicación consulta y escribe la misma fila de alerta, y ejecutarlas concurrentemente produciría alertas duplicadas.

- [ ] **Step 10: Ejecutar toda la suite**

Run: `npx vitest run`
Expected: PASS — incluidos los 9 tests del motor y los 12 de ingesta.

- [ ] **Step 11: Commit**

```bash
git add src tests
git commit -m "feat: motor de reglas de umbral con deduplicación de alertas"
```

---

## Task 9: Event bus, Socket.io y emisión de alertas en tiempo real

**Files:**
- Create: `src/realtime/socket.js`, `src/events/subscribers/alertSocket.js`, `src/utils/serializers.js`
- Modify: `src/server.js`
- Test: `tests/integration/realtime.test.js`

**Interfaces:**
- Consumes: `bus`, `EVENTS`, `verifyAccessToken`, `alertsService`.
- Produces:
  - `initSocket(httpServer)` → `Server` de Socket.io (named export)
  - `getIo()` → `Server` o `null`
  - `registerAlertSubscriber()` → suscribe el bus al transporte (idempotente)
  - `serializeAlert(alert, role)` → objeto en `snake_case`; para `RESIDENTE` omite `value_triggered` y `threshold_configured`
  - Salas: `building:{buildingId}:admin` y `building:{buildingId}:residente`
  - Evento cliente: `alert:new`

- [ ] **Step 1: Instalar el cliente de pruebas y escribir el test que falla**

```bash
npm i -D socket.io-client
```

Crear `tests/integration/realtime.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import app from '../../src/app.js';
import { initSocket } from '../../src/realtime/socket.js';
import { registerAlertSubscriber } from '../../src/events/subscribers/alertSocket.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let server; let url; let apiKey; let clients = [];

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  server = http.createServer(app);
  initSocket(server);
  registerAlertSubscriber();
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});

afterEach(async () => {
  clients.forEach((c) => c.close());
  clients = [];
  await new Promise((r) => server.close(r));
});

afterAll(async () => { await prisma.$disconnect(); });

function connect(token) {
  const socket = ioClient(url, { auth: { token }, transports: ['websocket'] });
  clients.push(socket);
  return socket;
}

const esperar = (socket, evento, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout esperando "${evento}"`)), ms);
    socket.once(evento, (data) => { clearTimeout(t); resolve(data); });
  });

const ingest = (z) =>
  request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
    device_id: 'sensor-accel-col-A1-p1',
    building_id: BUILDING,
    timestamp: new Date().toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: 0, y: 0, z },
  });

describe('alertas en tiempo real', () => {
  it('rechaza el handshake sin token', async () => {
    const socket = connect(undefined);
    const err = await esperar(socket, 'connect_error');
    expect(err.message).toMatch(/token/i);
  });

  it('emite alert:new al ADMIN cuando se genera una WARNING', async () => {
    await createRule({ level: 'WARNING' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    const [alerta] = await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    expect(alerta.level).toBe('WARNING');
    expect(alerta.sensor_id).toBe('sensor-accel-col-A1-p1');
    expect(alerta.alert_id).toMatch(/^alrt-/);
    expect(alerta.value_triggered).toBeCloseTo(12.0, 6);
  });

  it('el RESIDENTE recibe la alerta sin los valores crudos', async () => {
    await createRule({ level: 'CRITICAL' });
    const token = await loginAs('RESIDENTE');
    const socket = connect(token);
    await esperar(socket, 'connect');

    const [alerta] = await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    expect(alerta.level).toBe('CRITICAL');
    expect(alerta.message).toBeTruthy();
    expect(alerta.value_triggered).toBeUndefined();
    expect(alerta.threshold_configured).toBeUndefined();
  });

  it('no emite las alertas de nivel INFO', async () => {
    await createRule({ level: 'INFO' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    let recibida = false;
    socket.on('alert:new', () => { recibida = true; });
    await ingest(12.0);
    await new Promise((r) => setTimeout(r, 300));

    expect(recibida).toBe(false);
    expect(await prisma.alert.count()).toBe(1); // se persiste, pero no interrumpe
  });

  it('no reemite una alerta deduplicada', async () => {
    await createRule({ level: 'WARNING' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    let segunda = false;
    socket.on('alert:new', () => { segunda = true; });
    await ingest(13.0);
    await new Promise((r) => setTimeout(r, 300));

    expect(segunda).toBe(false);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que falla**

Run: `npx vitest run tests/integration/realtime.test.js`
Expected: FAIL — `Cannot find module '../../src/realtime/socket.js'`

- [ ] **Step 3: Implementar el serializador de alertas**

`src/utils/serializers.js`:

```js
import { ROLES } from '../config/constants.js';

/**
 * Convierte una alerta al contrato público (sección 5.2 del spec).
 * `Alert.deviceId` se expone como `sensor_id`, y `alertCode` como `alert_id`.
 * Al RESIDENTE se le omiten los valores numéricos crudos (RF-B02.3).
 */
export function serializeAlert(alert, role = ROLES.ADMIN) {
  const base = {
    alert_id: alert.alertCode,
    building_id: alert.buildingId,
    sensor_id: alert.deviceId,
    level: alert.level,
    category: alert.category,
    message: alert.message,
    timestamp: alert.timestamp.toISOString(),
    acknowledged: alert.acknowledged,
  };

  if (role === ROLES.RESIDENTE) return base;

  return {
    ...base,
    value_triggered: alert.valueTriggered,
    threshold_configured: alert.thresholdConfigured,
    occurrence_count: alert.occurrenceCount,
    acknowledged_by: alert.acknowledgedBy ?? null,
    acknowledged_at: alert.acknowledgedAt ? alert.acknowledgedAt.toISOString() : null,
  };
}
```

- [ ] **Step 4: Implementar el servidor de Socket.io**

`src/realtime/socket.js`:

```js
import { Server } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt.js';
import { corsOrigins } from '../config/env.js';
import logger from '../utils/logger.js';

let io = null;

export const roomFor = (buildingId, role) => `building:${buildingId}:${role.toLowerCase()}`;

export function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: corsOrigins, credentials: true } });

  // Mismo JWT que la API REST: un WebSocket abierto no puede ser una puerta trasera.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Falta el token de acceso'));
    try {
      const payload = verifyAccessToken(token);
      socket.data.user = { id: payload.sub, role: payload.role, buildingId: payload.buildingId };
      return next();
    } catch {
      return next(new Error('Token inválido o expirado'));
    }
  });

  io.on('connection', (socket) => {
    const { role, buildingId, id } = socket.data.user;
    socket.join(roomFor(buildingId, role));
    logger.info({ userId: id, role }, 'Cliente conectado por WebSocket');
  });

  return io;
}

export const getIo = () => io;

export function closeSocket() {
  io?.close();
  io = null;
}
```

- [ ] **Step 5: Implementar el suscriptor**

`src/events/subscribers/alertSocket.js`:

```js
import { bus, EVENTS } from '../bus.js';
import { getIo, roomFor } from '../../realtime/socket.js';
import { serializeAlert } from '../../utils/serializers.js';
import { ROLES } from '../../config/constants.js';

// RF-B03.4: solo CRITICAL y WARNING interrumpen. Las INFO se persisten y se
// consultan por REST, pero no generan notificación.
const NIVELES_EMITIDOS = new Set(['CRITICAL', 'WARNING']);

let registrado = false;

function onAlertCreated(alert) {
  const io = getIo();
  if (!io || !NIVELES_EMITIDOS.has(alert.level)) return;

  io.to(roomFor(alert.buildingId, ROLES.ADMIN)).emit('alert:new', serializeAlert(alert, ROLES.ADMIN));
  io.to(roomFor(alert.buildingId, ROLES.RESIDENTE)).emit('alert:new', serializeAlert(alert, ROLES.RESIDENTE));
}

/** Idempotente: los tests llaman a esto en cada beforeEach. */
export function registerAlertSubscriber() {
  if (registrado) return;
  bus.on(EVENTS.ALERT_CREATED, onAlertCreated);
  registrado = true;
}
```

- [ ] **Step 6: Conectar en el arranque**

En `src/server.js`, después de crear el servidor HTTP:

```js
import { initSocket, closeSocket } from './realtime/socket.js';
import { registerAlertSubscriber } from './events/subscribers/alertSocket.js';
// ...
initSocket(server);
registerAlertSubscriber();
```

Y en `shutdown`, antes de `server.close`, añadir `closeSocket();`.

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/realtime.test.js`
Expected: PASS — 5 tests.

- [ ] **Step 8: Commit**

```bash
git add src tests package.json package-lock.json
git commit -m "feat: emisión de alertas en tiempo real por WebSocket con salas por rol"
```

---

## Task 10: Endpoints de sensores con RBAC estricto

**Files:**
- Create: `src/services/sensors.service.js`, `src/controllers/sensors.controller.js`, `src/routes/sensors.routes.js`, `src/validators/sensors.validators.js`
- Modify: `src/utils/serializers.js`, `src/app.js`, `tests/integration/rbac.test.js`
- Test: `tests/integration/sensors.test.js`

**Interfaces:**
- Consumes: `deviceRepository`, `readingRepository`, `alertRepository.listActive`, `authorize`, `ROLES`, `OFFLINE_THRESHOLD_MS`.
- Produces:
  - `deviceStatus(device, alertasActivas)` → `'OFFLINE' | 'CRITICAL' | 'WARNING' | 'INFO' | 'NORMAL'` (named export de `sensors.service.js`)
  - `sensorsService.list(buildingId)` → `Promise<Array<objeto serializado>>`
  - `sensorsService.history({ deviceId, buildingId, desde, hasta })` → `Promise<{ sensor_id, unit, count, data }>`
  - `serializeDevice(device, status)` → objeto `snake_case`
  - Rutas `GET /api/v1/sensors` y `GET /api/v1/sensors/:id/data`, ambas solo `ADMIN`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/sensors.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';
import { OFFLINE_THRESHOLD_MS } from '../../src/config/constants.js';

let apiKey; let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const ingest = (z, tsOffset = 0) =>
  request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
    device_id: 'sensor-accel-col-A1-p1',
    building_id: BUILDING,
    timestamp: new Date(Date.now() + tsOffset).toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: 0, y: 0, z },
  });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/sensors', () => {
  it('refleja una lectura recién ingerida (criterio de aceptación 1)', async () => {
    const t0 = Date.now();
    await ingest(9.81);
    const res = await get('/api/v1/sensors', adminToken);

    expect(Date.now() - t0).toBeLessThan(2000);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      sensor_id: 'sensor-accel-col-A1-p1',
      category: 'structural',
      zone: 'columna-A1',
      unit: 'm/s2',
      status: 'NORMAL',
    });
    expect(res.body.data[0].last_values).toEqual({ x: 0, y: 0, z: 9.81 });
  });

  it('marca OFFLINE un sensor que no reporta hace más de 15 minutos', async () => {
    await prisma.device.update({
      where: { deviceId: 'sensor-accel-col-A1-p1' },
      data: { lastSeenAt: new Date(Date.now() - OFFLINE_THRESHOLD_MS - 60_000) },
    });
    const res = await get('/api/v1/sensors', adminToken);
    expect(res.body.data[0].status).toBe('OFFLINE');
  });

  it('marca con el nivel de su alerta activa más grave', async () => {
    await createRule({ level: 'CRITICAL', threshold: 10.5 });
    await ingest(12.0);
    const res = await get('/api/v1/sensors', adminToken);
    expect(res.body.data[0].status).toBe('CRITICAL');
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await get('/api/v1/sensors', residenteToken);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('devuelve 401 sin token', async () => {
    const res = await request(app).get('/api/v1/sensors');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/v1/sensors/:id/data', () => {
  it('devuelve el histórico ordenado por timestamp', async () => {
    await ingest(9.80, -3000);
    await ingest(9.81, -2000);
    await ingest(9.82, -1000);

    const res = await get('/api/v1/sensors/sensor-accel-col-A1-p1/data', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(3);
    expect(res.body.data.map((d) => d.values.z)).toEqual([9.80, 9.81, 9.82]);
  });

  it('filtra por el rango desde/hasta', async () => {
    await ingest(9.80, -60_000);
    await ingest(9.82, -1000);

    const desde = new Date(Date.now() - 30_000).toISOString();
    const res = await get(
      `/api/v1/sensors/sensor-accel-col-A1-p1/data?desde=${desde}`, adminToken
    );
    expect(res.body.count).toBe(1);
  });

  it('devuelve 422 si desde no es una fecha válida', async () => {
    const res = await get('/api/v1/sensors/sensor-accel-col-A1-p1/data?desde=ayer', adminToken);
    expect(res.status).toBe(422);
  });

  it('devuelve 404 si el sensor no existe', async () => {
    const res = await get('/api/v1/sensors/sensor-inexistente/data', adminToken);
    expect(res.status).toBe(404);
  });

  it('devuelve 403 a un RESIDENTE (criterio de aceptación 4)', async () => {
    await ingest(9.81);
    const res = await get('/api/v1/sensors/sensor-accel-col-A1-p1/data', residenteToken);
    expect(res.status).toBe(403);
    // Ningún valor crudo puede aparecer en la respuesta de error.
    expect(JSON.stringify(res.body)).not.toContain('9.81');
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/integration/sensors.test.js`
Expected: FAIL — 404 en todas las rutas.

- [ ] **Step 3: Añadir el serializador de dispositivos**

Añadir a `src/utils/serializers.js`:

```js
export function serializeDevice(device, status) {
  return {
    sensor_id: device.deviceId,
    name: device.name,
    building_id: device.buildingId,
    sensor_type: device.sensorType,
    category: device.category,
    zone: device.zone,
    unit: device.unit,
    status,
    last_values: device.lastValues,
    last_battery_pct: device.lastBatteryPct,
    firmware_version: device.firmwareVersion,
    last_seen_at: device.lastSeenAt ? device.lastSeenAt.toISOString() : null,
  };
}

export function serializeReading(reading) {
  return {
    timestamp: reading.timestamp.toISOString(),
    unit: reading.unit,
    values: reading.values,
    battery_pct: reading.batteryPct,
  };
}
```

- [ ] **Step 4: Implementar el servicio de sensores**

`src/services/sensors.service.js`:

```js
import { deviceRepository } from '../repositories/device.repository.js';
import { readingRepository } from '../repositories/reading.repository.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { serializeDevice, serializeReading } from '../utils/serializers.js';
import { OFFLINE_THRESHOLD_MS } from '../config/constants.js';
import { notFound } from '../utils/errors.js';

const PRIORIDAD = ['CRITICAL', 'WARNING', 'INFO'];

/** Un sensor mudo es un problema aunque no tenga alertas, así que OFFLINE manda. */
export function deviceStatus(device, alertasActivas) {
  const visto = device.lastSeenAt?.getTime() ?? 0;
  if (Date.now() - visto > OFFLINE_THRESHOLD_MS) return 'OFFLINE';

  const suyas = alertasActivas.filter((a) => a.deviceId === device.deviceId);
  return PRIORIDAD.find((nivel) => suyas.some((a) => a.level === nivel)) ?? 'NORMAL';
}

export const sensorsService = {
  async list(buildingId) {
    const [devices, activas] = await Promise.all([
      deviceRepository.listByBuilding(buildingId),
      alertRepository.listActive({ buildingId }),
    ]);
    return devices.map((d) => serializeDevice(d, deviceStatus(d, activas)));
  },

  async history({ deviceId, buildingId, desde, hasta }) {
    const device = await deviceRepository.findByDeviceId(deviceId);
    if (!device || device.buildingId !== buildingId || !device.isActive) {
      throw notFound(`Sensor no encontrado: ${deviceId}`);
    }

    const readings = await readingRepository.findRange({ deviceId, desde, hasta });

    return {
      sensor_id: device.deviceId,
      unit: device.unit,
      count: readings.length,
      data: readings.map(serializeReading),
    };
  },
};
```

- [ ] **Step 5: Implementar validador, controlador y rutas**

`src/validators/sensors.validators.js`:

```js
import { z } from 'zod';

const fechaOpcional = z
  .string()
  .datetime({ message: 'Debe ser una fecha ISO-8601 en UTC' })
  .optional();

export const historyQuerySchema = z.object({
  desde: fechaOpcional,
  hasta: fechaOpcional,
  // `intervalo` se acepta por compatibilidad con el contrato del frontend, pero
  // el MVP devuelve las lecturas sin agregación. Agregarlas es fase 2.
  intervalo: z.string().optional(),
});
```

`src/controllers/sensors.controller.js`:

```js
import { sensorsService } from '../services/sensors.service.js';
import { historyQuerySchema } from '../validators/sensors.validators.js';

export const sensorsController = {
  async list(req, res) {
    const data = await sensorsService.list(req.user.buildingId);
    res.json({ count: data.length, data });
  },

  async history(req, res) {
    const { desde, hasta } = historyQuerySchema.parse(req.query);
    const result = await sensorsService.history({
      deviceId: req.params.id,
      buildingId: req.user.buildingId,
      desde: desde ? new Date(desde) : undefined,
      hasta: hasta ? new Date(hasta) : undefined,
    });
    res.json(result);
  },
};
```

`src/routes/sensors.routes.js`:

```js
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
```

En `src/app.js`: `app.use('/api/v1/sensors', sensorsRoutes);`

- [ ] **Step 6: Ampliar el test de RBAC**

Añadir a `tests/integration/rbac.test.js`, dentro de un nuevo `describe`:

```js
describe('matriz de RBAC por ruta', () => {
  const rutas = [
    { method: 'get', path: '/api/v1/sensors' },
    { method: 'get', path: '/api/v1/sensors/cualquiera/data' },
  ];

  it.each(rutas)('$method $path responde 401 sin token', async ({ method, path }) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it.each(rutas)('$method $path responde 403 a un RESIDENTE', async ({ method, path }) => {
    const token = await loginAs('RESIDENTE');
    const res = await request(app)[method](path).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});
```

Este bloque crece con cada tarea siguiente: cada ruta nueva se añade al arreglo `rutas`.

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/sensors.test.js tests/integration/rbac.test.js`
Expected: PASS — 10 tests de sensores más los de RBAC.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat: endpoints de sensores restringidos a ADMIN"
```

---

## Task 11: Endpoints de alertas y reconocimiento

**Files:**
- Create: `src/controllers/alerts.controller.js`, `src/routes/alerts.routes.js`, `src/validators/alerts.validators.js`
- Modify: `src/app.js`, `tests/integration/rbac.test.js`
- Test: `tests/integration/alerts.api.test.js`

**Interfaces:**
- Consumes: `alertsService.list`, `alertsService.acknowledge`, `serializeAlert`, `authorize`.
- Produces: rutas `GET /api/v1/alerts` (ADMIN y RESIDENTE, con serialización distinta) y `POST /api/v1/alerts/:id/ack` (solo ADMIN).

Nota sobre el identificador: `POST /alerts/{id}/ack` acepta el **`alert_id` público** (`alrt-YYYYMMDD-NNNNN`), que es el único que el frontend conoce, porque el UUID interno nunca sale de la base.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/alerts.api.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let apiKey; let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const ingest = (z, tsOffset = 0) =>
  request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
    device_id: 'sensor-accel-col-A1-p1',
    building_id: BUILDING,
    timestamp: new Date(Date.now() + tsOffset).toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: 0, y: 0, z },
  });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/alerts', () => {
  it('lista las alertas con el contrato de la sección 5.2', async () => {
    await createRule({ level: 'WARNING', threshold: 10.5 });
    await ingest(12.0);

    const res = await get('/api/v1/alerts', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      sensor_id: 'sensor-accel-col-A1-p1',
      level: 'WARNING',
      category: 'structural',
      threshold_configured: 10.5,
      acknowledged: false,
    });
    expect(res.body.data[0].alert_id).toMatch(/^alrt-\d{8}-\d{5}$/);
  });

  it('filtra por nivel', async () => {
    await createRule({ level: 'WARNING', threshold: 10.5 });
    await createRule({ level: 'CRITICAL', threshold: 11.5 });
    await ingest(12.0);

    const res = await get('/api/v1/alerts?level=CRITICAL', adminToken);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].level).toBe('CRITICAL');
  });

  it('responde 422 con un nivel inválido', async () => {
    const res = await get('/api/v1/alerts?level=URGENTE', adminToken);
    expect(res.status).toBe(422);
  });

  it('el RESIDENTE ve las alertas sin los valores crudos', async () => {
    await createRule({ level: 'WARNING', threshold: 10.5 });
    await ingest(12.0);

    const res = await get('/api/v1/alerts', residenteToken);
    expect(res.status).toBe(200);
    expect(res.body.data[0].message).toBeTruthy();
    expect(res.body.data[0].value_triggered).toBeUndefined();
    expect(res.body.data[0].threshold_configured).toBeUndefined();
  });
});

describe('POST /api/v1/alerts/:id/ack', () => {
  async function crearAlerta() {
    await createRule({ level: 'WARNING', threshold: 10.5 });
    await ingest(12.0);
    return prisma.alert.findFirst();
  }

  it('un ADMIN reconoce la alerta y queda registrado quién y cuándo', async () => {
    const alerta = await crearAlerta();
    const admin = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });

    const res = await request(app)
      .post(`/api/v1/alerts/${alerta.alertCode}/ack`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send();

    expect(res.status).toBe(200);
    expect(res.body.acknowledged).toBe(true);

    const actualizada = await prisma.alert.findUnique({ where: { id: alerta.id } });
    expect(actualizada.acknowledgedBy).toBe(admin.id);
    expect(actualizada.acknowledgedAt).not.toBeNull();
  });

  it('registra el reconocimiento en la auditoría', async () => {
    const alerta = await crearAlerta();
    await request(app)
      .post(`/api/v1/alerts/${alerta.alertCode}/ack`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send();

    const logs = await prisma.auditLog.findMany({ where: { action: 'alert.ack' } });
    expect(logs).toHaveLength(1);
    expect(logs[0].entityId).toBe(alerta.alertCode);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const alerta = await crearAlerta();
    const res = await request(app)
      .post(`/api/v1/alerts/${alerta.alertCode}/ack`)
      .set('Authorization', `Bearer ${residenteToken}`)
      .send();
    expect(res.status).toBe(403);
  });

  it('devuelve 404 con un alert_id inexistente', async () => {
    const res = await request(app)
      .post('/api/v1/alerts/alrt-20200101-00001/ack')
      .set('Authorization', `Bearer ${adminToken}`)
      .send();
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/integration/alerts.api.test.js`
Expected: FAIL — 404 en todas las rutas.

- [ ] **Step 3: Implementar validador, controlador y rutas**

`alertsService.acknowledge` y `alertRepository.findByCode` ya existen desde la Task 8 y resuelven por el `alert_id` público, así que aquí solo falta la capa HTTP.

`src/validators/alerts.validators.js`:

```js
import { z } from 'zod';

export const listAlertsQuerySchema = z.object({
  level: z.enum(['CRITICAL', 'WARNING', 'INFO']).optional(),
  acknowledged: z.enum(['true', 'false']).optional(),
});
```

`src/controllers/alerts.controller.js`:

```js
import { alertsService } from '../services/alerts.service.js';
import { listAlertsQuerySchema } from '../validators/alerts.validators.js';
import { serializeAlert } from '../utils/serializers.js';

export const alertsController = {
  async list(req, res) {
    const { level, acknowledged } = listAlertsQuerySchema.parse(req.query);
    const alertas = await alertsService.list({
      buildingId: req.user.buildingId,
      level,
      acknowledged: acknowledged === undefined ? undefined : acknowledged === 'true',
    });
    const data = alertas.map((a) => serializeAlert(a, req.user.role));
    res.json({ count: data.length, data });
  },

  async ack(req, res) {
    const alerta = await alertsService.acknowledge({
      alertCode: req.params.id,
      userId: req.user.id,
      buildingId: req.user.buildingId,
    });

    req.audit = { action: 'alert.ack', entityType: 'Alert', entityId: alerta.alertCode };

    res.json(serializeAlert(alerta, req.user.role));
  },
};
```

`src/routes/alerts.routes.js`:

```js
import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { alertsController } from '../controllers/alerts.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/', authorize(ROLES.ADMIN, ROLES.RESIDENTE), alertsController.list);
router.post('/:id/ack', authorize(ROLES.ADMIN), alertsController.ack);

export default router;
```

En `src/app.js`: `app.use('/api/v1/alerts', alertsRoutes);`

- [ ] **Step 4: Ampliar la matriz de RBAC**

Añadir al arreglo `rutas` de `tests/integration/rbac.test.js`:

```js
    { method: 'post', path: '/api/v1/alerts/alrt-20200101-00001/ack' },
```

`GET /api/v1/alerts` no se añade a ese arreglo porque el RESIDENTE sí tiene acceso; su restricción se prueba en `alerts.api.test.js` verificando la ausencia de valores crudos.

- [ ] **Step 5: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/alerts.api.test.js tests/integration/rbac.test.js`
Expected: PASS — 8 tests de alertas más la matriz de RBAC.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: consulta de alertas por rol y reconocimiento por ADMIN"
```

---

## Task 12: Score de salud y dashboards general y estructural

**Files:**
- Create: `src/services/dashboard.service.js`, `src/controllers/dashboard.controller.js`, `src/routes/dashboard.routes.js`
- Modify: `src/app.js`, `tests/integration/rbac.test.js`
- Test: `tests/unit/score.test.js`, `tests/integration/dashboard.test.js`

**Interfaces:**
- Consumes: `alertRepository.listActive`, `deviceRepository.listByBuilding`, `SCORE_PENALTIES`, `OFFLINE_THRESHOLD_MS`, `deviceStatus`.
- Produces:
  - `calcularScore({ alertas, sensoresOffline })` → `number` entre 0 y 100 (función pura, named export)
  - `dashboardService.general(buildingId)` → `Promise<objeto>`
  - `dashboardService.structural(buildingId)` → `Promise<objeto>`
  - Rutas `GET /api/v1/dashboard/general` (ADMIN, RESIDENTE) y `GET /api/v1/dashboard/structural` (solo ADMIN)

- [ ] **Step 1: Escribir el test unitario del score**

Crear `tests/unit/score.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { calcularScore } from '../../src/services/dashboard.service.js';

const alerta = (level) => ({ level });

describe('calcularScore', () => {
  it('devuelve 100 sin alertas ni sensores offline', () => {
    expect(calcularScore({ alertas: [], sensoresOffline: 0 })).toBe(100);
  });

  it('resta 25 por cada CRITICAL', () => {
    expect(calcularScore({ alertas: [alerta('CRITICAL')], sensoresOffline: 0 })).toBe(75);
  });

  it('resta 10 por cada WARNING', () => {
    expect(calcularScore({ alertas: [alerta('WARNING')], sensoresOffline: 0 })).toBe(90);
  });

  it('resta 2 por cada INFO', () => {
    expect(calcularScore({ alertas: [alerta('INFO')], sensoresOffline: 0 })).toBe(98);
  });

  it('resta 5 por cada sensor offline', () => {
    expect(calcularScore({ alertas: [], sensoresOffline: 3 })).toBe(85);
  });

  it('combina todas las penalizaciones (ejemplo del spec)', () => {
    const alertas = [alerta('CRITICAL'), alerta('WARNING'), alerta('INFO')];
    expect(calcularScore({ alertas, sensoresOffline: 1 })).toBe(58);
  });

  it('nunca baja de 0', () => {
    const alertas = Array.from({ length: 10 }, () => alerta('CRITICAL'));
    expect(calcularScore({ alertas, sensoresOffline: 5 })).toBe(0);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que falla**

Run: `npx vitest run tests/unit/score.test.js`
Expected: FAIL — `Cannot find module '../../src/services/dashboard.service.js'`

- [ ] **Step 3: Escribir el test de integración de los dashboards**

Crear `tests/integration/dashboard.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let apiKey; let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const ingest = (z) =>
  request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
    device_id: 'sensor-accel-col-A1-p1',
    building_id: BUILDING,
    timestamp: new Date().toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: 0, y: 0, z },
  });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/general', () => {
  it('devuelve 100 cuando el edificio está sano', async () => {
    await ingest(9.81);
    const res = await get('/api/v1/dashboard/general', adminToken);

    expect(res.status).toBe(200);
    expect(res.body.health_score).toBe(100);
    expect(res.body.alerts_summary).toEqual({ CRITICAL: 0, WARNING: 0, INFO: 0, total: 0 });
    expect(res.body.sensors).toEqual({ total: 1, online: 1, offline: 0 });
  });

  it('descuenta según las alertas activas', async () => {
    await createRule({ level: 'CRITICAL', threshold: 10.5 });
    await ingest(12.0);

    const res = await get('/api/v1/dashboard/general', adminToken);
    expect(res.body.health_score).toBe(75);
    expect(res.body.alerts_summary.CRITICAL).toBe(1);
  });

  it('deja de descontar cuando la alerta se reconoce', async () => {
    await createRule({ level: 'CRITICAL', threshold: 10.5 });
    await ingest(12.0);
    await prisma.alert.updateMany({ data: { acknowledged: true, acknowledgedAt: new Date() } });

    const res = await get('/api/v1/dashboard/general', adminToken);
    expect(res.body.health_score).toBe(100);
  });

  it('un RESIDENTE sí puede consultarlo, sin valores crudos en las alertas', async () => {
    await createRule({ level: 'WARNING', threshold: 10.5 });
    await ingest(12.0);

    const res = await get('/api/v1/dashboard/general', residenteToken);
    expect(res.status).toBe(200);
    expect(res.body.health_score).toBe(90);
    expect(JSON.stringify(res.body)).not.toContain('threshold_configured');
  });
});

describe('GET /api/v1/dashboard/structural', () => {
  it('calcula el score solo con alertas estructurales', async () => {
    await createDevice({
      deviceId: 'sensor-co2-lobby', name: 'CO2 lobby', sensorType: 'co2',
      category: 'comfort', zone: 'lobby', unit: 'ppm',
    });
    await createRule({ level: 'CRITICAL', threshold: 10.5, category: 'structural' });
    await ingest(12.0);

    const res = await get('/api/v1/dashboard/structural', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.structural_score).toBe(75);
    expect(res.body.sensors_in_alert).toHaveLength(1);
    expect(res.body.sensors_in_alert[0].sensor_id).toBe('sensor-accel-col-A1-p1');
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await get('/api/v1/dashboard/structural', residenteToken);
    expect(res.status).toBe(403);
  });
});
```

Nota: `createDevice` con un `deviceId` distinto necesita también una API key distinta; el helper ya genera una aleatoria por llamada, así que no hay colisión en `apiKeyHash`.

- [ ] **Step 4: Ejecutar y verificar que falla**

Run: `npx vitest run tests/integration/dashboard.test.js`
Expected: FAIL — 404.

- [ ] **Step 5: Implementar el servicio de dashboards**

`src/services/dashboard.service.js`:

```js
import { alertRepository } from '../repositories/alert.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { deviceStatus } from './sensors.service.js';
import { SCORE_PENALTIES } from '../config/constants.js';

/**
 * Score 0–100 (sección 9.1 del spec). Función pura: recibe los datos ya
 * consultados para poder testearse con casos numéricos exactos.
 */
export function calcularScore({ alertas, sensoresOffline }) {
  const descuento =
    alertas.reduce((acc, a) => acc + (SCORE_PENALTIES[a.level] ?? 0), 0) +
    sensoresOffline * SCORE_PENALTIES.OFFLINE;

  return Math.max(0, 100 - descuento);
}

function resumirPorNivel(alertas) {
  const resumen = { CRITICAL: 0, WARNING: 0, INFO: 0, total: alertas.length };
  alertas.forEach((a) => { resumen[a.level] += 1; });
  return resumen;
}

/** Carga los datos que comparten todos los dashboards, filtrados por categoría. */
async function contexto(buildingId, category) {
  const [devices, alertas] = await Promise.all([
    deviceRepository.listByBuilding(buildingId),
    alertRepository.listActive({ buildingId, category }),
  ]);

  const relevantes = category ? devices.filter((d) => d.category === category) : devices;
  const offline = relevantes.filter((d) => deviceStatus(d, []) === 'OFFLINE');

  return { devices: relevantes, alertas, offline };
}

export const dashboardService = {
  async general(buildingId) {
    const { devices, alertas, offline } = await contexto(buildingId);

    return {
      building_id: buildingId,
      health_score: calcularScore({ alertas, sensoresOffline: offline.length }),
      alerts_summary: resumirPorNivel(alertas),
      sensors: {
        total: devices.length,
        online: devices.length - offline.length,
        offline: offline.length,
      },
      generated_at: new Date().toISOString(),
    };
  },

  async structural(buildingId) {
    const { alertas, offline } = await contexto(buildingId, 'structural');

    const enAlerta = [...new Set(alertas.map((a) => a.deviceId))].map((deviceId) => {
      const suyas = alertas.filter((a) => a.deviceId === deviceId);
      const peor = ['CRITICAL', 'WARNING', 'INFO'].find((n) => suyas.some((a) => a.level === n));
      return { sensor_id: deviceId, level: peor, alerts: suyas.length };
    });

    return {
      building_id: buildingId,
      structural_score: calcularScore({ alertas, sensoresOffline: offline.length }),
      sensors_in_alert: enAlerta,
      generated_at: new Date().toISOString(),
    };
  },
};
```

`deviceStatus(d, [])` se llama con una lista vacía de alertas a propósito: aquí solo interesa saber si el sensor está mudo, no su nivel de alerta.

- [ ] **Step 6: Implementar controlador y rutas**

`src/controllers/dashboard.controller.js`:

```js
import { dashboardService } from '../services/dashboard.service.js';

export const dashboardController = {
  async general(req, res) {
    res.json(await dashboardService.general(req.user.buildingId));
  },

  async structural(req, res) {
    res.json(await dashboardService.structural(req.user.buildingId));
  },
};
```

`src/routes/dashboard.routes.js`:

```js
import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { dashboardController } from '../controllers/dashboard.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

// RF-B04.3: el RESIDENTE accede a "estado general" y a calidad de aire de zonas
// comunes; lo estructural y el consumo son solo de ADMIN.
router.get('/general', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.general);
router.get('/structural', authorize(ROLES.ADMIN), dashboardController.structural);

export default router;
```

En `src/app.js`: `app.use('/api/v1/dashboard', dashboardRoutes);`

- [ ] **Step 7: Ampliar la matriz de RBAC**

Añadir al arreglo `rutas` de `tests/integration/rbac.test.js`:

```js
    { method: 'get', path: '/api/v1/dashboard/structural' },
```

- [ ] **Step 8: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/unit/score.test.js tests/integration/dashboard.test.js tests/integration/rbac.test.js`
Expected: PASS — 7 unitarios de score, 6 de dashboards y la matriz de RBAC.

- [ ] **Step 9: Commit**

```bash
git add src tests
git commit -m "feat: score de salud y dashboards general y estructural"
```

---

## Task 13: Dashboards de consumo y confort

**Files:**
- Modify: `src/services/dashboard.service.js`, `src/controllers/dashboard.controller.js`, `src/routes/dashboard.routes.js`, `tests/integration/rbac.test.js`
- Test: `tests/integration/dashboard.consumption.test.js`, `tests/integration/dashboard.comfort.test.js`

**Interfaces:**
- Consumes: `readingRepository.sumMetricInRange`, `deviceRepository.listByCategory`, `CO2_BUENO_MAX`, `CO2_REGULAR_MAX`.
- Produces:
  - `clasificarCO2(ppm)` → `'BUENO' | 'REGULAR' | 'MALO'` (named export)
  - `dashboardService.consumption(buildingId)` → `Promise<objeto>`
  - `dashboardService.comfort(buildingId, role)` → `Promise<objeto>`
  - Rutas `GET /api/v1/dashboard/consumption` (solo ADMIN) y `GET /api/v1/dashboard/comfort` (ADMIN y RESIDENTE)

**Contrato de los sensores de consumo:** un device con `category = 'consumption'` reporta el **consumo incremental del intervalo** en `values.value`, con la unidad en `devices.unit` (kWh, m³). Nunca se desagrega por apartamento (RS-B07).

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/dashboard.consumption.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { loginAs } from '../helpers/auth.js';

let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  await createDevice({
    deviceId: 'medidor-energia-general', name: 'Medidor de energía general',
    sensorType: 'energy_meter', category: 'consumption', zone: 'cuarto-tecnico', unit: 'kWh',
  });
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

/** Inserta directamente para poder fechar lecturas en el mes anterior. */
const lectura = (fecha, valor) =>
  prisma.reading.create({
    data: {
      deviceId: 'medidor-energia-general', timestamp: fecha, unit: 'kWh', values: { value: valor },
    },
  });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/consumption', () => {
  it('suma el mes en curso y lo compara contra el mismo tramo del mes anterior', async () => {
    const ahora = new Date();
    const inicioMes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1, 12));
    const inicioMesAnterior = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 1, 12));

    await lectura(inicioMes, 100);
    await lectura(inicioMesAnterior, 80);

    const res = await get('/api/v1/dashboard/consumption', adminToken);

    expect(res.status).toBe(200);
    const kwh = res.body.by_unit.find((u) => u.unit === 'kWh');
    expect(Number(kwh.current_period)).toBeCloseTo(100, 6);
    expect(Number(kwh.previous_period)).toBeCloseTo(80, 6);
    expect(Number(kwh.variation_pct)).toBeCloseTo(25, 4);
  });

  it('devuelve variation_pct nula si el periodo anterior fue cero', async () => {
    const ahora = new Date();
    await lectura(new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1, 12)), 50);

    const res = await get('/api/v1/dashboard/consumption', adminToken);
    expect(res.body.by_unit[0].variation_pct).toBeNull();
  });

  it('no expone ningún dato por apartamento', async () => {
    const res = await get('/api/v1/dashboard/consumption', adminToken);
    const cuerpo = JSON.stringify(res.body).toLowerCase();
    expect(cuerpo).not.toContain('apartment');
    expect(cuerpo).not.toContain('apartamento');
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await get('/api/v1/dashboard/consumption', residenteToken);
    expect(res.status).toBe(403);
  });
});
```

Crear `tests/integration/dashboard.comfort.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { loginAs } from '../helpers/auth.js';

let adminToken; let residenteToken;

async function sensorCO2(deviceId, zone, ppm) {
  await createDevice({
    deviceId, name: `CO2 ${zone}`, sensorType: 'co2', category: 'comfort', zone, unit: 'ppm',
  });
  await prisma.device.update({
    where: { deviceId },
    data: { lastValues: { ppm }, lastSeenAt: new Date() },
  });
}

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/comfort', () => {
  it('clasifica cada zona según el CO2 de su última lectura', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    await sensorCO2('sensor-co2-gym', 'gimnasio', 950);
    await sensorCO2('sensor-co2-salon', 'salon-comunal', 1450);

    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.status).toBe(200);

    const porZona = Object.fromEntries(res.body.zones.map((z) => [z.zone, z.index]));
    expect(porZona).toEqual({ lobby: 'BUENO', gimnasio: 'REGULAR', 'salon-comunal': 'MALO' });
  });

  it('promedia varios sensores de la misma zona', async () => {
    await sensorCO2('sensor-co2-lobby-1', 'lobby', 600);
    await sensorCO2('sensor-co2-lobby-2', 'lobby', 1000);

    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones).toHaveLength(1);
    expect(res.body.zones[0].ppm).toBeCloseTo(800, 6);
    expect(res.body.zones[0].index).toBe('REGULAR');
  });

  it('el ADMIN ve el valor numérico en ppm', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones[0].ppm).toBe(620);
  });

  it('el RESIDENTE solo ve la etiqueta cualitativa', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    const res = await get('/api/v1/dashboard/comfort', residenteToken);

    expect(res.status).toBe(200);
    expect(res.body.zones[0].index).toBe('BUENO');
    expect(res.body.zones[0].ppm).toBeUndefined();
  });

  it('omite las zonas cuyos sensores no han reportado', async () => {
    await createDevice({
      deviceId: 'sensor-co2-mudo', name: 'CO2 mudo', sensorType: 'co2',
      category: 'comfort', zone: 'terraza', unit: 'ppm',
    });
    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/integration/dashboard.consumption.test.js tests/integration/dashboard.comfort.test.js`
Expected: FAIL — 404 en ambas rutas.

- [ ] **Step 3: Implementar los dos dashboards**

Añadir a `src/services/dashboard.service.js`:

```js
import { readingRepository } from '../repositories/reading.repository.js';
import { CO2_BUENO_MAX, CO2_REGULAR_MAX, ROLES } from '../config/constants.js';

export function clasificarCO2(ppm) {
  if (ppm < CO2_BUENO_MAX) return 'BUENO';
  if (ppm <= CO2_REGULAR_MAX) return 'REGULAR';
  return 'MALO';
}

/** Mes en curso y el mismo número de días del mes anterior, para comparar peras con peras. */
function periodos(ahora = new Date()) {
  const inicioActual = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1));
  const inicioAnterior = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 1));
  const transcurrido = ahora.getTime() - inicioActual.getTime();

  return {
    actual: { desde: inicioActual, hasta: ahora },
    anterior: { desde: inicioAnterior, hasta: new Date(inicioAnterior.getTime() + transcurrido) },
  };
}

const totalDe = (filas) => filas.reduce((acc, f) => acc + Number(f.total ?? 0), 0);
```

Y al objeto `dashboardService`:

```js
  async consumption(buildingId) {
    const devices = await deviceRepository.listByCategory(buildingId, 'consumption');
    const { actual, anterior } = periodos();

    // Se agrupa por unidad, nunca por sensor individual ni por apartamento (RS-B07).
    const unidades = [...new Set(devices.map((d) => d.unit))];

    const by_unit = await Promise.all(
      unidades.map(async (unit) => {
        const ids = devices.filter((d) => d.unit === unit).map((d) => d.deviceId);

        const [filasActual, filasAnterior] = await Promise.all([
          readingRepository.sumMetricInRange({ deviceIds: ids, metric: 'value', ...actual }),
          readingRepository.sumMetricInRange({ deviceIds: ids, metric: 'value', ...anterior }),
        ]);

        const current = totalDe(filasActual);
        const previous = totalDe(filasAnterior);

        return {
          unit,
          current_period: current,
          previous_period: previous,
          // Sin base de comparación no hay porcentaje que reportar: null, no 0 ni Infinity.
          variation_pct: previous === 0 ? null : ((current - previous) / previous) * 100,
        };
      })
    );

    return {
      building_id: buildingId,
      period: { from: actual.desde.toISOString(), to: actual.hasta.toISOString() },
      by_unit,
      generated_at: new Date().toISOString(),
    };
  },

  async comfort(buildingId, role) {
    const devices = await deviceRepository.listByCategory(buildingId, 'comfort');

    const porZona = new Map();
    for (const d of devices) {
      const ppm = d.lastValues?.ppm;
      if (typeof ppm !== 'number') continue; // sensor que nunca ha reportado
      if (!porZona.has(d.zone)) porZona.set(d.zone, []);
      porZona.get(d.zone).push(ppm);
    }

    const zones = [...porZona.entries()].map(([zone, valores]) => {
      const promedio = valores.reduce((a, b) => a + b, 0) / valores.length;
      const base = { zone, index: clasificarCO2(promedio), sensors: valores.length };
      // El RESIDENTE recibe la etiqueta, nunca el número (RF-B02.3).
      return role === ROLES.RESIDENTE ? base : { ...base, ppm: promedio };
    });

    return { building_id: buildingId, zones, generated_at: new Date().toISOString() };
  },
```

Los periodos se calculan sobre `hasta` exclusivo en la consulta SQL (`timestamp < hasta`), lo que evita contar dos veces una lectura que caiga justo en el límite.

- [ ] **Step 4: Añadir controlador y rutas**

En `src/controllers/dashboard.controller.js`:

```js
  async consumption(req, res) {
    res.json(await dashboardService.consumption(req.user.buildingId));
  },

  async comfort(req, res) {
    res.json(await dashboardService.comfort(req.user.buildingId, req.user.role));
  },
```

En `src/routes/dashboard.routes.js`:

```js
router.get('/consumption', authorize(ROLES.ADMIN), dashboardController.consumption);
router.get('/comfort', authorize(ROLES.ADMIN, ROLES.RESIDENTE), dashboardController.comfort);
```

- [ ] **Step 5: Ampliar la matriz de RBAC**

Añadir al arreglo `rutas` de `tests/integration/rbac.test.js`:

```js
    { method: 'get', path: '/api/v1/dashboard/consumption' },
```

- [ ] **Step 6: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/dashboard.consumption.test.js tests/integration/dashboard.comfort.test.js tests/integration/rbac.test.js`
Expected: PASS — 4 tests de consumo, 5 de confort y la matriz de RBAC.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: dashboards de consumo agregado y calidad de aire por zona"
```

---

## Task 14: Mantenimiento con evidencia adjunta

**Files:**
- Create: `src/repositories/maintenance.repository.js`, `src/services/maintenance.service.js`, `src/controllers/maintenance.controller.js`, `src/routes/maintenance.routes.js`, `src/validators/maintenance.validators.js`, `src/middlewares/upload.js`
- Modify: `src/app.js`, `src/utils/serializers.js`, `tests/integration/rbac.test.js`
- Test: `tests/integration/maintenance.test.js`

**Interfaces:**
- Consumes: `authorize`, `ROLES`, `env.UPLOAD_DIR`.
- Produces:
  - `maintenanceRepository.list({ buildingId, status })` → `Promise<MaintenanceTask[]>`
  - `maintenanceRepository.create(data)` → `Promise<MaintenanceTask>`
  - `maintenanceRepository.findById(id)` → `Promise<MaintenanceTask|null>`
  - `maintenanceRepository.complete({ id, userId, evidenceUrl })` → `Promise<MaintenanceTask>`
  - `maintenanceService.list`, `.create`, `.complete`
  - `serializeTask(task)` → objeto `snake_case`
  - `uploadEvidence` (middleware multer, campo `evidence`)
  - Rutas `GET /api/v1/maintenance`, `POST /api/v1/maintenance`, `POST /api/v1/maintenance/:id/complete` — todas solo ADMIN

`POST /api/v1/maintenance` es un añadido al brief (decisión 7 del spec): sin él, el módulo solo tendría las tareas creadas por el seed.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/maintenance.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const crearTarea = (over = {}) =>
  prisma.maintenanceTask.create({
    data: { buildingId: BUILDING, description: 'Revisar bomba de agua', ...over },
  });

describe('GET /api/v1/maintenance', () => {
  it('lista las tareas con su estado', async () => {
    await crearTarea();
    const res = await auth(request(app).get('/api/v1/maintenance'), adminToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      description: 'Revisar bomba de agua',
      status: 'PENDING',
      evidence_url: null,
    });
  });

  it('filtra por estado', async () => {
    await crearTarea();
    await crearTarea({ description: 'Pintar fachada', status: 'DONE' });

    const res = await auth(request(app).get('/api/v1/maintenance?status=DONE'), adminToken);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].description).toBe('Pintar fachada');
  });

  it('responde 422 con un estado inválido', async () => {
    const res = await auth(request(app).get('/api/v1/maintenance?status=EN_PAUSA'), adminToken);
    expect(res.status).toBe(422);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await auth(request(app).get('/api/v1/maintenance'), residenteToken);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/maintenance', () => {
  it('crea una tarea', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance'), adminToken).send({
      description: 'Calibrar acelerómetro A1',
      due_date: '2026-09-15T00:00:00.000Z',
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDING');
    expect(await prisma.maintenanceTask.count()).toBe(1);
  });

  it('responde 422 sin descripción', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance'), adminToken).send({});
    expect(res.status).toBe(422);
  });
});

describe('POST /api/v1/maintenance/:id/complete', () => {
  it('marca la tarea como completada y registra quién la cerró', async () => {
    const tarea = await crearTarea();
    const admin = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });

    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken
    ).send();

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DONE');
    expect(res.body.completed_at).toBeTruthy();

    const actualizada = await prisma.maintenanceTask.findUnique({ where: { id: tarea.id } });
    expect(actualizada.completedBy).toBe(admin.id);
  });

  it('acepta una evidencia adjunta y guarda su ruta', async () => {
    const tarea = await crearTarea();

    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken
    ).attach('evidence', Buffer.from('contenido-de-prueba'), 'evidencia.jpg');

    expect(res.status).toBe(200);
    expect(res.body.evidence_url).toMatch(/^\/api\/v1\/uploads\//);
  });

  it('devuelve 404 si la tarea no existe', async () => {
    const res = await auth(
      request(app).post('/api/v1/maintenance/00000000-0000-0000-0000-000000000000/complete'),
      adminToken
    ).send();
    expect(res.status).toBe(404);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const tarea = await crearTarea();
    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), residenteToken
    ).send();
    expect(res.status).toBe(403);
  });

  it('registra la acción en la auditoría', async () => {
    const tarea = await crearTarea();
    await auth(request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken).send();

    const logs = await prisma.auditLog.findMany({ where: { action: 'maintenance.complete' } });
    expect(logs).toHaveLength(1);
    expect(logs[0].entityId).toBe(tarea.id);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/integration/maintenance.test.js`
Expected: FAIL — 404 en todas las rutas.

- [ ] **Step 3: Implementar el repositorio**

`src/repositories/maintenance.repository.js`:

```js
import { prisma } from './prismaClient.js';

export const maintenanceRepository = {
  list: ({ buildingId, status }) =>
    prisma.maintenanceTask.findMany({
      where: { buildingId, isActive: true, ...(status ? { status } : {}) },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    }),

  create: (data) => prisma.maintenanceTask.create({ data }),

  findById: (id) => prisma.maintenanceTask.findUnique({ where: { id } }),

  complete: ({ id, userId, evidenceUrl }) =>
    prisma.maintenanceTask.update({
      where: { id },
      data: {
        status: 'DONE',
        completedAt: new Date(),
        completedBy: userId,
        ...(evidenceUrl ? { evidenceUrl } : {}),
      },
    }),
};
```

- [ ] **Step 4: Implementar el middleware de carga**

`src/middlewares/upload.js`:

```js
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, env.UPLOAD_DIR),
  // Nombre generado, nunca el del cliente: evita traversal y colisiones.
  filename: (req, file, cb) =>
    cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
});

const TIPOS_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

export const uploadEvidence = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!TIPOS_PERMITIDOS.has(file.mimetype)) {
      return cb(badRequest(`Tipo de archivo no permitido: ${file.mimetype}`));
    }
    return cb(null, true);
  },
}).single('evidence');
```

En el test, `supertest` envía `evidencia.jpg` como `image/jpeg`, que está permitido.

- [ ] **Step 5: Implementar servicio, serializador, controlador y rutas**

Añadir a `src/utils/serializers.js`:

```js
export function serializeTask(task) {
  return {
    id: task.id,
    building_id: task.buildingId,
    description: task.description,
    status: task.status,
    due_date: task.dueDate ? task.dueDate.toISOString() : null,
    completed_at: task.completedAt ? task.completedAt.toISOString() : null,
    completed_by: task.completedBy ?? null,
    evidence_url: task.evidenceUrl ?? null,
  };
}
```

`src/services/maintenance.service.js`:

```js
import { maintenanceRepository } from '../repositories/maintenance.repository.js';
import { notFound } from '../utils/errors.js';

export const maintenanceService = {
  list: ({ buildingId, status }) => maintenanceRepository.list({ buildingId, status }),

  create: ({ buildingId, description, dueDate }) =>
    maintenanceRepository.create({ buildingId, description, dueDate: dueDate ?? null }),

  async complete({ id, userId, buildingId, evidenceUrl }) {
    const tarea = await maintenanceRepository.findById(id);
    if (!tarea || tarea.buildingId !== buildingId || !tarea.isActive) {
      throw notFound('Tarea de mantenimiento no encontrada');
    }
    return maintenanceRepository.complete({ id, userId, evidenceUrl });
  },
};
```

`src/validators/maintenance.validators.js`:

```js
import { z } from 'zod';

export const listTasksQuerySchema = z.object({
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).optional(),
});

export const createTaskSchema = z.object({
  description: z.string().min(3, 'La descripción es obligatoria'),
  due_date: z.string().datetime().optional(),
});
```

`src/controllers/maintenance.controller.js`:

```js
import { maintenanceService } from '../services/maintenance.service.js';
import { listTasksQuerySchema, createTaskSchema } from '../validators/maintenance.validators.js';
import { serializeTask } from '../utils/serializers.js';

export const maintenanceController = {
  async list(req, res) {
    const { status } = listTasksQuerySchema.parse(req.query);
    const tareas = await maintenanceService.list({ buildingId: req.user.buildingId, status });
    const data = tareas.map(serializeTask);
    res.json({ count: data.length, data });
  },

  async create(req, res) {
    const { description, due_date: dueDate } = createTaskSchema.parse(req.body);
    const tarea = await maintenanceService.create({
      buildingId: req.user.buildingId,
      description,
      dueDate: dueDate ? new Date(dueDate) : null,
    });

    req.audit = { action: 'maintenance.create', entityType: 'MaintenanceTask', entityId: tarea.id };
    res.status(201).json(serializeTask(tarea));
  },

  async complete(req, res) {
    const tarea = await maintenanceService.complete({
      id: req.params.id,
      userId: req.user.id,
      buildingId: req.user.buildingId,
      evidenceUrl: req.file ? `/api/v1/uploads/${req.file.filename}` : undefined,
    });

    req.audit = {
      action: 'maintenance.complete',
      entityType: 'MaintenanceTask',
      entityId: tarea.id,
      context: { conEvidencia: Boolean(req.file) },
    };

    res.json(serializeTask(tarea));
  },
};
```

`src/routes/maintenance.routes.js`:

```js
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
```

Ojo con el orden: `uploadEvidence` se ejecuta después de `authorize`, de modo que un usuario sin permiso nunca llega a escribir un archivo en disco.

En `src/app.js`, montar las rutas y el servido de evidencias:

```js
import express from 'express'; // ya importado
import maintenanceRoutes from './routes/maintenance.routes.js';
import { authorize } from './middlewares/authorize.js';
import { ROLES } from './config/constants.js';
import { env } from './config/env.js';
// ...
app.use('/api/v1/maintenance', maintenanceRoutes);
// Las evidencias quedan detrás del guard de /api/v1 y además restringidas a ADMIN.
app.use('/api/v1/uploads', authorize(ROLES.ADMIN), express.static(env.UPLOAD_DIR));
```

- [ ] **Step 6: Ampliar la matriz de RBAC**

Añadir al arreglo `rutas` de `tests/integration/rbac.test.js`:

```js
    { method: 'get', path: '/api/v1/maintenance' },
    { method: 'post', path: '/api/v1/maintenance' },
```

- [ ] **Step 7: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/maintenance.test.js tests/integration/rbac.test.js`
Expected: PASS — 11 tests de mantenimiento y la matriz de RBAC.

- [ ] **Step 8: Commit**

```bash
echo 'uploads-test/' >> .gitignore
git add src tests .gitignore
git commit -m "feat: módulo de mantenimiento con evidencia adjunta"
```

---

## Task 15: Reporte PDF de salud estructural

**Files:**
- Create: `src/services/report.service.js`, `src/controllers/reports.controller.js`, `src/routes/reports.routes.js`, `src/validators/reports.validators.js`
- Modify: `src/app.js`, `tests/integration/rbac.test.js`
- Test: `tests/integration/reports.test.js`

**Interfaces:**
- Consumes: `dashboardService.structural`, `alertRepository.listInRange`, `deviceRepository.listByCategory`, `authorize`.
- Produces:
  - `reportService.structuralHealth({ buildingId, desde, hasta })` → `Promise<PDFDocument>` (stream de PDFKit ya poblado, sin `end()` pendiente de consumidor)
  - Ruta `GET /api/v1/reports/:tipo` (solo ADMIN), con `structural_health` como único tipo soportado en el MVP

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/integration/reports.test.js`:

```js
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let apiKey; let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

/** supertest no sabe leer binario por defecto: acumulamos los chunks a mano. */
const parseBinario = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

const pedirPdf = (path, token) =>
  request(app).get(path).set('Authorization', `Bearer ${token}`).buffer(true).parse(parseBinario);

describe('GET /api/v1/reports/structural_health', () => {
  it('genera un PDF válido (criterio de aceptación 5)', async () => {
    const res = await pedirPdf('/api/v1/reports/structural_health', adminToken);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
    expect(res.body.length).toBeGreaterThan(500);
  });

  it('genera el PDF también cuando hay alertas en el periodo', async () => {
    await createRule({ level: 'CRITICAL', threshold: 10.5 });
    await request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
      device_id: 'sensor-accel-col-A1-p1',
      building_id: BUILDING,
      timestamp: new Date().toISOString(),
      sensor_type: 'accelerometer_triaxial',
      unit: 'm/s2',
      values: { x: 0, y: 0, z: 12.0 },
    });

    const res = await pedirPdf('/api/v1/reports/structural_health', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('devuelve 404 con un tipo de reporte no soportado', async () => {
    const res = await request(app)
      .get('/api/v1/reports/inventado')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await request(app)
      .get('/api/v1/reports/structural_health')
      .set('Authorization', `Bearer ${residenteToken}`);
    expect(res.status).toBe(403);
  });

  it('devuelve 422 si desde no es una fecha válida', async () => {
    const res = await request(app)
      .get('/api/v1/reports/structural_health?desde=ayer')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(422);
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que fallan**

Run: `npx vitest run tests/integration/reports.test.js`
Expected: FAIL — 404 en la ruta.

- [ ] **Step 3: Implementar el servicio de reportes**

`src/services/report.service.js`:

```js
import PDFDocument from 'pdfkit';
import { dashboardService } from './dashboard.service.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { deviceStatus } from './sensors.service.js';

const fecha = (d) => d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

function escribirTabla(doc, encabezados, filas, anchos) {
  const izquierda = doc.page.margins.left;

  doc.font('Helvetica-Bold').fontSize(9);
  encabezados.forEach((h, i) => {
    doc.text(h, izquierda + anchos.slice(0, i).reduce((a, b) => a + b, 0), doc.y, {
      width: anchos[i], continued: i < encabezados.length - 1,
    });
  });
  doc.moveDown(0.5);

  doc.font('Helvetica').fontSize(9);
  for (const fila of filas) {
    const y = doc.y;
    fila.forEach((celda, i) => {
      doc.text(String(celda), izquierda + anchos.slice(0, i).reduce((a, b) => a + b, 0), y, {
        width: anchos[i],
      });
    });
    if (doc.y > doc.page.height - doc.page.margins.bottom - 40) doc.addPage();
  }
}

export const reportService = {
  /**
   * Devuelve un PDFDocument ya poblado. El controlador lo canaliza a la
   * respuesta con pipe(), de modo que el archivo nunca se materializa en memoria
   * ni en disco.
   */
  async structuralHealth({ buildingId, desde, hasta }) {
    const [resumen, alertas, devices] = await Promise.all([
      dashboardService.structural(buildingId),
      alertRepository.listInRange({ buildingId, category: 'structural', desde, hasta }),
      deviceRepository.listByCategory(buildingId, 'structural'),
    ]);

    const doc = new PDFDocument({ size: 'A4', margin: 48, info: {
      Title: 'Reporte de salud estructural',
      Author: 'Gemelo Digital',
    } });

    doc.font('Helvetica-Bold').fontSize(18).text('Reporte de salud estructural');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10)
      .text(`Conjunto: ${buildingId}`)
      .text(`Periodo: ${fecha(desde)} — ${fecha(hasta)}`)
      .text(`Generado: ${fecha(new Date())}`);
    doc.moveDown(1);

    doc.font('Helvetica-Bold').fontSize(32).text(`${resumen.structural_score} / 100`);
    doc.font('Helvetica').fontSize(10).text('Score estructural actual');
    doc.moveDown(1);

    doc.font('Helvetica-Bold').fontSize(12).text('Alertas estructurales del periodo');
    doc.moveDown(0.4);

    if (alertas.length === 0) {
      doc.font('Helvetica').fontSize(10).text('Sin alertas estructurales en el periodo.');
    } else {
      escribirTabla(
        doc,
        ['Código', 'Nivel', 'Sensor', 'Valor', 'Umbral', 'Fecha'],
        alertas.map((a) => [
          a.alertCode, a.level, a.deviceId,
          a.valueTriggered.toFixed(3), a.thresholdConfigured.toFixed(3),
          a.timestamp.toISOString().slice(0, 16).replace('T', ' '),
        ]),
        [95, 55, 130, 55, 55, 95]
      );
    }

    doc.moveDown(1.2);
    doc.font('Helvetica-Bold').fontSize(12).text('Sensores estructurales');
    doc.moveDown(0.4);

    escribirTabla(
      doc,
      ['Sensor', 'Zona', 'Estado', 'Última lectura'],
      devices.map((d) => [
        d.deviceId, d.zone, deviceStatus(d, []),
        d.lastSeenAt ? d.lastSeenAt.toISOString().slice(0, 16).replace('T', ' ') : 'nunca',
      ]),
      [190, 110, 80, 105]
    );

    doc.end();
    return doc;
  },
};
```

- [ ] **Step 4: Implementar validador, controlador y rutas**

`src/validators/reports.validators.js`:

```js
import { z } from 'zod';

export const reportQuerySchema = z.object({
  desde: z.string().datetime({ message: 'desde debe ser ISO-8601 UTC' }).optional(),
  hasta: z.string().datetime({ message: 'hasta debe ser ISO-8601 UTC' }).optional(),
});
```

`src/controllers/reports.controller.js`:

```js
import { reportService } from '../services/report.service.js';
import { reportQuerySchema } from '../validators/reports.validators.js';
import { notFound } from '../utils/errors.js';

const TREINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;

// El MVP entrega structural_health. monthly_consumption es fase 2.
const GENERADORES = { structural_health: reportService.structuralHealth };

export const reportsController = {
  async generate(req, res) {
    const generador = GENERADORES[req.params.tipo];
    if (!generador) throw notFound(`Tipo de reporte no soportado: ${req.params.tipo}`);

    const { desde, hasta } = reportQuerySchema.parse(req.query);
    const hastaFecha = hasta ? new Date(hasta) : new Date();
    const desdeFecha = desde ? new Date(desde) : new Date(hastaFecha.getTime() - TREINTA_DIAS_MS);

    const doc = await generador({
      buildingId: req.user.buildingId,
      desde: desdeFecha,
      hasta: hastaFecha,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${req.params.tipo}-${hastaFecha.toISOString().slice(0, 10)}.pdf"`
    );

    doc.pipe(res);
  },
};
```

`src/routes/reports.routes.js`:

```js
import { Router } from 'express';
import { authorize } from '../middlewares/authorize.js';
import { reportsController } from '../controllers/reports.controller.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.get('/:tipo', authorize(ROLES.ADMIN), reportsController.generate);

export default router;
```

En `src/app.js`: `app.use('/api/v1/reports', reportsRoutes);`

- [ ] **Step 5: Ampliar la matriz de RBAC**

Añadir al arreglo `rutas` de `tests/integration/rbac.test.js`:

```js
    { method: 'get', path: '/api/v1/reports/structural_health' },
```

- [ ] **Step 6: Ejecutar los tests y verificar que pasan**

Run: `npx vitest run tests/integration/reports.test.js tests/integration/rbac.test.js`
Expected: PASS — 5 tests de reportes y la matriz de RBAC completa.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat: reporte PDF de salud estructural"
```

---

## Task 16: Seed, simulador, Swagger, TLS de despliegue y verificación de aceptación

**Files:**
- Create: `prisma/seed.js`, `scripts/simulate.js`, `src/docs/openapi.js`, `docker-compose.prod.yml`, `Caddyfile`, `README.md`
- Modify: `src/app.js`, `package.json`
- Test: `tests/integration/docs.test.js`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces:
  - `npm run seed` — puebla la base y **imprime en claro, una sola vez, las API keys** generadas
  - `npm run simulate -- [--breach] [--interval 5000]` — envía lecturas al endpoint de ingesta
  - `GET /api/docs` — Swagger UI
  - `docker compose -f docker-compose.prod.yml up` — API tras Caddy con TLS

- [ ] **Step 1: Escribir el test de la documentación**

Crear `tests/integration/docs.test.js`:

```js
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';

describe('documentación de la API', () => {
  it('sirve Swagger UI en /api/docs (criterio de aceptación 6)', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('expone el documento OpenAPI en JSON', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths)).toContain('/api/v1/ingest');
  });
});
```

- [ ] **Step 2: Ejecutar y verificar que falla**

Run: `npx vitest run tests/integration/docs.test.js`
Expected: FAIL — 404.

- [ ] **Step 3: Escribir el documento OpenAPI**

`src/docs/openapi.js`. Se escribe como objeto estático en vez de extraerlo con `swagger-jsdoc` desde comentarios: es determinista, se versiona como cualquier otro archivo y no depende de que nadie olvide un bloque JSDoc.

```js
const bearer = [{ bearerAuth: [] }];

const respuestaError = (descripcion) => ({
  description: descripcion,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const paramFecha = (nombre) => ({
  name: nombre, in: 'query', required: false,
  schema: { type: 'string', format: 'date-time' },
  description: 'Fecha ISO-8601 en UTC',
});

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Gemelo Digital — API MVP',
    version: '1.0.0',
    description:
      'API del gemelo digital de un conjunto residencial. Roles: ADMIN y RESIDENTE. ' +
      'El RESIDENTE no accede a valores numéricos crudos de sensores.',
  },
  servers: [{ url: '/', description: 'Servidor actual' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      deviceKey: { type: 'apiKey', in: 'header', name: 'X-Device-Key' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { type: 'array', items: { type: 'object' } },
            },
          },
        },
      },
      Reading: {
        type: 'object',
        required: ['device_id', 'building_id', 'timestamp', 'sensor_type', 'unit', 'values'],
        properties: {
          device_id: { type: 'string', example: 'sensor-accel-col-A1-p1' },
          building_id: { type: 'string', example: 'conjunto-los-robles-bogota' },
          timestamp: { type: 'string', format: 'date-time', example: '2026-08-31T14:32:01.543Z' },
          sensor_type: { type: 'string', example: 'accelerometer_triaxial' },
          unit: { type: 'string', example: 'm/s2' },
          values: { type: 'object', additionalProperties: { type: 'number' },
            example: { x: 0.0023, y: 0.0018, z: 9.8102 } },
          battery_pct: { type: 'integer', minimum: 0, maximum: 100, example: 87 },
          firmware_version: { type: 'string', example: '1.4.2' },
        },
      },
      Alert: {
        type: 'object',
        properties: {
          alert_id: { type: 'string', example: 'alrt-20260831-00423' },
          building_id: { type: 'string' },
          sensor_id: { type: 'string', example: 'sensor-crackmeter-viga-B2' },
          level: { type: 'string', enum: ['CRITICAL', 'WARNING', 'INFO'] },
          category: { type: 'string', enum: ['structural', 'consumption', 'comfort'] },
          message: { type: 'string' },
          value_triggered: { type: 'number', description: 'Ausente para el rol RESIDENTE' },
          threshold_configured: { type: 'number', description: 'Ausente para el rol RESIDENTE' },
          timestamp: { type: 'string', format: 'date-time' },
          acknowledged: { type: 'boolean' },
        },
      },
      Sensor: {
        type: 'object',
        properties: {
          sensor_id: { type: 'string' },
          name: { type: 'string' },
          sensor_type: { type: 'string' },
          category: { type: 'string', enum: ['structural', 'consumption', 'comfort'] },
          zone: { type: 'string' },
          unit: { type: 'string' },
          status: { type: 'string', enum: ['NORMAL', 'INFO', 'WARNING', 'CRITICAL', 'OFFLINE'] },
          last_values: { type: 'object', additionalProperties: { type: 'number' } },
          last_seen_at: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      Task: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'DONE'] },
          due_date: { type: 'string', format: 'date-time', nullable: true },
          completed_at: { type: 'string', format: 'date-time', nullable: true },
          evidence_url: { type: 'string', nullable: true },
        },
      },
    },
  },
  paths: {
    '/api/v1/auth/login': {
      post: {
        tags: ['Autenticación'], summary: 'Iniciar sesión',
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['email', 'password'],
          properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } },
        } } } },
        responses: {
          200: { description: 'Tokens emitidos', content: { 'application/json': { schema: {
            type: 'object',
            properties: {
              access_token: { type: 'string' }, refresh_token: { type: 'string' },
              token_type: { type: 'string', example: 'Bearer' },
              expires_in: { type: 'integer', example: 900 },
              user: { type: 'object' },
            },
          } } } },
          401: respuestaError('Credenciales inválidas'),
          422: respuestaError('Payload inválido'),
          429: respuestaError('Cuenta bloqueada tras 5 intentos fallidos'),
        },
      },
    },
    '/api/v1/auth/refresh': {
      post: {
        tags: ['Autenticación'], summary: 'Renovar el access token (rota el refresh)',
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['refresh_token'],
          properties: { refresh_token: { type: 'string' } },
        } } } },
        responses: { 200: { description: 'Par de tokens nuevo' }, 401: respuestaError('Refresh inválido, expirado o reutilizado') },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Autenticación'], summary: 'Cerrar sesión y revocar el refresh token',
        security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['refresh_token'],
          properties: { refresh_token: { type: 'string' } },
        } } } },
        responses: { 204: { description: 'Sesión cerrada' }, 401: respuestaError('No autenticado') },
      },
    },
    '/api/v1/ingest': {
      post: {
        tags: ['Ingesta'],
        summary: 'Recibir lecturas de sensores (una o un lote de hasta 500)',
        security: [{ deviceKey: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { oneOf: [
          { $ref: '#/components/schemas/Reading' },
          { type: 'array', items: { $ref: '#/components/schemas/Reading' }, maxItems: 500 },
        ] } } } },
        responses: {
          202: { description: 'Lecturas aceptadas', content: { 'application/json': { schema: {
            type: 'object',
            properties: {
              accepted: { type: 'integer' }, duplicates: { type: 'integer' },
              alerts_generated: { type: 'integer' },
            },
          } } } },
          401: respuestaError('API key de dispositivo inválida'),
          403: respuestaError('El device_id no corresponde al dispositivo autenticado'),
          422: respuestaError('Payload inválido'),
        },
      },
    },
    '/api/v1/sensors': {
      get: {
        tags: ['Sensores'], summary: 'Listar sensores con estado y última lectura (solo ADMIN)',
        security: bearer,
        responses: {
          200: { description: 'Listado', content: { 'application/json': { schema: {
            type: 'object', properties: {
              count: { type: 'integer' },
              data: { type: 'array', items: { $ref: '#/components/schemas/Sensor' } },
            },
          } } } },
          403: respuestaError('El rol RESIDENTE no accede a valores crudos'),
        },
      },
    },
    '/api/v1/sensors/{id}/data': {
      get: {
        tags: ['Sensores'], summary: 'Histórico de lecturas de un sensor (solo ADMIN)',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          paramFecha('desde'), paramFecha('hasta'),
          { name: 'intervalo', in: 'query', schema: { type: 'string' },
            description: 'Aceptado por compatibilidad; el MVP no agrega las lecturas' },
        ],
        responses: {
          200: { description: 'Serie de lecturas' },
          403: respuestaError('El rol RESIDENTE no accede a valores crudos'),
          404: respuestaError('Sensor no encontrado'),
        },
      },
    },
    '/api/v1/alerts': {
      get: {
        tags: ['Alertas'], summary: 'Listar alertas (el RESIDENTE no recibe valores crudos)',
        security: bearer,
        parameters: [
          { name: 'level', in: 'query', schema: { type: 'string', enum: ['CRITICAL', 'WARNING', 'INFO'] } },
          { name: 'acknowledged', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { 200: { description: 'Listado', content: { 'application/json': { schema: {
          type: 'object', properties: {
            count: { type: 'integer' },
            data: { type: 'array', items: { $ref: '#/components/schemas/Alert' } },
          },
        } } } } },
      },
    },
    '/api/v1/alerts/{id}/ack': {
      post: {
        tags: ['Alertas'], summary: 'Reconocer una alerta por su alert_id (solo ADMIN)',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' },
          description: 'alert_id público, p. ej. alrt-20260831-00423' }],
        responses: {
          200: { description: 'Alerta reconocida' },
          403: respuestaError('Solo ADMIN'), 404: respuestaError('Alerta no encontrada'),
        },
      },
    },
    '/api/v1/dashboard/general': {
      get: {
        tags: ['Dashboards'], summary: 'Salud general del edificio (0–100) y resumen de alertas',
        security: bearer, responses: { 200: { description: 'Resumen general' } },
      },
    },
    '/api/v1/dashboard/structural': {
      get: {
        tags: ['Dashboards'], summary: 'Score estructural y sensores en alerta (solo ADMIN)',
        security: bearer,
        responses: { 200: { description: 'Resumen estructural' }, 403: respuestaError('Solo ADMIN') },
      },
    },
    '/api/v1/dashboard/consumption': {
      get: {
        tags: ['Dashboards'],
        summary: 'Consumo del mes en curso vs. mes anterior, agregado por unidad (solo ADMIN)',
        security: bearer,
        responses: { 200: { description: 'Consumo agregado' }, 403: respuestaError('Solo ADMIN') },
      },
    },
    '/api/v1/dashboard/comfort': {
      get: {
        tags: ['Dashboards'],
        summary: 'Índice de calidad de aire por zona común (el RESIDENTE solo ve la etiqueta)',
        security: bearer, responses: { 200: { description: 'Índice por zona' } },
      },
    },
    '/api/v1/maintenance': {
      get: {
        tags: ['Mantenimiento'], summary: 'Listar tareas (solo ADMIN)', security: bearer,
        parameters: [{ name: 'status', in: 'query',
          schema: { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'DONE'] } }],
        responses: { 200: { description: 'Listado de tareas' }, 403: respuestaError('Solo ADMIN') },
      },
      post: {
        tags: ['Mantenimiento'], summary: 'Crear una tarea (solo ADMIN)', security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: {
          type: 'object', required: ['description'],
          properties: {
            description: { type: 'string' },
            due_date: { type: 'string', format: 'date-time' },
          },
        } } } },
        responses: {
          201: { description: 'Tarea creada', content: { 'application/json': { schema: { $ref: '#/components/schemas/Task' } } } },
          403: respuestaError('Solo ADMIN'), 422: respuestaError('Payload inválido'),
        },
      },
    },
    '/api/v1/maintenance/{id}/complete': {
      post: {
        tags: ['Mantenimiento'],
        summary: 'Completar una tarea, con evidencia opcional (solo ADMIN)',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: { content: { 'multipart/form-data': { schema: {
          type: 'object',
          properties: { evidence: { type: 'string', format: 'binary',
            description: 'JPEG, PNG, WebP o PDF, máx. 5 MB' } },
        } } } },
        responses: {
          200: { description: 'Tarea completada' },
          403: respuestaError('Solo ADMIN'), 404: respuestaError('Tarea no encontrada'),
        },
      },
    },
    '/api/v1/reports/{tipo}': {
      get: {
        tags: ['Reportes'], summary: 'Generar un reporte en PDF (solo ADMIN)', security: bearer,
        parameters: [
          { name: 'tipo', in: 'path', required: true,
            schema: { type: 'string', enum: ['structural_health'] } },
          paramFecha('desde'), paramFecha('hasta'),
        ],
        responses: {
          200: { description: 'PDF', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          403: respuestaError('Solo ADMIN'), 404: respuestaError('Tipo de reporte no soportado'),
        },
      },
    },
    '/health': {
      get: { tags: ['Sistema'], summary: 'Estado del servicio', responses: { 200: { description: 'ok' } } },
    },
  },
};
```

- [ ] **Step 4: Montar Swagger**

En `src/app.js`, **antes** del guard `app.use('/api/v1', authenticate)` para que la documentación quede pública:

```js
import swaggerUi from 'swagger-ui-express';
import { openapiSpec } from './docs/openapi.js';
// ...
app.get('/api/docs.json', (req, res) => res.json(openapiSpec));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));
```

- [ ] **Step 5: Ejecutar el test de documentación**

Run: `npx vitest run tests/integration/docs.test.js`
Expected: PASS — 2 tests.

- [ ] **Step 6: Escribir el seed**

`prisma/seed.js`:

```js
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { hashToken, randomToken } from '../src/utils/hash.js';

const prisma = new PrismaClient();
const BUILDING = 'conjunto-los-robles-bogota';

const DEVICES = [
  { deviceId: 'sensor-accel-col-A1-p1', name: 'Acelerómetro columna A1', sensorType: 'accelerometer_triaxial', category: 'structural',  zone: 'columna-A1',    unit: 'm/s2' },
  { deviceId: 'sensor-accel-col-B2-p1', name: 'Acelerómetro columna B2', sensorType: 'accelerometer_triaxial', category: 'structural',  zone: 'columna-B2',    unit: 'm/s2' },
  { deviceId: 'sensor-crackmeter-viga-B2', name: 'Fisurómetro viga B2',  sensorType: 'crackmeter',             category: 'structural',  zone: 'viga-B2',       unit: 'mm'   },
  { deviceId: 'medidor-energia-general', name: 'Medidor de energía',     sensorType: 'energy_meter',           category: 'consumption', zone: 'cuarto-tecnico', unit: 'kWh' },
  { deviceId: 'medidor-agua-general',    name: 'Medidor de agua',        sensorType: 'water_meter',            category: 'consumption', zone: 'cuarto-tecnico', unit: 'm3'  },
  { deviceId: 'sensor-co2-lobby',        name: 'CO2 lobby',              sensorType: 'co2',                    category: 'comfort',     zone: 'lobby',          unit: 'ppm' },
  { deviceId: 'sensor-co2-gimnasio',     name: 'CO2 gimnasio',           sensorType: 'co2',                    category: 'comfort',     zone: 'gimnasio',       unit: 'ppm' },
  { deviceId: 'sensor-co2-salon',        name: 'CO2 salón comunal',      sensorType: 'co2',                    category: 'comfort',     zone: 'salon-comunal',  unit: 'ppm' },
];

const RULES = [
  { sensorType: 'accelerometer_triaxial', metric: 'magnitude', operator: 'gt', threshold: 10.5, level: 'WARNING',  category: 'structural',  messageTemplate: 'Vibración anómala en {device}: {value} {unit} supera el umbral de {threshold}' },
  { sensorType: 'accelerometer_triaxial', metric: 'magnitude', operator: 'gt', threshold: 12.0, level: 'CRITICAL', category: 'structural',  messageTemplate: 'Vibración crítica en {device}: {value} {unit} supera el umbral de {threshold}' },
  { sensorType: 'crackmeter',             metric: 'mm',        operator: 'gt', threshold: 0.2,  level: 'WARNING',  category: 'structural',  messageTemplate: 'Fisura en {device}: apertura de {value}{unit} supera {threshold}{unit}' },
  { sensorType: 'crackmeter',             metric: 'mm',        operator: 'gt', threshold: 0.5,  level: 'CRITICAL', category: 'structural',  messageTemplate: 'Fisura crítica en {device}: apertura de {value}{unit} supera {threshold}{unit}' },
  { sensorType: 'co2',                    metric: 'ppm',       operator: 'gt', threshold: 1200, level: 'WARNING',  category: 'comfort',     messageTemplate: 'Calidad de aire deficiente en {device}: {value} {unit}' },
  { sensorType: 'co2',                    metric: 'ppm',       operator: 'gt', threshold: 2000, level: 'CRITICAL', category: 'comfort',     messageTemplate: 'Calidad de aire crítica en {device}: {value} {unit}' },
  { sensorType: 'energy_meter',           metric: 'value',     operator: 'gt', threshold: 500,  level: 'INFO',     category: 'consumption', messageTemplate: 'Pico de consumo eléctrico en {device}: {value} {unit}' },
];

const TASKS = [
  { description: 'Calibrar acelerómetros de columnas A1 y B2', status: 'PENDING' },
  { description: 'Inspección visual de fisura en viga B2',      status: 'PENDING' },
  { description: 'Mantenimiento de bomba de presión',           status: 'IN_PROGRESS' },
  { description: 'Limpieza de filtros de ventilación del gimnasio', status: 'PENDING' },
  { description: 'Revisión trimestral del tablero eléctrico',   status: 'DONE' },
];

async function main() {
  const hash = (p) => bcrypt.hashSync(p, 12);

  await prisma.user.createMany({
    data: [
      { email: 'admin@robles.co',     passwordHash: hash('Admin123!'),     role: 'ADMIN',     buildingId: BUILDING },
      { email: 'residente@robles.co', passwordHash: hash('Residente123!'), role: 'RESIDENTE', buildingId: BUILDING },
    ],
    skipDuplicates: true,
  });

  const claves = [];
  for (const d of DEVICES) {
    const apiKey = randomToken();
    await prisma.device.upsert({
      where: { deviceId: d.deviceId },
      update: {},
      create: { ...d, buildingId: BUILDING, apiKeyHash: hashToken(apiKey) },
    });
    claves.push({ device_id: d.deviceId, api_key: apiKey });
  }

  for (const r of RULES) {
    await prisma.alertRule.create({ data: { ...r, buildingId: BUILDING, deviceId: null } });
  }

  await prisma.maintenanceTask.createMany({
    data: TASKS.map((t) => ({ ...t, buildingId: BUILDING })),
  });

  // Única oportunidad de ver las claves: en la base solo queda su SHA-256.
  console.log('\nUsuarios:  admin@robles.co / Admin123!   ·   residente@robles.co / Residente123!');
  console.log('\nAPI keys de dispositivo (guárdalas: no se pueden recuperar):');
  console.table(claves);
  console.log('\nSugerencia: exporta la del acelerómetro para el simulador:');
  console.log(`export DEVICE_KEY=${claves[0].api_key}\n`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```

Registrar el script:

```bash
npm pkg set prisma.seed="node prisma/seed.js"
npm pkg set scripts.seed="node prisma/seed.js"
```

- [ ] **Step 7: Escribir el simulador**

`scripts/simulate.js`:

```js
/**
 * Simulador de sensores. Envía lecturas al endpoint de ingesta.
 *
 *   node scripts/simulate.js                      lecturas normales cada 5 s
 *   node scripts/simulate.js --breach             fuerza el cruce de umbral
 *   node scripts/simulate.js --interval 1000      cambia la cadencia
 *   node scripts/simulate.js --once               una sola lectura y termina
 *
 * Requiere DEVICE_KEY con la API key impresa por `npm run seed`.
 */
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const valor = (n, def) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? def : args[i + 1];
};

const API = valor('api', process.env.API_URL ?? 'http://localhost:3000');
const DEVICE_KEY = process.env.DEVICE_KEY;
const DEVICE_ID = valor('device', 'sensor-accel-col-A1-p1');
const BUILDING = valor('building', 'conjunto-los-robles-bogota');
const INTERVALO = Number(valor('interval', 5000));
const BREACH = flag('breach');

if (!DEVICE_KEY) {
  console.error('Falta DEVICE_KEY. Córrelo así:\n  DEVICE_KEY=<clave> node scripts/simulate.js');
  process.exit(1);
}

/** Con --breach la magnitud ronda 12.5, por encima del umbral WARNING (10.5) del seed. */
function lectura() {
  const base = BREACH ? 12.5 : 9.81;
  const ruido = () => (Math.random() - 0.5) * 0.01;
  return {
    device_id: DEVICE_ID,
    building_id: BUILDING,
    timestamp: new Date().toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: ruido(), y: ruido(), z: base + ruido() },
    battery_pct: 80 + Math.floor(Math.random() * 20),
    firmware_version: '1.4.2',
  };
}

async function enviar() {
  const body = lectura();
  try {
    const res = await fetch(`${API}/api/v1/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    console.log(`[${body.timestamp}] ${res.status}`, json);
  } catch (err) {
    console.error('Fallo al enviar:', err.message);
  }
}

await enviar();
if (!flag('once')) setInterval(enviar, INTERVALO);
```

Registrar: `npm pkg set scripts.simulate="node scripts/simulate.js"`

- [ ] **Step 8: Añadir el compose de despliegue con TLS**

`Caddyfile`:

```
{$DOMAIN} {
    encode gzip
    # Caddy obtiene y renueva el certificado automáticamente (TLS 1.2+ por defecto).
    reverse_proxy api:3000
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
    }
}
```

`docker-compose.prod.yml`:

```yaml
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes: ['pgdata:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U ${POSTGRES_USER}']
      interval: 5s
      retries: 10

  api:
    build: .
    depends_on:
      db: { condition: service_healthy }
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}
      JWT_SECRET: ${JWT_SECRET}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET}
      CORS_ORIGINS: ${CORS_ORIGINS}
      PORT: 3000
    volumes: ['uploads:/app/uploads']
    command: sh -c "npx prisma migrate deploy && node src/server.js"
    # Sin puertos publicados: el único camino hacia la API pasa por Caddy con TLS.

  caddy:
    image: caddy:2-alpine
    depends_on: [api]
    ports: ['80:80', '443:443']
    environment:
      DOMAIN: ${DOMAIN}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config

volumes:
  pgdata:
  uploads:
  caddy_data:
  caddy_config:
```

El servicio `api` no publica puertos: en producción el único acceso es a través de Caddy sobre TLS, lo que cumple RS-B01 sin depender de una regla de firewall.

- [ ] **Step 9: Escribir el README**

`README.md`:

````markdown
# Backend MVP — Gemelo Digital 3D

API REST + ingesta IoT para el gemelo digital de un conjunto residencial.

- **Diseño:** `docs/superpowers/specs/2026-08-31-gemelo-digital-backend-mvp-design.md`
- **Plan de implementación:** `docs/superpowers/plans/2026-08-31-gemelo-digital-backend-mvp.md`

## Arranque local

```bash
cp .env.example .env          # ajusta JWT_SECRET y JWT_REFRESH_SECRET
docker compose up -d db db-test
npx prisma migrate deploy
npm run seed                  # imprime usuarios y API keys
npm run dev
```

Documentación interactiva en http://localhost:3000/api/docs

## Stack completo en contenedores

```bash
docker compose up --build
```

## Probar el flujo de punta a punta

```bash
export DEVICE_KEY=<api key impresa por el seed>
npm run simulate -- --breach   # fuerza una alerta WARNING
```

## Pruebas

```bash
docker compose up -d db-test
DATABASE_URL=postgresql://gemelo:gemelo@localhost:5433/gemelo_test npx prisma migrate deploy
npm test
```

## Roles

| Rol | Acceso |
|---|---|
| `ADMIN` | Todo |
| `RESIDENTE` | `/dashboard/general`, `/dashboard/comfort` y `/alerts`, siempre sin valores numéricos crudos |

## Despliegue

`docker-compose.prod.yml` levanta la API detrás de Caddy, que termina TLS y renueva
el certificado automáticamente. Variables requeridas: `DOMAIN`, `POSTGRES_USER`,
`POSTGRES_PASSWORD`, `POSTGRES_DB`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`.

## Fuera de alcance del MVP

Roles `CONSEJO` y `TECNICO`, broker MQTT, InfluxDB/TimescaleDB, reconciliación completa
del buffer offline, calendario de mantenimiento, multi-tenant real y adjuntos en S3.
Ver la sección 3.2 del documento de diseño.
````

- [ ] **Step 10: Verificar los criterios de aceptación de punta a punta**

```bash
npx vitest run                       # toda la suite debe pasar
docker compose down -v
docker compose up -d --build         # criterio 7: stack completo
sleep 20
curl -s http://localhost:3000/health                     # {"status":"ok",...}
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/docs/   # 200 (criterio 6)
docker compose exec api node prisma/seed.js              # imprime las API keys
```

Con la API key del acelerómetro:

```bash
export DEVICE_KEY=<clave>

# Criterio 1: la lectura aparece en menos de 2 segundos
DEVICE_KEY=$DEVICE_KEY node scripts/simulate.js --once
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@robles.co","password":"Admin123!"}' | jq -r .access_token)
curl -s http://localhost:3000/api/v1/sensors -H "Authorization: Bearer $TOKEN" | jq '.data[0]'

# Criterio 2: la lectura que cruza el umbral genera alerta
DEVICE_KEY=$DEVICE_KEY node scripts/simulate.js --once --breach
curl -s http://localhost:3000/api/v1/alerts -H "Authorization: Bearer $TOKEN" | jq '.data[0]'

# Criterio 3: sin token
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/v1/sensors   # 401

# Criterio 4: RESIDENTE contra datos crudos
RTOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"residente@robles.co","password":"Residente123!"}' | jq -r .access_token)
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:3000/api/v1/sensors/sensor-accel-col-A1-p1/data \
  -H "Authorization: Bearer $RTOKEN"                                            # 403

# Criterio 5: PDF
curl -s http://localhost:3000/api/v1/reports/structural_health \
  -H "Authorization: Bearer $TOKEN" -o /tmp/reporte.pdf && file /tmp/reporte.pdf
```

Marcar cada casilla de la sección 13 del documento de diseño conforme se verifica.

- [ ] **Step 11: Commit final**

```bash
git add .
git commit -m "feat: seed, simulador, documentación Swagger y despliegue con TLS"
```

---

## Verificación final del plan

Al terminar la Task 16, deben cumplirse todos a la vez:

- [ ] `npx vitest run` pasa completo, sin tests omitidos.
- [ ] Cada ruta protegida tiene su par de tests `401`/`403` en `tests/integration/rbac.test.js`.
- [ ] `docker compose up` levanta API y Postgres con ambos healthchecks en verde.
- [ ] `/api/docs` documenta los 16 endpoints implementados.
- [ ] `grep -ri "apartment\|apartamento" src/ prisma/` no arroja resultados (RS-B07).
- [ ] `grep -rn "PrismaClient" src/` solo aparece en `src/repositories/prismaClient.js`.
- [ ] `grep -rn "socket.io" src/services/` no arroja resultados.
- [ ] No existe ningún `router.delete` en `src/routes/`.
