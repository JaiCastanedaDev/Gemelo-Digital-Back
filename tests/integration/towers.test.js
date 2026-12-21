import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createTower, insertAlert } from '../helpers/towers.js';
import { loginAs } from '../helpers/auth.js';
import { SCORE_PENALTIES } from '../../src/config/constants.js';

let adminToken; let residenteToken;
const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);
const sensor = (id, extra = {}) =>
  createDevice({ deviceId: id, apiKeyHash: id.padEnd(64, 'x'), lastSeenAt: new Date(), ...extra });

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

describe('GET /api/v1/towers', () => {
  it('devuelve towers: [] y common con todos los sensores en un conjunto sin torres', async () => {
    await sensor('s-1');
    const res = await get('/api/v1/towers', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.towers).toEqual([]);
    expect(res.body.common.sensors).toBe(1);
  });

  it('devuelve common null si no hay sensores sin torre', async () => {
    const t1 = await createTower();
    await sensor('s-1', { towerId: t1.id });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.common).toBeNull();
  });

  it('calcula puntaje y nivel por torre', async () => {
    const t1 = await createTower({ name: 'Torre 1', order: 1 });
    const t2 = await createTower({ name: 'Torre 2', order: 2 });
    const d1 = (await sensor('s-1', { towerId: t1.id })).device;
    await sensor('s-2', { towerId: t2.id });
    await insertAlert({ deviceId: d1.deviceId, level: 'WARNING', towerId: t1.id });

    const res = await get('/api/v1/towers', adminToken);
    const [a, b] = res.body.towers;
    expect(a).toMatchObject({ name: 'Torre 1', level: 'WARNING', health_score: 100 - SCORE_PENALTIES.WARNING });
    expect(a.alerts_summary).toMatchObject({ WARNING: 1, CRITICAL: 0, total: 1 });
    expect(b).toMatchObject({ name: 'Torre 2', level: 'OK', health_score: 100 });
  });

  it('el nivel es CRITICAL si hay alguna crítica activa', async () => {
    const t1 = await createTower();
    const d = (await sensor('s-1', { towerId: t1.id })).device;
    await insertAlert({ deviceId: d.deviceId, level: 'WARNING', towerId: t1.id });
    await insertAlert({ deviceId: d.deviceId, level: 'CRITICAL', towerId: t1.id });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.towers[0].level).toBe('CRITICAL');
  });

  it('una alerta INFO no cambia el nivel', async () => {
    const t1 = await createTower();
    const d = (await sensor('s-1', { towerId: t1.id })).device;
    await insertAlert({ deviceId: d.deviceId, level: 'INFO', towerId: t1.id });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.towers[0].level).toBe('OK');
    expect(res.body.towers[0].health_score).toBe(100 - SCORE_PENALTIES.INFO);
  });

  it('una alerta reconocida no cuenta', async () => {
    const t1 = await createTower();
    const d = (await sensor('s-1', { towerId: t1.id })).device;
    await insertAlert({ deviceId: d.deviceId, level: 'CRITICAL', towerId: t1.id, acknowledged: true });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.towers[0]).toMatchObject({ level: 'OK', health_score: 100 });
  });

  it('ordena torres y pisos por order y expone model_key', async () => {
    await createTower({ name: 'Torre B', order: 2, modelKey: 'building-v01', floors: ['A', 'B', 'C'] });
    await createTower({ name: 'Torre A', order: 1 });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.towers.map((t) => t.name)).toEqual(['Torre A', 'Torre B']);
    expect(res.body.towers[1].model_key).toBe('building-v01');
    expect(res.body.towers[1].floors.map((f) => f.name)).toEqual(['A', 'B', 'C']);
    expect(res.body.towers[0].model_key).toBeNull();
    expect(res.body.towers[0].floors[0]).toEqual({ floor_id: expect.any(String), name: 'Sótano', order: 0 });
  });

  it('no muestra torres de otro conjunto', async () => {
    await createTower({ name: 'Ajena', buildingId: 'otro-conjunto' });
    const res = await get('/api/v1/towers', adminToken);
    expect(res.body.towers).toEqual([]);
  });

  it('el residente también puede listarlas', async () => {
    await createTower();
    const res = await get('/api/v1/towers', residenteToken);
    expect(res.status).toBe(200);
    expect(res.body.towers).toHaveLength(1);
  });

  it('exige autenticación', async () => {
    const res = await request(app).get('/api/v1/towers');
    expect(res.status).toBe(401);
  });
});
