import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const app = createApp(config);

app.server.listen(config.port, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n!.address);
  const built = existsSync(config.clientDir);
  console.log(`\n  Fábrica de Verdes escuchando en http://localhost:${config.port}`);
  if (built) lan.forEach((ip) => console.log(`  Móviles en tu Wi-Fi:  http://${ip}:${config.port}`));
  else console.log('  (API y tiempo real; la web la sirve Vite en el puerto 5173)');
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    app.close().finally(() => process.exit(0));
  });
}
