import type { Repository, Room } from '../db/repository.ts';

/** Único sitio por el que se apunta un castigo: así el alma gemela siempre se aplica. Devuelve quién bebe. */
export function punish(repo: Repository, room: Room, playerId: string, sips: number): string[] {
  const drinkers = [playerId];
  for (const [a, b] of room.fx.links) {
    const partner = a === playerId ? b : b === playerId ? a : null;
    if (partner && !drinkers.includes(partner)) drinkers.push(partner);
  }
  for (const id of drinkers) repo.addDrinks(id, sips);
  return drinkers;
}

/** Congela el tiempo de votación mientras algo ocupa la pantalla. */
export function freeze(room: Room, now: number): void {
  if (room.deadline === null) return;
  room.remainingMs = Math.max(0, room.deadline - now);
  room.deadline = null;
}

export function thaw(room: Room, now: number): void {
  if (room.phase !== 'voting' || room.paused || room.remainingMs === null) return;
  room.deadline = now + room.remainingMs;
  room.remainingMs = null;
}
