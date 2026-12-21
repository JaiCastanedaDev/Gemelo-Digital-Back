// Datos de demo: 2 usuarios, 2 torres con sus pisos, 22 sensores (mismos ids que el gemelo 3D del front),
// reglas de alerta, 24 h de lecturas (consumo: desde el 1 del mes anterior) y tareas de mantenimiento.
// Uso: npm run seed   (idempotente: usuarios y sensores se actualizan; reglas y tareas solo si no existen,
// salvo la reparación de las reglas de consumo antiguas)
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { hashToken, randomToken } from '../src/utils/hash.js';

const prisma = new PrismaClient();
const BUILDING = 'torres-demo';
const PASSWORD = 'Demo1234!';

const sensors = [];
for (const [t, tower] of [[1, 'Torre 1'], [2, 'Torre 2']]) {
  for (const [lvl, level] of [['sotano', 'Sótano'], ['cubierta', 'Cubierta']]) {
    const zone = `${level} ${tower}`;
    sensors.push(
      { id: `acc-t${t}-${lvl}`, name: `Acelerómetro ${zone}`, type: 'accelerometer', category: 'structural', zone, unit: 'g', gen: () => ({ x: jitter(0.002, 0.003), y: jitter(0.001, 0.003), z: jitter(0.998, 0.004) }) },
      { id: `incl-t${t}-${lvl}`, name: `Inclinómetro ${zone}`, type: 'inclinometer', category: 'structural', zone, unit: '°', gen: () => ({ x: jitter(0.02, 0.01), y: jitter(0.01, 0.01) }) },
      { id: `crack-t${t}-${lvl}`, name: `Fisurómetro ${zone}`, type: 'crack_meter', category: 'structural', zone, unit: 'mm', gen: () => ({ width: jitter(0.4, 0.02) }) },
    );
  }
}
// Consumo: contrato del spec §9.2 — cada lectura es el consumo INCREMENTAL del intervalo
// (15 min) en `values.value`, con la unidad acumulable en devices.unit (m³, kWh). El
// dashboard suma esas lecturas; un caudal (m³/h) o una potencia (kW) no se pueden sumar.
// Valores = tasa media × 0,25 h (p. ej. 3,2 m³/h → 0,8 m³ por intervalo).
sensors.push(
  { id: 'water-main', name: 'Medidor acueducto principal', type: 'water_flow', category: 'consumption', zone: 'Cuarto de bombas', unit: 'm³', gen: () => ({ value: jitter(0.8, 0.15) }) },
  { id: 'water-irrigation', name: 'Medidor riego zonas verdes', type: 'water_flow', category: 'consumption', zone: 'Cuarto de bombas', unit: 'm³', gen: () => ({ value: jitter(0.15, 0.05) }) },
  { id: 'power-elev-t1', name: 'Energía ascensores Torre 1', type: 'power', category: 'consumption', zone: 'Cuarto de máquinas Torre 1', unit: 'kWh', gen: () => ({ value: jitter(1.85, 0.375) }) },
  { id: 'power-elev-t2', name: 'Energía ascensores Torre 2', type: 'power', category: 'consumption', zone: 'Cuarto de máquinas Torre 2', unit: 'kWh', gen: () => ({ value: jitter(1.725, 0.375) }) },
  { id: 'power-common', name: 'Energía iluminación zonas comunes', type: 'power', category: 'consumption', zone: 'Subestación', unit: 'kWh', gen: () => ({ value: jitter(1.025, 0.2) }) },
);
for (const [id, zone, ppm] of [
  ['co2-gym', 'Gimnasio', 650], ['co2-salon', 'Salón social', 720], ['co2-lobby-t1', 'Lobby Torre 1', 540],
  ['co2-lobby-t2', 'Lobby Torre 2', 560], ['co2-parking', 'Parqueadero sótano', 780],
]) {
  sensors.push({ id, name: `CO₂ ${zone}`, type: 'co2', category: 'comfort', zone, unit: 'ppm', gen: () => ({ co2: Math.round(jitter(ppm, 60)) }) });
}

// Torres del conjunto. Torre 1 usa el modelo IFC "Building Sample V01" (sus pisos son los niveles
// del modelo y deben coincidir con twin-mapping.building-v01.json del front); Torre 2 no tiene
// modelo y el front dibuja su edificio por pisos.
const TOWERS = [
  { name: 'Torre 1', order: 1, modelKey: 'building-v01', floors: ['Sótano', 'Planta baja', 'Piso 1', 'Piso 2', 'Piso 3'] },
  { name: 'Torre 2', order: 2, modelKey: null, floors: ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3', 'Piso 4', 'Piso 5', 'Cubierta'] },
];
// Sensor → [torre, piso]. Los que no están aquí son zonas comunes (towerId nulo).
const PLACE = {
  'acc-t1-sotano': ['Torre 1', 'Sótano'], 'incl-t1-sotano': ['Torre 1', 'Sótano'], 'crack-t1-sotano': ['Torre 1', 'Sótano'],
  'acc-t1-cubierta': ['Torre 1', 'Piso 3'], 'incl-t1-cubierta': ['Torre 1', 'Piso 3'], 'crack-t1-cubierta': ['Torre 1', 'Piso 3'],
  'acc-t2-sotano': ['Torre 2', 'Sótano'], 'incl-t2-sotano': ['Torre 2', 'Sótano'], 'crack-t2-sotano': ['Torre 2', 'Sótano'],
  'acc-t2-cubierta': ['Torre 2', 'Cubierta'], 'incl-t2-cubierta': ['Torre 2', 'Cubierta'], 'crack-t2-cubierta': ['Torre 2', 'Cubierta'],
  'power-elev-t1': ['Torre 1', 'Sótano'], 'power-elev-t2': ['Torre 2', 'Sótano'],
  'co2-lobby-t1': ['Torre 1', 'Planta baja'], 'co2-lobby-t2': ['Torre 2', 'Piso 1'],
};
const LABEL = { accelerometer: 'Acelerómetro', inclinometer: 'Inclinómetro', crack_meter: 'Fisurómetro', co2: 'CO₂' };
for (const s of sensors) {
  const place = PLACE[s.id];
  if (!place) continue; // zona común: conserva su zona y nombre
  const [tower, floor] = place;
  s.tower = tower;
  s.floor = floor;
  s.zone = `${floor} · ${tower}`;
  if (LABEL[s.type]) s.name = s.type === 'co2' ? `CO₂ Lobby · ${tower}` : `${LABEL[s.type]} ${s.zone}`;
}

function jitter(base, amp) {
  return Math.round((base + (Math.random() * 2 - 1) * amp) * 1000) / 1000;
}

const rules = [
  ['accelerometer', 'magnitude', 'gt', 1.05, 'WARNING', 'structural', 'Vibración inusual en {device}: {value} {unit} (umbral {threshold})'],
  ['inclinometer', 'x', 'gt', 0.5, 'WARNING', 'structural', 'Inclinación elevada en {device}: {value}{unit} (umbral {threshold})'],
  ['crack_meter', 'width', 'gt', 0.8, 'CRITICAL', 'structural', 'Apertura de fisura alta en {device}: {value} {unit} (umbral {threshold})'],
  ['co2', 'co2', 'gt', 1000, 'WARNING', 'comfort', 'CO₂ alto en {device}: {value} {unit} (umbral {threshold})'],
  ['co2', 'co2', 'gt', 1400, 'CRITICAL', 'comfort', 'CO₂ muy alto en {device}: {value} {unit} (umbral {threshold})'],
  // Umbrales por intervalo de 15 min (equivalen a 10 m³/h y 15 kW).
  ['water_flow', 'value', 'gt', 2.5, 'WARNING', 'consumption', 'Consumo de agua alto en {device}: {value} {unit} en 15 min (umbral {threshold})'],
  ['power', 'value', 'gt', 3.75, 'WARNING', 'consumption', 'Consumo de energía alto en {device}: {value} {unit} en 15 min (umbral {threshold})'],
];

const day = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 15 * 60 * 1000;
const tasks = [
  ['Inspección visual de fisuras en sótano Torre 1', 'PENDING', -2 * day, 'Torre 1'],
  ['Revisión del cuarto de bombas', 'PENDING', 3 * day, null],
  ['Calibración de inclinómetros de cubierta Torre 2', 'PENDING', 10 * day, 'Torre 2'],
  ['Cambio de baterías de sensores del parqueadero', 'DONE', -12 * day, null],
];

async function main() {
  const hash = await bcrypt.hash(PASSWORD, Number(process.env.BCRYPT_ROUNDS ?? 12));
  for (const [email, role] of [['admin@demo.co', 'ADMIN'], ['residente@demo.co', 'RESIDENTE']]) {
    await prisma.user.upsert({
      where: { email },
      update: { passwordHash: hash, role, buildingId: BUILDING, isActive: true, failedLoginAttempts: 0, lockedUntil: null },
      create: { email, passwordHash: hash, role, buildingId: BUILDING },
    });
  }

  // Torres y pisos: upsert por nombre, así que re-ejecutar el seed no duplica nada.
  const towerIds = {};
  const floorIds = {};
  for (const t of TOWERS) {
    const tower = await prisma.tower.upsert({
      where: { buildingId_name: { buildingId: BUILDING, name: t.name } },
      update: { order: t.order, modelKey: t.modelKey },
      create: { buildingId: BUILDING, name: t.name, order: t.order, modelKey: t.modelKey },
    });
    towerIds[t.name] = tower.id;
    for (const [order, name] of t.floors.entries()) {
      const floor = await prisma.towerFloor.upsert({
        where: { towerId_name: { towerId: tower.id, name } },
        update: { order },
        create: { towerId: tower.id, name, order },
      });
      floorIds[`${t.name}/${name}`] = floor.id;
    }
  }

  const keys = {};
  const now = Date.now();
  for (const s of sensors) {
    const existing = await prisma.device.findUnique({ where: { deviceId: s.id } });
    const base = {
      name: s.name, buildingId: BUILDING, sensorType: s.type, category: s.category, zone: s.zone, unit: s.unit, isActive: true,
      towerId: s.tower ? towerIds[s.tower] : null,
      floorId: s.tower ? floorIds[`${s.tower}/${s.floor}`] : null,
    };
    const last = s.gen();
    const lastSeen = {
      lastValues: last, lastBatteryPct: 87, firmwareVersion: '1.4.2', lastSeenAt: new Date(now - 60 * 1000),
    };
    if (existing) {
      await prisma.device.update({ where: { deviceId: s.id }, data: { ...base, ...lastSeen } });
    } else {
      const key = randomToken();
      keys[s.id] = key;
      await prisma.device.create({ data: { deviceId: s.id, apiKeyHash: hashToken(key), ...base, ...lastSeen } });
    }
    // Lecturas en una rejilla fija de 15 min: al re-ejecutar el seed, skipDuplicates
    // (único deviceId+timestamp) las descarta en vez de duplicar el consumo sumado.
    // El consumo arranca el 1 del mes anterior: /dashboard/consumption compara el mes
    // en curso con el mismo tramo de ese mes, y sin datos allí la variación sería null.
    const fin = Math.floor(now / INTERVAL_MS) * INTERVAL_MS;
    const inicio = s.category === 'consumption'
      ? Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - 1, 1)
      : fin - 95 * INTERVAL_MS;
    const rows = [];
    for (let t = inicio; t <= fin; t += INTERVAL_MS) {
      rows.push({ deviceId: s.id, timestamp: new Date(t), unit: s.unit, values: s.gen(), batteryPct: 87 });
    }
    for (let i = 0; i < rows.length; i += 1000) {
      await prisma.reading.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true });
    }
  }

  if ((await prisma.alertRule.count({ where: { buildingId: BUILDING } })) === 0) {
    await prisma.alertRule.createMany({
      data: rules.map(([sensorType, metric, operator, threshold, level, category, messageTemplate]) => ({
        buildingId: BUILDING, sensorType, metric, operator, threshold, level, category, messageTemplate,
      })),
    });
  } else {
    // Bases sembradas con la versión anterior: sus reglas de consumo miraban `flow`/`power`,
    // que los medidores ya no envían. Se reparan solo esas; el resto se respeta.
    for (const [sensorType, metric, operator, threshold, , , messageTemplate] of rules) {
      if (sensorType !== 'water_flow' && sensorType !== 'power') continue;
      await prisma.alertRule.updateMany({
        where: { buildingId: BUILDING, sensorType, metric: { in: ['flow', 'power'] } },
        data: { metric, operator, threshold, messageTemplate },
      });
    }
  }

  if ((await prisma.maintenanceTask.count({ where: { buildingId: BUILDING } })) === 0) {
    await prisma.maintenanceTask.createMany({
      data: tasks.map(([description, status, offset, tower]) => ({
        buildingId: BUILDING, description, status, dueDate: new Date(now + offset),
        towerId: tower ? towerIds[tower] : null,
        ...(status === 'DONE' ? { completedAt: new Date(now + offset + day) } : {}),
      })),
    });
  }

  console.log(`Seed listo. Usuarios: admin@demo.co / residente@demo.co — clave ${PASSWORD} — building_id ${BUILDING}`);
  if (Object.keys(keys).length > 0) {
    console.log('API keys de dispositivos (solo se muestran ahora):');
    for (const [id, key] of Object.entries(keys)) console.log(`  ${id}: ${key}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
