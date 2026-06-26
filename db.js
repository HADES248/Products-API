// db.js - PostgreSQL connection pool
const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("localhost")
    ? false
    : { rejectUnauthorized: false },
  max: 10,
});

// Create the products table and indexes if they don't exist
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id          BIGSERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      category    TEXT NOT NULL,
      price       NUMERIC(10,2) NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Composite index for cursor-based pagination (newest first, by category too)
    -- This index covers ORDER BY created_at DESC, id DESC and WHERE category = ?
    CREATE INDEX IF NOT EXISTS idx_products_created_id
      ON products (created_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_products_category_created_id
      ON products (category, created_at DESC, id DESC);
  `);
}

module.exports = { pool, initDb };