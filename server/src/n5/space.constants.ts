// n5: every footage space owns its footage through an internal user that cannot log in. Its email uses a reserved
// `.internal` domain, so it can never clash with a real address and can be left out of user lists without a join.
export const INTERNAL_USER_EMAIL_DOMAIN = 'spaces.n5.internal';

export const internalUserEmail = (spaceId: string) => `space-${spaceId}@${INTERNAL_USER_EMAIL_DOMAIN}`;

export const isInternalUserEmail = (email: string) => email.toLowerCase().endsWith(`@${INTERNAL_USER_EMAIL_DOMAIN}`);
