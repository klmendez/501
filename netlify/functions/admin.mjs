import { createHash, randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { authorizeAdmin } from "../lib/admin-auth.mjs";
import { catalogState, staticProducts, visibleProducts } from "../lib/catalog-products.mjs";
import { catalogStore } from "../lib/supabase.mjs";
import { deletePhoto, photoExists, publicPhotoUrl, r2PhotoId, savePhoto } from "../lib/photo-storage.mjs";
import { optimizedCatalogImage } from "../lib/catalog-image.mjs";
import { fail, json, readBody, writeOptions } from "../lib/http.mjs";
import { handleSales } from "../lib/sales.mjs";

const allowedCategories = new Set(["Jeans", "Chaquetas", "Camisas", "Conjuntos", "Buzos", "Bermudas", "Camisetas"]);
const allowedGenders = new Set(["Mujer", "Hombre", "Unisex"]);
const allowedBadges = new Set(["", "Nuevo", "Destacado", "Top ventas", "Exclusivo", "Pocas unidades"]);
const validPhotoId = (value) => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);
const photoIdFromUrl = (value) => {
  if (typeof value !== "string" || !value.startsWith("/.netlify/functions/photo?id=")) return null;
  const id = value.slice("/.netlify/functions/photo?id=".length);
  return validPhotoId(id) ? id : null;
};
const imageKeysIn = (products) => new Set(products.flatMap((product) => (product.images || [product.image]).map((url) => {
  const blobId = photoIdFromUrl(url);
  const storageId = r2PhotoId(url);
  return blobId ? `blob:${blobId}` : storageId ? `r2:${storageId}` : null;
}).filter(Boolean)));
const catalogVersion = (snapshot) => snapshot?.etag || createHash("sha256").update(JSON.stringify(snapshot?.data || [])).digest("hex");
const validPromotion = (item) => item && typeof item.title === "string" && item.title.trim().length > 0 && item.title.length <= 80
  && typeof item.label === "string" && item.label.length <= 40
  && typeof item.description === "string" && item.description.length <= 220
  && typeof item.productReference === "string" && /^[a-zA-Z0-9_-]{2,60}$/.test(item.productReference)
  && (item.placement === "banner" || item.placement === "destacado")
  && typeof item.active === "boolean";
const promotionStore = () => getStore({ name: "catalog-501-promotions", consistency: "strong" });

async function forEachLimited(items, limit, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

async function removeUnusedPhotos(before, after) {
  const retained = imageKeysIn(after);
  await forEachLimited([...imageKeysIn(before)].filter((key) => !retained.has(key)), 6, async (key) => {
    const [source, id] = key.split(":");
    try { await deletePhoto(id, source === "r2"); } catch (error) { console.error("No se pudo borrar una foto sin uso", id, error); }
  });
}

// Al renombrar un producto sus promociones lo siguen; al eliminarlo quedan pausadas.
async function syncPromotions(reference, nextReference) {
  const store = promotionStore();
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await store.getWithMetadata("items", { type: "json" });
    const current = Array.isArray(snapshot?.data) ? snapshot.data : [];
    const linked = current.filter((item) => item.productReference === reference).length;
    if (!linked) return 0;
    const next = current.map((item) => item.productReference !== reference ? item
      : nextReference ? { ...item, productReference: nextReference } : { ...item, active: false });
    if ((await store.set("items", JSON.stringify(next), writeOptions(snapshot))).modified) return linked;
  }
  throw new Error("Las promociones cambiaron varias veces seguidas.");
}

async function linkedPromotions(reference, nextReference) {
  try {
    return { promotions: await syncPromotions(reference, nextReference) };
  } catch (error) {
    console.error("No se pudieron actualizar las promociones de", reference, error);
    return { promotions: 0, warning: "El producto se guardó, pero no se actualizaron sus promociones. Revísalas." };
  }
}

const cleanList = (values) => {
  const seen = new Set();
  return (Array.isArray(values) ? values : []).filter((value) => typeof value === "string").map((value) => value.trim().slice(0, 40))
    .filter((value) => value && !seen.has(value.toLowerCase()) && seen.add(value.toLowerCase())).slice(0, 30);
};
const cleanMinimum = (value) => Math.min(9999, Math.max(1, Math.trunc(Number(value)) || 1));

function productProblem(item) {
  if (!item || typeof item !== "object") return "los datos no son válidos";
  if (typeof item.name !== "string" || !item.name.trim()) return "falta el nombre";
  if (item.name.length > 120) return "el nombre supera 120 caracteres";
  if (typeof item.reference !== "string" || !/^[a-zA-Z0-9_-]{2,60}$/.test(item.reference)) return "la referencia debe tener de 2 a 60 letras sin tilde, números o guiones";
  if (typeof item.brand !== "string" || item.brand.length > 80) return "la marca supera 80 caracteres";
  if (!allowedCategories.has(item.category)) return "la categoría no es válida";
  if (!allowedGenders.has(item.gender)) return "el género no es válido";
  if (item.badge !== undefined && !allowedBadges.has(item.badge)) return "la etiqueta no es válida";
  if (item.description !== undefined && (typeof item.description !== "string" || item.description.length > 1000)) return "la descripción supera 1000 caracteres";
  return null;
}
function photosProblem(photos, valid) {
  if (!Array.isArray(photos) || !photos.length) return "falta una foto";
  if (photos.length > 20) return "tiene más de 20 fotos";
  return photos.every(valid) ? null : "hay una foto no válida";
}
const productFields = (item) => ({
  name: item.name.trim(),
  reference: item.reference,
  brand: item.brand.trim() || "501",
  category: item.category,
  gender: item.gender,
  minimum: cleanMinimum(item.minimum),
  // Una lista vacía significa "por confirmar" en la tienda.
  sizes: cleanList(item.sizes),
  colors: cleanList(item.colors),
  description: item.description?.trim() || "",
  badge: item.badge || undefined,
});

async function uploadPhoto(request) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(request.headers.get("content-type"))) return fail(415, "Formato no permitido.");
  const data = await request.arrayBuffer();
  if (data.byteLength === 0) return fail(400, "La foto está vacía.");
  if (data.byteLength > 3_000_000) return fail(413, "La foto supera 3 MB.");
  let optimized;
  try {
    optimized = await optimizedCatalogImage(Buffer.from(data));
  } catch {
    return fail(415, "No se pudo procesar la foto.");
  }
  const id = randomUUID();
  return json({ id, url: await savePhoto(id, optimized, "image/webp") });
}

async function publishProducts(request) {
  const { data: incoming, response } = await readBody(request, 500_000);
  if (response) return response;
  if (!Array.isArray(incoming.products) || !incoming.products.length) return fail(400, "No hay productos para publicar.");
  if (incoming.products.length > 100) return fail(400, "Publica máximo 100 productos a la vez.");
  for (const [index, item] of incoming.products.entries()) {
    const problem = productProblem(item) || photosProblem(item.imageIds, validPhotoId);
    if (problem) return fail(400, `${typeof item?.reference === "string" && item.reference || `Producto ${index + 1}`}: ${problem}.`);
  }
  const references = incoming.products.map((item) => item.reference);
  if (new Set(references).size !== references.length) return fail(400, "Hay referencias repetidas en el lote.");

  const catalog = catalogStore();
  const snapshot = await catalog.getWithMetadata("products", { type: "json" });
  const state = catalogState(snapshot?.data);
  const existing = state.products;

  const replace = new Set(Array.isArray(incoming.replace) ? incoming.replace : []);
  const conflicts = visibleProducts(snapshot?.data).filter((item) => references.includes(item.reference) && !replace.has(item.reference));
  if (conflicts.length) {
    return fail(409, `Ya existen en la tienda: ${conflicts.map((item) => item.reference).join(", ")}.`, { code: "existing", references: conflicts.map((item) => item.reference) });
  }

  const missing = [];
  await forEachLimited(new Set(incoming.products.flatMap((item) => item.imageIds)), 8, async (id) => {
    if (!await photoExists(id)) missing.push(id);
  });
  if (missing.length) return fail(400, "Faltaban fotos del lote. Vuelve a publicar para subirlas de nuevo.", { code: "missing-photos", ids: missing });

  const staticByReference = new Map(staticProducts.map((item) => [item.reference, item]));
  const oldByReference = new Map(existing.map((item) => [item.reference, item]));
  const idOwner = new Map(existing.map((item) => [item.id, item.reference]));
  let nextId = Math.max(1000, ...[...existing, ...staticProducts].map((item) => Number(item.id) || 0)) + 1;
  const idFor = (reference) => {
    const old = oldByReference.get(reference);
    if (old) return old.id;
    // Un producto renombrado conserva el id del catálogo incluido; no se reutiliza.
    const bundled = staticByReference.get(reference);
    return bundled && !idOwner.has(bundled.id) ? bundled.id : nextId++;
  };
  const prepared = incoming.products.map((item) => {
    const images = item.imageIds.map(publicPhotoUrl);
    return { id: idFor(item.reference), ...productFields(item), image: images[0], images };
  });
  const updated = [...prepared, ...existing.filter((item) => !references.includes(item.reference))];
  const next = { products: updated, deletedReferences: state.deletedReferences.filter((reference) => !references.includes(reference)) };
  const result = await catalog.set("products", JSON.stringify(next), writeOptions(snapshot));
  if (!result.modified) return fail(409, "El catálogo cambió mientras publicabas. Inténtalo de nuevo.", { code: "version" });
  await removeUnusedPhotos(existing, updated);
  return json({ count: prepared.length });
}

async function changeProduct(request, action) {
  const { data: incoming, response } = await readBody(request, 50_000);
  if (response) return response;
  if (typeof incoming.originalReference !== "string" || typeof incoming.version !== "string") return fail(400, "Falta la referencia o versión del catálogo.");

  const catalog = catalogStore();
  const snapshot = await catalog.getWithMetadata("products", { type: "json" });
  if (catalogVersion(snapshot) !== incoming.version) return fail(409, "El catálogo cambió. Recarga la lista antes de guardar.", { code: "version" });
  const state = catalogState(snapshot?.data);
  const existing = state.products;
  const visible = visibleProducts(snapshot?.data);
  const original = visible.find((item) => item.reference === incoming.originalReference);
  if (!original) return fail(404, "Producto no encontrado.");
  const hidden = [...new Set([...state.deletedReferences, incoming.originalReference])];

  let updated;
  if (action === "delete") {
    updated = { products: existing.filter((item) => item.reference !== incoming.originalReference), deletedReferences: hidden };
  } else {
    const item = incoming.product;
    const problem = productProblem(item) || photosProblem(item.images, (url) => typeof url === "string");
    if (problem) return fail(400, `No se guardó: ${problem}.`);
    if (item.reference !== incoming.originalReference && visible.some((current) => current.reference === item.reference)) {
      return fail(409, "Ya existe un producto con esa referencia.", { code: "existing", references: [item.reference] });
    }
    const allowedExisting = new Set(original.images?.length ? original.images : [original.image]);
    for (const url of new Set(item.images)) {
      if (allowedExisting.has(url)) continue;
      const storageId = r2PhotoId(url);
      const blobId = photoIdFromUrl(url);
      if (!storageId && !blobId) return fail(400, "La foto no pertenece a este producto.");
      if (!await photoExists(storageId || blobId, Boolean(storageId))) return fail(400, "Falta una foto. Vuelve a subirla.", { code: "missing-photos" });
    }
    const prepared = { ...original, ...productFields(item), image: item.images[0], images: item.images };
    // Se edita en su lugar para no alterar el orden de los productos subidos.
    const position = existing.findIndex((current) => current.reference === incoming.originalReference);
    updated = {
      products: position < 0 ? [prepared, ...existing] : existing.map((current, index) => index === position ? prepared : current),
      deletedReferences: hidden.filter((reference) => reference !== item.reference),
    };
  }
  const result = await catalog.set("products", JSON.stringify(updated), writeOptions(snapshot));
  if (!result.modified) return fail(409, "El catálogo cambió. Recarga la lista antes de guardar.", { code: "version" });
  await removeUnusedPhotos(existing, updated.products);
  const nextReference = action === "delete" ? null : incoming.product.reference;
  return json({ ok: true, ...(nextReference === incoming.originalReference ? {} : await linkedPromotions(incoming.originalReference, nextReference)) });
}

async function changePromotion(request, action) {
  const { data: incoming, response } = await readBody(request, 10_000);
  if (response) return response;
  const store = promotionStore();
  const snapshot = await store.getWithMetadata("items", { type: "json" });
  const current = Array.isArray(snapshot?.data) ? snapshot.data : [];
  if ((snapshot ? catalogVersion(snapshot) : null) !== (incoming.version ?? null)) return fail(409, "Las promociones cambiaron en otra ventana. Ya cargamos la lista nueva; inténtalo otra vez.", { code: "version" });
  let next;
  if (action === "promotion-delete") {
    if (!current.some((item) => item.id === incoming.id)) return fail(404, "Promoción no encontrada.");
    next = current.filter((item) => item.id !== incoming.id);
  } else {
    if (!validPromotion(incoming.promotion)) return fail(400, "Revisa los datos de la promoción.");
    const item = incoming.promotion;
    const productCatalog = await catalogStore().get("products", { type: "json" });
    // Una campaña pausada puede guardarse aunque su producto ya no exista.
    if (item.active && !visibleProducts(productCatalog).some((product) => product.reference === item.productReference)) return fail(400, "Elige un producto publicado en la tienda.");
    const known = current.some((promotion) => promotion.id === item.id);
    const prepared = { id: known ? item.id : randomUUID(), title: item.title.trim(), label: item.label.trim(), description: item.description.trim(), productReference: item.productReference, placement: item.placement, active: item.active };
    // La tienda respeta este orden: la primera campaña activa es la que se ve.
    next = known && !incoming.first
      ? current.map((promotion) => promotion.id === item.id ? prepared : promotion)
      : [prepared, ...current.filter((promotion) => promotion.id !== prepared.id)];
    if (next.length > 24) return fail(400, "Puedes guardar hasta 24 promociones.");
  }
  const result = await store.set("items", JSON.stringify(next), writeOptions(snapshot));
  if (!result.modified) return fail(409, "Las promociones cambiaron en otra ventana. Ya cargamos la lista nueva; inténtalo otra vez.", { code: "version" });
  return json({ ok: true });
}

async function handle(request) {
  const action = new URL(request.url).searchParams.get("action");
  if (request.method === "GET") {
    if (action === "status") return json({ ok: true });
    if (action === "list") {
      const snapshot = await catalogStore().getWithMetadata("products", { type: "json" });
      return json({ products: visibleProducts(snapshot?.data), version: catalogVersion(snapshot) });
    }
    if (action === "promotions") {
      const snapshot = await promotionStore().getWithMetadata("items", { type: "json" });
      return json({ promotions: Array.isArray(snapshot?.data) ? snapshot.data : [], version: snapshot ? catalogVersion(snapshot) : null });
    }
  }
  if (request.method === "POST") {
    if (action === "upload") return uploadPhoto(request);
    if (action === "publish") return publishProducts(request);
    if (action === "update" || action === "delete") return changeProduct(request, action);
    if (action === "promotion-save" || action === "promotion-delete") return changePromotion(request, action);
  }
  return await handleSales(request, action) ?? fail(404, "Ruta no encontrada.");
}

export default async (request) => {
  const denied = authorizeAdmin(request);
  if (denied) return denied;
  try {
    return await handle(request);
  } catch (error) {
    console.error("Error del administrador", error);
    const setup = /^(Configura|Falta la tabla|R2_PUBLIC_URL|SUPABASE_URL)/.test(error?.message) ? error.message : null;
    return fail(500, setup || "El almacén de datos no respondió. Espera un momento e inténtalo otra vez.");
  }
};
