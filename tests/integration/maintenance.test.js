import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { loginAs, BUILDING } from '../helpers/auth.js';

let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

const crearTarea = (over = {}) =>
  prisma.maintenanceTask.create({
    data: { buildingId: BUILDING, description: 'Revisar bomba de agua', ...over },
  });

describe('GET /api/v1/maintenance', () => {
  it('lista las tareas con su estado', async () => {
    await crearTarea();
    const res = await auth(request(app).get('/api/v1/maintenance'), adminToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      description: 'Revisar bomba de agua',
      status: 'PENDING',
      evidence_url: null,
    });
  });

  it('filtra por estado', async () => {
    await crearTarea();
    await crearTarea({ description: 'Pintar fachada', status: 'DONE' });

    const res = await auth(request(app).get('/api/v1/maintenance?status=DONE'), adminToken);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].description).toBe('Pintar fachada');
  });

  it('responde 422 con un estado inválido', async () => {
    const res = await auth(request(app).get('/api/v1/maintenance?status=EN_PAUSA'), adminToken);
    expect(res.status).toBe(422);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const res = await auth(request(app).get('/api/v1/maintenance'), residenteToken);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/maintenance', () => {
  it('crea una tarea', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance'), adminToken).send({
      description: 'Calibrar acelerómetro A1',
      due_date: '2026-09-15T00:00:00.000Z',
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDING');
    expect(await prisma.maintenanceTask.count()).toBe(1);
  });

  it('responde 422 sin descripción', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance'), adminToken).send({});
    expect(res.status).toBe(422);
  });
});

describe('POST /api/v1/maintenance/:id/complete', () => {
  it('marca la tarea como completada y registra quién la cerró', async () => {
    const tarea = await crearTarea();
    const admin = await prisma.user.findUnique({ where: { email: 'admin@robles.co' } });

    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken
    ).send();

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DONE');
    expect(res.body.completed_at).toBeTruthy();

    const actualizada = await prisma.maintenanceTask.findUnique({ where: { id: tarea.id } });
    expect(actualizada.completedBy).toBe(admin.id);
  });

  it('acepta una evidencia adjunta y guarda su ruta', async () => {
    const tarea = await crearTarea();

    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken
    ).attach('evidence', Buffer.from('contenido-de-prueba'), 'evidencia.jpg');

    expect(res.status).toBe(200);
    expect(res.body.evidence_url).toMatch(/^\/api\/v1\/uploads\//);
  });

  it('devuelve 404 si la tarea no existe', async () => {
    const res = await auth(
      request(app).post('/api/v1/maintenance/00000000-0000-0000-0000-000000000000/complete'),
      adminToken
    ).send();
    expect(res.status).toBe(404);
  });

  it('devuelve 403 a un RESIDENTE', async () => {
    const tarea = await crearTarea();
    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), residenteToken
    ).send();
    expect(res.status).toBe(403);
  });

  it('registra la acción en la auditoría', async () => {
    const tarea = await crearTarea();
    await auth(request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken).send();

    const logs = await prisma.auditLog.findMany({ where: { action: 'maintenance.complete' } });
    expect(logs).toHaveLength(1);
    expect(logs[0].entityId).toBe(tarea.id);
  });

  it('devuelve un 4xx con el formato uniforme si la evidencia supera 5MB', async () => {
    const tarea = await crearTarea();

    const res = await auth(
      request(app).post(`/api/v1/maintenance/${tarea.id}/complete`), adminToken
    ).attach('evidence', Buffer.alloc(6 * 1024 * 1024), 'grande.jpg');

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.body.error).toBeTruthy();
    expect(res.body.error.code).toBe('UPLOAD_LIMIT_FILE_SIZE');
  });
});

describe('POST /api/v1/maintenance · límites', () => {
  it('rechaza descripciones de más de 500 caracteres', async () => {
    const res = await auth(request(app).post('/api/v1/maintenance'), adminToken).send({ description: 'x'.repeat(501) });
    expect(res.status).toBe(422);
  });
});
