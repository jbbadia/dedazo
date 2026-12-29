import { LIMITS } from './constants.ts';

export type Validated = { ok: true; value: string } | { ok: false; error: string };

const clean = (s: unknown): string =>
  typeof s === 'string'
    ? s.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()
    : '';

/** Longitud en caracteres visibles (un emoji cuenta como uno). */
const length = (s: string): number => [...s].length;

export function validateNickname(input: unknown): Validated {
  const value = clean(input);
  if (length(value) < LIMITS.nicknameMin) return { ok: false, error: `El nombre necesita al menos ${LIMITS.nicknameMin} caracteres.` };
  if (length(value) > LIMITS.nicknameMax) return { ok: false, error: `El nombre no puede pasar de ${LIMITS.nicknameMax} caracteres.` };
  return { ok: true, value };
}

export type RocioKind = 'perra' | 'humana';

const ROCIO_SUFFIX = /\s*\((perr[oa]|human[oa])\)$/i;
// Rocío, Roci, Rocy, Rochi, Rocito, Rosío, Chío…
const ROCIO_WORD = /^(ro+c+h?i+(o+|a+|ito|ita|to|ta|tin|tina)?|ro+c+y+|ro+[sz]i+o+|chi+o+)$/;

export const isRocio = (name: string): boolean =>
  comparisonKey(name.replace(ROCIO_SUFFIX, ''))
    .split(' ')
    .some((word) => ROCIO_WORD.test(word.replace(/\d+$/, '').replace(/0/g, 'o').replace(/1/g, 'i')));

/** Añade a un nombre tipo Rocío si es la perra o una humana. */
export const rocioName = (name: string, kind: RocioKind): string => `${name.replace(ROCIO_SUFFIX, '')} (${kind})`;

/** Deja solo el final de la pregunta: "se case primero". */
export function validateQuestion(input: unknown): Validated {
  const value = clean(input)
    .replace(/^[¿\s]*qui[eé]n(es)?\s+(es|ser[ií]a)\s+m[aá]s\s+probable\s+que\b/i, '')
    .replace(/^[\s.…,:;-]+/, '')
    .replace(/[\s?.…]+$/, '');
  if (!value) return { ok: false, error: 'La pregunta está vacía.' };
  if (length(value) < LIMITS.questionMin) return { ok: false, error: 'La pregunta es demasiado corta.' };
  if (length(value) > LIMITS.questionMax) return { ok: false, error: `Máximo ${LIMITS.questionMax} caracteres.` };
  if (!/[\p{L}\p{N}]/u.test(value)) return { ok: false, error: 'Escribe algo con sentido.' };
  return { ok: true, value };
}

/** Clave de comparación: ignora mayúsculas, tildes, signos y espacios repetidos. */
export function comparisonKey(text: string): string {
  const base = text
    .normalize('NFD')
    .replace(/(?<!n)\u0303|[\u0300-\u0302\u0304-\u036f]/gi, '') // conserva la ñ
    .normalize('NFC')
    .toLowerCase();
  const stripped = base.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return stripped || base.trim(); // nombres hechos solo de emojis
}

export const normalizeAccess = (input: unknown): string =>
  clean(input).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
