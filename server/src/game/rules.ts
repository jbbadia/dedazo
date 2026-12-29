/** Reglas puras del juego: sin base de datos ni red, fáciles de probar. */
import { randomInt } from 'node:crypto';
import type { FinalStats, PlayerStatus, RankingEntry, RoundResult, RoundSummary, Standing } from '../../../shared/types.ts';

export function shuffle<T>(items: readonly T[], random: (maxExclusive: number) => number = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

interface Candidate {
  id: string;
  nickname: string;
  avatar: number;
}

const percentOf = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : 0);

export function tally(candidates: Candidate[], targetIds: string[]): RoundResult {
  const counts = new Map<string, number>(candidates.map((c) => [c.id, 0]));
  let total = 0;
  for (const id of targetIds) {
    const current = counts.get(id);
    if (current === undefined) continue;
    counts.set(id, current + 1);
    total += 1;
  }
  const ranking: RankingEntry[] = candidates
    .map((c) => ({
      playerId: c.id,
      nickname: c.nickname,
      avatar: c.avatar,
      votes: counts.get(c.id)!,
      percent: percentOf(counts.get(c.id)!, total),
    }))
    .sort((a, b) => b.votes - a.votes || a.nickname.localeCompare(b.nickname, 'es'));
  const top = ranking[0]?.votes ?? 0;
  const winnerIds = top > 0 ? ranking.filter((r) => r.votes === top).map((r) => r.playerId) : [];
  return { totalVotes: total, winnerIds, ranking };
}

export function finalStats(
  players: (Candidate & { status: PlayerStatus; drinks?: number })[],
  rounds: { position: number; text: string; result: RoundResult | null }[],
  roundsPlanned: number,
): FinalStats {
  const played = rounds.filter((r): r is typeof r & { result: RoundResult } => r.result !== null);
  const votes = new Map<string, number>();
  const wins = new Map<string, number>();
  const history: RoundSummary[] = [];

  for (const { position, text, result } of played) {
    for (const entry of result.ranking) votes.set(entry.playerId, (votes.get(entry.playerId) ?? 0) + entry.votes);
    for (const id of result.winnerIds) wins.set(id, (wins.get(id) ?? 0) + 1);
    const top = result.ranking[0];
    history.push({
      number: position,
      text,
      winners: result.ranking.filter((r) => result.winnerIds.includes(r.playerId)).map((r) => r.nickname),
      topVotes: result.winnerIds.length ? top!.votes : 0,
      totalVotes: result.totalVotes,
      percent: result.winnerIds.length ? top!.percent : 0,
    });
  }

  // Quien se fue sin recibir votos no aporta nada a la clasificación.
  const standings: Standing[] = players
    .filter((p) => p.status === 'active' || (votes.get(p.id) ?? 0) > 0)
    .map((p) => ({
      playerId: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      status: p.status,
      votes: votes.get(p.id) ?? 0,
      roundsWon: wins.get(p.id) ?? 0,
      drinks: p.drinks ?? 0,
    }))
    .sort((a, b) => b.votes - a.votes || b.roundsWon - a.roundsWon || a.nickname.localeCompare(b.nickname, 'es'));

  const mostWins = Math.max(0, ...standings.map((s) => s.roundsWon));
  const decided = history.filter((h) => h.topVotes > 0);

  return {
    roundsPlayed: played.length,
    roundsPlanned,
    totalVotes: history.reduce((sum, h) => sum + h.totalVotes, 0),
    tiedRounds: played.filter((r) => r.result.winnerIds.length > 1).length,
    averageConsensus: decided.length ? Math.round(decided.reduce((sum, h) => sum + h.percent, 0) / decided.length) : 0,
    topPlayerIds: mostWins > 0 ? standings.filter((s) => s.roundsWon === mostWins).map((s) => s.playerId) : [],
    standings,
    // La más unánime: mayor porcentaje hacia una misma persona; desempata el número de votos.
    mostVoted: [...decided].sort((a, b) => b.percent - a.percent || b.topVotes - a.topVotes)[0] ?? null,
    history,
  };
}
