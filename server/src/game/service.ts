import { randomUUID } from 'node:crypto';
import { BUTTON_MS, canSelfVote, DEFAULT_SETTINGS, EVENTS, GIFT_SIPS, LIMITS, POWERS, powersFor } from '../../../shared/constants.ts';
import type { PowerEvent, PowerKind, RandomEventKind, RoomSettings, Session } from '../../../shared/types.ts';
import { comparisonKey, isRocio, normalizeAccess, rocioName, validateNickname, validateQuestion } from '../../../shared/validation.ts';
import type { Config } from '../config.ts';
import { noEffects, type Player, type Repository, type Room, type Round } from '../db/repository.ts';
import type { Presence } from '../realtime/presence.ts';
import { hashToken, newToken, randomAccessKey, safeEqual } from '../security/crypto.ts';
import { punish, thaw } from './drinks.ts';
import { fail } from './errors.ts';
import { act, expireGame, gameRunning, startGame } from './minigames.ts';
import { bombRunning, fireEvent, resolveBomb, scheduleEvent } from './events.ts';
import { shuffle, tally } from './rules.ts';

/** Sesión emitida a un jugador, con los ids que necesita la capa de red. */
export interface Entry {
  session: Session;
  playerId: string;
  roomId: string;
}

interface Context {
  room: Room;
  player: Player;
}

const AVATAR_COUNT = 24;

/**
 * Todos los comandos del juego. Cada uno valida permisos y estado contra la base de datos
 * y se ejecuta en una transacción. Node atiende los comandos de uno en uno y las
 * transacciones son síncronas, así que dos votos simultáneos nunca se pisan.
 */
export class GameService {
  private readonly repo: Repository;
  private readonly presence: Presence;
  private readonly config: Config;
  private readonly now: () => number;

  constructor(repo: Repository, presence: Presence, config: Config, now: () => number = Date.now) {
    this.repo = repo;
    this.presence = presence;
    this.config = config;
    this.now = now;
  }

  // ───────────── Acceso ─────────────

  createRoom(nickname: unknown, rocio?: unknown): Entry {
    const name = this.parseNickname(nickname, rocio);
    return this.repo.transaction(() => {
      let code = randomAccessKey(LIMITS.codeLength);
      while (this.repo.roomByCode(code)) code = randomAccessKey(LIMITS.codeLength);

      const hostId = randomUUID();
      const room: Room = {
        id: randomUUID(),
        code,
        password: randomAccessKey(LIMITS.passwordLength),
        hostId,
        phase: 'lobby',
        paused: false,
        settings: { ...DEFAULT_SETTINGS },
        currentRound: 0,
        deadline: null,
        remainingMs: null,
        fx: noEffects(),
      };
      this.repo.insertRoom(room);
      return this.addPlayer(room, name, [], hostId);
    });
  }

  join(code: unknown, password: unknown, nickname: unknown, rocio?: unknown): Entry {
    return this.repo.transaction(() => {
      const room = this.repo.roomByCode(normalizeAccess(code));
      // Mismo mensaje en ambos casos para no revelar qué códigos existen.
      if (!room || !safeEqual(room.password, normalizeAccess(password))) {
        return fail('BAD_CREDENTIALS', 'Código o contraseña incorrectos.');
      }
      const name = this.parseNickname(nickname, rocio);
      const key = comparisonKey(name);
      const players = this.repo.players(room.id);
      const activeCount = players.filter((p) => p.status === 'active').length;
      const existing = players.find((p) => p.nicknameKey === key);

      if (existing) {
        if (existing.status === 'kicked') fail('KICKED', 'Ese nombre fue expulsado de la sala.');
        const abandoned =
          existing.status === 'left' ||
          (existing.id !== room.hostId &&
            !this.presence.isConnected(existing.id) &&
            this.presence.offlineFor(existing.id, this.now()) >= this.config.voteGraceMs);
        if (!room.settings.allowRejoin || !abandoned) fail('NICKNAME_TAKEN', 'Ese nombre ya está en uso en la sala.');
        if (existing.status === 'left' && activeCount >= room.settings.maxPlayers) fail('ROOM_FULL', 'La sala está llena.');
        const token = newToken();
        this.repo.reactivatePlayer(existing.id, hashToken(token));
        this.ensureHost(room);
        return this.entry(room, existing.id, existing.nickname, token);
      }

      if (room.phase !== 'lobby') fail('GAME_STARTED', 'La partida ya ha comenzado.');
      if (activeCount >= room.settings.maxPlayers) fail('ROOM_FULL', 'La sala está llena.');
      const entry = this.addPlayer(room, name, players);
      this.ensureHost(room);
      return entry;
    });
  }

  resume(token: unknown): Entry {
    return this.repo.transaction(() => {
      const invalid = () => fail('SESSION_INVALID', 'Tu sesión en esa sala ya no es válida.');
      if (typeof token !== 'string') return invalid();
      const player = this.repo.playerByTokenHash(hashToken(token));
      if (!player || player.status === 'kicked') return invalid();
      const room = this.repo.roomById(player.roomId)!;
      if (player.status === 'left') {
        if (!room.settings.allowRejoin) return invalid();
        this.repo.setPlayerStatus(player.id, 'active');
      }
      this.ensureHost(room);
      return this.entry(room, player.id, player.nickname, token);
    });
  }

  leave(playerId: string): string {
    return this.command(playerId, ({ room, player }) => {
      this.removePlayer(room, player, 'left');
    });
  }

  kick(playerId: string, targetId: unknown): string {
    return this.hostCommand(playerId, ({ room }) => {
      const target = typeof targetId === 'string' ? this.repo.playerById(targetId) : undefined;
      if (!target || target.roomId !== room.id || target.status === 'kicked') {
        return fail('NOT_FOUND', 'Ese jugador no está en la sala.');
      }
      if (target.id === playerId) fail('INVALID', 'No puedes expulsarte a ti mismo.');
      this.removePlayer(room, target, 'kicked');
    });
  }

  regeneratePassword(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      room.password = randomAccessKey(LIMITS.passwordLength);
      this.repo.saveRoom(room);
    });
  }

  // ───────────── Lobby ─────────────

  updateSettings(playerId: string, patch: unknown): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.requireLobby(room);
      const input = (patch ?? {}) as Record<string, unknown>;
      const next: RoomSettings = { ...room.settings };

      for (const key of ['allowSelfVote', 'showWhoVoted', 'allowRejoin', 'drinkMode', 'powers', 'events'] as const) {
        if (input[key] === undefined) continue;
        if (typeof input[key] !== 'boolean') fail('INVALID', 'Ajuste no válido.');
        next[key] = input[key] as boolean;
      }
      const integer = (value: unknown, [min, max]: readonly [number, number], label: string): number =>
        Number.isInteger(value) && (value as number) >= min && (value as number) <= max
          ? (value as number)
          : fail('INVALID', `${label}: elige un valor entre ${min} y ${max}.`);

      if (input.minQuestions !== undefined) {
        next.minQuestions = integer(input.minQuestions, LIMITS.minQuestionsRange, 'Preguntas por jugador');
      }
      if (input.maxPlayers !== undefined) {
        next.maxPlayers = integer(input.maxPlayers, LIMITS.maxPlayersRange, 'Máximo de jugadores');
        if (next.maxPlayers < this.activePlayers(room.id).length) fail('INVALID', 'Ya hay más jugadores que ese máximo.');
      }
      if (input.voteTimeLimit !== undefined) {
        next.voteTimeLimit = input.voteTimeLimit === 0 ? 0 : integer(input.voteTimeLimit, LIMITS.voteTimeRange, 'Segundos para votar');
      }
      if (input.powersPerPlayer !== undefined) {
        next.powersPerPlayer = integer(input.powersPerPlayer, [0, LIMITS.maxPowers], 'Poderes por jugador');
      }
      if (input.sips !== undefined) next.sips = integer(input.sips, LIMITS.sipsRange, 'Tragos');
      room.settings = next;
      this.repo.saveRoom(room);
    });
  }

  addQuestion(playerId: string, text: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      this.requireLobby(room);
      const value = this.parseQuestion(text);
      const mine = this.repo.questions(room.id).filter((q) => q.authorId === player.id);
      if (mine.length >= LIMITS.questionsPerPlayerMax) fail('LIMIT', `Máximo ${LIMITS.questionsPerPlayerMax} preguntas por persona.`);
      const key = comparisonKey(value);
      this.requireUnique(room.id, key);
      this.repo.insertQuestion(room.id, { id: randomUUID(), authorId: player.id, text: value }, key);
      this.repo.touchRoom(room.id);
    });
  }

  updateQuestion(playerId: string, questionId: unknown, text: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      this.requireLobby(room);
      const question = this.ownQuestion(room, player, questionId);
      const value = this.parseQuestion(text);
      const key = comparisonKey(value);
      this.requireUnique(room.id, key, question.id);
      this.repo.updateQuestion(question.id, value, key);
      this.repo.touchRoom(room.id);
    });
  }

  deleteQuestion(playerId: string, questionId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      this.requireLobby(room);
      this.repo.deleteQuestion(this.ownQuestion(room, player, questionId).id);
      this.repo.touchRoom(room.id);
    });
  }

  /** Motivos que impiden empezar; vacío si se puede. */
  startBlockers(room: Room, players: Player[]): string[] {
    const active = players.filter((p) => p.status === 'active');
    const questions = this.repo.questions(room.id);
    const blockers: string[] = [];
    const connected = active.filter((p) => this.presence.isConnected(p.id)).length;
    if (connected < LIMITS.minPlayersToStart) {
      blockers.push(`Hacen falta al menos ${LIMITS.minPlayersToStart} jugadores conectados.`);
    }
    const missing = active.filter((p) => questions.filter((q) => q.authorId === p.id).length < room.settings.minQuestions);
    if (missing.length) blockers.push(`Faltan preguntas de: ${missing.map((p) => p.nickname).join(', ')}.`);
    return blockers;
  }

  // ───────────── Partida ─────────────

  start(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.requireLobby(room);
      const players = this.repo.players(room.id);
      const blockers = this.startBlockers(room, players);
      if (blockers.length) fail('NOT_READY', blockers[0]!);

      const active = new Set(players.filter((p) => p.status === 'active').map((p) => p.id));
      const pool = this.repo.questions(room.id).filter((q) => active.has(q.authorId));
      this.repo.deleteRounds(room.id);
      this.dealPowers(room, players.filter((p) => active.has(p.id)), pool.length);
      shuffle(pool).forEach((q, i) => this.repo.insertRound(randomUUID(), room.id, i + 1, q.id));
      this.openRound(room, 1);
    });
  }

  vote(playerId: string, roundId: unknown, targetId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      const round = this.currentRound(room, roundId);
      if (room.phase !== 'voting') fail('ROUND_CLOSED', 'La votación de esta ronda ya está cerrada.');
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      if (bombRunning(room)) fail('BUSY', 'Primero hay que desactivar la bomba.');
      if (gameRunning(room) && room.fx.game!.kind !== 'bone') fail('BUSY', 'Esperad a que termine el juego.');
      if (room.deadline !== null && this.now() >= room.deadline) fail('ROUND_CLOSED', 'Se ha acabado el tiempo.');
      const target = typeof targetId === 'string' ? this.repo.playerById(targetId) : undefined;
      if (!target || target.roomId !== room.id || target.status !== 'active') {
        return fail('INVALID_TARGET', 'No puedes votar a esa persona.');
      }
      if (target.id === player.id && !canSelfVote(room.settings, this.activePlayers(room.id).length)) fail('SELF_VOTE', 'En esta sala no puedes votarte.');
      if (this.repo.votes(round.id).some((v) => v.voterId === player.id)) fail('ALREADY_VOTED', 'Ya has votado en esta ronda.');

      this.repo.insertVote(round.id, player.id, target.id);
      this.repo.touchRoom(room.id);
      this.closeIfComplete(room);
    });
  }

  closeRound(playerId: string, roundId: unknown): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.currentRound(room, roundId);
      if (room.phase !== 'voting') fail('ROUND_CLOSED', 'La votación ya está cerrada.');
      if (room.paused) fail('PAUSED', 'Reanuda la partida primero.');
      this.requireIdle(room);
      this.close(room);
    });
  }

  nextRound(playerId: string, roundId: unknown): string {
    return this.hostCommand(playerId, ({ room }) => {
      // Exigir el id de la ronda evita que un doble toque se salte una pregunta.
      this.currentRound(room, roundId);
      if (room.phase !== 'results') fail('INVALID', 'La ronda todavía no ha terminado.');
      this.requireIdle(room);
      if (room.paused) fail('PAUSED', 'Reanuda la partida primero.');
      if (room.currentRound >= this.repo.roundCount(room.id)) this.finish(room);
      else this.openRound(room, room.currentRound + 1);
    });
  }

  pause(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.requirePlaying(room);
      if (room.paused) return;
      room.paused = true;
      // Pausar anula un botón o una bomba a medias: nadie pierde.
      if (this.buttonRunning(room)) room.fx.event = null;
      // Con una bomba o un juego, el tiempo de votación ya estaba guardado.
      const busy = bombRunning(room) || gameRunning(room);
      const frozen = busy ? room.remainingMs : null;
      if (bombRunning(room)) room.fx.bomb = null;
      if (gameRunning(room)) room.fx.game = null;
      room.remainingMs = room.deadline === null ? frozen : Math.max(0, room.deadline - this.now());
      room.deadline = null;
      this.repo.saveRoom(room);
    });
  }

  unpause(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.requirePlaying(room);
      if (!room.paused) return;
      room.paused = false;
      room.deadline = room.remainingMs === null ? null : this.now() + room.remainingMs;
      room.remainingMs = null;
      this.repo.saveRoom(room);
      this.closeIfComplete(room);
    });
  }

  end(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      this.requirePlaying(room);
      this.finish(room);
    });
  }

  backToLobby(playerId: string): string {
    return this.hostCommand(playerId, ({ room }) => {
      if (room.phase !== 'finished') fail('INVALID', 'La partida no ha terminado.');
      this.repo.deleteRounds(room.id);
      this.repo.deleteAllQuestions(room.id);
      room.phase = 'lobby';
      room.currentRound = 0;
      room.fx = noEffects();
      this.repo.saveRoom(room);
    });
  }

  // ───────────── Poderes y sorpresas ─────────────

  usePower(playerId: string, powerId: unknown, targetId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      this.requirePlaying(room);
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      if (!room.settings.drinkMode || !room.settings.powers) fail('NO_POWER', 'No hay poderes en esta sala.');
      const power = this.repo.powers(player.id).find((p) => p.id === powerId);
      if (!power) return fail('NO_POWER', 'No tienes ese poder.');
      if (power.state !== 'ready') fail('POWER_USED', 'Ya has gastado ese poder.');
      const { kind } = power;
      this.requireIdle(room);
      const round = this.repo.roundAt(room.id, room.currentRound)!;
      const votes = this.repo.votes(round.id);
      if (room.phase !== 'voting' || votes.some((v) => v.voterId === player.id)) {
        fail('WRONG_MOMENT', 'Los poderes se activan antes de votar.');
      }
      if (kind === 'double' && room.fx.double) fail('BUSY', 'Esta ronda ya es doble.');

      const { sips } = room.settings;
      const now = this.now();
      const event = (patch: Partial<PowerEvent> & Pick<PowerEvent, 'kind'>): PowerEvent => ({
        id: randomUUID(), actorId: player.id, targetId: null, blocked: false, sips,
        participantIds: [], tappedIds: [], loserIds: null, endsAt: now, createdAt: now, ...patch,
      });
      const target = () => {
        const chosen = typeof targetId === 'string' ? this.repo.playerById(targetId) : undefined;
        if (!chosen || chosen.roomId !== room.id || chosen.status !== 'active' || chosen.id === player.id) {
          return fail('INVALID_TARGET', 'Elige a otra persona.');
        }
        return chosen;
      };

      this.repo.setPowerState(power.id, 'used');
      const notice = (text: string) => event({ kind: 'notice', text });
      // Casi todos son secretos hasta que hacen efecto.
      if (kind === 'mirror') {
        room.fx.mirrors.push(player.id);
      } else if (kind === 'soulmate') {
        room.fx.links.push([player.id, target().id]);
      } else if (kind === 'seer') {
        const guess = typeof targetId === 'string' ? this.repo.playerById(targetId) : undefined;
        if (!guess || guess.roomId !== room.id || guess.status !== 'active') return fail('INVALID_TARGET', 'Elige a alguien.');
        room.fx.seers.push({ playerId: player.id, targetId: guess.id });
      } else if (kind === 'gamble') {
        room.fx.gamblers.push(player.id);
      } else if (kind === 'potato') {
        const first = target();
        const holders = this.connectedPlayers(room.id).map((p) => p.id);
        if (!holders.includes(first.id)) fail('NOBODY', 'Esa persona no está conectada.');
        startGame(room, 'potato', holders, now, { holderId: first.id });
      } else if (kind === 'shield') {
        room.fx.shields.push(player.id);
      } else if (kind === 'question') {
        room.fx.questions.push(player.id);
      } else if (kind === 'trap') {
        room.fx.traps.push({ playerId: player.id, roundId: round.id, ignore: votes.map((v) => v.voterId) });
      } else if (kind === 'double') {
        room.fx.double = true;
        room.fx.event = event({ kind });
      } else if (kind === 'steal') {
        const victim = target();
        const loot = shuffle(this.repo.powers(victim.id).filter((p) => p.state === 'ready'))[0];
        if (loot) {
          this.repo.movePower(loot.id, player.id);
          this.repo.insertPower(randomUUID(), victim.id, loot.kind, 'robbed');
        } else {
          this.repo.setPowerState(power.id, 'missed');
        }
      } else if (kind === 'order') {
        const chosen = target();
        const blocked = room.fx.shields.includes(chosen.id);
        if (!blocked && room.fx.mirrors.includes(chosen.id)) {
          room.fx.mirrors = room.fx.mirrors.filter((id) => id !== chosen.id);
          punish(this.repo, room, player.id, sips);
          room.fx.event = notice(`🪞 ${chosen.nickname} tenía un espejo: ¡bebe ${player.nickname}!`);
        } else {
          if (!blocked) punish(this.repo, room, chosen.id, sips);
          room.fx.event = event({ kind, targetId: chosen.id, blocked });
        }
      } else {
        const participantIds = this.connectedPlayers(room.id).filter((p) => p.id !== player.id).map((p) => p.id);
        if (!participantIds.length) fail('NOBODY', 'No hay nadie conectado para pulsar.');
        room.fx.event = event({ kind, participantIds, endsAt: now + BUTTON_MS });
        // El botón no se come el tiempo de votación.
        if (room.deadline !== null) room.deadline += BUTTON_MS;
      }
      this.repo.saveRoom(room);
    });
  }

  tapButton(playerId: string, eventId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      const event = room.fx.event;
      if (!event || event.id !== eventId || !this.buttonRunning(room)) return fail('TOO_LATE', 'El botón ya se ha cerrado.');
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      if (!event.participantIds.includes(player.id) || event.tappedIds.includes(player.id)) return;
      event.tappedIds.push(player.id);
      this.repo.saveRoom(room);
      if (this.resolveButton(room)) this.closeIfComplete(room);
    });
  }

  playGame(playerId: string, gameId: unknown, value: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      if (room.fx.game?.id !== gameId || !gameRunning(room)) fail('TOO_LATE', 'Ya ha terminado.');
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      act(room, this.repo, player.id, value, new Set(this.activePlayers(room.id).map((p) => p.id)), this.now());
      this.repo.saveRoom(room);
      this.closeIfComplete(room);
    });
  }

  giveSip(playerId: string, targetId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      this.requirePlaying(room);
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      this.requireIdle(room);
      if (!(room.fx.gifts[player.id]! > 0)) fail('NO_POWER', 'No tienes tragos para repartir.');
      const target = typeof targetId === 'string' ? this.repo.playerById(targetId) : undefined;
      if (!target || target.roomId !== room.id || target.status !== 'active' || target.id === player.id) {
        return fail('INVALID_TARGET', 'Elige a otra persona.');
      }
      room.fx.gifts[player.id]! -= 1;
      punish(this.repo, room, target.id, 1);
      const now = this.now();
      room.fx.event = {
        id: randomUUID(), kind: 'notice', text: `🎁 ${player.nickname} le manda un trago a ${target.nickname}.`, actorId: player.id,
        targetId: target.id, blocked: false, sips: 1, participantIds: [], tappedIds: [], loserIds: null, endsAt: now, createdAt: now,
      };
      this.repo.saveRoom(room);
    });
  }

  voteBomb(playerId: string, bombId: unknown, targetId: unknown): string {
    return this.command(playerId, ({ room, player }) => {
      const bomb = room.fx.bomb;
      if (!bomb || bomb.id !== bombId || !bombRunning(room)) return fail('TOO_LATE', 'La bomba ya ha explotado.');
      if (room.paused) fail('PAUSED', 'La partida está en pausa.');
      if (!bomb.voterIds.includes(player.id)) fail('FORBIDDEN', 'Entras en la siguiente.');
      if (bomb.votes[player.id]) fail('ALREADY_VOTED', 'Ya has votado.');
      if (typeof targetId !== 'string' || !bomb.candidateIds.includes(targetId) || targetId === player.id) {
        return fail('INVALID_TARGET', 'No puedes elegir a esa persona.');
      }
      bomb.votes[player.id] = targetId;
      this.repo.saveRoom(room);
      this.settleBomb(room);
    });
  }

  private settleBomb(room: Room): boolean {
    const activeIds = new Set(this.activePlayers(room.id).map((p) => p.id));
    if (!resolveBomb(room, this.repo, activeIds, this.now())) return false;
    this.repo.saveRoom(room);
    this.closeIfComplete(room);
    return true;
  }

  private connectedPlayers(roomId: string): Player[] {
    return this.activePlayers(roomId).filter((p) => this.presence.isConnected(p.id));
  }

  private requireIdle(room: Room): void {
    if (this.buttonRunning(room)) fail('BUSY', 'Esperad a que termine el botón.');
    if (bombRunning(room)) fail('BUSY', 'Primero hay que desactivar la bomba.');
    if (gameRunning(room)) fail('BUSY', 'Esperad a que termine el juego.');
  }

  private settleGame(room: Room): boolean {
    const activeIds = new Set(this.activePlayers(room.id).map((p) => p.id));
    if (!expireGame(room, this.repo, activeIds, this.now())) return false;
    this.repo.saveRoom(room);
    return true;
  }

  private buttonRunning(room: Room): boolean {
    return room.fx.event?.kind === 'button' && room.fx.event.loserIds === null;
  }

  /** Pierde quien pulsa el último o, si se acaba el tiempo, quienes no han pulsado. */
  private resolveButton(room: Room): boolean {
    const event = room.fx.event;
    if (!event || !this.buttonRunning(room) || room.paused) return false;
    const stillHere = new Set(this.activePlayers(room.id).map((p) => p.id));
    const missing = event.participantIds.filter((id) => stillHere.has(id) && !event.tappedIds.includes(id));
    if (missing.length && this.now() < event.endsAt) return false;
    // Si solo pulsaba una persona, llegar a tiempo basta.
    event.loserIds = missing.length ? missing : event.participantIds.length > 1 ? event.tappedIds.slice(-1) : [];
    event.createdAt = this.now();
    event.loserIds = [...new Set(event.loserIds.flatMap((id) => punish(this.repo, room, id, event.sips)))];
    this.repo.saveRoom(room);
    return true;
  }

  private fireRandomEvent(room: Room): boolean {
    if ((room.phase !== 'voting' && room.phase !== 'results') || room.paused || this.buttonRunning(room)) return false;
    const fired = fireEvent(room, this.repo, this.connectedPlayers(room.id), this.activePlayers(room.id), this.now());
    if (fired) this.repo.saveRoom(room);
    return fired;
  }

  private dealPowers(room: Room, players: Player[], rounds: number): void {
    const enabled = room.settings.drinkMode && room.settings.powers;
    const each = powersFor(room.settings.powersPerPlayer, rounds);
    const kinds: PowerKind[] = ['button', 'order', 'shield', 'double', 'trap', 'question', 'steal', 'mirror', 'soulmate', 'seer', 'gamble', 'potato'];
    const dealt = new Map<PowerKind, number>(kinds.map((k) => [k, 0]));
    for (const player of shuffle(players)) {
      this.repo.resetPlayer(player.id);
      if (!enabled) continue;
      // Distintos para cada persona y empezando por los menos repartidos.
      // Entre dos, el alma gemela no tiene gracia: beberían siempre los dos.
      const hand = shuffle(kinds.filter((k) => k !== 'soulmate' || players.length > 2)).sort((a, b) => dealt.get(a)! - dealt.get(b)!).slice(0, each);
      for (const kind of hand) {
        this.repo.insertPower(randomUUID(), player.id, kind);
        dealt.set(kind, dealt.get(kind)! + 1);
      }
    }
  }

  // ───────────── Modo test ─────────────

  setTestMode(playerId: string, enabled: unknown, password: unknown): string {
    return this.hostCommand(playerId, ({ room }) => {
      if (enabled === true && !safeEqual(hashToken(typeof password === 'string' ? password : ''), this.config.testPasswordHash)) {
        fail('BAD_PASSWORD', 'Contraseña de modo test incorrecta.');
      }
      room.settings.testMode = enabled === true;
      this.repo.saveRoom(room);
    });
  }

  testEvent(playerId: string, kind: unknown): string {
    return this.testCommand(playerId, (room) => {
      if (typeof kind !== 'string' || !Object.hasOwn(EVENTS, kind)) fail('INVALID', 'Ese evento no existe.');
      this.requireIdle(room);
      room.fx.pending = { kind: kind as RandomEventKind, at: this.now() };
      if (!this.fireRandomEvent(room)) fail('NOBODY', 'No se puede lanzar ahora.');
    });
  }

  testPower(playerId: string, kind: unknown, targetId: unknown): string {
    return this.testCommand(playerId, (room) => {
      if (typeof kind !== 'string' || !Object.hasOwn(POWERS, kind)) fail('INVALID', 'Ese poder no existe.');
      if (!room.settings.powers) fail('NO_POWER', 'Los poderes están desactivados en esta sala.');
      const targets = this.activePlayers(room.id).filter((p) => targetId === undefined || p.id === targetId);
      if (!targets.length) fail('INVALID_TARGET', 'Ese jugador no está en la sala.');
      for (const target of targets) this.repo.insertPower(randomUUID(), target.id, kind as PowerKind);
      this.repo.touchRoom(room.id);
    });
  }

  /** Solo el administrador, con el modo test activo y la partida en marcha. */
  private testCommand(playerId: string, fn: (room: Room) => void): string {
    return this.hostCommand(playerId, ({ room }) => {
      if (!room.settings.testMode) fail('FORBIDDEN', 'El modo test no está activado.');
      this.requirePlaying(room);
      if (room.paused) fail('PAUSED', 'Reanuda la partida primero.');
      if (!room.settings.drinkMode) fail('INVALID', 'Activa el modo bebida para probar eventos y poderes.');
      fn(room);
    });
  }

  // ───────────── Mantenimiento ─────────────

  /** Revisa temporizadores y ausencias. Devuelve las salas que han cambiado. */
  tick(): string[] {
    const ids = new Set(this.repo.votingRoomIds());
    for (const playerId of this.presence.connectedIds()) {
      const player = this.repo.playerById(playerId);
      if (player) ids.add(player.roomId);
    }
    return [...ids].filter((id) =>
      this.repo.transaction(() => {
        const room = this.repo.roomById(id);
        if (!room) return false;
        const fired = this.fireRandomEvent(room);
        const pressed = this.resolveButton(room);
        const exploded = this.settleBomb(room);
        const played = this.settleGame(room);
        const closed = this.closeIfComplete(room);
        const moved = this.transferAbsentHost(room);
        return fired || pressed || exploded || played || closed || moved;
      }),
    );
  }

  purgeStaleRooms(): void {
    const connected = new Set(this.presence.connectedIds());
    for (const id of this.repo.staleRoomIds(this.now() - this.config.roomTtlMs)) {
      if (!this.repo.players(id).some((p) => connected.has(p.id))) this.repo.deleteRoom(id);
    }
  }

  // ───────────── Internos ─────────────

  private parseNickname(input: unknown, rocio: unknown): string {
    const result = validateNickname(input);
    if (!result.ok) return fail('INVALID_NICKNAME', result.error);
    if (!isRocio(result.value)) return result.value;
    if (rocio !== 'perra' && rocio !== 'humana') return fail('ROCIO', '¿Rocío perra o humana? Recarga la página para elegir.');
    return rocioName(result.value, rocio);
  }

  private parseQuestion(input: unknown): string {
    const result = validateQuestion(input);
    return result.ok ? result.value : fail('INVALID_QUESTION', result.error);
  }

  private requireUnique(roomId: string, key: string, ignoreId?: string): void {
    const clash = this.repo.questionIdByKey(roomId, key);
    if (clash && clash !== ignoreId) fail('DUPLICATE', 'Esa pregunta ya está en la sala. ¡Piensa otra!');
  }

  private ownQuestion(room: Room, player: Player, id: unknown) {
    const question = this.repo.questions(room.id).find((q) => q.id === id && q.authorId === player.id);
    return question ?? fail('NOT_FOUND', 'No encuentro esa pregunta.');
  }

  private addPlayer(room: Room, nickname: string, others: Player[], id: string = randomUUID()): Entry {
    const used = new Set(others.map((p) => p.avatar));
    const free = Array.from({ length: AVATAR_COUNT }, (_, i) => i).filter((i) => !used.has(i));
    const avatar = free.length ? shuffle(free)[0]! : others.length % AVATAR_COUNT;
    const token = newToken();
    this.repo.insertPlayer(
      { id, roomId: room.id, nickname, nicknameKey: comparisonKey(nickname), avatar, status: 'active' },
      hashToken(token),
    );
    this.repo.touchRoom(room.id);
    return this.entry(room, id, nickname, token);
  }

  private entry(room: Room, playerId: string, nickname: string, token: string): Entry {
    return { playerId, roomId: room.id, session: { token, code: room.code, nickname } };
  }

  private activePlayers(roomId: string): Player[] {
    return this.repo.players(roomId).filter((p) => p.status === 'active');
  }

  private command(playerId: string, fn: (ctx: Context) => void): string {
    return this.repo.transaction(() => {
      const player = this.repo.playerById(playerId);
      if (!player || player.status !== 'active') return fail('SESSION_INVALID', 'Ya no estás en esta sala.');
      const room = this.repo.roomById(player.roomId)!;
      fn({ room, player });
      return room.id;
    });
  }

  private hostCommand(playerId: string, fn: (ctx: Context) => void): string {
    return this.command(playerId, (ctx) => {
      if (ctx.room.hostId !== ctx.player.id) fail('FORBIDDEN', 'Solo el administrador puede hacer eso.');
      fn(ctx);
    });
  }

  private requireLobby(room: Room): void {
    if (room.phase !== 'lobby') fail('GAME_STARTED', 'La partida ya ha comenzado.');
  }

  private requirePlaying(room: Room): void {
    if (room.phase !== 'voting' && room.phase !== 'results') fail('INVALID', 'No hay ninguna partida en curso.');
  }

  private currentRound(room: Room, roundId: unknown): Round {
    const round = this.repo.roundAt(room.id, room.currentRound);
    return round && round.id === roundId ? round : fail('STALE_ROUND', 'Esa ronda ya ha pasado.');
  }

  private openRound(room: Room, position: number): void {
    const { voteTimeLimit } = room.settings;
    room.phase = 'voting';
    room.paused = false;
    room.currentRound = position;
    room.deadline = voteTimeLimit ? this.now() + voteTimeLimit * 1000 : null;
    room.remainingMs = null;
    const { traps, chaos, pending, lastEventRound, mirrors, gifts, reverse } = position === 1 ? noEffects() : room.fx;
    room.fx = { ...noEffects(), traps, chaos, pending, lastEventRound, mirrors, gifts, reverse };
    scheduleEvent(room, position, this.config, this.now());
    this.repo.saveRoom(room);
  }

  /** Cierra la ronda si se acabó el tiempo o no queda nadie a quien esperar. */
  private closeIfComplete(room: Room): boolean {
    if (room.phase !== 'voting' || room.paused || this.buttonRunning(room) || bombRunning(room) || gameRunning(room)) return false;
    const now = this.now();
    if (room.deadline === null || now < room.deadline) {
      const round = this.repo.roundAt(room.id, room.currentRound)!;
      const voted = new Set(this.repo.votes(round.id).map((v) => v.voterId));
      if (voted.size === 0) return false;
      const waiting = this.activePlayers(room.id).some(
        (p) => !voted.has(p.id) && this.presence.offlineFor(p.id, now) < this.config.voteGraceMs,
      );
      if (waiting) return false;
    }
    this.close(room);
    return true;
  }

  private close(room: Room): void {
    const round = this.repo.roundAt(room.id, room.currentRound)!;
    const votes = this.repo.votes(round.id);
    const result = tally(this.activePlayers(room.id), votes.map((v) => v.targetId));
    const multiplier = (room.fx.double ? 2 : 1) * (room.fx.chaos > 0 ? 2 : 1);
    const sips = room.settings.drinkMode ? room.settings.sips * multiplier : 0;
    if (room.fx.chaos > 0) room.fx.chaos -= 1;

    const nameOf = (id: string) => this.repo.playerById(id)?.nickname ?? 'alguien';
    const notes: string[] = [];
    const drink = (id: string, amount: number) => {
      for (const extra of punish(this.repo, room, id, amount).slice(1)) {
        if (amount) notes.push(`🤝 ${nameOf(extra)} también bebe: es alma gemela de ${nameOf(id)}.`);
      }
    };

    // Mundo al revés: en vez de la persona más votada, beben las menos votadas.
    const reversed = room.fx.reverse && result.totalVotes > 0;
    room.fx.reverse = false;
    const least = Math.min(...result.ranking.map((r) => r.votes));
    const drinkerIds = reversed ? result.ranking.filter((r) => r.votes === least).map((r) => r.playerId) : result.winnerIds;
    const shieldedIds = drinkerIds.filter((id) => room.fx.shields.includes(id));
    for (const id of drinkerIds) if (!shieldedIds.includes(id)) drink(id, sips);

    const reward = (id: string) => (room.fx.gifts[id] = (room.fx.gifts[id] ?? 0) + GIFT_SIPS);
    for (const { playerId, targetId } of room.fx.seers) {
      if (!sips || !result.winnerIds.includes(targetId)) continue;
      reward(playerId);
      notes.push(`🔮 ${nameOf(playerId)} lo había visto venir y reparte ${GIFT_SIPS} tragos.`);
    }
    for (const id of room.fx.gamblers) {
      if (!sips) continue;
      if (!result.winnerIds.includes(id)) {
        reward(id);
        notes.push(`🎯 ${nameOf(id)} gana el doble o nada: reparte ${GIFT_SIPS} tragos.`);
      } else if (!room.fx.shields.includes(id)) {
        drink(id, sips);
        notes.push(`🎯 ${nameOf(id)} pierde el doble o nada: bebe otra vez.`);
      }
    }

    // Trampas: cae la primera persona que vote a quien la puso, después de ponerla.
    const trapped: { voterId: string; trapperId: string }[] = [];
    room.fx.traps = room.fx.traps.filter((trap) => {
      const victim = votes.find((v) => v.targetId === trap.playerId && v.voterId !== trap.playerId
        && !(trap.roundId === round.id && trap.ignore.includes(v.voterId)));
      if (!victim) return true;
      trapped.push({ voterId: victim.voterId, trapperId: trap.playerId });
      drink(victim.voterId, sips);
      return false;
    });
    const interrogations = room.fx.questions
      .map((holderId) => ({ holderId, voterIds: votes.filter((v) => v.targetId === holderId && v.voterId !== holderId).map((v) => v.voterId) }))
      .filter((i) => i.voterIds.length);
    this.repo.saveResult(round.id, { ...result, sips, drinkerIds, reversed, shieldedIds, notes, trapped, interrogations });
    room.phase = 'results';
    room.deadline = null;
    room.remainingMs = null;
    this.repo.saveRoom(room);
  }

  private finish(room: Room): void {
    room.fx = noEffects();
    room.remainingMs = null;
    room.phase = 'finished';
    room.paused = false;
    room.deadline = null;
    room.remainingMs = null;
    this.repo.saveRoom(room);
  }

  private removePlayer(room: Room, target: Player, status: 'left' | 'kicked'): void {
    this.repo.setPlayerStatus(target.id, status);
    if (status === 'kicked' && room.phase === 'lobby') this.repo.deleteQuestionsBy(target.id);
    if (room.phase === 'voting') {
      // Quien le hubiera votado recupera su voto para elegir a otra persona.
      const round = this.repo.roundAt(room.id, room.currentRound)!;
      this.repo.deleteVotesInvolving(round.id, target.id);
    }
    this.ensureHost(room);
    this.repo.touchRoom(room.id);
    this.closeIfComplete(room);
  }

  /** La sala siempre debe tener como administrador a alguien que siga dentro. */
  private ensureHost(room: Room): void {
    const active = this.activePlayers(room.id);
    if (!active.length || active.some((p) => p.id === room.hostId)) return;
    const heir = active.find((p) => this.presence.isConnected(p.id)) ?? active[0]!;
    room.hostId = heir.id;
    room.settings.testMode = false;
    this.repo.saveRoom(room);
  }

  private transferAbsentHost(room: Room): boolean {
    if (this.presence.offlineFor(room.hostId, this.now()) < this.config.hostTransferMs) return false;
    const heir = this.activePlayers(room.id).find((p) => this.presence.isConnected(p.id));
    if (!heir) return false;
    room.hostId = heir.id;
    room.settings.testMode = false;
    this.repo.saveRoom(room);
    return true;
  }
}
