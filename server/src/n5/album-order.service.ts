import { BadRequestException, Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { SystemMetadataKey } from 'src/enum.js';
import { AlbumOrderDto, AlbumOrderSchema } from 'src/n5/album-order.dto.js';
import { BaseService } from 'src/services/base.service.js';

// n5: kept in system_metadata (a key/value table older images simply ignore), so no schema change and rollbacks stay safe
@Injectable()
export class AlbumOrderService extends BaseService {
  private keyOf(auth: AuthDto) {
    return `n5-album-order:${auth.user.id}` as SystemMetadataKey;
  }

  async get(auth: AuthDto): Promise<AlbumOrderDto> {
    const value = (await this.systemMetadataRepository.get(this.keyOf(auth))) as Partial<AlbumOrderDto> | null;
    return { order: value?.order ?? {} };
  }

  async set(auth: AuthDto, dto: AlbumOrderDto): Promise<AlbumOrderDto> {
    const parsed = AlbumOrderSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException('Invalid album order');
    }
    const { order } = parsed.data;
    await this.systemMetadataRepository.set(this.keyOf(auth), { order } as never);
    return { order };
  }
}
