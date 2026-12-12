import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAll';
import { useAuth } from '../contexts/AuthContext';

const TABLE = { cfd: 'trades', futures: 'futures_trades' } as const;
export type Src = keyof typeof TABLE;

export interface ProofIndex {
  cfd: Set<string>; fut: Set<string>; loading: boolean; error: string | null; cfdUnavailable: boolean;
  /** Deletes the chart picture from a trade. The trade itself stays. Resolves with an error message, or null when done. */
  remove: (src: Src, id: string) => Promise<string | null>;
  /** Saves a chart picture (a data URL) on a trade. Resolves with an error message, or null when done. */
  save: (src: Src, id: string, picture: string) => Promise<string | null>;
}

async function idsWithProof(src: Src, uid: string) {
  return fetchAllRows<{ id: string }>((from, to) => supabase.from(TABLE[src]).select('id').eq('userId', uid).not('proof', 'is', null).order('id', { ascending: true }).range(from, to) as any);
}

/** Which trades have a chart picture. Only ids are read here; the pictures are large and load one by one. */
export function useProofIndex(): ProofIndex {
  const { user } = useAuth() as any;
  const uid: string | undefined = user?.id;
  const [state, setState] = useState<Omit<ProofIndex, 'remove' | 'save'>>({ cfd: new Set(), fut: new Set(), loading: true, error: null, cfdUnavailable: false });

  useEffect(() => {
    if (!uid) { setState(s => ({ ...s, loading: false })); return; }
    let live = true;
    pictures.clear();
    Promise.all([idsWithProof('cfd', uid), idsWithProof('futures', uid)]).then(([c, f]) => {
      if (!live) return;
      // An older database has no chart column on CFD trades yet; futures charts still show
      const noColumn = !!c.error && /proof/i.test(c.error.message || '');
      setState({
        cfd: new Set((c.data || []).map(r => r.id)), fut: new Set((f.data || []).map(r => r.id)), loading: false,
        error: (c.error && !noColumn ? c.error.message : null) || f.error?.message || null, cfdUnavailable: noColumn,
      });
    });
    return () => { live = false; };
  }, [uid]);

  const remove = useCallback(async (src: Src, id: string) => {
    if (!uid) return 'Sign in again to remove this chart.';
    const { error } = await supabase.from(TABLE[src]).update({ proof: null }).eq('id', id).eq('userId', uid);
    if (error) return error.message || 'The chart could not be removed.';
    pictures.delete(`${src}:${id}`);
    setState(s => {
      const next = new Set(src === 'cfd' ? s.cfd : s.fut); next.delete(id);
      return src === 'cfd' ? { ...s, cfd: next } : { ...s, fut: next };
    });
    return null;
  }, [uid]);

  const save = useCallback(async (src: Src, id: string, picture: string) => {
    if (!uid) return 'Sign in again to save this chart.';
    const { error } = await supabase.from(TABLE[src]).update({ proof: picture }).eq('id', id).eq('userId', uid);
    if (error) return /proof/i.test(error.message || '') ? 'This database cannot store charts on these trades yet. Run the migration 20261212_trades_proof.sql in Supabase.' : error.message || 'The chart could not be saved.';
    pictures.set(`${src}:${id}`, Promise.resolve(picture));
    setState(s => {
      const next = new Set(src === 'cfd' ? s.cfd : s.fut); next.add(id);
      return src === 'cfd' ? { ...s, cfd: next } : { ...s, fut: next };
    });
    return null;
  }, [uid]);

  return { ...state, remove, save };
}

/* Pictures are fetched a few at a time and kept for the visit */
const pictures = new Map<string, Promise<string | null>>();
const waiting: (() => void)[] = [];
let running = 0;
const MOST = 3;
function turn<T>(job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => { running++; job().then(resolve, reject).finally(() => { running--; waiting.shift()?.(); }); };
    if (running < MOST) run(); else waiting.push(run);
  });
}

/** The chart picture saved with one trade, or null when it has none or cannot be read */
export function loadProof(src: Src, id: string): Promise<string | null> {
  const key = `${src}:${id}`;
  let p = pictures.get(key);
  if (!p) {
    p = turn(async () => {
      const { data, error } = await supabase.from(TABLE[src]).select('proof').eq('id', id).maybeSingle();
      if (error) { pictures.delete(key); return null; }
      const v = (data as any)?.proof;
      return typeof v === 'string' && v.length > 20 ? v : null;
    });
    pictures.set(key, p);
  }
  return p;
}
