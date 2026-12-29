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
};

/** Tiempo para pulsar el botón de emergencia. */
export const BUTTON_MS = 8_000;

export const POWERS = {
  button: { icon: '🚨', name: 'Botón de emergencia', help: 'Salta a todos en pantalla: el último en pulsar bebe.' },
  order: { icon: '👉', name: 'La orden', help: 'Eliges a alguien y bebe. Sin discusión.' },
  shield: { icon: '🛡️', name: 'Escudo', help: 'Actívalo al votar: si sales elegido, no bebes.' },
  double: { icon: '✖️2', name: 'Ronda doble', help: 'Actívalo al votar: quien salga bebe el doble.' },
} as const;

export const QUESTION_PREFIX = '¿Quién es más probable que';
