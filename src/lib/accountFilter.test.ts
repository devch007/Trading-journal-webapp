import { describe, expect, it } from 'vitest';
import { buildOptions, cfdStatus, matcher, resolveScope, scopeLabel } from './accountFilter';

const opts = buildOptions(
  [{ id: 'c1', name: 'FTMO', status: 'ACTIVE' }, { id: 'c2', name: 'FN', status: 'SUCCESS' }, { id: 'c3', name: 'E8', status: 'FAILED' }],
  [{ id: 'f1', name: 'Apex' }, { id: 'f2', name: 'Topstep' }],
  { f2: { status: 'failed' } },
);

describe('account filter', () => {
  it('reads CFD status and futures closures', () => {
    expect(cfdStatus('SUCCESS')).toBe('passed');
    expect(cfdStatus(undefined)).toBe('active');
    expect(opts.map(o => `${o.key}=${o.status}`)).toEqual(['cfd:c1=active', 'cfd:c2=passed', 'cfd:c3=failed', 'futures:f1=active', 'futures:f2=failed']);
  });

  it('falls back to every account when the picked one is not on offer', () => {
    expect(resolveScope('futures:f1', opts).scope).toBe('futures:f1');
    expect(resolveScope('futures:f1', opts.filter(o => o.src === 'cfd'))).toEqual({ scope: 'all', picked: null });
    expect(resolveScope('nonsense', opts).scope).toBe('all');
  });

  it('matches trades to the scope', () => {
    const active = matcher('active', opts), inactive = matcher('inactive', opts), one = matcher('cfd:c2', opts);
    expect([active('cfd', 'c1'), active('cfd', 'c2'), active('futures', null), active('futures', 'gone')]).toEqual([true, false, true, false]);
    expect([inactive('cfd', 'c3'), inactive('futures', 'f2'), inactive('futures', 'f1'), inactive('cfd', undefined)]).toEqual([true, true, false, false]);
    expect([one('cfd', 'c2'), one('futures', 'c2')]).toEqual([true, false]);
    expect(matcher('all', opts)('cfd', 'gone')).toBe(true);
  });

  it('names the scope', () => {
    expect(scopeLabel('all', null)).toBeNull();
    expect(scopeLabel('inactive', null)).toBe('passed and failed accounts');
    expect(scopeLabel('cfd:c2', opts[1])).toBe('FN');
  });
});
