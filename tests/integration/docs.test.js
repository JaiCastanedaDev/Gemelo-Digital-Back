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

  it('documenta las torres y el parámetro tower', async () => {
    const { body } = await request(app).get('/api/docs.json');
    expect(body.paths['/towers'].get).toBeDefined();
    for (const [path, method] of [
      ['/alerts', 'get'], ['/sensors', 'get'], ['/maintenance', 'get'], ['/dashboard/general', 'get'],
      ['/dashboard/structural', 'get'], ['/dashboard/consumption', 'get'], ['/dashboard/consumption/daily', 'get'], ['/dashboard/comfort', 'get'],
    ]) {
      const names = body.paths[path][method].parameters.map((p) => p.name);
      expect(names, path).toContain('tower');
    }
    const props = body.paths['/maintenance'].post.requestBody.content['application/json'].schema.properties;
    expect(props.tower_id).toBeDefined();
  });

  it('es público: no exige JWT', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).not.toBe(401);
  });
});
