import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import z from 'zod';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import type { MigrateStatusDto } from 'src/n5/migrate/migrate.dto.js';
import { N5MigrateService } from 'src/n5/migrate/migrate.service.js';

const MigrateVerifySchema = z.object({ deep: z.boolean().optional() });
class MigrateVerifyBodyDto extends createZodDto(MigrateVerifySchema) {}

// n5: moving the footage into the photo library; admins only, left out of the OpenAPI spec
@ApiExcludeController()
@Controller('admin/n5/migrate')
export class N5MigrateController {
  constructor(private service: N5MigrateService) {}

  @Get()
  @Authenticated({ admin: true })
  status(@Auth() auth: AuthDto): Promise<MigrateStatusDto> {
    return this.service.status(auth);
  }

  @Post('plan')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.ACCEPTED)
  plan(@Auth() auth: AuthDto) {
    return this.service.plan(auth);
  }

  @Post('start')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.ACCEPTED)
  start(@Auth() auth: AuthDto) {
    return this.service.start(auth);
  }

  @Post('verify')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.ACCEPTED)
  verify(@Auth() auth: AuthDto, @Body() { deep = false }: MigrateVerifyBodyDto) {
    return this.service.verify(auth, deep);
  }

  @Post('cancel')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.OK)
  cancel() {
    return this.service.cancel();
  }

  // the moved footage leaves the footage pages (hidden, not deleted), or comes back
  @Post('hide')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.OK)
  hide(@Auth() auth: AuthDto) {
    return this.service.hide(auth, true);
  }

  @Post('show')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.OK)
  show(@Auth() auth: AuthDto) {
    return this.service.hide(auth, false);
  }
}
