import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boardOf, cardOf, initialsOf, waitingText } from '../src/rules.js';
import { TEXTS } from '../src/texts.js';

const ANA = { id: 'ana', name: 'Ana Ruiz' };
const BEN = { id: 'ben', name: 'Ben Costa' };
const ME = { id: 'me', name: 'Sam Vidal' };
const NOW = new Date('2026-03-31T12:00:00Z');
const OPTIONS = { now: NOW, texts: TEXTS.es };
const OWNER = { id: 'owner', name: 'Olga Prat' };

/** An event that happened the given hours before NOW. */
function event(by, kind, hoursAgo) {
  return { by: by.id, kind, on: timeAt(hoursAgo) };
}

/** A pull request opened 100 hours ago; states maps reviewer id to state. */
function pullRequest({ author = OWNER, createdHoursAgo = 100, events = [], id = 1, states = {} } = {}) {
  const reviewers = [ME, ANA, BEN]
    .filter((person) => person.id !== author.id)
    .map((person) => ({ ...person, state: states[person.id] ?? null }));

  return { author, createdOn: timeAt(createdHoursAgo), events, id, repository: 'shop', reviewers, title: 'x', url: 'x' };
}

function read(values) {
  const { column, label, since, state, waitsForUser } = cardOf(pullRequest(values), ME.id, OPTIONS);

  return { column, label, since, state, waitsForUser };
}

function timeAt(hoursAgo) {
  return new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();
}

test('nobody has answered: waits for the first review since it was opened', () => {
  assert.deepEqual(read({}), {
    column: 'review', label: false, since: timeAt(100), state: 'Esperando la primera revisión', waitsForUser: false,
  });
});

test('changes requested and no answer: waits for changes since the oldest open ask', () => {
  const events = [event(ANA, 'changes_requested', 50), event(BEN, 'comment', 40)];

  assert.deepEqual(read({ events, states: { ana: 'changes_requested' } }), {
    column: 'ongoing', label: false, since: timeAt(50), state: 'Esperando cambios del autor', waitsForUser: false,
  });
});

test('only comments and no answer: waits for an answer', () => {
  assert.deepEqual(read({ events: [event(ANA, 'comment', 50)] }), {
    column: 'ongoing', label: false, since: timeAt(50), state: 'Esperando respuesta del autor', waitsForUser: false,
  });
});

test('every ask answered: waits for the reviewers that requested changes, since the oldest answer', () => {
  const events = [
    event(BEN, 'comment', 60), event(ANA, 'changes_requested', 50), event(OWNER, 'commit', 30), event(OWNER, 'reply', 20),
  ];

  assert.deepEqual(read({ events, states: { ana: 'changes_requested' } }), {
    column: 'again', label: false, since: timeAt(30), state: 'Esperando a que Ana Ruiz lo revise otra vez', waitsForUser: false,
  });
});

test('two reviewers to look again are both named', () => {
  const events = [event(BEN, 'comment', 60), event(ANA, 'comment', 50), event(OWNER, 'reply', 20)];

  assert.equal(read({ events }).state, 'Esperando a que Ana Ruiz y Ben Costa lo revisen otra vez');
});

test('approved: waits for the merge since the last approval', () => {
  const events = [event(ANA, 'approval', 50), event(BEN, 'approval', 40)];

  assert.deepEqual(read({ events, states: { ana: 'approved', ben: 'approved' } }), {
    column: 'merge', label: false, since: timeAt(40), state: 'Aprobado por Ana Ruiz y Ben Costa', waitsForUser: false,
  });
});

test('an approval closes the previous asks of that reviewer', () => {
  const events = [event(ANA, 'comment', 50), event(ANA, 'approval', 40)];

  assert.equal(read({ events, states: { ana: 'approved' } }).column, 'merge');
});

test('an approval that a push has reset: waits for that reviewer since the push, also if it only merges', () => {
  for (const kind of ['commit', 'merge']) {
    const events = [event(ANA, 'approval', 50), event(OWNER, kind, 30), event(OWNER, 'commit', 20)];

    assert.deepEqual(read({ events }), {
      column: 'again', label: false, since: timeAt(30), state: 'Esperando a que Ana Ruiz lo revise otra vez', waitsForUser: false,
    });
  }
});

test('a push has reset the approval of the user: waits for the user', () => {
  const events = [event(ME, 'approval', 50), event(OWNER, 'merge', 30)];

  assert.deepEqual(read({ events }), {
    column: 'again', label: true, since: timeAt(30), state: 'Olga Prat ha subido cambios tras tu revisión', waitsForUser: true,
  });
});

test('a reset approval does not open again the asks that it closed', () => {
  const events = [event(ANA, 'comment', 60), event(ANA, 'approval', 50), event(OWNER, 'merge', 30)];

  assert.equal(read({ events }).column, 'again');
});

test('an approval withdrawn without a push leaves the pull request waiting for a review', () => {
  assert.equal(read({ events: [event(ANA, 'approval', 50)] }).column, 'review');
});

test('a reply of a reviewer does not give the turn back to the author', () => {
  const events = [event(ANA, 'comment', 50), event(OWNER, 'reply', 40), event(ANA, 'reply', 30)];

  assert.equal(read({ events }).column, 'again');
});

test('merging the destination branch is not an answer', () => {
  const events = [event(ANA, 'comment', 50), event(OWNER, 'merge', 40)];

  assert.equal(read({ events }).column, 'ongoing');
});

test('a push of the reviewer does not answer their own comment; one of somebody else does', () => {
  const commented = event(ME, 'comment', 50);

  assert.deepEqual(read({ events: [commented, event(ME, 'commit', 40)] }), {
    column: 'ongoing', label: false, since: timeAt(50), state: 'Esperando respuesta del autor', waitsForUser: false,
  });
  assert.equal(
    read({ events: [commented, event(ME, 'commit', 40), event(OWNER, 'reply', 30)] }).state,
    'Olga Prat ha respondido a tu comentario',
  );
  assert.equal(read({ events: [commented, event(ANA, 'commit', 40)] }).column, 'again');
});

test('a withdrawn request for changes leaves the pull request waiting for a review', () => {
  const events = [event(ANA, 'changes_requested', 50), event(OWNER, 'commit', 40)];

  assert.equal(read({ events }).column, 'review');
});

test('comments of people who are not reviewers do not count', () => {
  assert.equal(read({ events: [event({ id: 'bot' }, 'comment', 50)] }).column, 'review');
});

test('the author pushed changes after the review of the user', () => {
  const events = [event(ME, 'changes_requested', 50), event(OWNER, 'commit', 30)];

  assert.deepEqual(read({ events, states: { me: 'changes_requested' } }), {
    column: 'again', label: true, since: timeAt(30), state: 'Olga Prat ha subido cambios tras tu revisión', waitsForUser: true,
  });
});

test('the author only replied to the comments of the user', () => {
  const one = [event(ME, 'comment', 50), event(OWNER, 'reply', 30)];

  assert.equal(read({ events: one }).state, 'Olga Prat ha respondido a tu comentario');
  assert.equal(read({ events: [event(ME, 'comment', 51), ...one] }).state, 'Olga Prat ha respondido a tus 2 comentarios');
});

test('it waits for the user even if the ask of another reviewer is still open', () => {
  const events = [event(ME, 'comment', 50), event(OWNER, 'reply', 30), event(ANA, 'comment', 10)];

  assert.deepEqual(read({ events }), {
    column: 'ongoing', label: true, since: timeAt(30), state: 'Olga Prat ha respondido a tu comentario', waitsForUser: true,
  });
});

test('a new comment of the user gives the turn back to the author', () => {
  const events = [event(ME, 'comment', 50), event(OWNER, 'reply', 30), event(ME, 'comment', 10)];

  assert.deepEqual(read({ events }), {
    column: 'ongoing', label: false, since: timeAt(10), state: 'Esperando respuesta del autor', waitsForUser: false,
  });
});

test('own pull request approved: waits for the user, without label', () => {
  const events = [event(ANA, 'approval', 40)];

  assert.deepEqual(read({ author: ME, events, states: { ana: 'approved' } }), {
    column: 'merge', label: false, since: timeAt(40), state: 'Aprobado por Ana Ruiz', waitsForUser: true,
  });
});

test('own pull request with an open ask: waits for the user', () => {
  const events = [event(ANA, 'changes_requested', 40), event(BEN, 'comment', 30)];

  assert.deepEqual(read({ author: ME, events, states: { ana: 'changes_requested' } }), {
    column: 'ongoing', label: true, since: timeAt(40), state: 'Ana Ruiz pide cambios', waitsForUser: true,
  });
  assert.equal(read({ author: ME, events: [events[1]] }).state, 'Ben Costa ha comentado');
});

test('chips: the user first, then by what each reviewer did', () => {
  const events = [event(BEN, 'changes_requested', 40), event(ANA, 'reply', 30)];
  const card = cardOf(pullRequest({ events, states: { ben: 'changes_requested' } }), ME.id, OPTIONS);

  assert.deepEqual(card.chips, [
    { initials: 'SV', name: 'Sam Vidal', status: 'none' },
    { initials: 'BC', name: 'Ben Costa', status: 'changes' },
    { initials: 'AR', name: 'Ana Ruiz', status: 'commented' },
  ]);
});

test('recent below 1 day, aging from 1 day and overdue from 7', () => {
  const ages = [23, 24, 167, 168].map((createdHoursAgo) => cardOf(pullRequest({ createdHoursAgo }), ME.id, OPTIONS).age);

  assert.deepEqual(ages, ['recent', 'aging', 'aging', 'overdue']);
});

test('asleep after 30 days, in every column and also when it waits for the user', () => {
  const asleep = (values) => {
    const { asleep: isAsleep, column } = cardOf(pullRequest({ createdHoursAgo: 1000, ...values }), ME.id, OPTIONS);

    return [column, isAsleep];
  };
  const answered = [event(ME, 'comment', 900), event(OWNER, 'reply', 800)];
  const approved = [event(ANA, 'approval', 800)];

  assert.equal(cardOf(pullRequest({ createdHoursAgo: 720 }), ME.id, OPTIONS).asleep, false);
  assert.equal(cardOf(pullRequest({ createdHoursAgo: 721 }), ME.id, OPTIONS).asleep, true);
  assert.deepEqual(asleep({ events: [event(ANA, 'comment', 800)] }), ['ongoing', true]);
  assert.deepEqual(asleep({ events: answered }), ['again', true]);
  assert.deepEqual(asleep({ author: ME, events: approved, states: { ana: 'approved' } }), ['merge', true]);
});

test('board: four columns, sorted by waiting time, asleep apart but counted', () => {
  const all = [[1, 5], [2, 50], [3, 20], [4, 900], [5, 800]].map(([id, createdHoursAgo]) => pullRequest({ createdHoursAgo, id }));
  const ids = (cards) => cards.map((card) => card.pullRequest.id);
  const longest = boardOf(all, ME.id, { ...OPTIONS, longestFirst: true });
  const shortest = boardOf(all, ME.id, OPTIONS);

  assert.deepEqual(longest.map((column) => [column.id, column.count]), [['review', 5], ['ongoing', 0], ['again', 0], ['merge', 0]]);
  assert.deepEqual([ids(longest[0].cards), ids(longest[0].asleep)], [[2, 3, 1], [4, 5]]);
  assert.deepEqual([ids(shortest[0].cards), ids(shortest[0].asleep)], [[1, 3, 2], [5, 4]]);
});

test('search: by repository, number, title and people, without accents or capitals, and every word has to be there', () => {
  const pullRequests = [
    { ...pullRequest({ id: 12 }), title: 'fix: renovar la página' },
    { ...pullRequest({ author: BEN, id: 7 }), repository: 'mobile-app', title: 'feat: maps' },
  ];
  const found = (search) => {
    const [{ asleep, cards, count }] = boardOf(pullRequests, ME.id, { ...OPTIONS, search });
    const ids = [...cards, ...asleep].map((card) => card.pullRequest.id).sort();

    assert.equal(count, ids.length);

    return ids.join(' ');
  };

  assert.equal(found(' '), '12 7');
  assert.equal(found('#12'), '12');
  assert.equal(found('mobile'), '7');
  assert.equal(found('PAGINA'), '12');
  assert.equal(found('olga'), '12');
  assert.equal(found('anä'), '12 7');
  assert.equal(found('ana maps'), '7');
  assert.equal(found('ana nothing'), '');
});

test('waiting time', () => {
  const hours = [0, 59 / 60, 1, 23.9, 24, 29 * 24, 30 * 24, 61 * 24, 360 * 24, 370 * 24, 400 * 24];
  const texts = hours.map((count) => waitingText(timeAt(count), NOW));

  assert.deepEqual(texts, [
    '0 min', '59 min', '1 h', '23 h', '1 d', '29 d', '1 m', '2 m 1 d', '1 y', '1 y 10 d', '1 y 1 m 10 d',
  ]);
});

test('initials: first and last word', () => {
  assert.deepEqual(['Ana', 'Ana Ruiz', 'Iñaki de la Élite', ' '].map(initialsOf), ['A', 'AR', 'IÉ', '?']);
});
