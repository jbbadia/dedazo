import type { PlayerView, RoomState } from '../../../shared/types.ts';
import type { Send } from '../net/useGame.ts';
import { Avatar } from './Avatar.tsx';
import { ConfirmButton } from './Modal.tsx';

export function PlayerList({ state, send, detail }: {
  state: RoomState;
  send: Send;
  detail?: (p: PlayerView) => { text: string; done: boolean };
}) {
  const amHost = state.meId === state.hostId;
  return (
    <ul className="player-list">
      {state.players.map((p) => {
        const info = detail?.(p);
        return (
          <li key={p.id} className={p.connected ? '' : 'offline'}>
            <Avatar index={p.avatar} />
            <div className="player-info">
              <strong>
                {p.nickname}
                {p.id === state.meId && <em> (tú)</em>}
                {p.isHost && <span title="Administrador"> 👑</span>}
              </strong>
              <small>
                <span className={`dot ${p.connected ? 'on' : ''}`} />
                {p.connected ? 'Conectado' : 'Sin conexión'}
              </small>
            </div>
            {info && <span className={`badge ${info.done ? 'done' : ''}`}>{info.text}</span>}
            {amHost && p.id !== state.meId && (
              <ConfirmButton
                className="icon-btn"
                label={`Expulsar a ${p.nickname}`}
                title={`¿Expulsar a ${p.nickname}?`}
                message="No podrá volver a entrar con ese nombre. Si no quieres que regrese con otro, cambia después la contraseña."
                confirmLabel="Expulsar"
                onConfirm={() => send('player:kick', { playerId: p.id })}
              >
                ✕
              </ConfirmButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}
