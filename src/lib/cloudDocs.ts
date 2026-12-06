import { supabase } from './supabase';

/**
 * Small pieces of the trader's own writing (rules, profile, weekly notes) saved to their account,
 * one row per user and key in `user_documents`.
 *
 * The browser copy stays as a fast first paint and as a fallback: if the table is missing or the
 * network is down, everything keeps working on this device exactly as before.
 */

const TABLE = 'user_documents';
const WAIT = 700;

/** The saved document, `{ found: false }` when there is none yet, or null when the account copy cannot be reached. */
export async function pullDoc(userId: string, key: string): Promise<{ found: boolean; data: unknown } | null> {
  try {
    const { data, error } = await supabase.from(TABLE).select('data').eq('userId', userId).eq('key', key).maybeSingle();
    if (error) return null;
    return data ? { found: true, data: (data as any).data } : { found: false, data: null };
  } catch {
    return null;
  }
}

const pending = new Map<string, { userId: string; key: string; data: unknown; timer: ReturnType<typeof setTimeout> }>();

async function send(userId: string, key: string, data: unknown) {
  try {
    const { error } = await supabase.from(TABLE).upsert({ userId, key, data, updatedAt: new Date().toISOString() }, { onConflict: 'userId,key' });
    if (error) console.warn(`[cloudDocs] "${key}" was kept on this device only:`, error.message);
  } catch { /* offline: the browser copy still holds it */ }
}

/** Save a document to the account. Quick repeats (typing) are sent once, after a short pause. */
export function pushDoc(userId: string, key: string, data: unknown) {
  if (!userId) return;
  const id = `${userId}/${key}`;
  const before = pending.get(id);
  if (before) clearTimeout(before.timer);
  pending.set(id, { userId, key, data, timer: setTimeout(() => { pending.delete(id); send(userId, key, data); }, WAIT) });
}

/** Send anything still waiting, for when the page is being closed or hidden */
export function flushDocs() {
  for (const [id, p] of pending) { clearTimeout(p.timer); pending.delete(id); send(p.userId, p.key, p.data); }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushDocs);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDocs(); });
}

/**
 * Line up this device with the account when a page opens.
 * The account copy wins when there is one; otherwise what this device holds is uploaded.
 * `touched` reports whether the trader has already edited since the page opened, in which case their edit stands.
 */
export function syncDoc(userId: string, key: string, o: { local: () => unknown | null; onAccount: (data: unknown) => void; touched?: () => boolean }): () => void {
  let live = true;
  if (userId) {
    pullDoc(userId, key).then(r => {
      if (!live || !r || o.touched?.()) return;
      if (r.found) o.onAccount(r.data);
      else {
        const mine = o.local();
        if (mine != null) pushDoc(userId, key, mine);
      }
    });
  }
  return () => { live = false; };
}
