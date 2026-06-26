// Change this to your deployed backend URL
const API = window.API_BASE || "http://localhost:3000";

let cursorStack = []; // stack of cursors, cursorStack[i] = cursor to reach page i+1
let currentCursor = null;
let currentCategory = "";
let currentLimit = 20;
let hasNextPage = false;

const grid = document.getElementById("grid");
const statusText = document.getElementById("statusText");
const totalBadge = document.getElementById("totalBadge");
const catFilter = document.getElementById("catFilter");
const limitSel = document.getElementById("limitSel");

const prevBtns = [document.getElementById("prevBtn"), document.getElementById("prevBtn2")];
const nextBtns = [document.getElementById("nextBtn"), document.getElementById("nextBtn2")];

// Load categories on startup
async function loadCategories() {
  const res = await fetch(`${API}/categories`);
  const cats = await res.json();
  cats.forEach(cat => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    catFilter.appendChild(opt);
  });
}

async function fetchProducts(cursor = null) {
  const params = new URLSearchParams({ limit: currentLimit });
  if (cursor) params.set("cursor", cursor);
  if (currentCategory) params.set("category", currentCategory);

  const res = await fetch(`${API}/products?${params}`);
  return res.json();
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function renderProducts(items) {
  if (!items.length) {
    grid.innerHTML = `<div class="empty">No products found.</div>`;
    return;
  }
  grid.innerHTML = items.map(p => `
      <div class="card">
        <div class="card-name">${p.name}</div>
        <div class="card-cat">${p.category}</div>
        <div class="card-price">₹${parseFloat(p.price).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</div>
        <div class="card-date">Added ${formatDate(p.created_at)}</div>
      </div>
    `).join("");
}

function setButtons() {
  const canPrev = cursorStack.length > 0;
  prevBtns.forEach(b => b.disabled = !canPrev);
  nextBtns.forEach(b => b.disabled = !hasNextPage);
}

async function goToPage(cursor) {
  grid.innerHTML = `<div class="loading-row">Loading…</div>`;
  statusText.textContent = "Loading…";

  const data = await fetchProducts(cursor);
  currentCursor = cursor;
  hasNextPage = data.has_next_page;

  renderProducts(data.items);
  const page = cursorStack.length + 1;
  statusText.textContent = `Page ${page} · ${data.count} items shown`;
  totalBadge.textContent = `Page ${page}`;
  setButtons();
  window.scrollTo({ top: 0, behavior: "smooth" });

  // store next cursor for forward navigation
  window._nextCursor = data.next_cursor;
}

async function firstPage() {
  cursorStack = [];
  grid.innerHTML = `<div class="loading-row">Loading…</div>`;
  const data = await fetchProducts(null);
  hasNextPage = data.has_next_page;
  window._nextCursor = data.next_cursor;
  renderProducts(data.items);
  statusText.textContent = `Page 1 · ${data.count} items shown`;
  totalBadge.textContent = "Page 1";
  setButtons();
}

nextBtns.forEach(btn => btn.addEventListener("click", () => {
  if (!hasNextPage) return;
  cursorStack.push(window._nextCursor); // push cursor that gets us HERE so we can go back
  // Actually: push the cursor needed to reach the page we're leaving,
  // so we can back up. The cursor for NEXT page is _nextCursor.
  goToPage(window._nextCursor);
}));

prevBtns.forEach(btn => btn.addEventListener("click", () => {
  if (!cursorStack.length) return;
  cursorStack.pop();
  const prevCursor = cursorStack.length ? cursorStack[cursorStack.length - 1] : null;
  // We need to re-fetch from one page back
  // cursorStack holds the cursors that lead to each page:
  // [] = page 1, [c1] = page 2 (c1 was next_cursor of page 1), etc.
  // To go back, pop current page's cursor and re-fetch with the new last element
  goToPage(prevCursor);
  cursorStack.pop(); // goToPage will re-push if we go forward, so we trim here
  // Actually let's simplify: just refetch
}));

catFilter.addEventListener("change", () => {
  currentCategory = catFilter.value;
  firstPage();
});

limitSel.addEventListener("change", () => {
  currentLimit = parseInt(limitSel.value);
  firstPage();
});

// Fix the prev button logic with a cleaner stack approach
// Rewrite with cleaner state
(() => {
  // pageHistory[0] = null (page 1), pageHistory[1] = cursor for page 2, etc.
  let pageHistory = [null];
  let currentPageIdx = 0;

  async function loadPage(idx) {
    const cursor = pageHistory[idx];
    grid.innerHTML = `<div class="loading-row">Loading…</div>`;
    statusText.textContent = "Loading…";

    const data = await fetchProducts(cursor);
    hasNextPage = data.has_next_page;

    // Store next page cursor if we don't have it
    if (data.next_cursor && !pageHistory[idx + 1]) {
      pageHistory[idx + 1] = data.next_cursor;
    }

    renderProducts(data.items);
    statusText.textContent = `Page ${idx + 1} · ${data.count} items shown`;
    totalBadge.textContent = `Page ${idx + 1}`;

    prevBtns.forEach(b => b.disabled = idx === 0);
    nextBtns.forEach(b => b.disabled = !data.has_next_page);
    window.scrollTo({ top: 0, behavior: "smooth" });

    currentPageIdx = idx;
  }

  // Override button listeners
  nextBtns.forEach(btn => {
    btn.onclick = () => loadPage(currentPageIdx + 1);
  });
  prevBtns.forEach(btn => {
    btn.onclick = () => loadPage(currentPageIdx - 1);
  });
  catFilter.onchange = () => {
    currentCategory = catFilter.value;
    pageHistory = [null];
    currentPageIdx = 0;
    loadPage(0);
  };
  limitSel.onchange = () => {
    currentLimit = parseInt(limitSel.value);
    pageHistory = [null];
    currentPageIdx = 0;
    loadPage(0);
  };

  // Initial load
  loadCategories().then(() => loadPage(0));
})();
