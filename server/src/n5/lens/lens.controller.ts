import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { LensOverview } from 'src/n5/lens/lens-overview.js';
import { LensOverviewQueryDto, SaverQueryDto } from 'src/n5/lens/lens.dto.js';
import { N5LensService } from 'src/n5/lens/lens.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/lens')
export class N5LensController {
  constructor(private service: N5LensService) {}

  @Get('overview')
  @Authenticated()
  overview(@Auth() auth: AuthDto, @Query() dto: LensOverviewQueryDto): Promise<LensOverview> {
    return this.service.overview(auth, dto);
  }

  @Get('saver')
  @Authenticated()
  @Header('Cache-Control', 'private, no-store')
  @Endpoint({
    summary: 'List screensaver photos',
    description: 'Return a page of timeline photos and their album memberships for the signed-in user.',
    history: new HistoryBuilder().added('v4').internal('v4'),
  })
  saver(@Auth() auth: AuthDto, @Query() dto: SaverQueryDto) {
    return this.service.saver(auth, dto);
  }
}
