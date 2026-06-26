// scripts/seed.js
// Generates 200,000 products fast using a single SQL INSERT with generate_series
// This avoids slow per-row inserts in a JS loop

require("dotenv").config();
const { pool } = require("../db");

const CATEGORIES = [
  "Electronics", "Clothing", "Books", "Home & Kitchen",
  "Sports", "Toys", "Beauty", "Automotive", "Garden", "Office"
];

async function seed() {
  console.log("Seeding 200,000 products...");
  const start = Date.now();

  // Drop and recreate to start fresh
  await pool.query("TRUNCATE products RESTART IDENTITY;");

  // Use PostgreSQL's generate_series to insert all rows in one shot.
  // Random values are generated inside SQL — no JS loop, no per-row round trips.
  // This is typically 50-100x faster than inserting row by row from JS.
  await pool.query(`
    INSERT INTO products (name, category, price, created_at, updated_at)
    SELECT
      'Product ' || i AS name,
      (ARRAY[
        'Electronics','Clothing','Books','Home & Kitchen',
        'Sports','Toys','Beauty','Automotive','Garden','Office'
      ])[1 + floor(random() * 10)::int] AS category,
      round((random() * 9900 + 100)::numeric, 2) AS price,
      -- Spread created_at randomly over the last 2 years
      NOW() - (random() * interval '730 days') AS created_at,
      NOW() - (random() * interval '30 days')  AS updated_at
    FROM generate_series(1, 200000) AS s(i);
  `);

  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  console.log(`Done! 200,000 products inserted in ${elapsed}s`);

  const { rows } = await pool.query("SELECT COUNT(*) FROM products;");
  console.log(`Total products in DB: ${rows[0].count}`);

  await pool.end();
}

seed().catch(err => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});