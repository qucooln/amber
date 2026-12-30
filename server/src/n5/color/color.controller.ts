import { Body, Controller, Get, Header, Param, Put } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  AssetColorDto,
  AssetsColorUpdateDto,
  ColorSettingUpdateDto,
  ColorSettingsDto,
  LutParamsDto,
  SpaceColorDto,
} from 'src/n5/color/color.dto.js';
import { N5ColorService } from 'src/n5/color/color.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller()
export class N5ColorController {
  constructor(private service: N5ColorService) {}

  @Get('n5/spaces/:id/color')
  @Authenticated()
  getSpaceColor(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<SpaceColorDto> {
    return this.service.getSpaceColor(auth, id);
  }

  @Put('n5/spaces/:id/color')
  @Authenticated()
  setSpaceColor(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto, @Body() dto: ColorSettingUpdateDto) {
    return this.service.setSpaceColor(auth, id, dto);
  }

  // the videos of your own photo library
  @Get('n5/library/color')
  @Authenticated()
  getLibraryColor(@Auth() auth: AuthDto): Promise<ColorSettingsDto> {
    return this.service.getLibraryColor(auth);
  }

  @Put('n5/library/color')
  @Authenticated()
  setLibraryColor(@Auth() auth: AuthDto, @Body() dto: ColorSettingUpdateDto) {
    return this.service.setLibraryColor(auth, dto);
  }

  @Put('n5/assets/color')
  @Authenticated()
  setAssetsColor(@Auth() auth: AuthDto, @Body() dto: AssetsColorUpdateDto) {
    return this.service.setAssetsColor(auth, dto);
  }

  @Get('n5/assets/:id/color')
  @Authenticated()
  getAssetColor(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<AssetColorDto> {
    return this.service.getAssetColor(auth, id);
  }

  @Get('n5/luts/:profile/:name')
  @Authenticated()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=86400')
  getLut(@Param() { profile, name }: LutParamsDto): Promise<string> {
    return this.service.getLut(profile, name);
  }
}
