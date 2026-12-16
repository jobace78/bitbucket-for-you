// Invented pull requests, to look at the page without an account.

import { EVENT, REVIEWER_STATE } from './kinds.js';

export const DEMO_USER_ID = 'alex';

const HOUR_MILLIS = 3_600_000;
const KINDS = {
  A: EVENT.APPROVAL, C: EVENT.CHANGES_REQUESTED, c: EVENT.COMMENT, m: EVENT.MERGE, p: EVENT.COMMIT, r: EVENT.REPLY,
};
const PEOPLE = {
  alex: 'Alex Serra',
  bruno: 'Bruno Lima',
  carla: 'Carla Montes de Oca Rivas',
  dario: 'Darío Puig',
  elena: 'Elena Fuster Vidal',
  farid: 'Farid Haddad',
  greta: 'Greta Lindqvist',
};
// repository, number, title, author, hours since it was opened, reviewers, and what happened: "<who> <kind> <hours ago>"
const PULL_REQUESTS = [
  ['web-storefront', 412, 'feat(cart): keep the cart when the session expires', 'bruno', 15, 'alex dario', ''],
  ['web-storefront', 415, 'test: run the checkout tests side by side', 'greta', 4, 'alex bruno carla', ''],

  ['payments-service', 88, 'fix: retry the refund when the bank answers with a timeout', 'dario', 52, 'alex bruno carla elena farid', 'bruno c 40, alex C 26'],
  ['web-storefront', 398, 'feat(search): filter the results by availability', 'elena', 90, 'alex bruno carla dario farid', 'farid A 60, bruno C 21, dario C 18'],
  ['infrastructure-live-environments', 231, 'feat: create the staging database from the last backup', 'carla', 70, 'alex bruno dario farid', 'bruno C 17, alex C 16'],
  ['payments-service', 91, 'refactor: move the currency rules to their own module', 'farid', 30, 'alex bruno elena', 'bruno c 3'],
  ['web-storefront', 407, 'feat(account): let customers download their invoices', 'alex', 48, 'bruno dario greta', 'greta c 9, bruno C 6'],
  ['docker-images', 53, 'feat: scan the images and publish the report', 'greta', 60, 'alex bruno', 'alex c 31, alex c 31, alex c 30, alex c 30, greta r 5, bruno c 2'],
  ['docker-images', 54, 'chore: drop the images that nobody uses', 'greta', 50, 'alex bruno', 'bruno c 2'],
  ['build-tools', 2, 'build: publish the tools for arm64 too', 'bruno', 9600, 'alex', 'alex c 9500'],
  ['infrastructure-live-environments', 34, 'OPS-736 feat: add `management.conf` to every virtual host of the environments', 'farid', 5300, 'alex dario', 'alex C 5200'],
  ['payments-service', 15, 'feat: add the monthly settlement report', 'elena', 900, 'alex carla dario', 'dario c 850, carla c 840'],

  ['mobile-app', 140, 'fix: stop asking for the location at every start', 'bruno', 60, 'alex carla dario', 'alex C 50, bruno p 39'],
  ['web-storefront', 401, 'feat(checkout): pay with a saved card', 'bruno', 80, 'alex dario elena farid', 'dario c 55, alex C 52, bruno p 38, dario A 30'],
  ['mobile-app', 139, 'feat: show the delivery on the map', 'bruno', 75, 'alex carla', 'alex C 49, bruno r 40, bruno p 38'],
  ['payments-service', 84, 'feat: send the payment events to the warehouse', 'bruno', 100, 'alex greta', 'alex C 51, bruno p 37'],
  ['mobile-app', 121, 'feat: sign in with the fingerprint', 'dario', 400, 'alex bruno', 'bruno C 350, dario p 288'],
  ['web-storefront', 376, 'feat(catalog): read-only view for the support team', 'dario', 260, 'alex bruno carla elena', 'carla c 220, bruno C 200, dario p 175'],
  ['docker-images', 49, 'fix: use the same user in every image', 'greta', 40, 'alex bruno dario', 'bruno C 20, greta p 8'],
  ['web-storefront', 404, 'docs: explain how to add a new language', 'carla', 45, 'alex bruno dario elena', 'bruno C 22, dario C 20, carla p 3'],

  ['payments-service', 86, 'fix: round the taxes after adding them up', 'alex', 66, 'bruno carla dario farid', 'carla c 40, alex p 30, bruno A 3'],
  ['web-storefront', 409, 'refactor: split the product page into components', 'farid', 44, 'alex bruno carla dario', 'bruno A 15'],
  ['mobile-app', 142, 'fix: keep the notification settings after an update', 'bruno', 28, 'alex dario elena', 'dario A 5'],
  ['docker-images', 51, 'feat: tag the images with the commit', 'greta', 36, 'alex bruno dario', 'dario c 12, greta r 8, bruno A 3'],
];
const STATES = { A: REVIEWER_STATE.APPROVED, C: REVIEWER_STATE.CHANGES_REQUESTED };

/** The invented pull requests, with their dates counted back from now. */
export function demoPullRequests(now) {
  const timeAt = (hoursAgo) => new Date(now.getTime() - Number(hoursAgo) * HOUR_MILLIS).toISOString();

  return PULL_REQUESTS.map(([repository, id, title, author, openedHoursAgo, reviewers, history]) => {
    const steps = history.split(', ').filter(Boolean).map((step) => step.split(' '));
    const stateOf = (person) => STATES[steps.findLast(([who, kind]) => who === person && STATES[kind])?.[1]] ?? null;

    return {
      author: personOf(author),
      createdOn: timeAt(openedHoursAgo),
      events: steps.map(([who, kind, hoursAgo]) => ({ by: who, kind: KINDS[kind], on: timeAt(hoursAgo) })),
      id,
      repository,
      reviewers: reviewers.split(' ').map((person) => ({ ...personOf(person), state: stateOf(person) })),
      title,
      url: `https://example.com/${repository}/pull-requests/${id}`,
    };
  });
}

function personOf(id) {
  return { id, name: PEOPLE[id] };
}
