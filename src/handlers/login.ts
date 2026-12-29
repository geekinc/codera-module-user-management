import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  NotAuthorizedException,
  UserNotConfirmedException,
  PasswordResetRequiredException,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'
import {
  NEW_PASSWORD_REQUIRED,
  tokenBody,
  newPasswordChallengeBody,
  unsupportedChallengeMessage,
} from '../shared/auth-result'

const client = new CognitoIdentityProviderClient({})

function parseBody(event: APIGatewayProxyEvent): Record<string, unknown> | null {
  if (!event.body) return null
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body) : event.body
  } catch {
    return null
  }
}

async function handleLogin(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { email, password } = body as { email?: unknown; password?: unknown }
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return error(400, 'Email and password are required', origin)
  }

  try {
    const result = await client.send(new InitiateAuthCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: {
        USERNAME: email,
        PASSWORD: password,
      },
    }))

    if (result.AuthenticationResult) {
      return success(tokenBody(result.AuthenticationResult), origin)
    }

    // First sign-in of an invited user (temporary password): answer with
    // POST /auth/complete-new-password.
    if (result.ChallengeName === NEW_PASSWORD_REQUIRED && result.Session) {
      return success(newPasswordChallengeBody(email, result.Session), origin)
    }

    if (result.ChallengeName) {
      return error(403, unsupportedChallengeMessage(result.ChallengeName), origin)
    }

    throw new Error('InitiateAuth returned neither tokens nor a challenge')
  } catch (err) {
    if (err instanceof NotAuthorizedException) {
      return error(401, 'Invalid email or password', origin)
    }
    if (err instanceof UserNotConfirmedException) {
      return error(403, 'User is not confirmed', origin)
    }
    if (err instanceof PasswordResetRequiredException) {
      return error(403, 'Password reset required', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleLogin)
