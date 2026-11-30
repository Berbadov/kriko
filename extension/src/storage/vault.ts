import { idbDelete, idbGetAll, idbPut } from './idb';

export interface VaultItem {
  id: string;
  name: string;
  note: string;
  price: string;
  currency: string;
  photoId?: string;
  updatedAt: number;
}

const STORE = 'vault';
const PHOTOS = 'photos';

export async function listVault(): Promise<VaultItem[]> {
  const rows = await idbGetAll<VaultItem>(STORE);
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveVaultItem(item: VaultItem): Promise<void> {
  await idbPut(STORE, item.id, item);
}

export async function deleteVaultItem(item: VaultItem): Promise<void> {
  await idbDelete(STORE, item.id);
  if (item.photoId) await idbDelete(PHOTOS, item.photoId);
}

export async function savePhoto(id: string, blob: Blob): Promise<void> {
  await idbPut(PHOTOS, id, blob);
}

export async function loadPhoto(id: string): Promise<Blob | null> {
  return (await (await import('./idb')).idbGet<Blob>(PHOTOS, id)) ?? null;
}

export function vaultId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
