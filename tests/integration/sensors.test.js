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
