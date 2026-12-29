export type Phase = 'lobby' | 'voting' | 'results' | 'finished';
export type PlayerStatus = 'active' | 'left' | 'kicked';

export interface RoomSettings {
  allowSelfVote: boolean;
  minQuestions: number;
  maxPlayers: number;
  /** Segundos; 0 = sin límite. */
  voteTimeLimit: number;
  showWhoVoted: boolean;
  allowRejoin: boolean;
  /** Quien sale elegido en una ronda bebe. */
  drinkMode: boolean;
  sips: number;
  /** Poder secreto de un uso para cada jugador (requiere modo bebida). */
  powers: boolean;
}

export type PowerKind = 'button' | 'order' | 'shield' | 'double';

/** Algo que acaba de pasar y ven todos: un poder activado. */
export interface PowerEvent {
  id: string;
  kind: 'button' | 'order' | 'double';
  actorId: string;
  targetId: string | null;
  /** La orden rebotó en un escudo. */
  blocked: boolean;
  sips: number;
  /** Solo botón: quién tiene que pulsar, quién ha pulsado y quién pierde (null mientras dura). */
  participantIds: string[];
  tappedIds: string[];
  loserIds: string[] | null;
  endsAt: number;
  createdAt: number;
}

export interface PowerEventView extends PowerEvent {
  remainingMs: number;
  ageMs: number;
}

export interface PlayerView {
  id: string;
  nickname: string;
  avatar: number;
  status: PlayerStatus;
  connected: boolean;
  isHost: boolean;
  questionCount: number;
  ready: boolean;
}

export interface OwnQuestion {
  id: string;
  text: string;
}

export interface RankingEntry {
  playerId: string;
  nickname: string;
  avatar: number;
  votes: number;
  percent: number;
}

export interface RoundResult {
  totalVotes: number;
  winnerIds: string[];
  ranking: RankingEntry[];
  /** Tragos para cada elegido (0 sin modo bebida). */
  sips?: number;
  shieldedIds?: string[];
}

export interface RoundView {
  id: string;
  number: number;
  total: number;
  text: string;
  candidateIds: string[];
  myVote: string | null;
  votedCount: number;
  voterCount: number;
  /** null cuando la sala oculta quién ha votado. */
  votedIds: string[] | null;
  /** Milisegundos restantes en el momento del envío; null sin límite. */
  remainingMs: number | null;
  result: RoundResult | null;
}

export interface Standing {
  playerId: string;
  nickname: string;
  avatar: number;
  status: PlayerStatus;
  votes: number;
  roundsWon: number;
  drinks: number;
}

export interface RoundSummary {
  number: number;
  text: string;
  winners: string[];
  topVotes: number;
  totalVotes: number;
  percent: number;
}

export interface FinalStats {
  roundsPlayed: number;
  roundsPlanned: number;
  totalVotes: number;
  tiedRounds: number;
  /** Media del porcentaje que se lleva la opción ganadora en cada ronda. */
  averageConsensus: number;
  /** Jugadores que más rondas han ganado. */
  topPlayerIds: string[];
  standings: Standing[];
  mostVoted: RoundSummary | null;
  history: RoundSummary[];
}

export interface RoomState {
  code: string;
  /** Solo se envía al administrador. */
  password: string | null;
  phase: Phase;
  paused: boolean;
  settings: RoomSettings;
  meId: string;
  hostId: string;
  players: PlayerView[];
  myQuestions: OwnQuestion[];
  myPower: { kind: PowerKind; used: boolean } | null;
  /** Escudo activo en esta ronda (solo lo sabe su dueño). */
  myShield: boolean;
  doubleRound: boolean;
  event: PowerEventView | null;
  totalQuestions: number;
  startBlockers: string[];
  round: RoundView | null;
  final: FinalStats | null;
}

export interface Session {
  token: string;
  code: string;
  nickname: string;
}

export type Ack<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string };

export interface ClientToServerEvents {
  'room:create': (p: { nickname: string }, ack: (r: Ack<Session>) => void) => void;
  'room:join': (p: { code: string; password: string; nickname: string }, ack: (r: Ack<Session>) => void) => void;
  'session:resume': (p: { token: string }, ack: (r: Ack<Session>) => void) => void;
  'room:leave': (p: {}, ack: (r: Ack) => void) => void;
  'question:add': (p: { text: string }, ack: (r: Ack) => void) => void;
  'question:update': (p: { id: string; text: string }, ack: (r: Ack) => void) => void;
  'question:delete': (p: { id: string }, ack: (r: Ack) => void) => void;
  'settings:update': (p: Partial<RoomSettings>, ack: (r: Ack) => void) => void;
  'password:regenerate': (p: {}, ack: (r: Ack) => void) => void;
  'player:kick': (p: { playerId: string }, ack: (r: Ack) => void) => void;
  'game:start': (p: {}, ack: (r: Ack) => void) => void;
  'power:use': (p: { targetId?: string }, ack: (r: Ack) => void) => void;
  'button:tap': (p: { eventId: string }, ack: (r: Ack) => void) => void;
  'vote:cast': (p: { roundId: string; targetId: string }, ack: (r: Ack) => void) => void;
  'round:close': (p: { roundId: string }, ack: (r: Ack) => void) => void;
  'round:next': (p: { roundId: string }, ack: (r: Ack) => void) => void;
  'game:pause': (p: {}, ack: (r: Ack) => void) => void;
  'game:resume': (p: {}, ack: (r: Ack) => void) => void;
  'game:end': (p: {}, ack: (r: Ack) => void) => void;
  'game:lobby': (p: {}, ack: (r: Ack) => void) => void;
}

export interface ServerToClientEvents {
  state: (s: RoomState) => void;
  'session:ended': (p: { reason: string }) => void;
}
