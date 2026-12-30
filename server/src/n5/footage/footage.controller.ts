import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AssetResponseDto } from 'src/dtos/asset-response.dto.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  FootageAssetsDto,
  FootageItemDto,
  FootageSearchDto,
  FootageSearchResponseDto,
} from 'src/n5/footage/footage.dto.js';
import { N5FootageService } from 'src/n5/footage/footage.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller()
export class N5FootageController {
  constructor(private service: N5FootageService) {}

  @Get('n5/spaces/:id/footage')
  @Authenticated()
  getFootage(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<FootageItemDto[]> {
    return this.service.list(auth, id);
  }

  @Get('n5/library/videos')
  @Authenticated()
  getLibraryVideos(@Auth() auth: AuthDto): Promise<FootageItemDto[]> {
    return this.service.libraryVideos(auth);
  }

  @Post('n5/footage/search')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  searchFootage(@Auth() auth: AuthDto, @Body() dto: FootageSearchDto): Promise<FootageSearchResponseDto> {
    return this.service.search(auth, dto);
  }

  @Post('n5/footage/assets')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  getFootageAssets(@Auth() auth: AuthDto, @Body() dto: FootageAssetsDto): Promise<AssetResponseDto[]> {
    return this.service.assets(auth, dto);
  }
}
