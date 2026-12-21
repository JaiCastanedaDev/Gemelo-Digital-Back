import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { BUILDING } from '../helpers/auth.js';

const DEVICE_ID = 'sensor-accel-col-A1-p1';
let apiKey;

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
});
afterAll(async () => { await prisma.$disconnect(); });

/** Inserta una alerta directamente, saltándose el servicio, para probar el invariante en la base. */
const insertAlert = (codeSuffix, ruleId, acknowledged = false) =>
  prisma.alert.create({
    data: {
      alertCode: `alrt-20261021-${codeSuffix}`,
      buildingId: BUILDING,
      deviceId: DEVICE_ID,
      ruleId,
      level: 'WARNING',
      category: 'structural',
      message: 'test',
      valueTriggered: 12,
      thresholdConfigured: 10.5,
      timestamp: new Date(),
      lastOccurrenceAt: new Date(),
      acknowledged,
      acknowledgedAt: acknowledged ? new Date() : null,
    },
  });

const payload = (z, tsOffset = 0) => ({
  device_id: DEVICE_ID,
  building_id: BUILDING,
  timestamp: new Date(Date.now() + tsOffset).toISOString(),
  sensor_type: 'accelerometer_triaxial',
  unit: 'm/s2',
  values: { x: 0, y: 0, z },
});

const post = (body) => request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send(body);

describe('unicidad de alerta activa (B2)', () => {
  it('la base rechaza una segunda alerta activa para el mismo (device, rule)', async () => {
    const rule = await createRule();
    await insertAlert('00001', rule.id);

    // El índice único parcial debe impedir una segunda alerta sin reconocer.
    await expect(insertAlert('00002', rule.id)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('permite una nueva alerta activa una vez reconocida la anterior', async () => {
    const rule = await createRule();
    await insertAlert('00001', rule.id, true); // ya reconocida
    await expect(insertAlert('00002', rule.id, false)).resolves.toBeDefined();
  });

  it('dos ingestas concurrentes sobre el umbral dejan una sola alerta activa', async () => {
    await createRule();

    await Promise.all([post(payload(12.0, 0)), post(payload(13.0, 1000))]);

    expect(await prisma.alert.count({ where: { acknowledged: false } })).toBe(1);
    const alerta = await prisma.alert.findFirst();
    expect(alerta.occurrenceCount).toBe(2);
  });
});
