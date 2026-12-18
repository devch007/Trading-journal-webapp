import React from 'react';
import { STATUS_LABEL, type AccountOpt, type AccountScope, type AccountStatus } from '../lib/accountFilter';

const CHIP: Record<AccountStatus, string> = { active: '', passed: 'ink-chip-up', failed: 'ink-chip-down' };

/** Every account, every active or closed account, or one account, grouped by whether it is still active */
export function AccountFilterSelect({ options, scope, onChange, showSrc, className }: {
  options: AccountOpt[]; scope: AccountScope; onChange: (v: AccountScope) => void; showSrc?: boolean; className?: string;
}) {
  if (!options.length) return null;
  const active = options.filter(o => o.status === 'active'), inactive = options.filter(o => o.status !== 'active');
  const src = (o: AccountOpt) => (showSrc ? ` · ${o.src === 'cfd' ? 'CFD' : 'Futures'}` : '');
  return (
    <select className={`ink-input !w-auto min-w-0 max-w-[240px] !py-2 text-[13px] ${className || ''}`} aria-label="Account" value={scope} onChange={e => onChange(e.target.value)}>
      <option value="all">All accounts</option>
      <option value="active">All active accounts ({active.length})</option>
      <option value="inactive" disabled={!inactive.length}>All inactive accounts ({inactive.length})</option>
      {active.length > 0 && <optgroup label="Active">{active.map(o => <option key={o.key} value={o.key}>{o.name}{src(o)}</option>)}</optgroup>}
      {inactive.length > 0 && <optgroup label="Inactive · passed or failed">{inactive.map(o => <option key={o.key} value={o.key}>{o.name} · {STATUS_LABEL[o.status]}{src(o)}</option>)}</optgroup>}
    </select>
  );
}

/** A small Active / Passed / Failed label for the account being shown */
export function AccountStatusChip({ account, className }: { account: AccountOpt | null; className?: string }) {
  if (!account) return null;
  return <span className={`ink-chip shrink-0 ${CHIP[account.status]} ${className || ''}`} style={{ fontSize: 10 }}>{STATUS_LABEL[account.status]}</span>;
}
