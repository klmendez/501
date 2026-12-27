import { plain } from "./fields";
import { balanceOf, itemDetail, paidOf, saleStatus, sellerName, type Customer, type Sale, type Seller } from "./sales";
import { workbook, type Sheet } from "./xlsx";

export type Client = Required<Customer> & { key: string; sales: Sale[]; purchases: number; pieces: number; bought: number; owed: number; last: string };

// Una cédula identifica a la persona. Sin ella se usa el celular o el correo, salvo que las cédulas
// sean distintas (familias que comparten teléfono). Con solo el nombre, se junta con el mismo nombre solo.
function samePerson(client: Required<Customer>, customer: Required<Customer>) {
  if (client.document && customer.document) return client.document === customer.document;
  if (client.phone && customer.phone) return client.phone === customer.phone;
  if (client.email && customer.email) return client.email.toLowerCase() === customer.email.toLowerCase();
  const contact = (item: Required<Customer>) => item.document || item.phone || item.email;
  return !contact(client) && !contact(customer) && plain(client.name) === plain(customer.name);
}

export function groupClients(sales: Sale[]): Client[] {
  const clients: Client[] = [];
  // De la más reciente a la más antigua: los datos nuevos mandan y los viejos solo completan lo que falta.
  for (const sale of [...sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!sale.customer) continue;
    const { name, phone, email = "", document = "" } = sale.customer;
    const customer = { name, phone, email, document };
    let client = clients.find((item) => samePerson(item, customer));
    if (!client) {
      client = { ...customer, key: sale.number, sales: [], purchases: 0, pieces: 0, bought: 0, owed: 0, last: sale.createdAt };
      clients.push(client);
    }
    client.phone ||= phone;
    client.email ||= email;
    client.document ||= document;
    client.sales.push(sale);
    if (sale.cancelledAt) continue;
    client.purchases++;
    client.pieces += sale.items.reduce((sum, item) => sum + item.quantity, 0);
    client.bought += sale.total;
    client.owed += balanceOf(sale);
  }
  return clients;
}

export function clientsWorkbook(clients: Client[], sellers: Seller[]) {
  const sales = clients.flatMap((client) => client.sales.map((sale) => ({ client, sale }))).sort((a, b) => b.sale.createdAt.localeCompare(a.sale.createdAt));
  const sheets: Sheet[] = [
    {
      name: "Clientes",
      columns: [{ title: "Cliente", width: 28 }, { title: "Cédula", width: 15 }, { title: "Celular", width: 14 }, { title: "Correo", width: 28 }, { title: "Compras", width: 11 }, { title: "Prendas", width: 11 }, { title: "Total comprado", width: 17, format: "pesos" }, { title: "Pagado", width: 14, format: "pesos" }, { title: "Saldo", width: 14, format: "pesos" }, { title: "Primera compra", width: 17, format: "fecha" }, { title: "Última compra", width: 16, format: "fecha" }],
      rows: clients.map((client) => [client.name, client.document, client.phone, client.email, client.purchases, client.pieces, client.bought, client.bought - client.owed, client.owed, new Date(client.sales.at(-1)!.createdAt), new Date(client.last)]),
    },
    {
      name: "Ventas",
      columns: [{ title: "Fecha", width: 13, format: "fecha" }, { title: "Hora", width: 11, format: "hora" }, { title: "Venta", width: 12 }, { title: "Cliente", width: 28 }, { title: "Cédula", width: 15 }, { title: "Celular", width: 14 }, { title: "Correo", width: 28 }, { title: "Prendas", width: 46 }, { title: "Vendedor", width: 20 }, { title: "Estado", width: 13 }, { title: "Método de pago", width: 22 }, { title: "Subtotal", width: 14, format: "pesos" }, { title: "Descuento", width: 14, format: "pesos" }, { title: "Envío", width: 12, format: "pesos" }, { title: "Total", width: 14, format: "pesos" }, { title: "Pagado", width: 14, format: "pesos" }, { title: "Saldo", width: 14, format: "pesos" }, { title: "Dirección de envío", width: 32 }],
      rows: sales.map(({ client, sale }) => [new Date(sale.createdAt), new Date(sale.createdAt), sale.number, client.name, client.document, client.phone, client.email,
        sale.accountAmount ? "Cuenta completa" : sale.items.map((item) => `${item.quantity} × ${item.name}${itemDetail(item) && ` (${itemDetail(item)})`}`).join(", "),
        sellerName(sale, sellers), saleStatus(sale), [...new Set(sale.payments.map((payment) => payment.method))].join(", "), sale.subtotal, sale.discount, sale.delivery?.cost ?? 0, sale.total, paidOf(sale), balanceOf(sale), sale.delivery?.address ?? ""]),
    },
    {
      name: "Prendas",
      columns: [{ title: "Fecha", width: 13, format: "fecha" }, { title: "Venta", width: 12 }, { title: "Cliente", width: 28 }, { title: "Prenda", width: 32 }, { title: "Referencia", width: 17 }, { title: "Talla", width: 10 }, { title: "Color", width: 16 }, { title: "Cantidad", width: 11 }, { title: "Precio", width: 14, format: "pesos" }, { title: "Valor", width: 14, format: "pesos" }, { title: "Estado", width: 13 }],
      rows: sales.flatMap(({ client, sale }) => sale.accountAmount
        ? [[new Date(sale.createdAt), sale.number, client.name, "Cuenta completa", "", "", "", 1, sale.accountAmount, sale.accountAmount, saleStatus(sale)]]
        : sale.items.map((item) => [new Date(sale.createdAt), sale.number, client.name, item.name, item.reference ?? "", item.size, item.color, item.quantity, item.price, item.price * item.quantity, saleStatus(sale)])),
    },
  ];
  return workbook(sheets);
}
