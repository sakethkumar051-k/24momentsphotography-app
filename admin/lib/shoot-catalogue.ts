/** Keep admin and mobile catalogues in sync; quantities are requests, never prices. */
export const SERVICE_LABELS = { photography: 'Photography', videography: 'Videography', cinematic: 'Cinematic', candid: 'Candid', drone: 'Drone', led: 'LED', live: 'Live', album: 'Album' } as const;
export type ShootService = keyof typeof SERVICE_LABELS;
export type ServiceRequirements = Partial<Record<ShootService, number>>;
export type CoverageSide = 'bride' | 'groom' | 'both';
export const EVENT_LABELS = { engagement: 'Engagement', pre_wedding_shoot: 'Pre-wedding', haldi: 'Haldi', bachelor_party: 'Bachelor party', bride_to_be: 'Bride-to-be', groom_to_be: 'Groom-to-be', mehendi: 'Mehendi', sangeet: 'Sangeet', formalities: 'Formalities', pre_reception: 'Pre-reception', wedding: 'Wedding', vratham: 'Vratham', reception: 'Reception', post_wedding_shoot: 'Post-wedding shoot', other: 'Other special event' } as const;
export const SHOOT_LABELS = { wedding: 'Wedding', portrait: 'Portrait', event: 'Event', birthday_pre_shoot: 'Birthday pre-shoot', birthday_shoot: 'Birthday shoot', corporate: 'Corporate shoot', maternity: 'Maternity', newborn: 'Newborn', cradle_shoot: 'Cradle shoot', other: 'Other special event' } as const;
const all = Object.keys(SERVICE_LABELS) as ShootService[];
const presets: Record<string, ShootService[]> = {
 pre_wedding_shoot: ['cinematic','candid','drone','album'], sangeet: ['photography','videography','candid','cinematic','album'], formalities: ['photography','videography','candid','album'], vratham: ['photography','videography','cinematic','candid','album'], birthday_pre_shoot: ['photography','videography','album'], corporate: all.filter(s=>s!=='album'), cradle_shoot: all.filter(s=>s!=='album'), maternity: ['photography','videography'], newborn: ['photography','videography'],
};
export function servicesFor(type: string): ShootService[] { return presets[type] ?? all; }
export function validateRequirements(value: unknown): ServiceRequirements {
 if(value === undefined) return {};
 if(!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid service quantities');
 for(const [key,n] of Object.entries(value)) if(!Object.prototype.hasOwnProperty.call(SERVICE_LABELS,key) || typeof n !== 'number' || !Number.isInteger(n) || n<0 || n>99) throw new Error('Service quantities must be whole numbers from 0 to 99');
 return {...value} as ServiceRequirements;
}
export function validateCoverageSide(value: unknown): CoverageSide | undefined {
 if(value === undefined) return undefined;
 if(value !== 'bride' && value !== 'groom' && value !== 'both') throw new Error('Invalid coverage side');
 return value;
}
export function requirementsSummary(value?: ServiceRequirements): string { return Object.entries(value ?? {}).filter(([,n])=>n && n>0).map(([s,n])=>`${SERVICE_LABELS[s as ShootService] ?? s} × ${n}`).join(' · ') || 'Services to be discussed'; }
