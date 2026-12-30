import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { modalManager, type ActionItem } from '@immich/ui';
import { mdiImagePlusOutline } from '@mdi/js';
import AddToCollectionModal from '../collection/AddToCollectionModal.svelte';
import { footageSpaces } from '../footage-spaces.svelte.ts';

// n5: footage is owned by the internal user of its space (server/src/n5); members look at it, rate, describe,
// collect and download it. Delete, archive and hide are already owner-only upstream.
export const isFootageAsset = ({ ownerId }: { ownerId: string }) =>
  footageSpaces.spaces?.some((space) => space.ownerUserId === ownerId) ?? false;

const PHOTO_ONLY = [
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
  'Tag',
  'TagPeople',
] as const;

const hidden = (action: ActionItem): ActionItem => ({ ...action, $if: () => false });

// the viewer's actions (getAssetActions) for a footage clip
export const forFootage = <T extends Record<string, ActionItem>>(actions: T, asset: { ownerId: string }): T => {
  if (!isFootageAsset(asset)) {
    return actions;
  }
  const result: Record<string, ActionItem> = { ...actions };
  for (const key of PHOTO_ONLY) {
    if (Object.hasOwn(result, key)) {
      result[key] = hidden(result[key]);
    }
  }
  if (result.Rate) {
    // upstream only lets the owner rate; the server lets footage space members rate too
    result.Rate = { ...result.Rate, $if: () => authManager.preferences.ratings.enabled };
  }
  return result as T;
};

// description and rating in the detail panel
export const canAnnotate = (asset: { ownerId: string }, isOwner: boolean) => isOwner || isFootageAsset(asset);

export const footageAddToCollection = (asset: { id: string; ownerId: string }, title: string): ActionItem => ({
  title,
  icon: mdiImagePlusOutline,
  $if: () => isFootageAsset(asset),
  onAction: () => modalManager.show(AddToCollectionModal, { assetIds: [asset.id] }),
});
