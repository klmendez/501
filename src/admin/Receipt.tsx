import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { WHATSAPP_PHONE } from "../config";
import { balanceOf, cop, itemDetail, longDate, paidOf, type Sale } from "./sales";

// Recibo para impresora térmica de 80 mm. Solo es visible al imprimir.
export default function Receipt({ sale, onDone }: { sale: Sale; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const finish = () => done.current();
    window.addEventListener("afterprint", finish);
    const timer = window.setTimeout(() => window.print());
    return () => { window.clearTimeout(timer); window.removeEventListener("afterprint", finish); };
  }, []);
  const balance = balanceOf(sale);
  return createPortal(<article className="adm-receipt">
    <h1>501</h1>
    <p>Almacén 501 · Denim &amp; Style<br />Carrera 12 # 6-06, Barrio Valencia<br />Popayán, Cauca · {WHATSAPP_PHONE.replace(/^57/, "")}</p>
    <p>Comprobante de venta {sale.number}<br />{longDate(sale.createdAt)}<br />Cliente: {sale.customer?.name ?? "Consumidor final"}{sale.delivery && <><br />Envío a: {sale.delivery.address}</>}</p>
    <table><tbody>
      {sale.accountAmount && <tr><td>Cuenta completa</td><td>{cop(sale.accountAmount)}</td></tr>}
      {sale.items.map((item, index) => <tr key={index}><td>{item.quantity} × {item.name}{itemDetail(item) && <><br />{itemDetail(item)}</>}</td><td>{cop(item.price * item.quantity)}</td></tr>)}
      {sale.discount > 0 && <tr><td>Descuento</td><td>{cop(-sale.discount)}</td></tr>}
      {sale.delivery && <tr><td>Envío</td><td>{cop(sale.delivery.cost)}</td></tr>}
    </tbody><tfoot>
      <tr><td>Total</td><td>{cop(sale.total)}</td></tr>
    </tfoot></table>
    {sale.cancelledAt ? <p><strong>VENTA ANULADA</strong></p> : <p>
      {sale.payments.map((payment) => <span key={payment.id}>{payment.method}: {cop(payment.amount)}{payment.received && ` (recibido ${cop(payment.received)}, cambio ${cop(payment.received - payment.amount)})`}<br /></span>)}
      {balance > 0 && <strong>Abonado: {cop(paidOf(sale))} · Saldo: {cop(balance)}</strong>}
    </p>}
    <p>¡Gracias por tu compra!</p>
  </article>, document.body);
}
