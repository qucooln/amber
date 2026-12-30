import UploadMenu from '#lib/n5/UploadMenu.svelte';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { useNavigation } from '#test/unit/n5/navigation.ts';

const goto = useNavigation();

describe('UploadMenu', () => {
  it('offers uploading files and importing a memory card', async () => {
    const onUploadClick = vi.fn();
    await renderWithTooltips(UploadMenu, { onUploadClick });
    // upstream's texts show as their keys in unit tests
    const [button] = document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]');

    await fireEvent.click(button);
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Upload files' }));
    expect(onUploadClick).toHaveBeenCalledOnce();
    expect(document.querySelector('[data-n5-upload-menu]')).toBeNull();

    await fireEvent.click(button);
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Import memory card' }));
    expect(goto).toHaveBeenCalledWith('/import');
  });
});
