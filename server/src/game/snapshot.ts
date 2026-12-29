import { canSelfVote } from '../../../shared/constants.ts';
import type { MiniGameView, RoomState, RoundView } from '../../../shared/types.ts';
import type { Player, Repository, Room } from '../db/repository.ts';
import type { Presence } from '../realtime/presence.ts';
import { finalStats } from './rules.ts';
import type { GameService } from './service.ts';

/**
 * Construye lo que ve cada jugador. Es la frontera de privacidad: aquí se decide qué
 * sale del servidor (ni votos ajenos, ni preguntas ajenas, ni la contraseña a invitados).
 */
export function buildStates(
  repo: Repository,
  presence: Presence,
  service: GameService,
  roomId: string,
  now = Date.now(),
): Map<string, RoomState> {
  const states = new Map<string, RoomState>();
  const room = repo.roomById(roomId);
  if (!room) return states;

  const players = repo.players(roomId);
  const active = players.filter((p) => p.status === 'active');
  const activeIds = new Set(active.map((p) => p.id));
  const questions = repo.questions(roomId);
  const startBlockers = room.phase === 'lobby' ? service.startBlockers(room, players) : [];
  const final =
    room.phase === 'finished' ? finalStats(players, repo.rounds(roomId), repo.roundCount(roomId)) : null;

  const playerViews = active.map((p) => {
    const questionCount = questions.filter((q) => q.authorId === p.id).length;
    return {
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      status: p.status,
      connected: presence.isConnected(p.id),
      isHost: p.id === room.hostId,
      questionCount,
      ready: questionCount >= room.settings.minQuestions,
    };
  });

  const round = roundContext(repo, room, active, now);

  const playing = room.phase === 'voting' || room.phase === 'results';
  const powersOn = playing && room.settings.drinkMode && room.settings.powers;
  const { event } = room.fx;
  const eventView = playing && event
    ? { ...event, remainingMs: Math.max(0, event.endsAt - now), ageMs: Math.max(0, now - event.createdAt) }
    : null;

  const { bomb } = room.fx;
  const bombFor = (meId: string) =>
    playing && bomb
      ? {
          id: bomb.id,
          stage: bomb.stage,
          candidateIds: bomb.candidateIds.filter((id) => id !== meId && activeIds.has(id)),
          canVote: bomb.voterIds.includes(meId),
          voted: bomb.votes[meId] !== undefined,
          votedCount: Object.keys(bomb.votes).length,
          voterCount: bomb.voterIds.filter((id) => activeIds.has(id)).length,
          remainingMs: Math.max(0, bomb.endsAt - now),
          loserId: bomb.loserId,
          sips: bomb.sips,
          ageMs: bomb.resolvedAt ? now - bomb.resolvedAt : 0,
        }
      : null;

  const { game } = room.fx;
  const gameFor = (meId: string): MiniGameView | null => {
    if (!playing || !game) return null;
    const running = game.loserIds === null;
    // El hueso solo lo ve a quien le toca, hasta que se resuelve.
    if (game.kind === 'bone' && running && !game.playerIds.includes(meId)) return null;
    return {
      id: game.id,
      kind: game.kind,
      sips: game.sips,
      remainingMs: Math.max(0, game.endsAt - now),
      ageMs: game.resolvedAt ? now - game.resolvedAt : 0,
      loserIds: game.loserIds,
      potato: game.kind === 'potato' ? { holderId: game.holderId! } : undefined,
      duel: game.kind === 'duel'
        ? { playerIds: game.playerIds, judgeId: game.judgeId!, wins: game.wins! }
        : undefined,
      clock: game.kind === 'clock'
        ? {
            started: game.startedAt![meId] !== undefined,
            stopped: game.times![meId] !== undefined,
            stoppedCount: Object.keys(game.times!).length,
            total: game.playerIds.filter((id) => activeIds.has(id)).length,
            results: running ? null : game.playerIds.map((id) => ({ playerId: id, ms: game.times![id] ?? null })),
          }
        : undefined,
    };
  };

  for (const me of active) {
    states.set(me.id, {
      code: room.code,
      password: me.id === room.hostId ? room.password : null,
      phase: room.phase,
      paused: room.paused,
      settings: room.settings,
      meId: me.id,
      hostId: room.hostId,
      players: playerViews,
      myQuestions:
        room.phase === 'lobby'
          ? questions.filter((q) => q.authorId === me.id).map(({ id, text }) => ({ id, text }))
          : [],
      myPowers: powersOn ? repo.powers(me.id) : [],
      myShield: room.fx.shields.includes(me.id),
      myTrap: room.fx.traps.some((t) => t.playerId === me.id),
      myQuestion: room.fx.questions.includes(me.id),
      chaosLeft: playing ? room.fx.chaos : 0,
      bomb: bombFor(me.id),
      game: gameFor(me.id),
      myGifts: playing ? (room.fx.gifts[me.id] ?? 0) : 0,
      myMirror: room.fx.mirrors.includes(me.id),
      doubleRound: playing && room.fx.double,
      event: eventView,
      totalQuestions: questions.filter((q) => activeIds.has(q.authorId)).length,
      startBlockers,
      round: round && round(me),
      final,
    });
  }
  return states;
}

function roundContext(repo: Repository, room: Room, active: Player[], now: number): ((me: Player) => RoundView) | null {
  if (room.phase !== 'voting' && room.phase !== 'results') return null;
  const round = repo.roundAt(room.id, room.currentRound);
  if (!round) return null;

  const votes = repo.votes(round.id);
  const total = repo.roundCount(room.id);
  const activeIds = new Set(active.map((p) => p.id));
  const votedIds = votes.map((v) => v.voterId).filter((id) => activeIds.has(id));
  const remainingMs = room.paused ? room.remainingMs : room.deadline === null ? null : Math.max(0, room.deadline - now);

  return (me) => ({
    id: round.id,
    number: round.position,
    total,
    text: round.text,
    candidateIds: active.filter((p) => canSelfVote(room.settings, active.length) || p.id !== me.id).map((p) => p.id),
    myVote: votes.find((v) => v.voterId === me.id)?.targetId ?? null,
    votedCount: votedIds.length,
    voterCount: active.length,
    votedIds: room.settings.showWhoVoted ? votedIds : null,
    remainingMs: room.phase === 'voting' ? remainingMs : null,
    result: room.phase === 'results' ? round.result : null,
  });
}
