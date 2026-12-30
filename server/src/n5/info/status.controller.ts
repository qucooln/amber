import { Controller, Get, Header } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Authenticated } from 'src/middleware/auth.guard.js';
import { N5AssetInfoService } from 'src/n5/info/asset-info.service.js';
import type { BackupSummary } from 'src/n5/info/copies.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream. What the computer's status
// bar shows of the NAS: the photo library's backups
@ApiExcludeController()
@Controller('n5/me/status')
export class N5StatusController {
  constructor(private service: N5AssetInfoService) {}

  @Get()
  @Authenticated()
  @Header('Cache-Control', 'private, no-store')
  status(): Promise<{ backup: BackupSummary | null }> {
    return this.service.status();
  }
}
