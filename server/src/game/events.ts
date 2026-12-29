/** Eventos sorpresa: favorita de Rocío, caos absoluto y bomba. Operan sobre la sala; quien llama la guarda. */
import { randomInt, randomUUID } from 'node:crypto';
import { shuffle } from './rules.ts';
import { BOMB_MS, CHAOS_ROUNDS } from '../../../shared/constants.ts';
import type { PowerKind, RandomEventKind } from '../../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Player, Repository, Room } from '../db/repository.ts';
import { freeze, punish, thaw } from './drinks.ts';
import { gameRunning, startGame } from './minigames.ts';

const KINDS: RandomEventKind[] = ['favorite', 'chaos', 'bomb', 'reverse', 'bone', 'shuffle', 'prize', 'duel', 'toast', 'clock'];
const POWER_KINDS: PowerKind[] = ['button', 'order', 'shield', 'double', 'trap', 'question', 'steal', 'mirror', 'soulmate', 'seer', 'gamble', 'potato'];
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
  // Sin poderes no hay nada que barajar ni regalar.
  if (!settings.powers && (kind === 'shuffle' || kind === 'prize')) return;
  fx.pending = { kind, at: now + min + randomInt(Math.max(1, max - min)) };
}

export function fireEvent(room: Room, repo: Repository, connected: Player[], active: Player[], now: number): boolean {
  const pending = room.fx.pending;
  if (!pending || now < pending.at || !connected.length || gameRunning(room)) return false;
  room.fx.pending = null;
  room.fx.lastEventRound = room.currentRound;
  const { sips } = room.settings;
  const ids = connected.map((p) => p.id);

  const announce = (patch: { kind: 'favorite' | 'chaos' | 'notice'; targetId?: string; text?: string; art?: 'brindis' | 'reves' | 'bano' | 'premio' }) => {
    room.fx.event = {
      id: randomUUID(), actorId: '', targetId: null, blocked: false, sips,
      participantIds: active.map((p) => p.id), tappedIds: [], loserIds: null, endsAt: now, createdAt: now, ...patch,
    };
  };

  // Entre dos, la bomba siempre empataría: sale la ruleta.
  const kind = pending.kind === 'bomb' && ids.length < 3 ? 'favorite' : pending.kind;

  switch (kind) {
    case 'bomb':
      // La votación normal queda congelada mientras dura la bomba.
      freeze(room, now);
      room.fx.bomb = {
        id: randomUUID(), stage: 1, candidateIds: active.map((p) => p.id), voterIds: ids,
        votes: {}, endsAt: now + BOMB_MS, loserId: null, sips, resolvedAt: 0,
      };
      room.fx.event = null;
      break;
    case 'favorite': {
      const targetId = pick(ids);
      punish(repo, room, targetId, sips);
      announce({ kind: 'favorite', targetId });
      break;
    }
    case 'chaos':
      room.fx.chaos = CHAOS_ROUNDS;
      announce({ kind: 'chaos' });
      break;
    case 'reverse':
      room.fx.reverse = true;
      announce({ kind: 'notice', art: 'reves', text: room.phase === 'voting'
        ? '🙃 ¡Mundo al revés! En esta ronda bebe la persona menos votada.'
        : '🙃 ¡Mundo al revés! En la próxima ronda bebe la persona menos votada.' });
      break;
    case 'toast':
      for (const id of ids) repo.addDrinks(id, sips);
      announce({ kind: 'notice', art: 'brindis', text: '🥂 ¡Brindis general! Bebe todo el mundo.' });
      break;
    case 'prize': {
      const winner = pick(connected);
      repo.insertPower(randomUUID(), winner.id, pick(POWER_KINDS));
      announce({ kind: 'notice', art: 'premio', text: `🎁 Premio de Rocío: ${winner.nickname} gana un poder nuevo.` });
      break;
    }
    case 'shuffle': {
      // Se barajan los poderes sin gastar; cada persona conserva cuántos tenía.
      const hands = active.map((p) => ({ playerId: p.id, powers: repo.powers(p.id).filter((x) => x.state === 'ready') }));
      const deck = shuffle(hands.flatMap((h) => h.powers));
      for (const hand of hands) for (const power of deck.splice(0, hand.powers.length)) repo.movePower(power.id, hand.playerId);
      announce({ kind: 'notice', art: 'bano', text: '🚿 ¡Hora del baño! Se han barajado los poderes de todos.' });
      break;
    }
    case 'bone':
      startGame(room, 'bone', [pick(ids)], now);
      break;
    case 'duel': {
      // Dos duelistas y un juez distinto; si solo hay dos, juzga el administrador.
      if (ids.length < 2) return true;
      const [first, second, judgeId = room.hostId] = shuffle(ids) as [string, string, string?];
      startGame(room, 'duel', [first, second], now, { judgeId, wins: {} });
      break;
    }
    case 'clock':
      startGame(room, 'clock', ids, now, { startedAt: {}, times: {} });
      break;
  }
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
  if (bomb.loserId) punish(repo, room, bomb.loserId, bomb.sips);
  thaw(room, now);
  return true;
}
