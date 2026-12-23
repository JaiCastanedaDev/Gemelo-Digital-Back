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

  it('un lote viejo (buffer offline) no hace retroceder el último valor conocido', async () => {
    const ahora = new Date().toISOString();
    await post(payload({ timestamp: ahora, values: { x: 0, y: 0, z: 1 } }));

    const viejo = [1, 2].map((h) =>
      payload({ timestamp: new Date(Date.now() - h * 3600_000).toISOString(), values: { x: 0, y: 0, z: 2 } })
    );
    const res = await post(viejo);
    expect(res.body.accepted).toBe(2);

    const device = await prisma.device.findUnique({ where: { deviceId: 'sensor-accel-col-A1-p1' } });
    expect(device.lastSeenAt.toISOString()).toBe(ahora);
    expect(device.lastValues).toEqual({ x: 0, y: 0, z: 1 });
  });

  it('un reintento de lecturas ya guardadas no vuelve a evaluar reglas', async () => {
    await createRule({ threshold: 10.5 });
    const fuera = payload({ values: { x: 0, y: 0, z: 12 } });

    const primero = await post(fuera);
    expect(primero.body.alerts_generated).toBe(1);
    const reintento = await post(fuera);
    expect(reintento.body).toMatchObject({ accepted: 0, duplicates: 1, alerts_generated: 0 });

    const alertas = await prisma.alert.findMany();
    expect(alertas).toHaveLength(1);
    expect(alertas[0].occurrenceCount).toBe(1);
  });

  it('un timestamp repetido dentro del lote cuenta una sola vez', async () => {
    const ts = new Date().toISOString();
    const res = await post([payload({ timestamp: ts }), payload({ timestamp: ts })]);
    expect(res.body).toMatchObject({ accepted: 1, duplicates: 1 });
    expect(await prisma.reading.count()).toBe(1);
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

describe('POST /api/v1/ingest · conjunto del payload', () => {
  it('rechaza un building_id distinto al del dispositivo', async () => {
    const res = await post(payload({ building_id: 'otro-conjunto' }));
    expect(res.status).toBe(422);
    expect(await prisma.reading.count()).toBe(0);
  });
});
