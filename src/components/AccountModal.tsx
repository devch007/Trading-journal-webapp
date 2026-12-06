import React, { useState, useEffect, useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Trash2, ChevronDown, Shield } from "lucide-react";
import { TradingRule } from "../hooks/useAccounts";
import { Modal, Field, Seg, Toggle, EASE } from "./futures/ui";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (account: any) => void;
  initialData?: any;
}

const PRESET_RULES: { name: string; type: TradingRule['type']; unit: string; defaultValue: number }[] = [
  { name: "Max trades per day", type: "max_trades_per_day", unit: "trades", defaultValue: 3 },
  { name: "Max loss per trade", type: "max_loss_per_trade", unit: "$", defaultValue: 200 },
  { name: "Daily loss limit", type: "daily_loss_limit", unit: "%", defaultValue: 1 },
];

function generateId(): string {
  return Math.random().toString(36).substring(2, 10);
}

export function AccountModal({ isOpen, onClose, onSubmit, initialData }: AccountModalProps) {
  const [name, setName] = useState("");
  const [firm, setFirm] = useState("FTMO");
  const [type, setType] = useState("ACTIVE EVALUATION");
  const [badge, setBadge] = useState("");
  const [initialCapital, setInitialCapital] = useState("100000");
  const [maxDrawdown, setMaxDrawdown] = useState("5.0");
  const [dailyDrawdown, setDailyDrawdown] = useState("1.2");
  const [commissionForex, setCommissionForex] = useState("5.0");
  const [commissionMetals, setCommissionMetals] = useState("5.0");
  const [status, setStatus] = useState("ACTIVE");
  const [rules, setRules] = useState<TradingRule[]>([]);
  const [showRules, setShowRules] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const formId = useId();

  // Fill the form each time the dialog opens (not on close, so it does not flicker while leaving)
  useEffect(() => {
    if (!isOpen) return;
    setEditing(!!initialData);
    setSaving(false);
    setError("");
    if (initialData) {
      setName(initialData.name || "");
      setFirm(initialData.firm || "FTMO");
      setType(initialData.type || "ACTIVE EVALUATION");
      setBadge(initialData.badge || "");
      setInitialCapital(initialData.initialCapital != null ? String(initialData.initialCapital) : "100000");
      setMaxDrawdown(initialData.maxDrawdown != null ? String(initialData.maxDrawdown) : "5.0");
      setDailyDrawdown(initialData.dailyDrawdown != null ? String(initialData.dailyDrawdown) : "1.2");
      setCommissionForex(initialData.commissionForex != null ? String(initialData.commissionForex) : "5.0");
      setCommissionMetals(initialData.commissionMetals != null ? String(initialData.commissionMetals) : "5.0");
      setStatus(initialData.status || "ACTIVE");
      setRules(initialData.rules || []);
      setShowRules((initialData.rules || []).length > 0);
    } else {
      setName("");
      setFirm("FTMO");
      setType("ACTIVE EVALUATION");
      setBadge("");
      setInitialCapital("100000");
      setMaxDrawdown("5.0");
      setDailyDrawdown("1.2");
      setCommissionForex("5.0");
      setCommissionMetals("5.0");
      setStatus("ACTIVE");
      setRules([]);
      setShowRules(false);
    }
  }, [initialData, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const accountData = {
      name,
      firm,
      type,
      badge,
      initialCapital: parseFloat(initialCapital),
      maxDrawdown: parseFloat(maxDrawdown),
      dailyDrawdown: parseFloat(dailyDrawdown),
      commissionForex: parseFloat(commissionForex) || 0,
      commissionMetals: parseFloat(commissionMetals) || 0,
      status,
      rules: rules.length > 0 ? rules : [],
    };

    setSaving(true);
    setError("");
    try {
      await onSubmit(accountData);
      onClose();
    } catch {
      setError("Could not save the account. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const addPresetRule = (preset: typeof PRESET_RULES[0]) => {
    const alreadyExists = rules.some(r => r.type === preset.type);
    if (alreadyExists) return;
    setRules(prev => [...prev, {
      id: generateId(),
      name: preset.name,
      type: preset.type,
      value: preset.defaultValue,
      unit: preset.unit,
      enabled: true,
    }]);
  };

  const addCustomRule = () => {
    setRules(prev => [...prev, {
      id: generateId(),
      name: "",
      type: "custom",
      value: 0,
      unit: "trades",
      enabled: true,
    }]);
  };

  const updateRule = (id: string, field: keyof TradingRule, value: any) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r));
  };

  const removeRule = (id: string) => {
    setRules(prev => prev.filter(r => r.id !== id));
  };

  const activeRules = rules.filter(r => r.enabled).length;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={editing ? "Edit account" : "New account"}
      sub="Capital, drawdown limits and trading rules"
      footer={
        <>
          {error && <span className="text-[12px] ink-down mr-auto">{error}</span>}
          <button type="button" className="ink-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className="ink-btn" disabled={saving}>
            {saving ? "Saving" : editing ? "Save changes" : "Create account"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Account name">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="ink-input" placeholder="100K funded" required />
          </Field>
          <Field label="Firm or broker">
            <input type="text" value={firm} onChange={(e) => setFirm(e.target.value)} className="ink-input" placeholder="FTMO" required />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Account type">
            <input type="text" value={type} onChange={(e) => setType(e.target.value)} className="ink-input" placeholder="Evaluation, funded, personal" required />
          </Field>
          <Field label="Badge or ID" hint="Optional">
            <input type="text" value={badge} onChange={(e) => setBadge(e.target.value)} className="ink-input" placeholder="STP-2044" />
          </Field>
        </div>

        <Field label="Starting capital ($)">
          <input type="number" step="any" value={initialCapital} onChange={(e) => setInitialCapital(e.target.value)} className="ink-input ink-tnum" placeholder="100000" required />
        </Field>

        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Daily drawdown (%)">
            <input type="number" step="0.1" value={dailyDrawdown} onChange={(e) => setDailyDrawdown(e.target.value)} className="ink-input ink-tnum" placeholder="5.0" required />
          </Field>
          <Field label="Max drawdown (%)">
            <input type="number" step="0.1" value={maxDrawdown} onChange={(e) => setMaxDrawdown(e.target.value)} className="ink-input ink-tnum" placeholder="10.0" required />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Forex commission" hint="$ per lot">
            <input type="number" step="0.1" min="0" value={commissionForex} onChange={(e) => setCommissionForex(e.target.value)} className="ink-input ink-tnum" placeholder="5.0" required />
          </Field>
          <Field label="Metals commission" hint="$ per lot">
            <input type="number" step="0.1" min="0" value={commissionMetals} onChange={(e) => setCommissionMetals(e.target.value)} className="ink-input ink-tnum" placeholder="5.0" required />
          </Field>
        </div>

        <div>
          <span className="ink-label block mb-1.5">Status</span>
          <Seg value={status} onChange={setStatus} options={[["ACTIVE", "Active"], ["SUCCESS", "Passed"], ["FAILED", "Failed"]] as const} />
        </div>

        {/* Trading rules */}
        <div className="ink-well">
          <button type="button" onClick={() => setShowRules(!showRules)} aria-expanded={showRules} className="flex items-center justify-between gap-3 w-full px-3.5 py-3 cursor-pointer">
            <span className="flex items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 ink-t3 shrink-0" />
              <span className="text-[13px]" style={{ fontWeight: 500 }}>Trading rules</span>
              {rules.length > 0 && <span className="ink-chip ink-chip-up">{activeRules} active</span>}
            </span>
            <motion.span animate={{ rotate: showRules ? 180 : 0 }} transition={{ duration: 0.25, ease: EASE }} className="ink-t3 shrink-0 inline-flex">
              <ChevronDown className="w-4 h-4" />
            </motion.span>
          </button>

          <AnimatePresence initial={false}>
            {showRules && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                <div className="px-3.5 pb-3.5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_RULES.map(preset => {
                      const exists = rules.some(r => r.type === preset.type);
                      return (
                        <button key={preset.type} type="button" onClick={() => addPresetRule(preset)} disabled={exists} className="ink-chip" style={exists ? { opacity: 0.4, cursor: "not-allowed" } : undefined}>
                          <Plus className="w-3 h-3" />{preset.name}
                        </button>
                      );
                    })}
                    <button type="button" onClick={addCustomRule} className="ink-chip">
                      <Plus className="w-3 h-3" />Custom rule
                    </button>
                  </div>

                  {rules.length === 0 && <p className="text-[12px] ink-t3">No rules yet. Add a preset or write your own.</p>}

                  <AnimatePresence initial={false}>
                    {rules.map((rule) => (
                      <motion.div key={rule.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}
                        className="flex items-center gap-3 p-3 rounded-[10px] border" style={{ background: "var(--i-panel)", borderColor: "var(--i-line)" }}>
                        <Toggle on={rule.enabled} onChange={(v) => updateRule(rule.id, 'enabled', v)} label={`${rule.name || 'Rule'} on or off`} />

                        <div className="flex-1 min-w-0 flex flex-col gap-2 transition-opacity" style={{ opacity: rule.enabled ? 1 : 0.5 }}>
                          {rule.type === 'custom' ? (
                            <input type="text" value={rule.name} onChange={(e) => updateRule(rule.id, 'name', e.target.value)} placeholder="Rule name" aria-label="Rule name" className="ink-input" style={{ padding: "6px 10px" }} />
                          ) : (
                            <span className="text-[13px]" style={{ fontWeight: 500 }}>{rule.name}</span>
                          )}
                          <div className="flex items-center gap-2">
                            <span className="text-[11.5px] ink-t3">Limit</span>
                            <input type="number" step="any" min="0" value={rule.value || ''} onChange={(e) => updateRule(rule.id, 'value', parseFloat(e.target.value) || 0)} aria-label="Limit" className="ink-input ink-tnum" style={{ width: 88, padding: "5px 9px" }} />
                            {rule.type === 'custom' ? (
                              <select value={rule.unit} onChange={(e) => updateRule(rule.id, 'unit', e.target.value)} aria-label="Unit" className="ink-input" style={{ width: 92, paddingTop: 5, paddingBottom: 5 }}>
                                <option value="trades">trades</option>
                                <option value="$">$</option>
                                <option value="%">%</option>
                              </select>
                            ) : (
                              <span className="text-[12px] ink-t3">{rule.unit}</span>
                            )}
                          </div>
                        </div>

                        <button type="button" onClick={() => removeRule(rule.id)} className="ink-icon-btn shrink-0" aria-label="Remove rule" title="Remove rule">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </form>
    </Modal>
  );
}
