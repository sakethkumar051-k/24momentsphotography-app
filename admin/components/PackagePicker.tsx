'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { formatCurrency } from '@/lib/utils';
import { Package as PackageIcon, ChevronDown } from 'lucide-react';
import Link from 'next/link';

export interface PickedPackage {
  name: string;
  description: string;
  lineItems: Array<{ label: string; amount: number }>;
  totalAmount: number;
  advancePct: number;
}

function useActivePackages(kind: 'wedding' | 'booking') {
  return useQuery({
    queryKey: ['packages', 'active', kind],
    queryFn: async (): Promise<PickedPackage[]> => {
      const snap = await getDocs(
        query(collection(clientDb, 'packages'), where('kind', '==', kind)),
      );
      return snap.docs
        .map((d) => d.data() as Record<string, unknown>)
        .filter((raw) => raw.active !== false)
        .map((raw) => ({
          name: (raw.name as string) ?? 'Untitled',
          description: (raw.description as string) ?? '',
          lineItems:
            (raw.lineItems as Array<{ label: string; amount: number }>) ?? [],
          totalAmount: (raw.totalAmount as number) ?? 0,
          advancePct: (raw.advancePct as number) ?? 30,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

/**
 * Dropdown of saved price templates. Picking one fills the quotation form,
 * which stays fully editable — the package is a starting point, not a lock.
 */
export default function PackagePicker({
  kind,
  onPick,
  disabled,
}: {
  kind: 'wedding' | 'booking';
  onPick: (pkg: PickedPackage) => void;
  disabled?: boolean;
}) {
  const { data: packages, isLoading } = useActivePackages(kind);
  const [open, setOpen] = useState(false);

  if (isLoading) return null;

  if (!packages || packages.length === 0) {
    return (
      <Link
        href="/packages"
        className="text-[11px] underline"
        style={{ color: '#A1A1AC' }}
      >
        Save your usual prices as a package →
      </Link>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 text-[11.5px] px-2.5 py-1.5 rounded-md disabled:opacity-40"
        style={{
          background: 'rgba(201,168,76,0.10)',
          color: '#C9A84C',
          border: '1px solid rgba(201,168,76,0.22)',
        }}
      >
        <PackageIcon className="w-3.5 h-3.5" />
        Use a saved package
        <ChevronDown className="w-3 h-3" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div
            className="absolute right-0 mt-1.5 z-30 rounded-lg overflow-hidden"
            style={{
              width: 320,
              background: '#17171B',
              border: '1px solid rgba(255,255,255,0.08)',
              boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
            }}
          >
            {packages.map((pkg) => (
              <button
                key={pkg.name}
                type="button"
                onClick={() => {
                  onPick(pkg);
                  setOpen(false);
                }}
                className="w-full text-left px-3.5 py-3 hover:bg-white/5 block"
                style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-gray-100">
                    {pkg.name}
                  </span>
                  <span
                    className="text-[12px] tabular-nums"
                    style={{ color: '#C9A84C' }}
                  >
                    {formatCurrency(pkg.totalAmount)}
                  </span>
                </div>
                <p className="text-[10.5px] mt-0.5" style={{ color: '#A1A1AC' }}>
                  {pkg.lineItems.length} line
                  {pkg.lineItems.length === 1 ? '' : 's'}
                  {pkg.description ? ` · ${pkg.description}` : ''}
                </p>
              </button>
            ))}
            <Link
              href="/packages"
              className="block px-3.5 py-2.5 text-[11px] hover:bg-white/5"
              style={{ color: '#A1A1AC' }}
            >
              Manage packages →
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
