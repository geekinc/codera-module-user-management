import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  ForgotPasswordCommand,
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

async function handleForgotPassword(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { email } = body as { email?: string }
  if (!email) {
    return error(400, 'Email is required', origin)
  }

  try {
    await client.send(new ForgotPasswordCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      Username: email,
    }))
  } catch {
    // Swallow all errors to avoid leaking user existence
  }

  return success({ message: 'Verification code sent' }, origin)
}

export const handler = withErrorHandler(handleForgotPassword)
