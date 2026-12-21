import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { BUILDING } from '../helpers/auth.js';
import { createTower } from '../helpers/towers.js';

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

  it('copia towerId y floorId del sensor al crear la alerta', async () => {
    const tower = await createTower({ floors: ['Sótano', 'Piso 1'] });
    await prisma.device.update({
      where: { deviceId: 'sensor-accel-col-A1-p1' },
      data: { towerId: tower.id, floorId: tower.floors[1].id },
    });
    await createRule();
    await post(payload(12.0));

    const alerta = await prisma.alert.findFirst();
    expect(alerta.towerId).toBe(tower.id);
    expect(alerta.floorId).toBe(tower.floors[1].id);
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
