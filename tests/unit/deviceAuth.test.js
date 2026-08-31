import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { deviceAuth } from '../../src/middlewares/deviceAuth.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';

beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); });

/** Simula el trío (req, res, next) de Express para probar el middleware aislado. */
function fakeReq({ key, body }) {
  return { get: (h) => (h.toLowerCase() === 'x-device-key' ? key : undefined), body };
}
const run = (req) => new Promise((resolve, reject) => {
  deviceAuth(req, {}, (err) => (err ? reject(err) : resolve()));
});

describe('deviceAuth', () => {
  it('autentica con una API key válida y expone el device', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-accel-col-A1-p1' } });
    await run(req);
    expect(req.device.deviceId).toBe('sensor-accel-col-A1-p1');
  });

  it('rechaza con 401 si falta el header', async () => {
    await createDevice();
    await expect(run(fakeReq({ body: {} }))).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza con 401 una API key desconocida', async () => {
    await createDevice();
    const req = fakeReq({ key: 'clave-que-no-existe', body: { device_id: 'sensor-accel-col-A1-p1' } });
    await expect(run(req)).rejects.toMatchObject({ status: 401 });
  });

  it('rechaza con 403 si el device_id del payload no es el del dispositivo autenticado', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-de-otro-vecino' } });
    await expect(run(req)).rejects.toMatchObject({ status: 403 });
  });

  it('rechaza con 403 si algún elemento del lote pertenece a otro dispositivo', async () => {
    const { apiKey } = await createDevice();
    const req = fakeReq({
      key: apiKey,
      body: [
        { device_id: 'sensor-accel-col-A1-p1' },
        { device_id: 'sensor-de-otro-vecino' },
      ],
    });
    await expect(run(req)).rejects.toMatchObject({ status: 403 });
  });

  it('rechaza con 401 un dispositivo dado de baja', async () => {
    const { apiKey } = await createDevice({ isActive: false });
    const req = fakeReq({ key: apiKey, body: { device_id: 'sensor-accel-col-A1-p1' } });
    await expect(run(req)).rejects.toMatchObject({ status: 401 });
  });
});
