import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import type { ActionItem } from '@immich/ui';
import { footageSpaces } from '../footage-spaces.svelte.ts';
import { canAnnotate, footageAddToCollection, forFootage, isFootageAsset } from './footage-viewer.ts';

const INTERNAL = 'internal-user';
const shown = (): ActionItem => ({ title: 'x', $if: () => true, onAction: () => {} });
const actions = () => ({
  Share: shown(),
  Favorite: shown(),
  Unfavorite: shown(),
  AddToAlbum: shown(),
  RemoveFromAlbum: shown(),
  SetProfilePicture: shown(),
  ViewInTimeline: shown(),
  ViewSimilar: shown(),
  Edit: shown(),
  Copy: shown(),
  Download: shown(),
  Info: shown(),
  Rate: { ...shown(), $if: () => false },
});

describe('footage in the viewer', () => {
  beforeEach(() => {
    footageSpaces.spaces = [{ id: 'space-1', name: '素材', ownerUserId: INTERNAL, folders: [] }];
  });

  afterEach(() => {
    footageSpaces.spaces = undefined;
  });

  it('knows footage by the internal user that owns it', () => {
    expect(isFootageAsset({ ownerId: INTERNAL })).toBe(true);
    expect(isFootageAsset({ ownerId: 'someone' })).toBe(false);
    footageSpaces.spaces = undefined;
    expect(isFootageAsset({ ownerId: INTERNAL })).toBe(false);
  });

  it('hides the photo-only actions for footage, and keeps the rest', () => {
    const result = forFootage(actions(), { ownerId: INTERNAL });

    for (const key of [
      'Share',
      'Favorite',
      'Unfavorite',
      'AddToAlbum',
      'RemoveFromAlbum',
      'SetProfilePicture',
      'ViewInTimeline',
      'ViewSimilar',
      'Edit',
      'Copy',
    ] as const) {
      expect(result[key].$if?.(), key).toBe(false);
    }
    expect(result.Download.$if?.()).toBe(true);
    expect(result.Info.$if?.()).toBe(true);
  });

  it('lets members rate footage when ratings are turned on', () => {
    const spy = vi.spyOn(authManager, 'preferences', 'get');
    spy.mockReturnValue({ ratings: { enabled: true } } as never);
    expect(forFootage(actions(), { ownerId: INTERNAL }).Rate.$if?.()).toBe(true);

    spy.mockReturnValue({ ratings: { enabled: false } } as never);
    expect(forFootage(actions(), { ownerId: INTERNAL }).Rate.$if?.()).toBe(false);
    spy.mockRestore();
  });

  it('leaves photos alone', () => {
    const original = actions();

    expect(forFootage(original, { ownerId: 'someone' })).toBe(original);
  });

  it('lets members describe and rate footage, owners their photos', () => {
    expect(canAnnotate({ ownerId: INTERNAL }, false)).toBe(true);
    expect(canAnnotate({ ownerId: 'someone' }, false)).toBe(false);
    expect(canAnnotate({ ownerId: 'someone' }, true)).toBe(true);
  });

  it('offers "add to collection" for footage only', () => {
    expect(footageAddToCollection({ id: 'clip', ownerId: INTERNAL }, 'Add to collection…').$if?.()).toBe(true);
    expect(footageAddToCollection({ id: 'photo', ownerId: 'someone' }, 'Add to collection…').$if?.()).toBe(false);
  });
});
