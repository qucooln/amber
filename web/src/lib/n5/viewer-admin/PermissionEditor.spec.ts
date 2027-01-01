import PermissionEditor from '#lib/n5/viewer-admin/PermissionEditor.svelte';
import ViewerAccounts from '#lib/n5/viewer-admin/ViewerAccounts.svelte';
import { fresh, presets, toggleFlag, validLogin, validPassword, type Profile } from '#lib/n5/viewer-admin/policy.ts';
import { viewerAdmin } from '#lib/queries/viewer-admin.query.ts';
import { locale } from 'svelte-i18n';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

const button = (name: string) => page.getByRole('button', { name, exact: true });
const flag = (name: string) => page.getByRole('switch', { name, exact: true });

describe('Restricted account permissions', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await locale.set('dev');
  });

  it('keeps presets separate and never leaves batch downloads enabled without originals', () => {
    const tv = toggleFlag(presets.tv, 'downloadArchive');
    expect(tv.downloadArchive).toBe(false);
    const batch = toggleFlag(presets.family, 'downloadArchive');
    expect(batch.downloadArchive).toBe(true);
    const blocked = toggleFlag(batch, 'downloadOriginal');
    expect(blocked.downloadArchive).toBe(false);
    expect(toggleFlag(blocked, 'downloadOriginal')).toEqual(presets.family);
    expect(fresh().flags).toEqual(presets.empty);
  });

  it('checks the length of non-ASCII passwords in bytes and enforces the login grammar', () => {
    expect(validLogin('tv')).toBe(false);
    expect(validLogin('home.tv')).toBe(true);
    expect(validLogin('my tv')).toBe(false);
    expect(validPassword('a'.repeat(9))).toBe(false);
    expect(validPassword('日'.repeat(10))).toBe(true);
    expect(validPassword('日'.repeat(25))).toBe(false);
  });

  it('previews the draft without the password, and saves with a digest tied to the latest scope', async () => {
    await locale.set('en');
    await page.viewport(1220, 850);
    const preview = vi
      .spyOn(viewerAdmin, 'preview')
      .mockResolvedValue({ items: [], total: 0, videos: 0, pending: 0, digest: 'preview-version' });
    const result: Profile = { ...fresh(), id: 'viewer', revision: 1, name: 'Family', login: 'family' };
    const save = vi.spyOn(viewerAdmin, 'save').mockResolvedValue(result);
    const onSave = vi.fn();
    await render(PermissionEditor, {
      albums: [{ id: 'a', name: 'My Trips', count: 0, coverId: null }],
      saved: false,
      dirty: false,
      saving: false,
      onSave,
      onReload: vi.fn(),
    });
    await button('Family').click();
    await expect.element(flag('Download originals')).toHaveAttribute('aria-checked', 'true');
    await flag('Batch download').click();
    await flag('Download originals').click();
    await expect.element(flag('Batch download')).toBeDisabled();
    await expect.element(flag('Batch download')).toHaveAttribute('aria-checked', 'false');
    await page.getByLabelText('Display name').fill('Family');
    await page.getByLabelText('Username').fill('Family');
    const generated = crypto.randomUUID();
    await page.getByLabelText('Password').fill(generated);
    await page.getByRole('button', { name: /My Trips/ }).click();
    await expect.element(button('Save permissions')).toBeEnabled();
    expect(preview).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Family', login: 'family', albums: ['a'] }),
      expect.objectContaining({ mode: 'visible' }),
      expect.any(AbortSignal),
    );
    expect(JSON.stringify(preview.mock.calls)).not.toContain(generated);
    await button('Save permissions').click();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ albums: ['a'], flags: presets.tv }), {
      approve: false,
      digest: 'preview-version',
      password: generated,
    });
    expect(onSave).toHaveBeenCalledWith(result);
  });

  it('isolates account drafts and requires preview approval before changing album grants', async () => {
    await locale.set('en');
    const home = {
      ...fresh(),
      name: 'Home',
      id: 'home',
      login: 'home',
      revision: 1,
      flags: presets.family,
      albums: ['a'],
    };
    const display = { ...fresh(), name: 'Display', id: 'display', login: 'display', revision: 1, flags: presets.tv };
    vi.spyOn(viewerAdmin, 'list').mockResolvedValue({
      albums: [{ id: 'a', name: 'My Trips', count: 2, coverId: null }],
      accounts: [home, display],
    });
    vi.spyOn(viewerAdmin, 'preview').mockImplementation((draft, opts) =>
      Promise.resolve({
        items: [],
        total: 0,
        videos: 0,
        pending: draft.id === 'home' && !opts.approve ? 1 : 0,
        digest: opts.approve ? 'approved' : 'previous',
      }),
    );
    const save = vi.spyOn(viewerAdmin, 'save').mockResolvedValue({ ...home, revision: 2 });
    await render(ViewerAccounts);
    await expect.element(flag('Download originals')).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: /Display display/ }).click();
    await expect.element(flag('Download originals')).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('button', { name: /Home home/ }).click();
    await page.getByRole('button', { name: /For review/ }).click();
    await button('Approve all pending (1)').click();
    await expect.element(button('Save permissions')).toBeEnabled();
    await button('Save permissions').click();
    await expect.element(page.getByText('Permissions saved')).toBeVisible();
    expect(save).toHaveBeenCalledWith(home, { approve: true, digest: 'approved', password: undefined });
  });
});
