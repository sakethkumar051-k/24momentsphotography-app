'use client';

import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { adminSend } from '@/lib/admin-fetch';

/**
 * Red "Delete" control used across the studio admin. Asks the owner to type
 * DELETE before permanently removing a record through an admin API route.
 */
export default function DeleteRecordButton({
  what,
  warning,
  endpoint,
  body,
  onDeleted,
  onError,
  compact = false,
}: {
  /** e.g. "the wedding of Priya & Arjun" */
  what: string;
  /** Extra sentence explaining what else is removed. */
  warning?: string;
  endpoint: string;
  body: Record<string, string>;
  onDeleted: () => void | Promise<void>;
  onError?: (message: string) => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick(event: React.MouseEvent) {
    event.stopPropagation();
    if (busy) return;
    const typed = window.prompt(
      `Permanently delete ${what}?\n\n${warning ? warning + '\n\n' : ''}This cannot be undone. Type DELETE to confirm.`,
    );
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== 'DELETE') {
      onError?.('Not deleted. Type DELETE to confirm.');
      return;
    }
    setBusy(true);
    try {
      const response = await adminSend(endpoint, { method: 'DELETE', json: body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error((result as { error?: string }).error || 'Could not delete');
      await onDeleted();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not delete';
      if (onError) onError(message); else window.alert(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-label={`Delete ${what}`}
      title="Delete"
      className={
        compact
          ? 'p-2 rounded-lg text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors disabled:opacity-50'
          : 'inline-flex items-center gap-[6px] px-[12px] py-[7px] rounded-[8px] text-[12px] font-medium text-red-400 border border-red-500/30 hover:bg-red-500/10 transition-colors disabled:opacity-50'
      }
    >
      {busy ? <Loader2 className="w-[14px] h-[14px] animate-spin" /> : <Trash2 className="w-[14px] h-[14px]" />}
      {!compact && (busy ? 'Deleting…' : 'Delete')}
    </button>
  );
}
