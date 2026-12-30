import { resetPage, setPage } from '#test/unit/mocks/app-state.svelte.ts';
import { goto } from '$app/navigation';

export const setPath = (path: string) => setPage({ url: new URL(path, 'http://localhost') });

export const useNavigation = (path = '/photos') => {
  const navigate = vi.mocked(goto);
  beforeEach(() => {
    setPath(path);
    navigate.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    navigate.mockReset();
    resetPage();
  });
  return navigate;
};
