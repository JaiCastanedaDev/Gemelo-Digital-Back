import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let adminToken; let residenteToken;

async function sensorCO2(deviceId, zone, ppm) {
  await createDevice({
    deviceId, name: `CO2 ${zone}`, sensorType: 'co2', category: 'comfort', zone, unit: 'ppm',
  });
  await prisma.device.update({
    where: { deviceId },
    data: { lastValues: { co2: ppm }, lastSeenAt: new Date() },
  });
}

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/comfort', () => {
  it('clasifica cada zona según el CO2 de su última lectura', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    await sensorCO2('sensor-co2-gym', 'gimnasio', 950);
    await sensorCO2('sensor-co2-salon', 'salon-comunal', 1450);

    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.status).toBe(200);

    const porZona = Object.fromEntries(res.body.zones.map((z) => [z.zone, z.index]));
    expect(porZona).toEqual({ lobby: 'BUENO', gimnasio: 'REGULAR', 'salon-comunal': 'MALO' });
  });

  it('promedia varios sensores de la misma zona', async () => {
    await sensorCO2('sensor-co2-lobby-1', 'lobby', 600);
    await sensorCO2('sensor-co2-lobby-2', 'lobby', 1000);

    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones).toHaveLength(1);
    expect(res.body.zones[0].ppm).toBeCloseTo(800, 6);
    expect(res.body.zones[0].index).toBe('REGULAR');
  });

  it('el ADMIN ve el valor numérico en ppm', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones[0].ppm).toBe(620);
  });

  it('el RESIDENTE solo ve la etiqueta cualitativa', async () => {
    await sensorCO2('sensor-co2-lobby', 'lobby', 620);
    const res = await get('/api/v1/dashboard/comfort', residenteToken);

    expect(res.status).toBe(200);
    expect(res.body.zones[0].index).toBe('BUENO');
    expect(res.body.zones[0].ppm).toBeUndefined();
  });

  it('refleja una lectura ingerida por el Gateway con la llave co2 (la del seed y las reglas)', async () => {
    const { apiKey } = await createDevice({
      deviceId: 'co2-gym', name: 'CO2 gimnasio', sensorType: 'co2', category: 'comfort', zone: 'gimnasio', unit: 'ppm',
    });
    const ingesta = await request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
      device_id: 'co2-gym', building_id: BUILDING, timestamp: new Date().toISOString(),
      sensor_type: 'co2', unit: 'ppm', values: { co2: 950 },
    });
    expect(ingesta.status).toBe(202);

    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones).toEqual([{ zone: 'gimnasio', index: 'REGULAR', sensors: 1, ppm: 950 }]);
  });

  it('omite las zonas cuyos sensores no han reportado', async () => {
    await createDevice({
      deviceId: 'sensor-co2-mudo', name: 'CO2 mudo', sensorType: 'co2',
      category: 'comfort', zone: 'terraza', unit: 'ppm',
    });
    const res = await get('/api/v1/dashboard/comfort', adminToken);
    expect(res.body.zones).toHaveLength(0);
  });
});
