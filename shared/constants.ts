import type { RoomSettings } from './types.ts';

export const LIMITS = {
  minPlayersToStart: 2,
  nicknameMin: 2,
  nicknameMax: 16,
  questionMin: 4,
  questionMax: 140,
  questionsPerPlayerMax: 20,
  minQuestionsRange: [1, 10] as const,
  maxPlayersRange: [2, 20] as const,
  voteTimeRange: [10, 300] as const,
  sipsRange: [1, 5] as const,
  maxPowers: 5,
  codeLength: 6,
  passwordLength: 6,
};

/** Sin caracteres ambiguos (0/O, 1/I/L) para poder dictarlos en voz alta. */
export const ACCESS_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const DEFAULT_SETTINGS: RoomSettings = {
  allowSelfVote: false,
  minQuestions: 4,
  maxPlayers: 10,
  voteTimeLimit: 0,
  showWhoVoted: true,
  allowRejoin: true,
  drinkMode: true,
  sips: 1,
  powers: true,
  powersPerPlayer: 0,
  events: true,
  testMode: false,
};

/** Entre dos hay que poder votarse: si no, cada ronda sería un empate. */
export const canSelfVote = (settings: RoomSettings, players: number): boolean => settings.allowSelfVote || players <= 2;

/** Tiempo para pulsar el botón de emergencia. */
export const BUTTON_MS = 8_000;

export const POWERS = {
  button: { icon: '🚨', name: 'Botón de emergencia', help: 'Salta a todos en pantalla: el último en pulsar bebe. Entre dos, solo bebe si no pulsa a tiempo.' },
  order: { icon: '👉', name: 'La orden', help: 'Eliges a alguien y bebe. Sin discusión.' },
  shield: { icon: '🛡️', name: 'Escudo', help: 'Si sales elegido en esta ronda, no bebes.' },
  double: { icon: '✖️2', name: 'Ronda doble', help: 'Quien salga en esta ronda bebe el doble.' },
  trap: { icon: '🪤', name: 'La trampa', help: 'Colocas una trampa secreta: la siguiente persona que te vote bebe.' },
  question: { icon: '🎤', name: 'Interrogatorio', help: 'Quien te vote en esta ronda tiene que responder a la pregunta que tú digas.' },
  steal: { icon: '💰', name: 'Robo', help: 'Elige a alguien y quédate con su poder, si todavía lo guarda.' },
  mirror: { icon: '🪞', name: 'Espejo', help: 'La próxima orden de beber que te den rebota a quien te la dio.' },
  soulmate: { icon: '🤝', name: 'Alma gemela', help: 'Eliges pareja: hasta el final de la ronda, si bebe uno, beben los dos.' },
  seer: { icon: '🔮', name: 'Vidente', help: 'Apuestas quién saldrá. Si aciertas, repartes 2 tragos.' },
  gamble: { icon: '🎯', name: 'Doble o nada', help: 'Apuestas que no saldrás: si aciertas repartes 2 tragos; si fallas bebes el doble.' },
  potato: { icon: '🥔', name: 'Patata caliente', help: 'Lanzas un trago que se va pasando. Quien lo tenga a los 10 segundos, bebe.' },
} as const;

export const EVENTS = {
  favorite: '🐶 Favorita de Rocío',
  chaos: '🌪️ Caos absoluto',
  bomb: '💣 Bomba sorpresa',
  reverse: '🙃 Mundo al revés',
  bone: '🦴 El hueso',
  shuffle: '🚿 Hora del baño',
  prize: '🎁 Premio de Rocío',
  duel: '⚔️ Duelo',
  toast: '🥂 Brindis general',
  clock: '⏱️ Reloj ciego',
} as const;

export const POTATO_MS = 10_000;
export const BONE_MS = 6_000;
/** Margen para jugar el duelo en persona; si nadie lo marca, se anula. */
export const DUEL_LIMIT_MS = 180_000;
/** Al mejor de tres. */
export const DUEL_WINS = 2;
export const CLOCK_LIMIT_MS = 30_000;
export const CLOCK_TARGET_MS = 10_000;
export const GIFT_SIPS = 2;

/** Reparto automático: uno por cada 8 preguntas de la partida, entre 2 y 5. */
export const powersFor = (perPlayer: number, rounds: number): number =>
  perPlayer || Math.min(LIMITS.maxPowers, Math.max(2, Math.round(rounds / 8)));

export const BOMB_MS = 20_000;
export const CHAOS_ROUNDS = 3;

export const QUESTION_PREFIX = '¿Quién es más probable que';
