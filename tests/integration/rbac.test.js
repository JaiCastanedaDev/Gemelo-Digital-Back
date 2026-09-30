import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs } from '../helpers/auth.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('deny-by-default', () => {
  it('rechaza con 401 una ruta protegida sin token', async () => {
    const res = await request(app).post('/api/v1/auth/logout').send({ refresh_token: 'x' });
    expect(res.status).toBe(401);
  });

  it('rechaza con 401 un token con firma inválida', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firmafalsa')
      .send({ refresh_token: 'x' });
    expect(res.status).toBe(401);
  });

  it('permite el login sin token (ruta en lista blanca)', async () => {
    const token = await loginAs('ADMIN');
    expect(typeof token).toBe('string');
  });
});

describe('matriz de RBAC por ruta', () => {
  const rutas = [
    { method: 'get', path: '/api/v1/sensors' },
    { method: 'get', path: '/api/v1/sensors/cualquiera/data' },
    { method: 'post', path: '/api/v1/alerts/alrt-20200101-00001/ack' },
    { method: 'get', path: '/api/v1/dashboard/structural' },
    { method: 'get', path: '/api/v1/dashboard/consumption' },
    { method: 'get', path: '/api/v1/maintenance' },
    { method: 'post', path: '/api/v1/maintenance' },
    { method: 'get', path: '/api/v1/reports/structural_health' },
  ];

  it.each(rutas)('$method $path responde 401 sin token', async ({ method, path }) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });

  it.each(rutas)('$method $path responde 403 a un RESIDENTE', async ({ method, path }) => {
    const token = await loginAs('RESIDENTE');
    const res = await request(app)[method](path).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});
