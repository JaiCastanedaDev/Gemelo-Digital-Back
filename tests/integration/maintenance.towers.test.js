import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createTower } from '../helpers/towers.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let adminToken; let t1; let t2; let ajena;
const auth = (req) => req.set('Authorization', `Bearer ${adminToken}`);
const tarea = (over = {}) =>
  prisma.maintenanceTask.create({ data: { buildingId: BUILDING, description: 'Tarea de prueba', ...over } });

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  t1 = await createTower({ name: 'Torre 1', order: 1 });
  t2 = await createTower({ name: 'Torre 2', order: 2 });
  ajena = await createTower({ name: 'Ajena', buildingId: 'otro-conjunto' });
});
afterAll(async () => { await prisma.$disconnect(); });

describe('POST /api/v1/maintenance con torre', () => {
  it('crea la tarea en una torre del conjunto', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance')).send({ description: 'Revisar bomba', tower_id: t1.id });
    expect(res.status).toBe(201);
    expect(res.body.tower_id).toBe(t1.id);
  });

  it('sin tower_id la tarea es del conjunto (tower_id null)', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance')).send({ description: 'Revisar bomba' });
    expect(res.status).toBe(201);
    expect(res.body.tower_id).toBeNull();
  });

  it('acepta tower_id null', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance')).send({ description: 'Revisar bomba', tower_id: null });
    expect(res.status).toBe(201);
    expect(res.body.tower_id).toBeNull();
  });

  it('una torre de otro conjunto responde 404 y no crea la fila', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance')).send({ description: 'Revisar bomba', tower_id: ajena.id });
    expect(res.status).toBe(404);
    expect(await prisma.maintenanceTask.count()).toBe(0);
  });

  it("'common' no es una torre válida en el cuerpo", async () => {
    const res = await auth(request(app).post('/api/v1/maintenance')).send({ description: 'Revisar bomba', tower_id: 'common' });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/v1/maintenance?tower=', () => {
  beforeEach(async () => {
    await tarea({ description: 'De T1', towerId: t1.id });
    await tarea({ description: 'De T2', towerId: t2.id });
    await tarea({ description: 'Del conjunto' });
  });

  it('sin parámetro devuelve todas', async () => {
    expect((await auth(request(app).get('/api/v1/maintenance'))).body.count).toBe(3);
  });

  it('filtra por torre', async () => {
    const res = await auth(request(app).get(`/api/v1/maintenance?tower=${t1.id}`));
    expect(res.body.data.map((t) => t.description)).toEqual(['De T1']);
    expect(res.body.data[0].tower_id).toBe(t1.id);
  });

  it('?tower=common devuelve las del conjunto', async () => {
    const res = await auth(request(app).get('/api/v1/maintenance?tower=common'));
    expect(res.body.data.map((t) => t.description)).toEqual(['Del conjunto']);
  });

  it('una torre ajena responde 404', async () => {
    expect((await auth(request(app).get(`/api/v1/maintenance?tower=${ajena.id}`))).status).toBe(404);
  });
});
