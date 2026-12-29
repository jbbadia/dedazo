import { useEffect, useState } from 'react';
import { QUESTION_PREFIX } from '../../../shared/constants.ts';
import type { RoundView } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Countdown } from '../components/Countdown.tsx';
import { ConfirmButton, Modal } from '../components/Modal.tsx';
import { PlayerList } from '../components/PlayerList.tsx';
import { preloadRocio, Rocio } from '../components/Rocio.tsx';
import { useWakeLock } from '../lib/wakeLock.ts';
import type { Send, Snapshot } from '../net/useGame.ts';
import { BombOverlay, PowerCard, PowerOverlay, PowerReveal } from './Powers.tsx';
import { Gifts, MiniGame } from './Minigames.tsx';
import { Results } from './Results.tsx';
import { TestPanel, TestSwitch } from './TestMode.tsx';

export function Game({ state, send }: { state: Snapshot; send: Send }) {
  const [menu, setMenu] = useState(false);
  const round = state.round!;
  const amHost = state.meId === state.hostId;
  const done = round.number - 1 + (state.phase === 'results' ? 1 : 0);
  useEffect(preloadRocio, []);
  useWakeLock();

  return (
    <main className="game">
      <header className="topbar">
        <span className="round-count">
          Ronda <strong>{round.number}</strong> <span className="muted">/ {round.total}</span>
        </span>
        <button className="btn ghost small" onClick={() => setMenu(true)}>
          {amHost ? '👑 Control' : `👥 ${state.players.length}`}
        </button>
      </header>
      <div className="game-progress" role="progressbar" aria-valuenow={done} aria-valuemax={round.total}>
        <div style={{ width: `${(done / round.total) * 100}%` }} />
      </div>

      <section className="question-card" key={`question-${round.id}`}>
        <span>{QUESTION_PREFIX}…</span>
        <h1>…{round.text}?</h1>
      </section>

      {state.doubleRound && <p className="double-tag">✖️2 Ronda doble</p>}
      {state.chaosLeft > 0 && state.phase === 'voting' && <p className="double-tag">🌪️ Caos: se bebe el doble ({state.chaosLeft})</p>}
      <PowerCard state={state} send={send} />
      <Gifts state={state} send={send} />

      {state.phase === 'voting' ? (
        <Voting key={round.id} state={state} round={round} send={send} />
      ) : (
        <Results key={round.id} state={state} round={round} send={send} />
      )}

      <PowerReveal state={state} />
      <PowerOverlay state={state} send={send} />
      <BombOverlay state={state} send={send} />
      <MiniGame state={state} send={send} />

      {state.paused && (
        <div className="paused" role="status">
          <div className="card">
            <Rocio pose="dormida" />
            <h2>Partida en pausa</h2>
            <p className="muted small">Rocío ha salido a hacer pis. 🌳</p>
            {amHost ? (
              <button className="btn primary big" onClick={() => send('game:resume', {})}>Reanudar</button>
            ) : (
              <p className="muted">El administrador la reanudará enseguida.</p>
            )}
            <button className="btn ghost small" onClick={() => setMenu(true)}>
              {amHost ? 'Opciones' : 'Ver jugadores'}
            </button>
          </div>
        </div>
      )}

      {menu && <Menu state={state} send={send} onClose={() => setMenu(false)} />}
    </main>
  );
}

function Voting({ state, round, send }: { state: Snapshot; round: RoundView; send: Send }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const amHost = state.meId === state.hostId;
  const candidates = state.players.filter((p) => round.candidateIds.includes(p.id));
  const selected = round.myVote ?? (choice && round.candidateIds.includes(choice) ? choice : null);

  // Si se retira el voto (p. ej. expulsan a quien elegiste), vuelve a empezar.
  useEffect(() => {
    if (!round.myVote) setBusy(false);
  }, [round.myVote]);

  const confirm = async () => {
    if (!selected) return;
    setBusy(true);
    const reply = await send('vote:cast', { roundId: round.id, targetId: selected });
    if (!reply.ok) setBusy(false);
  };

  return (
    <>
      {round.remainingMs !== null && (
        <Countdown
          remainingMs={round.remainingMs}
          since={state.receivedAt}
          total={state.settings.voteTimeLimit}
          paused={state.paused}
        />
      )}

      <div className="candidates">
        {candidates.map((p) => (
          <button
            key={p.id}
            className="candidate"
            aria-pressed={selected === p.id}
            disabled={round.myVote !== null}
            onClick={() => setChoice(p.id)}
          >
            <Avatar index={p.avatar} size={52} />
            <span>{p.nickname}{p.id === state.meId && ' (tú)'}</span>
            {selected === p.id && <i aria-hidden>👈</i>}
          </button>
        ))}
      </div>

      <section className="vote-status">
        <p>
          <strong>{round.votedCount}</strong> de {round.voterCount} han votado
        </p>
        {round.votedIds ? (
          <ul>
            {state.players.map((p) => {
              const voted = round.votedIds!.includes(p.id);
              return (
                <li key={p.id} className={voted ? 'voted' : ''}>
                  <Avatar index={p.avatar} size={22} />
                  {p.nickname}
                  <span aria-label={voted ? 'ha votado' : 'pendiente'}>{voted ? '✓' : p.connected ? '…' : '📵'}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="progress">
            {Array.from({ length: round.voterCount }, (_, i) => (
              <i key={i} className={i < round.votedCount ? 'on' : ''} />
            ))}
          </div>
        )}
        {amHost && round.votedCount < round.voterCount && (
          <ConfirmButton
            className="link"
            title="¿Cerrar la votación ya?"
            message="Quien no haya votado se quedará sin votar en esta ronda."
            confirmLabel="Cerrar votación"
            onConfirm={() => send('round:close', { roundId: round.id })}
          >
            Cerrar votación sin esperar
          </ConfirmButton>
        )}
      </section>

      <footer className="action-bar">
        {round.myVote ? (
          <p className="voted-msg">🤫 Voto guardado. Esperando al resto…</p>
        ) : (
          <button className="btn primary big" disabled={!selected || busy} onClick={confirm}>
            {selected ? `Señalar a ${candidates.find((p) => p.id === selected)?.nickname}` : 'Elige a alguien'}
          </button>
        )}
      </footer>
    </>
  );
}

function Menu({ state, send, onClose }: { state: Snapshot; send: Send; onClose: () => void }) {
  const amHost = state.meId === state.hostId;
  const round = state.round!;
  return (
    <Modal title={amHost ? 'Control de la partida' : 'Jugadores'} onClose={onClose}>
      <p className="muted small">
        Ronda {round.number} de {round.total} · quedan {round.total - round.number} preguntas · sala {state.code}
        {state.password && ` · clave ${state.password}`}
      </p>
      <PlayerList state={state} send={send} />
      <TestPanel state={state} send={send} onDone={onClose} />
      <TestSwitch state={state} send={send} />
      <div className="stack">
        {amHost && (
          <>
            <button className="btn accent" onClick={() => send(state.paused ? 'game:resume' : 'game:pause', {})}>
              {state.paused ? '▶ Reanudar' : '⏸ Pausar'}
            </button>
            <ConfirmButton
              className="btn danger"
              title="¿Finalizar la partida?"
              message="Se mostrarán los resultados de las rondas ya terminadas."
              confirmLabel="Finalizar"
              onConfirm={() => send('game:end', {})}
            >
              Finalizar partida
            </ConfirmButton>
          </>
        )}
        <ConfirmButton
          className="btn ghost"
          title="¿Salir de la partida?"
          message={state.settings.allowRejoin ? 'Podrás volver con el mismo nombre.' : 'No podrás volver a entrar.'}
          confirmLabel="Salir"
          onConfirm={() => send('room:leave', {})}
        >
          Salir de la sala
        </ConfirmButton>
      </div>
    </Modal>
  );
}
