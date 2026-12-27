export const payMethods = ["Efectivo", "Transferencia", "Tarjeta"] as const;
export type PayMethod = (typeof payMethods)[number];
export type SaleItem = { name: string; price: number; quantity: number; size: string; color: string; reference: string | null; categoryId?: string };
export type Payment = { id: string; at: string; amount: number; method: PayMethod; received?: number };
export type Customer = { name: string; phone: string; email?: string; document?: string };
export type Seller = { id: string; name: string; active: boolean };
export type SaleCategory = { name: string; price: number; image: string };
export type SalesSettings = { sellers: Seller[]; categories: Record<string, SaleCategory> };
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export type Sale = {
  number: string;
  createdAt: string;
  items: SaleItem[];
  seller?: Pick<Seller, "id" | "name">;
  accountAmount?: number;
  subtotal: number;
  discount: number;
  delivery: { address: string; cost: number } | null;
  total: number;
  customer: Customer | null;
  payments: Payment[];
  cancelledAt: string | null;
};
export type SalesBook = SalesSettings & { sales: Sale[]; pending: Sale[]; customers: Customer[]; prices: Record<string, number>; categoryPrices: Record<string, number> };
export type Range = { from: string; until: string };
export type Period = "dia" | "semana" | "mes";

export const cop = (value: number) => `${value < 0 ? "−" : ""}$${Math.abs(value).toLocaleString("es-CO")}`;
export const paidOf = (sale: Sale) => sale.payments.reduce((sum, payment) => sum + payment.amount, 0);
export const balanceOf = (sale: Sale) => sale.cancelledAt ? 0 : sale.total - paidOf(sale);
export const itemDetail = (item: SaleItem) => [item.size && `Talla ${item.size}`, item.color].filter(Boolean).join(" · ");
export const itemsSummary = (sale: Sale) => sale.accountAmount ? "Cuenta completa" : sale.items.map((item) => item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name).join(", ");
export const sellerName = (sale: Sale, sellers: Seller[] = []) => sellers.find((item) => item.id === sale.seller?.id)?.name ?? sale.seller?.name ?? "Sin vendedor asignado";
export const saleStatus = (sale: Sale) => sale.cancelledAt ? "Anulada" : balanceOf(sale) ? "Por cobrar" : "Pagada";

const zone = "America/Bogota";
export const bogotaDay = (date: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));
export const longDate = (date: string) => new Date(date).toLocaleString("es-CO", { timeZone: zone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const dateOnly = (date: string) => new Date(date).toLocaleDateString("es-CO", { timeZone: zone, day: "numeric", month: "short", year: "numeric" });
export const shortTime = (date: string) => new Date(date).toLocaleTimeString("es-CO", { timeZone: zone, hour: "numeric", minute: "2-digit" });

export const shift = (day: string, change: { days?: number; months?: number }) => {
  const date = new Date(`${day}T12:00:00Z`);
  if (change.months) date.setUTCMonth(date.getUTCMonth() + change.months);
  if (change.days) date.setUTCDate(date.getUTCDate() + change.days);
  return date.toISOString().slice(0, 10);
};
// La semana empieza el lunes. "until" es el día siguiente al último incluido.
export function periodRange(day: string, period: Period): Range {
  if (period === "dia") return { from: day, until: shift(day, { days: 1 }) };
  if (period === "mes") { const from = `${day.slice(0, 7)}-01`; return { from, until: shift(from, { months: 1 }) }; }
  const from = shift(day, { days: -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) });
  return { from, until: shift(from, { days: 7 }) };
}
export function movePeriod(day: string, period: Period, direction: -1 | 1) {
  const { from, until } = periodRange(day, period);
  return direction === 1 ? until : periodRange(shift(from, { days: -1 }), period).from;
}
export function periodLabel(day: string, period: Period) {
  const { from, until } = periodRange(day, period);
  const format = (value: string, options: Intl.DateTimeFormatOptions) => new Date(`${value}T12:00:00Z`).toLocaleDateString("es-CO", { timeZone: "UTC", ...options });
  if (period === "dia") return format(from, { weekday: "long", day: "numeric", month: "long" });
  if (period === "mes") return format(from, { month: "long", year: "numeric" });
  return `${format(from, { day: "numeric", month: "short" })} al ${format(shift(until, { days: -1 }), { day: "numeric", month: "short", year: "numeric" })}`;
}

export function salesTotals(book: SalesBook, { from, until }: Range) {
  const inside = (date: string) => { const day = bogotaDay(date); return day >= from && day < until; };
  const created = book.sales.filter((sale) => inside(sale.createdAt));
  const valid = created.filter((sale) => !sale.cancelledAt);
  const payments = book.sales.flatMap((sale) => sale.payments).filter((payment) => inside(payment.at));
  const products = new Map<string, number>();
  for (const item of valid.flatMap((sale) => sale.items)) products.set(item.name, (products.get(item.name) ?? 0) + item.quantity);
  return {
    created,
    count: valid.length,
    pieces: [...products.values()].reduce((sum, quantity) => sum + quantity, 0),
    sold: valid.reduce((sum, sale) => sum + sale.total, 0),
    collected: payments.reduce((sum, payment) => sum + payment.amount, 0),
    byMethod: payMethods.map((method) => ({ method, amount: payments.filter((payment) => payment.method === method).reduce((sum, payment) => sum + payment.amount, 0) })),
    owed: book.pending.reduce((sum, sale) => sum + balanceOf(sale), 0),
    periodOwed: valid.reduce((sum, sale) => sum + balanceOf(sale), 0),
    top: [...products].sort((a, b) => b[1] - a[1]).slice(0, 5),
  };
}

export function receiptText(sale: Sale) {
  const balance = balanceOf(sale);
  return [
    `*Almacén 501* · Venta ${sale.number}`,
    longDate(sale.createdAt),
    "",
    ...(sale.accountAmount ? [`Cuenta completa: ${cop(sale.accountAmount)}`] : []),
    ...sale.items.map((item) => `${item.quantity} × ${item.name}${itemDetail(item) && ` (${itemDetail(item)})`}: ${cop(item.price * item.quantity)}`),
    ...(sale.discount ? [`Descuento: ${cop(-sale.discount)}`] : []),
    ...(sale.delivery ? [`Envío: ${cop(sale.delivery.cost)}`] : []),
    `*Total: ${cop(sale.total)}*`,
    sale.cancelledAt ? "Venta anulada" : balance ? `Abonado: ${cop(paidOf(sale))} · Saldo: ${cop(balance)}` : "Pagado",
    "",
    "¡Gracias por tu compra!",
  ].join("\n");
}
export const receiptLink = (sale: Sale) => sale.customer?.phone ? `https://wa.me/57${sale.customer.phone}?text=${encodeURIComponent(receiptText(sale))}` : "";

export function salesCsv(sales: Sale[]) {
  // Las comillas evitan cortes; el apóstrofo impide que Excel ejecute un texto como fórmula.
  const cell = (value: string | number) => typeof value === "number" ? String(value) : `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
  const rows = sales.map((sale) => [sale.number, longDate(sale.createdAt), saleStatus(sale), sale.accountAmount ? "Cuenta completa" : sale.items.map((item) => `${item.quantity} × ${item.name}${itemDetail(item) && ` (${itemDetail(item)})`}`).join(", "),
    sale.customer?.name ?? "Consumidor final", sale.customer?.phone ?? "", sale.delivery?.address ?? "", sale.subtotal, sale.discount, sale.delivery?.cost ?? 0, sale.total, paidOf(sale), balanceOf(sale), [...new Set(sale.payments.map((payment) => payment.method))].join(", "), sale.customer?.email ?? "", sellerName(sale)]);
  return "\ufeff" + [["Venta", "Fecha", "Estado", "Prendas", "Cliente", "Celular", "Dirección", "Subtotal", "Descuento", "Envío", "Total", "Pagado", "Saldo", "Método", "Correo", "Vendedor"], ...rows].map((row) => row.map(cell).join(";")).join("\r\n");
}
