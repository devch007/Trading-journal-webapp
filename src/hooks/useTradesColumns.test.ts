import { describe, it, expect } from 'vitest';
import { missingColumn } from './useTrades';

describe('missingColumn', () => {
  it('reads the column from a failed read', () => {
    expect(missingColumn({ message: 'column trades.commission does not exist' })).toBe('commission');
    expect(missingColumn({ message: 'column "tradeType" does not exist' })).toBe('tradeType');
  });
  it('reads the column from a failed save', () => {
    expect(missingColumn({ message: "Could not find the 'checklist' column of 'trades' in the schema cache" })).toBe('checklist');
  });
  it('ignores other errors', () => {
    expect(missingColumn({ message: 'permission denied for table trades' })).toBeNull();
    expect(missingColumn(null)).toBeNull();
  });
});
