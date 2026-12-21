import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createTower } from '../helpers/towers.js';
import { loginAs } from '../helpers/auth.js';

let adminToken; let residenteToken; let t1; let t2;
const HOUR = 3_600_000;

beforeEach(async () => {
  await resetDb();
  t1 = await createTower({ name: 'Torre 1', order: 1 });
  t2 = await createTower({ name: 'Torre 2', order: 2 });
  await createDevice({ deviceId: 'energia-t1', name: 'Energía T1', sensorType: 'energy_meter', category: 'consumption', zone: 'Cuarto', unit: 'kWh', towerId: t1.id });
  await createDevice({ deviceId: 'energia-t2', name: 'Energía T2', sensorType: 'energy_meter', category: 'consumption', zone: 'Cuarto', unit: 'kWh', towerId: t2.id });
  await createDevice({ deviceId: 'agua-comun', name: 'Agua común', sensorType: 'water_meter', category: 'consumption', zone: 'Bombas', unit: 'm³' });
  adminToken = await loginAs('ADMIN');
  residenteToken = await loginAs('RESIDENTE');
});
afterAll(async () => { await prisma.$disconnect(); });

const lectura = (deviceId, timestamp, value, unit = 'kWh') =>
  prisma.reading.create({ data: { deviceId, timestamp, unit, values: { value } } });
const get = (path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('GET /api/v1/dashboard/consumption/daily', () => {
  it('devuelve siete días por unidad, del más antiguo a hoy, con ceros donde no hay lecturas', async () => {
    const res = await get('/api/v1/dashboard/consumption/daily', adminToken);
    expect(res.status).toBe(200);
    const kwh = res.body.by_unit.find((u) => u.unit === 'kWh');
    expect(kwh.daily).toHaveLength(7);
    const fechas = kwh.daily.map((d) => d.date);
    expect([...fechas].sort()).toEqual(fechas);
    expect(kwh.daily.every((d) => d.total === 0)).toBe(true);
  });

  it('suma por día de Bogotá (UTC-5), no por día UTC', async () => {
    // 02:00 UTC de ayer son las 21:00 del día anterior en Bogotá; una hora después, las 22:00 del mismo día.
    const ahora = new Date();
    const base = Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() - 1, 2);
    await lectura('energia-t1', new Date(base), 10);
    await lectura('energia-t1', new Date(base + 1 * HOUR), 5); // 03:00 UTC = 22:00 Bogotá, mismo día que la anterior
    const res = await get('/api/v1/dashboard/consumption/daily', adminToken);
    const kwh = res.body.by_unit.find((u) => u.unit === 'kWh');
    const conDatos = kwh.daily.filter((d) => d.total > 0);
    expect(conDatos).toHaveLength(1);
    expect(conDatos[0].total).toBeCloseTo(15, 6);
  });

  it('filtra por torre y por zonas comunes', async () => {
    const hace = new Date(Date.now() - 2 * HOUR);
    await lectura('energia-t1', hace, 7);
    await lectura('energia-t2', hace, 3);
    await lectura('agua-comun', hace, 40, 'm³');
    const suma = (body, unit) => (body.by_unit.find((u) => u.unit === unit)?.daily ?? []).reduce((a, d) => a + d.total, 0);

    const todo = (await get('/api/v1/dashboard/consumption/daily', adminToken)).body;
    expect(suma(todo, 'kWh')).toBeCloseTo(10, 6);
    const torre1 = (await get(`/api/v1/dashboard/consumption/daily?tower=${t1.id}`, adminToken)).body;
    expect(suma(torre1, 'kWh')).toBeCloseTo(7, 6);
    expect(torre1.by_unit.find((u) => u.unit === 'm³')).toBeUndefined();
    const comunes = (await get('/api/v1/dashboard/consumption/daily?tower=common', adminToken)).body;
    expect(suma(comunes, 'm³')).toBeCloseTo(40, 6);
    expect(comunes.by_unit.find((u) => u.unit === 'kWh')).toBeUndefined();
  });

  it('una torre inexistente responde 404 y el residente puede leerlo', async () => {
    expect((await get('/api/v1/dashboard/consumption/daily?tower=00000000-0000-0000-0000-000000000000', adminToken)).status).toBe(404);
    expect((await get('/api/v1/dashboard/consumption/daily', residenteToken)).status).toBe(200);
    expect((await request(app).get('/api/v1/dashboard/consumption/daily')).status).toBe(401);
  });
});
