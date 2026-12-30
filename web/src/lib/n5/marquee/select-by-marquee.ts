import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
import type { AssetResponseDto } from '@immich/sdk';
import { getFootageAssets } from '../footage/footage-data.ts';
import type { MarqueeOptions } from './marquee.ts';

// n5: what a marquee drag does to the selection: replaces it, or adds to what was selected when the drag began

const selectionNow = () => new Map(assetMultiSelectManager.assets.map((asset) => [asset.id, asset]));

const select = (base: Map<string, TimelineAsset>, picked: TimelineAsset[]) => {
  const all = new Map(base);
  for (const asset of picked) {
    all.set(asset.id, asset);
  }
  assetMultiSelectManager.clear();
  if (all.size > 0) {
    assetMultiSelectManager.selectAssets([...all.values()]);
  }
};

// grids whose assets are all at hand (folder page, filter results, collections): the selection follows the box
export const gridMarquee = (assets: () => AssetResponseDto[]): MarqueeOptions => {
  let base = new Map<string, TimelineAsset>();
  const apply = (ids: string[]) => {
    const wanted = new Set(ids);
    select(
      base,
      assets()
        .filter((asset) => wanted.has(asset.id))
        .map((asset) => toTimelineAsset(asset)),
    );
  };
  return {
    onStart: (additive) => {
      base = additive ? selectionNow() : new Map();
    },
    onChange: apply,
    onEnd: apply,
  };
};

// the official timeline keeps its assets to itself: the clips are fetched by id when the mouse is let go
export const timelineMarquee = ({ blankOnly = false }: { blankOnly?: boolean } = {}): MarqueeOptions => {
  let base = new Map<string, TimelineAsset>();
  return {
    blankOnly,
    onStart: (additive) => {
      base = additive ? selectionNow() : new Map();
    },
    onEnd: (ids) => {
      void (ids.length > 0 ? getFootageAssets(ids).catch(() => [] as AssetResponseDto[]) : Promise.resolve([])).then(
        (found) =>
          select(
            base,
            found.map((asset) => toTimelineAsset(asset)),
          ),
      );
    },
  };
};
