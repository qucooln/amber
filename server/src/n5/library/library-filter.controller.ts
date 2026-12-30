import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { LibraryFilterDto, LibraryFilterResponseDto } from 'src/n5/library/library-filter.dto.js';
import { N5LibraryFilterService } from 'src/n5/library/library-filter.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/library/filter')
export class N5LibraryFilterController {
  constructor(private service: N5LibraryFilterService) {}

  @Post()
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  filter(@Auth() auth: AuthDto, @Body() dto: LibraryFilterDto): Promise<LibraryFilterResponseDto> {
    return this.service.filter(auth, dto);
  }
}
