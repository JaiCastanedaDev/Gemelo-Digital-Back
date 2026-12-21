export const SCORE_PENALTIES = { CRITICAL: 25, WARNING: 10, INFO: 2, OFFLINE: 5 };
export const OFFLINE_THRESHOLD_MS = 15 * 60 * 1000;

export const CO2_BUENO_MAX = 800;
export const CO2_REGULAR_MAX = 1200;
// Llave de `values` con la que reportan los sensores de confort (sensor_type co2, unidad ppm).
export const COMFORT_METRIC = 'co2';

export const ACCESS_TOKEN_TTL = '15m';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 7;
// Ventana en la que reutilizar un refresh recién rotado no se trata como robo
// (pestañas duplicadas, respuesta perdida y reintento del cliente).
export const REFRESH_REUSE_GRACE_MS = 60 * 1000;

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;

export const INGEST_MAX_BATCH = 500;
export const INGEST_FUTURE_SKEW_MS = 5 * 60 * 1000;
export const INGEST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Paginación de GET /sensors/:id/data (lecturas por página).
export const HISTORY_DEFAULT_LIMIT = 5000;
export const HISTORY_MAX_LIMIT = 10000;

export const ROLES = { ADMIN: 'ADMIN', RESIDENTE: 'RESIDENTE' };
