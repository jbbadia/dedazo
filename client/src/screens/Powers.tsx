import { useEffect, useState } from 'react';
import { BOMB_MS, BUTTON_MS, POWERS } from '../../../shared/constants.ts';
import type { PowerView } from '../../../shared/types.ts';
import { Modal } from '../components/Modal.tsx';
import { Rocio } from '../components/Rocio.tsx';
import { drinkOrder, sipsLabel } from '../lib/drinks.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

const seenKey = (code: string) => `rociobable.poder:${code}`;

/** Poderes de los que ya se ha avisado: uno robado es nuevo y se vuelve a avisar. */
const seenPowers = (code: string): string[] => {
  try {
    const value = JSON.parse(sessionStorage.getItem(seenKey(code)) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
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

/** Aviso a pantalla completa de los poderes que te han tocado. */
export function PowerReveal({ state }: { state: Snapshot }) {
  const [seen, setSeen] = useState(() => seenPowers(state.code));
  const fresh = (state.myPowers ?? []).filter((p) => p.state === 'ready' && !seen.includes(p.id));
  // El botón y la bomba tienen prioridad sobre este aviso.
  const alarm = (state.event?.kind === 'button' && state.event.loserIds === null)
    || (state.bomb && state.bomb.loserId === null)
    || (state.game && state.game.loserIds === null);
  if (!fresh.length || alarm) return null;

  const close = () => {
    const next = [...seen, ...fresh.map((p) => p.id)];
    setSeen(next);
    try {
      sessionStorage.setItem(seenKey(state.code), JSON.stringify(next));
    } catch {
      // Si no se puede guardar, se volverá a mostrar al recargar.
    }
  };

  return (
    <div className="paused reveal" role="alertdialog" aria-label="Te han tocado poderes">
      <div className="card">
        <p className="muted">
          {seen.length ? 'Tu botín' : fresh.length > 1 ? `Te han tocado ${fresh.length} poderes` : 'Te ha tocado un poder'}
        </p>
        <ul className="hand">
          {fresh.map((p) => (
            <li key={p.id}>
              <span aria-hidden>{POWERS[p.kind].icon}</span>
              <div>
                <strong>{POWERS[p.kind].name}</strong>
                <p className="small">{POWERS[p.kind].help}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="muted small">Actívalos antes de votar; después no vale. Cada uno, una sola vez.</p>
        <p className="secret">🤫 Son secretos: no se los enseñes a nadie.</p>
        <button className="btn primary big" onClick={close}>Entendido</button>
      </div>
    </div>
  );
}

/** Tus poderes secretos y los botones para gastarlos. */
export function PowerCard({ state, send }: { state: Snapshot; send: Send }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const mine = state.myPowers ?? [];
  if (!mine.length) return null;

  const ready = mine.filter((p) => p.state === 'ready');
  const open: PowerView | undefined = ready.find((p) => p.id === openId);
  const tooLate = state.phase !== 'voting' || state.round?.myVote != null;
  const verbs: Partial<Record<PowerView['kind'], string>> = {
    order: 'Que beba', steal: 'Robar a', soulmate: 'Unirme a', seer: 'Saldrá', potato: 'Lanzar a',
  };
  const verb = open && verbs[open.kind];
  const notes = [
    state.myShield && '🛡️ Escudo activado para esta ronda.',
    state.myMirror && '🪞 Tu espejo está listo.',
    state.myTrap && '🪤 Tu trampa está puesta.',
    state.myQuestion && '🎤 Ve pensando la pregunta para quien te vote.',
    ...mine.filter((p) => p.state === 'robbed').map((p) => `💸 Te han robado: ${POWERS[p.kind].name}.`),
    mine.some((p) => p.state === 'missed') && '💨 Tu robo ha fallado: no le quedaba nada.',
  ].filter((note): note is string => Boolean(note));

  const use = (targetId?: string) => {
    setOpenId(null);
    send('power:use', { powerId: open!.id, targetId });
  };

  return (
    <section className="powers">
      <p className="muted small center">
        {!ready.length ? 'Has gastado todos tus poderes' : tooLate ? '🤫 Actívalos antes de votar' : '🤫 Tus poderes secretos'}
      </p>
      {ready.length > 0 && (
        <div className="power-row">
          {ready.map((p) => (
            <button key={p.id} className="power" disabled={state.paused} onClick={() => setOpenId(p.id)}>
              <span aria-hidden>{POWERS[p.kind].icon}</span>
              <strong>{POWERS[p.kind].name}</strong>
            </button>
          ))}
        </div>
      )}
      {notes.map((text, i) => (
        <p key={i} className="muted small center">{text}</p>
      ))}
      {open && (
        <Modal title={`${POWERS[open.kind].icon} ${POWERS[open.kind].name}`} onClose={() => setOpenId(null)}>
          <p className="muted">{POWERS[open.kind].help} Solo se puede usar una vez. 🤫 Es secreto.</p>
          {tooLate && <p className="form-error">Los poderes se activan antes de votar: espera a la siguiente ronda.</p>}
          {verb ? (
            <div className="stack">
              {state.players.filter((p) => open.kind === 'seer' || p.id !== state.meId).map((p) => (
                <button key={p.id} className="btn ghost" disabled={tooLate} onClick={() => use(p.id)}>
                  {verb} {p.nickname}
                </button>
              ))}
            </div>
          ) : (
            <button className="btn danger big" disabled={tooLate} onClick={() => use()}>¡Usar ahora!</button>
          )}
        </Modal>
      )}
    </section>
  );
}

const SPIN_MS = 3200;

/** Ruleta que va frenando hasta pararse en la persona que ya ha elegido el servidor. */
function Roulette({ names, winner, sips }: { names: string[]; winner: string; sips: number }) {
  const [step, setStep] = useState(0);
  const steps = names.length * 3 + Math.max(0, names.indexOf(winner));
  const done = step >= steps;
  useEffect(() => {
    if (done) return;
    const id = setTimeout(() => setStep((s) => s + 1), 40 + 260 * (step / steps) ** 3);
    return () => clearTimeout(id);
  }, [step, steps, done]);

  return (
    <>
      <h2>🐶 Favorita de Rocío</h2>
      <Rocio pose="ruleta" size={160} />
      <div className={`roulette ${done ? 'done' : ''}`} aria-live="polite">{names[step % names.length]}</div>
      {done ? (
        <>
          <h2>{winner} bebe {sipsLabel(sips)}</h2>
        </>
      ) : (
        <p className="muted">Rocío está eligiendo…</p>
      )}
    </>
  );
}

/** La bomba: todo el mundo señala en secreto hasta que solo queda una persona. */
export function BombOverlay({ state, send }: { state: Snapshot; send: Send }) {
  const bomb = state.bomb;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const running = bomb?.loserId === null;

  useEffect(() => {
    if (running) navigator.vibrate?.([300, 100, 300]);
  }, [running, bomb?.stage]);
  useEffect(() => {
    if (!bomb || running) return;
    const id = setTimeout(() => setDismissed(bomb.id), 8000);
    return () => clearTimeout(id);
  }, [bomb?.id, running]);

  if (!bomb || dismissed === bomb.id || (!running && bomb.ageMs > 10_000)) return null;
  const name = (id: string) => state.players.find((p) => p.id === id)?.nickname ?? 'alguien';

  return (
    <div className={`paused alarm ${running ? 'live' : ''}`} role="alertdialog" aria-label="Bomba sorpresa">
      <div className="card">
        {running ? (
          <>
            <Rocio pose="bomba" size={140} />
            <h2>💣 {bomb.stage === 1 ? '¡Bomba sorpresa!' : '¡Empate! Desempate'}</h2>
            <p className="muted">Señala en secreto. La persona más votada bebe.</p>
            {bomb.canVote && !bomb.voted ? (
              <div className="stack full">
                {bomb.candidateIds.map((id) => (
                  <button key={id} className="btn ghost" onClick={() => send('bomb:vote', { bombId: bomb.id, targetId: id })}>
                    {name(id)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="pulse">🤫 Esperando al resto…</p>
            )}
            <p><strong>{bomb.votedCount}</strong> de {bomb.voterCount} han votado</p>
            <div className="fuse">
              <div key={`${bomb.id}:${bomb.stage}`} style={{ animationDuration: `${BOMB_MS}ms`, animationDelay: `${bomb.remainingMs - BOMB_MS}ms` }} />
            </div>
          </>
        ) : (
          <>
            <span className="big-emoji">💥</span>
            <h2>{bomb.loserId ? `${name(bomb.loserId)} bebe ${sipsLabel(bomb.sips)}` : 'La bomba no explota'}</h2>
            <button className="btn primary" onClick={() => setDismissed(bomb.id)}>Vale</button>
          </>
        )}
      </div>
    </div>
  );
}

/** Pantalla que salta a todos con un poder o un evento. */
export function PowerOverlay({ state, send }: { state: Snapshot; send: Send }) {
  const event = state.event;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const running = event?.kind === 'button' && event.loserIds === null;
  const key = event && `${event.id}:${running}`;
  const spinning = event?.kind === 'favorite' && event.ageMs < SPIN_MS;

  // Los avisos se quitan solos; el botón se queda hasta que se resuelve.
  useEffect(() => {
    if (!key || running) return;
    const id = setTimeout(() => setDismissed(key), 8000);
    return () => clearTimeout(id);
  }, [key, running]);

  useEffect(() => {
    if (running) navigator.vibrate?.([200, 100, 200]);
  }, [running]);

  if (!event || dismissed === key || (!running && !spinning && event.ageMs > 10_000)) return null;
  if (state.bomb && state.bomb.loserId === null) return null;

  const name = (id: string | null) => state.players.find((p) => p.id === id)?.nickname ?? 'alguien';
  const actor = event.actorId === state.meId ? 'Tú' : name(event.actorId);
  const mustTap = running && event.participantIds.includes(state.meId) && !event.tappedIds.includes(state.meId);

  return (
    <div className={`paused alarm ${running ? 'live' : ''}`} role="alertdialog" aria-label="Poder activado">
      <div className="card">
        {event.kind === 'favorite' ? (
          <>
            <Roulette
              key={event.id}
              names={event.participantIds.map(name)}
              winner={name(event.targetId)}
              sips={event.sips}
            />
            <button className="btn primary" onClick={() => setDismissed(key)}>Vale</button>
          </>
        ) : running ? (
          <>
            <h2>🚨 ¡BOTÓN DE EMERGENCIA!</h2>
            <p className="muted">
              {actor} lo {actor === 'Tú' ? 'has' : 'ha'} activado. El último en pulsar bebe.
            </p>
            {mustTap ? (
              <>
                <Rocio pose="boton" size={110} />
                <button className="big-red" onClick={() => send('button:tap', { eventId: event.id })}>¡PULSA!</button>
              </>
            ) : (
              <Rocio pose="boton" />
            )}
            <p><strong>{event.tappedIds.length}</strong> de {event.participantIds.length} han pulsado</p>
            <div className="fuse"><div key={event.id} style={{ animationDuration: `${BUTTON_MS}ms`, animationDelay: `${event.remainingMs - BUTTON_MS}ms` }} /></div>
          </>
        ) : (
          <>
            {/* Un servidor sin actualizar no manda ilustración. */}
            <Rocio pose={event.kind === 'chaos' ? 'caos' : event.kind === 'button' ? 'boton' : (event.art ?? 'brindis')} />
            {event.kind === 'notice' && <h2>{event.text}</h2>}
            {event.kind === 'chaos' && (
              <>
                <h2>🌪️ ¡Caos absoluto!</h2>
                <p>Durante las próximas 3 preguntas se bebe el doble.</p>
              </>
            )}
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
