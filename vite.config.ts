import { defineConfig, type Plugin } from 'vite';
import { Vigil } from './server/state.ts';
import { createVigilHandler } from './server/app.ts';

const PORT = Number(process.env.LANTERN_PORT ?? 7788);

/** In dev, the event relay runs inside the Vite server so one port serves both. */
function vigilRelay(): Plugin {
  return {
    name: 'lantern-vigil-relay',
    configureServer(server) {
      const vigil = new Vigil();
      vigil.start();
      server.middlewares.use(createVigilHandler(vigil));
      server.httpServer?.once('close', () => vigil.stop());
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [vigilRelay()],
  server: { host: '127.0.0.1', port: PORT, strictPort: true },
});
