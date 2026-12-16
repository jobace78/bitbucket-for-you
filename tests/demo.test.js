import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_USER_ID, demoPullRequests } from '../src/demo.js';
import { boardOf } from '../src/rules.js';
import { TEXTS } from '../src/texts.js';

const NOW = new Date('2026-03-31T12:00:00Z');

test('the demo shows every case of the board', () => {
  const board = boardOf(demoPullRequests(NOW), DEMO_USER_ID, { now: NOW, texts: TEXTS.es });
  const cards = board.flatMap((column) => [...column.cards, ...column.asleep]);
  const states = cards.map((card) => card.state).join('\n');

  assert.deepEqual(board.map((column) => [column.id, column.count]), [['review', 2], ['ongoing', 10], ['again', 8], ['merge', 4]]);
  assert.equal(board[1].asleep.length, 3);
  assert.ok(cards.some((card) => card.age === 'overdue' && !card.asleep));
  assert.deepEqual(cards.filter((card) => card.own).map((card) => card.column).sort(), ['merge', 'ongoing']);
  for (const text of [
    'Aprobado por', 'Esperando a que', 'Esperando cambios del autor', 'Esperando la primera revisión',
    'Esperando respuesta del autor', 'ha respondido a tus', 'ha subido cambios tras tu revisión', 'lo revisen', 'pide cambios',
  ]) {
    assert.ok(states.includes(text), text);
  }
});
