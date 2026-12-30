import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { UserSettings, UserSettingsDto } from 'src/n5/settings/settings.dto.js';
import { UserSettingsService } from 'src/n5/settings/settings.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/me/settings')
export class UserSettingsController {
  constructor(private service: UserSettingsService) {}

  @Get()
  @Authenticated()
  getSettings(@Auth() auth: AuthDto): Promise<UserSettings> {
    return this.service.get(auth);
  }

  @Put()
  @Authenticated()
  updateSettings(@Auth() auth: AuthDto, @Body() dto: UserSettingsDto): Promise<UserSettings> {
    return this.service.update(auth, dto);
  }
}
