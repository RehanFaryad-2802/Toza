# Tazo Server

The server provides authentication, profiles, contacts, conversations, messages,
read state, Socket.IO presence and typing events, notification-token registration,
media presigning, and account export endpoints.

## Requirements

- Node.js 20 or newer
- A local PostgreSQL database

## Setup

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to a PostgreSQL database you own.
3. Run `npm install`.
4. Run `npm run migrate up`.
5. Run `npm start`.

The health endpoint is `GET http://localhost:3000/health`.

## Commands

- `npm start` starts the Express and Socket.IO server.
- `npm run migrate up` applies migrations.
- `npm run migrate down` rolls back one migration.
- `npm test` runs the Node test suite.

## Dependencies

- `dotenv` loads environment values from `.env`.
- `express` provides the HTTP server and routes.
- `pg` connects to PostgreSQL and runs parameterized SQL.
- `node-pg-migrate` manages PostgreSQL migrations.
- `socket.io` provides the real-time server foundation.
- `supertest` tests HTTP responses without opening a network port.

## Safety

The server never logs environment values or secrets. Request logs contain only time, level,
request ID, route, status, and duration. Database values are accessed only through
parameterized queries.

## API overview

- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`
- `GET /auth/me`, `GET/PATCH /users/me`, `GET /users/search?q=...`
- `GET/POST /conversations`, `POST /conversations/:id/members`
- `GET/POST /conversations/:id/messages`, `PATCH/DELETE /messages/:id`
- `POST /conversations/:id/read`
- `PUT/DELETE /notifications/push-token`
- `POST /media/presign`
- `GET /backup/export`, `POST /backup/drive`
- `GET/POST /contacts`, `DELETE /contacts/:id`
- `POST/DELETE /blocks`

Send bearer session tokens as `Authorization: Bearer <token>`.

Optional providers are adapters. Firebase, R2, and Google Drive calls return
`503 PROVIDER_NOT_CONFIGURED` until their environment variables are supplied.
No provider credentials or secrets are stored in source control.

Socket.IO connections require `{ auth: { token } }` or `?token=<token>`.
The `typing`, `message.created`, `conversation.join`, and `conversation.leave`
events are available after joining an authorized conversation.
