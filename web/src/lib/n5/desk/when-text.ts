// n5: a time as the status bar says it: «today 03:12», «yesterday 03:12», or the date (the status bar, the utilities)
export const whenText = (
  iso: string,
  say: (key: 'n5_status_today' | 'n5_status_yesterday', values: { time: string }) => string,
  locale?: string,
  now = Date.now(),
) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = (offset: number) => new Date(now - offset * 86_400_000).toDateString() === date.toDateString();
  if (day(0)) {
    return say('n5_status_today', { time });
  }
  if (day(1)) {
    return say('n5_status_yesterday', { time });
  }
  return `${date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time}`;
};
