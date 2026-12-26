import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BlobsServer } from "@netlify/blobs/server";
import sharp from "sharp";

for (const name of Object.keys(process.env)) if (/^(SUPABASE|R2)_/.test(name)) delete process.env[name];
const { default: admin } = await import("../functions/admin.mjs");
const { staticProducts } = await import("./catalog-products.mjs");

let server;
let directory;
let photo;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), "admin-501-"));
  server = new BlobsServer({ directory, token: "prueba" });
  const { port } = await server.start();
  const url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: "prueba", token: "prueba" })).toString("base64");
  photo = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#456" } }).png().toBuffer();
});
after(async () => { await server.stop(); await rm(directory, { recursive: true, force: true }); });

const base = "http://localhost:5173/.netlify/functions/admin?action=";
async function call(action, body) {
  const response = await admin(new Request(base + action, body ? { method: "POST", body: JSON.stringify(body) } : {}));
  return { status: response.status, ...await response.json() };
}
async function upload() {
  const response = await admin(new Request(`${base}upload`, { method: "POST", headers: { "Content-Type": "image/png" }, body: photo }));
  return (await response.json()).id;
}
const draft = async (reference, changes = {}) => ({ name: `Prenda ${reference}`, reference, brand: "501", category: "Jeans", gender: "Mujer", imageIds: [await upload()], minimum: 1, sizes: ["M"], colors: ["Negro"], description: "", ...changes });
const find = async (reference) => (await call("list")).products.find((item) => item.reference === reference);
const edit = async (reference, changes) => {
  const { products, version } = await call("list");
  const product = products.find((item) => item.reference === reference);
  return call("update", { originalReference: reference, version, product: { ...product, images: product.images ?? [product.image], ...changes } });
};
const promote = async (productReference, changes = {}) => call("promotion-save", { version: (await call("promotions")).version, promotion: { title: productReference, label: "", description: "", productReference, placement: "banner", active: true }, ...changes });
const promotionOf = async (title) => (await call("promotions")).promotions.find((item) => item.title === title);

test("publicar una referencia existente exige confirmar el reemplazo", async () => {
  await call("publish", { products: [await draft("REP-1")] });
  const again = await draft("REP-1", { name: "Otra" });
  const refused = await call("publish", { products: [again] });
  assert.deepEqual([refused.status, refused.code, refused.references], [409, "existing", ["REP-1"]]);
  assert.equal((await find("REP-1")).name, "Prenda REP-1");
  assert.equal((await call("publish", { products: [again], replace: ["REP-1"] })).status, 200);
  assert.equal((await find("REP-1")).name, "Otra");
});

test("tallas y colores vacíos quedan por confirmar y se limpian los repetidos", async () => {
  await call("publish", { products: [await draft("TAL-1", { sizes: [], colors: [] }), await draft("TAL-2", { sizes: [" M ", "m", ""], colors: ["Azul marino"] })] });
  const [empty, filled] = [await find("TAL-1"), await find("TAL-2")];
  assert.deepEqual([empty.sizes, empty.colors, filled.sizes, filled.colors], [[], [], ["M"], ["Azul marino"]]);
});

test("la promoción sigue a la prenda renombrada y se pausa al eliminarla", async () => {
  await call("publish", { products: [await draft("PRO-1")] });
  await promote("PRO-1");
  assert.equal((await edit("PRO-1", { reference: "PRO-2" })).promotions, 1);
  assert.equal((await promotionOf("PRO-1")).productReference, "PRO-2");
  assert.equal((await call("delete", { originalReference: "PRO-2", version: (await call("list")).version })).promotions, 1);
  assert.equal((await promotionOf("PRO-1")).active, false);
  assert.equal(await find("PRO-2"), undefined);
});

test("una promoción puede pasar al primer lugar y no se activa sin prenda", async () => {
  await call("publish", { products: [await draft("ORD-1"), await draft("ORD-2")] });
  await promote("ORD-1");
  await promote("ORD-2");
  await promote("ORD-1", { promotion: await promotionOf("ORD-1"), first: true });
  assert.equal((await call("promotions")).promotions[0].title, "ORD-1");
  assert.equal((await promote("NO-EXISTE")).status, 400);
});

test("reutilizar la referencia de una prenda renombrada no repite el id", async () => {
  const [bundled] = staticProducts;
  await edit(bundled.reference, { reference: "REN-1" });
  await call("publish", { products: [await draft(bundled.reference)] });
  const ids = (await call("list")).products.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("editar o renombrar una prenda del catálogo incluido no cambia su lugar", async () => {
  const order = async () => (await call("list")).products.map((item) => item.id);
  const before = await order();
  await edit(staticProducts[9].reference, { minimum: 6 });
  await edit(staticProducts[12].reference, { reference: "LUGAR-1" });
  assert.deepEqual(await order(), before);
});

test("los errores indican qué producto y qué dato corregir", async () => {
  const long = await call("publish", { products: [await draft("ERR-1"), await draft("ERR-2", { name: "x".repeat(121) })] });
  assert.deepEqual([long.status, long.error], [400, "ERR-2: el nombre supera 120 caracteres."]);
  const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const missing = await call("publish", { products: [await draft("ERR-3", { imageIds: [id] })] });
  assert.deepEqual([missing.code, missing.ids], ["missing-photos", [id]]);
});

test("una versión vencida no guarda ni elimina", async () => {
  const { version } = await call("list");
  await call("publish", { products: [await draft("VER-1")] });
  const result = await call("delete", { originalReference: "VER-1", version });
  assert.deepEqual([result.status, result.code], [409, "version"]);
  assert.ok(await find("VER-1"));
});

test("fuera del equipo local exige la clave y el mismo origen", async (context) => {
  const previous = process.env.CATALOG_ADMIN_PASSWORD;
  context.after(() => { if (previous === undefined) delete process.env.CATALOG_ADMIN_PASSWORD; else process.env.CATALOG_ADMIN_PASSWORD = previous; });
  const status = async (headers) => (await admin(new Request("https://tienda.example/.netlify/functions/admin?action=list", { headers }))).status;
  delete process.env.CATALOG_ADMIN_PASSWORD;
  assert.equal(await status({}), 503);
  process.env.CATALOG_ADMIN_PASSWORD = "clave-de-prueba-larga";
  assert.equal(await status({}), 401);
  assert.equal(await status({ Authorization: "Bearer otra" }), 401);
  assert.equal(await status({ Authorization: "Bearer clave-de-prueba-larga" }), 200);
  assert.equal(await status({ Authorization: "Bearer clave-de-prueba-larga", Origin: "https://otro.example" }), 403);
});
