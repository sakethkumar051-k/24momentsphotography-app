// Firebase signs a newly created user in before their Firestore profile exists.
// Keep auth guards from treating that short, local setup phase as an orphaned
// account. The flag never grants access; normal profile/rules checks still apply.
const pendingEmails = new Set<string>();
const normalize = (email: string) => email.trim().toLowerCase();

export function beginCustomerRegistration(email: string): () => void {
  const key = normalize(email);
  pendingEmails.add(key);
  return () => { pendingEmails.delete(key); };
}

export function isCustomerRegistrationPending(email: string | null | undefined): boolean {
  return !!email && pendingEmails.has(normalize(email));
}
