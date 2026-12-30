// n5: how long an album spans, short, as the design's page
// heads say it: 2026/11/29 · 2022/9/8 – 9/17 · 2026年2–11月 · 2019 – 2026 (across a new year, by the day when it is
// two months at most: 2025/12/20 – 2026/1/5)
const DAY = 86_400_000;

const day = (date: Date) => `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;

export const spanText = (start: string | Date, end: string | Date, locale?: string) => {
  let [from, to] = [new Date(start), new Date(end)];
  if (from > to) {
    [from, to] = [to, from];
  }
  const days = (to.getTime() - from.getTime()) / DAY;
  if (from.getFullYear() !== to.getFullYear()) {
    return to.getFullYear() - from.getFullYear() > 1 || days > 60
      ? `${from.getFullYear()} – ${to.getFullYear()}`
      : `${day(from)} – ${day(to)}`;
  }
  if (from.getMonth() === to.getMonth() && from.getDate() === to.getDate()) {
    return day(from);
  }
  if (days > 62) {
    // the months in Chinese and Japanese as the design; elsewhere as the language says them (Feb – Nov 2026)
    const language = locale ?? new Intl.DateTimeFormat().resolvedOptions().locale;
    return /^(zh|ja)(?:[-_]|$)/i.test(language)
      ? `${from.getFullYear()}年${from.getMonth() + 1}–${to.getMonth() + 1}月`
      : new Intl.DateTimeFormat(language, { year: 'numeric', month: 'short' }).formatRange(from, to);
  }
  return `${day(from)} – ${to.getMonth() + 1}/${to.getDate()}`;
};
