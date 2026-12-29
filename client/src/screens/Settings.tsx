import { LIMITS } from '../../../shared/constants.ts';
import type { RoomSettings } from '../../../shared/types.ts';
import type { Send, Snapshot } from '../net/useGame.ts';
import { TestSwitch } from './TestMode.tsx';

const TIMES = [0, 15, 30, 45, 60, 90, 120];
const range = ([min, max]: readonly [number, number]) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

export function Settings({ state, send }: { state: Snapshot; send: Send }) {
  const s = state.settings;
  const amHost = state.meId === state.hostId;
  const update = (patch: Partial<RoomSettings>) => send('settings:update', patch);

  const toggle = (key: 'allowSelfVote' | 'showWhoVoted' | 'allowRejoin' | 'drinkMode' | 'powers' | 'events', title: string, help: string) => (
    <label className="setting">
      <span>
        <strong>{title}</strong>
        <small>{help}</small>
      </span>
      <input type="checkbox" role="switch" checked={s[key]} disabled={!amHost} onChange={(e) => update({ [key]: e.target.checked })} />
    </label>
  );

  const select = (key: 'minQuestions' | 'maxPlayers' | 'voteTimeLimit' | 'sips' | 'powersPerPlayer', title: string, help: string, values: number[], format: (v: number) => string = String) => (
    <label className="setting">
      <span>
        <strong>{title}</strong>
        <small>{help}</small>
      </span>
      <select value={s[key]} disabled={!amHost} onChange={(e) => update({ [key]: Number(e.target.value) })}>
        {values.map((v) => (
          <option key={v} value={v}>{format(v)}</option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <h2>Ajustes de la sala</h2>
      {!amHost && <p className="muted small">Solo el administrador puede cambiarlos.</p>}
      {toggle('drinkMode', '🍻 Modo bebida', 'Bebe quien salga elegido.')}
      {s.drinkMode && select('sips', 'Tragos por ronda', 'Para cada persona elegida.', range(LIMITS.sipsRange))}
      {s.drinkMode && toggle('powers', '🚨 Poderes secretos', 'Cada jugador recibe varios, de un solo uso.')}
      {s.drinkMode && s.powers && select('powersPerPlayer', 'Poderes por jugador', 'Automático: más preguntas, más poderes (2 a 5).', [0, ...range([1, LIMITS.maxPowers])], (v) => (v ? String(v) : 'Auto'))}
      {s.drinkMode && toggle('events', '🎲 Eventos sorpresa', 'Ruleta, caos y bombas cuando menos lo esperas.')}
      {toggle('allowSelfVote', 'Voto a uno mismo', 'Permite señalarte a ti.')}
      {toggle('showWhoVoted', 'Mostrar quién ha votado', 'Nunca se revela a quién.')}
      {toggle('allowRejoin', 'Salir y volver a entrar', 'Un corte de conexión siempre se recupera.')}
      {select('minQuestions', 'Preguntas por jugador', 'Mínimo que escribe cada uno.', range(LIMITS.minQuestionsRange))}
      {select('maxPlayers', 'Máximo de jugadores', 'Tamaño de la sala.', range(LIMITS.maxPlayersRange))}
      {select('voteTimeLimit', 'Tiempo para votar', 'Al acabar se cierra la ronda.', TIMES, (v) => (v ? `${v} s` : 'Sin límite'))}
      <TestSwitch state={state} send={send} />
    </>
  );
}
