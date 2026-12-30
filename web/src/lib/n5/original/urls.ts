import { AssetTypeEnum, type AssetResponseDto, type SharedLinkResponseDto } from '@immich/sdk';
import { originals } from './at-home.svelte.ts';

// n5: the address of a photo's original in the viewer, on a computer at home (at-home.svelte.ts). A browser shows most
// originals as they are; a HEIC or a DNG it cannot, and has an address of its own for what of it is shown instead
// (source.ts, loaded by LocalOriginal.svelte). Not for shared links (they show previews unless allowed more).

export type OriginalKind = 'heic' | 'dng';

const KINDS: Record<string, OriginalKind> = {
  'image/heic': 'heic',
  'image/heif': 'heic',
  'image/dng': 'dng',
  'image/x-adobe-dng': 'dng',
};

export const originalKind = (asset: AssetResponseDto): OriginalKind | undefined =>
  asset.type === AssetTypeEnum.Image ? KINDS[asset.originalMimeType ?? ''] : undefined;

const SCHEME = 'n5-original:';

export const localOriginalUrl = (asset: AssetResponseDto) => {
  const kind = originalKind(asset);
  return kind ? `${SCHEME}${kind}:${asset.id}:${asset.thumbhash ?? ''}` : undefined;
};

export const parseLocalOriginalUrl = (url: string | undefined) => {
  if (!url?.startsWith(SCHEME)) {
    return;
  }
  const [kind, id, cacheKey] = url.slice(SCHEME.length).split(':', 3);
  return { kind: kind as OriginalKind, id, cacheKey: cacheKey || null };
};

// at home on a computer, where the viewer goes on to from the preview by itself (undefined: nowhere, as upstream,
// which loads the original only when zoomed in): a HEIC's or DNG's local original, or the original itself when the
// browser shows it as it is
export const atHomeOriginal = (
  asset: AssetResponseDto,
  sharedLink: SharedLinkResponseDto | undefined,
  original: string,
  webCompatible: boolean,
) => {
  if (!originals.on || sharedLink) {
    return;
  }
  return localOriginalUrl(asset) ?? (webCompatible ? original : undefined);
};
