/** Eventos sorpresa: favorita de Rocío, caos absoluto y bomba. Operan sobre la sala; quien llama la guarda. */
import { randomInt, randomUUID } from 'node:crypto';
import { BOMB_MS, CHAOS_ROUNDS } from '../../../shared/constants.ts';
import type { RandomEventKind } from '../../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Player, Repository, Room } from '../db/repository.ts';

const KINDS: RandomEventKind[] = ['favorite', 'chaos', 'bomb'];
const MAX_STAGES = 4;
const pick = <T>(items: T[]): T => items[randomInt(items.length)]!;

export const bombRunning = (room: Room): boolean => room.fx.bomb !== null && room.fx.bomb.loserId === null;

/** Al abrir una ronda, decide si traerá sorpresa y en qué momento. */
export function scheduleEvent(room: Room, position: number, config: Config, now: number): void {
  const { settings, fx } = room;
  if (!settings.drinkMode || !settings.events || fx.pending) return;
  // Nunca en la primera ronda ni dos seguidas.
  if (position === 1 || position - fx.lastEventRound < 2) return;
  if (randomInt(1000) >= config.eventChance * 1000) return;
  const [min, max] = config.eventDelayMs;
  const kind = KINDS.find((k) => k === config.forceEvent) ?? pick(fx.chaos ? KINDS.filter((k) => k !== 'chaos') : KINDS);
  fx.pending = { kind, at: now + min + randomInt(Math.max(1, max - min)) };
}

export function fireEvent(room: Room, repo: Repository, connected: Player[], active: Player[], now: number): boolean {
  const pending = room.fx.pending;
  if (!pending || now < pending.at || !connected.length) return false;
  room.fx.pending = null;
  room.fx.lastEventRound = room.currentRound;
  const { sips } = room.settings;

  if (pending.kind === 'bomb') {
    // La votación normal queda congelada mientras dura la bomba.
    if (room.deadline !== null) {
      room.remainingMs = Math.max(0, room.deadline - now);
      room.deadline = null;
    }
    room.fx.bomb = {
      id: randomUUID(), stage: 1, candidateIds: active.map((p) => p.id), voterIds: connected.map((p) => p.id),
      votes: {}, endsAt: now + BOMB_MS, loserId: null, sips, resolvedAt: 0,
    };
    room.fx.event = null;
    return true;
  }

  let targetId: string | null = null;
  if (pending.kind === 'favorite') {
    targetId = pick(connected).id;
    repo.addDrinks(targetId, sips);
  } else {
    room.fx.chaos = CHAOS_ROUNDS;
  }
  room.fx.event = {
    id: randomUUID(), kind: pending.kind, actorId: '', targetId, blocked: false, sips,
    participantIds: active.map((p) => p.id), tappedIds: [], loserIds: null, endsAt: now, createdAt: now,
  };
  return true;
}

/** Cierra la votación de la bomba: gana la más votada y los empates se desempatan. */
export function resolveBomb(room: Room, repo: Repository, activeIds: Set<string>, now: number): boolean {
  const bomb = room.fx.bomb;
  if (!bomb || !bombRunning(room) || room.paused) return false;
  const voters = bomb.voterIds.filter((id) => activeIds.has(id));
  if (voters.some((id) => !bomb.votes[id]) && now < bomb.endsAt) return false;

  const candidates = bomb.candidateIds.filter((id) => activeIds.has(id));
  const counts = new Map(candidates.map((id) => [id, 0]));
  for (const target of Object.values(bomb.votes)) {
    if (counts.has(target)) counts.set(target, counts.get(target)! + 1);
  }
  const top = Math.max(0, ...counts.values());
  const tied = candidates.filter((id) => counts.get(id) === top);

  if (tied.length > 1 && top > 0 && bomb.stage < MAX_STAGES) {
    bomb.stage += 1;
    bomb.candidateIds = tied;
    bomb.votes = {};
    bomb.endsAt = now + BOMB_MS;
    return true;
  }
  // Sin votos, o empate que no se rompe: explota al azar.
  bomb.loserId = tied.length ? pick(tied) : '';
  bomb.resolvedAt = now;
  if (bomb.loserId) repo.addDrinks(bomb.loserId, bomb.sips);
  if (room.phase === 'voting' && room.remainingMs !== null) {
    room.deadline = now + room.remainingMs;
    room.remainingMs = null;
  }
  return true;
}
