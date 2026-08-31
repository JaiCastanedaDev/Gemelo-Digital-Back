import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['./tests/setup.js'],
    // Un solo hilo: los tests de integración comparten una base de datos real
    // y correr en paralelo produciría carreras al truncar tablas.
    singleThread: true,
    fileParallelism: false,
  },
});
