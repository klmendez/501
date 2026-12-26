import { useRef, useState } from "react";
import { MessageCircle, Printer, Undo2 } from "lucide-react";
import { adminRequest, errorText } from "./api";
import type { Notify } from "./AdminApp";
import PaymentFields, { emptyPayment, paymentPayload, paymentProblem } from "./PaymentFields";
import Receipt from "./Receipt";
import { balanceOf, cop, itemDetail, longDate, paidOf, receiptLink, saleStatus, sellerName, type Sale } from "./sales";
import { Choice, type Ask } from "./ui";

export default function SaleDetail({ password, sale, ask, notify, onSaved }: { password: string; sale: Sale; ask: Ask; notify: Notify; onSaved: (sale: Sale) => Promise<void> }) {
  const [charge, setCharge] = useState<"todo" | "abono">("todo");
  const [payment, setPayment] = useState(emptyPayment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState(false);
  const attempt = useRef({ body: "", id: "" });
  const balance = balanceOf(sale);
  const paid = paidOf(sale);

  const send = async (action: "sale-payment" | "sale-cancel", data: object, message: string) => {
    const body = JSON.stringify([action, data]);
    if (attempt.current.body !== body) attempt.current = { body, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const result = await adminRequest<{ sale: Sale }>(password, action, { number: sale.number, requestId: attempt.current.id, ...data });
      attempt.current = { body: "", id: "" };
      setPayment(emptyPayment);
      setCharge("todo");
      await onSaved(result.sale);
      notify(message);
    } catch (cause) {
      setError(errorText(cause));
    }
    setBusy(false);
  };
  const collect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const problem = paymentProblem(payment, balance, charge === "abono");
    if (problem) { setError(problem); return; }
    await send("sale-payment", { payment: paymentPayload(payment, balance, charge === "abono") }, "Pago registrado.");
  };
  const cancel = async () => {
    if (await ask({ title: `¿Anular la venta ${sale.number}?`, text: `${paid ? `Se registra hoy la devolución de ${cop(paid)} al cliente. ` : ""}La venta queda en el historial como anulada. No se puede deshacer.`, action: "Anular", danger: true })) await send("sale-cancel", {}, "Venta anulada.");
  };

  return <div id={`detail-${sale.number}`} className="adm-cash-detail">
      <header><h3>Venta {sale.number}</h3><p>{longDate(sale.createdAt)} · {sellerName(sale)}</p></header>
      <div className="adm-detail">
        <p><em className={`adm-tag ${sale.cancelledAt ? "" : balance ? "adm-tag--due" : "adm-tag--ok"}`}>{saleStatus(sale)}</em></p>
        <table><tbody>
          {sale.accountAmount && <tr><td>Cuenta completa</td><td>{cop(sale.accountAmount)}</td></tr>}
          {sale.items.map((item, index) => <tr key={index}><td><strong>{item.quantity} × {item.name}</strong><small>{[item.reference, itemDetail(item), item.quantity > 1 && `${cop(item.price)} cada una`].filter(Boolean).join(" · ")}</small></td><td>{cop(item.price * item.quantity)}</td></tr>)}
          {sale.discount > 0 && <tr><td>Descuento</td><td>{cop(-sale.discount)}</td></tr>}
          {sale.delivery && <tr><td>Envío<small>{sale.delivery.address}</small></td><td>{cop(sale.delivery.cost)}</td></tr>}
        </tbody><tfoot><tr><td>Total</td><td>{cop(sale.total)}</td></tr></tfoot></table>
        <section><h3>Cliente</h3>
          {sale.customer ? <dl className="adm-cash-detail__client">
            <div><dt>Nombre</dt><dd>{sale.customer.name}</dd></div>
            {sale.customer.document && <div><dt>Cédula</dt><dd>{sale.customer.document}</dd></div>}
            {sale.customer.phone && <div><dt>Celular</dt><dd>{sale.customer.phone}</dd></div>}
            {sale.customer.email && <div><dt>Correo</dt><dd>{sale.customer.email}</dd></div>}
          </dl> : <p>Consumidor final</p>}
        </section>
        <section><h3>Pagos</h3>{sale.payments.length ? <table><tbody>{sale.payments.map((item) => <tr key={item.id}><td>{item.amount < 0 ? `Devolución · ${item.method}` : item.method}<small>{longDate(item.at)}{item.received && ` · Recibido ${cop(item.received)}, cambio ${cop(item.received - item.amount)}`}</small></td><td>{cop(item.amount)}</td></tr>)}</tbody></table> : <p>Aún no hay pagos.</p>}</section>
        {balance > 0 && <form className="adm-collect" onSubmit={(event) => void collect(event)} noValidate>
          <h3>Debe {cop(balance)}</h3>
          <fieldset disabled={busy}>
            <Choice label="Pago" value={charge} options={[{ value: "todo", label: "Paga todo" }, { value: "abono", label: "Abona" }]} onChange={(value) => { setCharge(value); setError(""); }} />
            <PaymentFields draft={payment} due={balance} partial={charge === "abono"} onChange={(draft) => { setPayment(draft); setError(""); }} />
            <button type="submit" className="adm-btn adm-btn--primary adm-btn--full" aria-label="Registrar pago">{busy ? "Guardando…" : "Registrar"}</button>
          </fieldset>
        </form>}
      </div>
      <footer>{error && <p className="adm-problem" role="alert">{error}</p>}<div className="adm-actions">
        {!sale.cancelledAt && <button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" onClick={() => void cancel()} disabled={busy}><Undo2 size={16} />Anular</button>}
        {receiptLink(sale) && <a className="adm-btn adm-btn--filled" href={receiptLink(sale)} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>}
        <button type="button" className="adm-btn adm-btn--filled" onClick={() => setPrinting(true)}><Printer size={16} />Imprimir</button>
      </div></footer>
    {printing && <Receipt sale={sale} onDone={() => setPrinting(false)} />}
  </div>;
}
