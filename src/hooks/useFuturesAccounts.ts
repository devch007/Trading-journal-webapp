import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { FuturesAccount } from '../lib/futuresAccounts';

const KEY = 'tradex_futures_accounts_';
const SEL_KEY = 'tradex_futures_account_';
const COLS = 'id, userId, name, firm, kind, size, dailyLossLimit, maxDrawdown, drawdownMode, createdAt';

/** An account saved on this device only (the futures_accounts table isn't there yet, or the write failed) */
type Stored = FuturesAccount & { _local?: boolean };
export type AccountInput = Omit<FuturesAccount, 'id' | 'userId' | 'createdAt'>;

const read = (uid: string): Stored[] => { try { const v = JSON.parse(localStorage.getItem(KEY + uid) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const norm = (r: any): Stored => ({
  ...r, size: Number(r.size) || 0,
  dailyLossLimit: r.dailyLossLimit != null ? Number(r.dailyLossLimit) : null,
  maxDrawdown: r.maxDrawdown != null ? Number(r.maxDrawdown) : null,
  kind: r.kind === 'personal' ? 'personal' : 'prop', drawdownMode: r.drawdownMode === 'static' ? 'static' : 'trailing',
});
const row = (a: Stored, uid: string) => ({ id: a.id, userId: uid, name: a.name, firm: a.firm || null, kind: a.kind, size: a.size, dailyLossLimit: a.dailyLossLimit ?? null, maxDrawdown: a.maxDrawdown ?? null, drawdownMode: a.drawdownMode, createdAt: a.createdAt || new Date().toISOString() });

/**
 * Futures accounts. Stored in Supabase when the table exists, and always mirrored on this device so
 * accounts work before the migration has been run; device-only accounts are uploaded once the table appears.
 */
export function useFuturesAccounts() {
  const { user } = useAuth();
  const uid = user?.id || '';
  const [accounts, setAccounts] = useState<Stored[]>(() => (uid ? read(uid) : []));
  const [selectedId, setSelectedState] = useState<string | null>(() => { try { return (uid && localStorage.getItem(SEL_KEY + uid)) || null; } catch { return null; } });
  const [synced, setSynced] = useState(true);
  const ref = useRef(accounts); ref.current = accounts;

  const put = useCallback((list: Stored[]) => {
    const sorted = [...list].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    setAccounts(sorted);
    if (uid) { try { localStorage.setItem(KEY + uid, JSON.stringify(sorted)); } catch { /* storage full */ } }
  }, [uid]);

  const fetchAll = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase.from('futures_accounts').select(COLS).eq('userId', uid);
    if (error) { setSynced(false); return; }
    setSynced(true);
    const remote = (data as any[]).map(norm);
    const pending = ref.current.filter(a => a._local && !remote.some(r => r.id === a.id));
    if (pending.length) {
      const { error: upErr } = await supabase.from('futures_accounts').upsert(pending.map(a => row(a, uid)));
      put(upErr ? [...remote, ...pending] : [...remote, ...pending.map(({ _local, ...a }) => a)]);
    } else put(remote);
  }, [uid, put]);

  useEffect(() => {
    if (!uid) { setAccounts([]); return; }
    setAccounts(read(uid));
    try { setSelectedState(localStorage.getItem(SEL_KEY + uid) || null); } catch { /* private mode */ }
    fetchAll();
    let channel: any = null;
    try {
      channel = supabase.channel(`futures_accounts_${uid}_${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'futures_accounts', filter: `userId=eq.${uid}` }, () => fetchAll())
        .subscribe();
    } catch { /* realtime unavailable */ }
    return () => { if (channel) { try { supabase.removeChannel(channel); } catch { /* ignore */ } } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const select = useCallback((id: string | null) => {
    setSelectedState(id);
    try { if (id) localStorage.setItem(SEL_KEY + uid, id); else localStorage.removeItem(SEL_KEY + uid); } catch { /* private mode */ }
  }, [uid]);

  const addAccount = useCallback(async (input: AccountInput): Promise<FuturesAccount> => {
    const acc: Stored = { ...input, id: crypto.randomUUID(), userId: uid, createdAt: new Date().toISOString() };
    const { error } = await supabase.from('futures_accounts').insert([row(acc, uid)]);
    if (error) { acc._local = true; setSynced(false); }
    put([...ref.current, acc]);
    return acc;
  }, [uid, put]);

  const updateAccount = useCallback(async (id: string, input: Partial<AccountInput>) => {
    const cur = ref.current.find(a => a.id === id); if (!cur) return;
    const next: Stored = { ...cur, ...input };
    if (cur._local) { const { error } = await supabase.from('futures_accounts').upsert([row(next, uid)]); if (!error) delete next._local; }
    else { const { error } = await supabase.from('futures_accounts').update(input).eq('id', id); if (error) throw error; }
    put(ref.current.map(a => (a.id === id ? next : a)));
  }, [uid, put]);

  const deleteAccount = useCallback(async (id: string) => {
    const cur = ref.current.find(a => a.id === id); if (!cur) return;
    if (!cur._local) { const { error } = await supabase.from('futures_accounts').delete().eq('id', id); if (error) throw error; }
    put(ref.current.filter(a => a.id !== id));
    if (selectedId === id) select(null);
  }, [put, select, selectedId]);

  const selected = accounts.find(a => a.id === selectedId) || null;
  return { accounts: accounts as FuturesAccount[], selected, select, addAccount, updateAccount, deleteAccount, synced };
}
