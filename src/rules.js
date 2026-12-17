// Whose turn it is. No network and no page access: plain pull requests in, a board out.

import { AGE, COLUMN, EVENT, REVIEWER_STATE, STATUS } from './kinds.js';

const AGING_DAYS = 1;
const ANSWERS = new Set([EVENT.COMMENT, EVENT.REPLY]);
const ASLEEP_DAYS = 30;
const CHIP_ORDER = [STATUS.CHANGES, STATUS.APPROVED, STATUS.COMMENTED, STATUS.NONE];
const COLUMN_IDS = [COLUMN.REVIEW, COLUMN.ONGOING, COLUMN.AGAIN, COLUMN.MERGE];
const DAYS_PER_MONTH = 30;
const DAY_MILLIS = 86_400_000;
const HOUR_MILLIS = 3_600_000;
const MINUTE_MILLIS = 60_000;
const MONTHS_PER_YEAR = 12;
const OVERDUE_DAYS = 7;

/** The four columns with their cards. Cards that nobody has moved for a long time go apart, in asleep. */
export function boardOf(pullRequests, userId, { longestFirst = false, now, search = '', texts }) {
  const direction = longestFirst ? 1 : -1;
  const cards = pullRequests
    .map((pullRequest) => cardOf(pullRequest, userId, { now, texts }))
    .filter((card) => matches(card, search))
    .sort((a, b) => direction * (Date.parse(a.since) - Date.parse(b.since)));

  return COLUMN_IDS.map((id) => {
    const own = cards.filter((card) => card.column === id);

    return {
      ...texts.columns[id],
      asleep: own.filter((card) => card.asleep),
      cards: own.filter((card) => !card.asleep),
      count: own.length,
      id,
    };
  });
}

/** What one pull request shows: its column, who it waits for and since when. */
export function cardOf(pullRequest, userId, { now, texts }) {
  const own = pullRequest.author.id === userId;
  const reviews = pullRequest.reviewers.map((reviewer) => reviewOf(pullRequest, reviewer));
  const turn = turnOf(pullRequest, reviews, texts);
  const mine = own
    ? ownTurnOf(turn, reviews, texts)
    : reviewerTurnOf(pullRequest, reviews.find((review) => review.id === userId), texts);
  const { label = false, since, state } = { ...turn, ...mine };
  const waiting = now.getTime() - Date.parse(since);

  return {
    age: ageOf(waiting),
    asleep: waiting > ASLEEP_DAYS * DAY_MILLIS,
    chips: chipsOf(reviews, userId),
    column: turn.column,
    label,
    own,
    pullRequest,
    since,
    state,
    waiting: waitingText(since, now),
    waitsForUser: mine !== null,
  };
}

/** First letter of the first and of the last word. */
export function initialsOf(name) {
  const words = name.split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;

  return ends.map((word) => [...word][0].toUpperCase()).join('') || '?';
}

/** "15 h", "12 d", "1 y 1 m 10 d": months of 30 days, and parts at zero are left out. */
export function waitingText(since, now) {
  const elapsed = Math.max(0, now.getTime() - Date.parse(since));
  const days = Math.floor(elapsed / DAY_MILLIS);
  const months = Math.floor(days / DAYS_PER_MONTH);

  if (elapsed < HOUR_MILLIS) {
    return `${Math.floor(elapsed / MINUTE_MILLIS)} min`;
  }
  if (elapsed < DAY_MILLIS) {
    return `${Math.floor(elapsed / HOUR_MILLIS)} h`;
  }

  return [[Math.floor(months / MONTHS_PER_YEAR), 'y'], [months % MONTHS_PER_YEAR, 'm'], [days % DAYS_PER_MONTH, 'd']]
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}`)
    .join(' ');
}

function ageOf(waitingMillis) {
  if (waitingMillis >= OVERDUE_DAYS * DAY_MILLIS) {
    return AGE.OVERDUE;
  }

  return waitingMillis >= AGING_DAYS * DAY_MILLIS ? AGE.AGING : AGE.RECENT;
}

function chipsOf(reviews, userId) {
  const rank = (review) => (review.id === userId ? -1 : CHIP_ORDER.indexOf(review.status));

  return [...reviews]
    .sort((a, b) => rank(a) - rank(b))
    .map(({ name, status }) => ({ initials: initialsOf(name), name, status }));
}

function earliest(dates) {
  return dates.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
}

function latest(dates) {
  return dates.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}

/** Whether every word of the search is in what the card shows of its pull request and its people. */
function matches(card, search) {
  const { author, id, repository, title } = card.pullRequest;
  const text = plain([`${repository} #${id}`, title, author.name, ...card.chips.map(({ name }) => name)].join(' '));

  return plain(search).split(/\s+/).every((word) => text.includes(word));
}

function namesOf(people) {
  return people.map((person) => person.name);
}

/** What the user has to do with their own pull request, or null if it is not their turn. */
function ownTurnOf(turn, reviews, texts) {
  const open = reviews.filter((review) => review.openSince);
  const requesting = open.filter((review) => review.status === STATUS.CHANGES);

  if (turn.column === COLUMN.MERGE) {
    return {};
  }
  if (requesting.length > 0) {
    return { label: true, state: texts.requested(namesOf(requesting)) };
  }
  if (open.length > 0) {
    return { label: true, state: texts.commented(namesOf(open)) };
  }

  return null;
}

/** Without capitals nor accents. */
function plain(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** What the user has to look at again as a reviewer, or null if it is not their turn. */
function reviewerTurnOf(pullRequest, review, texts) {
  const { name } = pullRequest.author;

  if (!review?.answeredOn) {
    return null;
  }

  return {
    label: true,
    since: review.answeredOn,
    state: review.newCommits ? texts.pushed(name) : texts.replied(name, review.comments),
  };
}

/**
 * Where the conversation with one reviewer stands. openSince is their oldest ask without an answer; answeredOn is the
 * answer to their last ask, only when none is open, or the push that reset their approval.
 */
function reviewOf(pullRequest, reviewer) {
  const events = [...pullRequest.events].sort((a, b) => Date.parse(a.on) - Date.parse(b.on));
  const approvedOn = events.findLast((event) => event.by === reviewer.id && event.kind === EVENT.APPROVAL)?.on;
  const isAfter = (event, on) => Date.parse(event.on) > Date.parse(on);
  // Pushes of other people count, they help the author; those of the reviewer do not answer the reviewer.
  const isPush = (event) => event.kind === EVENT.COMMIT && event.by !== reviewer.id;
  const isAnswer = (event) => isPush(event) || (event.by === pullRequest.author.id && ANSWERS.has(event.kind));
  const isAsk = (event) => event.by === reviewer.id
    && (event.kind === EVENT.COMMENT
      || (event.kind === EVENT.CHANGES_REQUESTED && reviewer.state === REVIEWER_STATE.CHANGES_REQUESTED))
    && (!approvedOn || isAfter(event, approvedOn));
  const asks = events.filter(isAsk);
  const answerTo = (ask) => events.find((event) => isAnswer(event) && isAfter(event, ask.on));
  const lastAsk = asks.at(-1);
  const openAsk = asks.find((ask) => !answerTo(ask));
  // Some repositories reset the approvals at every push, also when it only merges the destination branch.
  const resetOn = approvedOn && !lastAsk && reviewer.state !== REVIEWER_STATE.APPROVED
    ? events.find((event) => [EVENT.COMMIT, EVENT.MERGE].includes(event.kind) && isAfter(event, approvedOn))?.on
    : undefined;
  const talked = events.some((event) => event.by === reviewer.id && [EVENT.COMMENT, EVENT.REPLY].includes(event.kind));

  return {
    answeredOn: lastAsk && !openAsk ? answerTo(lastAsk).on : resetOn,
    approvedOn,
    comments: asks.filter((ask) => ask.kind === EVENT.COMMENT).length,
    id: reviewer.id,
    name: reviewer.name,
    newCommits: Boolean(resetOn) || (Boolean(lastAsk) && events.some((event) => isPush(event) && isAfter(event, lastAsk.on))),
    openSince: openAsk?.on,
    status: statusOf(reviewer.state, talked),
  };
}

function statusOf(state, talked) {
  if (state === REVIEWER_STATE.APPROVED) {
    return STATUS.APPROVED;
  }
  if (state === REVIEWER_STATE.CHANGES_REQUESTED) {
    return STATUS.CHANGES;
  }

  return talked ? STATUS.COMMENTED : STATUS.NONE;
}

/** The column, and who everybody is waiting for. */
function turnOf(pullRequest, reviews, texts) {
  const approved = reviews.filter((review) => review.status === STATUS.APPROVED);
  const open = reviews.filter((review) => review.openSince);
  const requesting = reviews.filter((review) => review.status === STATUS.CHANGES);
  const answered = requesting.length > 0 ? requesting : reviews.filter((review) => review.answeredOn);

  if (open.length > 0) {
    return {
      column: COLUMN.ONGOING,
      since: earliest(open.map((review) => review.openSince)),
      state: open.some((review) => review.status === STATUS.CHANGES) ? texts.authorChanges : texts.authorAnswer,
    };
  }
  if (requesting.length > 0 || (answered.length > 0 && approved.length === 0)) {
    return {
      column: COLUMN.AGAIN,
      since: earliest(answered.map((review) => review.answeredOn ?? pullRequest.createdOn)),
      state: texts.reviewAgain(namesOf(answered)),
    };
  }
  if (approved.length > 0) {
    return {
      column: COLUMN.MERGE,
      since: latest(approved.map((review) => review.approvedOn ?? pullRequest.createdOn)),
      state: texts.approvedBy(namesOf(approved)),
    };
  }

  return { column: COLUMN.REVIEW, since: pullRequest.createdOn, state: texts.firstReview };
}
