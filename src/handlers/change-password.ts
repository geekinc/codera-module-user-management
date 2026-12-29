import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  ChangePasswordCommand,
  NotAuthorizedException,
  InvalidPasswordException,
  LimitExceededException,
  TooManyRequestsException,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'

const client = new CognitoIdentityProviderClient({})

const ACCESS_TOKEN_INVALID = 'Access token is invalid or expired; sign in again'

function parseBody(event: APIGatewayProxyEvent): Record<string, unknown> | null {
  if (!event.body) return null
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body) : event.body
  } catch {
    return null
  }
}

/** The `sub` claim of a JWT, read WITHOUT verifying it (Cognito verifies the token itself in ChangePassword). */
function unverifiedSub(token: string): string | undefined {
  const payload = token.split('.')[1]
  if (!payload) return undefined
  try {
    const sub = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))?.sub
    return typeof sub === 'string' ? sub : undefined
  } catch {
    return undefined
  }
}

/**
 * The API's Cognito authorizer accepts only the ID token in `Authorization`,
 * and Cognito's ChangePassword accepts only an ACCESS token, so the access
 * token comes in the body. Never logs the request: it carries passwords and a token.
 */
async function handleChangePassword(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { previous_password, proposed_password, access_token } = body as {
    previous_password?: unknown; proposed_password?: unknown; access_token?: unknown
  }
  if (typeof previous_password !== 'string' || typeof proposed_password !== 'string'
    || !previous_password || !proposed_password) {
    return error(400, 'Previous password and proposed password are required', origin)
  }
  if (typeof access_token !== 'string' || !access_token.trim()) {
    return error(400, 'access_token is required (the access_token from POST /auth/login)', origin)
  }
  const accessToken = access_token.trim()

  // The access token must belong to the user the authorizer signed in (ID token).
  const callerSub = event.requestContext?.authorizer?.claims?.sub
  if (!callerSub) {
    return error(401, 'Unauthorized', origin)
  }
  if (unverifiedSub(accessToken) !== callerSub) {
    return error(401, ACCESS_TOKEN_INVALID, origin)
  }

  try {
    await client.send(new ChangePasswordCommand({
      PreviousPassword: previous_password,
      ProposedPassword: proposed_password,
      AccessToken: accessToken,
    }))

    return success({ message: 'Password changed' }, origin)
  } catch (err) {
    if (err instanceof NotAuthorizedException) {
      // Cognito uses this one exception for a bad access token AND a wrong
      // previous password; only its message tells them apart.
      return /access token/i.test(err.message ?? '')
        ? error(401, ACCESS_TOKEN_INVALID, origin)
        : error(401, 'Incorrect previous password', origin)
    }
    if (err instanceof InvalidPasswordException) {
      return error(400, err.message || 'Password does not meet the password policy', origin)
    }
    if (err instanceof LimitExceededException || err instanceof TooManyRequestsException) {
      return error(429, 'Too many requests, please try again later', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleChangePassword)
