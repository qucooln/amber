// n5: the photos page's last searches, on this device, the newest first
const KEY = 'n5.photos.recent';
export const MAX_RECENT = 6;

export const recentSearches = (): string[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '').slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
};

export const forgetSearch = (query: string) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(recentSearches().filter((entry) => entry !== query)));
  } catch {
    // Private browsing.
  }
};

export const rememberSearch = (query: string) => {
  const text = query.trim();
  if (!text) {
    return;
  }
  const next = [text, ...recentSearches().filter((entry) => entry !== text)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private browsing: nothing kept
  }
};
