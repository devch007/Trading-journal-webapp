import { describe, expect, it, vi } from 'vitest';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../lib/cloudDocs', () => ({ pushDoc: () => {}, syncDoc: () => () => {} }));

import { cleanClosed } from './useFuturesAccountStatus';

describe('cleanClosed', () => {
  it('keeps passed and failed accounts with their dates', () => {
    expect(cleanClosed({ a: { status: 'passed', at: '2026-12-07T10:00:00Z' }, b: { status: 'failed' } }))
      .toEqual({ a: { status: 'passed', at: '2026-12-07T10:00:00Z' }, b: { status: 'failed', at: '' } });
  });
  it('drops anything else', () => {
    expect(cleanClosed({ a: { status: 'active' }, b: null, c: 'passed' })).toEqual({});
    expect(cleanClosed(null)).toEqual({});
    expect(cleanClosed('nope')).toEqual({});
  });
});
