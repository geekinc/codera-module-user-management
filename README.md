# Codera Module: User Management

Add user signup, login, and management APIs for your custom portal.

## Quick Start

1. Create a new module from this template in the Codera dashboard
2. Clone your new repository
3. Install dependencies: `npm install`
4. Build: `npm run build`
5. Push changes to trigger a build on Codera

## Project Structure

```
src/
  handlers/     — Lambda handler source files
  shared/       — shared utilities (response helpers, error handling)
codera-module.yaml  — module manifest
openapi.yaml        — OpenAPI 3.0 specification
```

## Endpoints

- `POST /auth/signup` — Register a new user
- `POST /auth/login` — Authenticate a user (on an invited user's first sign-in, returns a `NEW_PASSWORD_REQUIRED` challenge instead of tokens)
- `POST /auth/complete-new-password` — Set a new password on first sign-in and get tokens
- `POST /auth/refresh` — Refresh access token
- `POST /auth/forgot-password` — Initiate password reset
- `POST /auth/confirm-forgot-password` — Confirm password reset
- `GET /auth/me` — Get current user profile
- `POST /auth/change-password` — Change password
- `GET /users` — List users (admin)
- `GET /users/{userId}` — Get user details
- `DELETE /users/{userId}` — Delete user

## Configuration

- `allow_self_registration` (boolean) — Allow users to sign up without an admin invitation.
  This only works when the user pool itself allows self sign-up (see [The user pool](#the-user-pool)).
  If the pool is admin-only, `POST /auth/signup` without an admin token fails even with this set to `true`.
- `require_email_verification` (boolean) — Require users to verify their email address

## Calling the authenticated endpoints

Endpoints with `auth: cognito` (`/auth/me`, `/auth/change-password`, `/users`, `/users/{userId}`) sit
behind the API's Cognito authorizer, which accepts only the **ID token**:

```
Authorization: Bearer <id_token>
```

An access token in `Authorization` gets 401 from API Gateway. `POST /auth/change-password` also needs
the **access token**, because Cognito's ChangePassword only accepts that one: send it in the body,
`{ "previous_password": "...", "proposed_password": "...", "access_token": "<access_token>" }`, from the
same sign-in as the ID token. `POST /auth/signup` with self-registration off has no authorizer; there the
admin's **access token** goes in `Authorization`.

## The user pool

The module does not own a user pool. `codera-module.yaml` declares one:

```yaml
resources:
  - name: users
    type: cognito_user_pool
    config:
      self_registration: true
```

This means "use the project's user pool, and create it with this config if there is none".
On each build the platform picks the pool in this order:

1. The project's user pool (Resources tab), if the project has one.
2. Otherwise the workflow portal's user pool, if the project has a deployed workflow portal.
3. Otherwise the platform creates the project's user pool on the module's first build,
   with self sign-up on (`self_registration: true`).

An existing pool is never changed: if the project's pool was created with self sign-up off,
it stays off, and `POST /auth/signup` is admin-only until you turn self-registration on in the
project's Resources tab.

Because the pool belongs to the project, **removing the module keeps the pool and all its users.**

Declaring the pool also grants the module's functions the Cognito admin calls they need on that
pool only (`AdminGetUser`, `AdminCreateUser`, `AdminDeleteUser`, `AdminListGroupsForUser`, `ListUsers`).
Only `self_registration` and `password_policy` may be set under `config`; everything else about the
pool (identity providers, domain, callback URLs) is set on the project's Resources tab.

## Admins and the first sign-in

The admin endpoints (`GET /users`, `GET /users/{userId}`, `DELETE /users/{userId}`, and
`POST /auth/signup` when self-registration is off) require the caller to be in the Cognito
group `admin` (or `Admins`).

- **Pool created by the platform (step 3 above):** the pool gets an `admin` group, and the
  module's creator is invited into it. The invitation e-mail contains a username and a
  temporary password, and usually no sign-in link.
- **Existing pool (steps 1 and 2):** nothing is added. Create the `admin` group and add users
  to it yourself, for example in the AWS Cognito console.

To sign in with the invitation's temporary password, call the module's API directly:

1. `POST /auth/login` with `{ "email": "<your e-mail>", "password": "<temporary password>" }`.
   The response is HTTP 200 with a challenge instead of tokens:

   ```json
   { "challenge": "NEW_PASSWORD_REQUIRED", "session": "AYABeC1...", "email": "you@example.com" }
   ```

2. `POST /auth/complete-new-password` with
   `{ "email": "<email from step 1>", "session": "<session from step 1>", "new_password": "<new password>" }`.
   The response has the same tokens as a normal login (`access_token`, `id_token`, `refresh_token`, `expires_in`).

The session lasts a few minutes; if step 2 answers 401, repeat step 1. The temporary password itself
also expires (after 7 days by default); after that, an administrator has to send a new one (for example
from the AWS Cognito console).
After step 2, sign in normally with `POST /auth/login`. A client app should do the same: when the
login response has a `challenge` field, ask the user for a new password and call
`POST /auth/complete-new-password`.
