import { prisma } from '../../src/repositories/prismaClient.js';
import { hashToken, randomToken } from '../../src/utils/hash.js';
import { BUILDING } from './auth.js';

/** Crea un device y devuelve también la API key en claro, que solo existe aquí. */
export async function createDevice(overrides = {}) {
  const apiKey = randomToken();
  const device = await prisma.device.create({
    data: {
      deviceId: 'sensor-accel-col-A1-p1',
      name: 'Acelerómetro columna A1',
      apiKeyHash: hashToken(apiKey),
      buildingId: BUILDING,
      sensorType: 'accelerometer_triaxial',
      category: 'structural',
      zone: 'columna-A1',
      unit: 'm/s2',
      ...overrides,
    },
  });
  return { device, apiKey };
}
