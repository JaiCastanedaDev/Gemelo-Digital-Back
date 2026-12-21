import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';

const BUILDING = 'conjunto-los-robles-bogota';
const PASSWORD = 'Secreta123!';

beforeEach(async () => {
  await resetDb();
  await prisma.user.create({
    data: {
      email: 'admin@robles.co',
      passwordHash: bcrypt.hashSync(PASSWORD, 4),
      role: 'ADMIN',
      buildingId: BUILDING,
    },
  });
});

afterAll(async () => { await prisma.$disconnect(); });

const login = (body) => request(app).post('/api/v1/auth/login').send(body);

describe('POST /api/v1/auth/login', () => {
  it('devuelve un access token con credenciales válidas', async () => {
    const res = await login({ email: 'admin@robles.co', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(typeof res.body.access_token).toBe('string');
    expect(res.body.expires_in).toBe(900);
    expect(res.body.user.role).toBe('ADMIN');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('responde 422 si falta el password', async () => {
    const res = await login({ email: 'admin@robles.co' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('responde 401 genérico con password incorrecto', async () => {
    const res = await login({ email: 'admin@robles.co', password: 'incorrecta' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Credenciales inválidas');
  });

  it('responde 401 con el mismo mensaje si el email no existe (sin enumeración de usuarios)', async () => {
    const res = await login({ email: 'nadie@robles.co', password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Credenciales inválidas');
  });

  it('registra cada intento en login_attempts', async () => {
    await login({ email: 'admin@robles.co', password: 'incorrecta' });
    await login({ email: 'admin@robles.co', password: PASSWORD });
    const attempts = await prisma.loginAttempt.findMany({ orderBy: { timestamp: 'asc' } });
    expect(attempts).toHaveLength(2);
    expect(attempts[0].success).toBe(false);
    expect(attempts[1].success).toBe(true);
  });

  it('bloquea la cuenta 15 minutos tras 5 intentos fallidos', async () => {
    for (let i = 0; i < 5; i += 1) {
      await login({ email: 'admin@robles.co', password: 'incorrecta' });
    }
    const res = await login({ email: 'admin@robles.co', password: PASSWORD });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(res.body.error.details.retry_after).toBeGreaterThan(0);

    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });
    expect(user.lockedUntil).not.toBeNull();
  });

  it('reinicia el contador de fallos tras un login exitoso', async () => {
    await login({ email: 'admin@robles.co', password: 'incorrecta' });
    await login({ email: 'admin@robles.co', password: PASSWORD });
    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });
    expect(user.failedLoginAttempts).toBe(0);
  });

  it('al vencer el bloqueo, un fallo cuenta como el primero y no vuelve a bloquear', async () => {
    await prisma.user.update({
      where: { email: 'admin@robles.co' },
      data: { failedLoginAttempts: 5, lockedUntil: new Date(Date.now() - 1000) },
    });

    const res = await login({ email: 'admin@robles.co', password: 'incorrecta' });
    expect(res.status).toBe(401);

    const user = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });
    expect(user.failedLoginAttempts).toBe(1);
    expect(user.lockedUntil).toBeNull();
  });

  it('un email inexistente también responde 429 tras 5 fallos (sin enumeración por bloqueo)', async () => {
    for (let i = 0; i < 5; i += 1) {
      const r = await login({ email: 'nadie@robles.co', password: 'incorrecta' });
      expect(r.status).toBe(401);
    }
    const res = await login({ email: 'nadie@robles.co', password: 'incorrecta' });
    expect(res.status).toBe(429);
    expect(res.body.error.message).toBe('Cuenta bloqueada temporalmente por intentos fallidos');
    expect(res.body.error.details.retry_after).toBeGreaterThan(0);
  });
});
