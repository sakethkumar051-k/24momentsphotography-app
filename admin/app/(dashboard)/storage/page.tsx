'use client';

import { Component, useState, type ReactNode } from 'react';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { GearAssetsPanel } from '@/components/GearAssetsPanel';
import { DiskStorageWorkspace } from '@/components/DiskStorageWorkspace';

class PanelErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert" className="p-4 text-sm text-red-300">This panel could not load. <button className="underline" onClick={() => this.setState({ failed: false })}>Retry</button></p> : this.props.children; }
}

export default function StoragePage() {
  const [tab, setTab] = useState<'disks' | 'gear'>('disks');
  const [notice, setNotice] = useState('');
  return <div className="flex h-full flex-col">
    <AdminTopbar title="Storage" sub={tab === 'disks' ? 'Disk capacity and linked project folders' : 'Gear & kits'} />
    <div className="flex shrink-0 gap-2 border-b border-white/10 px-5">{(['disks', 'gear'] as const).map(value => <button key={value} className={`border-b-2 px-3 py-3 text-xs ${tab === value ? 'border-gold text-gold' : 'border-transparent text-gray-400'}`} onClick={() => setTab(value)}>{value === 'disks' ? 'Disks & folders' : 'Gear & kits'}</button>)}</div>
    <div className="min-w-0 flex-1 overflow-auto p-4 sm:p-6"><p role="status" className="mb-2 text-xs text-gray-400">{notice}</p><PanelErrorBoundary key={tab}>{tab === 'disks' ? <DiskStorageWorkspace /> : <GearAssetsPanel onToast={message => setNotice(message)} />}</PanelErrorBoundary></div>
  </div>;
}
