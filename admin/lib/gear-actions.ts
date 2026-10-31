import { adminSend } from './admin-fetch';

export async function mutateGear(input: Record<string, unknown>): Promise<void> {
  const response = await adminSend('/api/admin/gear', { method: 'POST', json: input });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not update equipment. Please retry.');
}
