import { describe, it, expect } from 'vitest';
import { parseAnswer } from './CoachBlocks';

describe('parseAnswer', () => {
  it('splits prose, charts, stats and options', () => {
    const parts = parseAnswer('Hello\n\n```stats\n[{"label":"Win rate","value":"50%"}]\n```\n\n```chart\n{"type":"line","unit":"$","data":[{"label":"a","value":1},{"label":"b","value":2}]}\n```\nBye\n```options\n["One","Two"]\n```');
    expect(parts.map(p => p.t)).toEqual(['md', 'stats', 'chart', 'md', 'options']);
  });
  it('drops malformed or unfinished blocks instead of showing them', () => {
    expect(parseAnswer('Hi\n```chart\n{not json}\n```')).toEqual([{ t: 'md', text: 'Hi' }]);
    expect(parseAnswer('Hi\n```options\n["One"')).toEqual([{ t: 'md', text: 'Hi' }]);
  });
});
