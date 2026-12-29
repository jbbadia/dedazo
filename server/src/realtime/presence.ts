/** Quién está conectado ahora mismo (vive en memoria, no se persiste). */
export class Presence {
  private readonly counts = new Map<string, number>();
  private readonly lostAt = new Map<string, number>();
  private readonly bootedAt: number;

  constructor(now = Date.now()) {
    this.bootedAt = now;
  }

  connect(playerId: string): void {
    this.counts.set(playerId, (this.counts.get(playerId) ?? 0) + 1);
    this.lostAt.delete(playerId);
  }

  disconnect(playerId: string, now = Date.now()): void {
    const left = (this.counts.get(playerId) ?? 1) - 1;
    if (left > 0) {
      this.counts.set(playerId, left);
    } else {
      this.counts.delete(playerId);
      this.lostAt.set(playerId, now);
    }
  }

  isConnected(playerId: string): boolean {
    return this.counts.has(playerId);
  }

  /** Milisegundos sin conexión; 0 si está conectado. */
  offlineFor(playerId: string, now = Date.now()): number {
    return this.isConnected(playerId) ? 0 : now - (this.lostAt.get(playerId) ?? this.bootedAt);
  }

  connectedIds(): string[] {
    return [...this.counts.keys()];
  }
}
