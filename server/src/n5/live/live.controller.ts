import { Controller, Get, Header, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { LiveFrameDto } from 'src/n5/live/live.dto.js';
import { N5LiveService } from 'src/n5/live/live.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/assets/:id/frame')
export class N5LiveController {
  constructor(private service: N5LiveService) {}

  @Get()
  @Authenticated()
  @Header('Cache-Control', 'private, no-store')
  async frame(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Query() { index }: LiveFrameDto,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.service.frame(auth, id, index), { type: 'image/jpeg' });
  }
}
