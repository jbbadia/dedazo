import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { Config } from './config.ts';
import { openDatabase } from './db/database.ts';
import { Repository } from './db/repository.ts';
import { GameService } from './game/service.ts';
import { attachGateway, type GameServer } from './realtime/gateway.ts';
import { Presence } from './realtime/presence.ts';

export function createApp(config: Config) {
  const db = openDatabase(config.databaseFile);
  const repo = new Repository(db);
  const presence = new Presence();
  const service = new GameService(repo, presence, config);

  const web = express();
  web.disable('x-powered-by');
  web.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  web.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  if (existsSync(config.clientDir)) {
    web.use(express.static(config.clientDir));
    web.get('/', (_req, res) => res.sendFile(join(config.clientDir, 'index.html')));
  }

  const server = createServer(web);
  const io: GameServer = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 8_192,
    // Detecta pronto los móviles que se quedan sin red.
    pingInterval: 10_000,
    pingTimeout: 8_000,
    cors: { origin: config.allowedOrigins },
    // Rechaza conexiones abiertas desde webs no autorizadas.
    allowRequest: (req, callback) => {
      const { origin, host } = req.headers;
      let allowed = !origin || config.allowedOrigins.includes(origin);
      if (origin && !allowed) {
        try {
          allowed = new URL(origin).host === host;
        } catch {
          allowed = false;
        }
      }
      callback(null, allowed);
    },
  });
  const detach = attachGateway({ io, repo, service, presence, config });

  const close = async () => {
    detach();
    await io.close();
    db.close();
  };

  return { server, io, close };
}
