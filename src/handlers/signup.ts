import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  SignUpCommand,
  AdminCreateUserCommand,
  GetUserCommand,
  AdminListGroupsForUserCommand,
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

async function verifyAdminAccess(event: APIGatewayProxyEvent): Promise<boolean> {
  const authHeader = event.headers?.Authorization || event.headers?.authorization
  const accessToken = authHeader?.replace(/^Bearer\s+/i, '').trim()
  if (!accessToken) return false

  try {
    const userResult = await client.send(new GetUserCommand({ AccessToken: accessToken }))
    const groupsResult = await client.send(new AdminListGroupsForUserCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID!,
      Username: userResult.Username!,
    }))
    return (groupsResult.Groups || []).some(g => g.GroupName === 'admin' || g.GroupName === 'Admins')
  } catch {
    return false
  }
}

async function handleSignup(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin
  const body = parseBody(event)
  if (!body) return error(400, 'Request body is required', origin)

  const { email, password, name } = body as { email?: string; password?: string; name?: string }
  if (!email || !password) {
    return error(400, 'Email and password are required', origin)
  }

  const allowSelfRegistration = process.env.ALLOW_SELF_REGISTRATION === 'true'

  if (allowSelfRegistration) {
    const userAttributes = [{ Name: 'email', Value: email }]
    if (name) userAttributes.push({ Name: 'name', Value: name })

    const result = await client.send(new SignUpCommand({
      ClientId: process.env.COGNITO_CLIENT_ID!,
      Username: email,
      Password: password,
      UserAttributes: userAttributes,
    }))

    return success({ message: 'User created', user_sub: result.UserSub }, origin)
  }

  const isAdmin = await verifyAdminAccess(event)
  if (!isAdmin) {
    return error(403, 'Only administrators can create users', origin)
  }

  const userAttributes = [
    { Name: 'email', Value: email },
    { Name: 'email_verified', Value: 'true' },
  ]
  if (name) userAttributes.push({ Name: 'name', Value: name })

  const result = await client.send(new AdminCreateUserCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID!,
    Username: email,
    UserAttributes: userAttributes,
    DesiredDeliveryMediums: ['EMAIL'],
  }))

  const userSub = result.User?.Attributes?.find(a => a.Name === 'sub')?.Value
  return success({ message: 'User created', user_sub: userSub }, origin)
}

export const handler = withErrorHandler(handleSignup)
