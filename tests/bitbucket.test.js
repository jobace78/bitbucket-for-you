import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RejectedTokenError, UnavailableError, createClient } from '../src/bitbucket.js';

const ANA = { display_name: 'Ana Ruiz', uuid: '{ana}' };
const API = 'https://api.bitbucket.org';
const INTERNAL = '/!api/internal/workspaces/acme/pullrequests';
const ME = { display_name: 'Sam Vidal', uuid: '{me}' };
const OWNER = { display_name: 'Olga Prat', uuid: '{owner}' };
const SHOP = '/2.0/repositories/acme/shop/pullrequests';

const commit = (hash, ...parents) => ({ hash, parents: parents.map((parent) => ({ hash: parent })) });
const mine = (uuid) => `/2.0/workspaces/acme/pullrequests/${uuid}`;
const push = (hash, date) => ({ update: { author: OWNER, date, source: { commit: { hash } } } });

/** A fake Bitbucket. Each route is a body, a number to answer with that status, or a text that is not JSON. */
function bitbucket(routes) {
  const all = {
    '/2.0/user': ME,
    '/2.0/user/workspaces': { values: [{ workspace: { slug: 'acme' } }] },
    [INTERNAL]: { values: [] },
    [mine('{me}')]: { values: [] },
    ...routes,
  };
  const calls = [];
  const fetch = async (address, options) => {
    const url = new URL(address);
    const path = decodeURIComponent(url.pathname) + (url.searchParams.has('page') ? `?page=${url.searchParams.get('page')}` : '');
    const answer = all[path] ?? 404;

    calls.push({ options, path, url });

    if (typeof answer === 'number') {
      return new Response('{}', { status: answer });
    }

    return typeof answer === 'string' ? new Response(answer) : Response.json(answer);
  };

  return { calls, client: createClient({ email: 'sam@example.com', fetch, token: 'secret' }) };
}

/** As the internal route lists it: without the repository nor the commits in destination and source. */
function pullRequest(id, values = {}) {
  return {
    author: OWNER,
    comment_count: 0,
    created_on: '2026-03-01T08:00:00+00:00',
    destination: {},
    id,
    links: { html: { href: `https://bitbucket.org/acme/shop/pull-requests/${id}` } },
    participants: [{ role: 'REVIEWER', state: null, user: ME }, { role: 'PARTICIPANT', state: null, user: ANA }],
    source: {},
    title: `Title ${id}`,
    updated_on: '2026-03-02T08:00:00+00:00',
    ...values,
  };
}

test('a pull request becomes the shape the rules use, with the token only in the header', async () => {
  const { calls, client } = bitbucket({ [INTERNAL]: { values: [pullRequest(7)] }, [`${SHOP}/7/activity`]: { values: [] } });
  const { complete, pullRequests: [{ version, ...found }], user } = await client.load();

  assert.equal(complete, true);
  assert.deepEqual(user, { id: '{me}', name: 'Sam Vidal' });
  assert.deepEqual(found, {
    author: { id: '{owner}', name: 'Olga Prat' },
    createdOn: '2026-03-01T08:00:00+00:00',
    events: [],
    id: 7,
    repository: 'shop',
    reviewers: [{ id: '{me}', name: 'Sam Vidal', state: null }],
    title: 'Title 7',
    url: 'https://bitbucket.org/acme/shop/pull-requests/7',
  });
  assert.ok(version);
  for (const { options, url } of calls) {
    assert.equal(url.origin, API);
    assert.equal(options.headers.Authorization, `Basic ${btoa('sam@example.com:secret')}`);
    assert.ok(!url.href.includes('secret'));
  }
});

test('the question to the internal route is for open pull requests reviewed by the user', async () => {
  const { calls, client } = bitbucket({});

  await client.load();
  assert.equal(calls.find((call) => call.path === INTERNAL).url.searchParams.get('q'), 'state="OPEN" AND reviewers.uuid="{me}"');
});

test('pages are followed, and a pull request listed twice appears once', async () => {
  const { client } = bitbucket({
    [INTERNAL]: { next: `${API}${INTERNAL}?page=2`, values: [pullRequest(1)] },
    [`${INTERNAL}?page=2`]: { values: [pullRequest(2)] },
    [mine('{me}')]: { values: [pullRequest(2)] },
    [`${SHOP}/1/activity`]: { values: [] },
    [`${SHOP}/2/activity`]: { values: [] },
  });

  assert.deepEqual((await client.load()).pullRequests.map((found) => found.id).sort(), [1, 2]);
});

test('comments, replies, approvals and requests for changes become events', async () => {
  const { client } = bitbucket({
    [INTERNAL]: { values: [pullRequest(7)] },
    [`${SHOP}/7/activity`]: {
      values: [
        { approval: { date: 'd5', user: ANA } },
        { changes_requested: { date: 'd4', user: ME } },
        { comment: { created_on: 'd3', deleted: false, parent: { id: 1 }, user: OWNER } },
        { comment: { created_on: 'd2', deleted: false, user: ME } },
        { comment: { created_on: 'd1', deleted: true, user: ME } },
        { comment: { created_on: 'd1', pending: true, user: ME } },
        push('aaa', 'd0'),
      ],
    },
  });

  assert.deepEqual((await client.load()).pullRequests[0].events, [
    { by: '{ana}', kind: 'approval', on: 'd5' },
    { by: '{me}', kind: 'changes_requested', on: 'd4' },
    { by: '{owner}', kind: 'reply', on: 'd3' },
    { by: '{me}', kind: 'comment', on: 'd2' },
  ]);
});

test('a push counts on the day of the push; one that only merges the destination is a merge', async () => {
  const { client } = bitbucket({
    [INTERNAL]: { values: [pullRequest(7)] },
    [`${SHOP}/7/activity`]: {
      values: [
        push('ddd', '2026-03-05'), push('ccc', '2026-03-04'), push('bbb', '2026-03-03'), push('bbb', '2026-03-02'), push('aaa', '2026-03-01'),
      ],
    },
    [`${SHOP}/7/commits`]: {
      values: [commit('ddd000', 'ccc000', 'master2'), commit('ccc000', 'bbb000'), commit('bbb000', 'aaa000', 'master1'), commit('aaa000', 'base')],
    },
  });

  assert.deepEqual((await client.load()).pullRequests[0].events, [
    { by: '{owner}', kind: 'merge', on: '2026-03-02' },
    { by: '{owner}', kind: 'commit', on: '2026-03-04' },
    { by: '{owner}', kind: 'merge', on: '2026-03-05' },
  ]);
});

test('a rewritten branch counts as new commits', async () => {
  const { client } = bitbucket({
    [INTERNAL]: { values: [pullRequest(7)] },
    [`${SHOP}/7/activity`]: { values: [push('zzz', '2026-03-02'), push('aaa', '2026-03-01')] },
    [`${SHOP}/7/commits`]: { values: [commit('zzz000', 'base')] },
  });

  assert.equal((await client.load()).pullRequests[0].events[0].kind, 'commit');
});

test('without the internal route it asks for the authors it knows, and says the list may be incomplete', async () => {
  const { client } = bitbucket({
    [INTERNAL]: 404,
    [mine('{owner}')]: { values: [pullRequest(7)] },
    [`${SHOP}/7/activity`]: { values: [] },
  });
  const known = [{ author: { id: '{owner}' } }, { author: { id: '{owner}' } }, { author: { id: '{gone}' } }];
  const { complete, pullRequests } = await client.load(known);

  assert.equal(complete, false);
  assert.deepEqual(pullRequests.map((found) => found.id), [7]);
});

test('an internal route that answers something else is like one that is gone', async () => {
  for (const answer of [{ items: [] }, { values: [{ id: 7 }] }, '<!doctype html>']) {
    const { client } = bitbucket({
      [INTERNAL]: answer,
      [mine('{me}')]: { values: [pullRequest(7)] },
      [`${SHOP}/7/activity`]: { values: [] },
    });
    const { complete, pullRequests } = await client.load();

    assert.deepEqual([complete, pullRequests.map((found) => found.id)], [false, [7]]);
  }
});

test('a documented route that answers something else is not taken for an outage', async () => {
  const { client } = bitbucket({ [mine('{me}')]: { items: [] } });

  await assert.rejects(client.load(), (error) => !(error instanceof UnavailableError) && !(error instanceof RejectedTokenError));
});

test('a pull request that cannot be read is left out, and the list says it may be incomplete', async () => {
  const { client } = bitbucket({ [INTERNAL]: { values: [pullRequest(7), pullRequest(8)] }, [`${SHOP}/8/activity`]: { values: [] } });
  const { complete, pullRequests } = await client.load();

  assert.deepEqual([complete, pullRequests.map((found) => found.id)], [false, [8]]);
});

test('only the pull requests that changed are read again', async () => {
  const before = bitbucket({
    [INTERNAL]: { values: [pullRequest(7), pullRequest(8), pullRequest(9)] },
    [`${SHOP}/7/activity`]: { values: [] }, [`${SHOP}/8/activity`]: { values: [] }, [`${SHOP}/9/activity`]: { values: [] },
  });
  const { pullRequests } = await before.client.load();
  const after = bitbucket({
    [INTERNAL]: {
      values: [
        pullRequest(7),
        pullRequest(8, { comment_count: 1 }),
        pullRequest(9, { participants: [{ role: 'REVIEWER', state: 'approved', user: ME }] }),
      ],
    },
    [`${SHOP}/8/activity`]: { values: [] }, [`${SHOP}/9/activity`]: { values: [] },
  });

  assert.equal((await after.client.load(pullRequests)).pullRequests.length, 3);
  assert.deepEqual(after.calls.map((call) => call.path).filter((path) => path.endsWith('/activity')), [`${SHOP}/8/activity`, `${SHOP}/9/activity`]);
});

test('a token with odd characters is sent, not a crash', async () => {
  const client = createClient({ email: 'e', fetch: async () => new Response('{}', { status: 401 }), token: 'to…ken' });

  await assert.rejects(client.load(), RejectedTokenError);
});

test('a rejected token, or one without permissions, is told apart from an outage', async () => {
  const load = (routes) => bitbucket(routes).client.load();
  const offline = createClient({ email: 'e', fetch: async () => { throw new TypeError('network'); }, token: 't' });

  await assert.rejects(load({ '/2.0/user': 401 }), RejectedTokenError);
  await assert.rejects(load({ '/2.0/user': 403 }), RejectedTokenError);
  await assert.rejects(load({ [mine('{me}')]: 403 }), RejectedTokenError);
  await assert.rejects(load({ '/2.0/user': 503 }), UnavailableError);
  await assert.rejects(load({ [INTERNAL]: 503 }), UnavailableError);
  await assert.rejects(load({ [INTERNAL]: 429 }), UnavailableError);
  await assert.rejects(offline.load(), UnavailableError);
});
