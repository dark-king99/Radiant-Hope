#!/bin/sh
# Container start: bring the database schema up to date, create any missing seed data,
# then hand the process over to the web server.
#
# Running migrations here (rather than only in a platform "pre-deploy" step) means the
# app can never start against an empty or out-of-date database, whatever the host does.
# `prisma migrate deploy` applies only pending migrations, takes a lock so concurrent
# starts are safe, and is a no-op when the schema is current. The seed only creates
# what is missing and never changes the seller's edits.
set -eu

prisma=./node_modules/.bin/prisma
attempt=1
until "$prisma" migrate deploy; do
  if [ "$attempt" -ge 10 ]; then
    echo "[release] database migrations failed after $attempt attempts — not starting the server." >&2
    exit 1
  fi
  echo "[release] migrations could not run yet (attempt $attempt/10); retrying in 3s…" >&2
  attempt=$((attempt + 1))
  sleep 3
done

node dist-server/prisma/seed.js

# exec: the server becomes PID 1 and receives Railway's SIGTERM for a graceful shutdown.
exec node dist-server/server/index.js
