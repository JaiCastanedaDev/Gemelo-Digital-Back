import { describe, it, expect } from 'vitest';
import { extractMetric, crossesThreshold, renderMessage } from '../../src/services/rules.service.js';

describe('extractMetric', () => {
  it('devuelve el valor de la llave nombrada', () => {
    expect(extractMetric({ ppm: 620 }, 'ppm')).toBe(620);
  });

  it('calcula la norma euclidiana para metric = "magnitude"', () => {
    expect(extractMetric({ x: 3, y: 4, z: 0 }, 'magnitude')).toBeCloseTo(5, 10);
  });

  it('ignora llaves no numéricas al calcular magnitude', () => {
    expect(extractMetric({ x: 3, y: 4 }, 'magnitude')).toBeCloseTo(5, 10);
  });

  it('devuelve null si la llave no existe', () => {
    expect(extractMetric({ x: 1 }, 'mm')).toBeNull();
  });

  it('devuelve null si el valor no es numérico', () => {
    expect(extractMetric({ mm: 'alto' }, 'mm')).toBeNull();
  });
});

describe('crossesThreshold', () => {
  it('gt cruza cuando el valor supera el umbral', () => {
    expect(crossesThreshold(0.3, 'gt', 0.2)).toBe(true);
    expect(crossesThreshold(0.2, 'gt', 0.2)).toBe(false);
  });

  it('lt cruza cuando el valor queda por debajo del umbral', () => {
    expect(crossesThreshold(15, 'lt', 20)).toBe(true);
    expect(crossesThreshold(20, 'lt', 20)).toBe(false);
  });
});

describe('renderMessage', () => {
  it('sustituye los marcadores de la plantilla', () => {
    const msg = renderMessage('Fisura {device}: apertura {value}{unit} supera {threshold}{unit}', {
      device: 'sensor-crackmeter-viga-B2',
      value: 0.3,
      threshold: 0.2,
      unit: 'mm',
    });
    expect(msg).toBe('Fisura sensor-crackmeter-viga-B2: apertura 0.3mm supera 0.2mm');
  });

  it('deja intactos los marcadores desconocidos', () => {
    expect(renderMessage('Hola {otro}', { device: 'x' })).toBe('Hola {otro}');
  });
});
