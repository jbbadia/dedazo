import { useState, type FormEvent } from 'react';
import { LIMITS } from '../../../shared/constants.ts';
import { isRocio, normalizeAccess, type RocioKind, validateNickname } from '../../../shared/validation.ts';
import { Modal } from '../components/Modal.tsx';
import { WakingHint } from '../components/WakingHint.tsx';
import { readInvite } from '../lib/share.ts';
import { savedSession } from '../lib/storage.ts';
import type { Send } from '../net/useGame.ts';

export function Home({ send, online }: { send: Send; online: boolean }) {
  const invite = readInvite();
  const [tab, setTab] = useState<'join' | 'create'>(invite.code || location.hash !== '#crear' ? 'join' : 'create');
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState(normalizeAccess(invite.code));
  const [password, setPassword] = useState(normalizeAccess(invite.password));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [askRocio, setAskRocio] = useState(false);
  const last = savedSession.last();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void enter();
  };

  const enter = async (rocio?: RocioKind) => {
    const name = validateNickname(nickname);
    if (!name.ok) return setError(name.error);
    if (tab === 'join' && (code.length !== LIMITS.codeLength || password.length !== LIMITS.passwordLength)) {
      return setError(`El código y la contraseña tienen ${LIMITS.codeLength} caracteres.`);
    }
    setError('');
    // Con un nombre de Rocío hay que aclarar cuál es antes de entrar.
    if (!rocio && isRocio(name.value)) return setAskRocio(true);
    setAskRocio(false);
    setBusy(true);
    const reply =
      tab === 'create'
        ? await send('room:create', { nickname: name.value, rocio })
        : await send('room:join', { code, password, nickname: name.value, rocio });
    setBusy(false);
    if (reply.ok) history.replaceState(null, '', import.meta.env.BASE_URL);
    else setError(reply.error);
  };

  const rejoin = async () => {
    const session = savedSession.resumeLast();
    if (!session) return;
    setBusy(true);
    const reply = await send('session:resume', { token: session.token });
    if (!reply.ok && reply.code === 'SESSION_INVALID') savedSession.clear();
    setBusy(false);
  };

  return (
    <main className="home">
      <header className="hero">
        <h1>
          <img
            className="hero-logo"
            src={`${import.meta.env.BASE_URL}logo.webp`}
            width={1000}
            height={1000}
            alt="Rociobable: ¿Quién es más probable que…?"
          />
        </h1>
        <p className="muted">Escribid las preguntas, votad en secreto y que beba quien salga 🍻</p>
      </header>

      <section className="card">
        {last && (
          <button className="resume" onClick={rejoin} disabled={busy || !online}>
            <span>
              Volver a la sala <strong>{last.code}</strong> como <strong>{last.nickname}</strong>
            </span>
            <span aria-hidden>→</span>
          </button>
        )}
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={tab === 'join'} onClick={() => { setTab('join'); setError(''); }}>
            Unirme
          </button>
          <button role="tab" aria-selected={tab === 'create'} onClick={() => { setTab('create'); setError(''); }}>
            Crear sala
          </button>
        </div>

        <form onSubmit={submit} className="stack">
          {tab === 'join' && (
            <div className="row two">
              <label>
                Código
                <input
                  className="access"
                  value={code}
                  onChange={(e) => setCode(normalizeAccess(e.target.value).slice(0, LIMITS.codeLength))}
                  placeholder="ABC234"
                  autoComplete="off"
                  autoCapitalize="characters"
                />
              </label>
              <label>
                Contraseña
                <input
                  className="access"
                  value={password}
                  onChange={(e) => setPassword(normalizeAccess(e.target.value).slice(0, LIMITS.passwordLength))}
                  placeholder="••••••"
                  autoComplete="off"
                  autoCapitalize="characters"
                />
              </label>
            </div>
          )}
          <label>
            Tu nombre
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Como te llaman tus amigos"
              maxLength={LIMITS.nicknameMax}
              autoComplete="nickname"
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary big" disabled={busy || !online}>
            {!online ? 'Conectando…' : tab === 'create' ? 'Crear sala privada' : 'Entrar en la sala'}
          </button>
          {!online && <WakingHint />}
        </form>
      </section>

      {askRocio && (
        <Modal title="¿Rocío perra o humana?" onClose={() => setAskRocio(false)}>
          <div className="stack">
            <button className="btn primary big" onClick={() => enter('perra')}>🐶 Perra</button>
            <button className="btn ghost big" onClick={() => enter('humana')}>🧍 Humana</button>
          </div>
        </Modal>
      )}
    </main>
  );
}
