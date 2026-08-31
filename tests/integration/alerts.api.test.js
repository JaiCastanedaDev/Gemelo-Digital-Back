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
