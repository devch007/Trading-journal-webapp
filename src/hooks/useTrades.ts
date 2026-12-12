import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAll';
import { useAuth } from '../contexts/AuthContext';

export interface Trade {
  id: string;
  userId: string;
  accountId?: string;
  date: string;
  symbol: string;
  action: string;
  size: string;
  result: string;
  isPositive: boolean;
  pnl: number;
  createdAt: string;
  entry?: string;
  exit?: string;
  duration?: string;
  session?: 'Asian' | 'London' | 'NY' | 'Else';
  confidence?: 'High' | 'Medium' | 'Low';
  tag?: string;
  commission?: number;
  // Journaling fields
  strategy?: string;
  notes?: string;
  emotions?: string[];
  tags?: string[];
  proof?: string | null;
  rating?: number;
  checklist?: { label: string; checked: boolean }[];
  tradeType?: string;
  sentiment?: 'positive' | 'negative' | 'neutral';
}

const TRADES_CACHE_KEY = 'tradex_trades_cache_';
const TRADES_SELECT_COLUMNS = 'id, userId, accountId, date, symbol, action, size, result, isPositive, pnl, createdAt, entry, exit, duration, session, confidence, tag, commission, strategy, notes, emotions, tags, rating, checklist, tradeType, sentiment';

// Columns an older database may not have yet. The journal still works without them.
const missing = new Set<string>();
/** The column a database error says does not exist, if that is what the error is */
export function missingColumn(error: { message?: string } | null | undefined): string | null {
  const m = (error?.message || '').match(/column (?:\w+\.)?"?(\w+)"? does not exist|Could not find the '(\w+)' column/i);
  return m ? m[1] || m[2] : null;
}
/** Whether the database turned out not to have this trades column */
export const lacksColumn = (name: string) => missing.has(name);
const selectColumns = () => TRADES_SELECT_COLUMNS.split(', ').filter(c => !missing.has(c)).join(', ');
const without = <T extends Record<string, any>>(row: T): T => Object.fromEntries(Object.entries(row).filter(([k]) => !missing.has(k))) as T;
/** Runs a request again without each column the database turns out not to have */
async function tolerant<R extends { error: any }>(run: () => PromiseLike<R>): Promise<R> {
  for (let i = 0; ; i++) {
    const res = await run();
    const col = missingColumn(res.error);
    if (!col || missing.has(col) || i >= 12 || ['id', 'userId', 'accountId', 'date', 'symbol', 'pnl'].includes(col)) return res;
    missing.add(col);
  }
}

/** Older trades were saved as "Today, 14:30:00": read that against the day they were logged, not the day they are viewed */
export function fixedDate(date: unknown, createdAt: unknown): any {
  const m = typeof date === 'string' ? date.match(/^(Today|Yesterday), (\d{1,2}):(\d{2})(?::(\d{2}))?/) : null;
  const base = m && createdAt ? new Date(String(createdAt)) : null;
  if (!m || !base || isNaN(base.getTime())) return date;
  if (m[1] === 'Yesterday') base.setDate(base.getDate() - 1);
  base.setHours(+m[2], +m[3], +(m[4] || 0), 0);
  return base.toISOString();
}

export function useTrades() {
  const { user } = useAuth();

  // Instant retrieval from cache
  const [trades, setTrades] = useState<Trade[]>(() => {
    if (typeof window !== 'undefined' && user?.id) {
      try {
        const cached = localStorage.getItem(`${TRADES_CACHE_KEY}${user.id}`);
        if (cached) return JSON.parse(cached);
      } catch (e) {}
    }
    return [];
  });

  const [loading, setLoading] = useState(() => trades.length === 0);
  /** Why the last load failed, or null. Without this a failed load looks like "my trades are missing". */
  const [loadError, setLoadError] = useState<string | null>(null);
  // Loads can overlap (one starts after every save). Only the newest one may fill the list,
  // or an older answer arriving late would put back a list without the latest trades.
  const latestLoad = useRef(0);

  const fetchTrades = useCallback(async (isInitial = false) => {
    if (!user) return;
    const mine = ++latestLoad.current;

    if (isInitial && trades.length === 0) {
      setLoading(true);
    }

    // every trade, however long the history: one request returns at most 1000 rows
    const { data, error } = await tolerant(() => fetchAllRows<any>((from, to) => supabase
      .from('trades')
      .select(selectColumns())
      .eq('userId', user.id)
      .order('createdAt', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to)));

    if (mine !== latestLoad.current) return;
    if (error) {
      console.error('Error fetching trades:', error);
      setLoadError(error.message || 'Unknown error');
    } else if (data) {
      setLoadError(null);
      (data as any[]).forEach(t => { t.date = fixedDate(t.date, t.createdAt); });
      setTrades(data as unknown as Trade[]);
      try {
        localStorage.setItem(`${TRADES_CACHE_KEY}${user.id}`, JSON.stringify(data));
      } catch (e) {}
    }
    setLoading(false);
  }, [user, trades.length]);

  const fetchTradeProof = useCallback(async (tradeId: string) => {
    if (!user) return null;
    const { data, error } = await supabase
      .from('trades')
      .select('proof')
      .eq('id', tradeId)
      .single();

    if (error) {
      console.error('Error fetching trade proof:', error);
      return null;
    }
    return data.proof;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setTrades([]);
      setLoading(false);
      return;
    }

    // Read cache if user changed
    try {
      const cached = localStorage.getItem(`${TRADES_CACHE_KEY}${user.id}`);
      if (cached) {
        setTrades(JSON.parse(cached));
        setLoading(false);
      }
    } catch (e) {}

    fetchTrades(true);

    // Subscribe to changes (wrapped in try-catch to prevent fatal React crashes during WS disconnects)
    let channel: any = null;
    try {
      const channelName = `trades_changes_${user.id}_${Math.random().toString(36).substring(7)}`;
      channel = supabase
        .channel(channelName)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'trades',
          filter: `userId=eq.${user.id}`
        }, () => {
          fetchTrades();
        })
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription failed, falling back to manual fetch', err);
    }

    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch (e) {
          // ignore cleanup errors
        }
      }
    };
  }, [user]);

  const addTrade = useCallback(async (tradeData: Omit<Trade, 'id' | 'createdAt' | 'userId'>) => {
    if (!user) return;
    
    try {
      const createdAt = new Date().toISOString();
      const { error } = await tolerant(() => supabase
        .from('trades')
        .insert([without({ ...tradeData, userId: user.id, createdAt })]));
      
      if (error) throw error;
      
      // Instantly trigger a re-fetch to update UI without relying on websocket
      fetchTrades();
    } catch (error) {
      console.error('Error adding trade:', error);
      throw error;
    }
  }, [user, fetchTrades]);

  const deleteTrades = useCallback(async (tradeIds: string[]) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('trades')
        .delete()
        .in('id', tradeIds);
      
      if (error) throw error;
      
      // Instantly trigger a re-fetch to update UI without relying on websocket
      fetchTrades();
    } catch (error) {
      console.error('Error deleting trades:', error);
      throw error;
    }
  }, [user, fetchTrades]);

  const updateTrades = useCallback(async (tradeIds: string[], data: Partial<Trade>) => {
    if (!user) return;
    try {
      const { error } = await tolerant(() => supabase
        .from('trades')
        .update(without(data))
        .in('id', tradeIds));
      
      if (error) {
        alert(`Database Update Error: ${error.message}`);
        throw error;
      }

      // Instantly trigger a re-fetch to update UI without relying on websocket
      fetchTrades();
    } catch (error: any) {
      console.error('Error updating trades:', error);
      if (!error.message?.includes('Database Update Error')) {
        alert(`Failed to save: ${error.message || 'Unknown error'}`);
      }
      throw error;
    }
  }, [user, fetchTrades]);

  return { trades, loading, loadError, addTrade, deleteTrades, updateTrades, fetchTradeProof };
}
