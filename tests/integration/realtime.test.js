import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import app from '../../src/app.js';
import { initSocket } from '../../src/realtime/socket.js';
import { registerAlertSubscriber } from '../../src/events/subscribers/alertSocket.js';
import { prisma } from '../../src/repositories/prismaClient.js';
import { resetDb } from '../helpers/db.js';
import { createDevice } from '../helpers/devices.js';
import { createRule } from '../helpers/rules.js';
import { loginAs, BUILDING } from '../helpers/auth.js';
import { createTower } from '../helpers/towers.js';

let server; let url; let apiKey; let clients = [];

beforeEach(async () => {
  await resetDb();
  ({ apiKey } = await createDevice());
  server = http.createServer(app);
  initSocket(server);
  registerAlertSubscriber();
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});

afterEach(async () => {
  clients.forEach((c) => c.close());
  clients = [];
  await new Promise((r) => server.close(r));
});

afterAll(async () => { await prisma.$disconnect(); });

function connect(token) {
  const socket = ioClient(url, { auth: { token }, transports: ['websocket'] });
  clients.push(socket);
  return socket;
}

const esperar = (socket, evento, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout esperando "${evento}"`)), ms);
    socket.once(evento, (data) => { clearTimeout(t); resolve(data); });
  });

const ingest = (z) =>
  request(app).post('/api/v1/ingest').set('X-Device-Key', apiKey).send({
    device_id: 'sensor-accel-col-A1-p1',
    building_id: BUILDING,
    timestamp: new Date().toISOString(),
    sensor_type: 'accelerometer_triaxial',
    unit: 'm/s2',
    values: { x: 0, y: 0, z },
  });

describe('alertas en tiempo real', () => {
  it('rechaza el handshake sin token', async () => {
    const socket = connect(undefined);
    const err = await esperar(socket, 'connect_error');
    expect(err.message).toMatch(/token/i);
  });

  it('emite alert:new al ADMIN cuando se genera una WARNING', async () => {
    await createRule({ level: 'WARNING' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    const [alerta] = await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    expect(alerta.level).toBe('WARNING');
    expect(alerta.sensor_id).toBe('sensor-accel-col-A1-p1');
    expect(alerta.alert_id).toMatch(/^alrt-/);
    expect(alerta.value_triggered).toBeCloseTo(12.0, 6);
  });

  it('el RESIDENTE recibe la alerta sin los valores crudos', async () => {
    await createRule({ level: 'CRITICAL' });
    const token = await loginAs('RESIDENTE');
    const socket = connect(token);
    await esperar(socket, 'connect');

    const [alerta] = await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    expect(alerta.level).toBe('CRITICAL');
    expect(alerta.message).toBeTruthy();
    expect(alerta.value_triggered).toBeUndefined();
    expect(alerta.threshold_configured).toBeUndefined();
  });

  it('alert:new incluye la torre y el piso del sensor', async () => {
    const tower = await createTower();
    await prisma.device.update({
      where: { deviceId: 'sensor-accel-col-A1-p1' },
      data: { towerId: tower.id, floorId: tower.floors[0].id },
    });
    await createRule({ level: 'WARNING' });
    const socket = connect(await loginAs('RESIDENTE'));
    await esperar(socket, 'connect');

    const [alerta] = await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    expect(alerta.tower_id).toBe(tower.id);
    expect(alerta.floor_id).toBe(tower.floors[0].id);
  });

  it('no emite las alertas de nivel INFO', async () => {
    await createRule({ level: 'INFO' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    let recibida = false;
    socket.on('alert:new', () => { recibida = true; });
    await ingest(12.0);
    await new Promise((r) => setTimeout(r, 300));

    expect(recibida).toBe(false);
    expect(await prisma.alert.count()).toBe(1); // se persiste, pero no interrumpe
  });

  it('no reemite una alerta deduplicada', async () => {
    await createRule({ level: 'WARNING' });
    const token = await loginAs('ADMIN');
    const socket = connect(token);
    await esperar(socket, 'connect');

    await Promise.all([esperar(socket, 'alert:new'), ingest(12.0)]);

    let segunda = false;
    socket.on('alert:new', () => { segunda = true; });
    await ingest(13.0);
    await new Promise((r) => setTimeout(r, 300));

    expect(segunda).toBe(false);
  });
});
