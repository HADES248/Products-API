# Product Browser API

A backend that lets someone browse ~200,000 products (newest first), filter by category, and paginate — **without ever seeing duplicates or missing items when new products are added while browsing**.

## Live Demo
- **Backend / UI:** _(add your Render URL here)_

---

## What I built and why

### The core problem: stable pagination under live writes

The naive approach is `LIMIT 20 OFFSET n`. But OFFSET is broken when data changes:
- User is on page 3 (OFFSET 40)
- Someone inserts 10 new products
- Page 3 now starts 10 rows earlier → they see 10 products twice

**The fix: cursor-based pagination.**

Instead of skipping rows by count, we anchor to a specific position in the data using `(created_at, id)` as a cursor. We use **both** columns because many products can share the same `created_at` value — the `id` breaks ties. The query becomes:

```sql
WHERE (created_at, id) < ($cursor_created_at, $cursor_id)
ORDER BY created_at DESC, id DESC
LIMIT 21  -- fetch 1 extra to know if there's a next page
```

New rows inserted above the cursor don't affect what's below it. The user gets a perfectly stable view.

### Database: PostgreSQL (Neon)

- Row-value comparisons `(created_at, id) < (...)` work natively
- Composite indexes make these fast even at 200k rows
- Free tier on Neon works fine for this scale

### Indexes

```sql
CREATE INDEX idx_products_created_id
  ON products (created_at DESC, id DESC);

CREATE INDEX idx_products_category_created_id
  ON products (category, created_at DESC, id DESC);
```

The second index covers filtered queries (`WHERE category = ?`) so they hit the index too, not a full scan.

### Seeding: fast bulk insert

The seed script uses a **single SQL statement** with `generate_series` and PostgreSQL's built-in random functions:

```sql
INSERT INTO products (name, category, price, created_at, updated_at)
SELECT 'Product ' || i, ..., random() * ...
FROM generate_series(1, 200000) AS s(i);
```

This inserts all 200,000 rows in one round trip — typically under 5 seconds. A JS loop with per-row inserts would take minutes.

---

## Setup

```bash
git clone <repo>
cd products-api
npm install

# Set up your DB (Neon/Supabase/local Postgres)
cp .env.example .env
# Edit .env and add your DATABASE_URL

# Create table and indexes, seed 200k products
npm run seed

# Start the server
npm start
```

---

## API

### `GET /products`

| Param | Description |
|-------|-------------|
| `limit` | Items per page (default 20, max 100) |
| `cursor` | Opaque token from previous response |
| `category` | Filter by category name |

**Response:**
```json
{
  "items": [...],
  "next_cursor": "base64string or null",
  "has_next_page": true,
  "count": 20
}
```

To paginate: pass `next_cursor` from response as `cursor` in next request.

### `GET /categories`
Returns all distinct category names.

### `GET /health`
Returns `{ "ok": true }`.

---

## What I'd improve with more time

1. **Total count** — a `COUNT(*)` is expensive on 200k rows with a filter. I'd use an estimated count from `pg_stat_user_tables` for display, or a separate counter table.
2. **Search** — full-text search on product name using `tsvector`.
3. **Cache** — Redis cache for the first page of each category (most-viewed, rarely changes).
4. **Rate limiting** — simple in-memory or Redis-backed limiter.
5. **Tests** — Jest integration tests that verify cursor stability when rows are inserted mid-browse.

---

## How I used AI

- Claude helped me write the boilerplate Express setup and the HTML/CSS for the UI quickly.
- The **cursor pagination logic** and **why row-value comparison is correct for tie-breaking** — I worked through that reasoning myself. AI initially suggested a simpler single-column cursor on `id` only, which would have broken ordering by `created_at`.
- The `generate_series` seeding approach: I knew bulk insert was the right direction; AI confirmed the exact PostgreSQL syntax.
- AI got the prev-button history stack wrong on the first pass (it was pushing/popping in the wrong order). I rewrote that section.

---

## Deployment

1. Push to GitHub
2. Create a Neon (or Supabase) Postgres database, copy the connection string
3. Deploy on Render as a Web Service, set `DATABASE_URL` env var
4. Run `npm run seed` once (can do via Render shell or a one-off script)