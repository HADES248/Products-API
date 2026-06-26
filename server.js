// server.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { pool, initDb } = require("./db");

const path = require("path");
const app = express();
app.use(cors());
app.use(express.json());

// Serve the bonus UI
app.use(express.static(path.join(__dirname, "public")));

// ─── GET /products ────────────────────────────────────────────────────────────
//
// Query params:
//   limit    - items per page (default 20, max 100)
//   cursor   - opaque cursor from previous response (for next page)
//   category - optional filter
//
// Why cursor pagination instead of OFFSET?
//   OFFSET n skips n rows at query time. If 50 new products are inserted while
//   a user is on page 3, every subsequent OFFSET shifts — rows get skipped or
//   seen twice. A cursor anchors to a specific (created_at, id) position, so
//   new inserts above that point don't affect what comes below.
//
// Cursor format: base64( JSON({ created_at, id }) )
// Using both created_at AND id handles ties in created_at correctly.
// ─────────────────────────────────────────────────────────────────────────────
app.get("/products", async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const category = req.query.category || null;
    const cursorRaw = req.query.cursor || null;

    let cursorCreatedAt = null;
    let cursorId = null;

    if (cursorRaw) {
      try {
        const decoded = JSON.parse(Buffer.from(cursorRaw, "base64").toString());
        cursorCreatedAt = decoded.created_at;
        cursorId = decoded.id;
      } catch {
        return res.status(400).json({ error: "Invalid cursor" });
      }
    }

    // Build query dynamically based on whether we have a cursor and/or category.
    // The WHERE clause for cursor pagination uses a row-value comparison:
    //   (created_at, id) < (cursor_created_at, cursor_id)
    // This correctly handles the case where multiple products share the same
    // created_at — the id tiebreaker ensures no row is skipped or repeated.
    const params = [];
    const conditions = [];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }

    if (cursorCreatedAt && cursorId) {
      params.push(cursorCreatedAt, cursorId);
      // Row value comparison: everything strictly before the cursor position
      conditions.push(
        `(created_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`
      );
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

    // Fetch limit+1 rows so we can tell if there's a next page
    params.push(limit + 1);
    const query = `
      SELECT id, name, category, price, created_at, updated_at
      FROM products
      ${where}
      ORDER BY created_at DESC, id DESC
      LIMIT $${params.length}
    `;

    const { rows } = await pool.query(query, params);

    const hasNextPage = rows.length > limit;
    const items = hasNextPage ? rows.slice(0, limit) : rows;

    // Build cursor from the last item returned
    let nextCursor = null;
    if (hasNextPage && items.length > 0) {
      const last = items[items.length - 1];
      nextCursor = Buffer.from(
        JSON.stringify({ created_at: last.created_at, id: last.id })
      ).toString("base64");
    }

    res.json({
      items,
      next_cursor: nextCursor,
      has_next_page: hasNextPage,
      count: items.length,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ─── GET /categories ─────────────────────────────────────────────────────────
// Returns distinct categories for filter UI
// ─────────────────────────────────────────────────────────────────────────────
app.get("/categories", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT DISTINCT category FROM products ORDER BY category"
    );
    res.json(rows.map((r) => r.category));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ─── GET /health ─────────────────────────────────────────────────────────────
app.get("/health", (req, res) => res.json({ ok: true }));

// ─── Boot ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Failed to init DB:", err.message);
    process.exit(1);
  });