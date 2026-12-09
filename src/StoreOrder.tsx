import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Product } from "./data";
import { readSelection, selectionLink, type SelectionLine } from "./orderSelection";
import { WHATSAPP_PHONE } from "./config";
import "./store-order.css";

export type CartLine = SelectionLine & { key: string; product: Product; details: string };

type Props = {
  lines: CartLine[];
  preview: boolean;
  onKeepOpen: () => void;
  onClose: () => void;
  onCatalog: () => void;
  onQuantityChange: (key: string, delta: number) => void;
};

export function CartDrawer({ lines, preview, onKeepOpen, onClose, onCatalog, onQuantityChange }: Props) {
  const [step, setStep] = useState<"items" | "customer" | "delivery">("items");
  const [customer, setCustomer] = useState({ name: "", phone: "", email: "", birthday: "", city: "", wholesale: false });
  const [delivery, setDelivery] = useState({ method: "ship", destination: "", department: "", address: "", neighborhood: "", recipient: "", notes: "" });
  const heading = useRef<HTMLHeadingElement>(null);
  const count = lines.reduce((total, line) => total + line.quantity, 0);
  const title = step === "items" ? `Mi pedido (${count})` : step === "customer" ? "Tus datos" : "Entrega";
  useEffect(() => {
    if (!preview) heading.current?.focus();
  }, [preview, step]);

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "customer") {
      setDelivery(current => ({ ...current, destination: current.destination || customer.city.trim() }));
      setStep("delivery");
      return;
    }
    const ship = delivery.method === "ship";
    const summary = [
      customer.wholesale ? "Hola, quiero cotizar este pedido al por mayor en Almacén 501." : "Hola, quiero cotizar este pedido en Almacén 501.",
      `Nombre: ${customer.name.trim()}`,
      `Celular: ${customer.phone.trim()}`,
      `Ciudad de origen: ${customer.city.trim()}`,
      customer.email.trim() && `Correo: ${customer.email.trim()}`,
      customer.birthday && `Cumpleaños: ${customer.birthday.split("-").reverse().join("/")}`,
      ship ? "Entrega por envío" : "Recoger en Almacén 501, Popayán",
      ship && `Destino: ${delivery.destination.trim()}, ${delivery.department.trim()}`,
      ship && `Dirección: ${delivery.address.trim()}`,
      ship && delivery.neighborhood.trim() && `Barrio o vereda: ${delivery.neighborhood.trim()}`,
      ship && delivery.recipient.trim() && `Recibe: ${delivery.recipient.trim()}`,
      delivery.notes.trim() && `Indicaciones: ${delivery.notes.trim()}`,
    ].filter(Boolean).join("\n");
    const link = `Ver selección completa: ${selectionLink(lines)}`;
    const list = lines.map(line => `• ${line.quantity} × ${line.product.name} (${line.reference}) · ${line.details}`).join("\n");
    const base = `${summary}\n\n${link}`;
    const detailed = `${base}\n\n${list}`;
    const message = encodeURIComponent(detailed).length < 4500 ? detailed : base;
    window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  return <div className="overlay" onMouseDown={onClose}>
    <aside className="cart-drawer order-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-heading"
      onMouseDown={event => event.stopPropagation()} onPointerDown={onKeepOpen}
      onKeyDown={event => { if (event.key === "Escape") onClose(); else onKeepOpen(); }}>
      <div className="drawer-head">
        <h3 id="cart-heading" ref={heading} tabIndex={-1}>{title}</h3>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar pedido"><X /></button>
      </div>
      {step === "items" ? <>
        <div className="cart-items">
          {lines.length ? lines.map(line => <div className="cart-item" key={line.key}>
            <img src={line.product.image} alt="" />
            <div className="cart-item__info"><strong>{line.product.name}</strong><small>{line.reference}</small><em>{line.details}</em></div>
            <div className="quantity">
              <button type="button" onClick={() => onQuantityChange(line.key, -1)} aria-label="Quitar una unidad"><Minus size={15} /></button>
              <span>{line.quantity}</span>
              <button type="button" onClick={() => onQuantityChange(line.key, 1)} aria-label="Agregar una unidad"><Plus size={15} /></button>
            </div>
          </div>) : <div className="cart-empty">
            <ShoppingBag size={34} /><h4>Tu pedido está vacío</h4>
            <button type="button" className="button" onClick={onCatalog}>Catálogo</button>
          </div>}
        </div>
        {count > 0 && <div className="cart-summary"><button type="button" className="button" onClick={() => setStep("customer")}>Continuar pedido</button></div>}
      </> : <form className="order-form" onSubmit={advance}>
        {step === "customer" ? <div className="order-fields" key="customer">
          <label>Tipo de compra<select value={customer.wholesale ? "wholesale" : "retail"} onChange={e => setCustomer({ ...customer, wholesale: e.target.value === "wholesale" })}><option value="retail">Al detal</option><option value="wholesale">Al por mayor</option></select></label>
          <label>Nombre completo<input required autoComplete="name" value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} maxLength={100} pattern=".*\S.*" /></label>
          <label>Celular<input required type="tel" autoComplete="tel" value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} placeholder="300 123 4567" pattern="[+]?\d(?:[ .\-]?\d){6,14}" /></label>
          <label>Ciudad de origen<input required autoComplete="address-level2" value={customer.city} onChange={e => setCustomer({ ...customer, city: e.target.value })} maxLength={70} pattern=".*\S.*" /></label>
          <label>Correo <small>(opcional)</small><input type="email" autoComplete="email" value={customer.email} onChange={e => setCustomer({ ...customer, email: e.target.value })} maxLength={120} /></label>
          <label>Fecha de cumpleaños <small>(opcional)</small><input type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} value={customer.birthday} onChange={e => setCustomer({ ...customer, birthday: e.target.value })} /></label>
        </div> : <div className="order-fields" key="delivery">
          <label>Cómo quieres recibirlo<select value={delivery.method} onChange={e => setDelivery({ ...delivery, method: e.target.value })}><option value="ship">Envío a domicilio</option><option value="pickup">Recoger en Popayán</option></select></label>
          {delivery.method === "ship" && <>
            <label>Ciudad o municipio de entrega<input required autoComplete="shipping address-level2" value={delivery.destination} onChange={e => setDelivery({ ...delivery, destination: e.target.value })} maxLength={80} pattern=".*\S.*" /></label>
            <label>Departamento<input required autoComplete="shipping address-level1" value={delivery.department} onChange={e => setDelivery({ ...delivery, department: e.target.value })} maxLength={80} pattern=".*\S.*" /></label>
            <label>Dirección de entrega<input required autoComplete="shipping street-address" value={delivery.address} onChange={e => setDelivery({ ...delivery, address: e.target.value })} placeholder="Calle o carrera, número y apartamento" maxLength={180} pattern=".*\S.*" /></label>
            <label>Barrio o vereda <small>(opcional)</small><input value={delivery.neighborhood} onChange={e => setDelivery({ ...delivery, neighborhood: e.target.value })} maxLength={100} /></label>
            <label>Persona que recibe <small>(si es otra)</small><input value={delivery.recipient} onChange={e => setDelivery({ ...delivery, recipient: e.target.value })} maxLength={100} /></label>
          </>}
          <label>Indicaciones de entrega <small>(opcional)</small><textarea rows={2} value={delivery.notes} onChange={e => setDelivery({ ...delivery, notes: e.target.value })} maxLength={240} /></label>
          <p>Confirmamos disponibilidad, costo de envío y forma de pago por WhatsApp.</p>
        </div>}
        <div className="order-form__actions">
          <button className="button order-back" type="button" onClick={() => setStep(step === "customer" ? "items" : "customer")}>Atrás</button>
          <button className="button" type="submit">{step === "customer" ? "Continuar" : "Abrir WhatsApp"}</button>
        </div>
      </form>}
    </aside>
  </div>;
}

export function SharedOrder({ hash, products, onCatalog }: { hash: string; products: Product[]; onCatalog: () => void }) {
  const lines = readSelection(hash);
  const byReference = new Map(products.map(product => [product.reference, product]));
  return <section className="shared-order container">
    <h1>Prendas del pedido</h1>
    {lines.length ? <ul className="shared-order__list">{lines.map((line, index) => {
      const product = byReference.get(line.reference);
      return <li key={index}>
        {product && <img src={product.image} alt="" loading="lazy" />}
        <div>
          <h2>{product ? <a href={`/catalogo?producto=${encodeURIComponent(line.reference)}`}>{product.name}</a> : line.reference}</h2>
          <p>{product ? `Ref. ${line.reference}` : "Referencia fuera del catálogo actual"}</p>
          <p>{line.quantity} × · Talla {line.size || "por confirmar"} · Color {line.color || "por confirmar"}</p>
        </div>
      </li>;
    })}</ul> : <p>El enlace no contiene una selección válida.</p>}
    <button type="button" className="button" onClick={onCatalog}>Ver catálogo</button>
  </section>;
}
