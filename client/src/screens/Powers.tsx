import { useEffect, useState } from 'react';
import { BUTTON_MS, POWERS } from '../../../shared/constants.ts';
import { Modal } from '../components/Modal.tsx';
import { Rocio } from '../components/Rocio.tsx';
import { drinkOrder, sipsLabel } from '../lib/drinks.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

const seenKey = (code: string) => `rociobable.poder:${code}`;

const wasSeen = (code: string) => {
  try {
    return sessionStorage.getItem(seenKey(code)) !== null;
  } catch {
    return false;
  }
};

/** En el lobby se olvida, para avisar de nuevo en la siguiente partida. */
export function forgetPowerReveal(code: string) {
  try {
    sessionStorage.removeItem(seenKey(code));
  } catch {
    // Sin almacenamiento no hay nada que olvidar.
  }
}

/** Aviso a pantalla completa del poder que te ha tocado, una vez por partida. */
export function PowerReveal({ state }: { state: Snapshot }) {
  const [seen, setSeen] = useState(() => wasSeen(state.code));
  const mine = state.myPower;
  // El botón de emergencia tiene prioridad sobre este aviso.
  const alarm = state.event?.kind === 'button' && state.event.loserIds === null;
  if (!mine || mine.used || seen || alarm) return null;
  const power = POWERS[mine.kind];
  const voting = mine.kind === 'shield' || mine.kind === 'double';

  const close = () => {
    setSeen(true);
    try {
      sessionStorage.setItem(seenKey(state.code), '1');
    } catch {
      // Si no se puede guardar, se volverá a mostrar al recargar.
    }
  };

  return (
    <div className="paused reveal" role="alertdialog" aria-label="Te ha tocado un poder">
      <div className="card">
        <p className="muted">Te ha tocado un poder</p>
        <span className="big-emoji" aria-hidden>{power.icon}</span>
        <h2>{power.name}</h2>
        <p>{power.help}</p>
        <p className="muted small">
          {voting ? 'Úsalo mientras se vota.' : 'Úsalo cuando quieras durante la partida.'} Solo una vez.
        </p>
        <p className="secret">🤫 Es secreto: no se lo enseñes a nadie.</p>
        <button className="btn primary big" onClick={close}>Entendido</button>
      </div>
    </div>
  );
}

/** Tu poder secreto y el botón para gastarlo. */
export function PowerCard({ state, send }: { state: Snapshot; send: Send }) {
  const [open, setOpen] = useState(false);
  const mine = state.myPower;
  if (!mine) return null;
  const power = POWERS[mine.kind];
  const onlyVoting = mine.kind === 'shield' || mine.kind === 'double';
  const wrongMoment = onlyVoting && state.phase !== 'voting';
  const use = (targetId?: string) => {
    setOpen(false);
    send('power:use', { targetId });
  };

  return (
    <>
      <button className="power" disabled={mine.used || state.paused} onClick={() => setOpen(true)}>
        <span aria-hidden>{power.icon}</span>
        <span>
          <small>{mine.used ? 'Poder gastado' : 'Tu poder secreto'}</small>
          <strong>{power.name}</strong>
        </span>
      </button>
      {state.myShield && <p className="muted small center">🛡️ Escudo activado para esta ronda.</p>}
      {open && !mine.used && (
        <Modal title={`${power.icon} ${power.name}`} onClose={() => setOpen(false)}>
          <p className="muted">{power.help} Solo se puede usar una vez por partida. 🤫 Es secreto.</p>
          {wrongMoment && <p className="form-error">Espera a la siguiente votación.</p>}
          {mine.kind === 'order' ? (
            <div className="stack">
              {state.players.filter((p) => p.id !== state.meId).map((p) => (
                <button key={p.id} className="btn ghost" onClick={() => use(p.id)}>Que beba {p.nickname}</button>
              ))}
            </div>
          ) : (
            <button className="btn danger big" disabled={wrongMoment} onClick={() => use()}>¡Usar ahora!</button>
          )}
        </Modal>
      )}
    </>
  );
}

/** Pantalla que salta a todos cuando alguien usa un poder. */
export function PowerOverlay({ state, send }: { state: Snapshot; send: Send }) {
  const event = state.event;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const running = event?.kind === 'button' && event.loserIds === null;
  const key = event && `${event.id}:${running}`;

  // Los avisos se quitan solos; el botón se queda hasta que se resuelve.
  useEffect(() => {
    if (!key || running) return;
    const id = setTimeout(() => setDismissed(key), 5000);
    return () => clearTimeout(id);
  }, [key, running]);

  useEffect(() => {
    if (running) navigator.vibrate?.([200, 100, 200]);
  }, [running]);

  if (!event || dismissed === key || (!running && event.ageMs > 10_000)) return null;

  const name = (id: string | null) => state.players.find((p) => p.id === id)?.nickname ?? 'alguien';
  const actor = event.actorId === state.meId ? 'Tú' : name(event.actorId);
  const mustTap = running && event.participantIds.includes(state.meId) && !event.tappedIds.includes(state.meId);

  return (
    <div className={`paused alarm ${running ? 'live' : ''}`} role="alertdialog" aria-label="Poder activado">
      <div className="card">
        {running ? (
          <>
            <h2>🚨 ¡BOTÓN DE EMERGENCIA!</h2>
            <p className="muted">
              {actor} lo {actor === 'Tú' ? 'has' : 'ha'} activado. El último en pulsar bebe.
            </p>
            {mustTap ? (
              <button className="big-red" onClick={() => send('button:tap', { eventId: event.id })}>¡PULSA!</button>
            ) : (
              <Rocio pose="olfateando" />
            )}
            <p><strong>{event.tappedIds.length}</strong> de {event.participantIds.length} han pulsado</p>
            <div className="fuse"><div key={event.id} style={{ animationDuration: `${BUTTON_MS}ms`, animationDelay: `${event.remainingMs - BUTTON_MS}ms` }} /></div>
          </>
        ) : (
          <>
            <Rocio pose="brindis" />
            {event.kind === 'button' && (
              <h2>{event.loserIds!.length ? drinkOrder(event.loserIds!.map(name), event.sips) : 'Nadie bebe'}</h2>
            )}
            {event.kind === 'order' && (
              <>
                <p className="muted">👉 {actor} {actor === 'Tú' ? 'has' : 'ha'} dado la orden</p>
                <h2>
                  {event.blocked
                    ? `🛡️ ${name(event.targetId)} tenía escudo y se libra`
                    : `${name(event.targetId)} bebe ${sipsLabel(event.sips)}`}
                </h2>
              </>
            )}
            {event.kind === 'double' && (
              <>
                <p className="muted">{actor} {actor === 'Tú' ? 'has' : 'ha'} usado su poder</p>
                <h2>✖️2 ¡Ronda doble!</h2>
              </>
            )}
            <button className="btn primary" onClick={() => setDismissed(key)}>Vale</button>
          </>
        )}
      </div>
    </div>
  );
}
