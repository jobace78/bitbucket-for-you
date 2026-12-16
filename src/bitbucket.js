// Reads the open pull requests of a user from Bitbucket. Read only: it sends GET requests and nothing else.

import { EVENT } from './kinds.js';

const ACTIVITY_FIELDS = [
  'next',
  'values.approval.date',
  'values.approval.user.uuid',
  'values.changes_requested.date',
  'values.changes_requested.user.uuid',
  'values.comment.created_on',
  'values.comment.deleted',
  'values.comment.parent.id',
  'values.comment.pending',
  'values.comment.user.uuid',
  'values.update.author.uuid',
  'values.update.date',
  'values.update.source.commit.hash',
].join(',');
const API = 'https://api.bitbucket.org';
const COMMIT_FIELDS = 'next,values.hash,values.parents.hash';
const PAGE_SIZE = 50;
const SIMULTANEOUS = 6;
const TIMEOUT_MILLIS = 30_000;

/** Bitbucket does not accept the token, or the token lacks permissions. */
export class RejectedTokenError extends Error {}

/** Bitbucket does not answer, or not as expected. It may work later. */
export class UnavailableError extends Error {}

/** One resource that this user cannot read. The rest of the list is still good. */
class ForbiddenError extends Error {}

/** Bitbucket answers, but not what this module understands. */
class UnexpectedAnswerError extends Error {}

export function createClient({ deletedUser, email, fetch = globalThis.fetch.bind(globalThis), token }) {
  const headers = { Accept: 'application/json', Authorization: `Basic ${base64(`${email}:${token}`)}` };

  async function get(url) {
    let response;

    try {
      response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', headers, signal: AbortSignal.timeout(TIMEOUT_MILLIS),
      });
    } catch (error) {
      throw new UnavailableError('Bitbucket does not answer', { cause: error });
    }
    if (response.status === 401) {
      throw new RejectedTokenError('Bitbucket rejects the token');
    }
    if ([400, 403, 404, 410].includes(response.status)) {
      throw new ForbiddenError(`HTTP ${response.status}`);
    }
    if (!response.ok) {
      throw new UnavailableError(`HTTP ${response.status}`);
    }
    try {
      return await response.json();
    } catch (error) {
      throw error instanceof SyntaxError
        ? new UnexpectedAnswerError('not JSON', { cause: error })
        : new UnavailableError('The answer was cut', { cause: error });
    }
  }

  async function getAll(path, parameters) {
    const values = [];
    let url = `${API}${path}?${new URLSearchParams({ pagelen: PAGE_SIZE, ...parameters })}`;

    while (url) {
      const page = await get(url);

      if (!Array.isArray(page?.values)) {
        throw new UnexpectedAnswerError('no list of values');
      }
      values.push(...page.values);
      url = page.next;
    }

    return values;
  }

  async function getUserAndWorkspaces() {
    try {
      const [user, access] = await Promise.all([get(`${API}/2.0/user`), getAll('/2.0/user/workspaces')]);

      return { user: personOf(user), workspaces: access.map(({ workspace }) => workspace.slug) };
    } catch (error) {
      throw error instanceof ForbiddenError ? new RejectedTokenError('The token lacks permissions', { cause: error }) : error;
    }
  }

  /** The pull requests of one workspace; complete is false when the internal route does not work. */
  async function listWorkspace(workspace, user, knownAuthors) {
    const byAuthor = (author, parameters) => getAll(
      `/2.0/workspaces/${encodeURIComponent(workspace)}/pullrequests/${encodeURIComponent(author)}`,
      { fields: '+values.participants', ...parameters },
    );
    const q = `state="OPEN" AND reviewers.uuid="${user.id}"`;
    const own = await byAuthor(user.id);

    try {
      // Not documented: Bitbucket has no public request for "pull requests where I am a reviewer".
      const toReview = await getAll(
        `/!api/internal/workspaces/${encodeURIComponent(workspace)}/pullrequests`,
        { fields: '+values.participants', q },
      );

      if (!toReview.every(isPullRequest)) {
        throw new UnexpectedAnswerError('not pull requests');
      }

      return { complete: true, found: [...own, ...toReview] };
    } catch (error) {
      if (!(error instanceof ForbiddenError || error instanceof UnexpectedAnswerError)) {
        throw error;
      }

      const lists = await mapWithLimit(knownAuthors, (author) => orNull(byAuthor(author, { q })));

      return { complete: false, found: [...own, ...lists.flatMap((list) => list ?? [])] };
    }
  }

  /**
   * The open pull requests that the user wrote or reviews. Those in previous that have not changed are not read again.
   * complete is false when some may be missing.
   */
  async function load(previous = []) {
    const previousByUrl = new Map(previous.map((pullRequest) => [pullRequest.url, pullRequest]));
    const { user, workspaces } = await getUserAndWorkspaces();
    const authors = [...new Set(previous.map((pullRequest) => pullRequest.author.id))].filter((id) => id !== user.id);
    const lists = await mapWithLimit(workspaces, (workspace) => orNull(listWorkspace(workspace, user, authors)));
    const readable = lists.filter(Boolean);

    if (workspaces.length > 0 && readable.length === 0) {
      throw new RejectedTokenError('The token cannot read pull requests');
    }

    const rawByUrl = new Map(readable.flatMap((list) => list.found).map((raw) => [raw.links.html.href, raw]));
    const pullRequests = await mapWithLimit(
      [...rawByUrl],
      ([url, raw]) => orNull(read(raw, previousByUrl.get(url))),
    );

    return {
      complete: lists.every((list) => list?.complete) && pullRequests.every(Boolean),
      pullRequests: pullRequests.filter(Boolean),
      user,
    };
  }

  /** Deleted accounts have no user in the answers. */
  function personOf(user) {
    return { id: user?.uuid ?? '', name: user?.display_name ?? deletedUser };
  }

  async function read(raw, previous) {
    // The internal route leaves destination and source empty: the address is the only place with the repository.
    const [, workspace, repository] = new URL(raw.links.html.href).pathname.split('/');
    const path = `/2.0/repositories/${workspace}/${repository}/pullrequests/${raw.id}`;
    const reviewers = raw.participants.filter((participant) => participant.role === 'REVIEWER');
    const version = JSON.stringify([
      raw.updated_on, raw.comment_count, reviewers.map(({ state, user }) => [user.uuid, state]),
    ]);

    if (previous?.version === version) {
      return previous;
    }

    const activity = await getAll(`${path}/activity`, { fields: ACTIVITY_FIELDS });
    const pushes = pushesOf(activity);
    const commits = pushes.length > 0 ? await getAll(`${path}/commits`, { fields: COMMIT_FIELDS }) : [];

    return {
      author: personOf(raw.author),
      createdOn: raw.created_on,
      events: [
        ...activity.map(eventOf).filter(Boolean),
        ...pushes.map(({ by, from, on, to }) => ({ by, kind: onlyMerges(from, to, commits) ? EVENT.MERGE : EVENT.COMMIT, on })),
      ],
      id: raw.id,
      repository,
      reviewers: reviewers.map(({ state, user }) => ({ ...personOf(user), state: state ?? null })),
      title: raw.title,
      url: raw.links.html.href,
      version,
    };
  }

  return { load };
}

/** btoa alone fails with anything outside Latin-1. */
function base64(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

function eventOf({ approval, changes_requested: request, comment }) {
  if (approval) {
    return { by: approval.user?.uuid, kind: EVENT.APPROVAL, on: approval.date };
  }
  if (request) {
    return { by: request.user?.uuid, kind: EVENT.CHANGES_REQUESTED, on: request.date };
  }
  if (comment && !comment.deleted && !comment.pending) {
    return { by: comment.user?.uuid, kind: comment.parent ? EVENT.REPLY : EVENT.COMMENT, on: comment.created_on };
  }

  return null;
}

/** Whether an answer of the internal route has what this module reads. */
function isPullRequest(raw) {
  return Boolean(raw?.id && raw.links?.html?.href && Array.isArray(raw.participants));
}

async function mapWithLimit(items, run) {
  const queue = items.entries();
  const results = [];

  await Promise.all(Array.from({ length: SIMULTANEOUS }, async () => {
    for (const [index, item] of queue) {
      results[index] = await run(item);
    }
  }));

  return results;
}

/** Whether going from one commit to another only added merges of the destination branch. */
function onlyMerges(from, to, commits) {
  let hash = to;

  while (!sameCommit(hash, from)) {
    const commit = commits.find((candidate) => sameCommit(candidate.hash, hash));

    if (!commit || commit.parents.length < 2) {
      return false;
    }
    hash = commit.parents[0].hash;
  }

  return true;
}

async function orNull(promise) {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return null;
    }
    throw error;
  }
}

/** The updates that moved the branch. The other ones changed the title, the reviewers or the destination. */
function pushesOf(activity) {
  const updates = activity
    .map(({ update }) => update)
    .filter((update) => update?.source?.commit)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  return updates
    .map((update, index) => ({
      by: update.author?.uuid,
      from: updates[index - 1]?.source.commit.hash,
      on: update.date,
      to: update.source.commit.hash,
    }))
    .filter(({ from, to }) => from && !sameCommit(from, to));
}

/** Bitbucket gives short hashes in some answers and full ones in others. */
function sameCommit(a, b) {
  return a.startsWith(b) || b.startsWith(a);
}
