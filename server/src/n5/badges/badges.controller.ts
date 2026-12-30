import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { AssetBadgeDto, BadgesRequestDto } from 'src/n5/badges/badges.dto.js';
import { N5BadgesService } from 'src/n5/badges/badges.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/assets/badges')
export class N5BadgesController {
  constructor(private service: N5BadgesService) {}

  @Post()
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  badges(@Auth() auth: AuthDto, @Body() dto: BadgesRequestDto): Promise<Record<string, AssetBadgeDto>> {
    return this.service.badges(auth, dto);
  }
}
