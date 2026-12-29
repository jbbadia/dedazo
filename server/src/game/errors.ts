/** Error esperado cuyo mensaje se puede mostrar al jugador. */
export class GameError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const fail = (code: string, message: string): never => {
  throw new GameError(code, message);
};
