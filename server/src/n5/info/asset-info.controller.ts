import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Permission } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { AssetInfo, N5AssetInfoService } from 'src/n5/info/asset-info.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/assets/:id/info')
export class N5AssetInfoController {
  constructor(private service: N5AssetInfoService) {}

  @Get()
  @Authenticated({ permission: Permission.AssetRead })
  @Header('Cache-Control', 'private, no-store')
  info(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<AssetInfo> {
    return this.service.info(auth, id);
  }
}
