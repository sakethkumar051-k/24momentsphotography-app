import { z } from 'zod';
const id = z.string().min(1).max(180).regex(/^[A-Za-z0-9_-]+$/, 'Invalid record identifier');
const gb = z.number().finite().min(0).max(10000000).refine(v => Math.abs(v * 1000 - Math.round(v * 1000)) < 0.000001, 'Use up to three decimal places for GB');
export const diskSchema = z.object({ id: id.optional(), name: z.string().trim().min(1).max(120), driveNumber: z.string().trim().max(80).default(''), physicalLocation: z.string().trim().max(240).default(''), capacityGb: gb.refine(v => v > 0, 'Capacity must be greater than zero'), archived: z.boolean().default(false) });
export const folderSchema = z.object({ id: id.optional(), diskId: id, folderPath: z.string().trim().min(1).max(1000), sizeGb: gb, parentType: z.enum(['booking','weddingEvent']), bookingId: id.nullish(), weddingId: id.nullish(), weddingEventId: id.nullish(), bookingRef: z.string().trim().max(240).default(''), notes: z.string().trim().max(4000).default(''), archived: z.boolean().default(false) }).superRefine((v,ctx) => {
  if (v.parentType === 'booking' ? !v.bookingId : !v.weddingId || !v.weddingEventId) ctx.addIssue({ code:'custom', message:'Choose an existing booking or wedding function' });
  if (v.folderPath.replace(/\\/g,'/').split('/').includes('..')) ctx.addIssue({ code:'custom', message:'Folder paths cannot contain parent traversal (..)' });
});
export type StorageDisk = z.infer<typeof diskSchema> & { id: string; legacyLabels?: string[] };
export interface DiskFolder { id: string; diskId?: string; diskName?: string; driveNumber?: string; physicalLocation?: string; folderPath?: string; sizeGb?: number; parentType?: string; bookingId?: string | null; weddingId?: string | null; weddingEventId?: string | null; parentId?: string; bookingRef?: string; notes?: string; archived?: boolean }
export interface StorageTarget { key: string; label: string; parentType: 'booking' | 'weddingEvent'; bookingId?: string; weddingId?: string; weddingEventId?: string }
export const canonicalPath = (value: string) => value.trim().replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/$/,'').toLowerCase();
export const diskLabel = (name: string, driveNumber: string) => JSON.stringify([name.trim().toLowerCase(), driveNumber.trim().toLowerCase()]);
export function belongsToDisk(folder: DiskFolder, disk: StorageDisk) { return folder.diskId ? folder.diskId === disk.id : [diskLabel(disk.name,disk.driveNumber), ...(disk.legacyLabels ?? [])].includes(diskLabel(folder.diskName ?? '',folder.driveNumber ?? '')); }
export function diskUsage(disk: StorageDisk, records: DiskFolder[]) {
  const folders = records.filter(f => belongsToDisk(f,disk));
  const known = folders.filter(f => typeof f.sizeGb === 'number' && Number.isFinite(f.sizeGb) && f.sizeGb >= 0);
  const usedGb = Math.round(known.reduce((sum,f)=>sum + Math.round(f.sizeGb! * 1000),0)) / 1000;
  return { usedGb, freeGb: Math.round((disk.capacityGb-usedGb)*1000)/1000, unknownCount: folders.length-known.length, folderCount: folders.length };
}
export function assertDiskFits(disk: StorageDisk, records: DiskFolder[]) { if (diskUsage(disk,records).usedGb > disk.capacityGb) throw new Error('Capacity cannot be less than recorded usage.'); }
export function assertFolderFits(folder: DiskFolder, disk: StorageDisk, records: DiskFolder[]) {
  const others = records.filter(f=>f.id !== folder.id);
  if (others.some(f=>belongsToDisk(f,disk) && canonicalPath(f.folderPath ?? '') === canonicalPath(folder.folderPath ?? ''))) throw new Error('This folder already exists on this disk. Edit its existing record.');
  const after = diskUsage(disk,[...others,folder]);
  if (after.usedGb > disk.capacityGb) throw new Error(`Not enough free space on this disk: ${diskUsage(disk,others).freeGb} GB free, this folder is ${folder.sizeGb} GB.`);
}
