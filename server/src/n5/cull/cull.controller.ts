import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { CullFlags, CullFlagsQueryDto, CullFlagsUpdateDto } from 'src/n5/cull/cull.dto.js';
import { CullService } from 'src/n5/cull/cull.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/me/cull')
export class CullController {
  constructor(private service: CullService) {}

  @Get()
  @Authenticated()
  getFlags(@Auth() auth: AuthDto, @Query() { ids }: CullFlagsQueryDto): Promise<CullFlags> {
    return this.service.get(auth, ids ? ids.split(',').filter(Boolean) : undefined);
  }

  @Put()
  @Authenticated()
  setFlags(@Auth() auth: AuthDto, @Body() dto: CullFlagsUpdateDto): Promise<{ count: number }> {
    return this.service.update(auth, dto);
  }
}
