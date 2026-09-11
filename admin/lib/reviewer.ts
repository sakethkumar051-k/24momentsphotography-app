const DEFAULT_REVIEWER_EMAILS = ['reviewer@24moments.app'];

function parseList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function reviewerEmails(): string[] {
  const fromEnv = parseList(process.env.REVIEWER_EMAILS);
  const merged = DEFAULT_REVIEWER_EMAILS.concat(fromEnv);
  return merged.filter((email, index) => merged.indexOf(email) === index);
}

export function isReviewerEmail(email?: string | null): boolean {
  if (!email) return false;
  return reviewerEmails().includes(email.trim().toLowerCase());
}
