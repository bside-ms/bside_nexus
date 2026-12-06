// Shared by server and browser.

// An invitation that is not accepted within this time expires.
export const INVITATION_VALIDITY_DAYS = 30;

// Queued or processing for this long counts as aborted (e.g. after a restart) and may be retried.
export const INVITATION_STUCK_AFTER_MS = 10 * 60 * 1000;
