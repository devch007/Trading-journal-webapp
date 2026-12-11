import { describe, it, expect } from 'vitest';
import { missingColumn, fixedDate } from './useTrades';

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

describe('fixedDate', () => {
  it('reads "Today" and "Yesterday" against the day the trade was logged', () => {
    const logged = new Date(2026, 9, 12, 18, 0).toISOString();
    expect(new Date(fixedDate('Today, 14:30:00', logged)).toString()).toBe(new Date(2026, 9, 12, 14, 30).toString());
    expect(new Date(fixedDate('Yesterday, 09:05', logged)).toString()).toBe(new Date(2026, 9, 11, 9, 5).toString());
  });
  it('leaves real dates alone', () => {
    expect(fixedDate('2026-12-10T09:00:00.000Z', '2026-12-11T00:00:00.000Z')).toBe('2026-12-10T09:00:00.000Z');
    expect(fixedDate('Today, 10:00', null)).toBe('Today, 10:00');
  });
});
