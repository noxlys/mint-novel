'use strict';

// A configured PostgreSQL deployment must never silently open a new SQLite DB.
if (process.env.DATABASE_URL !== undefined) {
  if (!process.env.DATABASE_URL.trim()) throw new Error('DATABASE_URL is empty');
  require('./postgres-server');
} else {
  require('./sqlite-server');
}
