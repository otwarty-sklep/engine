/**
 * otwarty-sklep/engine — Cloudflare Worker z UCP
 *
 * Endpointy:
 *   GET  /.well-known/ucp          → manifest (co ten sklep umie)
 *   GET  /discovery/search          → szukaj produktów
 *   GET  /discovery/products/:id    → szczegóły produktu
 *   POST /checkout-sessions         → utwórz sesję checkout
 *   PATCH /checkout-sessions/:id    → aktualizuj (buyer, shipping)
 *   POST /checkout-sessions/:id/complete → finalizuj zamówienie
 *   GET  /orders/:id               → status zamówienia
 */

const UCP_VERSION = "2026-01-11";

// --- Router ---

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // CORS
    if (method === "OPTIONS") return corsResponse();

    try {
      // Manifest
      if (path === "/.well-known/ucp") {
        return json(manifest(url.origin));
      }

      // Discovery
      if (path === "/discovery/search" && method === "GET") {
        return json(await discoverySearch(url, env));
      }
      if (path.startsWith("/discovery/products/") && method === "GET") {
        const id = path.split("/").pop();
        return json(await discoveryProduct(id, env));
      }

      // Checkout
      if (path === "/checkout-sessions" && method === "POST") {
        const body = await request.json();
        return json(await checkoutCreate(body, env), 201);
      }
      if (path.match(/^\/checkout-sessions\/[^/]+$/) && method === "PATCH") {
        const id = path.split("/").pop();
        const body = await request.json();
        return json(await checkoutUpdate(id, body, env));
      }
      if (path.match(/^\/checkout-sessions\/[^/]+\/complete$/) && method === "POST") {
        const id = path.split("/")[2];
        const body = await request.json();
        return json(await checkoutComplete(id, body, env));
      }

      // Orders
      if (path.startsWith("/orders/") && method === "GET") {
        const id = path.split("/").pop();
        return json(await orderGet(id, env));
      }

      return json({ error: "Not found" }, 404);
    } catch (err) {
      return json({ error: err.message }, 500);
    }
  },
};

// --- UCP Manifest ---

function manifest(origin) {
  return {
    ucp: {
      version: UCP_VERSION,
    },
    merchant: {
      name: "Otwarty Sklep Demo",
      url: origin,
    },
    capabilities: [
      {
        name: "dev.ucp.shopping.discovery",
        version: UCP_VERSION,
        endpoints: {
          search: `${origin}/discovery/search`,
          product: `${origin}/discovery/products/{id}`,
        },
      },
      {
        name: "dev.ucp.shopping.checkout",
        version: UCP_VERSION,
        endpoints: {
          create: `${origin}/checkout-sessions`,
          update: `${origin}/checkout-sessions/{id}`,
          complete: `${origin}/checkout-sessions/{id}/complete`,
        },
      },
      {
        name: "dev.ucp.shopping.order",
        version: UCP_VERSION,
        endpoints: {
          get: `${origin}/orders/{id}`,
        },
      },
    ],
  };
}

// --- Discovery ---

async function discoverySearch(url, env) {
  const query = url.searchParams.get("q") || "";
  const limit = parseInt(url.searchParams.get("limit") || "20");

  let results;
  if (query) {
    results = await env.DB.prepare(
      "SELECT id, title, price, currency, image_url, stock FROM products WHERE active = 1 AND title LIKE ? LIMIT ?"
    )
      .bind(`%${query}%`, limit)
      .all();
  } else {
    results = await env.DB.prepare(
      "SELECT id, title, price, currency, image_url, stock FROM products WHERE active = 1 LIMIT ?"
    )
      .bind(limit)
      .all();
  }

  return {
    items: results.results.map((p) => ({
      id: p.id,
      title: p.title,
      price: { amount: p.price, currency: p.currency },
      image_url: p.image_url,
      in_stock: p.stock > 0,
    })),
  };
}

async function discoveryProduct(id, env) {
  const product = await env.DB.prepare(
    "SELECT * FROM products WHERE id = ? AND active = 1"
  )
    .bind(id)
    .first();

  if (!product) return { error: "Product not found" };

  return {
    id: product.id,
    title: product.title,
    description: product.description,
    price: { amount: product.price, currency: product.currency },
    image_url: product.image_url,
    in_stock: product.stock > 0,
    stock: product.stock,
  };
}

// --- Checkout ---

async function checkoutCreate(body, env) {
  const sessionId = crypto.randomUUID();
  const lineItems = body.line_items || [];

  // Pobierz produkty i policz total
  const items = [];
  let total = 0;

  for (const li of lineItems) {
    const product = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ? AND active = 1"
    )
      .bind(li.item?.id || li.id)
      .first();

    if (!product) continue;
    if (product.stock < (li.quantity || 1)) continue;

    const qty = li.quantity || 1;
    const itemTotal = product.price * qty;
    total += itemTotal;

    items.push({
      id: product.id,
      title: product.title,
      quantity: qty,
      price: { amount: product.price, currency: product.currency },
      totals: { amount: itemTotal, currency: product.currency },
    });
  }

  await env.DB.prepare(
    "INSERT INTO checkout_sessions (id, items, status) VALUES (?, ?, 'open')"
  )
    .bind(sessionId, JSON.stringify(items))
    .run();

  return {
    ucp: { version: UCP_VERSION },
    id: sessionId,
    status: "open",
    line_items: items,
    totals: { amount: total, currency: "PLN" },
  };
}

async function checkoutUpdate(id, body, env) {
  const session = await env.DB.prepare(
    "SELECT * FROM checkout_sessions WHERE id = ?"
  )
    .bind(id)
    .first();

  if (!session) return { error: "Session not found" };

  const buyer = body.buyer || null;
  const shipping = body.shipping || null;

  await env.DB.prepare(
    "UPDATE checkout_sessions SET buyer = ?, shipping = ? WHERE id = ?"
  )
    .bind(buyer ? JSON.stringify(buyer) : null, shipping ? JSON.stringify(shipping) : null, id)
    .run();

  const items = JSON.parse(session.items);
  let total = items.reduce((sum, i) => sum + i.totals.amount, 0);

  // Shipping cost
  const shippingCost = shipping ? 1500 : 0; // 15 PLN flat
  total += shippingCost;

  return {
    ucp: { version: UCP_VERSION },
    id,
    status: "open",
    line_items: items,
    buyer: buyer,
    fulfillment: {
      methods: [
        {
          id: "inpost_paczkomat",
          title: "InPost Paczkomat",
          totals: { amount: 1500, currency: "PLN" },
          estimate: "1-2 dni robocze",
        },
      ],
    },
    totals: { amount: total, currency: "PLN" },
  };
}

async function checkoutComplete(id, body, env) {
  const session = await env.DB.prepare(
    "SELECT * FROM checkout_sessions WHERE id = ?"
  )
    .bind(id)
    .first();

  if (!session) return { error: "Session not found" };
  if (session.status === "completed") return { error: "Already completed" };

  const items = JSON.parse(session.items);
  const total = items.reduce((sum, i) => sum + i.totals.amount, 0) + 1500;
  const paymentToken = body.payment?.token || body.token || null;

  // TODO: Weryfikacja płatności przez Stripe/Przelewy24

  const orderId = `ord_${crypto.randomUUID().slice(0, 8)}`;

  // Utwórz zamówienie
  await env.DB.prepare(
    "INSERT INTO orders (id, checkout_id, items, buyer, shipping, total, payment_token) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      orderId,
      id,
      session.items,
      session.buyer,
      session.shipping,
      total,
      paymentToken
    )
    .run();

  // Zamknij sesję
  await env.DB.prepare(
    "UPDATE checkout_sessions SET status = 'completed', completed_at = datetime('now') WHERE id = ?"
  )
    .bind(id)
    .run();

  // Zmniejsz stany
  for (const item of items) {
    await env.DB.prepare(
      "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?"
    )
      .bind(item.quantity, item.id, item.quantity)
      .run();
  }

  return {
    ucp: { version: UCP_VERSION },
    id: orderId,
    checkout_id: id,
    status: "processing",
    line_items: items.map((i) => ({
      ...i,
      status: "processing",
    })),
    totals: { amount: total, currency: "PLN" },
    permalink_url: `https://example.com/orders/${orderId}`,
  };
}

// --- Orders ---

async function orderGet(id, env) {
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?")
    .bind(id)
    .first();

  if (!order) return { error: "Order not found" };

  return {
    ucp: { version: UCP_VERSION },
    id: order.id,
    checkout_id: order.checkout_id,
    status: order.status,
    line_items: JSON.parse(order.items),
    totals: { amount: order.total, currency: "PLN" },
    created_at: order.created_at,
  };
}

// --- Helpers ---

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function corsResponse() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
