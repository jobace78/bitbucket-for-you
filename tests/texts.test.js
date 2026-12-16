import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { TEXTS, textsFor } from '../src/texts.js';

/** Every key of a language with the type of its value: { 'columns.again.name': 'string', ... } */
function shapeOf(texts, prefix = '') {
  return Object.fromEntries(Object.entries(texts).flatMap(([key, value]) => (
    typeof value === 'object' ? Object.entries(shapeOf(value, `${prefix}${key}.`)) : [[`${prefix}${key}`, typeof value]]
  )));
}

test('every language has the same texts', () => {
  for (const texts of Object.values(TEXTS)) {
    assert.deepEqual(shapeOf(texts), shapeOf(TEXTS.en));
  }
});

test('every text that the page asks for exists', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const keys = [...html.matchAll(/data-text="([^"]+)"/g)].map(([, key]) => key);

  assert.ok(keys.length > 0);
  assert.deepEqual(keys.filter((key) => typeof TEXTS.en.page[key] !== 'string'), []);
});

test('the language is the first one of the browser that exists, or English', () => {
  assert.equal(textsFor(['es-ES', 'en']).language, 'es');
  assert.equal(textsFor(['fr-FR', 'es', 'en']).language, 'es');
  assert.equal(textsFor(['en-GB', 'es']).language, 'en');
  assert.equal(textsFor(['de']).language, 'en');
});

test('plurals', () => {
  const { en, es } = TEXTS;

  assert.deepEqual([en.days(1), en.days(2), es.days(1), es.days(2)], ['1 day', '2 days', '1 día', '2 días']);
  assert.equal(en.replied('Ana', 1), 'Ana replied to your comment');
  assert.equal(en.replied('Ana', 3), 'Ana replied to your 3 comments');
  assert.equal(en.reviewAgain(['Ana', 'Ben']), 'Waiting for Ana and Ben to review it again');
  assert.equal(es.reviewAgain(['Ana', 'Ben']), 'Esperando a que Ana y Ben lo revisen otra vez');
});
