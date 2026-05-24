import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda'
import {
  CognitoIdentityProviderClient,
  ListUsersCommand,
  AdminGetUserCommand,
  AdminDeleteUserCommand,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider'
import { withErrorHandler } from '../shared/error-handler'
import { success, error } from '../shared/response-utils'

const client = new CognitoIdentityProviderClient({})

function isAdmin(event: APIGatewayProxyEvent): boolean {
  const groups = event.requestContext?.authorizer?.claims?.['cognito:groups']
  if (!groups) return false
  const groupList: string[] = Array.isArray(groups) ? groups : String(groups).split(',').map(g => g.trim())
  return groupList.some(g => g === 'admin' || g === 'Admins')
}

function getAttribute(attrs: { Name?: string; Value?: string }[] | undefined, name: string): string | undefined {
  return attrs?.find(a => a.Name === name)?.Value
}

async function listUsers(event: APIGatewayProxyEvent, origin: string | undefined): Promise<APIGatewayProxyResult> {
  const limit = parseInt(event.queryStringParameters?.limit || '25', 10)
  const paginationToken = event.queryStringParameters?.paginationToken

  const result = await client.send(new ListUsersCommand({
    UserPoolId: process.env.COGNITO_USER_POOL_ID!,
    Limit: Math.min(limit, 60),
    ...(paginationToken && { PaginationToken: paginationToken }),
  }))

  const users = (result.Users || []).map(user => ({
    user_id: getAttribute(user.Attributes, 'sub'),
    email: getAttribute(user.Attributes, 'email'),
    name: getAttribute(user.Attributes, 'name'),
    status: user.UserStatus,
    created_at: user.UserCreateDate?.toISOString(),
  }))

  return success({
    users,
    pagination_token: result.PaginationToken || null,
  }, origin)
}

async function getUser(userId: string, origin: string | undefined): Promise<APIGatewayProxyResult> {
  try {
    const result = await client.send(new AdminGetUserCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID!,
      Username: userId,
    }))

    return success({
      user_id: getAttribute(result.UserAttributes, 'sub'),
      email: getAttribute(result.UserAttributes, 'email'),
      name: getAttribute(result.UserAttributes, 'name'),
      email_verified: getAttribute(result.UserAttributes, 'email_verified') === 'true',
      status: result.UserStatus,
      created_at: result.UserCreateDate?.toISOString(),
    }, origin)
  } catch (err) {
    if (err instanceof UserNotFoundException) {
      return error(404, 'User not found', origin)
    }
    throw err
  }
}

async function deleteUser(userId: string, origin: string | undefined): Promise<APIGatewayProxyResult> {
  try {
    await client.send(new AdminDeleteUserCommand({
      UserPoolId: process.env.COGNITO_USER_POOL_ID!,
      Username: userId,
    }))

    return success({ message: 'User deleted' }, origin)
  } catch (err) {
    if (err instanceof UserNotFoundException) {
      return error(404, 'User not found', origin)
    }
    throw err
  }
}

async function handleUsersCrud(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const origin = event.headers?.origin || event.headers?.Origin

  if (!isAdmin(event)) {
    return error(403, 'Admin access required', origin)
  }

  const method = event.httpMethod
  const userId = event.pathParameters?.userId

  if (method === 'GET' && !userId) {
    return listUsers(event, origin)
  }
  if (method === 'GET' && userId) {
    return getUser(userId, origin)
  }
  if (method === 'DELETE' && userId) {
    return deleteUser(userId, origin)
  }

  return error(405, 'Method not allowed', origin)
}

export const handler = withErrorHandler(handleUsersCrud)
