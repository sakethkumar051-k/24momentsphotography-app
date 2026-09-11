/**
 * Optional reviewer-email helper. The app no longer has an in-app checkout,
 * so this is only a hint for sandbox copy — not payment authority.
 */
function parseList(raw?: string | null): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isReviewerAccount(email?: string | null): boolean {
  if (!email) return false;
  return parseList(process.env.EXPO_PUBLIC_REVIEWER_EMAILS).includes(
    email.trim().toLowerCase(),
  );
}
