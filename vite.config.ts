import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY in .env.local make the dev server answer /config like the real one
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // Relative asset paths so the build runs from any folder or host (including a claude.ai artifact).
    base: './',
    // Top-level await is used to load the city data before world modules evaluate.
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1200,
      // the game (index.html), the W 125th St vertical slice (street.html) and the admin dashboard (admin.html)
      rollupOptions: { input: { main: 'index.html', street: 'street.html', admin: 'admin.html' } },
    },
    plugins: [
      {
        name: 'abaddon-admin-dev',
        // Dev-server parity with the game server: /config for sign-in, /admin as the page's address, and
        // /admin/api proxied to the City War server (npm run citywar-server, port 8787) which owns the statistics.
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url === '/config') {
              res.setHeader('content-type', 'application/json');
              res.setHeader('cache-control', 'public, max-age=300');
              res.end(JSON.stringify({ supabaseUrl: env.SUPABASE_URL || '', publishableKey: env.SUPABASE_PUBLISHABLE_KEY || '' }));
              return;
            }
            if (req.url === '/admin' || req.url === '/admin/') req.url = '/admin.html';
            next();
          });
        },
      },
    ],
    server: {
      host: true,
      allowedHosts: true,
      // Asset sources and local research are not served modules; watching them can exhaust OS watchers.
      watch: { ignored: ['**/.venv/**', '**/.cache/**', '**/assets-src/**', '**/google_drive/**', '**/trailer-delivery/**'] },
      // /admin/api owns the statistics, /api/track the traffic beacon — both belong to the City War server
      proxy: { '/admin/api': 'http://localhost:8787', '/api': 'http://localhost:8787' },
    },
  };
});
