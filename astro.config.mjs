import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  site: 'https://digital-3d.de',
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: { host: true },
  vite: {
    optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'] },
  },
});
