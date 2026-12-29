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
  /** Probabilidad de que una ronda traiga un evento sorpresa (0 a 1). */
  eventChance: number;
  /** El evento salta en un momento al azar dentro de este margen tras abrir la ronda. */
  eventDelayMs: [number, number];
  /** Solo para pruebas: fuerza qué evento sale. */
  forceEvent?: string;
  /** Huella SHA-256 de la contraseña del modo test (la contraseña no está en el código). */
  testPasswordHash: string;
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
    eventChance: int(env.EVENT_CHANCE, 0.3),
    eventDelayMs: [4_000, 20_000],
    forceEvent: env.FORCE_EVENT,
    testPasswordHash: env.TEST_PASSWORD_HASH ?? '5a14ab23f3c0293de91ff071afe03410e436e1046615bfa28e66c7766ec6c493',
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
  };
}
