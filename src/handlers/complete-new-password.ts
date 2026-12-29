import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  RespondToAuthChallengeCommand,
  NotAuthorizedException,
  InvalidPasswordException,
  InvalidParameterException,
  CodeMismatchException,
  ExpiredCodeException,
  UserNotFoundException,
  TooManyRequestsException,
  LimitExceededException,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'
import { NEW_PASSWORD_REQUIRED, tokenBody, unsupportedChallengeMessage } from '../shared/auth-result'

const client = new CognitoIdentityProviderClient({})

/** Cognito's limits on a challenge session string. */
const SESSION_MIN_LENGTH = 20
const SESSION_MAX_LENGTH = 2048

const SESSION_INVALID = 'Sign-in session is invalid or has expired; sign in again with POST /auth/login'

function parseBody(event: APIGatewayProxyEvent): Record<string, unknown> | null {
  if (!event.body) return null
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body) : event.body
  } catch {
    return null
  }
}

/**
 * Answers the NEW_PASSWORD_REQUIRED challenge that POST /auth/login returns
 * for an invited user's first sign-in, and returns the same tokens as a
 * normal sign-in. Never logs the request: it carries a password and a session.
 */
async function handleCompleteNewPassword(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { email, session, new_password } = body as { email?: unknown; session?: unknown; new_password?: unknown }
  if (typeof email !== 'string' || typeof session !== 'string' || typeof new_password !== 'string'
    || !email || !session || !new_password) {
    return error(400, 'Email, session, and new_password are required', origin)
  }
  if (session.length < SESSION_MIN_LENGTH || session.length > SESSION_MAX_LENGTH) {
    return error(400, SESSION_INVALID, origin)
  }

  try {
    const result = await client.send(new RespondToAuthChallengeCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      ChallengeName: NEW_PASSWORD_REQUIRED,
      Session: session,
      ChallengeResponses: {
        USERNAME: email,
        NEW_PASSWORD: new_password,
      },
    }))

    if (result.AuthenticationResult) {
      return success(tokenBody(result.AuthenticationResult), origin)
    }
    if (result.ChallengeName) {
      return error(403, unsupportedChallengeMessage(result.ChallengeName), origin)
    }
    throw new Error('RespondToAuthChallenge returned neither tokens nor a challenge')
  } catch (err) {
    if (err instanceof InvalidPasswordException) {
      // Cognito's message names the policy rule that failed; it holds no secret.
      return error(400, err.message || 'Password does not meet the password policy', origin)
    }
    if (err instanceof InvalidParameterException) {
      return error(400, 'Invalid request', origin)
    }
    if (
      err instanceof NotAuthorizedException
      || err instanceof CodeMismatchException
      || err instanceof ExpiredCodeException
      || err instanceof UserNotFoundException
    ) {
      return error(401, SESSION_INVALID, origin)
    }
    if (err instanceof TooManyRequestsException || err instanceof LimitExceededException) {
      return error(429, 'Too many requests, please try again later', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleCompleteNewPassword)
