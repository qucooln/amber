import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { TimeBucketAssetDto, TimeBucketDto } from 'src/dtos/time-bucket.dto.js';
import { Permission } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { N5LibrarySetService } from 'src/n5/library/library-set.service.js';
import { TimelineService } from 'src/services/timeline.service.js';

// n5: the timeline of a filtered or searched photos page, only its photos and videos (set: the key
// POST /n5/library/set gave; unknown or expired: 404, and the page sends its conditions again).
// Left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/timeline')
export class N5TimelineController {
  constructor(
    private service: TimelineService,
    private setService: N5LibrarySetService,
  ) {}

  @Get('buckets')
  @Authenticated({ permission: Permission.AssetRead })
  getTimeBuckets(@Auth() auth: AuthDto, @Query() dto: TimeBucketDto, @Query('set') set: string) {
    return this.service.getTimeBuckets(auth, dto, this.setService.idsOf(auth, set));
  }

  @Get('bucket')
  @Authenticated({ permission: Permission.AssetRead })
  @Header('Content-Type', 'application/json')
  getTimeBucket(@Auth() auth: AuthDto, @Query() dto: TimeBucketAssetDto, @Query('set') set: string) {
    return this.service.getTimeBucket(auth, dto, this.setService.idsOf(auth, set));
  }
}
