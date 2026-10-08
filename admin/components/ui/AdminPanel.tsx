import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Flat-panel primitive for the admin redesign.
 * Replaces the older glass-card look — flatter, denser, calmer.
 */
export function Panel({
  children,
  className,
  padded = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** When true, applies inner padding instead of leaving content flush. */
  padded?: boolean;
}) {
  return (
    <div className={cn('panel', padded && 'p-[18px]', className)}>{children}</div>
  );
}

export function PanelHeader({
  title,
  sub,
  right,
  className,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('panel-header', className)}>
      <div>
        <div className="panel-title">{title}</div>
        {sub && <div className="panel-sub">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function StatCard({
  label,
  value,
  delta,
  deltaPositive = true,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  delta?: string;
  deltaPositive?: boolean;
  sub?: React.ReactNode;
}) {
  return (
    <div className="panel p-[18px]">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow">{label}</span>
        {delta && (
          <span
            className={cn(
              'text-[10px] font-semibold tabular-nums px-[6px] py-[2px] rounded',
              deltaPositive
                ? 'text-success bg-success/10'
                : 'text-error bg-error/10',
            )}
          >
            {deltaPositive ? '↑' : '↓'} {delta}
          </span>
        )}
      </div>
      <div className="font-display text-[26px] font-semibold mt-[10px] tracking-[-0.5px] tabular-nums text-[#F5F2EA]">
        {value}
      </div>
      {sub && <div className="text-[10.5px] text-[#A1A1AC] mt-1">{sub}</div>}
    </div>
  );
}

const PILL_TONES = {
  gold: 'bg-gold/12 text-gold',
  green: 'bg-success/12 text-success',
  warn: 'bg-warning/12 text-warning',
  red: 'bg-error/12 text-error',
  blue: 'bg-info/12 text-info',
  purple: 'bg-purple/12 text-purple',
  mute: 'bg-white/[0.04] text-[#A1A1AC]',
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({
  tone = 'mute',
  children,
  dot = true,
  className,
}: {
  tone?: PillTone;
  children: React.ReactNode;
  /** Show a colored dot at the start. */
  dot?: boolean;
  className?: string;
}) {
  const dotColor: Record<PillTone, string> = {
    gold: 'bg-gold',
    green: 'bg-success',
    warn: 'bg-warning',
    red: 'bg-error',
    blue: 'bg-info',
    purple: 'bg-purple',
    mute: 'bg-[#A1A1AC]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-[6px] px-[8px] py-[3px] rounded-full text-[10.5px] font-medium',
        PILL_TONES[tone],
        className,
      )}
    >
      {dot && <span className={cn('w-[5px] h-[5px] rounded-full', dotColor[tone])} />}
      {children}
    </span>
  );
}

export function SectionEyebrow({
  children,
  accent = false,
}: {
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        'text-[10px] font-semibold uppercase tracking-[1.4px]',
        accent ? 'text-gold' : 'text-[#A1A1AC]',
      )}
    >
      {children}
    </div>
  );
}

/** Editorial serif headline with optional gold-italic accent word. */
export function SerifHeading({
  children,
  className,
  accent,
}: {
  children: React.ReactNode;
  className?: string;
  accent?: React.ReactNode;
}) {
  return (
    <h1
      className={cn(
        'font-serif text-[34px] font-medium tracking-[-0.6px] leading-[1.1] text-[#F5F2EA]',
        className,
      )}
    >
      {children}
      {accent && (
        <span className="font-serif italic text-gold ml-1">{accent}</span>
      )}
    </h1>
  );
}
