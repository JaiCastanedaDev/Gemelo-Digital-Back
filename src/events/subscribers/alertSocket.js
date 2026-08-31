import { bus, EVENTS } from '../bus.js';
import { getIo, roomFor } from '../../realtime/socket.js';
import { serializeAlert } from '../../utils/serializers.js';
import { ROLES } from '../../config/constants.js';

// RF-B03.4: solo CRITICAL y WARNING interrumpen. Las INFO se persisten y se
// consultan por REST, pero no generan notificación.
const NIVELES_EMITIDOS = new Set(['CRITICAL', 'WARNING']);

let registrado = false;

function onAlertCreated(alert) {
  const io = getIo();
  if (!io || !NIVELES_EMITIDOS.has(alert.level)) return;

  io.to(roomFor(alert.buildingId, ROLES.ADMIN)).emit('alert:new', serializeAlert(alert, ROLES.ADMIN));
  io.to(roomFor(alert.buildingId, ROLES.RESIDENTE)).emit('alert:new', serializeAlert(alert, ROLES.RESIDENTE));
}

/** Idempotente: los tests llaman a esto en cada beforeEach. */
export function registerAlertSubscriber() {
  if (registrado) return;
  bus.on(EVENTS.ALERT_CREATED, onAlertCreated);
  registrado = true;
}
