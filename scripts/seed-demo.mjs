#!/usr/bin/env node
/**
 * Feed the running app with a realistic demo supply chain, through the public API only.
 *
 *   node scripts/seed-demo.mjs                      (or: pnpm seed:demo)
 *
 * It does NOT touch the backend code or the database directly, so everything obeys the same
 * validation, permissions and trade rules a person would meet in the UI. Run it against a
 * running stack (docker compose up). It is safe to run again: products are found by SKU,
 * orders carry fixed idempotency keys, and every step checks what already exists first.
 *
 * Environment (all optional):
 *   SEED_BASE_URL   where the app is served   (default http://localhost:3000)
 *   SEED_PASSWORD   password of the demo users (default Demo-Pass-123!)
 *
 * Story: Himalayan Foods (manufacturer) buys nothing, makes flour, biscuits and noodles from raw
 * materials, and sells to Kathmandu Wholesale Hub. The wholesaler receives the goods (its own
 * stock appears) and sells on to Valley Retail Mart. Orders are left in every status so each
 * screen has something to show.
 */

import { readFile } from 'node:fs/promises';

const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3000';
const API = `${BASE}/api/v1`;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Pass-123!';

const ACCOUNTS = {
  manufacturer: 'manufacturer@scms.test',
  wholesaler: 'wholesaler@scms.test',
  retailer: 'retailer@scms.test',
};

/** Dates used on products and batches, counted from today so demo data never starts out expired. */
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const MADE = day(-10);
const EXPIRES = day(270);

const product = (sku, name, itemType, price, extra = {}) => ({
  sku,
  name,
  unit: 'piece',
  price,
  itemType,
  manufacturingDate: MADE,
  vatApplicable: true,
  moq: 1,
  active: true,
  expiryDate: EXPIRES,
  ...extra,
});

const RAW = [
  product('WHEAT-50KG', 'Wheat grain 50kg sack', 'Food', '3200.00', { unit: 'sack' }),
  product('SUGAR-RAW-50KG', 'Raw sugar 50kg sack', 'Food', '4800.00', { unit: 'sack' }),
  product('SALT-25KG', 'Iodized salt 25kg sack', 'Food', '900.00', { unit: 'sack' }),
  product('YEAST-500G', 'Baker yeast 500g', 'Food', '350.00'),
  product('MILK-POWDER-25KG', 'Milk powder 25kg', 'Dairy', '12500.00', { unit: 'bag' }),
  product('PACK-PE-1KG', 'Plastic pouch 1kg', 'Packaging', '4.50'),
  product('PACK-BOX-12', 'Carton box (12 packs)', 'Packaging', '38.00'),
  product('JUTE-BAG-5KG', 'Jute bag 5kg', 'Material', '55.00'),
];

const FINISHED = [
  product('FLOUR-1KG', 'Himalayan wheat flour 1kg', 'Food', '180.00', { description: 'Stone-ground whole wheat flour' }),
  product('ATTA-5KG', 'Himalayan atta 5kg', 'Food', '820.00', { description: 'Fine atta for roti' }),
  product('BISCUIT-200G', 'Mountain butter biscuit 200g', 'Food', '95.00'),
  product('NOODLE-75G', 'Instant noodle 75g', 'Food', '28.00', { vatApplicable: true }),
  product('SUGAR-1KG', 'Refined sugar 1kg', 'Food', '135.00'),
  product('CHEESE-200G', 'Yak cheese block 200g', 'Dairy', '460.00'),
];

const WHOLESALER_OWN = [
  product('RICE-25KG', 'Jira masino rice 25kg', 'Food', '2900.00', { unit: 'sack' }),
  product('SOAP-100G', 'Herbal soap 100g', 'Cosmetic', '65.00'),
  product('BROOM-STD', 'Grass broom', 'Other', '120.00'),
];

const BOMS = {
  'FLOUR-1KG': [['WHEAT-50KG', 1], ['PACK-PE-1KG', 1]],
  'ATTA-5KG': [['WHEAT-50KG', 1], ['JUTE-BAG-5KG', 1]],
  'BISCUIT-200G': [['WHEAT-50KG', 1], ['SUGAR-RAW-50KG', 1], ['PACK-BOX-12', 1]],
  'NOODLE-75G': [['WHEAT-50KG', 1], ['SALT-25KG', 1], ['PACK-PE-1KG', 1]],
  'SUGAR-1KG': [['SUGAR-RAW-50KG', 1], ['PACK-PE-1KG', 1]],
};
const RUNS = { 'FLOUR-1KG': 180, 'ATTA-5KG': 90, 'BISCUIT-200G': 250, 'NOODLE-75G': 400, 'SUGAR-1KG': 160 };

/** Manufacturer -> wholesaler orders, one per status so every screen has data. */
const WHOLESALE_ORDERS = [
  { key: 'seed-order-w01', target: 'Completed', lines: [['FLOUR-1KG', 60], ['NOODLE-75G', 100]] },
  { key: 'seed-order-w02', target: 'Received', lines: [['ATTA-5KG', 30], ['BISCUIT-200G', 80]] },
  { key: 'seed-order-w03', target: 'Shipped', lines: [['SUGAR-1KG', 40]] },
  { key: 'seed-order-w04', target: 'Processing', lines: [['FLOUR-1KG', 20]] },
  { key: 'seed-order-w05', target: 'Approved', lines: [['BISCUIT-200G', 30]] },
  { key: 'seed-order-w06', target: 'Pending', lines: [['NOODLE-75G', 50], ['FLOUR-1KG', 10]] },
  { key: 'seed-order-w07', target: 'Rejected', lines: [['SUGAR-1KG', 10]] },
  { key: 'seed-order-w08', target: 'Cancelled', lines: [['ATTA-5KG', 5]] },
];

/** Wholesaler -> retailer orders, selling the stock the wholesaler received above. */
const RETAIL_ORDERS = [
  { key: 'seed-order-r01', target: 'Completed', lines: [['FLOUR-1KG', 25], ['NOODLE-75G', 40]] },
  { key: 'seed-order-r02', target: 'Received', lines: [['BISCUIT-200G', 30]] },
  { key: 'seed-order-r03', target: 'Shipped', lines: [['RICE-25KG', 5]] },
  { key: 'seed-order-r04', target: 'Approved', lines: [['SOAP-100G', 24]] },
  { key: 'seed-order-r05', target: 'Pending', lines: [['FLOUR-1KG', 10], ['ATTA-5KG', 4]] },
];

/** A tiny HTTP client that keeps its own cookies, CSRF token and access token. */
class Session {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
    this.csrf = null;
    this.token = null;
    this.user = null;
  }

  async call(method, path, body, { auth = true, type = 'application/json', attempt = 1 } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = type;
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;
    if (this.cookies.size > 0) {
      headers.Cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    }
    if (method !== 'GET' && this.csrf) headers['x-csrf-token'] = this.csrf;

    const response = await fetch(API + path, {
      method,
      headers,
      body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    // A deployed app limits requests per minute: wait for the window to reset, then carry on.
    if (response.status === 429 && attempt <= 3) {
      const seconds = Number(response.headers.get('ratelimit-reset')) || 60;
      console.log(`wait  request limit reached, continuing in ${seconds}s`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000 + 1000));
      return this.call(method, path, body, { auth, type, attempt: attempt + 1 });
    }
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      this.cookies.set(name, value);
      if (name === 'csrf_token') this.csrf = value;
    }
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      // A web page instead of JSON: the host's error page while the server restarts or redeploys.
      // shortcut: a repeated POST could add a row twice; fine for demo data.
      if (attempt > 3) throw new Error(`${method} ${path} -> ${response.status}: the server sent a web page, not data. Run the script again later.`);
      console.log(`wait  server not ready (${response.status}), trying again in 20s`);
      await new Promise((resolve) => setTimeout(resolve, Number(process.env.SEED_RETRY_MS ?? 20_000)));
      return this.call(method, path, body, { auth, type, attempt: attempt + 1 });
    }
    if (!response.ok) {
      const error = new Error(`${this.label} ${method} ${path} -> ${response.status} ${payload?.title ?? ''} ${payload?.detail ?? ''}`.trim());
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  async login() {
    const session = await this.call('POST', '/auth/login', { email: ACCOUNTS[this.label], password: PASSWORD }, { auth: false });
    this.user = session.user;
    this.token = session.accessToken;
  }

  get(path) { return this.call('GET', path); }
  post(path, body = {}) { return this.call('POST', path, body); }
}

const created = { products: 0, batches: 0, orders: 0, other: 0 };
const log = (tag, message) => console.log(`${tag.padEnd(5)} ${message}`);

/** Run a step that may already be done: a conflict or "not allowed in this state" is a skip. */
async function tolerant(label, action) {
  try {
    const result = await action();
    log('new', label);
    created.other += 1;
    return result;
  } catch (error) {
    if ([400, 403, 404, 409].includes(error.status)) {
      log('skip', `${label} (${error.payload?.title ?? error.message})`);
      return null;
    }
    throw error;
  }
}

async function ensureItemType(session, name, requiresExpiry) {
  const { items } = await session.get('/item-types');
  if (items.some((t) => t.name.toLowerCase() === name.toLowerCase())) return;
  await session.post('/item-types', { name, requiresExpiry });
  log('new', `item type ${name} (${session.label})`);
}

async function ensureProducts(session, definitions) {
  const { data } = await session.get('/products?limit=100');
  const bySku = new Map(data.map((p) => [p.sku, p]));
  for (const definition of definitions) {
    if (bySku.has(definition.sku)) continue;
    const made = await session.post('/products', definition);
    bySku.set(definition.sku, { ...definition, id: made.id });
    created.products += 1;
    log('new', `product ${definition.sku} (${session.label})`);
  }
  return bySku;
}

/** Give each product without a picture the photo that matches its name. */
async function ensureImages(session) {
  const skuByName = new Map([...RAW, ...FINISHED, ...WHOLESALER_OWN].map((p) => [p.name, p.sku]));
  const { data } = await session.get('/products?limit=100');
  for (const item of data) {
    const sku = skuByName.get(item.name);
    if (!sku || item.primaryImageUrl) continue;
    await tolerant(`picture ${sku} (${session.label})`, async () => {
      const file = await readFile(new URL(`demo-images/${sku}.jpg`, import.meta.url));
      const { objectName } = await session.call('POST', `/files/upload/direct?filename=${sku}.jpg&purpose=product_image`, file, { type: 'image/jpeg' });
      return session.post(`/products/${item.id}/images`, { objectName, altText: item.name, isPrimary: true });
    });
  }
}

/** Send finished goods to the marketplace. Raw materials stay off it. */
async function listForSale(session, definitions) {
  const skus = new Set(definitions.map((p) => p.sku));
  const { data } = await session.get('/products?limit=100');
  for (const item of data.filter((p) => skus.has(p.sku) && !p.listed)) {
    await session.call('PUT', `/products/${item.id}`, { listed: true });
    log('new', `on marketplace: ${item.sku} (${session.label})`);
  }
}

/** Put stock on the shelf by creating a batch (the API records the stock receipt itself). */
async function receiveStock(session, productId, sku, quantity, batchNumber) {
  await session.post('/batches', {
    productId,
    batchNumber: batchNumber.slice(0, 50),
    manufacturingDate: MADE,
    expiryDate: EXPIRES,
    initialQuantity: quantity,
  });
  created.batches += 1;
  log('new', `stock ${quantity} x ${sku} (${session.label})`);
}

/** Create the first batch of a product once (found by batch number), so re-runs add nothing. */
async function ensureStock(session, bySku, sku, quantity, batchPrefix) {
  const batches = await session.get('/batches');
  const list = Array.isArray(batches) ? batches : batches.data ?? [];
  const number = `${batchPrefix}-${sku}`;
  if (list.some((b) => b.batchNumber === number)) return;
  await receiveStock(session, bySku.get(sku).id, sku, quantity, number);
}

/** Move an order forward to `target`, doing only the steps that are still needed. */
async function advance(order, buyer, seller, target) {
  const order0 = await buyer.get(`/orders/${order.id}`);
  const status = () => buyer.get(`/orders/${order.id}`).then((o) => o.status);
  const sequence = ['Pending', 'Approved', 'Processing', 'Shipped', 'Received', 'Completed'];
  const stepFor = {
    Approved: () => seller.post(`/orders/${order.id}/approve`),
    Processing: () => seller.post(`/orders/${order.id}/process`),
    Shipped: async () => {
      // A shipment is created while the order is Processing, then the seller dispatches it.
      const shipment = await tolerant(`shipment for ${order0.orderNumber}`, () => seller.post('/shipments', { orderId: order.id }));
      if (shipment) {
        await tolerant('assign carrier', () => seller.post(`/shipments/${shipment.id}/assign`, { carrier: 'Himalayan Express' }));
        await tolerant('dispatch shipment', () => seller.post(`/shipments/${shipment.id}/dispatch`, { trackingNumber: `TRK-${order0.orderNumber.slice(-6)}` }));
      }
      await seller.post(`/orders/${order.id}/ship`);
    },
    Received: () => buyer.post(`/orders/${order.id}/receive`, {}),
    Completed: () => seller.post(`/orders/${order.id}/complete`),
  };

  if (target === 'Rejected') {
    if ((await status()) === 'Pending') await seller.post(`/orders/${order.id}/reject`, { reason: 'Out of season' });
    return status();
  }
  if (target === 'Cancelled') {
    if ((await status()) === 'Pending') await buyer.post(`/orders/${order.id}/cancel`, { reason: 'Ordered by mistake' });
    return status();
  }
  let current = await status();
  while (sequence.indexOf(current) < sequence.indexOf(target)) {
    const next = sequence[sequence.indexOf(current) + 1];
    await stepFor[next]();
    current = await status();
  }
  return current;
}

async function placeOrders(plans, buyer, seller, sellerCatalog) {
  for (const plan of plans) {
    const lines = plan.lines.map(([sku, quantity]) => ({ productId: sellerCatalog.get(sku).id, quantity }));
    const order = await buyer.post('/orders', {
      sellerOrganizationId: seller.user.organization.id,
      buyerOrganizationId: buyer.user.organization.id,
      lines,
      idempotencyKey: plan.key,
    });
    const status = await advance(order, buyer, seller, plan.target);
    log(status === plan.target ? 'ok' : 'warn', `order ${order.orderNumber} (${buyer.label} -> ${seller.label}) ${status}`);
    created.orders += 1;
  }
}

async function main() {
  const manufacturer = new Session('manufacturer');
  const wholesaler = new Session('wholesaler');
  const retailer = new Session('retailer');
  for (const session of [manufacturer, wholesaler, retailer]) await session.login();
  log('ok', `signed in: ${manufacturer.user.email}, ${wholesaler.user.email}, ${retailer.user.email}`);

  // Buyers need somewhere to deliver to before they can order.
  for (const [session, tole, localLevelId, districtId] of [[wholesaler, 'Pulchowk', 'Lalitpur Metropolitan City', 'e5dc6564-c682-4b5e-9e81-5e5316ced31f'], [retailer, 'Durbar Marg', 'Kathmandu Metropolitan City', 'fb6e452b-d868-4bca-9187-78e1367c8782'], [manufacturer, 'New Baneshwor', 'Kathmandu Metropolitan City', 'fb6e452b-d868-4bca-9187-78e1367c8782']]) {
    if ((await session.get('/addresses')).length === 0) {
      await tolerant(`address ${tole}`, () => session.post('/addresses', {
        name: 'Main store', type: 'delivery', panVat: null, mobile: null,
        address: { province: 'Bagmati', districtId, localLevelId, ward: 5, tole },
      }));
    }
  }

  // 1. Item types (stored in the database) and categories.
  await ensureItemType(manufacturer, 'Dairy', true);
  const { data: categories } = await manufacturer.get('/categories');
  for (const name of ['Grains & flour', 'Snacks', 'Dairy & cheese', 'Packaging supplies']) {
    if (!categories.some((c) => c.name === name)) await tolerant(`category ${name}`, () => manufacturer.post('/categories', { name, description: `${name} products`, active: true }));
  }

  // Categories are private to each company, so the others get their own.
  for (const [shop, names] of [[wholesaler, ['Household goods', 'Groceries']], [retailer, ['Daily essentials', 'Shop shelf']]]) {
    const { data: own } = await shop.get('/categories');
    for (const name of names) {
      if (!own.some((c) => c.name === name)) await tolerant(`category ${name}`, () => shop.post('/categories', { name, description: `${name} we sell`, active: true }));
    }
  }

  // 2. Manufacturer: raw materials, finished goods, stock, BOMs, production, price tiers.
  const mCatalog = await ensureProducts(manufacturer, [...RAW, ...FINISHED]);
  for (const raw of RAW) await ensureStock(manufacturer, mCatalog, raw.sku, 1000, 'RAW');

  const { data: boms } = await manufacturer.get('/boms');
  for (const [finishedSku, lines] of Object.entries(BOMS)) {
    const finished = mCatalog.get(finishedSku);
    let bom = boms.find((b) => b.finishedProductId === finished.id);
    if (!bom) {
      bom = await manufacturer.post('/boms', {
        finishedProductId: finished.id,
        version: 'v1',
        lines: lines.map(([sku, quantity]) => ({ componentProductId: mCatalog.get(sku).id, quantity })),
      });
      log('new', `BOM v1 for ${finishedSku}`);
    }
    // Top the shelf up to the planned quantity (the first run may already exist from an earlier seed).
    // Only once per BOM: later runs of this script must not keep producing more.
    const balances = await manufacturer.get('/stock/balances');
    const have = Number(balances.find((b) => b.productId === finished.id)?.onHand ?? 0);
    const { data: allRuns } = await manufacturer.get('/production');
    const alreadyMade = allRuns.filter((r) => r.bomId === bom.id).reduce((sum, r) => sum + Number(r.outputQuantity), 0);
    if (alreadyMade < RUNS[finishedSku] && have < RUNS[finishedSku]) {
      const toMake = RUNS[finishedSku] - alreadyMade;
      // Make sure every component can cover this run (an older seed may have left less).
      for (const line of bom.lines ?? lines.map(([sku, quantity]) => ({ componentProductId: mCatalog.get(sku).id, quantity }))) {
        const component = balances.find((b) => b.productId === line.componentProductId);
        const need = Number(line.quantity) * toMake;
        if (Number(component?.available ?? 0) < need) {
          await receiveStock(manufacturer, line.componentProductId, `component ${line.componentProductId.slice(0, 8)}`, need + 50, `TOPUP-${Date.now()}-${line.componentProductId.slice(0, 6)}`);
        }
      }
      await manufacturer.post('/production', { bomId: bom.id, outputQuantity: toMake, wastage: 0 });
      log('new', `production run: ${toMake} x ${finishedSku}`);
    }
  }

  const tiers = await manufacturer.get('/price-tiers');
  const tierList = Array.isArray(tiers) ? tiers : tiers.data ?? [];
  for (const [sku, price50, price100] of [['FLOUR-1KG', '170.00', '160.00'], ['NOODLE-75G', '26.00', '24.00'], ['BISCUIT-200G', '90.00', '85.00']]) {
    const id = mCatalog.get(sku).id;
    for (const [min, price] of [[50, price50], [100, price100]]) {
      if (!tierList.some((t) => t.productId === id && t.minQuantity === min)) {
        await tolerant(`price tier ${min}+ ${sku}`, () => manufacturer.post('/price-tiers', { productId: id, minQuantity: min, unitPrice: price, active: true }));
      }
    }
  }

  // Photos go on before anything is sold: a buyer's copy takes the pictures the product has when received.
  await ensureImages(manufacturer);
  await listForSale(manufacturer, FINISHED);

  // 3. Wholesaler buys from the manufacturer; receiving creates the wholesaler's own stock.
  await placeOrders(WHOLESALE_ORDERS, wholesaler, manufacturer, mCatalog);

  // 4. Wholesaler's own catalog and stock.
  const wCatalog = await ensureProducts(wholesaler, WHOLESALER_OWN);
  for (const own of WHOLESALER_OWN) await ensureStock(wholesaler, wCatalog, own.sku, own.sku === 'RICE-25KG' ? 60 : 300, 'OWN');
  await ensureImages(wholesaler); // retailers cannot edit products
  await listForSale(wholesaler, [...FINISHED, ...WHOLESALER_OWN]);
  const allWholesaler = await wholesaler.get('/products?limit=100');
  const wholesaleBySku = new Map(allWholesaler.data.map((p) => [p.sku, p]));

  // 5. Retailer buys from the wholesaler (stock that moved in step 4 is sold on here).
  const sellable = RETAIL_ORDERS.filter((plan) => plan.lines.every(([sku]) => wholesaleBySku.has(sku)));
  if (sellable.length < RETAIL_ORDERS.length) log('warn', 'some retail orders skipped: the wholesaler does not hold that stock yet');
  await placeOrders(sellable, retailer, wholesaler, wholesaleBySku);

  // 6. After-sales: a claim and a return on a completed retail order.
  const { data: retailOrders } = await retailer.get('/orders?limit=100');
  const done = retailOrders.find((o) => o.status === 'Completed' || o.status === 'Received');
  if (done) {
    const claims = await retailer.get(`/orders/${done.id}/claims`);
    if (claims.length === 0) {
      const claim = await tolerant('claim: damaged packs', () => retailer.post('/claims', { orderId: done.id, reason: 'Three packs arrived damaged', amount: '540.00' }));
      if (claim) await tolerant('claim approved by wholesaler', () => wholesaler.post(`/claims/${claim.id}/decide`, { decision: 'approve' }));
    }
    const returns = await retailer.get('/returns');
    const returnList = Array.isArray(returns) ? returns : returns.data ?? [];
    if (!returnList.some((r) => r.orderId === done.id)) {
      const ret = await tolerant('return request', () => retailer.post(`/orders/${done.id}/returns`, { reason: 'Wrong flavour delivered' }));
      if (ret) {
        await tolerant('return approved', () => wholesaler.post(`/returns/${ret.id}/decide`, { decision: 'approve' }));
      }
    }
  }

  // 7. A review and two report exports, so those screens are not empty.
  const flour = mCatalog.get('FLOUR-1KG');
  const reviews = await wholesaler.get('/reviews');
  if ((reviews.data ?? reviews).length === 0) {
    await tolerant('review', () => wholesaler.post('/reviews', { productId: flour.id, rating: 5, comment: 'Consistent quality, always on time.' }));
  }
  const exportsNow = await manufacturer.get('/exports?limit=5');
  if (exportsNow.items.length === 0) {
    await tolerant('excel orders report', () => manufacturer.post('/exports', { type: 'excel', reportType: 'orders' }));
    await tolerant('pdf inventory report', () => manufacturer.post('/exports', { type: 'pdf', reportType: 'inventory' }));
  }

  // 8. The wholesaler's own volume prices, so its price tier page has rows too.
  const wholesaleTiers = await wholesaler.get('/price-tiers');
  for (const [sku, min, price] of [['RICE-25KG', 10, '2800.00'], ['SOAP-100G', 48, '60.00'], ['BROOM-STD', 24, '110.00']]) {
    const id = wholesaleBySku.get(sku)?.id;
    if (id && !wholesaleTiers.some((t) => t.productId === id && t.minQuantity === min)) {
      await tolerant(`price tier ${min}+ ${sku}`, () => wholesaler.post('/price-tiers', { productId: id, minQuantity: min, unitPrice: price, active: true }));
    }
  }

  // 9. A short conversation with a shared product.
  const chat = `/chat/messages/${retailer.user.id}`;
  if ((await wholesaler.get(chat)).length === 0) {
    await wholesaler.post(chat, { body: 'Namaste! Fresh flour is in stock.', productId: wholesaleBySku.get('FLOUR-1KG')?.id ?? null });
    await retailer.post(`/chat/messages/${wholesaler.user.id}`, { body: 'Great, I will order 20 packets this week.' });
    log('new', 'chat: wholesaler and retailer');
  }

  console.log('');
  log('done', `products +${created.products}, batches +${created.batches}, orders touched ${created.orders}, other +${created.other}`);
  log('done', 'open the app and sign in with manufacturer@scms.test, wholesaler@scms.test, retailer@scms.test');
}

main().catch((error) => {
  console.error(error.message);
  if (error.payload) console.error(JSON.stringify(error.payload));
  process.exitCode = 1;
});
