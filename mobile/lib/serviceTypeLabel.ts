const labels: Record<string, string> = {
  birthday_pre_shoot: 'Birthday pre-shoot',
  birthday_shoot: 'Birthday shoot',
  cradle_shoot: 'Cradle shoot',
  wedding: 'Wedding Photography',
  portrait: 'Portrait Session',
  event: 'Event Coverage',
  corporate: 'Corporate Photography',
  maternity: 'Maternity Shoot',
  newborn: 'Newborn Photography',
  other: 'Custom Session',
  birthday: 'Birthday Photography',
  baby_shoot: 'Baby Shoot',
  pre_wedding: 'Pre Wedding',
};

/** Older bookings may contain service names from the studio's earlier catalog. */
export function serviceTypeLabel(type: string | null | undefined): string {
  if (!type) return 'Photography Session';
  return labels[type] ?? type.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
