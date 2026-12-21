import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createTower } from '../helpers/towers.js';
import { createDevice } from '../helpers/devices.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

describe('esquema de base de datos', () => {
  it('crea un device con su categoría y zona', async () => {
    const device = await prisma.device.create({
      data: {
        deviceId: 'sensor-accel-col-A1-p1',
        name: 'Acelerómetro columna A1',
        apiKeyHash: 'a'.repeat(64),
        buildingId: 'conjunto-los-robles-bogota',
        sensorType: 'accelerometer_triaxial',
        category: 'structural',
        zone: 'columna-A1',
        unit: 'm/s2',
      },
    });
    expect(device.category).toBe('structural');
    expect(device.isActive).toBe(true);
  });

  it('rechaza dos lecturas con el mismo device y timestamp', async () => {
    await prisma.device.create({
      data: {
        deviceId: 'sensor-co2-lobby', name: 'CO2 lobby', apiKeyHash: 'b'.repeat(64),
        buildingId: 'conjunto-los-robles-bogota', sensorType: 'co2', category: 'comfort',
        zone: 'lobby', unit: 'ppm',
      },
    });
    const ts = new Date('2026-08-31T10:00:00.000Z');
    const base = { deviceId: 'sensor-co2-lobby', timestamp: ts, unit: 'ppm', values: { ppm: 620 } };

    await prisma.reading.create({ data: base });
    await expect(prisma.reading.create({ data: base })).rejects.toThrow();
  });
it('las torres tienen pisos y se borran en cascada', async () => {
    const tower = await createTower({ floors: ['Sótano', 'Piso 1', 'Cubierta'] });
    expect(tower.floors.map((f) => f.order)).toEqual([0, 1, 2]);

    await prisma.tower.delete({ where: { id: tower.id } });
    expect(await prisma.towerFloor.count()).toBe(0);
  });

  it('un sensor conserva su fila si se borra su torre', async () => {
    const tower = await createTower();
    const { device } = await createDevice({ towerId: tower.id, floorId: tower.floors[0].id });

    await prisma.tower.delete({ where: { id: tower.id } });
    const after = await prisma.device.findUnique({ where: { id: device.id } });
    expect(after).not.toBeNull();
    expect(after.towerId).toBeNull();
  });
});
