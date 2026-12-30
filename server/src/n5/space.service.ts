import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { JobName } from 'src/enum.js';
import { isInFootageRoot } from 'src/n5/footage-root.js';
import { internalUserEmail } from 'src/n5/space.constants.js';
import { SpaceCreateDto, SpaceDto } from 'src/n5/space.dto.js';
import { N5SpaceRepository, SpaceRow } from 'src/n5/space.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';

// NAS system folders and macOS/Windows clutter that are never footage
const EXCLUSION_PATTERNS = ['**/@eaDir/**', '**/._*', '**/#recycle/**', '**/#snapshot/**', '**/.@#*/**'];

const toDto = ({ id, name, ownerUserId, folders }: SpaceRow): SpaceDto => ({ id, name, ownerUserId, folders });

// n5: a footage space owns its footage through an internal user, so photo views (which filter by owner) never see it
@Injectable()
export class N5SpaceService {
  constructor(
    private spaceRepository: N5SpaceRepository,
    private jobRepository: JobRepository,
    private storageRepository: StorageRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5SpaceService.name);
  }

  async listForUser(auth: AuthDto): Promise<SpaceDto[]> {
    const spaces = await this.spaceRepository.listForMember(auth.user.id);
    return spaces.map((space) => toDto(space));
  }

  async create(auth: AuthDto, dto: SpaceCreateDto): Promise<SpaceDto> {
    const folders = dto.folders.map((folder) => {
      const resolved = path.resolve(folder.path);
      return { path: resolved, label: folder.label ?? path.basename(resolved) };
    });

    for (const folder of folders) {
      await this.requireFootageFolder(folder.path);
    }
    const taken = await this.spaceRepository.findFolders(folders.map((folder) => folder.path));
    if (taken.length > 0) {
      throw new BadRequestException(`Already in a footage space: ${taken.join(', ')}`);
    }

    const id = randomUUID();
    const space = await this.spaceRepository.create({
      id,
      name: dto.name,
      internalUser: { email: internalUserEmail(id), name: `素材空间 · ${dto.name}` },
      importPaths: folders.map((folder) => folder.path),
      exclusionPatterns: EXCLUSION_PATTERNS,
      memberUserId: auth.user.id,
      folders,
    });
    this.logger.log(`Created footage space ${space.id} with ${folders.length} folder(s)`);

    await this.queueScan(space);
    return toDto(space);
  }

  async scan(auth: AuthDto, id: string): Promise<void> {
    const space = await this.spaceRepository.getForMember(id, auth.user.id);
    if (!space) {
      throw new ForbiddenException('Not a member of this footage space');
    }
    await this.queueScan(space);
  }

  private async requireFootageFolder(folder: string) {
    if (!isInFootageRoot(folder)) {
      throw new BadRequestException(`Footage folders must be inside the footage root: ${folder}`);
    }

    const stats = await this.storageRepository.stat(folder).catch(() => null);
    if (!stats?.isDirectory()) {
      throw new BadRequestException(`Not a readable folder: ${folder}`);
    }
  }

  private async queueScan({ libraryId }: SpaceRow) {
    if (!libraryId) {
      return;
    }
    await this.jobRepository.queue({ name: JobName.LibrarySyncFilesQueueAll, data: { id: libraryId } });
  }
}
