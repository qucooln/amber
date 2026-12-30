import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { SpaceCreateDto, SpaceDto } from 'src/n5/space.dto.js';
import { N5SpaceService } from 'src/n5/space.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller()
export class N5SpaceController {
  constructor(private service: N5SpaceService) {}

  @Get('n5/spaces')
  @Authenticated()
  getSpaces(@Auth() auth: AuthDto): Promise<SpaceDto[]> {
    return this.service.listForUser(auth);
  }

  @Post('admin/n5/spaces')
  @Authenticated({ admin: true })
  createSpace(@Auth() auth: AuthDto, @Body() dto: SpaceCreateDto): Promise<SpaceDto> {
    return this.service.create(auth, dto);
  }

  @Post('n5/spaces/:id/scan')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  scanSpace(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<void> {
    return this.service.scan(auth, id);
  }
}
