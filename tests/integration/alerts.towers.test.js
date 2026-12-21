import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createTower, insertAlert } from '../helpers/towers.js';
import { loginAs } from '../helpers/auth.js';

let adminToken; let residenteToken; let t1; let t2; let ajena;
const get = (path, token = adminToken) => request(app).get(path).set('Authorization', `Bearer ${token}`);

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
  t1 = await createTower({ name: 'Torre 1', order: 1 });
  t2 = await createTower({ name: 'Torre 2', order: 2 });
  ajena = await createTower({ name: 'Ajena', buildingId: 'otro-conjunto' });
  await createDevice({ deviceId: 'd1', apiKeyHash: 'a'.repeat(64), towerId: t1.id, floorId: t1.floors[0].id });
  await createDevice({ deviceId: 'd2', apiKeyHash: 'b'.repeat(64), towerId: t2.id });
  await createDevice({ deviceId: 'd3', apiKeyHash: 'c'.repeat(64) });
  await insertAlert({ deviceId: 'd1', towerId: t1.id, floorId: t1.floors[0].id, level: 'CRITICAL' });
  await insertAlert({ deviceId: 'd2', towerId: t2.id, level: 'WARNING' });
  await insertAlert({ deviceId: 'd3', level: 'INFO' });
});
afterAll(async () => { await prisma.$disconnect(); });

describe('GET /api/v1/alerts?tower=', () => {
  it('sin parámetro devuelve todas las del conjunto', async () => {
    const res = await get('/api/v1/alerts');
    expect(res.body.data).toHaveLength(3);
  });

  it('filtra por torre', async () => {
    const res = await get(`/api/v1/alerts?tower=${t1.id}`);
    expect(res.body.data.map((a) => a.sensor_id)).toEqual(['d1']);
  });

  it('?tower=common devuelve solo las de zonas comunes', async () => {
    const res = await get('/api/v1/alerts?tower=common');
    expect(res.body.data.map((a) => a.sensor_id)).toEqual(['d3']);
  });

  it('combina el filtro de torre con el de nivel', async () => {
    const res = await get(`/api/v1/alerts?tower=${t2.id}&level=CRITICAL`);
    expect(res.body.data).toEqual([]);
  });

  it('una torre de otro conjunto responde 404', async () => {
    const res = await get(`/api/v1/alerts?tower=${ajena.id}`);
    expect(res.status).toBe(404);
    expect(res.body.error?.code ?? res.body.code).toBe('NOT_FOUND');
  });

  it('un valor que no es uuid responde 404', async () => {
    const res = await get('/api/v1/alerts?tower=no-es-uuid');
    expect(res.status).toBe(404);
  });

  it('un uuid inexistente responde 404', async () => {
    const res = await get('/api/v1/alerts?tower=00000000-0000-4000-8000-000000000000');
    expect(res.status).toBe(404);
  });

  it('las alertas llevan tower_id y floor_id (null en zonas comunes)', async () => {
    const res = await get('/api/v1/alerts');
    const porSensor = Object.fromEntries(res.body.data.map((a) => [a.sensor_id, a]));
    expect(porSensor.d1).toMatchObject({ tower_id: t1.id, floor_id: t1.floors[0].id });
    expect(porSensor.d3).toMatchObject({ tower_id: null, floor_id: null });
  });

  it('el residente recibe tower_id y floor_id pero no los valores crudos', async () => {
    const res = await get('/api/v1/alerts', residenteToken);
    const a = res.body.data.find((x) => x.sensor_id === 'd1');
    expect(a.tower_id).toBe(t1.id);
    expect(a.floor_id).toBe(t1.floors[0].id);
    expect(a).not.toHaveProperty('value_triggered');
    expect(a).not.toHaveProperty('threshold_configured');
  });
});
