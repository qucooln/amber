import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { LensOverview, lensOverview } from 'src/n5/lens/lens-overview.js';
import { LensOverviewQueryDto, SaverQueryDto } from 'src/n5/lens/lens.dto.js';
import { N5LensRepository } from 'src/n5/lens/lens.repository.js';
import { N5LibrarySetService } from 'src/n5/library/library-set.service.js';

// n5: what the year and ring levels of the new photos page show (lens-overview.ts)
@Injectable()
export class N5LensService {
  constructor(
    private repository: N5LensRepository,
    private setService: N5LibrarySetService,
  ) {}

  async overview(auth: AuthDto, { slots, ring, set }: LensOverviewQueryDto): Promise<LensOverview> {
    const ids = set ? this.setService.idsOf(auth, set) : undefined;
    return lensOverview(await this.repository.rows(auth.user.id, ids), slots, ring);
  }

  async saver(auth: AuthDto, { set, after }: SaverQueryDto) {
    const ids = set ? this.setService.idsOf(auth, set) : undefined;
    const limit = 8192;
    const rows = await this.repository.saverRows(auth.user.id, ids, after, limit + 1);
    const more = rows.length > limit;
    if (more) {
      rows.pop();
    }
    const albums =
      rows.length > 0
        ? await this.repository.saverAlbums(
            auth.user.id,
            rows.map(({ id }) => id),
          )
        : [];
    return {
      photos: rows.map(({ id, at, fav, hash, width, height, city, country, video }) => {
        const item = [id, at, fav, hash, width, height, city, country] as const;
        return video ? ([...item, 1] as const) : item;
      }),
      albums,
      next: more ? rows.at(-1)?.id : undefined,
    };
  }
}
