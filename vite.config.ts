import { defineConfig } from 'vite';

export default defineConfig({
  // Top-level await is used to load the city data before world modules evaluate.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { host: true },
});
