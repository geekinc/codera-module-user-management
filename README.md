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
- `POST /auth/login` — Authenticate a user
- `POST /auth/refresh` — Refresh access token
- `POST /auth/forgot-password` — Initiate password reset
- `POST /auth/confirm-forgot-password` — Confirm password reset
- `GET /auth/me` — Get current user profile
- `POST /auth/change-password` — Change password
- `GET /users` — List users (admin)
- `GET /users/{userId}` — Get user details
- `DELETE /users/{userId}` — Delete user

## Configuration

- `allow_self_registration` (boolean) — Allow users to sign up without an admin invitation
- `require_email_verification` (boolean) — Require users to verify their email address
