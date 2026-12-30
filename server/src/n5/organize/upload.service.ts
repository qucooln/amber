import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { link, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { JobName } from 'src/enum.js';
import { N5FootageLock } from 'src/n5/organize/footage-lock.js';
import { dropName } from 'src/n5/organize/organize-fs.js';
import {
  UPLOAD_FOLDER,
  UPLOAD_STAGING,
  dayOf,
  isInRecycle,
  numberedName,
  rootOf,
  validateName,
} from 'src/n5/organize/organize-paths.js';
import { FootageUploadDto, FootageUploadResultDto } from 'src/n5/organize/organize.dto.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';

const MAX_NUMBER = 100;

const isFolder = async (target: string) => {
  const stats = await stat(target).catch(() => null);
  return stats?.isDirectory() ?? false;
};

// n5: uploading footage straight into a footage folder. The body is written as it arrives (tens of GB are fine) to a
// hidden staging file on the same file system, then put in place with a hard link, so a half-written file never shows
// up in the folder and nothing there is ever replaced.
@Injectable()
export class N5UploadService {
  constructor(
    private spaceRepository: N5SpaceRepository,
    private lock: N5FootageLock,
    private jobRepository: JobRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5UploadService.name);
  }

  async upload(
    auth: AuthDto,
    spaceId: string,
    { folder, name }: FootageUploadDto,
    body: Readable,
    expectedSize?: number,
  ): Promise<FootageUploadResultDto> {
    const space = await this.spaceRepository.getForMember(spaceId, auth.user.id);
    if (!space?.libraryId) {
      throw new ForbiddenException('Not a member of this footage space');
    }
    const roots = space.folders.map((footageFolder) => footageFolder.path);
    // a folder you are in, or 上传/<today> (memory cards are imported into the photo library)
    const target = folder ?? path.join(roots[0], UPLOAD_FOLDER, dayOf(new Date()));
    const root = rootOf(roots, target);
    if (!root || isInRecycle(target) || target.split(path.sep).includes(UPLOAD_STAGING)) {
      throw new BadRequestException('not-in-space');
    }
    if (validateName(name)) {
      throw new BadRequestException('invalid-name');
    }
    if (folder === undefined) {
      await mkdir(target, { recursive: true });
    } else if (!(await isFolder(target))) {
      throw new BadRequestException('target-missing');
    }

    const staging = path.join(root, UPLOAD_STAGING);
    await mkdir(staging, { recursive: true });
    const temp = path.join(staging, `${randomUUID()}.part`);
    try {
      await pipeline(body, createWriteStream(temp, { flags: 'wx' }));
    } catch (error) {
      await rm(temp, { force: true });
      throw new BadRequestException(`The upload was interrupted: ${error}`);
    }
    const { size } = await stat(temp);
    if (expectedSize !== undefined && size !== expectedSize) {
      await rm(temp, { force: true });
      throw new BadRequestException(`The upload is incomplete: ${size} of ${expectedSize} bytes`);
    }

    const placed = await this.lock.exclusive(space.libraryId, () => this.place(temp, target, name));
    await this.jobRepository.queue({
      name: JobName.LibrarySyncFiles,
      data: { libraryId: space.libraryId, paths: [placed] },
    });
    this.logger.log(`Uploaded ${placed} (${size} bytes)`);
    return { path: placed, name: path.basename(placed), size };
  }

  // the name as given, or the first free "name (2)", "name (3)" ...: link() fails when the name is taken
  private async place(temp: string, folder: string, name: string) {
    for (let number = 1; number <= MAX_NUMBER; number++) {
      const candidate = path.join(folder, numberedName(name, number));
      try {
        await link(temp, candidate);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
          continue;
        }
        await rm(temp, { force: true });
        throw error;
      }
      await dropName(temp, candidate);
      return candidate;
    }
    await rm(temp, { force: true });
    throw new BadRequestException('exists');
  }
}
