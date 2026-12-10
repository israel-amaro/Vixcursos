import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    // Em desenvolvimento, toda rota /admin/* abre a SPA do Portal de Gestão (em produção o Express faz o mesmo).
    name: 'qv-gestao-spa',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/admin(\/|$|\?)/.test(req.url) && !/\.[a-z0-9]+(\?|$)/i.test(req.url.split('?')[0])) req.url = '/admin/index.html';
        next();
      });
    },
  }],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        gestao: fileURLToPath(new URL('./admin/index.html', import.meta.url)),
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/public': 'http://localhost:3000',
      '/chat': 'http://localhost:3000',
      '/inscricao': 'http://localhost:3000',
      '/cursos': 'http://localhost:3000',
      '/inscritos': 'http://localhost:3000',
      '/certificado': 'http://localhost:3000',
    },
  },
});
