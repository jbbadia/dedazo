import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ACCESS_ALPHABET } from '../../../shared/constants.ts';

export const randomAccessKey = (length: number): string =>
  Array.from({ length }, () => ACCESS_ALPHABET[randomInt(ACCESS_ALPHABET.length)]).join('');

export const newToken = (): string => randomBytes(32).toString('base64url');

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export const safeEqual = (a: string, b: string): boolean =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
