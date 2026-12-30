import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import type { LibraryLenses } from 'src/n5/library/library-lenses.js';
import {
  LibraryRules,
  LibraryRulesDto,
  LibrarySetDto,
  LibrarySetResponseDto,
  LibrarySummaryQueryDto,
  LibraryVocabularyDto,
} from 'src/n5/library/library-set.dto.js';
import { N5LibrarySetService } from 'src/n5/library/library-set.service.js';
import type { LibrarySummary } from 'src/n5/library/library-summary.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/library')
export class N5LibrarySetController {
  constructor(private service: N5LibrarySetService) {}

  @Post('set')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  create(@Auth() auth: AuthDto, @Body() dto: LibrarySetDto): Promise<LibrarySetResponseDto> {
    return this.service.create(auth, dto);
  }

  // the places and the people the photos page's search knows
  @Get('vocab')
  @Authenticated()
  vocabulary(@Auth() auth: AuthDto): Promise<LibraryVocabularyDto> {
    return this.service.vocabulary(auth);
  }

  // n5: how many photos each person is in, for the computer's people page
  @Get('people')
  @Authenticated()
  people(@Auth() auth: AuthDto): Promise<Record<string, number>> {
    return this.service.peopleCounts(auth);
  }

  // n5: what the computer's utilities page counts (duplicate groups, the 20 largest files, photos with no place)
  @Get('utilities')
  @Authenticated()
  utilities(@Auth() auth: AuthDto): Promise<{ duplicates: number; largest: number; noPlace: number }> {
    return this.service.utilities(auth);
  }

  // the lenses of the computer's lens bar: kinds, cameras, places, with how many and when
  @Get('lenses')
  @Authenticated()
  lenses(@Auth() auth: AuthDto): Promise<LibraryLenses> {
    return this.service.lenses(auth);
  }

  // n5: the searches kept
  @Get('rules')
  @Authenticated()
  rules(@Auth() auth: AuthDto): Promise<LibraryRules> {
    return this.service.rules(auth);
  }

  @Put('rules')
  @Authenticated()
  setRules(@Auth() auth: AuthDto, @Body() dto: LibraryRulesDto): Promise<LibraryRules> {
    return this.service.setRules(auth, dto);
  }

  // what a span of days holds: the computer's inspector («this screen»)
  @Get('summary')
  @Authenticated()
  summary(@Auth() auth: AuthDto, @Query() dto: LibrarySummaryQueryDto): Promise<LibrarySummary> {
    return this.service.summary(auth, dto);
  }
}
