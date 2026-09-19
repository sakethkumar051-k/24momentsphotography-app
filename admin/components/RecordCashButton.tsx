'use client';

import { Banknote } from 'lucide-react';

export default function RecordCashButton({
  onClick,
  compact = false,
  disabled,
}: {
  onClick: () => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-1.5 font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
      style={{
        padding: compact ? '6px 10px' : '8px 14px',
        background: '#C9A84C',
        color: '#1a1408',
        borderRadius: 8,
        fontSize: compact ? 11 : 12.5,
        border: 'none',
        boxShadow: '0 8px 20px rgba(201,168,76,0.22)',
      }}
    >
      <Banknote className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      {compact ? 'Cash' : 'Record cash'}
    </button>
  );
}
