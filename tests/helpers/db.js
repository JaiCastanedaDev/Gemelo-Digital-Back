import { prisma } from '../../src/repositories/prismaClient.js';

const TABLES = [
  'audit_logs', 'login_attempts', 'refresh_tokens', 'alerts', 'alert_rules',
  'readings', 'maintenance_tasks', 'devices', 'tower_floors', 'towers', 'users', 'alert_counters',
];

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`
  );
}
