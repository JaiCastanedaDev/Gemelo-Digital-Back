/**
 * Spec OpenAPI 3.0 del backend, escrito como objeto estático y versionado.
 *
 * Se prefiere sobre la extracción con swagger-jsdoc desde comentarios JSDoc: es
 * determinista, no depende de que nadie olvide anotar un handler, y vive bajo
 * control de versiones como cualquier otro archivo. Las rutas se declaran
 * relativas al prefijo `/api/v1` (ver `servers`).
 */

const bearerAuth = [{ bearerAuth: [] }];
const publico = [];

const towerParam = {
  name: 'tower',
  in: 'query',
  description:
    'Filtra por torre: un tower_id del conjunto o "common" (zonas comunes, sin torre). ' +
    'Sin el parámetro, todo el conjunto. Una torre inexistente o de otro conjunto responde 404.',
  schema: { type: 'string' },
};

const errorResponse = {
  description: 'Error en formato uniforme',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Gemelo Digital — API Backend',
    version: '0.1.0',
    description:
      'API del Gemelo Digital 3D para conjuntos residenciales: ingesta IoT, motor de ' +
      'reglas, alertas, dashboards, mantenimiento y reportes. Todas las rutas exigen JWT ' +
      'salvo la lista blanca (login, refresh, ingesta por API key de dispositivo).',
  },
  servers: [{ url: '/api/v1', description: 'Prefijo de la API' }],
  tags: [
    { name: 'Auth', description: 'Autenticación JWT con refresh rotativo' },
    { name: 'Ingesta', description: 'Ingesta de lecturas por API key de dispositivo' },
    { name: 'Sensores', description: 'Consulta de sensores y lecturas crudas (solo ADMIN)' },
    { name: 'Alertas', description: 'Alertas generadas por el motor de reglas' },
    { name: 'Dashboards', description: 'Score de salud y agregados por categoría' },
    { name: 'Mantenimiento', description: 'Tareas de mantenimiento y evidencias' },
    { name: 'Reportes', description: 'Generación de reportes en PDF' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token de 15 min obtenido en /auth/login o /auth/refresh.',
      },
      deviceKey: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Device-Key',
        description: 'Clave de dispositivo (32 bytes) para la ingesta de lecturas.',
      },
    },
    schemas: {
      TowersResponse: {
        type: 'object',
        properties: {
          building_id: { type: 'string' },
          towers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tower_id: { type: 'string' },
                name: { type: 'string' },
                order: { type: 'integer' },
                model_key: { type: 'string', nullable: true, description: 'Modelo IFC (/models/{model_key}.ifc); null = sin modelo.' },
                floors: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { floor_id: { type: 'string' }, name: { type: 'string' }, order: { type: 'integer' } },
                  },
                },
                health_score: { type: 'integer', minimum: 0, maximum: 100 },
                level: { type: 'string', enum: ['CRITICAL', 'WARNING', 'OK'] },
                alerts_summary: { type: 'object' },
              },
            },
          },
          common: { type: 'object', nullable: true },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { nullable: true },
            },
            required: ['code', 'message'],
          },
        },
      },
      TokenResponse: {
        type: 'object',
        properties: {
          access_token: { type: 'string' },
          refresh_token: { type: 'string' },
          token_type: { type: 'string', example: 'Bearer' },
          expires_in: { type: 'integer', example: 900 },
        },
      },
      Reading: {
        type: 'object',
        required: ['device_id', 'building_id', 'timestamp', 'sensor_type', 'unit', 'values'],
        properties: {
          device_id: { type: 'string', example: 'sensor-accel-col-A1-p1' },
          building_id: { type: 'string' },
          timestamp: {
            type: 'string',
            format: 'date-time',
            description: 'ISO-8601 en UTC (sufijo Z). Máx. 5 min en el futuro, 7 días en el pasado.',
          },
          sensor_type: { type: 'string', example: 'accelerometer_triaxial' },
          unit: { type: 'string', example: 'g' },
          values: {
            type: 'object',
            additionalProperties: { type: 'number' },
            example: { x: 0.01, y: 0.02, z: 1.0 },
          },
          battery_pct: { type: 'integer', minimum: 0, maximum: 100 },
          firmware_version: { type: 'string' },
        },
      },
      IngestResult: {
        type: 'object',
        properties: {
          accepted: { type: 'integer' },
          duplicates: { type: 'integer' },
          alerts_generated: { type: 'integer' },
        },
      },
    },
  },
  security: bearerAuth,
  paths: {
    '/towers': {
      get: {
        tags: ['Torres'],
        summary: 'Torres del conjunto con sus pisos, puntaje y nivel (ADMIN y RESIDENTE)',
        responses: {
          200: {
            description:
              'Torres ordenadas por order, con pisos, health_score, level (CRITICAL|WARNING|OK) y alerts_summary. `common` resume las zonas comunes y es null si no hay sensores sin torre.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/TowersResponse' } } },
          },
          401: errorResponse,
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Inicia sesión y emite tokens',
        security: publico,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Credenciales válidas',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/TokenResponse' } },
            },
          },
          401: errorResponse,
          429: errorResponse,
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rota el refresh token y emite un nuevo access token',
        security: publico,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: { refresh_token: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Token rotado',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/TokenResponse' } },
            },
          },
          401: errorResponse,
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoca el refresh token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: { refresh_token: { type: 'string' } },
              },
            },
          },
        },
        responses: { 204: { description: 'Sesión cerrada' }, 401: errorResponse },
      },
    },
    '/ingest': {
      post: {
        tags: ['Ingesta'],
        summary: 'Ingesta de una lectura o un lote (máx. 500)',
        security: [{ deviceKey: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                oneOf: [
                  { $ref: '#/components/schemas/Reading' },
                  { type: 'array', items: { $ref: '#/components/schemas/Reading' }, maxItems: 500 },
                ],
              },
            },
          },
        },
        responses: {
          202: {
            description: 'Lecturas aceptadas',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/IngestResult' } },
            },
          },
          401: errorResponse,
          403: errorResponse,
          422: errorResponse,
        },
      },
    },
    '/sensors': {
      get: {
        tags: ['Sensores'],
        summary: 'Lista los sensores del edificio con su estado (solo ADMIN)',
        responses: {
          200: { description: 'Listado de sensores' },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/sensors/{id}/data': {
      get: {
        tags: ['Sensores'],
        summary: 'Lecturas crudas de un sensor en un rango (solo ADMIN)',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date-time' } },
          {
            name: 'limit',
            in: 'query',
            description: 'Lecturas por página (por defecto 5000, máx. 10000).',
            schema: { type: 'integer', minimum: 1, maximum: 10000 },
          },
        ],
        responses: {
          200: {
            description:
              'Una página de lecturas en orden ascendente. Si has_more es true, pedir la siguiente con desde=next_desde (mismo hasta).',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    sensor_id: { type: 'string' },
                    unit: { type: 'string' },
                    count: { type: 'integer', description: 'Lecturas de esta página' },
                    data: { type: 'array', items: { type: 'object' } },
                    has_more: { type: 'boolean' },
                    next_desde: { type: 'string', format: 'date-time', nullable: true },
                  },
                },
              },
            },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/alerts': {
      get: {
        tags: ['Alertas'],
        summary: 'Lista alertas (ADMIN completo; RESIDENTE serializado)',
        parameters: [
          {
            name: 'level',
            in: 'query',
            schema: { type: 'string', enum: ['CRITICAL', 'WARNING', 'INFO'] },
          },
          {
            name: 'acknowledged',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
          },
        ],
        responses: {
          200: { description: 'Listado de alertas' },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/alerts/{id}/ack': {
      post: {
        tags: ['Alertas'],
        summary: 'Reconoce una alerta por su código público (solo ADMIN)',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', example: 'alrt-20250624-00423' },
          },
        ],
        responses: {
          200: { description: 'Alerta reconocida' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/dashboard/general': {
      get: {
        tags: ['Dashboards'],
        summary: 'Score general, resumen de alertas y sensores online/offline',
        responses: { 200: { description: 'Dashboard general' }, 401: errorResponse, 403: errorResponse },
      },
    },
    '/dashboard/structural': {
      get: {
        tags: ['Dashboards'],
        summary: 'Score estructural y sensores con alerta activa (solo ADMIN)',
        responses: { 200: { description: 'Dashboard estructural' }, 401: errorResponse, 403: errorResponse },
      },
    },
    '/dashboard/consumption': {
      get: {
        tags: ['Dashboards'],
        summary: 'Consumo del mes vs. mes anterior por unidad (ADMIN y RESIDENTE)',
        responses: { 200: { description: 'Dashboard de consumo' }, 401: errorResponse, 403: errorResponse },
      },
    },
    '/dashboard/consumption/daily': {
      get: {
        tags: ['Dashboards'],
        summary: 'Consumo de los últimos 7 días por unidad, por día de Bogotá (ADMIN y RESIDENTE)',
        responses: { 200: { description: 'Totales diarios por unidad' }, 401: errorResponse, 403: errorResponse, 404: errorResponse },
      },
    },
    '/dashboard/comfort': {
      get: {
        tags: ['Dashboards'],
        summary: 'Calidad de aire por zona (ADMIN con ppm; RESIDENTE solo etiqueta)',
        responses: { 200: { description: 'Dashboard de confort' }, 401: errorResponse, 403: errorResponse },
      },
    },
    '/maintenance': {
      get: {
        tags: ['Mantenimiento'],
        summary: 'Lista tareas, filtrable por estado (solo ADMIN)',
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'DONE'] },
          },
        ],
        responses: { 200: { description: 'Listado de tareas' }, 401: errorResponse, 403: errorResponse },
      },
      post: {
        tags: ['Mantenimiento'],
        summary: 'Crea una tarea de mantenimiento (solo ADMIN)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['description'],
                properties: {
                  description: { type: 'string', minLength: 3 },
                  due_date: { type: 'string', format: 'date-time' },
                  tower_id: { type: 'string', nullable: true, description: 'Torre de la tarea; null o ausente = conjunto.' },
                },
              },
            },
          },
        },
        responses: { 201: { description: 'Tarea creada' }, 401: errorResponse, 403: errorResponse, 422: errorResponse },
      },
    },
    '/maintenance/{id}/complete': {
      post: {
        tags: ['Mantenimiento'],
        summary: 'Marca una tarea como DONE con evidencia opcional (solo ADMIN)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: false,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: { evidence: { type: 'string', format: 'binary' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Tarea completada' },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
          413: errorResponse,
        },
      },
    },
    '/reports/{tipo}': {
      get: {
        tags: ['Reportes'],
        summary: 'Genera un reporte en PDF (solo ADMIN). Único tipo: structural_health',
        parameters: [
          {
            name: 'tipo',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: ['structural_health'] },
          },
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date-time' } },
        ],
        responses: {
          200: {
            description: 'PDF del reporte',
            content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
  },
};

// El filtro ?tower= lo comparten todas las consultas por torre.
for (const path of ['/sensors', '/alerts', '/maintenance', '/dashboard/general', '/dashboard/structural', '/dashboard/consumption', '/dashboard/consumption/daily', '/dashboard/comfort']) {
  const op = openapiSpec.paths[path].get;
  op.parameters = [...(op.parameters ?? []), towerParam];
}
