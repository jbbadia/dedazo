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
  /** Poderes por jugador; 0 = según cuántas preguntas haya. */
  powersPerPlayer: number;
  /** Eventos sorpresa al azar (requiere modo bebida). */
  events: boolean;
  /** Solo se activa con contraseña: el administrador puede lanzar eventos y repartir poderes. */
  testMode: boolean;
}

export type PowerKind =
  | 'button' | 'order' | 'shield' | 'double' | 'trap' | 'question' | 'steal'
  | 'mirror' | 'soulmate' | 'seer' | 'gamble' | 'potato';
/** 'robbed': te lo han quitado; 'missed': robaste a quien no guardaba ninguno. */
export type PowerState = 'ready' | 'used' | 'robbed' | 'missed';

export interface PowerView {
  id: string;
  kind: PowerKind;
  state: PowerState;
}
export type RandomEventKind =
  | 'favorite' | 'chaos' | 'bomb' | 'reverse' | 'bone' | 'shuffle' | 'prize' | 'duel' | 'toast' | 'clock';
export type MiniGameKind = 'potato' | 'bone' | 'duel' | 'clock';

export interface MiniGameView {
  id: string;
  kind: MiniGameKind;
  sips: number;
  remainingMs: number;
  ageMs: number;
  /** null mientras se juega. */
  loserIds: string[] | null;
  potato?: { holderId: string };
  duel?: {
    playerIds: string[];
    judgeId: string;
    /** Asaltos ganados por cada duelista. */
    wins: Record<string, number>;
  };
  clock?: {
    started: boolean;
    stopped: boolean;
    stoppedCount: number;
    total: number;
    results: { playerId: string; ms: number | null }[] | null;
  };
}

/** Algo que acaba de pasar y ven todos: un poder activado. */
export interface PowerEvent {
  id: string;
  kind: 'button' | 'order' | 'double' | 'favorite' | 'chaos' | 'notice';
  /** Aviso ya redactado (solo 'notice'). */
  text?: string;
  /** Ilustración que acompaña al aviso (solo 'notice'). */
  art?: 'brindis' | 'reves' | 'bano' | 'premio';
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

export interface BombView {
  id: string;
  /** 1 la primera votación; 2 o más son desempates. */
  stage: number;
  candidateIds: string[];
  canVote: boolean;
  voted: boolean;
  votedCount: number;
  voterCount: number;
  remainingMs: number;
  loserId: string | null;
  sips: number;
  ageMs: number;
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
  /** Quién bebe por la votación (puede ser la persona menos votada). */
  drinkerIds?: string[];
  reversed?: boolean;
  /** Consecuencias de poderes, ya redactadas. */
  notes?: string[];
  /** Quien ha caído en una trampa. */
  trapped?: { voterId: string; trapperId: string }[];
  /** Quien debe responder a la pregunta de otra persona. */
  interrogations?: { holderId: string; voterIds: string[] }[];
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
  myPowers: PowerView[];
  /** Efectos secretos tuyos que siguen activos. */
  myShield: boolean;
  myTrap: boolean;
  myQuestion: boolean;
  /** Preguntas que quedan con el caos activo. */
  chaosLeft: number;
  bomb: BombView | null;
  game: MiniGameView | null;
  /** Tragos que puedes repartir. */
  myGifts: number;
  myMirror: boolean;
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
  'room:create': (p: { nickname: string; rocio?: 'perra' | 'humana' }, ack: (r: Ack<Session>) => void) => void;
  'room:join': (p: { code: string; password: string; nickname: string; rocio?: 'perra' | 'humana' }, ack: (r: Ack<Session>) => void) => void;
  'session:resume': (p: { token: string }, ack: (r: Ack<Session>) => void) => void;
  'room:leave': (p: {}, ack: (r: Ack) => void) => void;
  'question:add': (p: { text: string }, ack: (r: Ack) => void) => void;
  'question:update': (p: { id: string; text: string }, ack: (r: Ack) => void) => void;
  'question:delete': (p: { id: string }, ack: (r: Ack) => void) => void;
  'settings:update': (p: Partial<RoomSettings>, ack: (r: Ack) => void) => void;
  'password:regenerate': (p: {}, ack: (r: Ack) => void) => void;
  'player:kick': (p: { playerId: string }, ack: (r: Ack) => void) => void;
  'game:start': (p: {}, ack: (r: Ack) => void) => void;
  'power:use': (p: { powerId: string; targetId?: string }, ack: (r: Ack) => void) => void;
  'button:tap': (p: { eventId: string }, ack: (r: Ack) => void) => void;
  'game:act': (p: { gameId: string; value?: string }, ack: (r: Ack) => void) => void;
  'test:mode': (p: { enabled: boolean; password?: string }, ack: (r: Ack) => void) => void;
  'test:event': (p: { kind: RandomEventKind }, ack: (r: Ack) => void) => void;
  'test:power': (p: { kind: PowerKind; playerId?: string }, ack: (r: Ack) => void) => void;
  'gift:give': (p: { targetId: string }, ack: (r: Ack) => void) => void;
  'bomb:vote': (p: { bombId: string; targetId: string }, ack: (r: Ack) => void) => void;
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
