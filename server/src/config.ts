import { fileURLToPath } from 'node:url';

const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value && Number.isFinite(n) ? n : fallback;
};

export interface Config {
  port: number;
  databaseFile: string;
  clientDir: string;
  /** Tiempo que se espera el voto de alguien desconectado. */
  voteGraceMs: number;
  /** Tiempo sin administrador antes de ceder el control. */
  hostTransferMs: number;
  roomTtlMs: number;
  /** Intentos de crear/entrar en sala por IP y minuto. */
  accessPerMinute: number;
  /** Acciones por conexión cada 5 segundos. */
  actionsPer5s: number;
  trustProxy: boolean;
  /** Webs de otros dominios que pueden conectarse (la de GitHub Pages). */
  allowedOrigins: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: int(env.PORT, 3000),
    databaseFile: env.DATABASE_FILE ?? fromRoot('data/dedazo.db'),
    clientDir: fromRoot('client/dist'),
    voteGraceMs: int(env.VOTE_GRACE_MS, 30_000),
    hostTransferMs: int(env.HOST_TRANSFER_MS, 120_000),
    roomTtlMs: int(env.ROOM_TTL_HOURS, 24) * 3_600_000,
    accessPerMinute: int(env.ACCESS_PER_MINUTE, 60),
    actionsPer5s: int(env.ACTIONS_PER_5S, 40),
    trustProxy: env.TRUST_PROXY === '1',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
  };
}
