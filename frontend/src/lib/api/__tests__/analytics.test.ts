import { describe, expect, it } from 'vitest';
import { analyticsQueryString } from '@/lib/api/analytics';

describe('analytics api', () => {
  it('builds the dashboard query string, sending from/to only for a custom range and fresh only when asked', () => {
    expect(analyticsQueryString({ institution_id: 'i1', window: '30d' })).toBe('institution_id=i1&window=30d');
    expect(analyticsQueryString({ institution_id: 'i1', class_id: 'c1', window: 'class' })).toBe(
      'institution_id=i1&window=class&class_id=c1',
    );
    expect(
      analyticsQueryString({ institution_id: 'i1', window: 'custom', from: '2026-09-01', to: '2026-09-30', fresh: true }),
    ).toBe('institution_id=i1&window=custom&from=2026-09-01&to=2026-09-30&fresh=1');
    expect(analyticsQueryString({ institution_id: 'i1', window: '7d', from: '2026-09-01', to: '2026-09-30' })).toBe(
      'institution_id=i1&window=7d',
    );
  });
});
