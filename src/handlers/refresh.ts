import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  NotAuthorizedException,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'

const client = new CognitoIdentityProviderClient({})

function parseBody(event: APIGatewayProxyEvent): Record<string, unknown> | null {
  if (!event.body) return null
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body) : event.body
  } catch {
    return null
  }
}

async function handleRefresh(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { refresh_token } = body as { refresh_token?: string }
  if (!refresh_token) {
    return error(400, 'Refresh token is required', origin)
  }

  try {
    const result = await client.send(new InitiateAuthCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: {
        REFRESH_TOKEN: refresh_token,
      },
    }))

    return success({
      access_token: result.AuthenticationResult?.AccessToken,
      id_token: result.AuthenticationResult?.IdToken,
      expires_in: result.AuthenticationResult?.ExpiresIn,
    }, origin)
  } catch (err) {
    if (err instanceof NotAuthorizedException) {
      return error(401, 'Invalid or expired refresh token', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleRefresh)
