#!/usr/bin/env node
/**
 * End-to-end check of the running stack, through HTTP only. Run it after `node scripts/seed-demo.mjs`.
 *
 *   node scripts/smoke-test.mjs
 *
 * The email flows read links from Mailpit (SMOKE_MAIL_URL), so run it against the local stack.
 *
 * It exercises every API area and the screens' URLs, and also tries things that must be refused
 * (another company's data, bad input, reused tokens). Exit code 1 means at least one check failed.
 */

const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3000';
const API = `${BASE}/api/v1`;
const MAIL = process.env.SMOKE_MAIL_URL ?? 'http://localhost:8025';
const PASSWORD = process.env.SEED_PASSWORD ?? 'Demo-Pass-123!';
const EMAILS = {
  manufacturer: 'manufacturer@scms.test',
  wholesaler: 'wholesaler@scms.test',
  retailer: 'retailer@scms.test',
};

class Client {
  constructor(label) { this.label = label; this.cookies = new Map(); this.csrf = null; this.token = null; }
  cookieHeader() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
  async raw(method, path, body, { token = this.token, cookie = true, base = API, binary = false } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cookie && this.cookies.size) headers.Cookie = this.cookieHeader();
    if (method !== 'GET' && this.csrf) headers['x-csrf-token'] = this.csrf;
    const send = () => fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    let res = await send();
    // The limits are per minute, and seeding just before this run counts towards them.
    if (res.status === 429) { await new Promise((done) => setTimeout(done, 61_000)); res = await send(); }
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';'); const i = pair.indexOf('=');
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
      if (pair.slice(0, i) === 'csrf_token') this.csrf = pair.slice(i + 1);
    }
    if (binary) return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* html */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  get(p, o) { return this.raw('GET', p, undefined, o); }
  post(p, b = {}, o) { return this.raw('POST', p, b, o); }
  put(p, b = {}, o) { return this.raw('PUT', p, b, o); }
  del(p, o) { return this.raw('DELETE', p, undefined, o); }
  async login(email = EMAILS[this.label]) {
    const r = await this.post('/auth/login', { email, password: PASSWORD }, { token: null });
    if (r.status !== 200) throw new Error(`login ${email} -> ${r.status} ${r.text}`);
    this.token = r.json.accessToken; this.user = r.json.user; return r;
  }
}

let passed = 0; const failures = [];
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  ok   ${name}`); }
  else { failures.push(name); console.log(`  FAIL ${name} ${detail}`); }
}
const section = (t) => console.log(`\n${t}`);
const status = (r, expected, name) => check(name, r.status === expected, `(got ${r.status} ${String(r.text).slice(0, 160)})`);

async function main() {
  const m = new Client('manufacturer'), w = new Client('wholesaler'), r = new Client('retailer');
  for (const c of [m, w, r]) await c.login();

  section('Auth');
  const unknown = await new Client('x').post('/auth/login', { email: 'nobody@example.com', password: 'whatever-pass' }, { token: null });
  const wrong = await new Client('x').post('/auth/login', { email: EMAILS.retailer, password: 'wrong-password-1' }, { token: null });
  check('unknown email and wrong password answer the same', unknown.status === 401 && wrong.status === 401 && unknown.json.code === wrong.json.code);
  status(await m.put('/me', {}), 200, 'PUT /me (profile)');
  const orgs = await m.get('/organizations');
  check('an organization admin sees only their own organization', orgs.json?.data?.length === 1, JSON.stringify(orgs.json?.meta));

  const rf = new Client('refresh'); rf.cookies = new Map(m.cookies);
  const [r1, r2] = await Promise.all([rf.post('/auth/refresh', {}, { token: null }), rf.post('/auth/refresh', {}, { token: null })]);
  check('two simultaneous refreshes both succeed (no logout everywhere)', r1.status === 200 && r2.status === 200, `${r1.status}/${r2.status}`);
  status(await m.get('/orders?limit=1'), 200, 'session still valid after the refresh race');
  const refreshCookie = m.cookies.get('scms_refresh');
  const asBearer = await new Client('x').get('/orders?limit=1', { token: refreshCookie, cookie: false });
  check('a refresh token is refused as an access token', asBearer.status === 401, String(asBearer.status));
  const garbage = await new Client('x').post('/auth/refresh', { refreshToken: 'not-a-jwt' }, { token: null, cookie: false });
  check('garbage refresh token gives 401, not 500', garbage.status === 401, String(garbage.status));

  section('Organizations (no platform approval step)');
  const mOrg = m.user.organization.id, wOrg = w.user.organization.id;
  for (const path of [`/organizations/${wOrg}/suspend`, `/organizations/${mOrg}/decision`, `/organizations/${mOrg}/reactivate`]) {
    check(`removed route ${path.replace(/[0-9a-f-]{36}/, ':id')} answers 404`, (await m.post(path, {})).status === 404);
  }
  status(await m.put(`/organizations/${wOrg}`, { name: 'hijack' }), 403, "an organization cannot edit another organization");
  const typeChange = await m.put(`/organizations/${mOrg}`, { type: 'retailer' });
  check('the organization type cannot be changed', (await m.get(`/organizations/${mOrg}`)).json?.type === 'manufacturer', String(typeChange.status));
  const stamp = Date.now();
  const reg = await new Client('x').post('/auth/register/organization', {
    organization: { name: `Smoke Org ${stamp}`, type: 'wholesaler', panVat: `SMOKE-${stamp}`, mobile: '9800000000' },
    admin: { name: 'Smoke Admin', email: `smoke${stamp}@example.com`, mobile: '9800000000', password: 'Smoke-Pass-12345' },
  }, { token: null });
  check('organization registration works', reg.status === 201, `${reg.status} ${reg.text}`);
  check('a new wholesaler is verified at once and visible to retailers', ((await r.get('/organizations/directory')).json ?? []).some((o) => o.name === `Smoke Org ${stamp}`));

  section('Products, item types and dates');
  const types = await m.get('/item-types');
  check('item types come from the database', types.json?.items?.some((t) => t.name === 'Food' && t.requiresExpiry) && types.json.items.some((t) => t.name === 'Material' && !t.requiresExpiry));
  const sku = `SMOKE-${Date.now().toString(36).toUpperCase()}`;
  const base = { sku, name: 'Smoke product', unit: 'piece', price: '10.00', vatApplicable: true, moq: 1, active: true };
  const noMake = await m.post('/products', { ...base, itemType: 'Material' });
  check('manufacture date is required', noMake.status === 400, String(noMake.status));
  const foodNoExp = await m.post('/products', { ...base, itemType: 'Food', manufacturingDate: '2026-11-01' });
  check('food without expiry is refused', foodNoExp.status === 400 && /expiry/i.test(foodNoExp.text), foodNoExp.text.slice(0, 120));
  const badType = await m.post('/products', { ...base, itemType: 'Nonsense', manufacturingDate: '2026-11-01' });
  check('unknown item type is refused', badType.status === 400, String(badType.status));
  const okMaterial = await m.post('/products', { ...base, itemType: 'Material', manufacturingDate: '2026-11-01' });
  status(okMaterial, 201, 'material without expiry date is created');
  const dup = await m.post('/products', { ...base, itemType: 'Material', manufacturingDate: '2026-11-01' });
  check('duplicate SKU gives 409 with a field message', dup.status === 409 && dup.json?.errors?.[0]?.path === 'sku', dup.text.slice(0, 150));
  const typeName = `Smoke type ${Date.now().toString(36)}`;
  const newType = await m.post('/item-types', { name: typeName, requiresExpiry: true });
  status(newType, 201, 'custom item type is created');
  const custom = await m.post('/products', { ...base, sku: `${sku}-C`, itemType: typeName, manufacturingDate: '2026-11-01' });
  check('custom type that requires expiry enforces it', custom.status === 400, String(custom.status));
  status(await m.put(`/products/${okMaterial.json.id}`, { name: 'Smoke product renamed' }), 200, 'product edit');
  status(await w.put(`/products/${okMaterial.json.id}`, { name: 'hijack' }), 403, "another company cannot edit the product");
  status(await m.del(`/item-types/${newType.json.id}`), 204, 'unused custom item type is deleted');
  status(await m.del(`/products/${okMaterial.json.id}`), 204, 'product delete');
  check('search works', ((await m.get('/products?limit=5&search=flour')).json?.data ?? []).length > 0);
  check('limit=abc gives 400, not 500', (await m.get('/products?limit=abc')).status === 400);

  section('Stock, batches and categories');
  const catalog = (await m.get('/products?limit=100')).json.data;
  const wheat = catalog.find((p) => p.sku === 'WHEAT-50KG');
  const mCat0 = new Map(catalog.map((p) => [p.sku, p]));
  const before = (await m.get('/stock/balances')).json.find((b) => b.productId === wheat.id);
  const batch = await m.post('/batches', { productId: wheat.id, batchNumber: `SMOKE-${Date.now()}`, initialQuantity: 7, manufacturingDate: '2026-11-01', expiryDate: '2027-11-01' });
  status(batch, 201, 'batch created');
  const after = (await m.get('/stock/balances')).json.find((b) => b.productId === wheat.id);
  check('creating a batch adds its stock once', Number(after.onHand) === Number(before.onHand) + 7, `${before.onHand} -> ${after.onHand}`);
  const edit = { batchNumber: `SMOKE-E-${Date.now()}`, expiryDate: '2028-01-01', initialQuantity: 9 };
  status(await m.put(`/batches/${batch.json.id}`, edit), 200, 'batch edited');
  const grown = (await m.get('/stock/balances')).json.find((b) => b.productId === wheat.id);
  check('editing the quantity moves the stock by the difference', Number(grown.onHand) === Number(before.onHand) + 9, `${before.onHand} -> ${grown.onHand}`);
  const saved = (await m.get('/batches')).json.find((b) => b.id === batch.json.id);
  check('the new number, quantity and date are saved', saved.batchNumber === edit.batchNumber && saved.remainingQuantity === 9 && saved.expiryDate?.startsWith('2028-01-01'), JSON.stringify(saved));
  status(await m.put(`/batches/${batch.json.id}`, { ...edit, expiryDate: '2026-01-01' }), 400, 'an expiry before manufacture is refused on edit');
  status(await w.put(`/batches/${batch.json.id}`, edit), 404, "another company cannot edit the batch");
  status(await m.del(`/batches/${batch.json.id}`), 204, 'untouched batch can be deleted');
  const back = (await m.get('/stock/balances')).json.find((b) => b.productId === wheat.id);
  check('deleting it takes the stock back', Number(back.onHand) === Number(before.onHand), `${back.onHand}`);
  const cat = await m.post('/categories', { name: `Smoke ${Date.now()}`, active: true });
  status(cat, 201, 'category created');
  status(await w.put(`/categories/${cat.json.id}`, { name: 'x' }), 404, "another company cannot edit someone else's category");
  const seenBy = async (client) => (await client.get('/categories')).json.data.some((c) => c.id === cat.json.id);
  check("a company's categories are hidden from the others", (await seenBy(m)) && !(await seenBy(w)) && !(await seenBy(r)));
  status(await w.del(`/categories/${cat.json.id}`), 404, "another company cannot remove someone else's category");
  status(await m.put(`/categories/${cat.json.id}`, { name: 'Smoke renamed' }), 200, 'category edit');
  status(await m.del(`/categories/${cat.json.id}`), 204, 'category delete');
  const undated = await m.post('/batches', { productId: wheat.id, batchNumber: `SMOKE-ND-${Date.now()}`, initialQuantity: 1, expiryDate: '' });
  status(undated, 201, 'batch without an expiry date is accepted');
  await m.del(`/batches/${undated.json.id}`);
  status(await m.post('/batches', { productId: wheat.id, batchNumber: 'SMOKE-BAD', initialQuantity: 1, manufacturingDate: '2026-11-01', expiryDate: '2026-10-01' }), 400, 'expiry before manufacture is refused');
  const tier = await m.post('/price-tiers', { productId: wheat.id, minQuantity: 500, unitPrice: '3000.00', active: true });
  status(tier, 201, 'price tier created');
  status(await m.put(`/price-tiers/${tier.json.id}`, { unitPrice: '2990.00' }), 200, 'price tier edit');
  status(await m.post('/price-tiers', { productId: wheat.id, minQuantity: 500, unitPrice: '2000.00', active: true }), 409, 'a second price for the same quantity is refused');
  status(await m.del(`/price-tiers/${tier.json.id}`), 204, 'price tier delete');

  section('Reservations and BOMs');
  const resv = await m.post('/stock/reservations', { productId: wheat.id, quantity: 2, unitPrice: '3200' });
  status(resv, 201, 'a manual stock reservation is created');
  const resvId = resv.json?.ids?.[0] ?? resv.json?.id;
  status(await w.post(`/stock/reservations/${resvId}/release`, {}), 404, "another company cannot release it");
  status(await m.post(`/stock/reservations/${resvId}/release`, {}), 200, 'the owner releases it');
  const tmpBom = await m.post('/boms', { finishedProductId: mCat0.get('FLOUR-1KG').id, version: `smoke-${Date.now()}`, lines: [{ componentProductId: wheat.id, quantity: 1 }] });
  status(tmpBom, 201, 'a BOM is created');
  status(await w.del(`/boms/${tmpBom.json.id}`), 403, 'a wholesaler cannot delete BOMs');
  check('the BOM still exists after that', ((await m.get('/boms')).json.data ?? []).some((b) => b.id === tmpBom.json.id));
  status(await m.del(`/boms/${tmpBom.json.id}`), 204, 'the owner deletes the BOM');

  section('Orders');
  const mCat = new Map(catalog.map((p) => [p.sku, p]));
  const flour = mCat.get('FLOUR-1KG');
  const key = `smoke-${Date.now()}`;
  const order = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: 1 }], idempotencyKey: key });
  status(order, 201, 'order created');
  const again = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: 1 }], idempotencyKey: key });
  check('same idempotency key returns the same order', again.status === 200 && again.json.id === order.json.id, `${again.status}`);
  const stolen = await r.post('/orders', { sellerOrganizationId: wOrg, buyerOrganizationId: r.user.organization.id, lines: [{ productId: flour.id, quantity: 1 }], idempotencyKey: key });
  check("another user's idempotency key never returns someone else's order", !(stolen.json?.id === order.json.id) && stolen.status !== 200, `${stolen.status}`);
  const ghost = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: '00000000-0000-4000-8000-000000000000', quantity: 1 }], idempotencyKey: `${key}-g` });
  check('an order with an unknown product is refused (no empty order)', ghost.status === 400, `${ghost.status} ${ghost.text.slice(0, 100)}`);
  const dupLines = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: 1 }, { productId: flour.id, quantity: 2 }], idempotencyKey: `${key}-d` });
  check('duplicate product lines are refused', dupLines.status === 400, String(dupLines.status));
  const odd = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: 3 }], idempotencyKey: `${key}-m` });
  const detail = (await w.get(`/orders/${odd.json.id}`)).json;
  const expected = (Number(flour.price) * 3).toFixed(2);
  check('line subtotal is exact', detail.lines[0].lineSubtotal === expected, `${detail.lines[0].lineSubtotal} vs ${expected}`);
  check('VAT is 13% rounded to the paisa', detail.vatAmount === (Math.round(Number(expected) * 100 * 0.13) / 100).toFixed(2), detail.vatAmount);
  status(await w.get(`/orders/${order.json.id}`), 200, 'buyer reads own order');
  check('the order keeps where to deliver', Boolean(detail.deliveryAddress?.tole && detail.deliveryAddress?.district), JSON.stringify(detail.deliveryAddress));
  const strangers = (await r.get('/addresses')).json[0];
  const borrowed = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, deliveryAddressId: strangers.id, lines: [{ productId: flour.id, quantity: 1 }], idempotencyKey: `${key}-a` });
  check("another company's address is refused", borrowed.status === 400, String(borrowed.status));
  check('the seller has an unseen order', (await m.get('/live')).json.orders > 0);
  await m.post('/notifications/read-all?section=orders', {});
  check('opening Orders clears that number', (await m.get('/live')).json.orders === 0);
  const market = (await w.get('/reference/marketplace')).json;
  const listed = market.find((p) => p.id === flour.id);
  check('the marketplace shows stock left and volume prices', listed.available >= 0 && listed.tiers.length > 0, JSON.stringify(listed));
  const tooMany = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: listed.available + 1 }], idempotencyKey: `${key}-s` });
  check('nobody can order more than is left', tooMany.status === 409, String(tooMany.status));
  check('raw materials are not on the marketplace', !market.some((p) => p.sku === 'WHEAT-50KG'));
  const stockOfFlour = async () => JSON.stringify((await m.get('/stock/balances')).json.filter((b) => b.productId === flour.id).map((b) => [b.onHand, b.reserved, b.available]));
  const stockBefore = await stockOfFlour();
  status(await m.put(`/products/${flour.id}`, { listed: false }), 200, 'the seller takes a product off the marketplace');
  check('it disappears for buyers', !(await w.get('/reference/marketplace')).json.some((p) => p.id === flour.id));
  const offShelf = await w.post('/orders', { sellerOrganizationId: mOrg, buyerOrganizationId: wOrg, lines: [{ productId: flour.id, quantity: 1 }], idempotencyKey: `${key}-off` });
  check('and cannot be ordered', offShelf.status === 400, String(offShelf.status));
  status(await m.put(`/products/${flour.id}`, { listed: true }), 200, 'and sends it back');
  check('listing a product does not change its stock', (await stockOfFlour()) === stockBefore, stockBefore);
  const tracked = (await w.get(`/orders/${order.json.id}/tracking`)).json;
  check('tracking shows the order history and shipments', Array.isArray(tracked?.statusHistory) && tracked.statusHistory.length >= 1 && Array.isArray(tracked.shipments));
  status(await r.get(`/orders/${order.json.id}`), 404, 'a third company cannot read it');
  status(await r.get(`/orders/${order.json.id}/claims`), 404, "a third company cannot list its claims");
  status(await r.post(`/orders/${order.json.id}/claims`, { reason: 'trying my luck' }), 404, 'a third company cannot file a claim on it');
  const sellerInbox = (await m.get('/notifications?limit=50')).json;
  check('the seller is notified of a new order', sellerInbox.data.some((n) => n.title === `New order ${order.json.orderNumber}` && n.link === `/orders/${order.json.id}`), `${sellerInbox.data.length} notifications`);
  check('the notification list reports an unread count', typeof sellerInbox.meta.unread === 'number');
  status(await m.post(`/orders/${order.json.id}/approve`, {}), 200, 'seller accepts the new order');
  status(await w.post(`/orders/${order.json.id}/claims`, { reason: 'too early' }), 409, 'no claim before the goods are shipped');
  const buyerInbox = (await w.get('/notifications?limit=50')).json;
  check('the buyer is notified that the seller accepted', buyerInbox.data.some((n) => n.title === `Order ${order.json.orderNumber} accepted`));
  status(await w.post(`/orders/${order.json.id}/cancel`, { reason: 'smoke' }), 200, 'buyer cancels');
  const afterCancel = (await m.get('/notifications?limit=50')).json;
  check('the seller is told about the cancellation', afterCancel.data.some((n) => n.title === `Order ${order.json.orderNumber} cancelled`));
  status(await m.post('/notifications/read-all', {}), 200, 'mark all notifications read');
  check('unread count drops to zero', (await m.get('/notifications?limit=1')).json.meta.unread === 0);
  // Reopening a cancelled order must take the stock again (and only the buyer may do it).
  const reserved = async () => Number((await m.get('/stock/balances')).json.find((b) => b.productId === flour.id).reserved);
  const reservedBefore = await reserved();
  status(await m.post(`/orders/${order.json.id}/reopen`, {}), 404, 'the seller cannot reopen the buyer\'s cancelled order');
  status(await w.post(`/orders/${order.json.id}/reopen`, {}), 200, 'the buyer reopens the cancelled order');
  check('reopening reserves the stock again', (await reserved()) === reservedBefore + 1, `${reservedBefore} -> ${await reserved()}`);
  status(await w.post(`/orders/${order.json.id}/cancel`, {}), 200, 'cancelled again');
  check('and cancelling releases it again', (await reserved()) === reservedBefore);
  status(await w.post(`/orders/${odd.json.id}/cancel`, {}), 200, 'second smoke order cancelled (stock released)');
  check('order numbers come from a sequence', /^ORD-\d{6}$/.test(order.json.orderNumber), order.json.orderNumber);
  check('orders list paginates', (await m.get('/orders?limit=2&offset=0')).json?.data?.length <= 2);

  section('Stock really moves on receive');
  const wProducts = (await w.get('/products?limit=100')).json.data;
  check("the wholesaler now owns copies of the manufacturer's products", wProducts.some((p) => p.sku === 'FLOUR-1KG' && p.organizationId === wOrg));
  const wBal = (await w.get('/stock/balances')).json;
  const pictured = async (client, sku) => {
    const item = (await client.get(`/products?limit=100`)).json.data.find((p) => p.sku === sku);
    return (await client.get(`/products/${item?.id}/images`)).text.length;
  };
  check("received goods keep the seller's photo", (await pictured(r, 'FLOUR-1KG')) > 20);
  check('wholesaler stock is positive for received goods', wBal.some((b) => b.sku === 'FLOUR-1KG' && Number(b.onHand) > 0));

  section('After-sales, approvals and shipments (tenant boundaries)');
  const claims = (await r.get('/claims')).json ?? [];
  if (claims[0]) {
    status(await m.get(`/claims/${claims[0].id}`), 404, "manufacturer cannot read the retailer's claim");
    status(await m.post(`/claims/${claims[0].id}/decide`, { decision: 'approve' }), 404, 'a stranger cannot decide the claim');
  } else check('seeded claim exists', false);
  const rets = (await r.get('/returns')).json ?? [];
  if (rets[0]) status(await m.post(`/returns/${rets[0].id}/decide`, { decision: 'approve' }), 404, 'a stranger cannot decide a return');
  for (const gone of ['/approval-requests', '/users', '/inventory', '/orders/seller', '/orders/buyer', '/metrics', '/trade-rules/check', '/price-quote', '/auth/me', '/me']) {
    check(`removed endpoint ${gone} answers 404`, (await m.get(gone)).status === 404);
  }
  for (const junk of ['/orders/not-an-id', '/products/123', '/shipments/x']) {
    check(`a non-ID in ${junk} is a 404, not a server error`, (await m.get(junk)).status === 404);
  }
  const rules = await m.post('/trade-rules', {});
  check('trade rules cannot be added or changed', rules.status === 404, String(rules.status));
  // Shipments of orders the retailer BOUGHT (the wholesaler is the seller).
  const shipments = (await r.get('/shipments')).json?.data ?? [];
  const live = shipments.find((s) => s.status === 'dispatched');
  if (live) {
    status(await w.post(`/shipments/${live.id}/deliver`, {}), 404, 'the seller cannot mark its own shipment delivered');
    status(await r.post(`/shipments/${live.id}/deliver`, {}), 200, 'the buyer confirms delivery');
    status(await w.post(`/shipments/${live.id}/return`, { reason: 'smoke' }), 404, 'the seller cannot return its own shipment');
    status(await r.post(`/shipments/${live.id}/return`, { reason: 'smoke' }), 200, 'the buyer returns it');
  } else console.log('  skip no dispatched shipment left (already confirmed by an earlier run)');
  const anyShipment = ((await m.get('/shipments')).json?.data ?? [])[0];
  if (anyShipment) {
    const dupShip = await m.post('/shipments', { orderId: anyShipment.orderId });
    check('a second shipment for the same order is refused', [404, 409].includes(dupShip.status), String(dupShip.status));
  }

  section('Cart');
  const cart = await r.post('/cart', { lines: [{ productId: wProducts.find((p) => p.sku === 'FLOUR-1KG').id, quantity: 2 }] });
  status(cart, 201, 'cart created');
  const added = await r.post('/cart/lines', { cartId: cart.json.id, productId: wProducts.find((p) => p.sku === 'RICE-25KG').id, quantity: 1 });
  check('add cart line works', added.status === 200 && added.json.lines.length === 2, `${added.status}`);
  status(await r.del(`/cart/lines/${added.json.lines[0].productId}`), 204, 'remove cart line');
  status(await m.post('/cart/lines', { cartId: cart.json.id, productId: flour.id, quantity: 1 }), 404, "nobody else can change someone's cart");

  section('Reports and exports (exceljs + pdfmake)');
  for (const [type, reportType, magic] of [['excel', 'orders', 'PK'], ['pdf', 'orders', '%PDF'], ['excel', 'inventory', 'PK'], ['pdf', 'inventory', '%PDF']]) {
    const job = await m.post('/exports', { type, reportType });
    check(`${type} ${reportType} report completes`, job.status === 201 && job.json.status === 'completed', `${job.status} ${job.text.slice(0, 120)}`);
    const file = await m.raw('GET', `/exports/${job.json.id}/download`, undefined, { binary: true });
    check(`${type} ${reportType} file downloads and is real`, file.status === 200 && file.buffer.length > 500 && file.buffer.subarray(0, magic.length).toString() === magic, `${file.status} ${file.buffer.length}b ${file.buffer.subarray(0, 8).toString()}`);
    if (type === 'pdf' && reportType === 'orders') {
      status(await w.get(`/exports/${job.json.id}`), 404, "another company cannot see the export");
      const stolenFile = await w.raw('GET', `/exports/${job.json.id}/download`, undefined, { binary: true });
      check('another company cannot download it', stolenFile.status === 404, String(stolenFile.status));
      status(await m.del(`/exports/${job.json.id}`), 204, 'export delete');
    }
  }
  const list = await m.get('/exports?search=excel');
  check('exports list with search', list.status === 200 && list.json.items.every((e) => e.type === 'excel'));

  section('Other API areas respond');
  const gets = ['/dashboards/organization', '/stock/balances', '/stock/movements', '/stock/near-expiry', '/stock/reservations', '/shipments', '/returns', '/claims', '/notifications', '/boms', '/production', '/batches', '/price-tiers', '/categories', '/trade-rules', '/reviews', '/addresses', '/organizations/directory', '/reference/marketplace'];
  for (const path of gets) { const res = await m.get(path); check(`GET ${path}`, res.status === 200, `${res.status} ${res.text.slice(0, 100)}`); }
  status(await new Client('x').get('/orders', { token: null }), 401, 'anonymous call is refused');
  
  section('Each organization type only gets its own work');
  const shelf = await r.post('/products', { sku: `SHOP-${Date.now()}`, name: 'Shop item', unit: 'piece', price: '5.00', vatApplicable: true, moq: 1, active: true, itemType: 'Material', manufacturingDate: '2026-11-01' });
  status(shelf, 201, 'a retailer can add its own product');
  status(await r.put(`/products/${shelf.json.id}`, { name: 'Shop item renamed' }), 200, 'and edit it');
  status(await r.del(`/products/${shelf.json.id}`), 204, 'and remove it');
  const shopCategory = await r.post('/categories', { name: `Shop ${Date.now()}`, active: true });
  status(shopCategory, 201, 'a retailer can add its own category');
  status(await r.del(`/categories/${shopCategory.json.id}`), 204, 'and remove it');
  status(await r.post('/shipments', {}), 403, 'a retailer cannot create shipments');
  status(await w.get('/production'), 403, 'a wholesaler has no production');
  const offers = (await r.get('/reference/marketplace')).json ?? [];
  check('a retailer is only offered wholesaler stock', offers.length > 0 && offers.every((o) => o.organizationType === 'wholesaler'), `${offers.length}`);
  status(await new Client('x').get('/reference/marketplace', { token: null }), 401, 'the marketplace needs a sign-in');

  section('Google sign-in');
  const google = await new Client('x').get('/auth/google', { token: null });
  check('the sign-in page can ask whether Google is on', google.status === 200 && 'clientId' in google.json, google.text);
  const forged = await new Client('x').post('/auth/google', { credential: 'aaa.bbb.ccc' }, { token: null });
  check('a forged Google token never signs anyone in', forged.status === (google.json.clientId ? 401 : 404), `${forged.status}`);

  section('Addresses and profile');
  const form = { name: 'Smoke depot', type: 'delivery', panVat: null, mobile: null, address: { province: 'Bagmati', ward: 5 } };
  const addr = await m.post('/addresses', form);
  status(addr, 201, 'the address form saves a new address');
  status(await m.put(`/addresses/${addr.json?.id}`, { ...form, name: 'Smoke depot 2' }), 200, 'and edits it');
  status(await m.del(`/addresses/${addr.json?.id}`), 204, 'and deletes it');
  const defaultForm = { ...form, address: { ...form.address, isDefault: true } };
  const older = await m.post('/addresses', defaultForm);
  const newer = await m.post('/addresses', defaultForm);
  const defaults = (await m.get('/addresses')).json.filter((a) => a.address.isDefault).map((a) => a.id);
  check('only the latest default address stays default', defaults.length === 1 && defaults[0] === newer.json.id, JSON.stringify(defaults));
  await m.del(`/addresses/${older.json.id}`);
  await m.del(`/addresses/${newer.json.id}`);
  check('the running version can be read', 'commit' in (await new Client('x').get('/version', { token: null })).json);
  status(await m.put('/me', { email: 'taken-over@example.com' }), 400, 'changing the email needs the password');

  section('Product images (object storage)');
  const owned = (await m.get('/products?limit=1')).json.data[0];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const upload = await fetch(`${API}/files/upload/direct?filename=a.png&purpose=product_image`, {
    method: 'POST', body: png,
    headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${m.token}`, Cookie: m.cookieHeader(), 'x-csrf-token': m.csrf },
  });
  const file = await upload.json().catch(() => ({}));
  check('an image uploads', upload.status === 201, `${upload.status} ${JSON.stringify(file)}`);
  const image = await m.post(`/products/${owned.id}/images`, { objectName: file.objectName });
  status(image, 201, 'the image is attached to a product');
  const served = await new Client('x').raw('GET', `/files/public/product-images/${image.json?.id}`, undefined, { token: null, binary: true });
  check('the image is served back unchanged', served.status === 200 && served.buffer.equals(png), `${served.status}`);
  check('the image is listed for the product', JSON.stringify((await m.get(`/products/${owned.id}/images`)).json).includes(image.json?.id));
  status(await m.post(`/products/images/${image.json?.id}/primary`, {}), 200, 'image is made primary');
  const theirs = (await w.get('/products?limit=1')).json.data[0];
  status(await w.post(`/products/${theirs.id}/images`, { objectName: file.objectName }), 400, "another company cannot publish that upload");
  status(await m.del(`/products/images/${image.json?.id}`), 200, 'image delete');

  section('Chat (messages in MongoDB)');
  const people = (await w.get(`/chat/people?organization=${r.user.organization.id}`)).json ?? [];
  check('a contact is found by company, without email or phone', people.some((p) => p.id === r.user.id) && people.every((p) => !p.email && !p.phone));
  status(await w.get('/chat/people'), 400, 'there is no list of everybody');
  const shareable = (await w.get('/chat/products?search=flour')).json ?? [];
  check('products can be searched for sharing', shareable.length > 0);
  const text = `smoke ${Date.now()}`;
  status(await w.post(`/chat/messages/${r.user.id}`, { body: text, productId: shareable[0]?.id }), 201, 'a message with a product is sent');
  const liveNow = async () => (await r.get('/live')).json;
  const waiting = await liveNow();
  check('the recipient is told about the new message', waiting.chat.unread > 0 && waiting.note?.message === text && waiting.note.title.startsWith('New message from'), JSON.stringify(waiting.note));
  const inbox = async (client) => (await client.get('/notifications?limit=100')).json.data.filter((n) => n.link === `/chat?with=${w.user.id}`);
  check('the message is in the notifications', (await inbox(r)).some((n) => !n.read && n.message === text));
  check("nobody else sees that notification", (await inbox(m)).length === 0 && (await inbox(w)).length === 0);
  await w.post(`/chat/messages/${r.user.id}`, { body: 'one more' });
  check('the data version moves when something is written', (await liveNow()).version !== waiting.version);
  await w.post(`/chat/messages/${r.user.id}`, { body: text, productId: shareable[0]?.id });
  const convo = async () => ((await r.get('/chat/conversations')).json ?? []).find((c) => c.id === w.user.id);
  const fresh = await convo();
  check('the recipient sees it as unread', fresh?.body === text && fresh.unread > 0, JSON.stringify(fresh));
  check('the recipient reads it', ((await r.get(`/chat/messages/${w.user.id}`)).json ?? []).some((x) => x.body === text));
  check('opening it clears the unread count', (await convo()).unread === 0);
  check('and its notification', (await inbox(r)).every((n) => n.read));
  status(await r.get(`/chat/products/${shareable[0]?.id}`), 200, 'the shared product can be previewed');
  check('a third person sees none of it', !((await m.get(`/chat/messages/${w.user.id}`)).json ?? []).some((x) => x.body === text));
  status(await r.post(`/chat/messages/${r.user.id}`, { body: 'hi' }), 404, 'nobody can message themselves');

  section('Remaining actions');
  const note = (await m.get('/notifications?limit=1')).json.data[0];
  status(await m.post(`/notifications/${note.id}/read`, {}), 200, 'one notification is marked read');
  const runs = (await m.get('/production')).json;
  const firstRun = (runs.data ?? runs.items ?? runs)[0];
  status(await m.get(`/production/${firstRun.id}`), 200, 'a production run opens');
  status(await m.get('/reference/districts'), 200, 'districts list');
  status(await r.get('/cart'), 200, 'the cart is read');
  const move = (type) => m.post('/stock/movements', { productId: wheat.id, type, quantity: 1, reason: 'smoke' });
  status(await move('IN'), 201, 'stock is adjusted in');
  status(await move('OUT'), 201, 'and out again');
  const reviews = (await w.get('/reviews')).json;
  // The list also holds reviews this company wrote about a supplier; those it may not answer.
  const written = reviews.data.find((x) => !x.ownProduct);
  const received = (await m.get('/reviews')).json.data.find((x) => x.ownProduct);
  check('reviews say which ones are about your own product', written !== undefined && received !== undefined);
  status(await w.post(`/reviews/${written?.id}/reply`, { comment: 'x' }), 404, 'nobody replies to a review they wrote');
  status(await m.post(`/reviews/${received?.id}/reply`, { comment: 'smoke reply' }), 201, 'the product owner replies to a review');
  await w.post('/reviews', { productId: received?.productId, rating: 4, reviewerName: 'Smoke Writer' });
  check('a review keeps the name its writer typed', (await w.get('/reviews')).json.data.some((x) => x.reviewerName === 'Smoke Writer'));
  const bought = (await r.get('/orders?limit=100')).json.data.find((o) => o.buyerOrganizationId === r.user.organization.id && ['Shipped', 'Received', 'Completed'].includes(o.status));
  const pickup = await r.post(`/orders/${bought?.id}/returns`, { reason: 'smoke pickup', pickupRequested: true });
  check('the seller is told about the return', (await w.get('/live')).json.returns > 0);
  await r.post('/notifications/read-all?section=returns', {});
  status(await w.post(`/returns/${pickup.json?.id}/decide`, { decision: 'approve' }), 200, 'the seller approves the return');
  check('the buyer is told the answer', (await r.get('/live')).json.returns > 0);
  await w.post('/notifications/read-all?section=claims', {});
  const claim = await r.post(`/orders/${bought?.id}/claims`, { reason: 'smoke claim' });
  check('the seller is told about a claim', (await w.get('/live')).json.claims > 0, claim.text);
  check('a return keeps the pickup request', (await r.get('/returns')).json.find((x) => x.id === pickup.json?.id)?.pickupRequested === true, pickup.text);

  section('Email verification, password changes and account deletion');
  const who = `smoke-mail-${Date.now()}@example.com`;
  const first = 'Smoke-Pass-12345', second = 'Smoke-Pass-23456', third = 'Smoke-Pass-34567';
  const anon = new Client('x');
  const mailed = async (pattern) => {
    for (let i = 0; i < 50; i += 1) {
      const found = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${who}`)}`)).json();
      for (const msg of found.messages ?? []) {
        const full = await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json();
        const hit = String(full.Text || full.HTML).match(pattern);
        if (hit) return decodeURIComponent(hit[1]);
      }
      await new Promise((done) => setTimeout(done, 200));
    }
    return null;
  };
  const CODE = /verification code is (\d{6})/;
  status(await anon.post('/auth/register/organization', {
    organization: { name: `Smoke Mail ${Date.now()}`, type: 'retailer', panVat: `SM-${Date.now()}`, mobile: '9800000000' },
    admin: { name: 'Smoke Mail', email: who, mobile: '9800000000', password: first },
  }, { token: null }), 201, 'a new organization registers');
  const oldCode = await mailed(CODE);
  status(await anon.post('/auth/request-verify-email', { email: who }, { token: null }), 200, 'a new code is requested');
  const code = await mailed(CODE);
  const verify = (value) => anon.post('/auth/verify-email', { email: who, code: value }, { token: null });
  if (oldCode !== code) status(await verify(oldCode), 400, 'the earlier code stops working');
  status(await verify(code), 200, 'the emailed code verifies the address');
  status(await verify(code), 400, 'a code works only once');
  const signIn = async (password) => { const c = new Client('x'); const res = await c.post('/auth/login', { email: who, password }, { token: null }); c.token = res.json?.accessToken; return [c, res]; };
  const [one, oneRes] = await signIn(first);
  status(oneRes, 200, 'the new account signs in');
  status(await one.post('/me/password', { currentPassword: 'wrong-password-1', newPassword: second }), 400, 'changing the password needs the current one');
  status(await one.post('/me/password', { currentPassword: first, newPassword: second }), 200, 'the password changes');
  status(await anon.post('/auth/forgot-password', { email: who }, { token: null }), 200, 'a reset email is requested');
  const reset = await mailed(/reset-password\?token=([^\s"<]+)/);
  const usable = () => anon.post('/auth/reset-password/check', { token: reset }, { token: null });
  status(await usable(), 200, 'a fresh reset link is good');
  status(await anon.post('/auth/reset-password', { token: reset, password: third }, { token: null }), 200, 'the emailed link resets the password');
  status(await anon.post('/auth/reset-password', { token: reset, password: third }, { token: null }), 400, 'the reset link works only once');
  status(await usable(), 400, 'and reopening it says it has expired');
  const [two, twoRes] = await signIn(third);
  status(twoRes, 200, 'the reset password signs in');
  const signedOut = new Client('x'); signedOut.cookies = new Map(two.cookies); signedOut.csrf = two.csrf;
  check('logout succeeds', (await two.post('/auth/logout')).status < 300);
  status(await signedOut.post('/auth/refresh', {}, { token: null }), 401, 'the signed-out session cannot be refreshed');
  const [three] = await signIn(third);
  status(await three.post('/me/delete', { password: 'wrong-password-1' }), 400, 'deleting the account needs the password');
  status(await three.post('/me/delete', { password: third }), 204, 'the account is deleted');
  status((await signIn(third))[1], 401, 'and can no longer sign in');

  section('Screens (frontend URLs)');
  const chart = (await m.get('/dashboards/organization')).json;
  const days = (chart.data ?? chart).dailyOrders;
  check('dashboard chart has one labelled bar for each of the last 10 days', days.length === 10 && days.every((d) => d.day));
  const pages = ['/login', '/register', '/register/organization', '/forgot-password', '/dashboard', '/products', '/orders', '/shipments', '/returns', '/claims', '/reports', '/organizations', '/categories', '/batches', '/boms', '/production', '/price-tiers', '/addresses', '/reviews', '/tracking', '/marketplace', '/notifications', '/cart', '/', '/inventory', '/listings', '/chat', '/account', '/verify-email', '/reset-password'];
  for (const p of pages) { const res = await new Client('x').raw('GET', p, undefined, { base: BASE, token: null }); check(`page ${p}`, res.status === 200 || (res.status >= 300 && res.status < 400), String(res.status)); }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log(failures.map((f) => ` - ${f}`).join('\n')); process.exitCode = 1; }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
