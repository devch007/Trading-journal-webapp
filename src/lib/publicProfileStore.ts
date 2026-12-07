/** Reading and saving public profiles in the `public_profiles` table */
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { readSnapshot, type ProfileSettings, type Snapshot } from './publicProfile';

const TABLE = 'public_profiles';
export interface MyProfile { handle: string; published: boolean; settings: unknown; snapshot: unknown; updatedAt: string }
/** `missing` means the table has not been created yet; `offline` means it could not be reached */
export type Loaded = { state: 'loading' } | { state: 'ready'; row: MyProfile | null } | { state: 'missing' } | { state: 'offline' };

const isMissing = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message || ''));

// One copy per signed-in trader, shared by the editor and the background refresh so neither works from an old one
let owner = '';
let mine: Loaded = { state: 'loading' };
const watchers = new Set<() => void>();
const set = (next: Loaded) => { mine = next; watchers.forEach(f => f()); };

async function fetchMine(userId: string) {
  try {
    const { data, error } = await supabase.from(TABLE).select('handle,published,settings,snapshot,updatedAt').eq('userId', userId).maybeSingle();
    if (owner !== userId) return;
    set(error ? { state: isMissing(error) ? 'missing' : 'offline' } : { state: 'ready', row: (data as MyProfile) || null });
  } catch { if (owner === userId) set({ state: 'offline' }); }
}

export function useMyProfile(userId: string | undefined): Loaded {
  if (userId && owner !== userId) { owner = userId; mine = { state: 'loading' }; fetchMine(userId); }
  return useSyncExternalStore(f => { watchers.add(f); return () => { watchers.delete(f); }; }, () => mine);
}

export type SaveResult = 'ok' | 'taken' | 'missing' | 'failed';
export async function saveMine(userId: string, p: { handle: string; published: boolean; settings: ProfileSettings; snapshot: Snapshot }): Promise<SaveResult> {
  const updatedAt = new Date().toISOString();
  try {
    const { error } = await supabase.from(TABLE).upsert({ userId, ...p, updatedAt }, { onConflict: 'userId' });
    if (error) return error.code === '23505' ? 'taken' : isMissing(error) ? 'missing' : 'failed';
    if (owner === userId) set({ state: 'ready', row: { ...p, updatedAt } });
    return 'ok';
  } catch { return 'failed'; }
}

/** Refresh only the numbers on a page that is already published */
export async function saveSnapshot(userId: string, snapshot: Snapshot): Promise<boolean> {
  const updatedAt = new Date().toISOString();
  try {
    const { error } = await supabase.from(TABLE).update({ snapshot, updatedAt }).eq('userId', userId);
    if (error) return false;
    if (owner === userId && mine.state === 'ready' && mine.row) set({ state: 'ready', row: { ...mine.row, snapshot, updatedAt } });
    return true;
  } catch { return false; }
}

export type PublicPage = { state: 'ready'; snap: Snapshot; updatedAt: string } | { state: 'none' } | { state: 'offline' };
export async function loadPublic(handle: string): Promise<PublicPage> {
  try {
    const { data, error } = await supabase.from(TABLE).select('snapshot,updatedAt').eq('handle', handle).eq('published', true).maybeSingle();
    if (error) return { state: isMissing(error) ? 'none' : 'offline' };
    const snap = readSnapshot((data as any)?.snapshot);
    return snap ? { state: 'ready', snap, updatedAt: String((data as any).updatedAt || '') } : { state: 'none' };
  } catch { return { state: 'offline' }; }
}
