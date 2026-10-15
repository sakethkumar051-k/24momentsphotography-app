export async function readReviewerStudio(studioRef) {
  const snapshot = await studioRef.get();
  if (!snapshot.exists) {
    throw new Error('Create the real studio profile before seeding the reviewer account');
  }
  return snapshot.data();
}

export function reviewerPassword(projectId, configuredPassword) {
  const password = configuredPassword?.trim();
  if (password) return password;
  if (projectId?.startsWith('demo-')) return 'Review24m!';
  throw new Error('Set a private REVIEWER_PASSWORD before seeding the reviewer account');
}
