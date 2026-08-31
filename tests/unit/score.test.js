import { describe, it, expect } from 'vitest';
import { calcularScore } from '../../src/services/dashboard.service.js';

const alerta = (level) => ({ level });

describe('calcularScore', () => {
  it('devuelve 100 sin alertas ni sensores offline', () => {
    expect(calcularScore({ alertas: [], sensoresOffline: 0 })).toBe(100);
  });

  it('resta 25 por cada CRITICAL', () => {
    expect(calcularScore({ alertas: [alerta('CRITICAL')], sensoresOffline: 0 })).toBe(75);
  });

  it('resta 10 por cada WARNING', () => {
    expect(calcularScore({ alertas: [alerta('WARNING')], sensoresOffline: 0 })).toBe(90);
  });

  it('resta 2 por cada INFO', () => {
    expect(calcularScore({ alertas: [alerta('INFO')], sensoresOffline: 0 })).toBe(98);
  });

  it('resta 5 por cada sensor offline', () => {
    expect(calcularScore({ alertas: [], sensoresOffline: 3 })).toBe(85);
  });

  it('combina todas las penalizaciones (ejemplo del spec)', () => {
    const alertas = [alerta('CRITICAL'), alerta('WARNING'), alerta('INFO')];
    expect(calcularScore({ alertas, sensoresOffline: 1 })).toBe(58);
  });

  it('nunca baja de 0', () => {
    const alertas = Array.from({ length: 10 }, () => alerta('CRITICAL'));
    expect(calcularScore({ alertas, sensoresOffline: 5 })).toBe(0);
  });
});
