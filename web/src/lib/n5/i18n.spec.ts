import { amberLocale, amberMessages, n5t } from '#lib/n5/i18n.ts';
import { en } from '#lib/n5/locales/en.ts';
import { rangeEn } from '#lib/n5/locales/saver-range.ts';
import { locale } from 'svelte-i18n';
import { get } from 'svelte/store';

describe('Amber translations', () => {
  it('does not overwrite existing messages when adding screensaver filters', () => {
    expect(Object.keys(rangeEn).filter((key) => Object.hasOwn(en, key))).toEqual([]);
  });

  it.each(Object.entries(amberMessages))('checks keys, text, and named placeholders in %s', (language, messages) => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    expect(Object.keys(messages).sort()).toEqual(Object.keys(amberMessages.en).sort());
    for (const [key, text] of Object.entries(messages)) {
      const label = `${language}.${key}`;
      expect(text.trim(), label).not.toBe('');
      expect(text.replaceAll(/\{\w+\}/g, ''), label).not.toMatch(/[{}]/);
      expect(text, label).not.toMatch(/\b[a-z]:[\\/]|\/(?:Users|home)\//i);
      expect(placeholders(text), label).toEqual(placeholders(amberMessages.en[key as keyof typeof messages]));
    }
  });
});

describe('amberLocale', () => {
  it.each(['zh', 'zh-Hans', 'zh-Hans-TW', 'zh-SG', 'zh_CN', 'ZH-hans-CN'])(
    'uses Simplified Chinese for %s',
    (language) => {
      expect(amberLocale(language)).toBe('zh-Hans');
    },
  );

  it.each(['zh-Hant', 'zh-TW', 'zh-HK', 'zh-MO', 'ZH_hant_cn', 'zh-CHT'])(
    'uses Traditional Chinese for %s',
    (language) => {
      expect(amberLocale(language)).toBe('zh-Hant');
    },
  );

  it.each([undefined, null, '', 'en-US', 'fr', 'zhx'])('falls back to English for %s', (language) => {
    expect(amberLocale(language)).toBe('en');
  });
});

describe('n5t', () => {
  afterEach(async () => {
    await locale.set('dev');
  });

  it('fills in values in English by default', async () => {
    await locale.set('en');
    expect(get(n5t)('n5_moved_to', { folder: 'Travel / Italy' })).toBe('Moved to Travel / Italy');
  });

  it('switches catalogs without reloading', async () => {
    await locale.set('zh-Hans');
    expect(get(n5t)('n5_folder_renamed', { count: 3 })).toBe('已更新 3 个相册');
    await locale.set('zh-Hant');
    expect(get(n5t)('n5_folder_renamed', { count: 3 })).toBe('已更新 3 個相簿');
    expect(get(n5t)('n5_range_apply')).toBe('套用範圍');
    await locale.set('fr');
    expect(get(n5t)('n5_folder_renamed', { count: 3 })).toBe('Updated 3 albums');
  });

  it('interpolates zero and keeps unprovided placeholders visible', async () => {
    await locale.set('zh-TW');
    expect(get(n5t)('n5_range_selection', { selected: 0 })).toBe('0 / {total} 項');
  });
});
