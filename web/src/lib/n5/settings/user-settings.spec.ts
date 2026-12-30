import { themeManager } from '@immich/ui';
import {
  isPinned,
  loadUserSettings,
  resetUserSettings,
  togglePin,
  updateUserSettings,
  userSettings,
} from './user-settings.svelte';

const root = document.documentElement;
const accentOnRoot = () => ['r', 'g', 'b'].map((channel) => root.style.getPropertyValue(`--n5-accent-${channel}`));

describe('account settings', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    resetUserSettings();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    resetUserSettings();
  });

  it('loads the account settings and paints the theme color and mode at once', async () => {
    fetchMock.mockResolvedValue(Response.json({ mode: 'light', accent: [61, 139, 255], pinned: [] }));

    await loadUserSettings();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/me/settings');
    expect(userSettings.value.accent).toEqual([61, 139, 255]);
    expect(accentOnRoot()).toEqual(['61', '139', '255']);
    expect(themeManager.preference).toBe('light');
    // the next page load paints from the cache before the server answers
    expect(JSON.parse(localStorage.getItem('n5-settings')!).accent).toEqual([61, 139, 255]);
  });

  it('keeps the defaults when the server cannot answer', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));

    await loadUserSettings();

    expect(userSettings.value.accent).toEqual([212, 150, 63]);
    expect(userSettings.value.pinned).toEqual([{ type: 'favorites', id: 'favorites' }]);
  });

  it('applies a change at once and saves only what changed', async () => {
    fetchMock.mockResolvedValue(Response.json({}));

    const saving = updateUserSettings({ accent: [46, 196, 182] });
    expect(accentOnRoot()).toEqual(['46', '196', '182']);
    await saving;

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/me/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accent: [46, 196, 182] }),
    });
  });

  it('keeps the new photos page off until it is turned on', async () => {
    expect(userSettings.value.lensPhotos).toBe(false);
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await updateUserSettings({ lensPhotos: true });

    expect(userSettings.value.lensPhotos).toBe(true);
    expect(JSON.parse(fetchMock.mock.lastCall![1].body)).toEqual({ lensPhotos: true });
  });

  it('pins and unpins an album; favorites are pinned by default', async () => {
    fetchMock.mockResolvedValue(Response.json({}));

    expect(isPinned({ type: 'favorites', id: 'favorites' })).toBe(true);
    await togglePin({ type: 'album', id: 'a1' });
    expect(isPinned({ type: 'album', id: 'a1' })).toBe(true);
    await togglePin({ type: 'album', id: 'a1' });
    expect(isPinned({ type: 'album', id: 'a1' })).toBe(false);
    expect(JSON.parse(fetchMock.mock.lastCall![1].body)).toEqual({ pinned: [{ type: 'favorites', id: 'favorites' }] });
  });
});
