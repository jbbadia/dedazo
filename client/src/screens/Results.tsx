import { useEffect, useState } from 'react';
import type { RoundView } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Confetti } from '../components/Confetti.tsx';
import { Rocio } from '../components/Rocio.tsx';
import { drinkOrder, sipsLabel } from '../lib/drinks.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

export const percent = (value: number) => `${value.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`;
export const votesLabel = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`;

export function Results({ state, round, send }: { state: Snapshot; round: RoundView; send: Send }) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const result = round.result!;
  const winners = result.ranking.filter((r) => result.winnerIds.includes(r.playerId));
  const amHost = state.meId === state.hostId;
  // Los valores por defecto cubren un servidor sin actualizar.
  const sips = result.sips ?? (state.settings.drinkMode ? state.settings.sips : 0);
  const shielded = result.shieldedIds ?? [];
  const nameOf = (id: string) => result.ranking.find((r) => r.playerId === id)?.nickname ?? 'alguien';
  const chosen = result.drinkerIds ? result.ranking.filter((r) => result.drinkerIds!.includes(r.playerId)) : winners;
  const drinkers = chosen.filter((w) => !shielded.includes(w.playerId));
  const last = round.number === round.total;

  useEffect(() => {
    const id = setTimeout(() => setRevealed(true), 1400);
    return () => clearTimeout(id);
  }, []);

  const next = async () => {
    setBusy(true);
    await send('round:next', { roundId: round.id });
    setBusy(false);
  };

  if (!revealed) {
    return (
      <div className="suspense" role="status">
        <Rocio pose="olfateando" size={220} className="sniffing" />
        <p>Rocío está olfateando al culpable…</p>
      </div>
    );
  }

  return (
    <>
      {winners.length > 0 && <Confetti />}
      <section className="winners">
        {winners.length === 0 ? (
          <>
            <Rocio pose="dormida" />
            <p className="muted">Nadie ha votado. Rocío se ha quedado dormida. 💤</p>
          </>
        ) : (
          <>
            {winners.length > 1 && <p className="tie">¡Empate!</p>}
            <div className={`winner-row ${winners.length > 2 ? 'many' : ''}`}>
              {winners.map((w) => (
                <div className="winner" key={w.playerId}>
                  <span className="crown" aria-hidden>👑</span>
                  <Avatar index={w.avatar} size={winners.length > 2 ? 64 : 104} />
                  <h2>{w.nickname}</h2>
                  <p>{votesLabel(w.votes)} · {percent(w.percent)}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {result.reversed && <p className="double-tag">🙃 Mundo al revés: bebe quien menos votos tiene</p>}
      {sips > 0 && drinkers.length > 0 && (
        <p className={`drink ${drinkers.some((d) => d.playerId === state.meId) ? 'me' : ''}`}>
          {drinkers.some((d) => d.playerId === state.meId) && <strong>¡Te toca! </strong>}
          🐾 Orden de Rocío: {drinkOrder(drinkers.map((w) => w.nickname), sips)}
        </p>
      )}
      {sips > 0 && chosen.filter((w) => shielded.includes(w.playerId)).map((w) => (
        <p className="drink" key={w.playerId}>🛡️ {w.nickname} tenía escudo y se libra</p>
      ))}

      {state.settings.drinkMode && round.number % 5 === 0 && (
        <div className="drink toast-rocio">
          <Rocio pose="brindis" />
          <p><strong>Ronda de Rocío:</strong> ¡brindis por la jefa, bebe todo el mundo!</p>
        </div>
      )}

      {result.notes?.map((note) => (
        <p className="drink" key={note}>{note}</p>
      ))}
      {Boolean(result.trapped?.length) && <Rocio pose="trampa" size={140} />}
      {result.trapped?.map((t) => (
        <p className={`drink ${t.voterId === state.meId ? 'me' : ''}`} key={t.voterId + t.trapperId}>
          🪤 {nameOf(t.voterId)} ha caído en la trampa de {nameOf(t.trapperId)} y bebe {sipsLabel(sips)}
        </p>
      ))}
      {Boolean(result.interrogations?.length) && <Rocio pose="interrogatorio" size={140} />}
      {result.interrogations?.map((i) => (
        <p className={`drink ${i.voterIds.includes(state.meId) ? 'me' : ''}`} key={i.holderId}>
          🎤 {i.voterIds.map(nameOf).join(', ')}: {i.voterIds.length > 1 ? 'tenéis' : 'tienes'} que responder a la pregunta de {nameOf(i.holderId)}
        </p>
      ))}

      <ol className="ranking">
        {result.ranking.map((r, i) => (
          <li key={r.playerId} className={result.winnerIds.includes(r.playerId) ? 'top' : ''} style={{ animationDelay: `${0.3 + i * 0.08}s` }}>
            <Avatar index={r.avatar} size={32} />
            <div>
              <div className="ranking-line">
                <strong>{r.nickname}</strong>
                <span>{votesLabel(r.votes)} ({percent(r.percent)})</span>
              </div>
              <div className="bar">
                <div style={{ width: `${r.percent}%` }} />
              </div>
            </div>
          </li>
        ))}
      </ol>

      <footer className="action-bar">
        {amHost ? (
          <button className="btn primary big" disabled={busy || state.paused} onClick={next}>
            {last ? 'Ver resumen final 🏆' : 'Siguiente pregunta →'}
          </button>
        ) : (
          <p className="muted pulse">Esperando al administrador…</p>
        )}
      </footer>
    </>
  );
}
