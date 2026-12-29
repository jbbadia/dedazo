import type { RoomSettings } from './types.ts';

export const LIMITS = {
  minPlayersToStart: 3,
  nicknameMin: 2,
  nicknameMax: 16,
  questionMin: 4,
  questionMax: 140,
  questionsPerPlayerMax: 20,
  minQuestionsRange: [1, 10] as const,
  maxPlayersRange: [3, 20] as const,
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
};

/** Tiempo para pulsar el botón de emergencia. */
export const BUTTON_MS = 8_000;

export const POWERS = {
  button: { icon: '🚨', name: 'Botón de emergencia', help: 'Salta a todos en pantalla: el último en pulsar bebe.' },
  order: { icon: '👉', name: 'La orden', help: 'Eliges a alguien y bebe. Sin discusión.' },
  shield: { icon: '🛡️', name: 'Escudo', help: 'Si sales elegido en esta ronda, no bebes.' },
  double: { icon: '✖️2', name: 'Ronda doble', help: 'Quien salga en esta ronda bebe el doble.' },
  trap: { icon: '🪤', name: 'La trampa', help: 'Colocas una trampa secreta: la siguiente persona que te vote bebe.' },
  question: { icon: '🎤', name: 'Interrogatorio', help: 'Quien te vote en esta ronda tiene que responder a la pregunta que tú digas.' },
  steal: { icon: '💰', name: 'Robo', help: 'Elige a alguien y quédate con su poder, si todavía lo guarda.' },
} as const;

/** Reparto automático: uno por cada 8 preguntas de la partida, entre 2 y 5. */
export const powersFor = (perPlayer: number, rounds: number): number =>
  perPlayer || Math.min(LIMITS.maxPowers, Math.max(2, Math.round(rounds / 8)));

export const BOMB_MS = 20_000;
export const CHAOS_ROUNDS = 3;

export const QUESTION_PREFIX = '¿Quién es más probable que';
