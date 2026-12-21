import { describe, it, expect } from 'vitest';
import { bloqueoSimulado } from '../../src/services/auth.service.js';
import { LOGIN_LOCK_MS } from '../../src/config/constants.js';

const MIN = 60 * 1000;
const fallo = (haceMs) => ({ timestamp: new Date(Date.now() - haceMs), success: false });
const exito = (haceMs) => ({ timestamp: new Date(Date.now() - haceMs), success: true });

describe('bloqueoSimulado (mismo bloqueo para emails sin cuenta activa)', () => {
  it('sin historial no hay bloqueo', () => {
    expect(bloqueoSimulado([])).toBeNull();
  });

  it('4 fallos no bloquean; el 5.º bloquea 15 minutos desde ese intento', () => {
    const cuatro = [5, 4, 3, 2].map((m) => fallo(m * MIN));
    expect(bloqueoSimulado(cuatro)).toBeNull();

    const hasta = bloqueoSimulado([...cuatro, fallo(1 * MIN)]);
    expect(hasta.getTime()).toBeCloseTo(Date.now() - MIN + LOGIN_LOCK_MS, -3);
  });

  it('los intentos durante el bloqueo no lo alargan', () => {
    const intentos = [10, 9, 8, 7, 6].map((m) => fallo(m * MIN));
    const sinExtra = bloqueoSimulado(intentos);
    const conExtra = bloqueoSimulado([...intentos, fallo(1 * MIN)]);
    expect(conExtra.getTime()).toBe(sinExtra.getTime());
  });

  it('al vencer el bloqueo el contador vuelve a cero: un fallo no rebloquea', () => {
    const viejos = [40, 39, 38, 37, 36].map((m) => fallo(m * MIN)); // bloqueo vencido hace ~6 min
    expect(bloqueoSimulado([...viejos, fallo(1 * MIN)])).toBeNull();
  });

  it('un éxito reinicia el contador', () => {
    const intentos = [fallo(6 * MIN), fallo(5 * MIN), fallo(4 * MIN), exito(3 * MIN), fallo(2 * MIN), fallo(1 * MIN)];
    expect(bloqueoSimulado(intentos)).toBeNull();
  });
});
