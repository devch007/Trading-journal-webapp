/**
 * The account filter shared by the Calendar and the Overview: every account, every active or every
 * closed (passed or failed) account, or one account.
 */
export type AccountStatus = 'active' | 'passed' | 'failed';
export type Src = 'cfd' | 'futures';
/** "all", "active", "inactive", or one account as "cfd:<id>" / "futures:<id>" */
export type AccountScope = string;
export interface AccountOpt { key: string; src: Src; id: string; name: string; status: AccountStatus }

export const STATUS_LABEL: Record<AccountStatus, string> = { active: 'Active', passed: 'Passed', failed: 'Failed' };

/** CFD accounts carry their own status; futures accounts are closed on the Accounts page */
export const cfdStatus = (s?: string): AccountStatus => (s === 'SUCCESS' ? 'passed' : s === 'FAILED' ? 'failed' : 'active');

export function buildOptions(
  cfd: { id: string; name: string; status?: string }[],
  fut: { id: string; name: string }[],
  closed: Record<string, { status: 'passed' | 'failed' }>,
): AccountOpt[] {
  return [
    ...cfd.map(a => ({ key: `cfd:${a.id}`, src: 'cfd' as const, id: a.id, name: a.name, status: cfdStatus(a.status) })),
    ...fut.map(a => ({ key: `futures:${a.id}`, src: 'futures' as const, id: a.id, name: a.name, status: (closed[a.id]?.status || 'active') as AccountStatus })),
  ];
}

/** The scope actually in force: a single account that is not among the options falls back to every account */
export function resolveScope(pick: AccountScope, opts: AccountOpt[]): { scope: AccountScope; picked: AccountOpt | null } {
  if (!pick.includes(':')) return { scope: pick === 'active' || pick === 'inactive' ? pick : 'all', picked: null };
  const picked = opts.find(o => o.key === pick) || null;
  return { scope: picked ? pick : 'all', picked };
}

/**
 * Whether a trade belongs to the scope. A trade with no account counts as active;
 * a trade on an account that no longer exists only shows under every account.
 */
export function matcher(scope: AccountScope, opts: AccountOpt[]): (src: Src, accountId?: string | null) => boolean {
  if (scope === 'all') return () => true;
  if (scope.includes(':')) return (src, id) => `${src}:${id}` === scope;
  const state = new Map(opts.map(o => [o.key, o.status]));
  const of = (src: Src, id?: string | null): AccountStatus | undefined => (id ? state.get(`${src}:${id}`) : 'active');
  if (scope === 'active') return (src, id) => of(src, id) === 'active';
  return (src, id) => { const st = of(src, id); return st === 'passed' || st === 'failed'; };
}

export function scopeLabel(scope: AccountScope, picked: AccountOpt | null): string | null {
  return picked ? picked.name : scope === 'active' ? 'active accounts' : scope === 'inactive' ? 'passed and failed accounts' : null;
}
