/**
 * Inventory row comments: a thread is open when someone has commented since
 * an admin last resolved it. A new comment after a resolve reopens it.
 * Shared by the API (counts, resolve guard) and the UI. Import-free.
 */
export const COMMENT_MAX_LENGTH = 500;

export function isThreadOpen(
  latestCommentAt: Date | string | null | undefined,
  resolvedAt: Date | string | null | undefined,
): boolean {
  if (!latestCommentAt) return false;
  if (!resolvedAt) return true;
  return new Date(latestCommentAt).getTime() > new Date(resolvedAt).getTime();
}
