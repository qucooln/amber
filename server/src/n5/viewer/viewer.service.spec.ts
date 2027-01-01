import { ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { hashSync } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { viewerSaveSchema } from 'src/n5/viewer/viewer.dto.js';
import { Me, N5ViewerRepository } from 'src/n5/viewer/viewer.repository.js';
import { N5ViewerService } from 'src/n5/viewer/viewer.service.js';
import { CryptoRepository } from 'src/repositories/crypto.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { factory } from 'test/small.factory.js';

describe(N5ViewerService.name, () => {
  const session = vi.fn(),
    files = vi.fn(),
    items = vi.fn(),
    credentials = vi.fn(),
    startSession = vi.fn(),
    createZipStream = vi.fn();
  const sut = new N5ViewerService(
    { session, files, items, credentials, startSession } as unknown as N5ViewerRepository,
    new CryptoRepository(),
    { createZipStream } as unknown as StorageRepository,
    { setContext: vi.fn() } as unknown as LoggingRepository,
  );
  const id = randomUUID();
  const me: Me = {
    id: randomUUID(),
    name: 'family',
    revision: 2,
    flags: { downloadOriginal: false, downloadArchive: false, useScreensaver: false, showCity: false },
  };
  const token = 'a'.repeat(64);
  const version = { account: me.id, revision: me.revision };
  const file = { id, video: true, original: '/example/asset.mov', preview: '/example/preview.jpg', encoded: null };
  beforeEach(() => {
    vi.resetAllMocks();
    session.mockResolvedValue(me);
    files.mockResolvedValue([file]);
  });
  it('rejects a non-admin attempting to manage grants', async () => {
    await expect(sut.list(factory.auth({ user: { isAdmin: false } }))).rejects.toThrow(ForbiddenException);
  });
  it('keeps administrator filters out of the signed-in account response', async () => {
    session.mockResolvedValue({
      ...me,
      filter: { mode: 'deny', match: 'any', rules: [{ field: 'filename', value: 'private' }] },
    });
    await expect(sut.me(token)).resolves.toStrictEqual(me);
  });
  it('rejects missing, revoked and stale sessions before requesting media', async () => {
    await expect(sut.file(undefined, version, { id, kind: 'preview' })).rejects.toThrow(UnauthorizedException);
    await expect(sut.file(token, { ...version, revision: 1 }, { id, kind: 'preview' })).rejects.toThrow(
      ConflictException,
    );
    await expect(sut.file(token, { ...version, account: randomUUID() }, { id, kind: 'preview' })).rejects.toThrow(
      ConflictException,
    );
    session.mockResolvedValue(undefined);
    await expect(sut.file(token, version, { id, kind: 'preview' })).rejects.toThrow(UnauthorizedException);
    expect(files).not.toHaveBeenCalled();
  });
  it('does not supply originals when a rendition is unavailable', async () => {
    await expect(sut.file(token, version, { id, kind: 'video' })).rejects.toThrow(NotFoundException);
    await expect(sut.file(token, version, { id, kind: 'original' })).rejects.toThrow(ForbiddenException);
    await expect(sut.file(token, version, { id, kind: 'preview' })).resolves.toEqual({
      path: file.preview,
      type: 'image/jpeg',
    });
    files.mockResolvedValue([{ ...file, encoded: file.original }]);
    await expect(sut.file(token, version, { id, kind: 'video' })).rejects.toThrow(NotFoundException);
  });
  it('keeps screensaver permission separate from regular reads', async () => {
    await expect(sut.items(token, { ...version, saver: '1', offset: 0 })).rejects.toThrow(ForbiddenException);
    for (const kind of ['thumb', 'preview', 'video', 'original'] as const) {
      await expect(sut.file(token, { ...version, saver: '1' }, { id, kind })).rejects.toThrow(ForbiddenException);
    }
    expect(files).not.toHaveBeenCalled();
    expect(items).not.toHaveBeenCalled();
  });
  it('keeps single downloads independent of batch downloads', async () => {
    session.mockResolvedValue({ ...me, flags: { ...me.flags, downloadOriginal: true } });
    await expect(sut.file(token, version, { id, kind: 'original' })).resolves.toMatchObject({
      download: `Amber-${id}.mov`,
    });
    await expect(sut.archive(token, version, { ids: [id] })).rejects.toThrow(ForbiddenException);
    expect(createZipStream).not.toHaveBeenCalled();
  });
  it('hands out the edited rendition of an edited asset, never the file from before the edit', async () => {
    session.mockResolvedValue({ ...me, flags: { ...me.flags, downloadOriginal: true, downloadArchive: true } });
    const edited = { ...file, video: false, original: '/example/asset.heic', edited: true };
    files.mockResolvedValue([{ ...edited, rendition: '/example/edited.jpg' }]);
    await expect(sut.file(token, version, { id, kind: 'original' })).resolves.toMatchObject({
      path: '/example/edited.jpg',
      download: `Amber-${id}.jpg`,
    });
    const addFile = vi.fn();
    createZipStream.mockReturnValue({ addFile, finalize: vi.fn().mockResolvedValue(void 0), stream: {} });
    await sut.archive(token, version, { ids: [id] });
    expect(addFile.mock.calls).toEqual([['/example/edited.jpg', `Amber-${id}.jpg`]]);

    // (its edited rendition is not made yet, or it is a video: there is nothing that may be handed out)
    createZipStream.mockClear();
    files.mockResolvedValue([{ ...edited, video: true, rendition: null }]);
    await expect(sut.file(token, version, { id, kind: 'original' })).rejects.toThrow(NotFoundException);
    await expect(sut.file(token, version, { id, kind: 'video' })).rejects.toThrow(NotFoundException);
    await expect(sut.archive(token, version, { ids: [id] })).rejects.toThrow(NotFoundException);
    expect(createZipStream).not.toHaveBeenCalled();
  });
  it('keeps counting the sign-in attempts of an address after one of them succeeded', async () => {
    const password = 'not a real secret';
    const passwordHash = hashSync(password, 4);
    credentials.mockImplementation((login: string) =>
      Promise.resolve(login === 'mine' ? { id: me.id, passwordHash, revision: me.revision } : undefined),
    );
    startSession.mockResolvedValue(true);
    const attempt = (login: string) => sut.login({ login, password }, '203.0.113.7');
    for (let i = 0; i < 5; i++) {
      await expect(attempt('theirs')).rejects.toThrow(UnauthorizedException);
    }
    await expect(attempt('mine')).resolves.toMatchObject({ account: { id: me.id } });
    for (let i = 0; i < 4; i++) {
      await expect(attempt('theirs')).rejects.toThrow(UnauthorizedException);
    }
    await expect(attempt('theirs')).rejects.toMatchObject({ status: 429 });
    await expect(attempt('mine')).rejects.toMatchObject({ status: 429 });
  });
  it('rejects an entire archive if one item is no longer visible', async () => {
    session.mockResolvedValue({ ...me, flags: { ...me.flags, downloadOriginal: true, downloadArchive: true } });
    await expect(sut.archive(token, version, { ids: [id, randomUUID()] })).rejects.toThrow(NotFoundException);
    expect(createZipStream).not.toHaveBeenCalled();
  });
  it('rejects invalid flag combinations and passwords beyond the byte limit', () => {
    const policy = {
      login: 'family',
      password: 'not a real secret',
      name: me.name,
      flags: me.flags,
      enabled: true,
      auto: false,
      albums: [],
      include: [],
      exclude: [],
      digest: 'a'.repeat(64),
    };
    expect(viewerSaveSchema.safeParse(policy).success).toBe(true);
    expect(viewerSaveSchema.safeParse({ ...policy, flags: { ...me.flags, downloadArchive: true } }).success).toBe(
      false,
    );
    expect(viewerSaveSchema.safeParse({ ...policy, password: '照'.repeat(25) }).success).toBe(false);
  });
});
