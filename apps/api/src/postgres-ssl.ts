// Heroku Postgres requires TLS. Local development can continue using plain local PostgreSQL.
export const postgresSsl = () => process.env.NODE_ENV === 'production'
  ? { rejectUnauthorized: false }
  : undefined;
