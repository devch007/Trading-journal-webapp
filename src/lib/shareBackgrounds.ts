/**
 * The trader's own pictures for share cards.
 * Kept in this browser (IndexedDB, which has room for pictures) and, through cloudDocs, on the account.
 */

export interface SavedBg { id: string; url: string }

export const MAX_BGS = 12;
export const BG_DOC = 'share_backgrounds';
const DB = 'tradex-share', STORE = 'kv', KEY = 'backgrounds';

let memory: SavedBg[] = [];

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });
}

/** Only well-formed pictures are kept, whatever the source says */
export function cleanBgs(v: unknown): SavedBg[] {
  const items = Array.isArray(v) ? v : Array.isArray((v as any)?.items) ? (v as any).items : [];
  return items.filter((b: any) => b && typeof b.id === 'string' && typeof b.url === 'string' && b.url.startsWith('data:image/')).slice(0, MAX_BGS).map((b: any) => ({ id: b.id, url: b.url }));
}

export async function loadBgs(): Promise<SavedBg[]> {
  try {
    const db = await open();
    const v = await new Promise<unknown>((done, fail) => { const r = db.transaction(STORE).objectStore(STORE).get(KEY); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); });
    db.close();
    memory = cleanBgs(v);
  } catch { /* private window or blocked storage: pictures last for this visit only */ }
  // the single picture kept by the earlier version
  try {
    const old = localStorage.getItem('tradex_share_bg');
    if (old) { if (old.startsWith('data:image/') && memory.length < MAX_BGS) { memory = [...memory, { id: 'first', url: old }]; await saveBgs(memory); } localStorage.removeItem('tradex_share_bg'); }
  } catch { /* nothing to move */ }
  return memory;
}

export async function saveBgs(list: SavedBg[]): Promise<void> {
  memory = list;
  try {
    const db = await open();
    await new Promise<void>((done, fail) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(list, KEY); tx.oncomplete = () => done(); tx.onerror = () => fail(tx.error); });
    db.close();
  } catch { /* kept in memory for this visit */ }
}

/** Shrink a chosen picture so it stores and draws quickly; the first frame is used for animated ones */
export function shrinkImage(file: File): Promise<string> {
  return new Promise((done, fail) => {
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
      const ctx = c.getContext('2d');
      if (ctx) { ctx.fillStyle = '#0b0a12'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); }
      URL.revokeObjectURL(src);
      done(c.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => { URL.revokeObjectURL(src); fail(new Error('unreadable')); };
    img.src = src;
  });
}
