import { Injectable } from '@nestjs/common';
import { AuthDto } from 'src/dtos/auth.dto.js';
import { CardFile, ImportCheckResultDto, ImportFilesDto } from 'src/n5/import/import.dto.js';
import { N5ImportRepository } from 'src/n5/import/import.repository.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';

const recordKey = ({ name, size, modifiedAt }: CardFile) => `${name}\0${size}\0${modifiedAt}`;
const nasKey = ({ name, size }: { name: string; size: number }) => `${name}\0${size}`;

// n5: importing a memory card into the photo library offers only what is new. A file counts as imported when you
// imported it from a card before (remembered as the card shows it, so moving, renaming or deleting it here does not
// matter), or when a file with the same name and size is already here: in your photo library, or (until the footage is
// moved into the photo library) in the footage of your spaces. A live photo only counts when it is in your library.
@Injectable()
export class N5ImportService {
  constructor(
    private importRepository: N5ImportRepository,
    private spaceRepository: N5SpaceRepository,
  ) {}

  async check(auth: AuthDto, { files }: ImportFilesDto): Promise<ImportCheckResultDto> {
    const recordedFiles = await this.importRepository.recorded(auth.user.id, files);
    const recorded = new Set(recordedFiles.map((file) => recordKey(file)));
    const spaces = await this.spaceRepository.listForMember(auth.user.id);
    const names = [...new Set(files.map(({ name }) => name))];
    const nasFiles = await this.importRepository.onNas(
      [auth.user.id, ...spaces.map((space) => space.ownerUserId)],
      names,
    );
    const onNas = new Set(nasFiles.map((file) => nasKey(file)));
    const inLibrary = new Set(nasFiles.filter(({ ownerId }) => ownerId === auth.user.id).map((file) => nasKey(file)));
    return {
      imported: files.map(
        (file) => recorded.has(recordKey(file)) || (file.kind === 'live' ? inLibrary : onNas).has(nasKey(file)),
      ),
    };
  }

  async record(auth: AuthDto, { files }: ImportFilesDto): Promise<void> {
    await this.importRepository.record(auth.user.id, files);
  }
}
