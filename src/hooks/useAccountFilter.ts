import { useMemo, useState } from 'react';
import { useAccountContext } from '../contexts/AccountContext';
import { useFuturesAccounts } from './useFuturesAccounts';
import { useFuturesAccountStatus } from './useFuturesAccountStatus';
import { buildOptions, matcher, resolveScope, scopeLabel, type AccountScope } from '../lib/accountFilter';

/**
 * The account picked on a page, with the accounts on offer for the source shown.
 * With a storage key the pick is remembered on this device.
 */
export function useAccountFilter(source: 'all' | 'cfd' | 'futures', initial: AccountScope = 'all', storageKey?: string) {
  const { accounts: cfd } = useAccountContext();
  const { accounts: fut } = useFuturesAccounts();
  const { closed } = useFuturesAccountStatus();
  const [pick, setPickState] = useState<AccountScope>(() => {
    if (storageKey) { try { const v = localStorage.getItem(storageKey); if (v) return v; } catch { /* default */ } }
    return initial;
  });
  const setPick = (v: AccountScope) => { setPickState(v); if (storageKey) { try { localStorage.setItem(storageKey, v); } catch { /* this visit only */ } } };

  const all = useMemo(() => buildOptions(cfd as any[], fut, closed), [cfd, fut, closed]);
  const options = useMemo(() => (source === 'all' ? all : all.filter(o => o.src === source)), [all, source]);
  // While accounts are still loading a remembered account is kept, not dropped
  const { scope, picked } = resolveScope(pick, options.length || !pick.includes(':') ? options : all);
  const matches = useMemo(() => matcher(scope, all), [scope, all]);
  return {
    options, scope, picked, setPick, matches,
    label: scopeLabel(scope, picked),
    showSrc: source === 'all' && options.some(o => o.src === 'cfd') && options.some(o => o.src === 'futures'),
  };
}
