import type { AuthenticationResultType, ChallengeNameType } from '@aws-sdk/client-cognito-identity-provider'

/** The only Cognito challenge this module answers (`POST /auth/complete-new-password`). */
export const NEW_PASSWORD_REQUIRED = 'NEW_PASSWORD_REQUIRED'

/** The body of a successful sign-in: `POST /auth/login` and `POST /auth/complete-new-password` return the same shape. */
export function tokenBody(result: AuthenticationResultType): Record<string, unknown> {
  return {
    access_token: result.AccessToken,
    id_token: result.IdToken,
    refresh_token: result.RefreshToken,
    expires_in: result.ExpiresIn,
  }
}

/**
 * The body of a sign-in that needs a new password first (a user created by
 * invitation, signing in with the temporary password). The client sends
 * `email`, `session` and the new password to `POST /auth/complete-new-password`.
 */
export function newPasswordChallengeBody(email: string, session: string): Record<string, unknown> {
  return { challenge: NEW_PASSWORD_REQUIRED, session, email }
}

/** Message for a challenge this module does not answer (MFA, custom auth, ...). */
export function unsupportedChallengeMessage(name: ChallengeNameType | string): string {
  return `Sign-in requires a step this module does not support (${name})`
}
