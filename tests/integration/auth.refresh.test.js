import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createUser, PASSWORD } from '../helpers/auth.js';
import { REFRESH_REUSE_GRACE_MS } from '../../src/config/constants.js';

beforeEach(async () => {
  await resetDb();
  await createUser('ADMIN', 'admin@robles.co');
});
afterAll(async () => { await prisma.$disconnect(); });

async function loginRaw() {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@robles.co', password: PASSWORD });
  return res.body;
}

describe('refresh rotativo', () => {
  it('el login devuelve también un refresh token y lo persiste hasheado', async () => {
    const body = await loginRaw();
    expect(typeof body.refresh_token).toBe('string');
    const stored = await prisma.refreshToken.findMany();
    expect(stored).toHaveLength(1);
    // Nunca en claro: lo almacenado no puede ser igual al token entregado.
    expect(stored[0].tokenHash).not.toBe(body.refresh_token);
  });

  it('canjea un refresh válido por un par nuevo y revoca el anterior', async () => {
    const { refresh_token: first } = await loginRaw();
    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });

    expect(res.status).toBe(200);
    expect(typeof res.body.access_token).toBe('string');
    expect(res.body.refresh_token).not.toBe(first);

    const tokens = await prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });
    expect(tokens).toHaveLength(2);
    expect(tokens[0].revokedAt).not.toBeNull();
  });

  it('reutilizar un refresh revocado fuera de la ventana de gracia revoca toda la familia', async () => {
    const { refresh_token: first } = await loginRaw();
    await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });
    // La rotación ocurrió "hace" más de la ventana de gracia.
    await prisma.refreshToken.updateMany({
      where: { revokedAt: { not: null } },
      data: { revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) },
    });

    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });
    expect(res.status).toBe(401);

    const active = await prisma.refreshToken.findMany({ where: { revokedAt: null } });
    expect(active).toHaveLength(0);
  });

  it('dentro de la ventana de gracia, reutilizar el token recién rotado da un par nuevo sin revocar la familia', async () => {
    const { refresh_token: first } = await loginRaw();
    const rotado = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });

    const reintento = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: first });
    expect(reintento.status).toBe(200);
    expect(reintento.body.refresh_token).not.toBe(rotado.body.refresh_token);

    // Ambos sucesores siguen sirviendo (dos pestañas, cada una con el suyo).
    const a = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: rotado.body.refresh_token });
    const b = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: reintento.body.refresh_token });
    expect([a.status, b.status]).toEqual([200, 200]);
  });

  it('dos refresh concurrentes con el mismo token no cierran la sesión', async () => {
    const { refresh_token: first } = await loginRaw();
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refresh_token: first }),
      request(app).post('/api/v1/auth/refresh').send({ refresh_token: first }),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
  });

  it('tras un logout no hay gracia: reutilizar ese token responde 401', async () => {
    const { access_token, refresh_token } = await loginRaw();
    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${access_token}`)
      .send({ refresh_token });

    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refresh_token });
    expect(reuse.status).toBe(401);
    expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
  });

  it('el logout revoca el refresh token', async () => {
    const { access_token, refresh_token } = await loginRaw();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${access_token}`)
      .send({ refresh_token });

    expect(res.status).toBe(204);
    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refresh_token });
    expect(reuse.status).toBe(401);
  });

  it('rechaza un refresh token inventado', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').send({ refresh_token: 'inventado' });
    expect(res.status).toBe(401);
  });
});
