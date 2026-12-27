import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { Link } from "react-router-dom";
import { adminRequest, errorText } from "./api";
import type { Notify } from "./AdminApp";
import { count } from "./fields";
import SaleDetail from "./SaleDetail";
import { balanceOf, bogotaDay, cop, itemsSummary, movePeriod, periodLabel, periodRange, salesCsv, salesTotals, saleStatus, sellerName, shift, shortTime, type Period, type Sale, type SalesBook } from "./sales";
import { Choice, type Ask } from "./ui";
import { useDesk } from "./useDesk";

type Filter = "todas" | "cobrar" | "anuladas";
type ViewPeriod = Period | "personalizado";
const sellerKey = (sale: Sale) => sale.seller?.id ?? "sin-vendedor";
const dateFormat = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const dateLabel = (day: string) => dateFormat.format(new Date(`${day}T12:00:00Z`));

export default function SalesHistory({ password, ask, notify, reload, dailyBook, initialFilter = "todas", initialSeller = "", summary = false }: {
  password: string; ask: Ask; notify: Notify; reload: () => Promise<unknown>; dailyBook: { day: string; book: SalesBook } | null;
  initialFilter?: Filter; initialSeller?: string; summary?: boolean;
}) {
  const desk = useDesk();
  const today = bogotaDay(new Date());
  const [period, setPeriod] = useState<ViewPeriod>("dia");
  const [day, setDay] = useState(today);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [sellerId, setSellerId] = useState(initialSeller);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [loaded, setLoaded] = useState<{ key: string; book: SalesBook } | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [refresh, setRefresh] = useState(0);
  const turn = useRef(0);
  const validRange = period !== "personalizado" || Boolean(start && end && start <= end);
  const { from, until } = period !== "personalizado" ? periodRange(day, period) : { from: start, until: validRange ? shift(end, { days: 1 }) : "" };
  const key = `${from}:${until}`;
  const matchesDaily = from === dailyBook?.day && until === shift(from, { days: 1 });

  const load = useCallback(async () => {
    const current = ++turn.current;
    setError("");
    if (!until || matchesDaily) return;
    try {
      const next = await adminRequest<SalesBook>(password, `sales&from=${from}&until=${until}&report=1`);
      if (current === turn.current) setLoaded({ key, book: next });
    } catch (cause) {
      if (current === turn.current) { setLoaded(null); setError(errorText(cause)); }
    }
  }, [password, from, until, key, matchesDaily]);
  useEffect(() => { void load(); return () => { turn.current++; }; }, [load, refresh]);

  const book = matchesDaily ? dailyBook?.book ?? null : loaded?.key === key ? loaded.book : null;
  const sellers = book?.sellers ?? [];
  const names = new Map(sellers.map((seller) => [seller.id, seller.name]));
  for (const sale of [...(book?.sales ?? []), ...(book?.pending ?? [])]) {
    if (!names.has(sellerKey(sale))) names.set(sellerKey(sale), sellerName(sale));
  }
  const bySeller = (id: string) => (sale: Sale) => !id || sellerKey(sale) === id;
  const scoped = book ? { ...book, sales: book.sales.filter(bySeller(sellerId)), pending: book.pending.filter(bySeller(sellerId)) } : null;
  const totals = scoped && salesTotals(scoped, { from, until });
  const performance = book ? [...names].map(([id, name]) => ({
    id, name, ...salesTotals({ ...book, sales: book.sales.filter(bySeller(id)), pending: book.pending.filter(bySeller(id)) }, { from, until }),
  })).filter((row) => row.count || row.collected || row.periodOwed || row.id === sellerId)
    .sort((a, b) => b.sold - a.sold || b.count - a.count || a.name.localeCompare(b.name, "es")) : [];
  const contenders = performance.filter((row) => row.id !== "sin-vendedor" && row.count > 0);
  let place = 0;
  const ranking = contenders.map((row, index) => {
    const previous = contenders[index - 1];
    if (row.sold !== previous?.sold || row.count !== previous?.count) place = index + 1;
    return { ...row, place };
  });
  const leader = ranking[0];
  const leaders = ranking.filter((row) => row.place === 1);
  const rankingLabel = from === today && until === shift(today, { days: 1 }) ? "Lidera hoy" : "Lidera el periodo";
  const shown = !scoped || !totals ? [] : filter === "cobrar" ? scoped.pending : filter === "anuladas" ? totals.created.filter((sale) => sale.cancelledAt) : totals.created;
  const showDates = period !== "dia" || filter === "cobrar";
  const groups = new Map<string, Sale[]>();
  for (const sale of shown) {
    const date = showDates ? bogotaDay(sale.createdAt) : "";
    const group = groups.get(date);
    if (group) group.push(sale);
    else groups.set(date, [sale]);
  }
  const week = summary && totals && period === "semana" ? Array.from({ length: 7 }, (_, index) => {
    const date = shift(from, { days: index });
    const sold = totals.created.filter((sale) => !sale.cancelledAt && bogotaDay(sale.createdAt) === date).reduce((sum, sale) => sum + sale.total, 0);
    return { date, sold, label: new Date(`${date}T12:00:00Z`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", timeZone: "UTC" }) };
  }) : [];
  const peak = Math.max(1, ...week.map((item) => item.sold));
  const download = () => {
    const url = URL.createObjectURL(new Blob([salesCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filter === "cobrar" ? `ventas-501-por-cobrar-${today}.csv` : `ventas-501-${from}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const sellerFilter = <select aria-label="Vendedor" value={sellerId} onChange={(event) => { setSellerId(event.target.value); setOpen(""); }}>
    <option value="">Vendedores</option>
    {sellerId && !names.has(sellerId) && <option value={sellerId}>{sellerId === "sin-vendedor" ? "Sin vendedor asignado" : "Vendedor seleccionado"}</option>}
    {[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select>;
  const periodTotals = totals && <dl className="adm-cash-report__totals">
    <div><dt>Vendido</dt><dd>{cop(totals.sold)}</dd><dd>{count(totals.count, "venta", "ventas")} · {count(totals.pieces, "prenda", "prendas")}</dd></div>
    <div><dt>Cobrado en el periodo</dt><dd>{cop(totals.collected)}</dd></div>
    <div><dt>Pendiente de estas ventas</dt><dd>{cop(totals.periodOwed)}</dd></div>
  </dl>;
  const sellerTable = performance.length > 0 && <table className="adm-cash-report__table">
    <thead><tr><th scope="col">Vendedor</th><th scope="col">Ventas</th><th scope="col">Vendido</th></tr></thead>
    <tbody>{performance.filter((row) => !sellerId || row.id === sellerId).map((row) => <tr key={row.id}>
      <th scope="row"><button type="button" className="adm-btn adm-btn--filled" onClick={() => { setSellerId(sellerId === row.id ? "" : row.id); setOpen(""); }}>{row.name}</button></th>
      <td>{row.count}</td><td>{cop(row.sold)}</td>
    </tr>)}</tbody>
  </table>;

  const selected = shown.find((sale) => sale.number === open);
  const saleDetail = (sale: Sale) => <SaleDetail key={sale.number} password={password} sale={sale} ask={ask} notify={notify} onSaved={async (saved) => {
            setLoaded((current) => current && {
              ...current,
              book: {
                ...current.book,
                sales: current.book.sales.map((item) => item.number === saved.number ? saved : item),
                pending: current.book.pending.flatMap((item) => item.number !== saved.number ? [item] : balanceOf(saved) ? [saved] : []),
              },
            });
            setRefresh((version) => version + 1);
            await reload();
          }} />;
  const positions = <table className="adm-cash-report__table adm-cash-report__positions">
              <caption className="adm-hidden">Vendedores ordenados por monto vendido y número de ventas</caption>
              <thead><tr><th scope="col">Puesto</th><th scope="col">Vendedor</th><th scope="col">Ventas</th><th scope="col">Vendido</th></tr></thead>
              <tbody>{ranking.map((row) => <tr key={row.id}>
                <td>{row.place}º</td><th scope="row">{row.name}</th><td>{row.count}</td><td>{cop(row.sold)}</td>
              </tr>)}</tbody>
            </table>;
  const topList = totals && <ul className="adm-cash__people">{totals.top.map(([name, quantity]) => <li key={name}><div className="adm-cash__row"><span>{name}</span><strong>{count(quantity, "unidad", "unidades")}</strong></div></li>)}</ul>;
  const weekSection = week.length > 0 && <section className="adm-cash-report__section">
        <h2>Vendido por día</h2>
        <ul className="adm-cash-report__week">{week.map((item) => <li key={item.date}><button type="button" disabled={item.date > today} onClick={() => { setDay(item.date); setPeriod("dia"); setOpen(""); }}>
          <span>{item.label}</span><i aria-hidden="true"><b style={{ width: `${item.sold / peak * 100}%` }} /></i><strong>{cop(item.sold)}</strong>
        </button></li>)}</ul>
      </section>;
  const listSection = totals && <section className="adm-cash-report__section adm-cash-report__list">
        <div className="adm-cash-report__filters">
          {!summary && sellerFilter}
          <select aria-label="Estado de venta" value={filter} onChange={(event) => { setOpen(""); setFilter(event.target.value as Filter); }}>
            <option value="todas">Todas</option><option value="cobrar">Pendientes</option><option value="anuladas">Anuladas</option>
          </select>
          <button type="button" className="adm-btn adm-btn--filled adm-btn--icon" aria-label="Descargar Excel" title="Descargar Excel" onClick={download} disabled={!shown.length}><Download size={18} /></button>
        </div>
        {!summary && !desk && leader && <div className="adm-cash-report__ranking">
          <div className="adm-cash-report__leader">
            <div>
              <p className="adm-note">{leaders.length > 1 ? "Empate en el primer lugar" : rankingLabel}</p>
              <strong>{leaders.length > 1 ? count(leaders.length, "vendedor", "vendedores") : leader.name}</strong>
              <p className="adm-note">{cop(leader.sold)} · {count(leader.count, "venta", "ventas")}{leaders.length > 1 && " por persona"}</p>
            </div>
            <button type="button" className="adm-btn adm-btn--filled" aria-label="Ranking de vendedores" aria-expanded={rankingOpen} aria-controls="report-seller-ranking" onClick={() => setRankingOpen(!rankingOpen)}>Ranking<ChevronDown size={15} aria-hidden="true" /></button>
          </div>
          <div id="report-seller-ranking" hidden={!rankingOpen}>
            {positions}
          </div>
        </div>}
        <div className="adm-cash-report__list-head">
          <h2>{count(shown.length, "venta", "ventas")}</h2>
          {filter === "todas" && <p>Vendido <strong>{cop(totals.sold)}</strong></p>}
          {filter === "cobrar" && <p>Saldo total <strong>{cop(totals.owed)}</strong></p>}
        </div>
        {shown.length ? [...groups].map(([date, sales]) => <div key={date}>
          {date && <h3 className="adm-cash-report__date">{date === today ? "Hoy · " : ""}{dateLabel(date)}</h3>}
          <ul className="adm-cash-report__sales">{sales.map((sale) => <li key={sale.number}>
          <button type="button" className="adm-cash__row" aria-expanded={open === sale.number} aria-controls={open === sale.number ? `detail-${sale.number}` : undefined} onClick={() => setOpen(open === sale.number ? "" : sale.number)}>
            <span className="adm-cash-report__sale-info"><strong>{itemsSummary(sale)}</strong><small>{shortTime(sale.createdAt)} · {sellerName(sale, sellers)}{sale.customer && ` · ${sale.customer.name}`}</small></span>
            <span className="adm-cash-report__amount"><strong>{cop(sale.total)}</strong><small>{balanceOf(sale) ? `Debe ${cop(balanceOf(sale))}` : saleStatus(sale)}</small></span>
            <span className="adm-cash-report__expand" aria-hidden="true"><ChevronDown size={17} /></span>
          </button>
          {open === sale.number && !desk && saleDetail(sale)}
          </li>)}</ul>
        </div>) : <p className="adm-note">{filter === "cobrar" ? "No hay saldos pendientes." : filter === "anuladas" ? "No hay ventas anuladas." : "No hay ventas en este periodo."}</p>}
      </section>;

  return <div className={`adm-cash-report ${summary ? "" : "adm-cash-report--history"}`}>
    {summary && <div className="adm-head"><h1>Resumen de ventas</h1><Link className="adm-btn adm-btn--primary" aria-label="Nueva venta" to="/admin#ventas">Nueva</Link></div>}
    <div className="adm-period">
      <Choice label="Periodo" hideLabel value={period} options={[{ value: "dia", label: "Día" }, { value: "semana", label: "Semana" }, { value: "mes", label: "Mes" }, { value: "personalizado", label: "Fechas" }]} onChange={(value) => { setOpen(""); setPeriod(value); }} />
      {period === "personalizado" ? <div className="adm-pair">
        <div className="adm-field"><label htmlFor="report-from">Desde</label><input id="report-from" type="date" value={start} max={today} onChange={(event) => { setStart(event.target.value); setOpen(""); }} /></div>
        <div className="adm-field"><label htmlFor="report-to">Hasta</label><input id="report-to" type="date" value={end} min={start} max={today} onChange={(event) => { setEnd(event.target.value); setOpen(""); }} /></div>
      </div> : <>
        <div className="adm-period__move">
          <button type="button" className="adm-btn adm-btn--filled adm-btn--icon" onClick={() => { setDay(movePeriod(day, period, -1)); setOpen(""); }} aria-label="Periodo anterior"><ChevronLeft size={20} /></button>
          <strong aria-live="polite">{period === "dia" ? `${day === today ? "Hoy · " : ""}${dateLabel(day)}` : periodLabel(day, period)}</strong>
          <button type="button" className="adm-btn adm-btn--filled adm-btn--icon" onClick={() => { setDay(movePeriod(day, period, 1)); setOpen(""); }} disabled={until > today} aria-label="Periodo siguiente"><ChevronRight size={20} /></button>
        </div>
      </>}
      {summary && <label className="adm-cash-report__seller"><span>Vendedor</span>{sellerFilter}</label>}
    </div>
    {!validRange && <p className="adm-problem" role="alert">Elige un rango de fechas válido.</p>}
    {error && <div className="adm-alert" role="alert"><p>{error}</p><button type="button" className="adm-btn" onClick={() => void load()}>Reintentar</button></div>}
    {validRange && !book && !error && <p className="adm-loading" role="status">Cargando ventas…</p>}
    {scoped && totals && <>
      {summary && periodTotals}
      {desk ? <div className="adm-desk-columns">
        <div>
          {weekSection}
          {listSection}
        </div>
        <aside className="adm-desk-side" aria-label={selected ? "Detalle de la venta" : "Resumen del periodo"}>{selected ? <>
          <header className="adm-desk-side__head"><h2>Detalle</h2><button type="button" className="adm-btn adm-btn--filled adm-btn--icon" aria-label="Cerrar detalle" onClick={() => setOpen("")}><X size={18} /></button></header>
          {saleDetail(selected)}
        </> : <>
          {!summary && <section><h2>Resumen del periodo</h2>{periodTotals}</section>}
          {!summary && ranking.length > 0 && <section><h2>Ranking de vendedores</h2>{positions}</section>}
          {summary && sellerTable && <section><h2>Ventas por vendedor</h2>{sellerTable}</section>}
          {totals.byMethod.some((item) => item.amount) && <section><h2>Cómo pagaron</h2><ul className="adm-cash__people">{totals.byMethod.filter((item) => item.amount).map((item) => <li key={item.method}><div className="adm-cash__row"><span>{item.method}</span><strong>{cop(item.amount)}</strong></div></li>)}</ul></section>}
          {totals.top.length > 0 && <section><h2>Prendas más vendidas</h2>{topList}</section>}
          {!totals.count && !totals.collected && <p className="adm-desk-side__empty">Aquí verás el resumen cuando haya ventas.</p>}
        </>}</aside>
      </div> : <>
      {weekSection}
      {summary && sellerTable && <section className="adm-cash-report__section">
        <h2>Ventas por vendedor</h2>
        {sellerTable}
      </section>}
      {listSection}
      {!summary && <details className="adm-cash-report__breakdown">
        <summary className="adm-btn adm-btn--filled" aria-label="Resumen del periodo">Resumen<ChevronDown size={15} aria-hidden="true" /></summary>
        {periodTotals}
      </details>}
      {summary && totals.top.length > 0 && <section className="adm-cash-report__section"><h2>Prendas más vendidas</h2>{topList}</section>}
      </>}
    </>}
  </div>;
}
