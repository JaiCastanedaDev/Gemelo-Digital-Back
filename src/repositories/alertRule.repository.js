import { prisma } from './prismaClient.js';

export const alertRuleRepository = {
  /** Reglas del tipo de sensor (deviceId nulo) más las específicas de este dispositivo. */
  findApplicable: ({ buildingId, sensorType, deviceId }) =>
    prisma.alertRule.findMany({
      where: {
        buildingId,
        sensorType,
        enabled: true,
        OR: [{ deviceId: null }, { deviceId }],
      },
    }),
};
