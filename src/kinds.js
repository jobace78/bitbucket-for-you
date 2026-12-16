// The closed sets that the modules share.

export const COLUMN = Object.freeze({ AGAIN: 'again', MERGE: 'merge', ONGOING: 'ongoing', REVIEW: 'review' });

export const EVENT = Object.freeze({
  APPROVAL: 'approval',
  CHANGES_REQUESTED: 'changes_requested',
  COMMENT: 'comment',
  COMMIT: 'commit',
  MERGE: 'merge',
  REPLY: 'reply',
});

/** What Bitbucket says of a reviewer. */
export const REVIEWER_STATE = Object.freeze({ APPROVED: 'approved', CHANGES_REQUESTED: 'changes_requested' });

/** What the chip of a reviewer shows. Also the names of its CSS class and of its text. */
export const STATUS = Object.freeze({ APPROVED: 'approved', CHANGES: 'changes', COMMENTED: 'commented', NONE: 'none' });
