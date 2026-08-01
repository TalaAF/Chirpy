# Chirpy

A minimal Twitter-like REST API built with Express, TypeScript, and PostgreSQL (via Drizzle ORM). Users can sign up, log in, and post short "chirps." Auth is handled with hashed passwords, short-lived JWT access tokens, and long-lived refresh tokens, and there's a webhook endpoint for upgrading users to a paid "Chirpy Red" tier.

## Why

It's a compact, complete reference for wiring up a real authentication flow (argon2 password hashing, JWT access tokens, opaque refresh tokens with revocation, API-key-gated webhooks) on top of a typed Express + Drizzle stack, without any framework magic hiding how the pieces fit together.

## Install & Run

**Requirements:** Node.js, a running PostgreSQL instance.

1. Install dependencies:
   ```
   npm install
   ```

2. Create a `.env` file in the project root:
   ```
   DB_URL="postgres://user:password@localhost:5432/chirpy?sslmode=disable"
   PLATFORM="dev"
   JWT_SECRET="<random secret, e.g. `openssl rand -base64 64`>"
   POLKA_KEY="<your webhook API key>"
   ```

3. Apply the database migrations (see `src/db/migrations/`) to your Postgres instance.

4. Build and start the server:
   ```
   npm run dev
   ```
   The API listens on `http://localhost:8080`.

## Tests

```
npm test
```
