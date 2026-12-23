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

describe('GET /api/v1/reports/structural_health · rango', () => {
  it('rechaza rangos de más de 366 días', async () => {
    const res = await request(app)
      .get('/api/v1/reports/structural_health?desde=2000-01-01T00:00:00Z&hasta=2026-01-01T00:00:00Z')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(422);
  });
  it('rechaza desde posterior a hasta', async () => {
    const res = await request(app)
      .get('/api/v1/reports/structural_health?desde=2026-02-01T00:00:00Z&hasta=2026-01-01T00:00:00Z')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(422);
  });
});
