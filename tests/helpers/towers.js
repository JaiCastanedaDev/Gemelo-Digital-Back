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
