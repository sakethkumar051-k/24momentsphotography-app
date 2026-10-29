/** Work surfaces follow every assignment capability, independently of the primary role. */
export function crewWorkCapabilities(role?: string, capabilities: readonly string[] = []) {
  const roles = new Set([role, ...capabilities]);
  return {
    edits: roles.has('editor'),
    shoots: ['photographer', 'videographer', 'team_lead'].some(value => roles.has(value)),
  };
}
