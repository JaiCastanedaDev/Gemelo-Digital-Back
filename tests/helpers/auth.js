import bcrypt from 'bcryptjs';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';

export const BUILDING = 'conjunto-los-robles-bogota';
export const PASSWORD = 'Secreta123!';

export async function createUser(role, email = `${role.toLowerCase()}@robles.co`) {
  return prisma.user.create({
    data: { email, passwordHash: bcrypt.hashSync(PASSWORD, 4), role, buildingId: BUILDING },
  });
}

/** Crea el usuario si no existe y devuelve un access token para ese rol. */
export async function loginAs(role) {
  const email = `${role.toLowerCase()}@robles.co`;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) await createUser(role, email);
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  return res.body.access_token;
}
