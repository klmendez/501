import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getStore } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";

for (const name of Object.keys(process.env)) if (/^(SUPABASE|R2)_/.test(name)) delete process.env[name];
const { default: admin } = await import("../functions/admin.mjs");
const { default: catalog } = await import("../functions/catalog.mjs");
const { bogotaDay } = await import("./sales.mjs");

let server;
let gateway;
let rejected = 0;
let directory;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), "ventas-501-"));
  server = new BlobsServer({ directory, token: "prueba" });
  const { port } = await server.start();
  // El servidor local no entrega la versión (etag) al leer, así que nunca detecta choques.
  // Este intermediario la agrega y atiende de a una petición, como el servicio publicado.
  let queue = Promise.resolve();
  const versions = new Map();
  gateway = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    queue = queue.then(async () => {
      const { host, connection, "content-length": length, "if-match": match, "if-none-match": noneMatch, ...headers } = request.headers;
      const version = versions.get(request.url);
      const isWrite = request.method === "PUT";
      if (isWrite && (match && match !== version || noneMatch === "*" && version)) { rejected++; response.writeHead(412).end(); return; }
      const result = await fetch(`http://localhost:${port}${request.url}`, { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
      if (isWrite && result.ok) versions.set(request.url, `"${randomUUID()}"`);
      const etag = versions.get(request.url);
      response.writeHead(result.status, { ...Object.fromEntries(result.headers), ...etag && { etag } });
      response.end(Buffer.from(await result.arrayBuffer()));
    }).catch(() => response.writeHead(500).end());
  });
  await new Promise((resolve) => gateway.listen(0, resolve));
  const url = `http://localhost:${gateway.address().port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: "prueba", token: "prueba" })).toString("base64");
});
after(async () => { gateway.closeAllConnections(); gateway.close(); await server.stop(); await rm(directory, { recursive: true, force: true }); });

const call = async (action, body) => {
  const response = await admin(new Request(`http://localhost:5173/.netlify/functions/admin?action=${action}`, body ? { method: "POST", body: JSON.stringify(body) } : {}));
  return { status: response.status, ...await response.json() };
};
const cash = (amount, extra = {}) => ({ method: "Efectivo", amount, ...extra });
const order = (changes = {}) => ({ requestId: randomUUID(), items: [{ name: "Camiseta", price: 45000, quantity: 2, size: "M" }], payment: cash(90000), ...changes });
const today = bogotaDay(Date.now());
const tomorrow = bogotaDay(Date.now() + 86_400_000);
const book = () => call(`sales&from=${today}&until=${tomorrow}`);
const paid = (sale) => sale.payments.reduce((sum, payment) => sum + payment.amount, 0);

test("una venta genérica solo necesita el precio", async () => {
  const { status, sale } = await call("sale-create", order({ items: [{ price: 50000, quantity: 1 }], payment: cash(50000, { received: 60000 }) }));
  assert.equal(status, 200);
  assert.match(sale.number, /^\d{4}-\d{3}$/);
  assert.deepEqual([sale.items[0].name, sale.total, sale.customer, sale.payments[0].received], ["Prenda", 50000, null, 60000]);
});

test("el servidor calcula el total con descuento y envío", async () => {
  const { sale } = await call("sale-create", order({ discount: 10000, delivery: { address: "Calle 5 # 3-20", cost: 8000 }, total: 1, payment: { method: "Tarjeta", amount: 88000 } }));
  assert.deepEqual([sale.subtotal, sale.total], [90000, 88000]);
});

test("rechaza datos de dinero, cliente o envío incorrectos", async () => {
  const cases = [
    [{ items: [] }, /al menos una prenda/], [{ items: [{ name: "Jean", price: 0, quantity: 1 }] }, /Falta el precio de Jean/],
    [{ items: [{ name: "Jean", price: 100.5, quantity: 1 }] }, /precio/], [{ items: [{ name: "Jean", price: 100, quantity: -1 }] }, /cantidad/],
    [{ discount: 90001 }, /descuento/], [{ payment: cash(90001) }, /supera el saldo/], [{ payment: { method: "Cheque", amount: 90000 } }, /cómo pagó/],
    [{ delivery: { address: "", cost: 0 } }, /dirección/], [{ customer: { name: "Ana", phone: "123" } }, /10 dígitos/], [{ payment: null }, /nombre del cliente/],
    [{ customer: { name: "Ana", email: "ana@" } }, /correo/],
    [{ customer: { email: "ana@example.com" } }, /nombre del cliente/],
  ];
  for (const [changes, message] of cases) {
    const result = await call("sale-create", order(changes));
    assert.equal(result.status, 400);
    assert.match(result.error, message);
  }
});

test("guarda el correo opcional y lo recupera para reutilizar el cliente", async () => {
  const customer = { name: "Ana Pérez", phone: "3011234567", email: "ana@example.com" };
  const { status, sale } = await call("sale-create", order({ customer: { ...customer, email: ` ${customer.email} ` } }));
  assert.equal(status, 200);
  assert.deepEqual(sale.customer, customer);
  const listed = await book();
  assert.deepEqual(listed.sales.find((item) => item.number === sale.number)?.customer, customer);
  assert.deepEqual(listed.customers.find((item) => item.phone === customer.phone), customer);
});

test("crea, selecciona y desactiva vendedores conservando las ventas", async () => {
  const id = randomUUID();
  const saved = await call("seller-save", { id, name: "Vendedor de prueba", active: true });
  assert.equal(saved.status, 200);
  assert.equal((await call("seller-save", { id: randomUUID(), name: "Véndedor de prueba", active: true })).status, 409);
  const data = order({ sellerId: id });
  const { sale } = await call("sale-create", data);
  assert.deepEqual(sale.seller, { id, name: "Vendedor de prueba" });
  const renamed = await call("seller-save", { id, name: "Vendedor retirado", active: false, update: true });
  assert.deepEqual(renamed.sellers.find((seller) => seller.id === id), { id, name: "Vendedor retirado", active: false });
  assert.equal((await call("sale-create", order({ sellerId: id }))).status, 400);
  assert.deepEqual((await call("sale-create", data)).sale, sale);
  const listed = await book();
  assert.deepEqual(listed.sales.find((item) => item.number === sale.number).seller, sale.seller);
  assert.equal(listed.sellers.find((seller) => seller.id === id).active, false);
});

test("cuenta completa con cédula conserva el total sin inventar prendas", async () => {
  const id = randomUUID();
  await call("seller-save", { id, name: "Caja de prueba", active: true });
  const customer = { name: "Cliente de prueba", phone: "3021234567", document: "123.456 789", email: "prueba@example.com" };
  const account = order({ sellerId: id, items: [], accountAmount: 55000, customer, payment: cash(20000) });
  assert.equal((await call("sale-create", { ...account, customer: { ...customer, document: "AB12" } })).status, 400);
  assert.equal((await call("sale-create", { ...account, items: [{ price: 50000, quantity: 1 }] })).status, 400);
  const { status, sale } = await call("sale-create", account);
  assert.equal(status, 200);
  assert.deepEqual([sale.total, sale.accountAmount, sale.items.length, sale.customer.document], [55000, 55000, 0, "123456789"]);
  const listed = await book();
  assert.ok(listed.pending.some((item) => item.number === sale.number));
  assert.deepEqual(listed.customers.find((item) => item.document === "123456789"), sale.customer);
  const report = await call(`sales&from=${today}&until=${tomorrow}&report=1`);
  assert.deepEqual(report.customers, []);
  assert.ok(report.sales.some((item) => item.number === sale.number));
});

test("guarda la configuración de caja y recuerda su precio por categoría", async () => {
  const category = { id: "jeans", name: "Denim", price: 75000, image: "/caja/jeans.webp" };
  const saved = await call("sale-category-save", category);
  assert.equal(saved.status, 200);
  assert.equal((await call("sale-category-save", { ...category, image: "//example.com/a.png" })).status, 400);
  await call("sale-create", order({ items: [{ categoryId: "jeans", name: "Denim", price: 80000, quantity: 1 }], payment: cash(80000) }));
  const listed = await book();
  assert.equal(listed.categories.jeans.price, 75000);
  assert.equal(listed.categoryPrices.jeans, 80000);
  assert.equal(listed.categories.jeans.image, category.image);
});

test("repetir el envío de una venta o un pago no los duplica", async () => {
  const data = order({ customer: { name: "Luis", phone: "+57 300 123 4567" }, payment: cash(20000) });
  const [first, second] = [await call("sale-create", data), await call("sale-create", data)];
  assert.equal(first.sale.number, second.sale.number);
  assert.equal(first.sale.customer.phone, "3001234567");
  const payment = { number: first.sale.number, requestId: randomUUID(), payment: cash(30000) };
  await call("sale-payment", payment);
  assert.equal(paid((await call("sale-payment", payment)).sale), 50000);
});

test("los abonos completan el saldo sin superarlo", async () => {
  const { sale } = await call("sale-create", order({ customer: { name: "Marta" }, payment: null }));
  const isPending = async () => (await book()).pending.some((item) => item.number === sale.number);
  assert.equal(await isPending(), true);
  const pay = (amount) => call("sale-payment", { number: sale.number, requestId: randomUUID(), payment: { method: "Transferencia", amount } });
  assert.equal((await pay(90001)).status, 400);
  await pay(40000);
  assert.equal(await isPending(), true);
  await pay(50000);
  assert.equal(await isPending(), false);
  assert.match((await pay(1)).error, /ya está pagada/);
});

test("anular devuelve lo pagado por cada método y conserva la venta", async () => {
  const { sale } = await call("sale-create", order({ customer: { name: "Rosa" }, payment: cash(30000) }));
  await call("sale-payment", { number: sale.number, requestId: randomUUID(), payment: { method: "Transferencia", amount: 60000 } });
  const cancelled = (await call("sale-cancel", { number: sale.number, requestId: randomUUID() })).sale;
  assert.equal(paid(cancelled), 0);
  assert.deepEqual(cancelled.payments.slice(2).map((item) => [item.method, item.amount]), [["Efectivo", -30000], ["Transferencia", -60000]]);
  assert.equal((await call("sale-cancel", { number: sale.number, requestId: randomUUID() })).sale.payments.length, 4);
  assert.match((await call("sale-payment", { number: sale.number, requestId: randomUUID(), payment: cash(1) })).error, /anulada/);
  assert.ok((await book()).sales.some((item) => item.number === sale.number && item.cancelledAt));
});

test("ventas simultáneas reciben números distintos y no se pierden", async () => {
  const before = (await book()).sales.length;
  const results = await Promise.all(Array.from({ length: 4 }, () => call("sale-create", order())));
  assert.deepEqual(results.map((item) => item.status), [200, 200, 200, 200]);
  assert.equal(new Set(results.map((item) => item.sale.number)).size, 4);
  assert.equal((await book()).sales.length, before + 4);
  assert.ok(rejected > 0, "la prueba debe provocar choques reales");
});

test("un abono de hoy a una venta de otro mes cuenta hoy", async () => {
  const old = { requestId: randomUUID(), number: "2001-001", createdAt: "2020-01-15T15:00:00.000Z", items: [{ name: "Jean", price: 80000, quantity: 1, size: "", color: "", reference: null }], subtotal: 80000, discount: 0, delivery: null, total: 80000, customer: { name: "Pedro", phone: "" }, payments: [], cancelledAt: null };
  await getStore({ name: "catalog-501-sales", consistency: "strong" }).setJSON("2020-01", { sales: [old] });
  assert.ok((await book()).pending.some((item) => item.number === old.number));
  assert.ok(!(await book()).sales.some((item) => item.number === old.number));
  await call("sale-payment", { number: old.number, requestId: randomUUID(), payment: cash(80000) });
  assert.ok((await book()).sales.some((item) => item.number === old.number));
});

test("recuerda el último precio y no lo publica en la tienda", async () => {
  await call("sale-create", order({ items: [{ name: "Camiseta Jordan 23", reference: "501-CAM-101", price: 77777, quantity: 1 }], payment: cash(77777) }));
  assert.equal((await book()).prices["501-CAM-101"], 77777);
  const published = await (await catalog(new Request("http://localhost:5173/.netlify/functions/catalog"))).text();
  assert.ok(!published.includes("77777"));
});

test("el día de la venta se calcula con la hora de Colombia", () => {
  assert.equal(bogotaDay("2026-12-27T04:59:00Z"), "2026-12-26");
  assert.equal(bogotaDay("2026-12-27T05:00:00Z"), "2026-12-27");
});

test("las ventas exigen la clave fuera del equipo local", async (context) => {
  const previous = process.env.CATALOG_ADMIN_PASSWORD;
  context.after(() => { if (previous === undefined) delete process.env.CATALOG_ADMIN_PASSWORD; else process.env.CATALOG_ADMIN_PASSWORD = previous; });
  process.env.CATALOG_ADMIN_PASSWORD = "clave-de-prueba-larga";
  const response = await admin(new Request(`https://tienda.example/.netlify/functions/admin?action=sales&from=${today}&until=${tomorrow}`));
  assert.equal(response.status, 401);
});
