import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs } from '../helpers/auth.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('auditoría', () => {
  it('registra una acción mutante exitosa con su actor', async () => {
    const token = await loginAs('ADMIN');
    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .send({ refresh_token: 'cualquiera' });

    await new Promise((r) => setImmediate(r));
    const logs = await prisma.auditLog.findMany({ where: { action: { contains: 'logout' } } });
    expect(logs).toHaveLength(1);
    expect(logs[0].actorType).toBe('USER');
    expect(logs[0].actorId).toBe(user.id);
    expect(logs[0].ip).toBeTruthy();
  });

  it('no registra peticiones GET', async () => {
    await request(app).get('/health');
    const logs = await prisma.auditLog.findMany();
    expect(logs).toHaveLength(0);
  });

  it('no registra peticiones mutantes fallidas', async () => {
    await request(app).post('/api/v1/auth/login').send({ email: 'nadie@robles.co', password: 'x' });
    const logs = await prisma.auditLog.findMany();
    expect(logs).toHaveLength(0);
  });
});
