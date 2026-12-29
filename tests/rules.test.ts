import assert from 'node:assert/strict';
import { test } from 'node:test';
import { powersFor } from '../shared/constants.ts';
import { finalStats, shuffle, tally } from '../server/src/game/rules.ts';
import { QUESTION_BANK, randomQuestion } from '../client/src/lib/questionBank.ts';
import { comparisonKey, isRocio, rocioName, validateNickname, validateQuestion } from '../shared/validation.ts';

const people = ['Carlos', 'Pablo', 'Marcos'].map((nickname, i) => ({ id: nickname, nickname, avatar: i, status: 'active' as const }));
const votes = (c: number, p: number, m: number) => [
  ...Array(c).fill('Carlos'), ...Array(p).fill('Pablo'), ...Array(m).fill('Marcos'),
];

test('recuento con porcentajes como en el ejemplo', () => {
  const result = tally(people, votes(5, 2, 1));
  assert.deepEqual(result.winnerIds, ['Carlos']);
  assert.deepEqual(result.ranking.map((r) => [r.nickname, r.votes, r.percent]), [
    ['Carlos', 5, 62.5], ['Pablo', 2, 25], ['Marcos', 1, 12.5],
  ]);
});

test('empates y rondas sin votos', () => {
  assert.deepEqual(tally(people, votes(2, 2, 0)).winnerIds, ['Carlos', 'Pablo']);
  assert.deepEqual(tally(people, []).winnerIds, []);
});

test('estadísticas finales', () => {
  const rounds = [
    { position: 1, text: 'a', result: tally(people, votes(2, 1, 0)) },
    { position: 2, text: 'b', result: tally(people, votes(3, 0, 0)) },
    { position: 3, text: 'c', result: tally(people, votes(0, 1, 1)) },
    { position: 4, text: 'sin jugar', result: null },
  ];
  const stats = finalStats(people, rounds, 4);
  assert.equal(stats.roundsPlayed, 3);
  assert.equal(stats.totalVotes, 8);
  assert.equal(stats.tiedRounds, 1);
  assert.equal(stats.mostVoted?.text, 'b');
  assert.deepEqual(stats.topPlayerIds, ['Carlos']);
  assert.deepEqual(stats.standings.map((s) => [s.nickname, s.votes, s.roundsWon]), [
    ['Carlos', 5, 2], ['Pablo', 2, 1], ['Marcos', 1, 1],
  ]);
});

test('poderes por jugador según las preguntas', () => {
  assert.deepEqual([12, 20, 32, 40, 80].map((rounds) => powersFor(0, rounds)), [2, 3, 4, 5, 5]);
  assert.equal(powersFor(1, 80), 1);
});

test('barajar conserva cada elemento una sola vez', () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  assert.deepEqual(shuffle(items).sort((a, b) => a - b), items);
});

test('las preguntas se normalizan y se detectan duplicadas', () => {
  const clean = (s: string) => {
    const r = validateQuestion(s);
    assert.ok(r.ok, s);
    return r.value;
  };
  assert.equal(clean('  ¿Quién es más probable que   se case primero??  '), 'se case primero');
  assert.equal(comparisonKey(clean('Se CASE, primero')), comparisonKey(clean('se casé primero')));
  assert.notEqual(comparisonKey('cumpla un año'), comparisonKey('cumpla un ano'));
  for (const bad of ['', '   ', '??', '¿Quién es más probable que?', 'x'.repeat(200)]) {
    assert.equal(validateQuestion(bad).ok, false, bad);
  }
});

test('nombres', () => {
  assert.equal(validateNickname(' A ').ok, false);
  assert.equal(validateNickname(42).ok, false);
  assert.deepEqual(validateNickname('  Ana\u200b  María '), { ok: true, value: 'Ana María' });
});

test('nombres de Rocío', () => {
  for (const name of ['Rocío', 'ROCIO', 'rocíoo', 'Roci', 'Rocy', 'Rochi', 'Rocito', 'Rosío', 'Chío', 'R0c1o', 'Rocío99', 'La Rocío 🐶', 'Rocío (perra)']) {
    assert.ok(isRocio(name), name);
  }
  for (const name of ['Rosa', 'Rosi', 'Rocco', 'Roberto', 'Ramiro', 'Rocinante']) assert.ok(!isRocio(name), name);
  assert.equal(rocioName('Rocío', 'perra'), 'Rocío (perra)');
  assert.equal(rocioName('Rocío (perra)', 'humana'), 'Rocío (humana)');
});

test('banco de preguntas', () => {
  const all = Object.values(QUESTION_BANK).flatMap((c) => c.questions);
  for (const q of all) assert.deepEqual(validateQuestion(q), { ok: true, value: q }, q);
  assert.equal(new Set(all.map(comparisonKey)).size, all.length, 'sin repetidas');
  assert.ok(QUESTION_BANK.picante.questions.includes(randomQuestion('picante', [])));
  assert.equal(randomQuestion('picante', [...QUESTION_BANK.picante.questions]), '');
});
