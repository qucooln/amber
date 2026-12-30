import { kindWord } from '#lib/n5/desk/lens-filter.svelte.ts';
import { emptyFilter } from '#lib/n5/footage/footage-filter.ts';
import { parseQuery } from '#lib/n5/search/photo-query.ts';

describe('media type filters', () => {
  it.each([
    ['en', 'stills', 'live photos', 'videos'],
    ['zh-Hans', '静态', '实况', '视频'],
    ['zh-Hant', '靜態', '原況照片', '影片'],
    ['zh-TW', '靜態', '原況照片', '影片'],
    ['fr', 'stills', 'live photos', 'videos'],
  ])('turns each %s label back into the original search filter', (locale, photo, live, video) => {
    const words = { photo, live, video };
    for (const type of ['photo', 'live', 'video'] as const) {
      const text = kindWord(type, locale);
      expect(text).toBe(words[type]);
      expect(parseQuery(text, { cameras: [], places: [], people: [] })).toEqual([{ kind: 'type', text, type }]);
    }
  });

  it('reuses existing media filters when switching languages', () => {
    const filter = { ...emptyFilter(), q: '2025 视频 live photos' };
    expect(kindWord('video', 'zh-Hant', filter)).toBe('视频');
    expect(kindWord('live', 'zh-Hans', filter)).toBe('live photos');
    expect(kindWord('photo', 'zh-TW', filter)).toBe('靜態');
  });
});
