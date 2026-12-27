import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, MessageCircle, Search } from "lucide-react";
import { adminRequest, errorText } from "./api";
import type { Notify } from "./AdminApp";
import { clientsWorkbook, groupClients, type Client } from "./clientData";
import { count, plain } from "./fields";
import SaleDetail from "./SaleDetail";
import { balanceOf, bogotaDay, cop, dateOnly, itemDetail, longDate, saleStatus, sellerName, shift, type SalesBook } from "./sales";
import { useDesk } from "./useDesk";
import type { Ask } from "./ui";
import { downloadFile } from "./xlsx";

type Order = "recientes" | "compras" | "saldo";
const PAGE = 40;

export default function Clients({ password, ask, notify, reload }: { password: string; ask: Ask; notify: Notify; reload: () => Promise<unknown> }) {
  const desk = useDesk();
  const [book, setBook] = useState<SalesBook | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("recientes");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState("");
  const [openSale, setOpenSale] = useState("");
  const turn = useRef(0);

  const load = useCallback(async () => {
    const current = ++turn.current;
    setError("");
    try {
      const next = await adminRequest<SalesBook>(password, `sales&from=2020-01-01&until=${shift(bogotaDay(new Date()), { days: 1 })}&report=1`);
      if (current === turn.current) setBook(next);
    } catch (cause) {
      if (current === turn.current) setError(errorText(cause));
    }
  }, [password]);
  useEffect(() => { void load(); return () => { turn.current++; }; }, [load]);

  const clients = useMemo(() => groupClients(book?.sales ?? []), [book]);
  const shown = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    const matching = clients.filter((client) => (order !== "saldo" || client.owed > 0) && words.every((word) => plain(`${client.name} ${client.document} ${client.phone} ${client.email}`).includes(word)));
    return order === "compras" ? matching.sort((a, b) => b.bought - a.bought) : order === "saldo" ? matching.sort((a, b) => b.owed - a.owed) : matching;
  }, [clients, query, order]);
  // En computador siempre hay una ficha a la vista; en celular se abre al tocar.
  const selected = shown.find((client) => client.key === open) ?? (desk ? shown[0] : undefined);

  const download = (list: Client[], name: string) => {
    try {
      downloadFile(clientsWorkbook(list, book?.sellers ?? []), `${name}-${bogotaDay(new Date())}.xlsx`);
      notify("Excel descargado.");
    } catch { notify("No pudimos crear el Excel. Inténtalo de nuevo.", "error"); }
  };
  const detail = (client: Client) => <div className="adm-client" id={`client-${client.key}`}>
    <dl className="adm-cash-detail__client">
      {client.document && <div><dt>Cédula</dt><dd>{client.document}</dd></div>}
      {client.phone && <div><dt>Celular</dt><dd>{client.phone}</dd></div>}
      {client.email && <div><dt>Correo</dt><dd>{client.email}</dd></div>}
      <div><dt>Compró</dt><dd><strong>{cop(client.bought)}</strong> · {count(client.purchases, "compra", "compras")}</dd></div>
      {client.owed > 0 && <div><dt>Debe</dt><dd><strong className="adm-client__owed">{cop(client.owed)}</strong></dd></div>}
    </dl>
    <div className="adm-actions">
      {client.phone && <a className="adm-btn adm-btn--filled" href={`https://wa.me/57${client.phone}`} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>}
      <button type="button" className="adm-btn adm-btn--filled" aria-label={`Descargar Excel de ${client.name}`} onClick={() => download([client], `cliente-${plain(client.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "501"}`)}><Download size={16} />Excel</button>
    </div>
    <h3>Sus compras</h3>
    <ul className="adm-cash-report__sales">{client.sales.map((sale) => <li key={sale.number}>
      <button type="button" className="adm-cash__row" aria-expanded={openSale === sale.number} aria-controls={openSale === sale.number ? `detail-${sale.number}` : undefined} onClick={() => setOpenSale(openSale === sale.number ? "" : sale.number)}>
        <span className="adm-client__sale"><small>{longDate(sale.createdAt).replaceAll(" de ", " ")} · <span className="adm-clients__date">{sale.number}</span></small>
          {sale.accountAmount ? <strong>Cuenta completa</strong> : sale.items.map((item, index) => <strong key={index}>{item.quantity} × {item.name}{itemDetail(item) && <i> · {itemDetail(item)}</i>}</strong>)}
          <small>{sellerName(sale, book?.sellers)}</small></span>
        <span className="adm-cash-report__amount"><strong>{cop(sale.total)}</strong><small>{balanceOf(sale) ? `Debe ${cop(balanceOf(sale))}` : saleStatus(sale)}</small></span>
        <span className="adm-cash-report__expand" aria-hidden="true"><ChevronDown size={17} /></span>
      </button>
      {openSale === sale.number && <SaleDetail password={password} sale={sale} ask={ask} notify={notify} onSaved={async (saved) => {
        setBook((current) => current && { ...current, sales: current.sales.map((item) => item.number === saved.number ? saved : item) });
        await Promise.all([load(), reload()]);
      }} />}
    </li>)}</ul>
  </div>;

  return <div className="adm-cash-report adm-cash-report--history adm-clients">
    <div className="adm-head"><h1>Clientes</h1><button type="button" className="adm-btn adm-btn--primary" disabled={!shown.length} onClick={() => download(shown, "clientes-501")}><Download size={18} />Descargar Excel</button></div>
    {error && <div className="adm-alert" role="alert"><p>{error}</p><button type="button" className="adm-btn" onClick={() => void load()}>Reintentar</button></div>}
    {!book && !error && <p className="adm-loading" role="status">Cargando clientes…</p>}
    {book && !clients.length && <div className="adm-empty"><h2>Aún no hay clientes</h2><p>Al cobrar, elige Personalizado y escribe sus datos. Aquí verás todo lo que compra.</p></div>}
    {book && clients.length > 0 && <div className="adm-desk-columns">
      <section>
        <div className="adm-clients__filters">
          <label className="adm-search adm-cash__search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar cliente" placeholder="Nombre, cédula o celular" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} /></label>
          <select aria-label="Ordenar clientes" value={order} onChange={(event) => { setOrder(event.target.value as Order); setLimit(PAGE); }}>
            <option value="recientes">Más recientes</option><option value="compras">Más compran</option><option value="saldo">Con saldo</option>
          </select>
        </div>
        <div className="adm-cash-report__list-head"><h2>{count(shown.length, "cliente", "clientes")}</h2><p>Compraron <strong>{cop(shown.reduce((sum, client) => sum + client.bought, 0))}</strong></p></div>
        {shown.length ? <ul className="adm-cash-report__sales">{shown.slice(0, limit).map((client) => <li key={client.key}>
          <button type="button" className="adm-cash__row" aria-expanded={selected === client} aria-controls={selected === client ? `client-${client.key}` : undefined} onClick={() => { setOpen(selected === client && !desk ? "" : client.key); setOpenSale(""); }}>
            <span className="adm-cash-report__sale-info"><strong>{client.name}</strong><small>{[client.phone || client.document || client.email].filter(Boolean).map((contact) => `${contact} · `)}<span className="adm-clients__date">Última: {dateOnly(client.last).replaceAll(" de ", " ")}</span></small></span>
            <span className="adm-cash-report__amount"><strong>{cop(client.bought)}</strong><small>{client.owed ? `Debe ${cop(client.owed)}` : count(client.purchases, "compra", "compras")}</small></span>
            <span className="adm-cash-report__expand" aria-hidden="true"><ChevronDown size={17} /></span>
          </button>
          {selected === client && !desk && detail(client)}
        </li>)}</ul> : <p className="adm-note">{order === "saldo" && !query ? "Nadie te debe." : "Ningún cliente coincide."}</p>}
        {shown.length > limit && <button type="button" className="adm-btn adm-btn--filled adm-btn--full adm-clients__more" onClick={() => setLimit(limit + PAGE)}>Ver más clientes</button>}
      </section>
      {desk && <aside className="adm-desk-side" aria-label="Ficha del cliente">{selected ? <>
        <header className="adm-desk-side__head"><h2>{selected.name}</h2></header>
        {detail(selected)}
      </> : <p className="adm-desk-side__empty">Aquí verás los datos del cliente y todo lo que ha comprado.</p>}</aside>}
    </div>}
  </div>;
}
