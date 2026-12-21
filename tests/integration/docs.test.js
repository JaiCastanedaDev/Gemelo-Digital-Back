import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';

describe('Documentación Swagger', () => {
  it('sirve Swagger UI en /api/docs (criterio de aceptación 6)', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('expone el spec OpenAPI en /api/docs.json', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.paths['/auth/login']).toBeDefined();
  });

  it('es público: no exige JWT', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).not.toBe(401);
  });
});
