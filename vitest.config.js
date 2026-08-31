import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['./tests/setup.js'],
    // fileParallelism: false serializa los archivos de test: los tests de
    // integración comparten una base de datos real y correr en paralelo
    // produciría carreras al truncar tablas entre archivos.
    fileParallelism: false,
  },
});
