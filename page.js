// The page: asks for the token, keeps the list up to date and draws it. What it shows is decided in src/rules.js.

import { RejectedTokenError, UnavailableError, createClient } from './src/bitbucket.js';
import { DEMO_USER_ID, demoPullRequests } from './src/demo.js';
import { boardOf } from './src/rules.js';
import { textsFor } from './src/texts.js';

const CHECK_EVERY_MILLIS = 60_000;
const CREDENTIALS_KEY = 'bitbucket-for-you.credentials';
const IS_DEMO = new URLSearchParams(location.search).has('demo');
const LIST_KEY = 'bitbucket-for-you.list';
const LONGEST_FIRST_KEY = 'bitbucket-for-you.longest-first';
const REFRESH_EVERY_MILLIS = 5 * 60_000;
const TEXTS = textsFor(navigator.languages);

const boardElement = document.getElementById('board');
const leaveButton = document.getElementById('leave');
const loginForm = document.getElementById('login');
const messageElement = document.getElementById('message');
const overviewElement = document.getElementById('overview');
const searchInput = document.getElementById('search');
const sortButton = document.getElementById('sort');
const titleElement = document.querySelector('h1');
let client = null;
let list = null;
let longestFirst = localStorage.getItem(LONGEST_FIRST_KEY) === 'true';
let openColumns = new Set();
let refreshing = null;
let searched = '';
let triedAt = 0;

function asleepElement(column, isOpen) {
  const details = element('details', { open: isOpen }, [
    element('summary', { textContent: TEXTS.stale, title: TEXTS.staleTooltip }),
    ...column.asleep.map(cardElement),
  ]);

  details.dataset.column = column.id;

  return details;
}

function cardElement(card) {
  const { author, id, repository, title, url } = card.pullRequest;
  const link = element('a', { href: url, rel: 'noopener noreferrer', target: '_blank', textContent: `${repository} #${id}` });
  const who = card.own ? element('span', { className: 'own', textContent: TEXTS.yours }) : author.name;
  const since = element('time', { className: card.age, dateTime: card.since, textContent: card.waiting });
  const turn = card.label ? [element('span', { className: 'turn', textContent: TEXTS.yourTurn })] : [];

  return element('article', { className: card.waitsForUser ? 'card waits-for-user' : 'card' }, [
    element('div', { className: 'top' }, [element('span', {}, [link, ' · ', who]), since]),
    element('h3', { textContent: title }),
    element('div', { className: 'state' }, [...turn, card.state]),
    element('div', { className: 'chips' }, card.chips.map(chipElement)),
  ]);
}

function chipElement({ initials, name, status }) {
  return element('i', { className: `chip ${status}`, textContent: initials, title: `${name}: ${TEXTS.page[status]}` });
}

function columnElement(column, isOpen) {
  return element('section', { className: 'column' }, [
    element('h2', { title: column.tooltip }, [
      element('span', { textContent: column.name }),
      element('span', { textContent: column.count }),
    ]),
    ...column.cards.map(cardElement),
    ...(column.asleep.length > 0 ? [asleepElement(column, isOpen)] : []),
  ]);
}

/** Draw the board again, keeping open the folded groups that were open. A search opens all of them while it lasts. */
function draw() {
  const search = searchInput.value.trim();
  const board = boardOf(list.pullRequests, list.user.id, { longestFirst, now: new Date(), search, texts: TEXTS });

  if (searched === '') {
    openColumns = new Set([...boardElement.querySelectorAll('details[open]')].map((details) => details.dataset.column));
  }
  searched = search;
  sortButton.textContent = `${TEXTS.waitingTime} ${longestFirst ? '↓' : '↑'}`;
  boardElement.replaceChildren(...board.map((column) => columnElement(column, search !== '' || openColumns.has(column.id))));
  loginForm.hidden = true;
  overviewElement.hidden = false;
  searchInput.hidden = false;
  sortButton.hidden = false;
}

/** Text only enters the page as text, never as HTML. */
function element(tag, properties = {}, children = []) {
  const node = Object.assign(document.createElement(tag), properties);

  node.append(...children);

  return node;
}

function leave() {
  client = null;
  list = null;
  localStorage.removeItem(CREDENTIALS_KEY);
  localStorage.removeItem(LIST_KEY);
  showLogin();
}

/** Ask Bitbucket again. An answer that arrives after leaving, or after changing the token, is ignored. */
async function refresh() {
  const asked = client;

  if (!asked || refreshing === asked) {
    return;
  }
  refreshing = asked;
  titleElement.className = 'refreshing';
  triedAt = Date.now();
  if (!list) {
    say(TEXTS.loading);
  }

  try {
    const loaded = await asked.load(list?.pullRequests);

    if (asked === client) {
      list = { ...loaded, loadedAt: Date.now() };
      localStorage.setItem(LIST_KEY, JSON.stringify(list));
      say(list.complete ? '' : TEXTS.incomplete);
      draw();
    }
  } catch (error) {
    if (asked === client) {
      sayError(error);
    }
  } finally {
    if (refreshing === asked) {
      refreshing = null;
      titleElement.className = '';
    }
  }
}

function refreshIfOld() {
  if (document.visibilityState === 'visible' && Date.now() - triedAt >= REFRESH_EVERY_MILLIS) {
    refresh();
  }
}

function say(text) {
  messageElement.hidden = text === '';
  messageElement.textContent = text;
}

function sayError(error) {
  console.error(error);
  if (error instanceof RejectedTokenError) {
    leave();
    say(TEXTS.rejected);
  } else if (!(error instanceof UnavailableError)) {
    say(TEXTS.unexpected(error.message));
  } else if (list) {
    draw();
    say(TEXTS.noAnswerSince(timeText(list.loadedAt)));
  } else {
    say(TEXTS.noAnswer);
  }
}

function showLogin() {
  leaveButton.hidden = true;
  loginForm.hidden = false;
  overviewElement.hidden = true;
  searchInput.hidden = true;
  searchInput.value = '';
  say('');
  sortButton.hidden = true;
  titleElement.className = '';
}

function start(credentials) {
  client = createClient({ ...credentials, deletedUser: TEXTS.deletedUser });
  leaveButton.hidden = false;
  loginForm.hidden = true;
  if (list) {
    draw();
  }
  refresh();
}

function timeText(time) {
  const date = new Date(time);
  const isToday = date.toDateString() === new Date().toDateString();
  const day = isToday ? {} : { day: 'numeric', month: 'long' };

  return date.toLocaleString(TEXTS.language, { ...day, hour: '2-digit', minute: '2-digit' });
}

leaveButton.addEventListener('click', () => {
  if (IS_DEMO) {
    location.assign(location.pathname);
  } else {
    leave();
  }
});

loginForm.addEventListener('submit', (event) => {
  const { email, token } = loginForm.elements;
  const credentials = { email: email.value.trim(), token: token.value.trim() };

  event.preventDefault();
  token.value = '';
  localStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
  start(credentials);
});

searchInput.addEventListener('input', draw);

sortButton.addEventListener('click', () => {
  longestFirst = !longestFirst;
  localStorage.setItem(LONGEST_FIRST_KEY, String(longestFirst));
  draw();
});

document.documentElement.lang = TEXTS.language;
searchInput.ariaLabel = TEXTS.search;
searchInput.placeholder = TEXTS.search;
for (const target of document.querySelectorAll('[data-text]')) {
  target.textContent = TEXTS.page[target.dataset.text];
}
if (IS_DEMO) {
  list = { pullRequests: demoPullRequests(new Date()), user: { id: DEMO_USER_ID } };
  leaveButton.hidden = false;
  leaveButton.textContent = TEXTS.leaveDemo;
  draw();
} else {
  const credentials = JSON.parse(localStorage.getItem(CREDENTIALS_KEY));

  leaveButton.textContent = TEXTS.leave;
  list = JSON.parse(localStorage.getItem(LIST_KEY));
  document.addEventListener('visibilitychange', refreshIfOld);
  // Another tab deleted or changed the token (the key is null when it cleared everything): do not go on with the old one.
  window.addEventListener('storage', ({ key }) => {
    if (key === CREDENTIALS_KEY || key === null) {
      location.reload();
    }
  });
  setInterval(refreshIfOld, CHECK_EVERY_MILLIS);
  if (credentials) {
    start(credentials);
  } else {
    showLogin();
  }
}
