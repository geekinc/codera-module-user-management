import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  ChangePasswordCommand,
  NotAuthorizedException,
  LimitExceededException,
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

async function handleChangePassword(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { previous_password, proposed_password } = body as { previous_password?: string; proposed_password?: string }
  if (!previous_password || !proposed_password) {
    return error(400, 'Previous password and proposed password are required', origin)
  }

  const authHeader = event.headers?.Authorization || event.headers?.authorization
  const accessToken = authHeader?.replace(/^Bearer\s+/i, '').trim()
  if (!accessToken) {
    return error(401, 'Authorization header is required', origin)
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
      return error(401, 'Incorrect previous password', origin)
    }
    if (err instanceof LimitExceededException) {
      return error(429, 'Too many requests, please try again later', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleChangePassword)
