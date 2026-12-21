import { prisma } from '../../src/repositories/prismaClient.js';
import { BUILDING } from './auth.js';

/** Crea una torre con sus pisos (order = índice del array). */
export async function createTower({
  name = 'Torre 1',
  order = 1,
  modelKey = null,
  floors = ['Sótano', 'Piso 1'],
  buildingId = BUILDING,
} = {}) {
  return prisma.tower.create({
    data: {
      buildingId,
      name,
      order,
      modelKey,
      floors: { create: floors.map((floorName, i) => ({ name: floorName, order: i })) },
    },
    include: { floors: { orderBy: { order: 'asc' } } },
  });
}

let alertSeq = 0;

/** Inserta una alerta directamente (sin pasar por la ingesta). */
export async function insertAlert({ deviceId, level = 'WARNING', category = 'structural', towerId = null, floorId = null, acknowledged = false, buildingId = BUILDING } = {}) {
  alertSeq += 1;
  const now = new Date();
  return prisma.alert.create({
    data: {
      alertCode: `alrt-20260101-${String(alertSeq).padStart(5, '0')}`,
      buildingId,
      deviceId,
      ruleId: `regla-${alertSeq}`,
      level,
      category,
      message: `Alerta ${alertSeq}`,
      valueTriggered: 1,
      thresholdConfigured: 0,
      timestamp: now,
      lastOccurrenceAt: now,
      acknowledged,
      towerId,
      floorId,
    },
  });
}
