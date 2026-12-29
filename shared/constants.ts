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
};

export const QUESTION_PREFIX = '¿Quién es más probable que';
