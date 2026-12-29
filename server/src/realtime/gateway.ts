import type { Server, Socket } from 'socket.io';
import type { Ack, ClientToServerEvents, ServerToClientEvents } from '../../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Repository } from '../db/repository.ts';
import { GameError } from '../game/errors.ts';
import type { Entry, GameService } from '../game/service.ts';
import { buildStates } from '../game/snapshot.ts';
import { RateLimiter } from '../security/rateLimit.ts';
import type { Presence } from './presence.ts';

interface SocketData {
  playerId?: string;
}
export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

interface Deps {
  io: GameServer;
  repo: Repository;
  service: GameService;
  presence: Presence;
  config: Config;
}

/** Traduce eventos de red en comandos del juego y reparte el estado resultante. */
export function attachGateway({ io, repo, service, presence, config }: Deps): () => void {
  const sockets = new Map<string, Set<GameSocket>>();
  const accessLimit = new RateLimiter(config.accessPerMinute, 60_000);
  const actionLimit = new RateLimiter(config.actionsPer5s, 5_000);
  const testLimit = new RateLimiter(5, 60_000);

  const broadcast = (roomId: string) => {
    for (const [playerId, state] of buildStates(repo, presence, service, roomId)) {
      for (const socket of sockets.get(playerId) ?? []) socket.emit('state', state);
    }
  };

  const unbind = (socket: GameSocket): string | undefined => {
    const playerId = socket.data.playerId;
    if (!playerId) return;
    socket.data.playerId = undefined;
    sockets.get(playerId)?.delete(socket);
    if (!sockets.get(playerId)?.size) sockets.delete(playerId);
    presence.disconnect(playerId);
    return repo.playerById(playerId)?.roomId;
  };

  const bind = (socket: GameSocket, { playerId }: Entry) => {
    const previous = unbind(socket);
    if (previous) broadcast(previous);
    socket.data.playerId = playerId;
    if (!sockets.has(playerId)) sockets.set(playerId, new Set());
    sockets.get(playerId)!.add(socket);
    presence.connect(playerId);
  };

  /** Desconecta de la sala todos los dispositivos de un jugador que ya no pertenece a ella. */
  const evict = (playerId: string, reason: string) => {
    for (const socket of [...(sockets.get(playerId) ?? [])]) {
      unbind(socket);
      socket.emit('session:ended', { reason });
    }
  };

  io.on('connection', (socket) => {
    const forwarded = config.trustProxy ? socket.handshake.headers['x-forwarded-for'] : undefined;
    const ip = String(forwarded ?? '').split(',').at(-1)!.trim() || socket.handshake.address;

    const on = (event: keyof ClientToServerEvents, handler: (payload: any) => unknown) => {
      socket.on(event, ((payload: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (r: Ack<unknown>) => void) : () => {};
        try {
          if (!actionLimit.allow(socket.id)) throw new GameError('RATE_LIMIT', 'Vas demasiado rápido. Espera un momento.');
          reply({ ok: true, data: handler(payload && typeof payload === 'object' ? payload : {}) });
        } catch (error) {
          if (error instanceof GameError) {
            reply({ ok: false, code: error.code, error: error.message });
          } else {
            console.error(`Error en ${event}:`, error);
            reply({ ok: false, code: 'INTERNAL', error: 'Algo ha fallado. Inténtalo de nuevo.' });
          }
        }
      }) as never);
    };

    // Entrada a una sala
    const enter = (event: 'room:create' | 'room:join' | 'session:resume', run: (p: any) => Entry) =>
      on(event, (payload) => {
        if (event !== 'session:resume' && !accessLimit.allow(ip)) {
          throw new GameError('RATE_LIMIT', 'Demasiados intentos. Espera un minuto.');
        }
        const entry = run(payload);
        bind(socket, entry);
        // Después de responder, para que el cliente guarde la sesión antes de recibir el estado.
        queueMicrotask(() => broadcast(entry.roomId));
        return entry.session;
      });

    enter('room:create', (p) => service.createRoom(p.nickname, p.rocio));
    enter('room:join', (p) => service.join(p.code, p.password, p.nickname, p.rocio));
    enter('session:resume', (p) => service.resume(p.token));

    // Acciones dentro de una sala
    const action = (event: keyof ClientToServerEvents, run: (playerId: string, p: any) => string) =>
      on(event, (payload) => {
        const playerId = socket.data.playerId;
        if (!playerId) throw new GameError('SESSION_INVALID', 'No estás en ninguna sala.');
        broadcast(run(playerId, payload));
      });

    action('question:add', (id, p) => service.addQuestion(id, p.text));
    action('question:update', (id, p) => service.updateQuestion(id, p.id, p.text));
    action('question:delete', (id, p) => service.deleteQuestion(id, p.id));
    action('settings:update', (id, p) => service.updateSettings(id, p));
    action('password:regenerate', (id) => service.regeneratePassword(id));
    action('game:start', (id) => service.start(id));
    action('power:use', (id, p) => service.usePower(id, p.powerId, p.targetId));
    action('button:tap', (id, p) => service.tapButton(id, p.eventId));
    action('game:act', (id, p) => service.playGame(id, p.gameId, p.value));
    action('test:mode', (id, p) => {
      // Freno a quien intente adivinar la contraseña.
      if (p.enabled === true && !testLimit.allow(ip)) throw new GameError('RATE_LIMIT', 'Demasiados intentos. Espera un minuto.');
      return service.setTestMode(id, p.enabled, p.password);
    });
    action('test:event', (id, p) => service.testEvent(id, p.kind));
    action('test:power', (id, p) => service.testPower(id, p.kind, p.playerId));
    action('gift:give', (id, p) => service.giveSip(id, p.targetId));
    action('bomb:vote', (id, p) => service.voteBomb(id, p.bombId, p.targetId));
    action('vote:cast', (id, p) => service.vote(id, p.roundId, p.targetId));
    action('round:close', (id, p) => service.closeRound(id, p.roundId));
    action('round:next', (id, p) => service.nextRound(id, p.roundId));
    action('game:pause', (id) => service.pause(id));
    action('game:resume', (id) => service.unpause(id));
    action('game:end', (id) => service.end(id));
    action('game:lobby', (id) => service.backToLobby(id));

    action('player:kick', (id, p) => {
      const roomId = service.kick(id, p.playerId);
      evict(p.playerId, 'El administrador te ha expulsado de la sala.');
      return roomId;
    });

    on('room:leave', () => {
      const playerId = socket.data.playerId;
      if (!playerId) return;
      const roomId = service.leave(playerId);
      // Sale de la sala en todas sus pestañas.
      for (const other of [...(sockets.get(playerId) ?? [])]) {
        unbind(other);
        if (other !== socket) other.emit('session:ended', { reason: 'Has salido de la sala.' });
      }
      broadcast(roomId);
    });

    socket.on('disconnect', () => {
      const roomId = unbind(socket);
      if (roomId) broadcast(roomId);
    });
  });

  const tick = setInterval(() => {
    try {
      service.tick().forEach(broadcast);
    } catch (error) {
      console.error('Error en el temporizador:', error);
    }
  }, 500);
  const cleanup = setInterval(() => {
    accessLimit.prune();
    testLimit.prune();
    actionLimit.prune();
    service.purgeStaleRooms();
  }, 10 * 60_000);

  return () => {
    clearInterval(tick);
    clearInterval(cleanup);
  };
}
