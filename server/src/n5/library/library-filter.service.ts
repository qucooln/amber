import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { AssetType } from 'src/enum.js';
import { cameraLabel } from 'src/n5/library/camera-label.js';
import { LibraryFacetValue, LibraryFilterDto, LibraryFilterResponseDto } from 'src/n5/library/library-filter.dto.js';
import { CameraCombo, LibraryGroup, N5LibraryFilterRepository } from 'src/n5/library/library-filter.repository.js';

// photos and videos without a camera, as the filter of the photos page calls them
export const UNKNOWN_CAMERA = 'unknown';

type Labeled = LibraryGroup & { label: string };

// how many photos and videos each value holds; values chosen elsewhere narrow it (the usual faceted search)
const tally = (groups: Labeled[], valueOf: (group: Labeled) => string) => {
  const counts = new Map<string, LibraryFacetValue>();
  for (const group of groups) {
    const value = valueOf(group);
    const entry = counts.get(value) ?? { value, photos: 0, videos: 0 };
    if (group.type === AssetType.Video) {
      entry.videos += group.count;
    } else {
      entry.photos += group.count;
    }
    counts.set(value, entry);
  }
  return counts.values().toArray();
};

const total = (value: LibraryFacetValue) => value.photos + value.videos;

const comboOf = ({ type, make, model, camera, djiName }: Labeled): CameraCombo => ({
  type,
  make,
  model,
  camera,
  djiName,
});

// n5: the camera and date filters of the photos page count and find photos and videos together, over the same assets as
// the header's «N photos · N videos», so every menu adds up to it
@Injectable()
export class N5LibraryFilterService {
  constructor(private repository: N5LibraryFilterRepository) {}

  async filter(auth: AuthDto, { cameras, months }: LibraryFilterDto): Promise<LibraryFilterResponseDto> {
    const rows = await this.repository.groups(auth.user.id);
    const groups: Labeled[] = rows.map((group) => ({
      ...group,
      label: cameraLabel(group, { short: false }) ?? UNKNOWN_CAMERA,
    }));
    const inMonths = (group: Labeled) => months.length === 0 || months.includes(group.month);
    const ofCameras = (group: Labeled) => cameras.length === 0 || cameras.includes(group.label);

    const cameraFacet = tally(
      groups.filter((group) => inMonths(group)),
      (group) => group.label,
    ).sort(
      (a, b) =>
        Number(a.value === UNKNOWN_CAMERA) - Number(b.value === UNKNOWN_CAMERA) ||
        total(b) - total(a) ||
        a.value.localeCompare(b.value),
    );
    const monthFacet = tally(
      groups.filter((group) => ofCameras(group)),
      (group) => group.month,
    ).sort((a, b) => b.value.localeCompare(a.value));

    let assetIds: string[] | null = null;
    if (cameras.length > 0 || months.length > 0) {
      const combos = cameras.length > 0 ? uniqueCombos(groups.filter((group) => ofCameras(group))) : null;
      assetIds = combos?.length === 0 ? [] : await this.repository.assetIds(auth.user.id, combos, months);
    }

    return { cameras: cameraFacet, months: monthFacet, assetIds };
  }
}

const uniqueCombos = (groups: Labeled[]) => {
  const combos = new Map<string, CameraCombo>();
  for (const group of groups) {
    const combo = comboOf(group);
    combos.set(JSON.stringify(combo), combo);
  }
  return combos.values().toArray();
};
