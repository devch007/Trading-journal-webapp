import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { fetchAllRows } from '../lib/fetchAll';
import { useAuth } from '../contexts/AuthContext';
import type { FuturesTrade, FuturesDailyJournal } from '../types/database';

export type { FuturesTrade, FuturesDailyJournal };

const CACHE_KEY = 'tradex_futures_cache_';
const DAILY_CACHE_KEY = 'tradex_futures_daily_cache_';

// Exclude the heavy `proof` column from list queries; fetch lazily
const SELECT_COLUMNS = [
  'id', 'userId', 'accountId', 'date', 'exitDate', 'symbol', 'contractMonth', 'direction', 'contracts',
  'entry', 'exit', 'stopLoss', 'takeProfit', 'tickSize', 'tickValue', 'ticks', 'points', 'grossPnl', 'fees',
  'pnl', 'isPositive', 'riskDollars', 'rMultiple', 'mae', 'mfe', 'durationMinutes', 'session', 'timeframe',
  'setup', 'strategy', 'marketCondition', 'bias', 'confidence', 'tags', 'mistakes', 'emotions', 'rating',
  'notes', 'lessons', 'createdAt',
].join(', ');

export type NewFuturesTrade = Omit<FuturesTrade, 'id' | 'createdAt' | 'userId'>;

export function useFuturesTrades() {
  const { user } = useAuth();

  const [trades, setTrades] = useState<FuturesTrade[]>(() => {
    if (typeof window !== 'undefined' && user?.id) {
      try {
        const cached = localStorage.getItem(`${CACHE_KEY}${user.id}`);
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [dailyJournals, setDailyJournals] = useState<FuturesDailyJournal[]>(() => {
    if (typeof window !== 'undefined' && user?.id) {
      try {
        const cached = localStorage.getItem(`${DAILY_CACHE_KEY}${user.id}`);
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    return [];
  });
  const [loading, setLoading] = useState(() => trades.length === 0);
  const [error, setError] = useState<string | null>(null);

  const normalize = (row: any): FuturesTrade => ({
    ...row,
    contracts: Number(row.contracts) || 0,
    entry: Number(row.entry) || 0,
    exit: Number(row.exit) || 0,
    stopLoss: row.stopLoss != null ? Number(row.stopLoss) : null,
    takeProfit: row.takeProfit != null ? Number(row.takeProfit) : null,
    tickSize: Number(row.tickSize) || 0.25,
    tickValue: Number(row.tickValue) || 12.5,
    ticks: Number(row.ticks) || 0,
    points: Number(row.points) || 0,
    grossPnl: Number(row.grossPnl) || 0,
    fees: Number(row.fees) || 0,
    pnl: Number(row.pnl) || 0,
    riskDollars: row.riskDollars != null ? Number(row.riskDollars) : null,
    rMultiple: row.rMultiple != null ? Number(row.rMultiple) : null,
    mae: row.mae != null ? Number(row.mae) : null,
    mfe: row.mfe != null ? Number(row.mfe) : null,
    durationMinutes: row.durationMinutes != null ? Number(row.durationMinutes) : null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    mistakes: Array.isArray(row.mistakes) ? row.mistakes : [],
    emotions: Array.isArray(row.emotions) ? row.emotions : [],
  });

  const fetchTrades = useCallback(async (isInitial = false) => {
    if (!user) return;
    if (isInitial && trades.length === 0) setLoading(true);

    // every trade, however long the history: one request returns at most 1000 rows
    const { data, error } = await fetchAllRows<any>((from, to) => supabase
      .from('futures_trades')
      .select(SELECT_COLUMNS)
      .eq('userId', user.id)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to));

    if (error) {
      console.error('Error fetching futures trades:', error);
      setError(error.message);
    } else if (data) {
      const normalized = (data as any[]).map(normalize);
      setTrades(normalized);
      setError(null);
      try { localStorage.setItem(`${CACHE_KEY}${user.id}`, JSON.stringify(normalized)); } catch {}
    }
    setLoading(false);
  }, [user, trades.length]);

  const fetchDailyJournals = useCallback(async () => {
    if (!user) return;
    const { data, error } = await fetchAllRows<any>((from, to) => supabase
      .from('futures_daily_journal')
      .select('*')
      .eq('userId', user.id)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to));
    if (error) {
      console.error('Error fetching futures daily journal:', error);
    } else if (data) {
      setDailyJournals(data as FuturesDailyJournal[]);
      try { localStorage.setItem(`${DAILY_CACHE_KEY}${user.id}`, JSON.stringify(data)); } catch {}
    }
  }, [user]);

  const fetchTradeProof = useCallback(async (tradeId: string) => {
    if (!user) return null;
    const { data, error } = await supabase.from('futures_trades').select('proof').eq('id', tradeId).single();
    if (error) { console.error('Error fetching futures proof:', error); return null; }
    return (data as any)?.proof ?? null;
  }, [user]);

  useEffect(() => {
    if (!user) { setTrades([]); setDailyJournals([]); setLoading(false); return; }

    try {
      const cached = localStorage.getItem(`${CACHE_KEY}${user.id}`);
      if (cached) { setTrades(JSON.parse(cached)); setLoading(false); }
      const cachedDaily = localStorage.getItem(`${DAILY_CACHE_KEY}${user.id}`);
      if (cachedDaily) setDailyJournals(JSON.parse(cachedDaily));
    } catch {}

    fetchTrades(true);
    fetchDailyJournals();

    let channel: any = null;
    try {
      const name = `futures_changes_${user.id}_${Math.random().toString(36).substring(7)}`;
      channel = supabase
        .channel(name)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'futures_trades', filter: `userId=eq.${user.id}` }, () => fetchTrades())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'futures_daily_journal', filter: `userId=eq.${user.id}` }, () => fetchDailyJournals())
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription failed (futures)', err);
    }
    return () => { if (channel) { try { supabase.removeChannel(channel); } catch {} } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const addTrade = useCallback(async (tradeData: NewFuturesTrade) => {
    if (!user) return;
    const { error } = await supabase
      .from('futures_trades')
      .insert([{ ...tradeData, userId: user.id, createdAt: new Date().toISOString() }]);
    if (error) { console.error('Error adding futures trade:', error); throw error; }
    fetchTrades();
  }, [user, fetchTrades]);

  /** Bulk insert (imports). Inserts in chunks to stay under request limits. */
  const addTrades = useCallback(async (list: NewFuturesTrade[]) => {
    if (!user || list.length === 0) return;
    const now = new Date().toISOString();
    for (let i = 0; i < list.length; i += 50) {
      const chunk = list.slice(i, i + 50).map(t => ({ ...t, userId: user.id, createdAt: now }));
      const { error } = await supabase.from('futures_trades').insert(chunk);
      if (error) { console.error('Error importing futures trades:', error); throw error; }
    }
    fetchTrades();
  }, [user, fetchTrades]);

  const updateTrades = useCallback(async (tradeIds: string[], data: Partial<FuturesTrade>) => {
    if (!user) return;
    const { error } = await supabase.from('futures_trades').update(data).in('id', tradeIds);
    if (error) { console.error('Error updating futures trades:', error); throw error; }
    fetchTrades();
  }, [user, fetchTrades]);

  const deleteTrades = useCallback(async (tradeIds: string[]) => {
    if (!user) return;
    const { error } = await supabase.from('futures_trades').delete().in('id', tradeIds);
    if (error) { console.error('Error deleting futures trades:', error); throw error; }
    fetchTrades();
  }, [user, fetchTrades]);

  /** Upsert a daily journal row keyed by (userId, date) */
  const saveDailyJournal = useCallback(async (date: string, data: Partial<FuturesDailyJournal>) => {
    if (!user) return;
    const payload = { ...data, userId: user.id, date, updatedAt: new Date().toISOString() };
    delete (payload as any).id;
    delete (payload as any).createdAt;
    const { error } = await supabase
      .from('futures_daily_journal')
      .upsert(payload, { onConflict: 'userId,date' });
    if (error) { console.error('Error saving daily journal:', error); throw error; }
    fetchDailyJournals();
  }, [user, fetchDailyJournals]);

  return {
    trades, dailyJournals, loading, error,
    addTrade, addTrades, updateTrades, deleteTrades, fetchTradeProof, saveDailyJournal, refresh: fetchTrades,
  };
}
