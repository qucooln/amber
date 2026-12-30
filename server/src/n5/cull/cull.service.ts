import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { SystemMetadataKey } from 'src/enum.js';
import { CullFlags, CullFlagsUpdateDto } from 'src/n5/cull/cull.dto.js';
import { BaseService } from 'src/services/base.service.js';

// n5: the marks of culling, per account, kept in system_metadata (a key/value table older images ignore: no
// schema change, rollbacks stay safe). A photo deleted keeps its mark until it is marked again; marks of photos that
// are gone are harmless
@Injectable()
export class CullService extends BaseService {
  private keyOf(auth: AuthDto) {
    return `n5-cull:${auth.user.id}` as SystemMetadataKey;
  }

  private async all(auth: AuthDto): Promise<CullFlags> {
    return ((await this.systemMetadataRepository.get(this.keyOf(auth))) as CullFlags | null) ?? {};
  }

  async get(auth: AuthDto, ids?: string[]): Promise<CullFlags> {
    const flags = await this.all(auth);
    if (!ids) {
      return flags;
    }
    return Object.fromEntries(ids.flatMap((id) => (flags[id] ? [[id, flags[id]]] : [])));
  }

  async update(auth: AuthDto, { ids, flag }: CullFlagsUpdateDto): Promise<{ count: number }> {
    const flags = await this.all(auth);
    for (const id of ids) {
      if (flag) {
        flags[id] = flag;
      } else {
        delete flags[id];
      }
    }
    await this.systemMetadataRepository.set(this.keyOf(auth), flags as never);
    return { count: ids.length };
  }
}
