import { logoManager } from '@immich/ui';

// n5: @immich/ui draws the Immich logo in every dialog's header, the supporter badge and the purchase panel; the
// Amber mark (the app icon, served from static/) everywhere instead
const mark = '/icon.svg';

export const useAmberLogos = () =>
  logoManager.setLogo({
    stacked: { light: mark, dark: mark },
    unstacked: { light: mark, dark: mark },
    stacked_futo: { light: mark, dark: mark },
    icon: mark,
  });
