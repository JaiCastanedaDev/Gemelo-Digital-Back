import { EventEmitter } from 'node:events';

export const EVENTS = { ALERT_CREATED: 'alert.created' };

/** Bus de proceso. Desacopla los servicios de cualquier transporte concreto. */
export const bus = new EventEmitter();
