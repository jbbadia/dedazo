import { useState, type FormEvent } from 'react';
import { EVENTS, POWERS } from '../../../shared/constants.ts';
import type { PowerKind, RandomEventKind } from '../../../shared/types.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

/** Activar o apagar el modo test (solo el administrador). La contraseña la comprueba el servidor. */
export function TestSwitch({ state, send }: { state: Snapshot; send: Send }) {
  const [password, setPassword] = useState('');
  if (state.meId !== state.hostId) return null;
  if (state.settings.testMode) {
    return (
      <button className="btn ghost small" onClick={() => send('test:mode', { enabled: false })}>
        🧪 Desactivar modo test
      </button>
    );
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const reply = await send('test:mode', { enabled: true, password });
    if (reply.ok) setPassword('');
  };
  return (
    <form className="test-switch" onSubmit={submit}>
      <label>
        🧪 Modo test
        <input type="password" value={password} placeholder="Contraseña" autoComplete="off" onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="btn ghost small" disabled={!password}>Activar</button>
    </form>
  );
}

/** Lanzar eventos y repartir poderes durante la partida. */
export function TestPanel({ state, send, onDone }: { state: Snapshot; send: Send; onDone: () => void }) {
  const [target, setTarget] = useState('');
  if (state.meId !== state.hostId || !state.settings.testMode) return null;
  return (
    <section className="test-panel">
      <h3>🧪 Lanzar un evento</h3>
      <div className="power-row">
        {(Object.keys(EVENTS) as RandomEventKind[]).map((kind) => (
          <button
            key={kind}
            className="power"
            onClick={async () => {
              // Se cierra el menú para ver el evento en pantalla.
              if ((await send('test:event', { kind })).ok) onDone();
            }}
          >
            {EVENTS[kind]}
          </button>
        ))}
      </div>
      <h3>🃏 Dar un poder</h3>
      <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="A quién">
        <option value="">A todos</option>
        {state.players.map((p) => (
          <option key={p.id} value={p.id}>A {p.nickname}</option>
        ))}
      </select>
      <div className="power-row">
        {(Object.keys(POWERS) as PowerKind[]).map((kind) => (
          <button key={kind} className="power" onClick={() => send('test:power', { kind, playerId: target || undefined })}>
            {POWERS[kind].icon} {POWERS[kind].name}
          </button>
        ))}
      </div>
    </section>
  );
}
