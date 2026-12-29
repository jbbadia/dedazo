import { useState, type FormEvent } from 'react';
import { LIMITS, QUESTION_PREFIX } from '../../../shared/constants.ts';
import { validateQuestion } from '../../../shared/validation.ts';
import { type Category, QUESTION_BANK, randomQuestion } from '../lib/questionBank.ts';
import type { Send, Snapshot } from '../net/useGame.ts';

export function Questions({ state, send }: { state: Snapshot; send: Send }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<Category>('todas');
  const { minQuestions } = state.settings;
  const mine = state.myQuestions;
  const missing = Math.max(0, minQuestions - mine.length);
  const full = mine.length >= LIMITS.questionsPerPlayerMax && !editing;

  const reset = () => {
    setText('');
    setEditing(null);
    setError('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const valid = validateQuestion(text);
    if (!valid.ok) return setError(valid.error);
    setBusy(true);
    const reply = editing
      ? await send('question:update', { id: editing, text: valid.value })
      : await send('question:add', { text: valid.value });
    setBusy(false);
    if (reply.ok) reset();
    else setError(reply.error);
  };

  const inspire = () => {
    setError('');
    setText(randomQuestion(category, [text, ...mine.map((q) => q.text)]));
  };

  return (
    <>
      <h2>Tus preguntas</h2>
      <div className="progress" aria-hidden>
        {Array.from({ length: minQuestions }, (_, i) => (
          <i key={i} className={i < mine.length ? 'on' : ''} />
        ))}
      </div>
      <p className="muted small">
        {mine.length} {mine.length === 1 ? 'escrita' : 'escritas'} ·{' '}
        {missing ? `${missing} para estar listo` : '¡ya estás listo! Puedes añadir más'} · solo tú las ves
      </p>

      <form onSubmit={submit} className="stack composer">
        <label>
          {QUESTION_PREFIX}…
          <textarea
            rows={2}
            value={text}
            maxLength={LIMITS.questionMax}
            disabled={full}
            placeholder="…se case primero?"
            onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!editing && (
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)} aria-label="Tipo de pregunta al azar">
            <option value="todas">🎲 De todo un poco</option>
            {Object.entries(QUESTION_BANK).map(([key, { label }]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        )}
        <div className="row">
          {editing ? (
            <button type="button" className="btn ghost small" onClick={reset}>Cancelar</button>
          ) : (
            <button type="button" className="btn ghost small" onClick={inspire} disabled={full}>🎲 Dame una</button>
          )}
          <button className="btn accent grow" disabled={busy || full || !text.trim()}>
            {editing ? 'Guardar cambios' : 'Añadir pregunta'}
          </button>
        </div>
      </form>

      <ol className="question-list">
        {[...mine].reverse().map((q) => (
          <li key={q.id} className={editing === q.id ? 'editing' : ''}>
            <p>…{q.text}?</p>
            <button
              className="icon-btn"
              aria-label="Editar"
              onClick={() => {
                setEditing(q.id);
                setText(q.text);
                setError('');
              }}
            >
              ✎
            </button>
            <button
              className="icon-btn"
              aria-label="Eliminar"
              onClick={() => {
                if (editing === q.id) reset();
                send('question:delete', { id: q.id });
              }}
            >
              🗑
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
