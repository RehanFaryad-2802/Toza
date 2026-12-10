# Tazo Server

Phase 1 provides only the server foundation. It does not include login, chats, or media.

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
