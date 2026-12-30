import { INTERNAL_USER_EMAIL_DOMAIN, internalUserEmail, isInternalUserEmail } from 'src/n5/space.constants.js';

describe('internal users of footage spaces', () => {
  it('uses a reserved domain nobody can register', () => {
    expect(INTERNAL_USER_EMAIL_DOMAIN).toBe('spaces.n5.internal');
  });

  it('gives every space its own internal email', () => {
    expect(internalUserEmail('3f2a')).toBe('space-3f2a@spaces.n5.internal');
  });

  it.each([
    ['space-3f2a@spaces.n5.internal', true],
    ['SPACE-3F2A@SPACES.N5.INTERNAL', true],
    ['me@example.com', false],
    ['spaces.n5.internal@example.com', false],
    ['me@evil-spaces.n5.internal.com', false],
  ])('%s is internal: %s', (email, expected) => {
    expect(isInternalUserEmail(email)).toBe(expected);
  });
});
