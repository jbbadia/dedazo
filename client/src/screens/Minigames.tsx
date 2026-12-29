import { useEffect, useState } from 'react';
import { BONE_MS, POTATO_MS } from '../../../shared/constants.ts';
import type { MiniGameView } from '../../../shared/types.ts';
import { Rocio } from '../components/Rocio.tsx';
import { drinkOrder } from '../lib/drinks.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

const TITLES = { potato: '🥔 ¡Patata caliente!', bone: '🦴 ¡El hueso de Rocío!', duel: '⚔️ Duelo', clock: '⏱️ Reloj ciego' };

const ART = { potato: 'patata', bone: 'hueso', duel: 'duelo', clock: 'reloj' } as const;

const Fuse = ({ game, total }: { game: MiniGameView; total: number }) => (
  <div className="fuse">
    <div key={game.id} style={{ animationDuration: `${total}ms`, animationDelay: `${game.remainingMs - total}ms` }} />
  </div>
);

export function MiniGame({ state, send }: { state: Snapshot; send: Send }) {
  const game = state.game;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const running = game?.loserIds === null;

  useEffect(() => {
    if (running) navigator.vibrate?.([200, 100, 200]);
  }, [running, game?.id, game?.potato?.holderId === state.meId]);
  useEffect(() => {
    if (!game || running) return;
    const id = setTimeout(() => setDismissed(game.id), 8000);
    return () => clearTimeout(id);
  }, [game?.id, running]);

  if (!game || dismissed === game.id || (!running && game.ageMs > 10_000)) return null;

  const name = (id: string) => (id === state.meId ? 'Tú' : (state.players.find((p) => p.id === id)?.nickname ?? 'alguien'));
  const act = (value?: string) => send('game:act', { gameId: game.id, value });
  const { potato, duel, clock } = game;

  return (
    <div className={`paused alarm ${running ? 'live' : ''}`} role="alertdialog" aria-label={TITLES[game.kind]}>
      <div className="card">
        <h2>{TITLES[game.kind]}</h2>
        <Rocio pose={ART[game.kind]} size={running ? 130 : 180} />

        {running && potato && (
          potato.holderId === state.meId ? (
            <>
              <p><strong>¡La tienes tú!</strong> Pásala antes de que se acabe el tiempo.</p>
              <div className="stack full">
                {state.players.filter((p) => p.id !== state.meId && p.connected).map((p) => (
                  <button key={p.id} className="btn ghost" onClick={() => act(p.id)}>Pasar a {p.nickname}</button>
                ))}
              </div>
            </>
          ) : (
            <p>La tiene <strong>{name(potato.holderId)}</strong>…</p>
          )
        )}
        {running && potato && <Fuse game={game} total={POTATO_MS} />}

        {running && game.kind === 'bone' && (
          <>
            <p>Solo lo ves tú. ¡Cógelo o bebes!</p>
            <button className="big-red bone" aria-label="Coger el hueso" onClick={() => act()}>🦴</button>
            <Fuse game={game} total={BONE_MS} />
          </>
        )}

        {duel && (
          <>
            <p>A señalar y girar la cabeza, <strong>al mejor de tres</strong>.</p>
            <div className="versus">
              {duel.playerIds.map((id) => (
                <div key={id}>
                  <strong>{name(id)}</strong>
                  <span>{duel.wins[id] ?? 0}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {running && duel && (
          state.meId === duel.judgeId || state.meId === state.hostId ? (
            <>
              <p className="muted">
                {state.meId === duel.judgeId ? '⚖️ Eres el juez: marca quién gana cada asalto.' : `⚖️ Juez: ${name(duel.judgeId)}. Como administrador también puedes marcarlo.`}
              </p>
              <div className="stack full">
                {duel.playerIds.map((id) => (
                  <button key={id} className="btn ghost" onClick={() => act(id)}>Asalto para {name(id)}</button>
                ))}
              </div>
            </>
          ) : (
            <p className="pulse">⚖️ {name(duel.judgeId)} es el juez.</p>
          )
        )}

        {running && clock && (
          <>
            <p>Para tu reloj justo a los <strong>10 segundos</strong>. No lo verás.</p>
            {clock.stopped ? (
              <p className="pulse">Esperando al resto…</p>
            ) : (
              <button className="big-red" onClick={() => act()}>{clock.started ? '¡PARA!' : 'Empezar'}</button>
            )}
            <p>{clock.stoppedCount} de {clock.total} han parado</p>
          </>
        )}

        {!running && (
          <>
            <h2>{game.loserIds!.length ? drinkOrder(game.loserIds!.map((id) => state.players.find((p) => p.id === id)?.nickname ?? 'alguien'), game.sips) : 'Nadie bebe'}</h2>
            {clock?.results && (
              <ul className="times">
                {clock.results.map((r) => (
                  <li key={r.playerId}>{name(r.playerId)}: {r.ms === null ? 'sin parar' : `${(r.ms / 1000).toFixed(2)} s`}</li>
                ))}
              </ul>
            )}
            <button className="btn primary" onClick={() => setDismissed(game.id)}>Vale</button>
          </>
        )}
      </div>
    </div>
  );
}

/** Tragos ganados para repartir. */
export function Gifts({ state, send }: { state: Snapshot; send: Send }) {
  if (!state.myGifts) return null;
  return (
    <section className="gifts">
      <p><strong>🎁 Tienes {state.myGifts} {state.myGifts === 1 ? 'trago' : 'tragos'} para repartir</strong></p>
      <div className="power-row">
        {state.players.filter((p) => p.id !== state.meId).map((p) => (
          <button key={p.id} className="power" disabled={state.paused} onClick={() => send('gift:give', { targetId: p.id })}>
            {p.nickname}
          </button>
        ))}
      </div>
    </section>
  );
}
