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
