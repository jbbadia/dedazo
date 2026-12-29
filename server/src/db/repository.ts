import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { DEFAULT_SETTINGS } from '../../../shared/constants.ts';
import type { Direction, MiniGameKind, Phase, PlayerStatus, PowerEvent, PowerKind, PowerState, PowerView, RandomEventKind, RoomSettings, RoundResult } from '../../../shared/types.ts';

export interface Bomb {
  id: string;
  stage: number;
  candidateIds: string[];
  voterIds: string[];
  /** Votante → elegido. Nunca sale del servidor. */
  votes: Record<string, string>;
  endsAt: number;
  loserId: string | null;
  sips: number;
  resolvedAt: number;
}

export interface MiniGame {
  id: string;
  kind: MiniGameKind;
  sips: number;
  playerIds: string[];
  endsAt: number;
  loserIds: string[] | null;
  resolvedAt: number;
  holderId?: string;
  pointerId?: string;
  turn?: number;
  picks?: Record<string, Direction>;
  last?: { pointerId: string; point: Direction; look: Direction } | null;
  startedAt?: Record<string, number>;
  times?: Record<string, number>;
}

export interface Effects {
  // Solo duran la ronda actual
  links: [string, string][];
  seers: { playerId: string; targetId: string }[];
  gamblers: string[];
  double: boolean;
  shields: string[];
  questions: string[];
  event: PowerEvent | null;
  // Pasan de una ronda a otra
  traps: { playerId: string; roundId: string; ignore: string[] }[];
  chaos: number;
  mirrors: string[];
  gifts: Record<string, number>;
  reverse: boolean;
  game: MiniGame | null;
  pending: { kind: RandomEventKind; at: number } | null;
  lastEventRound: number;
  bomb: Bomb | null;
}

export const noEffects = (): Effects => ({
  double: false, shields: [], questions: [], event: null,
  links: [], seers: [], gamblers: [],
  mirrors: [], gifts: {}, reverse: false, game: null,
  traps: [], chaos: 0, pending: null, lastEventRound: 0, bomb: null,
});

export interface Room {
  fx: Effects;
  id: string;
  code: string;
  password: string;
  hostId: string;
  phase: Phase;
  paused: boolean;
  settings: RoomSettings;
  currentRound: number;
  deadline: number | null;
  remainingMs: number | null;
}

export interface Player {
  id: string;
  roomId: string;
  nickname: string;
  nicknameKey: string;
  avatar: number;
  status: PlayerStatus;
  drinks?: number;
}

export interface Question {
  id: string;
  authorId: string;
  text: string;
}

export interface Round {
  id: string;
  position: number;
  text: string;
  result: RoundResult | null;
}

export interface Vote {
  voterId: string;
  targetId: string;
}

type Row = Record<string, any>;

const toRoom = (r: Row): Room => ({
  id: r.id,
  code: r.code,
  password: r.password,
  hostId: r.host_id,
  phase: r.phase,
  paused: r.paused === 1,
  settings: { ...DEFAULT_SETTINGS, ...JSON.parse(r.settings) },
  currentRound: r.current_round,
  deadline: r.deadline,
  remainingMs: r.remaining_ms,
  fx: { ...noEffects(), ...(r.fx ? JSON.parse(r.fx) : {}) },
});

const toPlayer = (r: Row): Player => ({
  id: r.id,
  roomId: r.room_id,
  nickname: r.nickname,
  nicknameKey: r.nickname_key,
  avatar: r.avatar,
  status: r.status,
  drinks: r.drinks,
});

const toRound = (r: Row): Round => ({
  id: r.id,
  position: r.position,
  text: r.text,
  result: r.result ? JSON.parse(r.result) : null,
});

/** Único punto del código que conoce SQL. */
export class Repository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private run(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).run(...params);
  }
  private get(sql: string, ...params: SQLInputValue[]): Row | undefined {
    return this.db.prepare(sql).get(...params) as Row | undefined;
  }
  private all(sql: string, ...params: SQLInputValue[]): Row[] {
    return this.db.prepare(sql).all(...params) as Row[];
  }

  // Salas
  insertRoom(room: Room): void {
    this.run(
      'INSERT INTO rooms (id, code, password, host_id, phase, settings, updated_at) VALUES (?,?,?,?,?,?,?)',
      room.id, room.code, room.password, room.hostId, room.phase, JSON.stringify(room.settings), Date.now(),
    );
  }
  saveRoom(room: Room): void {
    this.run(
      `UPDATE rooms SET password=?, host_id=?, phase=?, paused=?, settings=?, current_round=?, deadline=?,
       remaining_ms=?, fx=?, updated_at=? WHERE id=?`,
      room.password, room.hostId, room.phase, room.paused ? 1 : 0, JSON.stringify(room.settings),
      room.currentRound, room.deadline, room.remainingMs, JSON.stringify(room.fx), Date.now(), room.id,
    );
  }
  roomById(id: string): Room | undefined {
    const row = this.get('SELECT * FROM rooms WHERE id=?', id);
    return row && toRoom(row);
  }
  roomByCode(code: string): Room | undefined {
    const row = this.get('SELECT * FROM rooms WHERE code=?', code);
    return row && toRoom(row);
  }
  votingRoomIds(): string[] {
    return this.all("SELECT id FROM rooms WHERE phase='voting' AND paused=0").map((r) => r.id);
  }
  staleRoomIds(before: number): string[] {
    return this.all('SELECT id FROM rooms WHERE updated_at < ?', before).map((r) => r.id);
  }
  touchRoom(id: string): void {
    this.run('UPDATE rooms SET updated_at=? WHERE id=?', Date.now(), id);
  }
  deleteRoom(id: string): void {
    this.run('DELETE FROM rooms WHERE id=?', id);
  }

  // Jugadores
  insertPlayer(p: Player, tokenHash: string): void {
    this.run(
      'INSERT INTO players (id, room_id, nickname, nickname_key, avatar, token_hash, status, joined_at) VALUES (?,?,?,?,?,?,?,?)',
      p.id, p.roomId, p.nickname, p.nicknameKey, p.avatar, tokenHash, p.status, Date.now(),
    );
  }
  players(roomId: string): Player[] {
    return this.all('SELECT * FROM players WHERE room_id=? ORDER BY joined_at, rowid', roomId).map(toPlayer);
  }
  playerById(id: string): Player | undefined {
    const row = this.get('SELECT * FROM players WHERE id=?', id);
    return row && toPlayer(row);
  }
  playerByTokenHash(hash: string): Player | undefined {
    const row = this.get('SELECT * FROM players WHERE token_hash=?', hash);
    return row && toPlayer(row);
  }
  setPlayerStatus(id: string, status: PlayerStatus): void {
    this.run('UPDATE players SET status=? WHERE id=?', status, id);
  }
  reactivatePlayer(id: string, tokenHash: string): void {
    this.run("UPDATE players SET status='active', token_hash=? WHERE id=?", tokenHash, id);
  }

  // Poderes y tragos
  /** Borra los poderes y los tragos de la partida anterior. */
  resetPlayer(id: string): void {
    this.run('UPDATE players SET drinks=0 WHERE id=?', id);
    this.run('DELETE FROM powers WHERE player_id=?', id);
  }
  insertPower(id: string, playerId: string, kind: PowerKind, state: PowerState = 'ready'): void {
    this.run('INSERT INTO powers (id, player_id, kind, state) VALUES (?,?,?,?)', id, playerId, kind, state);
  }
  powers(playerId: string): PowerView[] {
    return this.all('SELECT id, kind, state FROM powers WHERE player_id=? ORDER BY rowid', playerId)
      .map((r) => ({ id: r.id, kind: r.kind, state: r.state }));
  }
  setPowerState(id: string, state: PowerState): void {
    this.run('UPDATE powers SET state=? WHERE id=?', state, id);
  }
  movePower(id: string, playerId: string): void {
    this.run('UPDATE powers SET player_id=? WHERE id=?', playerId, id);
  }
  addDrinks(id: string, sips: number): void {
    this.run('UPDATE players SET drinks=drinks+? WHERE id=?', sips, id);
  }

  // Preguntas
  insertQuestion(roomId: string, q: Question, key: string): void {
    this.run(
      'INSERT INTO questions (id, room_id, author_id, text, text_key, created_at) VALUES (?,?,?,?,?,?)',
      q.id, roomId, q.authorId, q.text, key, Date.now(),
    );
  }
  updateQuestion(id: string, text: string, key: string): void {
    this.run('UPDATE questions SET text=?, text_key=? WHERE id=?', text, key, id);
  }
  deleteQuestion(id: string): void {
    this.run('DELETE FROM questions WHERE id=?', id);
  }
  deleteQuestionsBy(authorId: string): void {
    this.run('DELETE FROM questions WHERE author_id=?', authorId);
  }
  deleteAllQuestions(roomId: string): void {
    this.run('DELETE FROM questions WHERE room_id=?', roomId);
  }
  questions(roomId: string): Question[] {
    return this.all('SELECT * FROM questions WHERE room_id=? ORDER BY created_at, rowid', roomId)
      .map((r) => ({ id: r.id, authorId: r.author_id, text: r.text }));
  }
  questionIdByKey(roomId: string, key: string): string | undefined {
    return this.get('SELECT id FROM questions WHERE room_id=? AND text_key=?', roomId, key)?.id;
  }

  // Rondas y votos
  insertRound(id: string, roomId: string, position: number, questionId: string): void {
    this.run('INSERT INTO rounds (id, room_id, position, question_id) VALUES (?,?,?,?)', id, roomId, position, questionId);
  }
  roundAt(roomId: string, position: number): Round | undefined {
    const row = this.get(
      'SELECT r.*, q.text FROM rounds r JOIN questions q ON q.id=r.question_id WHERE r.room_id=? AND r.position=?',
      roomId, position,
    );
    return row && toRound(row);
  }
  rounds(roomId: string): Round[] {
    return this.all(
      'SELECT r.*, q.text FROM rounds r JOIN questions q ON q.id=r.question_id WHERE r.room_id=? ORDER BY r.position',
      roomId,
    ).map(toRound);
  }
  roundCount(roomId: string): number {
    return this.get('SELECT COUNT(*) AS n FROM rounds WHERE room_id=?', roomId)!.n;
  }
  saveResult(roundId: string, result: RoundResult): void {
    this.run('UPDATE rounds SET result=? WHERE id=?', JSON.stringify(result), roundId);
  }
  deleteRounds(roomId: string): void {
    this.run('DELETE FROM rounds WHERE room_id=?', roomId);
  }
  insertVote(roundId: string, voterId: string, targetId: string): void {
    this.run('INSERT INTO votes (round_id, voter_id, target_id, created_at) VALUES (?,?,?,?)', roundId, voterId, targetId, Date.now());
  }
  votes(roundId: string): Vote[] {
    return this.all('SELECT voter_id, target_id FROM votes WHERE round_id=? ORDER BY rowid', roundId)
      .map((r) => ({ voterId: r.voter_id, targetId: r.target_id }));
  }
  deleteVotesInvolving(roundId: string, playerId: string): void {
    this.run('DELETE FROM votes WHERE round_id=? AND (voter_id=? OR target_id=?)', roundId, playerId, playerId);
  }
}
