import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Logo } from '../components/Logo.tsx';
import { ConfirmButton, Modal } from '../components/Modal.tsx';
import { PlayerList } from '../components/PlayerList.tsx';
import { copyText, inviteLink } from '../lib/share.ts';
import type { Send, Snapshot } from '../net/useGame.ts';
import { forgetPowerReveal } from './Powers.tsx';
import { Questions } from './Questions.tsx';
import { Settings } from './Settings.tsx';

type Tab = 'players' | 'questions' | 'settings';

export function Lobby({ state, send, notify }: {
  state: Snapshot;
  send: Send;
  notify: (text: string, tone?: 'error' | 'info') => void;
}) {
  const [tab, setTab] = useState<Tab>('questions');
  const [starting, setStarting] = useState(false);
  const amHost = state.meId === state.hostId;
  const { minQuestions, maxPlayers } = state.settings;
  const mine = state.myQuestions.length;
  const missing = Math.max(0, minQuestions - mine);
  const readyCount = state.players.filter((p) => p.ready).length;

  useEffect(() => forgetPowerReveal(state.code), [state.code]);

  const start = async () => {
    setStarting(true);
    await send('game:start', {});
    setStarting(false);
  };

  return (
    <main className="lobby">
      <header className="topbar">
        <Logo />
        <ConfirmButton
          className="btn ghost small"
          title="¿Salir de la sala?"
          message={
            state.settings.allowRejoin
              ? 'Podrás volver a entrar con el mismo nombre.'
              : 'En esta sala no se puede volver a entrar después de salir.'
          }
          confirmLabel="Salir"
          onConfirm={() => send('room:leave', {})}
        >
          Salir
        </ConfirmButton>
      </header>

      <Invite state={state} send={send} notify={notify} />

      <nav className="segmented lobby-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'players'} onClick={() => setTab('players')}>
          Jugadores <span className="count">{state.players.length}</span>
        </button>
        <button role="tab" aria-selected={tab === 'questions'} onClick={() => setTab('questions')}>
          Preguntas <span className={`count ${missing ? 'warn' : 'done'}`}>{missing ? `${mine}/${minQuestions}` : '✓'}</span>
        </button>
        <button role="tab" aria-selected={tab === 'settings'} onClick={() => setTab('settings')}>
          Ajustes
        </button>
      </nav>

      <div className="lobby-grid" data-tab={tab}>
        <section className="card panel-players">
          <h2>
            Jugadores <span className="muted">{state.players.length}/{maxPlayers}</span>
          </h2>
          <p className="muted small">{readyCount} de {state.players.length} listos</p>
          <PlayerList
            state={state}
            send={send}
            detail={(p) => ({
              done: p.ready,
              text: p.ready ? `Listo · ${p.questionCount}` : `${p.questionCount}/${minQuestions}`,
            })}
          />
        </section>
        <section className="card panel-questions">
          <Questions state={state} send={send} />
        </section>
        <section className="card panel-settings">
          <Settings state={state} send={send} />
        </section>
      </div>

      <footer className="action-bar">
        {amHost ? (
          <>
            <p className="muted small">
              {state.startBlockers[0] ?? `Todo listo · ${state.totalQuestions} rondas`}
            </p>
            <button className="btn primary big" disabled={state.startBlockers.length > 0 || starting} onClick={start}>
              Empezar partida
            </button>
          </>
        ) : (
          <p className="muted">
            {missing
              ? `Te ${missing === 1 ? 'falta 1 pregunta' : `faltan ${missing} preguntas`}`
              : state.startBlockers.length
                ? '¡Listo! Esperando al resto…'
                : '¡Todos listos! El administrador dará el pistoletazo.'}
          </p>
        )}
      </footer>
    </main>
  );
}

function Invite({ state, send, notify }: { state: Snapshot; send: Send; notify: (t: string, tone?: 'error' | 'info') => void }) {
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState('');
  const link = inviteLink(state.code, state.password);
  const message = state.password
    ? `¡Juega conmigo a Rociobable! Sala ${state.code} · Contraseña ${state.password}\n${link}`
    : `¡Juega conmigo a Rociobable! Sala ${state.code} (pide la contraseña)\n${link}`;

  useEffect(() => {
    if (qrOpen) QRCode.toDataURL(link, { width: 560, margin: 2 }).then(setQr);
  }, [qrOpen, link]);

  const copy = async (text: string, done: string) =>
    notify((await copyText(text)) ? done : 'No se ha podido copiar.', 'info');

  const share = async () => {
    if (!navigator.share) return copy(message, 'Invitación copiada');
    await navigator.share({ text: message }).catch(() => {});
  };

  return (
    <section className="card invite">
      <div className="keys">
        <button className="key" onClick={() => copy(state.code, 'Código copiado')}>
          <small>Código</small>
          <strong>{state.code}</strong>
        </button>
        {state.password && (
          <button className="key alt" onClick={() => copy(state.password!, 'Contraseña copiada')}>
            <small>Contraseña</small>
            <strong>{state.password}</strong>
          </button>
        )}
      </div>
      <div className="row wrap">
        <button className="btn primary small" onClick={share}>Invitar amigos</button>
        <button className="btn ghost small" onClick={() => copy(message, 'Invitación copiada')}>Copiar datos</button>
        <button className="btn ghost small" onClick={() => setQrOpen(true)}>Código QR</button>
        {state.password && (
          <button className="btn ghost small" onClick={() => send('password:regenerate', {})}>
            Cambiar contraseña
          </button>
        )}
      </div>
      {qrOpen && (
        <Modal title="Escanea para entrar" onClose={() => setQrOpen(false)}>
          {qr && <img className="qr" src={qr} alt={`Código QR de la sala ${state.code}`} />}
          {['localhost', '127.0.0.1'].includes(location.hostname) && (
            <p className="form-error">
              Estás en «localhost»: para que otros móviles entren, abre la web con la IP de tu ordenador.
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
