'use client';

import { DiskStorageWorkspace, type StoragePanelTarget } from '@/components/DiskStorageWorkspace';

export function StorageRecordPanel({ target, onToast }: {
  target: StoragePanelTarget;
  onToast: (message: string, type: 'success' | 'error') => void;
}) {
  return <DiskStorageWorkspace target={target} onToast={onToast} />;
}
