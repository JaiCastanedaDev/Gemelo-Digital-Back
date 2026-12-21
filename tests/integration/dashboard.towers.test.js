import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createTower, insertAlert } from '../helpers/towers.js';
import { loginAs } from '../helpers/auth.js';
import { SCORE_PENALTIES } from '../../src/config/constants.js';

let adminToken; let residenteToken; let t1; let t2; let ajena;
const get = (path, token = adminToken) => request(app).get(path).set('Authorization', `Bearer ${token}`);
let seq = 0;
const dev = (extra) => {
  seq += 1;
  return createDevice({ deviceId: `dev-${seq}`, apiKeyHash: String(seq).padStart(64, '0'), lastSeenAt: new Date(), ...extra });
};

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
  t1 = await createTower({ name: 'Torre 1', order: 1 });
  t2 = await createTower({ name: 'Torre 2', order: 2 });
  ajena = await createTower({ name: 'Ajena', buildingId: 'otro-conjunto' });
});
afterAll(async () => { await prisma.$disconnect(); });

describe('dashboard general por torre', () => {
  beforeEach(async () => {
    const { device: a } = await dev({ towerId: t1.id });
    const { device: b } = await dev({ towerId: t2.id });
    await dev({});
    await insertAlert({ deviceId: a.deviceId, level: 'CRITICAL', towerId: t1.id });
    await insertAlert({ deviceId: b.deviceId, level: 'WARNING', towerId: t2.id });
  });

  it('sin ?tower el puntaje es el de todo el conjunto', async () => {
    const res = await get('/api/v1/dashboard/general');
    expect(res.body.health_score).toBe(100 - SCORE_PENALTIES.CRITICAL - SCORE_PENALTIES.WARNING);
    expect(res.body.sensors.total).toBe(3);
  });

  it('con ?tower cuenta solo esa torre', async () => {
    const res = await get(`/api/v1/dashboard/general?tower=${t1.id}`);
    expect(res.body.health_score).toBe(100 - SCORE_PENALTIES.CRITICAL);
    expect(res.body.sensors.total).toBe(1);
    expect(res.body.alerts_summary).toMatchObject({ CRITICAL: 1, WARNING: 0, total: 1 });
  });

  it('?tower=common cuenta solo las zonas comunes', async () => {
    const res = await get('/api/v1/dashboard/general?tower=common');
    expect(res.body.health_score).toBe(100);
    expect(res.body.sensors.total).toBe(1);
  });

  it('una torre de otro conjunto responde 404', async () => {
    const res = await get(`/api/v1/dashboard/general?tower=${ajena.id}`);
    expect(res.status).toBe(404);
  });
});

describe('dashboard structural por torre', () => {
  it('filtra los sensores en alerta por torre', async () => {
    const { device: a } = await dev({ towerId: t1.id, category: 'structural' });
    const { device: b } = await dev({ towerId: t2.id, category: 'structural' });
    await insertAlert({ deviceId: a.deviceId, level: 'WARNING', towerId: t1.id });
    await insertAlert({ deviceId: b.deviceId, level: 'WARNING', towerId: t2.id });
    const res = await get(`/api/v1/dashboard/structural?tower=${t2.id}`);
    expect(res.body.sensors_in_alert.map((s) => s.sensor_id)).toEqual([b.deviceId]);
    expect(res.body.structural_score).toBe(100 - SCORE_PENALTIES.WARNING);
  });

  it('404 con torre ajena', async () => {
    expect((await get(`/api/v1/dashboard/structural?tower=${ajena.id}`)).status).toBe(404);
  });
});

describe('dashboard consumption por torre', () => {
  it('suma solo el consumo de la torre pedida', async () => {
    const { device: a } = await dev({ towerId: t1.id, category: 'consumption', unit: 'kWh', sensorType: 'power' });
    const { device: b } = await dev({ towerId: t2.id, category: 'consumption', unit: 'kWh', sensorType: 'power' });
    const ts = new Date();
    await prisma.reading.create({ data: { deviceId: a.deviceId, timestamp: ts, unit: 'kWh', values: { value: 2 } } });
    await prisma.reading.create({ data: { deviceId: b.deviceId, timestamp: ts, unit: 'kWh', values: { value: 5 } } });

    const todo = await get('/api/v1/dashboard/consumption');
    expect(todo.body.by_unit[0].current_period).toBe(7);
    const soloT2 = await get(`/api/v1/dashboard/consumption?tower=${t2.id}`);
    expect(soloT2.body.by_unit[0].current_period).toBe(5);
  });

  it('404 con torre ajena', async () => {
    expect((await get(`/api/v1/dashboard/consumption?tower=${ajena.id}`)).status).toBe(404);
  });
});

describe('dashboard comfort por torre', () => {
  it('filtra las zonas por torre y acepta al residente', async () => {
    await dev({ towerId: t1.id, category: 'comfort', zone: 'Lobby 1', sensorType: 'co2', unit: 'ppm', lastValues: { co2: 600 } });
    await dev({ towerId: t2.id, category: 'comfort', zone: 'Lobby 2', sensorType: 'co2', unit: 'ppm', lastValues: { co2: 900 } });
    await dev({ category: 'comfort', zone: 'Gimnasio', sensorType: 'co2', unit: 'ppm', lastValues: { co2: 700 } });

    const res = await get(`/api/v1/dashboard/comfort?tower=${t2.id}`, residenteToken);
    expect(res.status).toBe(200);
    expect(res.body.zones.map((z) => z.zone)).toEqual(['Lobby 2']);
    const comunes = await get('/api/v1/dashboard/comfort?tower=common');
    expect(comunes.body.zones.map((z) => z.zone)).toEqual(['Gimnasio']);
  });

  it('404 con torre ajena', async () => {
    expect((await get(`/api/v1/dashboard/comfort?tower=${ajena.id}`)).status).toBe(404);
  });
});

describe('sensores por torre', () => {
  it('incluye tower_id/floor_id y filtra por torre y por zonas comunes', async () => {
    const { device: a } = await dev({ towerId: t1.id, floorId: t1.floors[1].id });
    await dev({ towerId: t2.id });
    await dev({});

    const todos = await get('/api/v1/sensors');
    expect(todos.body.count).toBe(3);
    const s1 = todos.body.data.find((s) => s.sensor_id === a.deviceId);
    expect(s1).toMatchObject({ tower_id: t1.id, floor_id: t1.floors[1].id });

    expect((await get(`/api/v1/sensors?tower=${t1.id}`)).body.count).toBe(1);
    const comunes = await get('/api/v1/sensors?tower=common');
    expect(comunes.body.count).toBe(1);
    expect(comunes.body.data[0]).toMatchObject({ tower_id: null, floor_id: null });
  });

  it('404 con torre ajena', async () => {
    expect((await get(`/api/v1/sensors?tower=${ajena.id}`)).status).toBe(404);
  });
});
