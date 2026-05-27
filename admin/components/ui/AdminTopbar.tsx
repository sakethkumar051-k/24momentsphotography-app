'use client';

import React from 'react';
import { Bell, Search } from 'lucide-react';

/**
 * Top bar that mirrors the design's `AdminTopbar`:
 *   56px height · title + sub on left · 280px search · bell · primary action(s).
 * Pages render this immediately above their content area.
 */
export default function AdminTopbar({
  title,
  sub,
  actions,
  unread = 0,
  onSearchClick,
}: {
  title: string;
  sub?: string;
  actions?: React.ReactNode;
  unread?: number;
  onSearchClick?: () => void;
}) {
  function triggerCommandPalette() {
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      ctrlKey: true,
      bubbles: true,
    });
    window.dispatchEvent(event);
  }

  return (
    <div
      className="flex items-center gap-[16px] shrink-0"
      style={{
        height: 56,
        padding: '0 28px',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      <div className="flex-1 min-w-0">
        <div className="font-display text-[16px] font-semibold tracking-[-0.2px] text-[#F5F2EA] truncate">
          {title}
        </div>
        {sub && (
          <div className="text-[11px] text-[#8A8A95] mt-[1px] truncate">{sub}</div>
        )}
      </div>

      {/* Search trigger */}
      <button
        type="button"
        onClick={onSearchClick ?? triggerCommandPalette}
        className="hidden md:flex items-center gap-[8px] h-[32px] px-[12px] w-[280px] rounded-[8px] bg-white/[0.03] border border-white/[0.06] hover:border-gold/30 transition-colors"
      >
        <Search className="w-[13px] h-[13px] text-[#55555F]" />
        <span className="flex-1 text-left text-[12px] text-[#55555F]">
          Search bookings, weddings, crew…
        </span>
        <span className="text-[10px] text-[#55555F] px-[6px] py-[2px] bg-white/[0.04] rounded border border-white/[0.06]">
          ⌘K
        </span>
      </button>

      {/* Bell */}
      <button
        type="button"
        className="relative w-[32px] h-[32px] rounded-[8px] bg-white/[0.03] border border-white/[0.06] flex items-center justify-center"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell className="w-[14px] h-[14px] text-[#8A8A95]" />
        {unread > 0 && (
          <span className="absolute top-[7px] right-[7px] w-[6px] h-[6px] rounded-full bg-gold" />
        )}
      </button>

      {actions}
    </div>
  );
}
