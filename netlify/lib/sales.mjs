import { getStore } from "@netlify/blobs";
import { fail, json, readBody, writeOptions } from "./http.mjs";

// Las ventas se guardan en un documento por mes ("2026-12"). El número de venta
// lleva el año y mes ("2612-001"), así que basta para encontrar su documento.
const MAX_MONEY = 100_000_000;
const methods = new Set(["Efectivo", "Transferencia", "Tarjeta"]);
const salesStore = () => getStore({ name: "catalog-501-sales", consistency: "strong" });
const settingsKey = "settings";
const categoryIds = new Set(["camisetas", "jeans", "camisas", "buzos", "bermudas", "chaquetas", "conjuntos", "gorras", "accesorios"]);

// Colombia no cambia de hora: siempre es UTC-5.
export const bogotaDay = (date) => new Date(new Date(date).getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
const isMoney = (value, minimum = 0) => Number.isSafeInteger(value) && value >= minimum && value <= MAX_MONEY;
const isId = (value) => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);
const text = (value, limit) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
const paidOf = (sale) => sale.payments.reduce((sum, payment) => sum + payment.amount, 0);
const byName = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const readSettings = async (store) => await store.get(settingsKey, { type: "json" }) ?? { sellers: [], categories: {} };

async function changeSettings(request, change) {
  const { data, response } = await readBody(request, 8_000);
  if (response) return response;
  const store = salesStore();
  for (let attempt = 0; attempt < 6; attempt++) {
    const snapshot = await store.getWithMetadata(settingsKey, { type: "json" });
    const settings = snapshot?.data ?? { sellers: [], categories: {} };
    const result = change(settings, data);
    if (result.response) return result.response;
    if (!result.settings || (await store.set(settingsKey, JSON.stringify(result.settings), writeOptions(snapshot))).modified) return json(result.settings ?? settings);
  }
  return fail(409, "La configuración cambió. Inténtalo de nuevo.");
}

function saveSeller(settings, input) {
  const name = text(input.name, 80);
  if (!name || !isId(input.id) || typeof input.active !== "boolean") return { response: fail(400, "Revisa el nombre del vendedor.") };
  const same = settings.sellers.find((seller) => seller.id === input.id);
  if (!same && input.update) return { response: fail(404, "Vendedor no encontrado.") };
  if (same && !input.update) return {};
  const duplicate = settings.sellers.find((seller) => seller.id !== input.id && byName(seller.name) === byName(name));
  if (duplicate) return { response: fail(409, "Ya hay un vendedor con ese nombre.") };
  const seller = { id: input.id, name, active: input.active };
  return { settings: { ...settings, sellers: same ? settings.sellers.map((item) => item.id === seller.id ? seller : item) : [...settings.sellers, seller] } };
}

function saveCategory(settings, input) {
  const name = text(input.name, 60);
  const image = text(input.image, 2048);
  if (!categoryIds.has(input.id) || !name || !isMoney(input.price)) return { response: fail(400, "Revisa el nombre y el precio de la categoría.") };
  if (image && !/^\/(?!\/)[^\s]+$|^https:\/\/[^\s]+$/i.test(image)) return { response: fail(400, "Revisa la foto de la categoría.") };
  return { settings: { ...settings, categories: { ...settings.categories, [input.id]: { name, price: input.price, image } } } };
}

function readPayment(input, limit, id) {
  if (!input || !methods.has(input.method)) return { problem: "Elige cómo pagó." };
  if (!isMoney(input.amount, 1)) return { problem: "Escribe un valor de pago válido." };
  if (input.amount > limit) return { problem: "El pago supera el saldo de la venta." };
  const payment = { id, at: new Date().toISOString(), amount: input.amount, method: input.method };
  if (input.method === "Efectivo" && isMoney(input.received) && input.received > input.amount) payment.received = input.received;
  return { payment };
}

function readSale(input) {
  if (!isId(input.requestId)) return { problem: "Falta el identificador de la venta." };
  const accountAmount = input.accountAmount ?? 0;
  if (input.accountAmount != null && !isMoney(input.accountAmount, 1)) return { problem: "Escribe el valor de la cuenta completa." };
  if (!Array.isArray(input.items) || (!input.items.length && !accountAmount)) return { problem: "Agrega al menos una prenda." };
  if (accountAmount && input.items.length) return { problem: "Registra la cuenta completa sin prendas." };
  if (input.items.length > 60) return { problem: "Una venta admite hasta 60 líneas." };
  const items = [];
  for (const [index, item] of input.items.entries()) {
    const name = text(item?.name, 120) || "Prenda";
    if (!isMoney(item?.price, 1)) return { problem: `Falta el precio de ${name} (línea ${index + 1}).` };
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) return { problem: `Revisa la cantidad de ${name}.` };
    items.push({
      name, price: item.price, quantity: item.quantity, size: text(item.size, 40), color: text(item.color, 40),
      reference: typeof item.reference === "string" && /^[a-zA-Z0-9_-]{2,60}$/.test(item.reference) ? item.reference : null,
      ...(categoryIds.has(item.categoryId) && { categoryId: item.categoryId }),
    });
  }
  const subtotal = accountAmount || items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = input.discount ?? 0;
  if (!isMoney(discount) || discount > subtotal) return { problem: "El descuento no puede superar el valor de las prendas." };

  let delivery = null;
  if (input.delivery) {
    delivery = { address: text(input.delivery.address, 200), cost: input.delivery.cost ?? 0 };
    if (!delivery.address) return { problem: "Escribe la dirección del envío." };
    if (!isMoney(delivery.cost)) return { problem: "Revisa el valor del envío." };
  }
  const total = subtotal - discount + (delivery?.cost ?? 0);
  if (!isMoney(total, 1)) return { problem: "El total de la venta no es válido." };

  const name = text(input.customer?.name, 120);
  const phone = text(input.customer?.phone, 20).replace(/\D/g, "").replace(/^57(?=3\d{9}$)/, "");
  const email = typeof input.customer?.email === "string" ? input.customer.email.trim() : "";
  const document = typeof input.customer?.document === "string" ? input.customer.document.trim().replace(/[.\s-]/g, "") : "";
  if (phone && !/^3\d{9}$/.test(phone)) return { problem: "El celular debe tener 10 dígitos y empezar por 3." };
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { problem: "Revisa el correo del cliente." };
  if (document && !/^\d{1,15}$/.test(document)) return { problem: "Escribe la cédula del cliente en números." };
  if ((phone || email || document) && !name) return { problem: "Escribe el nombre del cliente." };

  const payments = [];
  if (input.payment) {
    const { problem, payment } = readPayment(input.payment, total, input.requestId);
    if (problem) return { problem };
    payments.push(payment);
  }
  if (!name && (payments[0]?.amount ?? 0) < total) return { problem: "Para dejar un saldo pendiente, escribe el nombre del cliente." };
  return { sale: { requestId: input.requestId, items, ...(accountAmount && { accountAmount }), subtotal, discount, delivery, total, customer: name ? { name, phone, ...(email && { email }), ...(document && { document }) } : null, payments, cancelledAt: null } };
}

// Lee, cambia y guarda el mes; si otra ventana guardó antes, vuelve a intentarlo con lo nuevo.
async function changeMonth(month, change) {
  const store = salesStore();
  for (let attempt = 0; attempt < 6; attempt++) {
    const snapshot = await store.getWithMetadata(month, { type: "json" });
    const { response, sales, sale } = change(snapshot?.data?.sales ?? []);
    if (response) return response;
    if (!sales || (await store.set(month, JSON.stringify({ sales }), writeOptions(snapshot))).modified) return json({ sale });
  }
  return fail(409, "Se están guardando otras ventas. Inténtalo de nuevo.");
}

async function createSale(request) {
  const { data, response } = await readBody(request, 60_000);
  if (response) return response;
  const { problem, sale } = readSale(data);
  if (problem) return fail(400, problem);
  const createdAt = new Date().toISOString();
  const month = bogotaDay(createdAt).slice(0, 7);
  const seller = data.sellerId === undefined ? null : (await readSettings(salesStore())).sellers.find((item) => item.id === data.sellerId && item.active);
  return changeMonth(month, (sales) => {
    const repeated = sales.find((item) => item.requestId === sale.requestId);
    if (repeated) return { sale: repeated };
    if (data.sellerId !== undefined && !seller) return { response: fail(400, "Selecciona un vendedor activo.") };
    const number = `${month.slice(2, 4)}${month.slice(5)}-${String(sales.length + 1).padStart(3, "0")}`;
    const created = { number, createdAt, ...sale, ...(seller && { seller: { id: seller.id, name: seller.name } }) };
    return { sale: created, sales: [...sales, created] };
  });
}

async function changeSale(request, change) {
  const { data, response } = await readBody(request, 5_000);
  if (response) return response;
  const [, year, month] = /^(\d{2})(\d{2})-\d{3,}$/.exec(data.number) ?? [];
  if (!year || !isId(data.requestId)) return fail(400, "Falta el número de la venta.");
  return changeMonth(`20${year}-${month}`, (sales) => {
    const current = sales.find((sale) => sale.number === data.number);
    if (!current) return { response: fail(404, "Venta no encontrada.") };
    const { problem, sale } = change(current, data);
    if (problem) return { response: fail(400, problem) };
    return sale === current ? { sale } : { sale, sales: sales.map((item) => item === current ? sale : item) };
  });
}

const addPayment = (sale, data) => {
  if (sale.payments.some((payment) => payment.id === data.requestId)) return { sale };
  if (sale.cancelledAt) return { problem: "Esta venta está anulada." };
  const balance = sale.total - paidOf(sale);
  if (!balance) return { problem: "Esta venta ya está pagada." };
  const { problem, payment } = readPayment(data.payment, balance, data.requestId);
  return problem ? { problem } : { sale: { ...sale, payments: [...sale.payments, payment] } };
};

// Anular conserva la venta y registra hoy la salida del dinero, por cada método.
const cancel = (sale, data) => {
  if (sale.cancelledAt) return { sale };
  const at = new Date().toISOString();
  const refunds = [...methods].flatMap((method, index) => {
    const amount = paidOf({ payments: sale.payments.filter((payment) => payment.method === method) });
    return amount ? [{ id: `${data.requestId}-${index}`, at, amount: -amount, method }] : [];
  });
  return { sale: { ...sale, cancelledAt: at, payments: [...sale.payments, ...refunds] } };
};

async function listSales(request) {
  const params = new URL(request.url).searchParams;
  const [from, until] = [params.get("from"), params.get("until")];
  if (![from, until].every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day ?? "") && !Number.isNaN(Date.parse(day))) || from >= until) return fail(400, "El periodo no es válido.");
  const store = salesStore();
  // Un abono de hoy puede ser de una venta de otro mes: se revisan todos.
  const today = bogotaDay(Date.now()).slice(0, 7);
  const months = new Set([today, ...(await store.list()).blobs.map((blob) => blob.key).filter((key) => /^\d{4}-\d{2}$/.test(key))]);
  const [settings, documents] = await Promise.all([readSettings(store), Promise.all([...months].map((month) => store.get(month, { type: "json" })))]);
  const all = documents.flatMap((document) => document?.sales ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const inPeriod = (date) => { const day = bogotaDay(date); return day >= from && day < until; };

  const prices = {};
  const categoryPrices = {};
  const customers = new Map();
  const lookup = params.get("report") === "1" ? [] : all;
  for (const sale of lookup) {
    if (sale.customer) {
      const { document, phone, email, name } = sale.customer;
      const key = document ? `id:${document}` : phone ? `tel:${phone}` : email ? `mail:${email.toLowerCase()}` : `name:${byName(name)}`;
      if (!customers.has(key)) customers.set(key, sale.customer);
    }
    if (!sale.cancelledAt) for (const item of sale.items) {
      if (item.reference) prices[item.reference] ??= item.price;
      else if (item.categoryId) categoryPrices[item.categoryId] ??= item.price;
    }
  }
  const documentedPhones = new Set([...customers.values()].filter((customer) => customer.document && customer.phone).map((customer) => customer.phone));
  return json({
    sales: all.filter((sale) => inPeriod(sale.createdAt) || sale.payments.some((payment) => inPeriod(payment.at))),
    pending: all.filter((sale) => !sale.cancelledAt && paidOf(sale) < sale.total),
    customers: [...customers.values()].filter((customer) => customer.document || !documentedPhones.has(customer.phone)),
    prices, categoryPrices, ...settings,
  });
}

export function handleSales(request, action) {
  if (request.method === "GET" && action === "sales") return listSales(request);
  if (request.method === "POST") {
    if (action === "sale-create") return createSale(request);
    if (action === "sale-payment") return changeSale(request, addPayment);
    if (action === "sale-cancel") return changeSale(request, cancel);
    if (action === "seller-save") return changeSettings(request, saveSeller);
    if (action === "sale-category-save") return changeSettings(request, saveCategory);
  }
  return null;
}
