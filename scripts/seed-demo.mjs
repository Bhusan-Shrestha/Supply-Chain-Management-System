#!/usr/bin/env node
/**
 * Seed one realistic demo flow through the public API:
 *   finished product -> BOM -> production run -> order -> approval
 *
 * Run it against a running stack:   node scripts/seed-demo.mjs
 * It is safe to run more than once:
 *   - products are looked up by SKU before they are created
 *   - the BOM is only created when the finished product has none
 *   - the production run is only created once per BOM
 *   - the order carries a fixed idempotency key, so the API returns the same order
 *
 * Everything goes through HTTP on purpose: the seed data obeys the same validation,
 * permissions and trade rules a person would hit in the UI.
 */

const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3000';
const API = `${BASE}/api/v1`;

const ACCOUNTS = {
  manufacturer: { email: 'manufacturer@scms.test', password: 'Demo-Pass-123!' },
  wholesaler: { email: 'wholesaler@scms.test', password: 'Demo-Pass-123!' },
};

const RAW = {
  sku: 'WHEAT',
  name: 'Wheat',
  unit: 'piece',
  price: '100.00',
  itemType: 'material',
  manufacturingDate: null,
  expiryDate: null,
  vatApplicable: true,
  moq: 1,
  active: true,
};

const FINISHED = {
  sku: 'FLOUR-1KG',
  name: 'Himalayan Wheat Flour 1kg',
  unit: 'piece',
  price: '180.00',
  itemType: 'food',
  manufacturingDate: '2026-12-01',
  expiryDate: '2027-06-30',
  vatApplicable: true,
  moq: 1,
  active: true,
};

const ORDER_IDEMPOTENCY_KEY = 'demo-order-flour-0001';

/** A tiny HTTP client that remembers cookies and the CSRF token per session. */
class Session {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
    this.csrf = null;
  }

  async request(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookies.size > 0) {
      headers.Cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (method !== 'GET' && this.csrf) headers['x-csrf-token'] = this.csrf;

    const response = await fetch(API + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      this.cookies.set(name, value);
      if (name === 'csrf_token') this.csrf = value;
    }

    const text = await response.text();
    const payload = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(
        `${this.label} ${method} ${path} -> ${response.status} ${JSON.stringify(payload)}`,
      );
    }
    return payload;
  }

  async login() {
    // /auth/login is exempt from the CSRF check and its response also sets the csrf_token
    // cookie, so one call is enough to start an authenticated session.
    const session = await this.request('POST', '/auth/login', ACCOUNTS[this.label]);
    this.user = session.user;
    this.token = session.accessToken;
    return session;
  }

  async authRequest(method, path, body) {
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.token}`,
      'x-csrf-token': this.csrf,
      Cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(API + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const payload = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(
        `${this.label} ${method} ${path} -> ${response.status} ${JSON.stringify(payload)}`,
      );
    }
    return payload;
  }
}

function log(step, message) {
  console.log(`${step.padEnd(4)} ${message}`);
}

async function main() {
  const manufacturer = new Session('manufacturer');
  const wholesaler = new Session('wholesaler');

  await manufacturer.login();
  await wholesaler.login();
  log('ok', `signed in as ${manufacturer.user.email} and ${wholesaler.user.email}`);

  const sellerOrgId = manufacturer.user.organization.id;
  const buyerOrgId = wholesaler.user.organization.id;

  // 1. Products: one finished good and the raw material it is built from.
  const catalog = await manufacturer.authRequest('GET', '/products?limit=100');
  const bySku = new Map(catalog.data.map((product) => [product.sku, product]));

  // Ensure raw material exists
  let raw = bySku.get(RAW.sku);
  if (raw) {
    log('skip', `raw product ${RAW.sku} already exists (${raw.id})`);
  } else {
    raw = await manufacturer.authRequest('POST', '/products', RAW);
    log('new', `raw product ${raw.sku} "${raw.name}" (${raw.id})`);
  }

  // Add initial stock for the raw material (10 units) so production can consume it.
  const balances = await manufacturer.authRequest('GET', '/stock/balances');
  const rawBalance = balances.find((b) => b.productId === raw.id);
  if (rawBalance && rawBalance.available >= 10) {
    log('skip', `raw ${RAW.sku} already has ${rawBalance.available} available`);
  } else {
    // Create a batch and an IN movement for the raw material.
    const batch = await manufacturer.authRequest('POST', '/batches', {
      productId: raw.id,
      batchNumber: 'WHEAT-DEMO-001',
      manufacturingDate: '2026-01-01',
      expiryDate: '2028-01-01',
      initialQuantity: 10,
    });
    await manufacturer.authRequest('POST', '/stock/movements', {
      productId: raw.id,
      batchId: batch.id,
      type: 'IN',
      quantity: 10,
      reference: 'DEMO-SEED',
      reason: 'Demo seed stock for WHEAT',
    });
    log('new', `stock IN 10 ${RAW.sku} (batch ${batch.batchNumber})`);
  }

  let finished = bySku.get(FINISHED.sku);
  if (finished) {
    log('skip', `product ${FINISHED.sku} already exists (${finished.id})`);
  } else {
    finished = await manufacturer.authRequest('POST', '/products', FINISHED);
    log('new', `product ${finished.sku} "${finished.name}" (${finished.id})`);
  }

  // 2. BOM for the finished product.
  const boms = await manufacturer.authRequest('GET', '/boms');
  let bom = boms.data.find((row) => row.finishedProductId === finished.id);
  if (bom) {
    log('skip', `BOM ${bom.version} already exists (${bom.id})`);
  } else {
    bom = await manufacturer.authRequest('POST', '/boms', {
      finishedProductId: finished.id,
      version: 'v1',
      lines: [{ componentProductId: raw.id, quantity: 1 }],
    });
    log('new', `BOM ${bom.version} for ${finished.sku} (${bom.id})`);
  }

  // 3. Production run: consumes component stock, creates an output batch.
  const runs = await manufacturer.authRequest('GET', '/production');
  const existingRun = runs.data.find((run) => run.bomId === bom.id);
  if (existingRun) {
    log('skip', `production run already exists (${existingRun.id})`);
  } else {
    const run = await manufacturer.authRequest('POST', '/production', {
      bomId: bom.id,
      outputQuantity: 2,
      wastage: 0,
    });
    log('new', `production run ${run.id} produced 2 ${finished.sku}`);
  }

  // 4. A price tier makes the price-tiers screen show a product name too.
  const tiers = await manufacturer.authRequest('GET', '/price-tiers');
  if (tiers.some((tier) => tier.productId === finished.id)) {
    log('skip', 'price tier already exists');
  } else {
    await manufacturer.authRequest('POST', '/price-tiers', {
      productId: finished.id,
      minQuantity: 10,
      unitPrice: '165.00',
      active: true,
    });
    log('new', `price tier 10+ @ NPR 165.00 for ${finished.sku}`);
  }

  // 5. Order: the wholesaler buys from the manufacturer. The quantity matches what the
  // demo production run above puts on the shelf, because orders reserve stock up front.
  const order = await wholesaler.authRequest('POST', '/orders', {
    sellerOrganizationId: sellerOrgId,
    buyerOrganizationId: buyerOrgId,
    lines: [{ productId: finished.id, quantity: 2 }],
    idempotencyKey: ORDER_IDEMPOTENCY_KEY,
  });
  log('ok', `order ${order.orderNumber} (${order.id}) status ${order.status}`);

  // 6. Approve it, so the demo shows an active order instead of an empty dashboard.
  const detail = await wholesaler.authRequest('GET', `/orders/${order.id}`);
  if (detail.status === 'Pending') {
    await manufacturer.authRequest('POST', `/orders/${order.id}/approve`);
    log('new', `order ${order.orderNumber} approved by the manufacturer`);
  } else {
    log('skip', `order ${order.orderNumber} is already ${detail.status}`);
  }

  log('done', 'demo flow is ready: /products, /inventory, /boms, /production, /batches, /orders, /price-tiers');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});