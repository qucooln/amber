import { en } from '#lib/n5/locales/en.ts';
import { rangeEn, rangeHans, rangeHant } from '#lib/n5/locales/saver-range.ts';
import { viewerAdminEn, viewerAdminHans, viewerAdminHant } from '#lib/n5/locales/viewer-admin.ts';
import { galleryEn, galleryHans, galleryHant } from '#lib/n5/locales/viewer-gallery.ts';
import { zhHans } from '#lib/n5/locales/zh-Hans.ts';
import { zhHant } from '#lib/n5/locales/zh-Hant.ts';
import { locale } from 'svelte-i18n';
import { derived } from 'svelte/store';

export const amberMessages = {
  en: { ...en, ...rangeEn, ...viewerAdminEn, ...galleryEn },
  'zh-Hans': { ...zhHans, ...rangeHans, ...viewerAdminHans, ...galleryHans },
  'zh-Hant': { ...zhHant, ...rangeHant, ...viewerAdminHant, ...galleryHant },
};

export type N5Message = keyof typeof amberMessages.en;

export function amberLocale(language: string | null | undefined): keyof typeof amberMessages {
  const [code, variant] = (language ?? '').trim().toLowerCase().split(/[-_]/, 2);
  if (code !== 'zh') {
    return 'en';
  }
  return ['hant', 'tw', 'hk', 'mo', 'cht'].includes(variant) ? 'zh-Hant' : 'zh-Hans';
}

export const n5t = derived(locale, ($locale) => {
  const messages = amberMessages[amberLocale($locale)];
  return (key: N5Message, values: Record<string, string | number> = {}) =>
    (messages[key] || amberMessages.en[key]).replaceAll(/\{(\w+)\}/g, (match, name: string) =>
      String(values[name] ?? match),
    );
});
