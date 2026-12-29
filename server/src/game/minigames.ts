/** Patata caliente, hueso, duelo y reloj ciego. Operan sobre la sala; quien llama la guarda. */
import { randomInt, randomUUID } from 'node:crypto';
import { BONE_MS, CLOCK_LIMIT_MS, CLOCK_TARGET_MS, DUEL_MAX_TURNS, DUEL_TURN_MS, POTATO_MS } from '../../../shared/constants.ts';
import type { Direction, MiniGameKind } from '../../../shared/types.ts';
import type { MiniGame, Repository, Room } from '../db/repository.ts';
import { freeze, punish, thaw } from './drinks.ts';
import { fail } from './errors.ts';

const DIRECTIONS: Direction[] = ['up', 'down', 'left', 'right'];
const DURATION: Record<MiniGameKind, number> = { potato: POTATO_MS, bone: BONE_MS, duel: DUEL_TURN_MS, clock: CLOCK_LIMIT_MS };

export const gameRunning = (room: Room): boolean => room.fx.game !== null && room.fx.game.loserIds === null;

export function startGame(room: Room, kind: MiniGameKind, playerIds: string[], now: number, extra: Partial<MiniGame> = {}): void {
  freeze(room, now);
  room.fx.event = null;
  room.fx.game = {
    id: randomUUID(), kind, sips: room.settings.sips, playerIds,
    endsAt: now + DURATION[kind], loserIds: null, resolvedAt: 0, ...extra,
  };
}

function finish(room: Room, repo: Repository, losers: string[], now: number): void {
  const game = room.fx.game!;
  game.loserIds = [...new Set(losers.flatMap((id) => punish(repo, room, id, game.sips)))];
  game.resolvedAt = now;
  thaw(room, now);
}

/** Lo que hace un jugador: pasar la patata, coger el hueso, elegir dirección o parar el reloj. */
export function act(room: Room, repo: Repository, playerId: string, value: unknown, activeIds: Set<string>, now: number): void {
  const game = room.fx.game!;
  if (!game.playerIds.includes(playerId)) fail('FORBIDDEN', 'Esta vez no te toca.');

  if (game.kind === 'potato') {
    if (game.holderId !== playerId) fail('FORBIDDEN', 'No tienes la patata.');
    if (typeof value !== 'string' || value === playerId || !activeIds.has(value) || !game.playerIds.includes(value)) {
      fail('INVALID_TARGET', 'Pásasela a otra persona.');
    }
    game.holderId = value as string;
  } else if (game.kind === 'bone') {
    finish(room, repo, [], now);
  } else if (game.kind === 'duel') {
    if (!DIRECTIONS.includes(value as Direction)) fail('INVALID', 'Elige una dirección.');
    if (game.picks![playerId]) fail('ALREADY_VOTED', 'Ya has elegido.');
    game.picks![playerId] = value as Direction;
    if (game.playerIds.every((id) => game.picks![id])) resolveTurn(room, repo, now);
  } else if (game.times![playerId] !== undefined) {
    fail('ALREADY_VOTED', 'Ya has parado tu reloj.');
  } else if (game.startedAt![playerId] === undefined) {
    game.startedAt![playerId] = now;
  } else {
    // El tiempo lo mide el servidor, no el móvil.
    game.times![playerId] = now - game.startedAt![playerId]!;
    if (game.playerIds.every((id) => !activeIds.has(id) || game.times![id] !== undefined)) resolveClock(room, repo, activeIds, now);
  }
}

/** Si la cabeza va hacia donde señala el dedo, bebe quien giró; si no, se cambian los papeles. */
function resolveTurn(room: Room, repo: Repository, now: number): void {
  const game = room.fx.game!;
  const pointer = game.pointerId!;
  const turner = game.playerIds.find((id) => id !== pointer)!;
  const point = game.picks![pointer] ?? DIRECTIONS[randomInt(4)]!;
  const look = game.picks![turner] ?? DIRECTIONS[randomInt(4)]!;
  game.last = { pointerId: pointer, point, look };
  if (point === look) return finish(room, repo, [turner], now);
  if (game.turn! >= DUEL_MAX_TURNS) return finish(room, repo, [], now);
  game.turn! += 1;
  game.pointerId = turner;
  game.picks = {};
  game.endsAt = now + DUEL_TURN_MS;
}

/** Bebe quien más se aleje de los 10 segundos; no pararlo es lo peor. */
function resolveClock(room: Room, repo: Repository, activeIds: Set<string>, now: number): void {
  const game = room.fx.game!;
  const error = (id: string) => (game.times![id] === undefined ? Infinity : Math.abs(game.times![id]! - CLOCK_TARGET_MS));
  const present = game.playerIds.filter((id) => activeIds.has(id));
  const worst = Math.max(...present.map(error));
  finish(room, repo, present.filter((id) => error(id) === worst), now);
}

/** Cierra lo que haya agotado su tiempo. Devuelve si ha cambiado algo. */
export function expireGame(room: Room, repo: Repository, activeIds: Set<string>, now: number): boolean {
  const game = room.fx.game;
  if (!game || !gameRunning(room) || room.paused || now < game.endsAt) return false;
  if (game.kind === 'potato') finish(room, repo, activeIds.has(game.holderId!) ? [game.holderId!] : [], now);
  else if (game.kind === 'bone') finish(room, repo, game.playerIds.filter((id) => activeIds.has(id)), now);
  else if (game.kind === 'duel') resolveTurn(room, repo, now);
  else resolveClock(room, repo, activeIds, now);
  return true;
}
