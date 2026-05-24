import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  AdminGetUserCommand,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'

const client = new CognitoIdentityProviderClient({})

function getAttribute(attrs: { Name?: string; Value?: string }[] | undefined, name: string): string | undefined {
  return attrs?.find(a => a.Name === name)?.Value
}

async function handleMe(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const sub = event.requestContext?.authorizer?.claims?.sub
  if (!sub) {
    return error(401, 'Unauthorized', origin)
  }

  const result = await client.send(new AdminGetUserCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID!,
    Username: sub,
  }))

  return success({
    user_id: sub,
    email: getAttribute(result.UserAttributes, 'email'),
    name: getAttribute(result.UserAttributes, 'name'),
    email_verified: getAttribute(result.UserAttributes, 'email_verified') === 'true',
    created_at: result.UserCreateDate?.toISOString(),
  }, origin)
}

export const handler = withErrorHandler(handleMe)
