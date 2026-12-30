import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import { handleError } from '#lib/utils/handle-error.ts';
import { themeManager, type ThemePreference } from '@immich/ui';
import { get } from 'svelte/store';
import { n5t } from '../i18n.ts';
import { DEFAULT_ACCENT, onAccent, type Rgb } from './accent.ts';

// n5: Amber's own account settings (mode, theme color, pinned albums), kept on the server so the phone and the
// computer look the same. A copy in localStorage lets app.html paint the theme color before the app starts.
export type Mode = 'light' | 'dark' | 'system';
export type Pin = { type: 'favorites' | 'album' | 'folder'; id: string };
// lensPhotos: the new photos page (zoom from all photos out to months), off until the user turns it on
export type UserSettings = { mode: Mode; accent: Rgb; pinned: Pin[]; lensPhotos: boolean };

export const FAVORITES_PIN: Pin = { type: 'favorites', id: 'favorites' };

const defaults = (): UserSettings => ({
  mode: 'dark',
  accent: [...DEFAULT_ACCENT],
  pinned: [FAVORITES_PIN],
  lensPhotos: false,
});

const URL = '/api/n5/me/settings';
const CACHE_KEY = 'n5-settings';

const readCache = (): UserSettings | undefined => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Partial<UserSettings> | null;
    return cached ? { ...defaults(), ...cached } : undefined;
  } catch {
    return undefined;
  }
};

export const userSettings = $state<{ value: UserSettings; loaded: boolean }>({
  value: readCache() ?? defaults(),
  loaded: false,
});

export const applyAccent = (rgb: Rgb) => {
  const style = document.documentElement.style;
  for (const [index, channel] of ['r', 'g', 'b'].entries()) {
    style.setProperty(`--n5-accent-${channel}`, String(rgb[index]));
  }
  style.setProperty('--n5-on-accent', onAccent(rgb));
};

const apply = (settings: UserSettings) => {
  applyAccent(settings.accent);
  if (themeManager.preference !== settings.mode) {
    themeManager.setPreference(settings.mode as ThemePreference);
  }
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
  } catch {
    // private mode: the server copy still applies on the next load
  }
};

export const loadUserSettings = async () => {
  try {
    const response = await fetch(URL);
    if (response.ok) {
      userSettings.value = { ...defaults(), ...((await response.json()) as Partial<UserSettings>) };
    }
  } catch {
    // keep the cached or default settings
  }
  userSettings.loaded = true;
  apply(userSettings.value);
};

export const updateUserSettings = async (patch: Partial<UserSettings>) => {
  userSettings.value = { ...userSettings.value, ...patch };
  apply(userSettings.value);
  try {
    const response = await fetch(URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    handleError(error, get(n5t)('n5_settings_not_saved'));
  }
};

const samePin = (a: Pin) => (b: Pin) => a.type === b.type && a.id === b.id;

export const isPinned = (pin: Pin) => userSettings.value.pinned.some(samePin(pin));

export const togglePin = (pin: Pin) =>
  updateUserSettings({
    pinned: isPinned(pin)
      ? userSettings.value.pinned.filter((other) => !samePin(pin)(other))
      : [...userSettings.value.pinned, pin],
  });

export const resetUserSettings = () => {
  userSettings.value = defaults();
  userSettings.loaded = false;
  for (const channel of ['r', 'g', 'b']) {
    document.documentElement.style.removeProperty(`--n5-accent-${channel}`);
  }
  document.documentElement.style.removeProperty('--n5-on-accent');
};

eventManager.on({
  AuthLogout: () => {
    localStorage.removeItem(CACHE_KEY);
    resetUserSettings();
  },
});
