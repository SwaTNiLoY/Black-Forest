export class GameError extends Error {}
export const fail = (msg: string): never => { throw new GameError(msg); };
