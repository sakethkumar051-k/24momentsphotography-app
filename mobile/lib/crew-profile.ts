export function crewRoleLabel(role: string | undefined): string {
  switch (role) {
    case 'photographer': return 'Photographer';
    case 'videographer': return 'Videographer';
    case 'team_lead': return 'Team lead';
    case 'editor': return 'Editor';
    default: return 'Crew member';
  }
}

export function formatCrewRating(rating: { average?: number; count?: number } | null | undefined): string {
  const average = rating?.average;
  if (typeof average !== 'number' || !Number.isFinite(average) || average <= 0 || rating?.count === 0) {
    return '—';
  }
  return average.toFixed(1);
}
