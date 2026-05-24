import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  CodeMismatchException,
  ExpiredCodeException,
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

async function handleConfirmForgotPassword(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { email, code, new_password } = body as { email?: string; code?: string; new_password?: string }
  if (!email || !code || !new_password) {
    return error(400, 'Email, code, and new_password are required', origin)
  }

  try {
    await client.send(new ConfirmForgotPasswordCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      Username: email,
      ConfirmationCode: code,
      Password: new_password,
    }))

    return success({ message: 'Password reset successful' }, origin)
  } catch (err) {
    if (err instanceof CodeMismatchException) {
      return error(400, 'Invalid verification code', origin)
    }
    if (err instanceof ExpiredCodeException) {
      return error(400, 'Verification code has expired', origin)
    }
    throw err
  }
}

export const handler = withErrorHandler(handleConfirmForgotPassword)
