import { MAX_RECENT, forgetSearch, recentSearches, rememberSearch } from './recent-searches.ts';

describe('recent searches', () => {
  beforeEach(() => localStorage.removeItem('n5.photos.recent'));

  it('keeps the newest first, once each, a few of them', () => {
    rememberSearch('冰岛 航拍');
    rememberSearch('  ');
    rememberSearch('去年 合肥');
    rememberSearch('冰岛 航拍');
    expect(recentSearches()).toEqual(['冰岛 航拍', '去年 合肥']);
    for (let index = 0; index < 10; index++) {
      rememberSearch(`q${index}`);
    }
    expect(recentSearches()).toHaveLength(MAX_RECENT);
    expect(recentSearches()[0]).toBe('q9');
  });

  it('only forgets the selected query', () => {
    rememberSearch('合肥');
    rememberSearch('去年 合肥');
    forgetSearch('合肥');
    expect(recentSearches()).toEqual(['去年 合肥']);
  });

  it('reads nothing from what is not a list of words', () => {
    localStorage.setItem('n5.photos.recent', '{');
    expect(recentSearches()).toEqual([]);
    localStorage.setItem('n5.photos.recent', '[1, "a", ""]');
    expect(recentSearches()).toEqual(['a']);
  });
});
