import { QUESTION_PREFIX } from '../../../shared/constants.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Confetti } from '../components/Confetti.tsx';
import { Logo } from '../components/Logo.tsx';
import { Rocio } from '../components/Rocio.tsx';
import { sipsLabel } from '../lib/drinks.ts';
import type { Send, Snapshot } from '../net/useGame.ts';
import { percent, votesLabel } from './Results.tsx';

export function Final({ state, send }: { state: Snapshot; send: Send }) {
  const stats = state.final!;
  const amHost = state.meId === state.hostId;
  const top = stats.standings.filter((s) => stats.topPlayerIds.includes(s.playerId));
  const podium = stats.standings.slice(0, 3).filter((s) => s.votes > 0);
  const max = Math.max(1, ...stats.standings.map((s) => s.votes));

  const newGame = async () => {
    // La pantalla de inicio lee el fragmento para abrir «Crear sala»; hay que ponerlo antes de salir.
    history.replaceState(null, '', `${import.meta.env.BASE_URL}#crear`);
    await send('room:leave', {});
  };

  return (
    <main className="final">
      {stats.roundsPlayed > 0 && <Confetti pieces={140} />}
      <header className="topbar">
        <Logo />
        <span className="muted small">Sala {state.code}</span>
      </header>

      <section className="final-hero">
        <Rocio pose="campeona" />
        <h1>¡Se acabó!</h1>
        {top.length > 0 ? (
          <>
            <p className="muted">{top.length > 1 ? 'Rocío nombra Verdes del mes (empate)' : 'Rocío nombra Verde del mes'}</p>
            <div className="winner-row">
              {top.map((s) => (
                <div className="winner" key={s.playerId}>
                  <span className="crown" aria-hidden>🏆</span>
                  <Avatar index={s.avatar} size={top.length > 2 ? 64 : 96} />
                  <h2>{s.nickname}</h2>
                  <p>Elegido {s.roundsWon} {s.roundsWon === 1 ? 'vez' : 'veces'}</p>
                </div>
              ))}
            </div>
            <p className="stamp">🐾 Firmado: Rocío</p>
          </>
        ) : (
          <p className="muted">No ha habido votos en esta partida.</p>
        )}
      </section>

      {podium.length > 1 && (
        <div className="podium" aria-label="Podio por votos">
          {[podium[1], podium[0], podium[2]].map((s, i) =>
            s ? (
              <div key={s.playerId} className={`step step-${[2, 1, 3][i]}`}>
                <Avatar index={s.avatar} />
                <strong>{s.nickname}</strong>
                <div>{['🥈', '🥇', '🥉'][i]}</div>
              </div>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      )}

      <div className="stats">
        <div><strong>{stats.roundsPlayed}</strong><span>rondas jugadas{stats.roundsPlayed < stats.roundsPlanned && ` de ${stats.roundsPlanned}`}</span></div>
        <div><strong>{stats.totalVotes}</strong><span>votos emitidos</span></div>
        <div><strong>{stats.tiedRounds}</strong><span>{stats.tiedRounds === 1 ? 'empate' : 'empates'}</span></div>
        <div><strong>{stats.averageConsensus} %</strong><span>de consenso medio</span></div>
      </div>

      {stats.mostVoted && (
        <section className="card highlight">
          <small>🔥 La pregunta más votada</small>
          <h2>{QUESTION_PREFIX} {stats.mostVoted.text}?</h2>
          <p>
            <strong>{stats.mostVoted.winners.join(' y ')}</strong> · {votesLabel(stats.mostVoted.topVotes)} ({percent(stats.mostVoted.percent)})
          </p>
        </section>
      )}

      <section className="card">
        <h2>Clasificación general</h2>
        <ol className="ranking">
          {stats.standings.map((s, i) => (
            <li key={s.playerId}>
              <span className="position">{i + 1}</span>
              <Avatar index={s.avatar} size={32} />
              <div>
                <div className="ranking-line">
                  <strong>{s.nickname}{s.status !== 'active' && <em> (se fue)</em>}</strong>
                  <span>
                    {votesLabel(s.votes)} · {s.roundsWon} 👑
                    {state.settings.drinkMode && ` · ${sipsLabel(s.roundsWon * state.settings.sips)} 🍻`}
                  </span>
                </div>
                <div className="bar"><div style={{ width: `${(s.votes / max) * 100}%` }} /></div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {stats.history.length > 0 && (
        <details className="card">
          <summary>Repasar las {stats.history.length} rondas</summary>
          <ol className="history">
            {stats.history.map((h) => (
              <li key={h.number}>
                <p>…{h.text}?</p>
                <strong>{h.winners.length ? `${h.winners.join(', ')} · ${percent(h.percent)}` : 'Sin votos'}</strong>
              </li>
            ))}
          </ol>
        </details>
      )}

      <footer className="action-bar">
        {amHost ? (
          <button className="btn primary big" onClick={() => send('game:lobby', {})}>Volver al lobby</button>
        ) : (
          <p className="muted">El administrador puede llevaros de vuelta al lobby.</p>
        )}
        <button className="link" onClick={newGame}>Salir y crear una partida nueva</button>
      </footer>
    </main>
  );
}
