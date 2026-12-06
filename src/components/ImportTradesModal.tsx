import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Check, Layers } from 'lucide-react';
import { Modal, money, tone } from './futures/ui';
import { useStrategies } from '../contexts/StrategyContext';

export interface ExtractedTrade {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  volume: number | string;
  entry_price: number | string;
  exit_price: number | string;
  profit: number | string;
  session: 'Asian' | 'London' | 'NY' | 'Else';
  commission?: number | string;
  confidence?: 'High' | 'Medium' | 'Low';
  strategy?: string;
  date_time?: string; // e.g. "2026.04.03 14:30" extracted from screenshot
  close_reason?: string; // e.g. "Market", "Stop loss", "Take profit"
  /** Anything the importer wants back unchanged when the row is saved (CSV rows carry their parsed source here) */
  meta?: unknown;
}

interface ImportTradesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (trades: any[]) => void;
  initialData?: { trades: any[] } | null;
  /** Where the rows came from. Changes the wording, and for a CSV the fees are taken as written. */
  source?: 'screenshot' | 'csv';
  /** Shown above the rows: skipped duplicates, lines that could not be read */
  notice?: React.ReactNode;
}

export function ImportTradesModal({ isOpen, onClose, onSave, initialData, source = 'screenshot', notice }: ImportTradesModalProps) {
  const fromCsv = source === 'csv';
  const [trades, setTrades] = useState<ExtractedTrade[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const { strategies } = useStrategies();

  useEffect(() => {
    if (isOpen) {
      if (initialData && initialData.trades) {
        setTrades(
          initialData.trades.map((t, i) => ({
            id: Math.random().toString(36).substring(7),
            symbol: t.symbol || '',
            type: t.type === 'SELL' ? 'SELL' : 'BUY',
            volume: t.volume || '',
            entry_price: t.entry_price || '',
            exit_price: t.exit_price || '',
            profit: t.profit ?? '',
            session: t.session || 'Else',
            commission: t.commission || 0,
            confidence: t.confidence || 'High',
            strategy: t.strategy || '',
            date_time: t.date_time || '',
            close_reason: t.close_reason || 'Unknown',
            meta: t.meta,
          }))
        );
      } else {
        setTrades([]);
      }
      setSelectedIds([]);
    }
  }, [isOpen, initialData]);

  const handleAddRow = () => {
    setTrades([
      ...trades,
      {
        id: Math.random().toString(36).substring(7),
        symbol: '',
        type: 'BUY',
        volume: '',
        entry_price: '',
        exit_price: '',
        profit: '',
        session: 'Else',
        commission: 0,
        strategy: '',
        date_time: '',
        close_reason: 'Unknown',
      }
    ]);
  };

  const handleRemoveRow = (id: string) => {
    setTrades(trades.filter(t => t.id !== id));
    setSelectedIds(prev => prev.filter(i => i !== id));
  };

  const handleChange = (id: string, field: keyof ExtractedTrade, value: any) => {
    setTrades(trades.map(t => {
      if (t.id === id) {
        return { ...t, [field]: value };
      }
      return t;
    }));
  };

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const handleClubSelected = () => {
    if (selectedIds.length < 2) return;

    const selectedTrades = trades.filter(t => selectedIds.includes(t.id));
    const unselectedTrades = trades.filter(t => !selectedIds.includes(t.id));

    let totalVolume = 0;
    let totalProfit = 0;
    let totalCommission = 0;
    let weightedEntrySum = 0;
    let weightedExitSum = 0;

    selectedTrades.forEach(t => {
      const vol = parseFloat(t.volume as string) || 0;
      totalVolume += vol;
      totalProfit += parseFloat(t.profit as string) || 0;
      totalCommission += parseFloat(t.commission as string) || 0;
      
      weightedEntrySum += (parseFloat(t.entry_price as string) || 0) * vol;
      weightedExitSum += (parseFloat(t.exit_price as string) || 0) * vol;
    });

    const avgEntry = totalVolume > 0 ? (weightedEntrySum / totalVolume) : 0;
    const avgExit = totalVolume > 0 ? (weightedExitSum / totalVolume) : 0;

    // Base trade for symbol, session, strategy, date
    const baseTrade = selectedTrades[0]; 

    const mergedTrade: ExtractedTrade = {
      ...baseTrade,
      volume: totalVolume.toFixed(2),
      profit: totalProfit.toFixed(2),
      commission: totalCommission.toFixed(2),
      entry_price: avgEntry > 0 ? avgEntry.toFixed(5) : '',
      exit_price: avgExit > 0 ? avgExit.toFixed(5) : '',
    };

    setTrades([...unselectedTrades, mergedTrade]);
    setSelectedIds([]);
  };

  const summary = useMemo(() => {
    const totalTrades = trades.length;
    const totalProfit = trades.reduce((sum, t) => {
      const p = parseFloat(t.profit as string);
      return sum + (isNaN(p) ? 0 : p);
    }, 0);
    return { totalTrades, totalProfit };
  }, [trades]);

  const handleSave = () => {
    // Clean data before saving
    const cleanedTrades = trades.map(t => ({
      symbol: t.symbol,
      type: t.type,
      volume: parseFloat(t.volume as string) || 0,
      entry_price: parseFloat(t.entry_price as string) || 0,
      exit_price: parseFloat(t.exit_price as string) || 0,
      profit: parseFloat(t.profit as string) || 0,
      session: t.session,
      commission: parseFloat(t.commission as string) || 0,
      strategy: t.strategy || '',
      date_time: t.date_time || '',
      close_reason: t.close_reason || 'Unknown',
      meta: t.meta,
    }));
    onSave(cleanedTrades);
    onClose();
  };

  const allPicked = trades.length > 0 && selectedIds.length === trades.length;
  const toggleAll = () => setSelectedIds(allPicked ? [] : trades.map(t => t.id));
  const hasInvalid = trades.some(t => !t.symbol || t.volume === '' || t.profit === '');

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      width={1180}
      title="Check the trades before saving"
      sub={fromCsv ? "These were read from your CSV file. Fix anything that looks wrong, then save." : "These were read from your screenshot. Fix anything that looks wrong, then save."}
      footer={
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
          <div className="flex items-center gap-6 sm:mr-auto">
            <div>
              <div className="ink-label">Trades</div>
              <div className="text-[17px] ink-num mt-0.5">{summary.totalTrades}</div>
            </div>
            <div>
              <div className="ink-label">Total P&L</div>
              <div className={`text-[17px] ink-num mt-0.5 ${tone(summary.totalProfit)}`}>{money(summary.totalProfit)}</div>
            </div>
            {hasInvalid && <span className="text-[12px] ink-down">Some rows are missing a symbol, size or profit.</span>}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button className="ink-btn-ghost" onClick={onClose}>Cancel</button>
            <button className="ink-btn" onClick={handleSave} disabled={trades.length === 0}>Save {trades.length || ''} trade{trades.length === 1 ? '' : 's'}</button>
          </div>
        </div>
      }
    >
      {notice && <div className="ink-well px-4 py-3 mb-4 text-[12.5px] ink-t2">{notice}</div>}
      <div className="lg:overflow-x-auto ink-scroll">
        <div className="lg:min-w-[1080px]">
          {trades.length > 0 && (
            <div className={`hidden lg:grid ${COLS} gap-2 px-3 pb-2 ink-label items-center`}>
              <Tick on={allPicked} onClick={toggleAll} label="Select all" />
              <span>Date and time</span><span>Symbol</span><span>Side</span><span>Lots</span><span>Entry</span><span>Exit</span><span>Profit</span><span>Session</span><span>Closed by</span><span>Strategy</span><span>Fees</span><span />
            </div>
          )}

          {trades.length === 0 && (
            <div className="ink-well py-10 px-6 text-center">
              <h3 className="text-[15px]">No trades to review</h3>
              <p className="text-[13px] ink-t3 mt-1.5">Add a row to enter one by hand.</p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {trades.map((trade) => {
              const isInvalid = !trade.symbol || trade.volume === '' || trade.profit === '';
              const picked = selectedIds.includes(trade.id);
              const profit = parseFloat(trade.profit as string);
              const strategyNames = strategies.map(s => s.name);
              return (
                <div
                  key={trade.id}
                  className={`ink-well grid grid-cols-2 sm:grid-cols-3 ${LG_COLS} gap-2 items-end lg:items-center p-3`}
                  style={{ borderColor: isInvalid ? 'color-mix(in srgb, var(--i-down) 50%, transparent)' : picked ? 'var(--i-line-2)' : undefined }}
                >
                  <div className="col-span-2 sm:col-span-3 lg:col-span-1 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[12px] ink-t3">
                      <Tick on={picked} onClick={() => toggleSelection(trade.id)} label="Select trade" />
                      <span className="lg:hidden">Select</span>
                    </span>
                    <button onClick={() => handleRemoveRow(trade.id)} className="ink-icon-btn lg:hidden" aria-label="Remove trade"><Trash2 className="w-4 h-4" /></button>
                  </div>

                  <Cell label="Date and time">
                    <input type="text" value={trade.date_time || ''} onChange={(e) => handleChange(trade.id, 'date_time', e.target.value)} placeholder="2026.04.03 14:30" className={`${INPUT} ink-tnum`} />
                  </Cell>

                  <Cell label="Symbol">
                    <div className="flex gap-1">
                      <input type="text" value={trade.symbol} onChange={(e) => handleChange(trade.id, 'symbol', e.target.value.toUpperCase())} placeholder="EURUSD" className={`${INPUT} min-w-0 flex-1`} />
                      {trade.confidence && !fromCsv && (
                        <select
                          value={trade.confidence}
                          onChange={(e) => handleChange(trade.id, 'confidence', e.target.value)}
                          className={`${INPUT} !w-[70px] shrink-0`}
                          style={{ color: trade.confidence === 'High' ? 'var(--i-up)' : trade.confidence === 'Medium' ? 'var(--i-warn)' : 'var(--i-down)' }}
                          aria-label="How sure the reading is"
                          title="How sure the reading is"
                        >
                          <option value="High">High</option>
                          <option value="Medium">Med</option>
                          <option value="Low">Low</option>
                        </select>
                      )}
                    </div>
                  </Cell>

                  <Cell label="Side">
                    <select value={trade.type} onChange={(e) => handleChange(trade.id, 'type', e.target.value)} className={`${INPUT} ${trade.type === 'BUY' ? 'ink-up' : 'ink-down'}`}>
                      <option value="BUY">Buy</option>
                      <option value="SELL">Sell</option>
                    </select>
                  </Cell>

                  <Cell label="Lots">
                    <input type="number" step="0.01" value={trade.volume} onChange={(e) => handleChange(trade.id, 'volume', e.target.value)} placeholder="1.00" className={`${INPUT} ink-tnum`} />
                  </Cell>

                  <Cell label="Entry">
                    <input type="number" step="0.00001" value={trade.entry_price} onChange={(e) => handleChange(trade.id, 'entry_price', e.target.value)} placeholder="0.0000" className={`${INPUT} ink-tnum`} />
                  </Cell>

                  <Cell label="Exit">
                    <input type="number" step="0.00001" value={trade.exit_price} onChange={(e) => handleChange(trade.id, 'exit_price', e.target.value)} placeholder="0.0000" className={`${INPUT} ink-tnum`} />
                  </Cell>

                  <Cell label="Profit">
                    <input type="number" step="0.01" value={trade.profit} onChange={(e) => handleChange(trade.id, 'profit', e.target.value)} placeholder="0.00" className={`${INPUT} ink-tnum ${profit > 0 ? 'ink-up' : profit < 0 ? 'ink-down' : ''}`} />
                  </Cell>

                  <Cell label="Session">
                    <select value={trade.session} onChange={(e) => handleChange(trade.id, 'session', e.target.value)} className={INPUT}>
                      <option value="Asian">Asian</option>
                      <option value="London">London</option>
                      <option value="NY">NY</option>
                      <option value="Else">Other</option>
                    </select>
                  </Cell>

                  <Cell label="Closed by">
                    <select
                      value={trade.close_reason || 'Unknown'}
                      onChange={(e) => handleChange(trade.id, 'close_reason', e.target.value)}
                      className={`${INPUT} ${trade.close_reason === 'Stop loss' ? 'ink-down' : trade.close_reason === 'Take profit' ? 'ink-up' : ''}`}
                    >
                      <option value="Market">Market</option>
                      <option value="Stop loss">Stop loss</option>
                      <option value="Take profit">Take profit</option>
                      <option value="Unknown">Unknown</option>
                    </select>
                  </Cell>

                  <Cell label="Strategy">
                    <select value={trade.strategy || ''} onChange={(e) => handleChange(trade.id, 'strategy', e.target.value)} className={INPUT}>
                      <option value="">None</option>
                      {trade.strategy && !strategyNames.includes(trade.strategy) && <option value={trade.strategy}>{trade.strategy}</option>}
                      {strategies.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                  </Cell>

                  <Cell label="Fees">
                    <input type="number" step="0.01" value={trade.commission} onChange={(e) => handleChange(trade.id, 'commission', e.target.value)} placeholder="0.00" className={`${INPUT} ink-tnum`} />
                  </Cell>

                  <button onClick={() => handleRemoveRow(trade.id)} className="ink-icon-btn hidden lg:inline-flex" aria-label="Remove trade"><Trash2 className="w-4 h-4" /></button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <button onClick={handleAddRow} className="ink-btn-ghost ink-btn-sm"><Plus className="w-3.5 h-3.5" /> Add a row</button>
            {selectedIds.length > 1 && (
              <button onClick={handleClubSelected} className="ink-btn-ghost ink-btn-sm" title="Combine the selected rows into one trade">
                <Layers className="w-3.5 h-3.5" /> Merge {selectedIds.length} into one
              </button>
            )}
            <span className="text-[12px] ink-t4">{fromCsv ? "Fees come off the profit. Leave them at 0 when the profit is already net." : "Leave fees at 0 to use your account's commission rate."}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

const COLS = "grid-cols-[18px_1.5fr_1.7fr_0.8fr_0.8fr_1fr_1fr_0.9fr_0.9fr_1.1fr_1.1fr_0.8fr_32px]";
const LG_COLS = "lg:grid-cols-[18px_1.5fr_1.7fr_0.8fr_0.8fr_1fr_1fr_0.9fr_0.9fr_1.1fr_1.1fr_0.8fr_32px]";
const INPUT = "ink-input !pl-2.5 !py-2 !text-[12.5px]";

/** A field that shows its own label on small screens, where the column header is hidden */
function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="ink-label block mb-1 lg:hidden">{label}</span>
      {children}
    </label>
  );
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} onClick={onClick} className="w-[18px] h-[18px] shrink-0 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors"
      style={{ background: on ? 'var(--i-cta)' : 'transparent', border: `1px solid ${on ? 'transparent' : 'var(--i-line-2)'}`, color: 'var(--i-cta-tx)' }}>
      {on && <Check className="w-3 h-3" strokeWidth={3} />}
    </button>
  );
}
