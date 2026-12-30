import { spanText } from './span-text.ts';

const at = (year: number, month: number, date: number, hour = 12) => new Date(year, month - 1, date, hour);

describe('spanText, how long an album spans (the design’s page heads)', () => {
  it('says one day as the day, whatever the hours', () => {
    expect(spanText(at(2026, 11, 29, 8), at(2026, 11, 29, 22), 'zh-CN')).toBe('2026/11/29');
  });

  it('says a trip of days as from the day to the day, the year once', () => {
    expect(spanText(at(2022, 9, 8), at(2022, 9, 17), 'zh-CN')).toBe('2022/9/8 – 9/17');
    expect(spanText(at(2022, 9, 8), at(2022, 10, 30), 'zh-CN')).toBe('2022/9/8 – 10/30');
  });

  it('says months of one year as months', () => {
    for (const language of ['zh-CN', 'zh-Hant', 'zh-TW', 'ZH_hk', 'ja-JP']) {
      expect(spanText(at(2026, 2, 3), at(2026, 11, 20), language)).toBe('2026年2–11月');
    }
    expect(spanText(at(2026, 2, 3), at(2026, 11, 20), 'en-US')).toBe('Feb – Nov 2026');
  });

  it('says years as years; across a new year, a short stay by the day', () => {
    expect(spanText(at(2013, 1, 12), at(2026, 12, 13), 'zh-CN')).toBe('2013 – 2026');
    expect(spanText(at(2025, 6, 1), at(2026, 1, 5), 'zh-CN')).toBe('2025 – 2026');
    expect(spanText(at(2025, 12, 20), at(2026, 1, 5), 'zh-CN')).toBe('2025/12/20 – 2026/1/5');
  });

  it('takes the two ends in either order, as dates or as ISO strings', () => {
    expect(spanText(at(2022, 9, 17).toISOString(), at(2022, 9, 8).toISOString(), 'zh-CN')).toBe('2022/9/8 – 9/17');
  });
});
