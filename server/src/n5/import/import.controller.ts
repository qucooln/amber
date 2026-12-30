import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { ImportCheckResultDto, ImportFilesDto } from 'src/n5/import/import.dto.js';
import { N5ImportService } from 'src/n5/import/import.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/import')
export class N5ImportController {
  constructor(private service: N5ImportService) {}

  // which of the files on the card were imported before
  @Post('check')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  check(@Auth() auth: AuthDto, @Body() dto: ImportFilesDto): Promise<ImportCheckResultDto> {
    return this.service.check(auth, dto);
  }

  // files that were imported (sent after each one is safely on the NAS)
  @Post('records')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  record(@Auth() auth: AuthDto, @Body() dto: ImportFilesDto): Promise<void> {
    return this.service.record(auth, dto);
  }
}
