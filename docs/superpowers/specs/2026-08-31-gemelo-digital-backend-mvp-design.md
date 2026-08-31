# Diseño — Backend MVP · Gemelo Digital 3D para Conjuntos Residenciales

**Fecha:** 2026-08-31
**Estado:** aprobado para implementación
**Stack:** Node.js 22 + Express + PostgreSQL 16 + Prisma
**Documento origen:** REQUERIMIENTO TÉCNICO — BACKEND (MVP)

---

## 1. Propósito

Construir la API y el motor de ingesta IoT de un sistema de Gemelo Digital para un
conjunto residencial. La prioridad del MVP es que la cadena completa
—sensor → ingesta → almacenamiento → evaluación de reglas → alerta → API/WebSocket—
funcione de punta a punta con el mínimo de piezas móviles. La seguridad
(autenticación, RBAC, cifrado, auditoría) no se recorta.

---

## 2. Decisiones tomadas en el diseño

El documento de requerimientos dejó siete puntos ambiguos o contradictorios. Se
resolvieron así:

| # | Ambigüedad en el brief | Decisión |
|---|---|---|
| 1 | RF-B02.3 prohíbe al `RESIDENTE` ver valores crudos, pero no dice qué recibe | `403 Forbidden` seco en `/sensors` y `/sensors/{id}/data`. Lo que sí puede ver llega ya agregado por `/dashboard/*` |
| 2 | La regla es un umbral escalar, pero `values` es un objeto `{x,y,z}`; además no existía tabla de umbrales | Nueva tabla `alert_rules` con un campo `metric` que nombra la llave de `values` o el literal `magnitude` (norma euclidiana) para vectores triaxiales |
| 3 | RF-B05 pide un score 0–100 sin definir la fórmula | Penalización sobre 100 por alertas activas: `CRITICAL −25`, `WARNING −10`, `INFO −2`, `−5` por sensor offline. Piso en 0 |
| 4 | `device_id` (ingesta) y `sensor_id` (alerta) se usan indistintamente; solo existe la tabla `devices` | Una sola entidad. El string natural (`sensor-accel-col-A1-p1`) es la clave pública; la alerta lo expone como `sensor_id` para respetar el contrato 5.2 |
| 5 | `alerts.category` y `/dashboard/comfort` "por zona" exigen datos que `devices` no tenía | Se añaden `devices.category` (`structural`\|`consumption`\|`comfort`) y `devices.zone` |
| 6 | RS-B01 exige TLS "ni en desarrollo expuesto" | TLS terminado en el borde por Caddy en el compose de despliegue. El compose de desarrollo sirve HTTP en `localhost`, que no es un ambiente expuesto |
| 7 | El módulo de mantenimiento no tiene endpoint de creación, por lo que solo tendría las tareas del seed | Se añade `POST /api/v1/maintenance` (ADMIN). **Añadido explícito al alcance del brief** |

Decisiones de herramienta:

| Tema | Decisión | Razón |
|---|---|---|
| ORM | **Prisma** | Esquema declarativo, migraciones versionadas, cliente tipado. Itera rápido mientras el esquema se mueve |
| Series temporales | **Postgres plano**, sin TimescaleDB | El brief condiciona Timescale a "si el volumen lo justifica"; en MVP no lo justifica. Convertir `readings` en hypertable después es una línea de SQL |
| Arquitectura | **Capas horizontales** (routes → controllers → services → repositories) | Elección del equipo. El acoplamiento alerta↔WebSocket se resuelve con un event bus interno |
| Hash de contraseñas | **bcrypt**, coste 12 | RS-B05 |
| Hash de API keys de dispositivo | **SHA-256** | Las claves son aleatorias de 32 bytes: sin riesgo de fuerza bruta. bcrypt costaría ~100 ms por lectura ingerida y no permite lookup indexado |
| PDF | **PDFKit** | Puppeteer arrastra Chromium y lleva la imagen Docker de ~150 MB a >1 GB para un PDF tabular |
| Tiempo real | **Socket.io** sobre el mismo servidor Express | Sin broker MQTT en el MVP |
| Pruebas | **Vitest + Supertest** contra Postgres real | TDD completo |

---

## 3. Alcance

### 3.1 Incluido

- Ingesta HTTP de lecturas de sensores con autenticación por API key de dispositivo.
- Almacenamiento de lecturas y último valor conocido por sensor.
- Motor de reglas de umbral configurable en base de datos, con tres niveles.
- API REST para sensores, alertas, dashboards, mantenimiento y reportes.
- WebSocket para alertas `CRITICAL` y `WARNING` en tiempo real.
- Autenticación JWT con refresh rotativo y RBAC de dos roles: `ADMIN`, `RESIDENTE`.
- Reporte `structural_health` en PDF.
- Auditoría de acciones, documentación Swagger y `docker-compose` funcional.

### 3.2 Fuera de alcance (deuda técnica, fase 2)

- Roles `CONSEJO` y `TECNICO`.
- Broker MQTT dedicado (Mosquitto).
- InfluxDB o TimescaleDB.
- Lógica completa de reconciliación del buffer offline del Gateway. *(El MVP sí
  implementa la parte barata del contrato: acepta lecturas de hasta 7 días de
  antigüedad y las deduplica por restricción única.)*
- Calendario de mantenimiento, órdenes de trabajo automáticas y recordatorios.
- Multi-tenant real. `building_id` existe en todo el modelo de datos para no
  bloquear la evolución, pero el MVP opera con un solo edificio.
- Almacenamiento de adjuntos en S3 (el MVP usa volumen local).
- Caché en memoria de `alert_rules` (el MVP consulta en cada ingesta).
- Emisión por WebSocket de lecturas en vivo (solo se emiten alertas).

---

## 4. Arquitectura

### 4.1 Estructura de directorios

```
src/
  app.js                 Express: middlewares globales, montaje de rutas, Swagger
  server.js              arranque HTTP + Socket.io, apagado ordenado
  config/
    env.js               validación zod de variables de entorno al arrancar
    constants.js         pesos del score, umbrales de confort, TTLs
  routes/                auth, sensors, ingest, alerts, dashboard, maintenance, reports
  controllers/           HTTP puro: parsea, invoca al servicio, formatea
  services/              auth, ingest, rules, alerts, dashboard, maintenance, report
  repositories/          único lugar que instancia y usa el cliente Prisma
  middlewares/           authenticate, authorize, deviceAuth, rateLimit,
                         auditLog, errorHandler
  events/
    bus.js               EventEmitter de proceso
    subscribers/alertSocket.js
  realtime/socket.js     handshake JWT, salas por rol
  validators/            esquemas zod por endpoint
  utils/                 errores tipados, logger pino, serializadores por rol
prisma/
  schema.prisma
  migrations/
  seed.js
scripts/simulate.js      simulador de sensores
tests/
  unit/
  integration/
```

### 4.2 Reglas estructurales

Tres invariantes que la revisión de código debe hacer cumplir:

1. **Ningún controlador importa Prisma.** El acceso a datos pasa siempre por
   `repositories/`, invocado desde `services/`.
2. **Ningún servicio importa Socket.io.** El servicio de alertas publica
   `alert.created` en el bus interno; `events/subscribers/alertSocket.js` es el
   único módulo que traduce eventos a emisiones. Esto permite testear el motor de
   reglas sin levantar servidor, y sustituir el transporte por MQTT en fase 2
   tocando un solo archivo.
3. **Un archivo de servicio por dominio.** No existe un `services.js` general.

### 4.3 Flujo de datos principal

```
Gateway ──POST /api/v1/ingest (X-Device-Key)──> deviceAuth
                                                    │
                                              validación zod ──422──> cliente
                                                    │
                                        readings.create (ignora duplicados)
                                                    │
                                        devices.update (último valor)
                                                    │
                                            rulesService.evaluate()
                                                    │
                                   ┌────────────────┴────────────────┐
                            ¿alerta activa                    sin alerta activa
                            para (device, rule)?                     │
                                   │                          alerts.create
                            incrementa contador                      │
                            (no emite)                    bus.emit('alert.created')
                                                                     │
                                                          alertSocket → Socket.io
                                                          (solo CRITICAL/WARNING)
```

---

## 5. Modelo de datos

Sobre el esquema sugerido en la sección 5.3 del brief se añaden cuatro tablas que
los propios requerimientos exigen aunque no listaran:

| Tabla añadida | Requerimiento que la obliga |
|---|---|
| `alert_rules` | RF-B03.1: umbrales configurables por sensor |
| `refresh_tokens` | RS-B02: invalidar el refresh token al logout |
| `login_attempts` | RF-B04.4: registrar cada intento de login |
| `audit_logs` | RS-B08: auditoría con timestamp, usuario y contexto |

### 5.1 Esquema

```prisma
enum Role            { ADMIN RESIDENTE }
enum AlertLevel      { CRITICAL WARNING INFO }
enum SensorCategory  { structural consumption comfort }
enum RuleOperator    { gt lt }
enum TaskStatus      { PENDING IN_PROGRESS DONE }
enum ActorType       { USER DEVICE SYSTEM }

model User {
  id                  String    @id @default(uuid())
  email               String    @unique
  passwordHash        String
  role                Role
  buildingId          String
  failedLoginAttempts Int       @default(0)
  lockedUntil         DateTime?
  isActive            Boolean   @default(true)
  createdAt           DateTime  @default(now())
}

model RefreshToken {
  id         String    @id @default(uuid())
  userId     String
  tokenHash  String    @unique          // SHA-256
  familyId   String                      // para revocación en cascada
  expiresAt  DateTime
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())
  @@index([userId])
}

model Device {
  id              String         @id @default(uuid())
  deviceId        String         @unique   // "sensor-accel-col-A1-p1"
  name            String
  apiKeyHash      String         @unique   // SHA-256, permite lookup indexado
  buildingId      String
  sensorType      String                   // "accelerometer_triaxial", "crackmeter"...
  category        SensorCategory
  zone            String                   // "lobby", "columna-A1" (nunca un apartamento)
  unit            String
  lastValues      Json?
  lastBatteryPct  Int?
  firmwareVersion String?
  lastSeenAt      DateTime?
  isActive        Boolean        @default(true)
  createdAt       DateTime       @default(now())
  @@index([buildingId, category])
}

model Reading {
  id         BigInt   @id @default(autoincrement())
  deviceId   String                        // FK a Device.deviceId
  timestamp  DateTime
  unit       String
  values     Json
  batteryPct Int?
  createdAt  DateTime @default(now())
  @@unique([deviceId, timestamp])          // idempotencia del buffer offline
  @@index([deviceId, timestamp(sort: Desc)])
}

model AlertRule {
  id              String       @id @default(uuid())
  buildingId      String
  sensorType      String
  deviceId        String?                  // null = aplica a todo el sensorType
  metric          String                   // llave de values, o "magnitude"
  operator        RuleOperator
  threshold       Float
  level           AlertLevel
  category        SensorCategory
  messageTemplate String                   // "Fisura {device}: apertura {value}{unit}"
  enabled         Boolean      @default(true)
  @@index([buildingId, sensorType, enabled])
}

model Alert {
  id                  String     @id @default(uuid())
  alertCode           String     @unique   // "alrt-20250624-00423"
  buildingId          String
  deviceId            String                // se serializa como sensor_id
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
  @@index([deviceId, ruleId, acknowledged])  // soporta la deduplicación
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
}

model LoginAttempt {
  id        String   @id @default(uuid())
  email     String
  ip        String
  success   Boolean
  timestamp DateTime @default(now())
  @@index([email, timestamp])
}

model AuditLog {
  id         String    @id @default(uuid())
  actorType  ActorType
  actorId    String?
  action     String                        // "alert.ack", "maintenance.complete"
  entityType String?
  entityId   String?
  context    Json?
  ip         String?
  timestamp  DateTime  @default(now())
  @@index([timestamp])
}
```

### 5.2 Notas del esquema

**Relaciones.** `Reading.deviceId`, `Alert.deviceId` y `AlertRule.deviceId`
referencian `Device.deviceId` (la clave natural, no el UUID interno), y se
declaran como relaciones Prisma con `@relation(fields: [deviceId], references:
[deviceId])`. Se usa la clave natural porque es la que viaja en el payload del
Gateway y en los contratos públicos; el UUID nunca sale de la base de datos.

**Generación de `alertCode`.** Formato `alrt-YYYYMMDD-NNNNN`, donde `NNNNN` es un
contador de cinco dígitos que se reinicia cada día. Se implementa con una tabla
`alert_counters (day DATE PRIMARY KEY, counter INT)` y un upsert atómico
`INSERT ... ON CONFLICT (day) DO UPDATE SET counter = alert_counters.counter + 1
RETURNING counter`, ejecutado dentro de la misma transacción que crea la alerta.
Se prefiere sobre una secuencia Postgres porque el reinicio diario es automático y
no requiere un job de mantenimiento. La unicidad la garantiza además la
restricción `@unique` de la columna.

### 5.3 Política de retención

Nada se borra (RS-B08). No existe ningún endpoint `DELETE` en la API. `Device`,
`User` y `MaintenanceTask` usan baja lógica vía `isActive`.

---

## 6. API

Prefijo `/api/v1`. Todas las rutas exigen JWT salvo la lista blanca explícita.

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/auth/login` | público |
| POST | `/auth/refresh` | público |
| POST | `/auth/logout` | autenticado |
| POST | `/ingest` | API key de dispositivo |
| GET | `/sensors` | ADMIN |
| GET | `/sensors/{id}/data` | ADMIN |
| GET | `/alerts` | ADMIN · RESIDENTE (serializado) |
| POST | `/alerts/{id}/ack` | ADMIN |
| GET | `/dashboard/general` | ADMIN · RESIDENTE (serializado) |
| GET | `/dashboard/structural` | ADMIN |
| GET | `/dashboard/consumption` | ADMIN |
| GET | `/dashboard/comfort` | ADMIN · RESIDENTE (cualitativo) |
| GET | `/maintenance` | ADMIN |
| POST | `/maintenance` | ADMIN |
| POST | `/maintenance/{id}/complete` | ADMIN |
| GET | `/reports/{tipo}` | ADMIN |
| GET | `/health` | público |
| GET | `/api/docs` | público |

`RESIDENTE` queda limitado a estado general, alertas y calidad de aire de zonas
comunes, conforme a RF-B04.3. Los dashboards `structural` y `consumption` son solo
ADMIN.

### 6.1 Ingesta

`POST /api/v1/ingest`, header `X-Device-Key`. Acepta un objeto o un arreglo de
hasta 500 elementos con el payload de la sección 5.1 del brief.

Secuencia:

1. `deviceAuth` hashea la clave con SHA-256 y busca el device por `apiKeyHash`
   (lookup indexado). Sin coincidencia → `401`.
2. Se verifica que `payload.device_id` coincida con el dispositivo autenticado.
   Si no → `403`. Sin esta comprobación un sensor podría suplantar a otro.
3. Validación zod. Fallo → `422` con el detalle de los campos inválidos.
   `timestamp` debe ser ISO-8601 UTC, no más de 5 minutos en el futuro
   (tolerancia de reloj) y no más de 7 días en el pasado (contrato del buffer).
4. Inserción de la lectura ignorando conflictos con la restricción única
   `(deviceId, timestamp)`.
5. Actualización de `lastValues`, `lastSeenAt`, `lastBatteryPct`,
   `firmwareVersion` en `devices`.
6. Evaluación de reglas (sección 7).
7. Respuesta `202` con `{ "accepted": n, "duplicates": n, "alerts_generated": n }`.

### 6.2 Contratos de respuesta

Los contratos de las secciones 5.1 y 5.2 del brief se respetan literalmente. En la
alerta, `Alert.deviceId` se serializa como `sensor_id` y `alertCode` como
`alert_id`.

Serialización para `RESIDENTE`: se omiten `value_triggered` y
`threshold_configured`. Recibe `alert_id`, `level`, `category`, `message`,
`timestamp` y `acknowledged`.

Errores en formato uniforme:
`{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }`.

---

## 7. Motor de reglas

### 7.1 Evaluación

Para cada lectura se cargan las reglas con `enabled = true` que cumplan
`buildingId` y `sensorType` del device, y cuyo `deviceId` sea `null` o igual al
del device.

Por cada regla se extrae el escalar de `values`:

- si `metric === "magnitude"` → `sqrt(x² + y² + z²)`;
- en otro caso → `values[metric]`. Si la llave no existe, la regla se omite y se
  registra una advertencia en el log (no es un error de la lectura).

Se aplica el operador (`gt` o `lt`) contra `threshold`. Si se cruza, hay
candidato a alerta.

### 7.2 Deduplicación

Sin deduplicación, un sensor que reporta cada 10 segundos por encima del umbral
generaría 8.640 alertas diarias e inutilizaría el dashboard. La regla:

> Se crea una alerta nueva **solo si no existe ya una alerta con
> `acknowledged = false` para el mismo par `(deviceId, ruleId)`**.

Si ya existe, se incrementa `occurrenceCount`, se actualizan `valueTriggered` y
`lastOccurrenceAt`, y **no** se emite nada por WebSocket. La condición se reabre
únicamente después de que un ADMIN reconozca la alerta.

### 7.3 Emisión en tiempo real

`alertsService` publica `alert.created` en el bus. El suscriptor emite por
Socket.io solo alertas `CRITICAL` y `WARNING` (RF-B03.4); las `INFO` se persisten
sin notificar.

Socket.io valida el JWT de acceso en el handshake y asigna al cliente la sala
`building:{id}:admin` o `building:{id}:residente`. La sala de residentes recibe la
alerta pasada por el serializador reducido.

---

## 8. Seguridad

| Req. | Implementación |
|---|---|
| RS-B01 | Caddy termina TLS 1.2+ en `docker-compose.prod.yml`, con HSTS y redirección 301. El compose de desarrollo sirve HTTP solo en `localhost` |
| RS-B02 | Access token 15 min con claims `sub`, `role`, `buildingId`. Refresh 7 días, hasheado en DB y **rotativo**: al usarlo se revoca y se emite uno nuevo. Reutilizar un refresh ya revocado revoca toda la familia (`familyId`). Logout revoca |
| RS-B03 | Guard montado sobre todo `/api/v1` que exige JWT, con lista blanca explícita: `/auth/login`, `/auth/refresh`, `/ingest`, `/health`, `/api/docs`. Un endpoint nuevo nace protegido. Encima, `authorize(...roles)` por ruta |
| RS-B04 | API key de dispositivo aleatoria de 32 bytes, almacenada como SHA-256, independiente de las credenciales de usuario |
| RS-B05 | bcrypt coste 12. `pino` con redacción de `password`, `token`, `authorization` y `x-device-key` |
| RS-B06 | `express-rate-limit` por IP en `/auth/login`, más bloqueo por usuario: al quinto fallo, `lockedUntil = now + 15 min`. Credenciales inválidas → `401` genérico (sin enumeración de usuarios); cuenta bloqueada → `429` con `retry_after` |
| RS-B07 | **Garantía estructural**: no existe tabla de apartamentos ni campo que ligue un sensor a una unidad privada. `devices.zone` es texto de zona común. Un dato que el esquema no puede representar no puede filtrarse por error |
| RS-B08 | Middleware `auditLog` en toda ruta mutante: actor, acción, entidad, contexto, IP, timestamp. Sin endpoints `DELETE` |

Higiene adicional: `helmet`, CORS con lista blanca de orígenes, límite de tamaño
de body, y validación zod de variables de entorno al arrancar — el proceso no
levanta si falta `JWT_SECRET`, `JWT_REFRESH_SECRET` o `DATABASE_URL`.

---

## 9. Dashboards

### 9.1 Score de salud

Una sola función `computeScore(filtro)`, usada por `general` (sin filtro) y por
`structural` (con `category = 'structural'`). No existen dos implementaciones que
puedan divergir.

```
score = 100
  − 25 × (alertas activas CRITICAL)
  − 10 × (alertas activas WARNING)
  −  2 × (alertas activas INFO)
  −  5 × (sensores sin reportar en más de 15 min)
score = max(score, 0)
```

Los pesos viven en `config/constants.js`. Hacerlos editables por ADMIN es fase 2.

### 9.2 Endpoints

- **`/dashboard/general`** — score, conteo de alertas activas por nivel, sensores
  online vs. offline.
- **`/dashboard/structural`** — score filtrado por `structural` y lista de
  sensores con alerta activa de esa categoría.
- **`/dashboard/consumption`** — los devices de `category = 'consumption'`
  reportan **consumo incremental del intervalo** en `values.value`, con la unidad
  en `devices.unit` (kWh, m³). Se suma el mes en curso, se compara contra el mismo
  tramo del mes anterior y se devuelve la variación porcentual. Agrupado por
  unidad, nunca por apartamento.
- **`/dashboard/comfort`** — agrupa los devices de `category = 'comfort'` por
  `zone`, toma su última lectura y la mapea a un índice cualitativo:
  CO₂ `< 800 ppm` → `BUENO`, `800–1200` → `REGULAR`, `> 1200` → `MALO`. El ADMIN
  recibe además el valor en ppm; el `RESIDENTE`, solo la etiqueta.

---

## 10. Mantenimiento y reportes

`GET /api/v1/maintenance` admite filtro por `status`.
`POST /api/v1/maintenance` crea una tarea (añadido al alcance del brief; sin él el
módulo solo tendría las tareas del seed).
`POST /api/v1/maintenance/{id}/complete` marca la tarea como `DONE` y acepta un
adjunto opcional vía `multer` sobre un volumen local, guardando la ruta en
`evidenceUrl`. S3 es fase 2.

`GET /api/v1/reports/structural_health?desde&hasta` genera un PDF con PDFKit,
transmitido como stream con `Content-Type: application/pdf`. Contenido: score
estructural del periodo, alertas estructurales ocurridas, y tabla de sensores
estructurales con su última lectura y estado. Solo ADMIN. Un `tipo` no soportado
devuelve `404`.

---

## 11. Pruebas

Vitest + Supertest contra un Postgres real levantado como servicio `db-test` en el
compose. Se elige sobre testcontainers por simplicidad y velocidad de arranque.

**Unitarias**
- `rulesService`: extracción de métrica por llave, cálculo de `magnitude`,
  operadores `gt`/`lt`, llave inexistente, y **deduplicación** (alerta activa
  existente incrementa contador y no emite).
- `computeScore`: casos numéricos exactos, incluido el piso en 0.
- Serializadores por rol: el de `RESIDENTE` nunca incluye `value_triggered` ni
  `threshold_configured`.
- `deviceAuth`: clave válida, clave inválida, y `device_id` que no coincide con el
  dispositivo autenticado.

**Integración** — cada criterio de aceptación de la sección 6 del brief se
convierte en un test nombrado y ejecutable:

1. Lectura ingerida aparece en `GET /sensors` en menos de 2 s.
2. Lectura que cruza el umbral genera alerta en `GET /alerts` y emite por WebSocket.
3. Login con JWT; rutas protegidas rechazan sin token y con rol insuficiente.
4. `RESIDENTE` recibe `403` en `/sensors/{id}/data`.
5. Se genera un PDF válido de `structural_health`.
6. Swagger responde en `/api/docs`.
7. El stack completo levanta con `docker-compose up`.

**RBAC negativo** — por cada ruta protegida, dos tests obligatorios: `401` sin
token y `403` con rol insuficiente. Es lo que hace de RS-B03 algo verificable en
lugar de una aspiración.

---

## 12. Infraestructura

`docker-compose.yml`: servicio `api` (Node 22 alpine, build multi-etapa) y
servicio `db` (Postgres 16 alpine con volumen persistente), ambos con healthcheck.
`docker-compose.prod.yml` añade Caddy al frente para TLS.

`prisma/seed.js` crea: un edificio, un usuario `ADMIN`, un usuario `RESIDENTE`,
ocho devices repartidos entre las tres categorías y tres zonas, las reglas de
umbral correspondientes y algunas tareas de mantenimiento. Imprime las API keys
generadas en claro una sola vez, para el simulador.

`scripts/simulate.js` envía lecturas periódicas usando las API keys del seed y
acepta `--breach` para forzar el cruce de umbral y observar la alerta emitida por
WebSocket en vivo.

Swagger con `swagger-jsdoc` + `swagger-ui-express` en `/api/docs`.
`.env.example` versionado; los secretos nunca.

---

## 13. Criterios de aceptación

- [ ] Un sensor simulado envía datos a `/api/v1/ingest` y aparece en
      `GET /api/v1/sensors` en menos de 2 segundos.
- [ ] Una lectura que cruza el umbral genera una alerta visible en
      `GET /api/v1/alerts` y se emite por WebSocket.
- [ ] Lecturas repetidas sobre el mismo umbral no generan alertas duplicadas:
      incrementan `occurrenceCount` de la alerta activa.
- [ ] Login funcional con JWT; las rutas protegidas rechazan peticiones sin token
      o con rol insuficiente.
- [ ] `RESIDENTE` recibe `403` en `/sensors/{id}/data`.
- [ ] Se genera un reporte PDF de `structural_health`.
- [ ] Documentación Swagger disponible en `/api/docs`.
- [ ] Todo corre localmente con `docker-compose up` (API + Postgres).
- [ ] La suite de pruebas pasa completa.
