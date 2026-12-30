import { whenText } from '#lib/n5/desk/when-text.ts';
import { describe, expect, it } from 'vitest';

describe('whenText', () => {
  const say = (key: string, { time }: { time: string }) =>
    `${key === 'n5_status_today' ? 'today' : 'yesterday'} ${time}`;
  const now = new Date(2026, 11, 17, 16, 0).getTime();

  it('says today, yesterday, or the date', () => {
    expect(whenText(new Date(2026, 11, 17, 3, 0).toISOString(), say, 'en-GB', now)).toBe('today 03:00');
    expect(whenText(new Date(2026, 11, 16, 3, 0).toISOString(), say, 'en-GB', now)).toBe('yesterday 03:00');
    expect(whenText(new Date(2026, 11, 10, 3, 0).toISOString(), say, 'en-GB', now)).toBe('10 Dec 03:00');
  });
});
