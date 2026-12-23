import { towerRepository } from '../repositories/tower.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { calcularScore, nivelDe, resumirPorNivel } from './dashboard.service.js';
import { deviceStatus } from './sensors.service.js';
import { notFound } from '../utils/errors.js';

export { towerWhere } from '../utils/towerScope.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Traduce `?tower=` a un alcance: undefined (sin parámetro), null ('common') o el id de
 * una torre de ESTE conjunto. Cualquier otra cosa es 404, sin tocar Postgres con ids inválidos.
 */
export async function resolveTowerScope(buildingId, tower) {
  if (tower === undefined) return undefined;
  if (tower === 'common') return null;
  if (!UUID.test(tower)) throw notFound('Torre no encontrada');
  const found = await towerRepository.findInBuilding(tower, buildingId);
  if (!found) throw notFound('Torre no encontrada');
  return found.id;
}

function resumen(devices, alertas) {
  const offline = devices.filter((d) => deviceStatus(d, []) === 'OFFLINE').length;
  return {
    health_score: calcularScore({ alertas, sensoresOffline: offline }),
    level: nivelDe(alertas),
    alerts_summary: resumirPorNivel(alertas),
  };
}

export const towersService = {
  async list(buildingId) {
    const [towers, devices, alertas] = await Promise.all([
      towerRepository.listByBuilding(buildingId),
      deviceRepository.listByBuilding(buildingId),
      alertRepository.listActive({ buildingId }),
    ]);

    // Se agrupa una sola vez (O(devices + alertas)) en vez de filtrar por cada torre.
    const agrupar = (items) => {
      const m = new Map();
      for (const it of items) {
        const k = it.towerId ?? null;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(it);
      }
      return m;
    };
    const dispPorTorre = agrupar(devices);
    const alertasPorTorre = agrupar(alertas);
    const deTorre = (id) => ({ devices: dispPorTorre.get(id) ?? [], alertas: alertasPorTorre.get(id) ?? [] });

    const comunes = deTorre(null);

    return {
      building_id: buildingId,
      towers: towers.map((t) => {
        const { devices: ds, alertas: as } = deTorre(t.id);
        return {
          tower_id: t.id,
          name: t.name,
          order: t.order,
          model_key: t.modelKey,
          floors: t.floors.map((f) => ({ floor_id: f.id, name: f.name, order: f.order })),
          ...resumen(ds, as),
        };
      }),
      common: comunes.devices.length === 0 ? null : { ...resumen(comunes.devices, comunes.alertas), sensors: comunes.devices.length },
    };
  },
};
