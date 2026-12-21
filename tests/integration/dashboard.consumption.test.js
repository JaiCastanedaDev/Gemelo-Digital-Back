import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { loginAs } from '../helpers/auth.js';

let adminToken; let residenteToken;

beforeEach(async () => {
  await resetDb();
  await createDevice({
    deviceId: 'medidor-energia-general', name: 'Medidor de energía general',
    sensorType: 'energy_meter', category: 'consumption', zone: 'cuarto-tecnico', unit: 'kWh',
  });
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

/** Inserta directamente para poder fechar lecturas en el mes anterior. */
const lectura = (fecha, valor) =>
  prisma.reading.create({
    data: {
      deviceId: 'medidor-energia-general', timestamp: fecha, unit: 'kWh', values: { value: valor },
    },
  });

const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/consumption', () => {
  it('suma el mes en curso y lo compara contra el mismo tramo del mes anterior', async () => {
    const ahora = new Date();
    const inicioMes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1, 12));
    const inicioMesAnterior = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 1, 12));

    await lectura(inicioMes, 100);
    await lectura(inicioMesAnterior, 80);

    const res = await get('/api/v1/dashboard/consumption', adminToken);

    expect(res.status).toBe(200);
    const kwh = res.body.by_unit.find((u) => u.unit === 'kWh');
    expect(Number(kwh.current_period)).toBeCloseTo(100, 6);
    expect(Number(kwh.previous_period)).toBeCloseTo(80, 6);
    expect(Number(kwh.variation_pct)).toBeCloseTo(25, 4);
  });

  it('devuelve variation_pct nula si el periodo anterior fue cero', async () => {
    const ahora = new Date();
    await lectura(new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1, 12)), 50);

    const res = await get('/api/v1/dashboard/consumption', adminToken);
    expect(res.body.by_unit[0].variation_pct).toBeNull();
  });

  it('no expone ningún dato por apartamento', async () => {
    const res = await get('/api/v1/dashboard/consumption', adminToken);
    const cuerpo = JSON.stringify(res.body).toLowerCase();
    expect(cuerpo).not.toContain('apartment');
    expect(cuerpo).not.toContain('apartamento');
  });

  it('un RESIDENTE puede leer el consumo de las zonas comunes', async () => {
    const res = await get('/api/v1/dashboard/consumption', residenteToken);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.by_unit)).toBe(true);
  });
});
