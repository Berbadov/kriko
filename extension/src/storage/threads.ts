import type { Message } from '@engine/types';

import { idbDelete, idbGet, idbGetAll, idbPut } from './idb';

export interface ThreadRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

const STORE = 'threads';

export async function listThreads(): Promise<ThreadRecord[]> {
  const rows = await idbGetAll<ThreadRecord>(STORE);
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getThread(id: string): Promise<ThreadRecord | null> {
  return (await idbGet<ThreadRecord>(STORE, id)) ?? null;
}

export async function saveThread(thread: ThreadRecord): Promise<void> {
  await idbPut(STORE, thread.id, thread);
}

export async function deleteThread(id: string): Promise<void> {
  await idbDelete(STORE, id);
}

export function newThread(title: string): ThreadRecord {
  const now = Date.now();
  return { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, title, createdAt: now, updatedAt: now, messages: [] };
}

export function threadTitle(question: string): string {
  const clean = question.replace(/\s+/g, ' ').trim();
  return clean.length > 64 ? `${clean.slice(0, 61)}…` : clean || 'Kriko';
}
