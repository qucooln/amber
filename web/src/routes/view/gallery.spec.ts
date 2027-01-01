import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AccessChanged,
  authenticateViewer,
  downloadArchive,
  forScreensaver,
  groupPhotos,
  listViewer,
  logoutViewer,
  originalUrl,
  toPhoto,
  type Viewer,
  type ViewerItem,
} from './gallery.ts';

const viewer: Viewer = {
  id: 'viewer',
  revision: 2,
  name: 'Test',
  flags: { downloadOriginal: false, downloadArchive: false, showCity: false, useScreensaver: false },
};
const item: ViewerItem = {
  id: 'a',
  at: '2024-06-01T04:00',
  city: 'Test',
  video: true,
  playable: false,
  width: null,
  height: null,
  albums: ['trip'],
};
const signal = new AbortController().signal;
const albums = [{ id: 'trip', name: 'Trip' }];
const request = () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
afterEach(() => vi.unstubAllGlobals());

describe('restricted gallery', () => {
  it('keeps login and logout on the viewer session', async () => {
    const fetch = request()
      .mockResolvedValueOnce(Response.json(viewer))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const credentials = { login: 'test', password: 'example' };
    await authenticateViewer(signal, credentials);
    await logoutViewer(signal);
    expect(fetch).toHaveBeenCalledWith(
      '/api/n5/viewer/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(credentials),
      }),
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/n5/viewer/logout',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
  });

  it('scopes all media to the viewer and revision and hides city and unavailable video', () => {
    const photo = toPhoto(viewer, item);
    expect(photo.src).toBe('/api/n5/viewer/media/a/thumb?account=viewer&revision=2');
    expect(photo.preview).toBe('/api/n5/viewer/media/a/preview?account=viewer&revision=2');
    expect(photo.viewer?.thumb).toBe(photo.src);
    expect(photo.viewer?.playback).toBeUndefined();
    expect(photo.city).toBe('');
    expect(originalUrl(viewer, item.id)).toBeUndefined();
    const playback = '/api/n5/viewer/media/a/video?account=viewer&revision=2';
    expect(toPhoto(viewer, { ...item, playable: true }).viewer?.playback).toBe(playback);
    const allowed = { ...viewer, flags: { ...viewer.flags, downloadOriginal: true, showCity: true } };
    expect(toPhoto(allowed, item).viewer?.playback).toBe(playback);
    expect(toPhoto(allowed, item).city).toBe(item.city);
    const saver = forScreensaver(toPhoto(allowed, item));
    expect(saver.viewer?.thumb).toBe(photo.src + '&saver=1');
    expect(saver.viewer?.playback).toBe(playback + '&saver=1');
    expect(saver.preview).toBe(photo.preview + '&saver=1');
    expect(originalUrl(allowed, item.id)).toBe('/api/n5/viewer/media/a/original?account=viewer&revision=2');
  });

  it('refuses denied saver and archive requests before fetching', async () => {
    const fetch = request();
    await expect(listViewer(viewer, signal, true)).rejects.toThrow(AccessChanged);
    for (const flags of [{ downloadOriginal: true }, { downloadArchive: true }]) {
      await expect(downloadArchive({ ...viewer, flags: { ...viewer.flags, ...flags } }, ['a'], signal)).rejects.toThrow(
        AccessChanged,
      );
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves playback when pages are identical and drops removed assets on refresh', async () => {
    const fetch = request();
    const first = { items: [item], albums };
    const second = { ...item, id: 'b', at: '2023-01-01T05:00' };
    const allowed = { ...viewer, flags: { ...viewer.flags, useScreensaver: true } };
    fetch
      .mockResolvedValueOnce(Response.json({ ...first, next: 1 }))
      .mockResolvedValueOnce(Response.json({ items: [second], albums }));
    const initial = await listViewer(allowed, signal, true);
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/n5/viewer/items?account=viewer&revision=2&saver=1&offset=1',
      expect.objectContaining({ signal }),
    );
    expect(groupPhotos(initial.photos, 4).map(([key]) => key)).toEqual(['2024', '2023']);
    expect(initial.albums).toEqual(albums);
    fetch.mockResolvedValueOnce(Response.json({ items: [item, second], albums }));
    expect(await listViewer(allowed, signal, true, initial)).toBe(initial);
    fetch.mockResolvedValueOnce(Response.json(first));
    const updated = await listViewer(allowed, signal, true, initial);
    expect(updated.photos.map((photo) => photo.id)).toEqual(['a']);
  });

  it('reuses a large wall only when the server confirms the current selection', async () => {
    const stamp = 'a'.repeat(64);
    const allowed = { ...viewer, flags: { ...viewer.flags, useScreensaver: true } };
    const fetch = request()
      .mockResolvedValueOnce(Response.json({ items: [item], albums, stamp }))
      .mockResolvedValueOnce(Response.json({ unchanged: true, stamp }))
      .mockResolvedValueOnce(Response.json({ unchanged: true, stamp: 'b'.repeat(64) }))
      .mockResolvedValueOnce(Response.json({ items: [], albums: [], stamp: 'b'.repeat(64) }));
    const initial = await listViewer(allowed, signal, false);
    expect(await listViewer(allowed, signal, true, initial)).toBe(initial);
    expect(fetch.mock.calls[1][0]).toContain('&saver=1&stamp=' + stamp);
    await expect(listViewer(allowed, signal, true, initial)).rejects.toThrow(AccessChanged);
    const refreshed = await listViewer(allowed, signal, true, initial);
    expect(refreshed.photos).toEqual([]);
  });

  it.each([401, 403, 409])('discards a partial response when access changes with status %i', async (status) => {
    request()
      .mockResolvedValueOnce(Response.json({ items: [item], albums, next: 1 }))
      .mockResolvedValueOnce(new Response(null, { status }));
    await expect(listViewer(viewer, signal, false)).rejects.toThrow(AccessChanged);
  });
});
