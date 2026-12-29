import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/src/app.ts';
import { loadConfig, type Config } from '../server/src/config.ts';
import type { RoomState, Session } from '../shared/types.ts';

const dir = mkdtempSync(join(tmpdir(), 'dedazo-'));
after(() => rmSync(dir, { recursive: true, force: true }));

let app: ReturnType<typeof createApp>;
let config: Config;
let url: string;
let clients: Client[] = [];
let run = 0;

async function boot(overrides: Partial<Config> = {}) {
  config = { ...loadConfig({}), databaseFile: join(dir, `${++run}.db`), accessPerMinute: 500, actionsPer5s: 500, eventChance: 0, testPasswordHash: createHash('sha256').update('clave-de-prueba').digest('hex'), voteGraceMs: 5_000, ...overrides };
  await listen();
}
async function listen() {
  app = createApp(config);
  await new Promise<void>((resolve) => app.server.listen(0, resolve));
  url = `http://localhost:${(app.server.address() as AddressInfo).port}`;
}

/** Jugador simulado: emite como el navegador y recuerda el último estado recibido. */
class Client {
  socket: Socket;
  state!: RoomState;
  session!: Session;
  ended: string | null = null;

  constructor() {
    this.socket = io(url, { transports: ['websocket'], reconnection: false });
    this.socket.on('state', (s) => (this.state = s));
    this.socket.on('session:ended', (p) => (this.ended = p.reason));
    clients.push(this);
  }

  async send(event: string, payload: unknown = {}): Promise<any> {
    return this.socket.timeout(3000).emitWithAck(event, payload);
  }
  async ok(event: string, payload: unknown = {}) {
    const reply = await this.send(event, payload);
    assert.ok(reply.ok, `${event}: ${reply.error}`);
    return reply.data;
  }
  async refused(event: string, payload: unknown, code: string) {
    const reply = await this.send(event, payload);
    assert.equal(reply.ok, false, `${event} debería rechazarse (${code})`);
    assert.equal(reply.code, code, reply.error);
  }
  async until(check: (s: RoomState) => unknown, ms = 3000) {
    const end = Date.now() + ms;
    while (!(this.state && check(this.state))) {
      assert.ok(Date.now() < end, `estado no alcanzado: ${JSON.stringify(this.state?.round ?? this.state?.phase)}`);
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.state;
  }
  id() {
    return this.state.meId;
  }
}

async function room(names = ['Carlos', 'Pablo', 'Marcos']) {
  const host = new Client();
  host.session = await host.ok('room:create', { nickname: names[0] });
  await host.until((s) => s.password);
  const players = [host];
  for (const nickname of names.slice(1)) {
    const c = new Client();
    c.session = await c.ok('room:join', { code: host.state.code, password: host.state.password, nickname });
    players.push(c);
  }
  await Promise.all(players.map((p) => p.until((s) => s.players.length === names.length)));
  return players;
}

async function writeQuestions(players: Client[], each = 4) {
  for (const [i, p] of players.entries()) {
    for (let q = 0; q < each; q++) await p.ok('question:add', { text: `haga la cosa ${i}-${q}` });
  }
}

/** Reparte poderes concretos para probarlos sin depender del azar. */
const given = new Map<Client, string>();
function give(powers: [Client, string][]) {
  const db = new DatabaseSync(config.databaseFile);
  for (const [client, kind] of powers) {
    db.prepare('DELETE FROM powers WHERE player_id=?').run(client.id());
    db.prepare("INSERT INTO powers (id, player_id, kind, state) VALUES (?,?,?,'ready')").run(`${client.id()}-${kind}`, client.id(), kind);
    given.set(client, `${client.id()}-${kind}`);
  }
  db.close();
}

/** Gasta el primer poder que se le repartió con give(). */
const use = (client: Client, payload: object = {}) => client.send('power:use', { powerId: given.get(client), ...payload });
const useOk = async (client: Client, payload: object = {}) => {
  const reply = await use(client, payload);
  assert.ok(reply.ok, reply.error);
};
const useRefused = async (client: Client, payload: object, code: string) => {
  assert.equal((await use(client, payload)).code, code);
};

async function startGame(players: Client[]) {
  await players[0]!.ok('game:start');
  await Promise.all(players.map((p) => p.until((s) => s.phase === 'voting')));
}

describe('partida en tiempo real', () => {
  beforeEach(() => boot());
  afterEach(async () => {
    clients.forEach((c) => c.socket.close());
    clients = [];
    await app.close();
  });

  test('quien se llama Rocío aclara si es perra o humana', async () => {
    const host = new Client();
    await host.refused('room:create', { nickname: 'Rocío' }, 'ROCIO');
    assert.equal((await host.ok('room:create', { nickname: 'Rocío', rocio: 'humana' })).nickname, 'Rocío (humana)');
    await host.until((s) => s.password);
    const { code, password } = host.state;
    const guest = new Client();
    await guest.refused('room:join', { code, password, nickname: 'rocio', rocio: 'gata' }, 'ROCIO');
    assert.equal((await guest.ok('room:join', { code, password, nickname: 'Rocio', rocio: 'perra' })).nickname, 'Rocio (perra)');
    await host.until((s) => s.players.some((p) => p.nickname === 'Rocio (perra)'));
  });

  test('partida entre dos: se puede señalar a cualquiera de los dos', async () => {
    const players = await room(['Carlos', 'Pablo']);
    const [host, guest] = players as [Client, Client];
    await writeQuestions(players);
    await startGame(players);
    assert.equal(host.state.round!.candidateIds.length, 2);
    assert.ok(!host.state.myPowers.some((p) => p.kind === 'soulmate'));
    await host.ok('vote:cast', { roundId: host.state.round!.id, targetId: host.id() });
    await guest.ok('vote:cast', { roundId: guest.state.round!.id, targetId: host.id() });
    await guest.until((s) => s.phase === 'results');
    assert.deepEqual(guest.state.round!.result!.winnerIds, [host.id()]);
  });

  test('entre dos: botón a tiempo, duelo y bomba', async () => {
    const players = await room(['Carlos', 'Pablo']);
    const [host, guest] = players as [Client, Client];
    await writeQuestions(players);
    await startGame(players);
    give([[host, 'button']]);
    await useOk(host);
    await guest.until((s) => s.event?.kind === 'button');
    await guest.ok('button:tap', { eventId: guest.state.event!.id });
    await host.until((s) => s.event?.loserIds);
    assert.deepEqual(host.state.event!.loserIds, []);

    await host.ok('test:mode', { enabled: true, password: 'clave-de-prueba' });
    await host.ok('test:event', { kind: 'duel' });
    const { game } = await host.until((s) => s.game?.kind === 'duel');
    assert.equal(game!.duel!.judgeId, host.id());
    for (let i = 0; i < 2; i++) await host.ok('game:act', { gameId: game!.id, value: guest.id() });
    await guest.until((s) => s.game?.loserIds);
    assert.deepEqual(guest.state.game!.loserIds, [host.id()]);

    await host.ok('test:event', { kind: 'bomb' });
    await host.until((s) => s.event?.kind === 'favorite');
    assert.equal(host.state.bomb, null);
  });

  test('acceso a salas privadas', async () => {
    const [host, , ] = await room();
    const { code, password } = host!.state;
    const intruder = new Client();
    await intruder.refused('room:join', { code, password: 'ZZZZZZ', nickname: 'Eva' }, 'BAD_CREDENTIALS');
    await intruder.refused('room:join', { code: 'NOPE22', password, nickname: 'Eva' }, 'BAD_CREDENTIALS');
    await intruder.refused('room:join', { code, password, nickname: ' pablo ' }, 'NICKNAME_TAKEN');
    await intruder.refused('question:add', { text: 'cuele algo' }, 'SESSION_INVALID');
    await intruder.refused('session:resume', { token: 'inventado' }, 'SESSION_INVALID');

    await host!.ok('settings:update', { maxPlayers: 3 });
    await intruder.refused('room:join', { code, password, nickname: 'Eva' }, 'ROOM_FULL');
  });

  test('solo se conectan la propia web y las autorizadas', async () => {
    await app.close();
    await boot({ allowedOrigins: ['https://ejemplo.github.io'] });
    const connects = (origin: string) =>
      new Promise<boolean>((resolve) => {
        const socket = io(url, { transports: ['websocket'], reconnection: false, extraHeaders: { origin } });
        socket.on('connect', () => (socket.close(), resolve(true)));
        socket.on('connect_error', () => (socket.close(), resolve(false)));
      });
    assert.equal(await connects('https://ejemplo.github.io'), true);
    assert.equal(await connects('https://otra-web.example'), false);
  });

  test('solo el administrador controla y los datos ajenos no se filtran', async () => {
    const [host, guest] = await room();
    assert.equal(guest!.state.password, null);
    await guest!.refused('game:start', {}, 'FORBIDDEN');
    await guest!.refused('settings:update', { allowSelfVote: true }, 'FORBIDDEN');
    await guest!.refused('player:kick', { playerId: host!.id() }, 'FORBIDDEN');
    await host!.ok('question:add', { text: 'guarde un secreto' });
    await guest!.until((s) => s.totalQuestions === 1);
    assert.deepEqual(guest!.state.myQuestions, []);
  });

  test('preguntas: mínimo, duplicados, edición y propiedad', async () => {
    const [host, guest, third] = await room();
    await host!.ok('question:add', { text: '¿Quién es más probable que se case primero?' });
    await guest!.refused('question:add', { text: 'SE CASE, primero' }, 'DUPLICATE');
    await guest!.refused('question:add', { text: '   ' }, 'INVALID_QUESTION');
    const mine = (await host!.until((s) => s.myQuestions.length === 1)).myQuestions[0]!;
    await guest!.refused('question:delete', { id: mine.id }, 'NOT_FOUND');
    await host!.ok('question:update', { id: mine.id, text: 'acabe detenido' });
    await guest!.ok('question:add', { text: 'se case primero' });
    await host!.ok('question:delete', { id: mine.id });
    await host!.refused('game:start', {}, 'NOT_READY');

    await writeQuestions([host!, guest!, third!]);
    await host!.until((s) => s.startBlockers.length === 0);
  });

  test('partida completa: votos secretos, cierre automático, sin repeticiones y resumen', async () => {
    const players = await room();
    const [host, pablo, marcos] = players as [Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    await pablo.refused('question:add', { text: 'llegue tarde' }, 'GAME_STARTED');

    const late = new Client();
    await late.refused('room:join', { code: host.state.code, password: host.state.password, nickname: 'Tarde' }, 'GAME_STARTED');

    const seen = new Set<string>();
    for (let n = 1; n <= 12; n++) {
      await Promise.all(players.map((p) => p.until((s) => s.phase === 'voting' && s.round?.number === n)));
      const round = host.state.round!;
      seen.add(round.text);

      await host.refused('vote:cast', { roundId: round.id, targetId: host.id() }, 'SELF_VOTE');
      await host.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });
      await host.refused('vote:cast', { roundId: round.id, targetId: marcos.id() }, 'ALREADY_VOTED');
      await marcos.until((s) => s.round?.votedCount === 1);
      assert.equal(marcos.state.round!.myVote, null);
      assert.equal(marcos.state.round!.result, null);
      assert.deepEqual(marcos.state.round!.votedIds, [host.id()]);
      await host.refused('round:next', { roundId: round.id }, 'INVALID');

      await Promise.all([
        pablo.ok('vote:cast', { roundId: round.id, targetId: marcos.id() }),
        marcos.ok('vote:cast', { roundId: round.id, targetId: pablo.id() }),
      ]);
      const state = await marcos.until((s) => s.phase === 'results');
      assert.deepEqual(state.round!.result!.winnerIds, [pablo.id()]);
      assert.equal(state.round!.result!.ranking[0]!.percent, 66.7);

      await marcos.refused('vote:cast', { roundId: round.id, targetId: pablo.id() }, 'ROUND_CLOSED');
      await marcos.refused('round:next', { roundId: round.id }, 'FORBIDDEN');
      await host.ok('round:next', { roundId: round.id });
      if (n < 12) await host.refused('round:next', { roundId: round.id }, 'STALE_ROUND');
    }

    assert.equal(seen.size, 12);
    const final = (await pablo.until((s) => s.phase === 'finished')).final!;
    assert.equal(final.roundsPlayed, 12);
    assert.equal(final.totalVotes, 36);
    assert.deepEqual(final.topPlayerIds, [pablo.id()]);

    await host.ok('game:lobby');
    await pablo.until((s) => s.phase === 'lobby' && s.totalQuestions === 0);
  });

  test('pausa, cierre manual y final anticipado', async () => {
    const players = await room();
    const [host, pablo] = players as [Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    const round = host.state.round!;

    await host.ok('game:pause');
    await pablo.until((s) => s.paused);
    await pablo.refused('vote:cast', { roundId: round.id, targetId: host.id() }, 'PAUSED');
    await host.ok('game:resume');
    await pablo.refused('round:close', { roundId: round.id }, 'FORBIDDEN');
    await pablo.ok('vote:cast', { roundId: round.id, targetId: host.id() });
    await host.ok('round:close', { roundId: round.id });
    await pablo.until((s) => s.phase === 'results');
    await host.ok('game:end');
    const final = (await pablo.until((s) => s.phase === 'finished')).final!;
    assert.equal(final.roundsPlayed, 1);
    assert.equal(final.roundsPlanned, 12);
  });

  test('expulsar durante la votación devuelve los votos afectados', async () => {
    const players = await room(['Carlos', 'Pablo', 'Marcos', 'Lucía']);
    const [host, pablo, marcos, lucia] = players as [Client, Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    const round = host.state.round!;
    await host.ok('vote:cast', { roundId: round.id, targetId: lucia.id() });
    await host.ok('player:kick', { playerId: lucia.id() });
    await host.until((s) => s.players.length === 3 && s.round!.myVote === null);
    assert.ok(lucia.ended);
    await lucia.refused('vote:cast', { roundId: round.id, targetId: host.id() }, 'SESSION_INVALID');
    const again = new Client();
    await again.refused('session:resume', { token: lucia.session.token }, 'SESSION_INVALID');

    await host.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });
    await pablo.ok('vote:cast', { roundId: round.id, targetId: host.id() });
    await marcos.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });
    await host.until((s) => s.phase === 'results');
  });

  test('desconexión, reconexión y relevo del administrador', async () => {
    const players = await room();
    const [host, pablo, marcos] = players as [Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    const round = host.state.round!;
    await marcos.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });

    marcos.socket.close();
    await host.until((s) => s.players.some((p) => p.nickname === 'Marcos' && !p.connected));
    const back = new Client();
    await back.ok('session:resume', { token: marcos.session.token });
    await back.until((s) => s.round?.myVote === pablo.id());
    await back.refused('vote:cast', { roundId: round.id, targetId: host.id() }, 'ALREADY_VOTED');

    await host.ok('room:leave');
    await pablo.until((s) => s.hostId === pablo.id() && s.password !== null);
  });

  test('tiempo límite', async () => {
    const players = await room();
    const [host] = players as [Client];
    await writeQuestions(players, 4);
    await host.ok('settings:update', { voteTimeLimit: 10 });
    await startGame(players);
    assert.ok(host.state.round!.remainingMs! > 9000);
    const state = await host.until((s) => s.phase === 'results', 12_000);
    assert.deepEqual(state.round!.result!.winnerIds, []);
  });

  test('ajustes: voto propio, votantes ocultos y sin reingreso', async () => {
    const players = await room();
    const [host, pablo, marcos] = players as [Client, Client, Client];
    await host.ok('settings:update', { allowSelfVote: true, showWhoVoted: false, allowRejoin: false, minQuestions: 1 });
    await host.refused('settings:update', { minQuestions: 99 }, 'INVALID');
    await host.refused('settings:update', { sips: 50 }, 'INVALID');
    assert.equal(host.state.settings.drinkMode, true);
    await host.ok('settings:update', { sips: 3 });
    await pablo.until((s) => s.settings.sips === 3);
    await writeQuestions(players, 1);
    await startGame(players);
    const round = host.state.round!;
    await host.ok('vote:cast', { roundId: round.id, targetId: host.id() });
    await pablo.until((s) => s.round?.votedCount === 1);
    assert.equal(pablo.state.round!.votedIds, null);

    await marcos.ok('room:leave');
    const again = new Client();
    await again.refused('session:resume', { token: marcos.session.token }, 'SESSION_INVALID');
    await again.refused('room:join', { code: host.state.code, password: host.state.password, nickname: 'Marcos' }, 'NICKNAME_TAKEN');
  });

  test('poderes: un uso, secretos, y los tragos los cuenta el servidor', async () => {
    const players = await room(['Carlos', 'Pablo', 'Marcos', 'Lucía']);
    await writeQuestions(players);
    await startGame(players);
    const [shield, double, order, button] = players as [Client, Client, Client, Client];
    give([[shield, 'shield'], [double, 'double'], [order, 'order'], [button, 'button']]);
    const others = (me: Client) => players.filter((p) => p !== me);

    await useOk(shield);
    await useRefused(shield, {}, 'POWER_USED');
    await useOk(double);
    await order.until((s) => s.doubleRound && s.event?.kind === 'double');
    assert.equal(order.state.myShield, false, 'el escudo es secreto');

    await useRefused(order, { targetId: order.id() }, 'INVALID_TARGET');
    await useOk(order, { targetId: shield.id() });
    await button.until((s) => s.event?.kind === 'order' && s.event.blocked);

    await useOk(button);
    const clickers = others(button);
    const eventId = (await clickers[0]!.until((s) => s.event?.kind === 'button')).event!.id;
    await button.refused('vote:cast', { roundId: 'x', targetId: 'y' }, 'STALE_ROUND');
    for (const p of clickers) await p.ok('button:tap', { eventId });
    const loser = clickers.at(-1)!;
    await button.until((s) => s.event?.loserIds?.[0] === loser.id());
    await clickers[0]!.refused('button:tap', { eventId }, 'TOO_LATE');

    // Todos señalan a quien lleva escudo: no bebe aunque salga.
    const round = shield.state.round!;
    for (const p of others(shield)) await p.ok('vote:cast', { roundId: round.id, targetId: shield.id() });
    await shield.ok('vote:cast', { roundId: round.id, targetId: order.id() });
    const results = await shield.until((s) => s.phase === 'results');
    assert.deepEqual(results.round!.result!.shieldedIds, [shield.id()]);
    assert.equal(results.round!.result!.sips, 2);

    await players[0]!.ok('game:end');
    const final = (await shield.until((s) => s.phase === 'finished')).final!;
    const drinks = Object.fromEntries(final.standings.map((s) => [s.playerId, s.drinks]));
    assert.equal(drinks[shield.id()], shield === loser ? 1 : 0);
    assert.equal(drinks[loser.id()], 1);
  });

  test('botón de emergencia: quien no pulsa a tiempo bebe', async () => {
    const players = await room(['Carlos', 'Pablo', 'Marcos', 'Lucía']);
    await writeQuestions(players);
    await startGame(players);
    const button = players[1]!;
    give([[button, 'button']]);
    await useOk(button);
    const state = await button.until((s) => s.event?.loserIds, 11_000);
    assert.equal(state.event!.loserIds!.length, 3);
  });

  test('trampa, interrogatorio y robo; los poderes van antes de votar', async () => {
    const players = await room(['Carlos', 'Pablo', 'Marcos', 'Lucía']);
    const [trap, ask, thief, late] = players as [Client, Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    give([[trap, 'trap'], [ask, 'question'], [thief, 'steal'], [late, 'order']]);
    const round = trap.state.round!;

    await useOk(trap);
    await useOk(ask);
    await late.ok('vote:cast', { roundId: round.id, targetId: ask.id() });
    await useRefused(late, { targetId: trap.id() }, 'WRONG_MOMENT');
    await useOk(thief, { targetId: late.id() });
    await thief.until((s) => s.myPowers.some((p) => p.kind === 'order' && p.state === 'ready'));
    await late.until((s) => s.myPowers.length === 1 && s.myPowers[0]!.state === 'robbed');

    await thief.ok('vote:cast', { roundId: round.id, targetId: trap.id() });
    await ask.ok('vote:cast', { roundId: round.id, targetId: trap.id() });
    await trap.ok('vote:cast', { roundId: round.id, targetId: ask.id() });
    const result = (await trap.until((s) => s.phase === 'results')).round!.result!;
    assert.deepEqual(result.trapped, [{ voterId: thief.id(), trapperId: trap.id() }]);
    assert.deepEqual(result.interrogations, [{ holderId: ask.id(), voterIds: [late.id(), trap.id()] }]);
    await useRefused(ask, {}, 'POWER_USED');
    await useRefused(thief, { targetId: ask.id() }, 'POWER_USED');
  });

  test('reparto: según las preguntas, sin repetir en la misma mano, o fijado a mano', async () => {
    const players = await room();
    const [host] = players as [Client];
    await writeQuestions(players, 4);
    await startGame(players);
    for (const p of players) {
      const { myPowers } = await p.until((s) => s.myPowers.length);
      assert.equal(myPowers.length, 2);
      assert.equal(new Set(myPowers.map((x) => x.kind)).size, 2);
    }
    await host.ok('game:end');
    await host.ok('game:lobby');
    await host.ok('settings:update', { powersPerPlayer: 4 });
    await host.refused('settings:update', { powersPerPlayer: 9 }, 'INVALID');
    await writeQuestions(players, 4);
    await startGame(players);
    await host.until((s) => s.myPowers.length === 4);
  });

  test('la partida sobrevive a un reinicio del servidor', async () => {
    const players = await room();
    const [host, pablo] = players as [Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    const round = host.state.round!;
    await host.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });

    clients.forEach((c) => c.socket.close());
    await app.close();
    await listen();

    const back = new Client();
    await back.ok('session:resume', { token: host.session.token });
    const state = await back.until((s) => s.phase === 'voting');
    assert.equal(state.round!.id, round.id);
    assert.equal(state.round!.myVote, pablo.id());
  });
});

describe('eventos sorpresa', () => {
  afterEach(async () => {
    clients.forEach((c) => c.socket.close());
    clients = [];
    await app.close();
  });

  /** Juega la primera ronda (sin sorpresas) y abre la segunda, donde salta el evento. */
  async function secondRound(forceEvent: string) {
    await boot({ eventChance: 1, forceEvent, eventDelayMs: [0, 1] });
    const players = await room();
    await writeQuestions(players);
    await startGame(players);
    const [host] = players as [Client];
    const round = host.state.round!;
    assert.equal(host.state.event, null);
    await host.ok('round:close', { roundId: round.id });
    await host.ok('round:next', { roundId: round.id });
    return players as [Client, Client, Client];
  }

  test('favorita de Rocío y caos', async () => {
    const [host] = await secondRound('favorite');
    const state = await host.until((s) => s.event?.kind === 'favorite');
    assert.ok(state.players.some((p) => p.id === state.event!.targetId));
    clients.forEach((c) => c.socket.close());
    clients = [];
    await app.close();

    const players = await secondRound('chaos');
    await players[0].until((s) => s.chaosLeft === 3);
    const round = players[0].state.round!;
    for (const p of players) await p.ok('vote:cast', { roundId: round.id, targetId: (p === players[1] ? players[0] : players[1]).id() });
    const done = await players[0].until((s) => s.phase === 'results' && s.chaosLeft === 2);
    assert.equal(done.round!.result!.sips, 2);
  });

  test('bomba: congela la ronda, es anónima y desempata hasta que queda uno', async () => {
    const [a, b, c] = await secondRound('bomb');
    const first = (await a.until((s) => s.bomb)).bomb!;
    await a.refused('vote:cast', { roundId: a.state.round!.id, targetId: b.id() }, 'BUSY');
    await a.refused('bomb:vote', { bombId: first.id, targetId: a.id() }, 'INVALID_TARGET');
    await a.ok('bomb:vote', { bombId: first.id, targetId: b.id() });
    await a.refused('bomb:vote', { bombId: first.id, targetId: c.id() }, 'ALREADY_VOTED');
    await b.ok('bomb:vote', { bombId: first.id, targetId: c.id() });
    await c.ok('bomb:vote', { bombId: first.id, targetId: a.id() });

    await a.until((s) => s.bomb?.stage === 2);
    await a.ok('bomb:vote', { bombId: first.id, targetId: b.id() });
    await b.ok('bomb:vote', { bombId: first.id, targetId: a.id() });
    await c.ok('bomb:vote', { bombId: first.id, targetId: b.id() });
    const state = await c.until((s) => s.bomb?.loserId);
    assert.equal(state.bomb!.loserId, b.id());
    await c.ok('vote:cast', { roundId: state.round!.id, targetId: a.id() });
  });
});

describe('ideas aprobadas', () => {
  afterEach(async () => {
    clients.forEach((c) => c.socket.close());
    clients = [];
    await app.close();
  });

  async function table(overrides: Partial<Config> = {}) {
    await boot(overrides);
    const players = await room(['Carlos', 'Pablo', 'Marcos', 'Lucía']);
    await writeQuestions(players);
    await startGame(players);
    return players as [Client, Client, Client, Client];
  }
  const voteAll = async (players: Client[], target: (voter: Client) => Client) => {
    const roundId = players[0]!.state.round!.id;
    for (const p of players) await p.ok('vote:cast', { roundId, targetId: target(p).id() });
  };
  const drinks = async (players: Client[]) => {
    await players[0]!.ok('game:end');
    const final = (await players[0]!.until((s) => s.phase === 'finished')).final!;
    return players.map((p) => final.standings.find((s) => s.playerId === p.id())!.drinks);
  };

  test('modo test: solo el administrador y con contraseña', async () => {
    const players = await table();
    const [host, guest] = players;
    await host.refused('test:event', { kind: 'toast' }, 'FORBIDDEN');
    await guest.refused('test:mode', { enabled: true, password: 'clave-de-prueba' }, 'FORBIDDEN');
    await host.refused('test:mode', { enabled: true, password: 'no-es' }, 'BAD_PASSWORD');
    await host.refused('settings:update', { testMode: true }, 'GAME_STARTED');
    await host.ok('test:mode', { enabled: true, password: 'clave-de-prueba' });
    await guest.until((s) => s.settings.testMode);
    await guest.refused('test:power', { kind: 'shield' }, 'FORBIDDEN');
    await host.ok('test:power', { kind: 'shield' });
    for (const p of players) await p.until((s) => s.myPowers.length === 3);
    await host.ok('test:power', { kind: 'order', playerId: guest.id() });
    await guest.until((s) => s.myPowers.length === 4);
    await host.ok('test:event', { kind: 'chaos' });
    await guest.until((s) => s.chaosLeft === 3);
    await host.refused('test:event', { kind: 'nada' }, 'INVALID');
    await host.ok('room:leave');
    await guest.until((s) => s.hostId === guest.id() && !s.settings.testMode);
  });

  test('espejo y alma gemela', async () => {
    const players = await table();
    const [a, b, c, d] = players;
    give([[a, 'mirror']]);
    await useOk(a);
    give([[b, 'order'], [c, 'soulmate']]);
    await useOk(c, { targetId: d.id() });
    await useOk(b, { targetId: a.id() });
    await d.until((s) => s.event?.text?.includes('espejo'));
    give([[d, 'order']]);
    await useOk(d, { targetId: c.id() });
    assert.deepEqual(await drinks(players), [0, 1, 1, 1]);
  });

  test('vidente, doble o nada y reparto de tragos', async () => {
    const players = await table();
    const [a, b, c, d] = players;
    give([[a, 'seer'], [b, 'gamble'], [c, 'gamble']]);
    await useOk(a, { targetId: c.id() });
    await useOk(b);
    await useOk(c);
    await voteAll(players, (voter) => (voter === c ? a : c));
    const state = await a.until((s) => s.phase === 'results' && s.myGifts === 2);
    assert.equal(state.round!.result!.notes!.length, 3);
    await b.until((s) => s.myGifts === 2);
    await a.ok('gift:give', { targetId: d.id() });
    await a.ok('gift:give', { targetId: d.id() });
    await a.refused('gift:give', { targetId: d.id() }, 'NO_POWER');
    assert.deepEqual(await drinks(players), [0, 0, 2, 2]);
  });

  test('patata caliente: se pasa y bebe quien la tiene al final', async () => {
    const players = await table();
    const [a, b, c] = players;
    give([[a, 'potato']]);
    await useOk(a, { targetId: b.id() });
    const game = (await c.until((s) => s.game)).game!;
    await c.refused('game:act', { gameId: game.id, value: a.id() }, 'FORBIDDEN');
    await c.refused('vote:cast', { roundId: c.state.round!.id, targetId: a.id() }, 'BUSY');
    await b.ok('game:act', { gameId: game.id, value: c.id() });
    const done = await a.until((s) => s.game?.loserIds, 12_000);
    assert.deepEqual(done.game!.loserIds, [c.id()]);
  });

  /** Fuerza un evento en la segunda ronda. */
  async function event(forceEvent: string) {
    const players = await table({ eventChance: 1, forceEvent, eventDelayMs: [0, 1] });
    const [host] = players;
    const round = host.state.round!;
    await host.ok('round:close', { roundId: round.id });
    await host.ok('round:next', { roundId: round.id });
    await host.until((s) => s.round?.number === 2);
    return players;
  }

  test('mundo al revés', async () => {
    const players = await event('reverse');
    const [a, b] = players;
    await a.until((s) => s.event?.kind === 'notice');
    await voteAll(players, (voter) => (voter === a ? b : a));
    const result = (await a.until((s) => s.phase === 'results')).round!.result!;
    assert.equal(result.reversed, true);
    assert.equal(result.drinkerIds!.length, 2);
    assert.ok(!result.drinkerIds!.includes(a.id()));
  });

  test('brindis, premio y barajar poderes', async () => {
    let players = await event('toast');
    await players[0].until((s) => s.event?.kind === 'notice');
    assert.deepEqual(await drinks(players), [1, 1, 1, 1]);
  });

  test('premio de Rocío', async () => {
    const players = await event('prize');
    await players[0].until((s) => s.event?.text?.includes('Premio'));
  });

  test('hora del baño conserva cuántos poderes tiene cada uno', async () => {
    const players = await event('shuffle');
    await players[0].until((s) => s.event?.text?.includes('baño'));
    for (const p of players) await p.until((s) => s.myPowers.length === 2);
  });

  test('el hueso solo lo ve quien lo tiene', async () => {
    const players = await event('bone');
    await new Promise((r) => setTimeout(r, 900));
    const holders = players.filter((p) => p.state.game);
    assert.equal(holders.length, 1);
    await holders[0]!.ok('game:act', { gameId: holders[0]!.state.game!.id });
    await players[0].until((s) => s.game?.loserIds?.length === 0);
  });

  test('duelo: se eligen dos y un juez marca al mejor de tres', async () => {
    const players = await event('duel');
    const first = (await players[0].until((s) => s.game)).game!;
    const { playerIds, judgeId } = first.duel!;
    assert.equal(playerIds.length, 2);
    assert.ok(!playerIds.includes(judgeId));
    const judge = players.find((p) => p.id() === judgeId)!;
    const [one, two] = playerIds as [string, string];
    const duelist = players.find((p) => p.id() === one && p !== players[0]) ?? players.find((p) => p.id() === two && p !== players[0])!;
    await duelist.refused('game:act', { gameId: first.id, value: one }, 'FORBIDDEN');
    await judge.ok('game:act', { gameId: first.id, value: one });
    await judge.ok('game:act', { gameId: first.id, value: two });
    await players[0].until((s) => s.game?.duel?.wins[two] === 1 && s.game.loserIds === null);
    await judge.ok('game:act', { gameId: first.id, value: one });
    await players[0].until((s) => s.game?.loserIds?.[0] === two);
  });

  test('reloj ciego: bebe quien más se aleja', async () => {
    const players = await event('clock');
    const game = (await players[0].until((s) => s.game)).game!;
    for (const p of players) await p.ok('game:act', { gameId: game.id });
    await new Promise((r) => setTimeout(r, 400));
    // El primero para enseguida: es el que más lejos queda de los 10 s.
    for (const p of players) {
      await p.ok('game:act', { gameId: game.id });
      await new Promise((r) => setTimeout(r, 150));
    }
    const done = await players[0].until((s) => s.game?.loserIds);
    assert.deepEqual(done.game!.loserIds, [players[0].id()]);
  });
});

describe('ausencias', () => {
  afterEach(async () => {
    clients.forEach((c) => c.socket.close());
    clients = [];
    await app.close();
  });

  test('la votación no se bloquea por quien se ha ido, ni la sala sin administrador', async () => {
    await boot({ voteGraceMs: 300, hostTransferMs: 600 });
    const players = await room();
    const [host, pablo, marcos] = players as [Client, Client, Client];
    await writeQuestions(players);
    await startGame(players);
    const round = host.state.round!;
    await pablo.ok('vote:cast', { roundId: round.id, targetId: marcos.id() });
    await marcos.ok('vote:cast', { roundId: round.id, targetId: pablo.id() });
    const hostId = host.id();
    host.socket.close();
    await pablo.until((s) => s.phase === 'results');
    await pablo.until((s) => s.hostId !== hostId);
  });
});
