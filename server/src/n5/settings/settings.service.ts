import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { SystemMetadataKey } from 'src/enum.js';
import { UserSettings, UserSettingsDto, UserSettingsSchema } from 'src/n5/settings/settings.dto.js';
import { BaseService } from 'src/services/base.service.js';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  mode: 'dark',
  // dark amber #D4963F
  accent: [212, 150, 63],
  pinned: [{ type: 'favorites', id: 'favorites' }],
  lensPhotos: false,
};

// n5: kept in system_metadata (a key/value table older images simply ignore), so no schema change and rollbacks stay safe
@Injectable()
export class UserSettingsService extends BaseService {
  private keyOf(auth: AuthDto) {
    return `n5-settings:${auth.user.id}` as SystemMetadataKey;
  }

  async get(auth: AuthDto): Promise<UserSettings> {
    const stored = (await this.systemMetadataRepository.get(this.keyOf(auth))) as Partial<UserSettings> | null;
    return { ...DEFAULT_USER_SETTINGS, ...stored };
  }

  async update(auth: AuthDto, dto: UserSettingsDto): Promise<UserSettings> {
    const parsed = UserSettingsSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException('Invalid settings');
    }
    const settings = { ...(await this.get(auth)), ...parsed.data };
    await this.systemMetadataRepository.set(this.keyOf(auth), settings as never);
    return settings;
  }
}
