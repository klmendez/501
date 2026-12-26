import { cop, payMethods, type PayMethod } from "./sales";
import { Choice, MoneyInput } from "./ui";

export type PaymentDraft = { method: PayMethod; amount: number; received: number };
export const emptyPayment: PaymentDraft = { method: "Efectivo", amount: 0, received: 0 };

// "amount" es lo que se abona; "received", el billete que entrega el cliente.
export default function PaymentFields({ draft, due, partial, onChange }: { draft: PaymentDraft; due: number; partial: boolean; onChange: (draft: PaymentDraft) => void }) {
  const amount = partial ? draft.amount : due;
  const change = draft.received - amount;
  return <>
    <Choice label="Método de pago" value={draft.method} options={payMethods.map((value) => ({ value, label: value }))} onChange={(method) => onChange({ ...draft, method })} />
    {(partial || draft.method === "Efectivo") && <div className="adm-pair">
      {partial && <MoneyInput label="Valor que abona" value={draft.amount} onChange={(value) => onChange({ ...draft, amount: value })} />}
      {draft.method === "Efectivo" && <MoneyInput label="Recibes (opcional)" value={draft.received} onChange={(received) => onChange({ ...draft, received })} />}
    </div>}
    {draft.method === "Efectivo" && draft.received > 0 && amount > 0 && <p className={change < 0 ? "adm-problem" : "adm-change"} role="status">{change < 0 ? `Faltan ${cop(-change)}` : <>Cambio <strong>{cop(change)}</strong></>}</p>}
  </>;
}

export function paymentProblem(draft: PaymentDraft, due: number, partial: boolean) {
  const amount = partial ? draft.amount : due;
  if (!amount) return "Escribe cuánto abona.";
  if (amount > due) return `El abono supera el saldo de ${cop(due)}.`;
  if (draft.method === "Efectivo" && draft.received && draft.received < amount) return "El efectivo recibido no alcanza.";
  return "";
}
export const paymentPayload = (draft: PaymentDraft, due: number, partial: boolean) => ({
  method: draft.method, amount: partial ? draft.amount : due, ...(draft.method === "Efectivo" && draft.received && { received: draft.received }),
});
