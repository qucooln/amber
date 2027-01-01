import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { compare } from 'bcrypt';
import { extname } from 'node:path';
import { LOGIN_DUMMY_HASH, SALT_ROUNDS } from 'src/constants.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import {
  ViewerArchiveDto,
  ViewerAssetDto,
  ViewerLoginDto,
  ViewerPageDto,
  ViewerPreviewDto,
  ViewerSaveDto,
  ViewerVersionDto,
} from 'src/n5/viewer/viewer.dto.js';
import { Me, MediaFile, N5ViewerRepository } from 'src/n5/viewer/viewer.repository.js';
import { CryptoRepository } from 'src/repositories/crypto.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { mimeTypes } from 'src/utils/mime-types.js';

const pageSize = 25_000;
const blocked = () => new UnauthorizedException('Invalid viewer session');
// The file an account allowed to download gets: once a photo has been edited, the rendition with the edits applied
// (as a shared link gets), never the file from before them: what was cropped away is not for the account to see.
// None of it made yet: nothing.
const downloadOf = (file: MediaFile) => {
  const path = file.edited ? file.rendition : file.original;
  if (!path) {
    return;
  }
  const suffix = extname(path).toLowerCase();
  return { path, name: `Amber-${file.id}${/^\.[a-z0-9]{1,10}$/.test(suffix) ? suffix : '.bin'}` };
};

@Injectable()
export class N5ViewerService {
  private attempts = new Map<string, { count: number; until: number }>();
  constructor(
    private repository: N5ViewerRepository,
    private crypto: CryptoRepository,
    private storage: StorageRepository,
    private logger: LoggingRepository,
  ) {
    this.logger.setContext(N5ViewerService.name);
  }

  private admin(auth: AuthDto) {
    if (!auth.user.isAdmin || !auth.session || auth.apiKey || auth.sharedLink) {
      throw new ForbiddenException();
    }
    return auth.user.id;
  }

  async list(auth: AuthDto) {
    const owner = this.admin(auth);
    const [accounts, albums, facets] = await Promise.all([
      this.repository.list(owner),
      this.repository.albums(owner),
      this.repository.facets(owner),
    ]);
    return { accounts, albums, facets };
  }

  preview(auth: AuthDto, { mode, offset, limit, approve, albumId, ...draft }: ViewerPreviewDto) {
    return this.repository.preview(this.admin(auth), draft, { mode, offset, limit, approve, albumId });
  }

  async save(auth: AuthDto, { password, approve, digest, ...draft }: ViewerSaveDto) {
    const owner = this.admin(auth);
    const passwordHash = password ? await this.crypto.hashBcrypt(password, SALT_ROUNDS) : undefined;
    try {
      const result = await this.repository.save(owner, draft, { digest, approve, passwordHash });
      if (!result) {
        throw new ConflictException('Preview changed');
      }
      this.logger.log(
        `Viewer policy updated by ${owner}: ${result.id} revision ${result.revision}, enabled ${result.enabled}`,
      );
      return result;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '23505') {
        throw new ConflictException('Login already in use');
      }
      if (error instanceof Error && 'code' in error && error.code === '40001') {
        throw new ConflictException('Preview changed');
      }
      throw error;
    }
  }

  private tokenHash(token: string) {
    return this.crypto.hashSha256(token).toString('hex');
  }

  private throttle(ip: string) {
    const now = Date.now();
    if (this.attempts.size > 2048) {
      for (const [key, bucket] of this.attempts) {
        if (bucket.until <= now) {
          this.attempts.delete(key);
        }
      }
    }
    const entry = this.attempts.get(ip);
    if (!entry || entry.until <= now) {
      if (this.attempts.size > 4096) {
        throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
      }
      this.attempts.set(ip, { count: 1, until: now + 60_000 });
    } else if (++entry.count > 10) {
      throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async login({ login, password }: ViewerLoginDto, ip: string, previous?: string) {
    this.throttle(ip);
    const user = await this.repository.credentials(login);
    const valid = await compare(password, user?.passwordHash ?? LOGIN_DUMMY_HASH);
    if (!user || !valid) {
      throw new UnauthorizedException('Invalid login or password');
    }
    const token = this.crypto.randomBytes(32).toString('hex');
    if (!(await this.repository.startSession(user.id, user.revision, this.tokenHash(token)))) {
      throw blocked();
    }
    if (previous) {
      await this.logout(previous);
    }
    // (the attempts of this address stay counted: forgotten here, signing in to one account between guesses at
    // another would leave those unlimited)
    return { token, account: await this.me(token) };
  }

  async logout(token?: string) {
    if (token) {
      await this.repository.logout(this.tokenHash(token));
    }
  }

  async me(token?: string): Promise<Me> {
    const { id, name, flags, revision } = await this.access(token);
    return { id, name, flags, revision };
  }

  private async access(token?: string) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      throw blocked();
    }
    const account = await this.repository.session(this.tokenHash(token));
    if (!account) {
      throw blocked();
    }
    return account;
  }

  private async current(token: string | undefined, version: ViewerVersionDto | ViewerPageDto) {
    const account = await this.access(token);
    if (account.revision !== version.revision || account.id !== version.account) {
      throw new ConflictException('Viewer account changed');
    }
    if (version.saver && !account.flags.useScreensaver) {
      throw new ForbiddenException();
    }
    return account;
  }

  async items(token: string | undefined, query: ViewerPageDto) {
    const me = await this.current(token, query);
    const { items, albums, stamp, unchanged } = await this.repository.items(
      me,
      query.offset,
      pageSize + 1,
      query.stamp,
    );
    const more = items.length > pageSize;
    if (more) {
      items.pop();
    }
    return { items, albums, stamp, unchanged, next: more ? query.offset + pageSize : undefined };
  }

  async file(token: string | undefined, version: ViewerVersionDto, { id, kind }: ViewerAssetDto) {
    const me = await this.current(token, version);
    if (kind === 'original' && !me.flags.downloadOriginal) {
      throw new ForbiddenException();
    }
    const [file] = await this.repository.files(me, [id]);
    if (!file || file.id !== id) {
      throw new NotFoundException();
    }
    if (kind === 'original') {
      const download = downloadOf(file);
      if (!download) {
        throw new NotFoundException();
      }
      return { path: download.path, type: 'application/octet-stream', download: download.name };
    }
    const allowSource = kind === 'video' && file.video && me.flags.downloadOriginal && !file.edited;
    const image = kind === 'thumb' ? file.thumb : (file.preview ?? file.thumb);
    const playback = file.encoded ?? (allowSource ? file.original : null);
    const path = kind === 'video' ? file.video && playback : image;
    if (!path || (path === file.original && !allowSource)) {
      throw new NotFoundException();
    }
    const type = mimeTypes.lookup(path);
    if (
      kind === 'video'
        ? !type.startsWith('video/')
        : !['image/webp', 'image/jpeg', 'image/png', 'image/avif'].includes(type)
    ) {
      throw new NotFoundException();
    }
    return { path, type };
  }

  async archive(token: string | undefined, version: ViewerVersionDto, { ids }: ViewerArchiveDto) {
    const me = await this.current(token, version);
    if (!me.flags.downloadOriginal || !me.flags.downloadArchive) {
      throw new ForbiddenException();
    }
    const files = await this.repository.files(me, ids);
    const allowed = new Set(files.map(({ id }) => id));
    if (files.length !== ids.length || ids.some((id) => !allowed.has(id))) {
      throw new NotFoundException();
    }
    const downloads = [];
    for (const file of files) {
      const download = downloadOf(file);
      if (!download) {
        throw new NotFoundException();
      }
      downloads.push(download);
    }
    const zip = this.storage.createZipStream();
    for (const { path, name } of downloads) {
      zip.addFile(path, name);
    }
    void zip.finalize().catch((error: Error) => zip.stream.destroy(error));
    return { stream: zip.stream, type: 'application/zip', disposition: 'attachment; filename="Amber.zip"' };
  }
}
