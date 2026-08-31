import { prisma } from '../../src/repositories/prismaClient.js';
import { BUILDING } from './auth.js';

export function createRule(overrides = {}) {
  return prisma.alertRule.create({
    data: {
      buildingId: BUILDING,
      sensorType: 'accelerometer_triaxial',
      deviceId: null,
      metric: 'magnitude',
      operator: 'gt',
      threshold: 10.5,
      level: 'WARNING',
      category: 'structural',
      messageTemplate: 'Vibración en {device}: {value} supera {threshold} {unit}',
      enabled: true,
      ...overrides,
    },
  });
}
