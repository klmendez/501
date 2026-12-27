import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, ChevronDown, DollarSign, MessageCircle, Minus, Plus, Printer, Search, Trash2 } from "lucide-react";
import type { Product } from "../data";
import { adminRequest, errorText } from "./api";
import { cashCategories } from "./cashCategories";
import { count, plain, suggestedSizes } from "./fields";
import PaymentFields, { emptyPayment, paymentPayload, paymentProblem } from "./PaymentFields";
import Receipt from "./Receipt";
import { balanceOf, cop, emailPattern, receiptLink, type Customer, type Sale, type SaleItem, type SalesBook, type Seller } from "./sales";
import { Choice, MoneyInput, type Ask } from "./ui";
import SellerPicker from "./SellerPicker";
import { useDesk } from "./useDesk";

type Line = Omit<SaleItem, "reference"> & { key: string; product?: Product };
type Stage = "pick" | "review" | "customer" | "pay";
type CustomerView = "lookup" | "selected" | "create" | "edit";
const emptyCustomer = { name: "", phone: "", email: "", document: "" };
const digits = (value: string) => value.replace(/\D/g, "");
const cellDigits = (value: string) => digits(value).replace(/^57(?=3\d{9}$)/, "");
const documentDigits = (value: string) => value.trim().replace(/[.\s-]/g, "");
const PAGE = 12;
const mobileCash = "(max-width: 820px)";
const isMobileCash = () => window.matchMedia(mobileCash).matches;
function watchMobileCash(update: () => void) {
  const media = window.matchMedia(mobileCash);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export default function SaleForm({ password, products, book, ask, reload, onPending, saveSeller, header, active }: {
  password: string; products: Product[]; book: SalesBook; ask: Ask; reload: () => Promise<unknown>;
  onPending: (pending: boolean) => void; saveSeller: (seller: Seller, update: boolean) => Promise<void>;
  header: HTMLDivElement | null;
  active: boolean;
}) {
  const mobile = useSyncExternalStore(watchMobileCash, isMobileCash, () => false);
  const desk = useDesk();
  const [sellerId, setSellerId] = useState("");
  const [sellerOpen, setSellerOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("pick");
  const [lines, setLines] = useState<Line[]>([]);
  const [account, setAccount] = useState(false);
  const [accountAmount, setAccountAmount] = useState(0);
  const [other, setOther] = useState(false);
  const [otherName, setOtherName] = useState("");
  const [expandedLine, setExpandedLine] = useState("");
  const [query, setQuery] = useState("");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [customer, setCustomer] = useState(emptyCustomer);
  const [customerType, setCustomerType] = useState<"generic" | "personal">("generic");
  const [customerView, setCustomerView] = useState<CustomerView>("lookup");
  const [customerQuery, setCustomerQuery] = useState("");
  const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [shipping, setShipping] = useState<"tienda" | "envio">("tienda");
  const [delivery, setDelivery] = useState({ address: "", cost: 0 });
  const [payment, setPayment] = useState(emptyPayment);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [finished, setFinished] = useState<Sale | null>(null);
  const [printing, setPrinting] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const customerName = useRef<HTMLInputElement>(null);
  const ticket = useRef<HTMLElement>(null);
  const attempt = useRef({ body: "", id: "" });
  const saving = useRef(false);

  const activeSellers = (book.sellers ?? []).filter((seller) => seller.active);
  const seller = activeSellers.find((item) => item.id === sellerId);
  const categories = cashCategories(book);
  const pieces = lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = account ? accountAmount : lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const total = subtotal - discount + (shipping === "envio" ? delivery.cost : 0);
  const hasSale = account || lines.length > 0;
  const hasDraft = lines.length > 0 || accountAmount > 0 || Boolean(otherName.trim());
  useEffect(() => { onPending(hasDraft); }, [hasDraft, onPending]);
  useEffect(() => { if (!active) setSellerOpen(false); }, [active]);

  const matching = catalogOpen || desk ? products.filter((product) => {
    const label = plain(`${product.name} ${product.reference} ${product.brand} ${product.category}`);
    return plain(query).split(/\s+/).every((word) => label.includes(word));
  }) : [];
  const search = customerQuery.trim();
  const lookup = digits(search);
  const numericSearch = /^[+\d.\s()-]+$/.test(search);
  const canSearch = numericSearch ? lookup.length >= 2 : plain(search).length >= 2;
  const suggestions = !canSearch || customerView !== "lookup" ? [] : book.customers.filter((item) => numericSearch
    ? item.document?.includes(lookup) || item.phone.includes(cellDigits(search))
    : plain(item.name).includes(plain(search))).slice(0, 8);

  const selectSeller = (id: string) => {
    setSellerId(id);
    setSellerOpen(false);
    setProblem("");
  };
  const showStage = (next: Stage) => {
    setStage(next);
    setProblem("");
    if (desk) return;
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  };
  const previousStage = { pick: "pick", review: "pick", customer: "review", pay: "customer" } as const;
  const addLine = (incoming: Omit<Line, "key" | "quantity">) => {
    const key = crypto.randomUUID();
    if (account) { setAccount(false); setAccountAmount(0); }
    // En computador la venta está al lado: si falta el precio, queda listo para escribirlo.
    if (desk && !incoming.price) requestAnimationFrame(() => ticket.current?.querySelector<HTMLInputElement>(".adm-cash__lines li:last-child .adm-cash__line-price input")?.focus());
    setLines((current) => {
      const existing = current.find((item) => item.categoryId === incoming.categoryId && item.product?.reference === incoming.product?.reference
        && item.name === incoming.name && item.price === incoming.price && item.color === incoming.color && item.size === incoming.size);
      if (existing) return current.map((item) => item === existing ? { ...item, quantity: Math.min(999, item.quantity + 1) } : item);
      return current.length < 60 ? [...current, { ...incoming, key, quantity: 1 }] : current;
    });
  };
  const editLine = (key: string, changes: Partial<Line>) => {
    setProblem("");
    setLines((current) => current.map((item) => item.key === key ? { ...item, ...changes } : item));
  };
  const removeLine = (key: string) => {
    setLines((current) => current.filter((item) => item.key !== key));
    if (lines.length === 1) showStage("pick");
  };
  const splitLine = (line: Line) => {
    const key = crypto.randomUUID();
    setLines((current) => current.flatMap((item) => item.key === line.key ? [{ ...item, quantity: item.quantity - 1 }, { ...item, key, quantity: 1 }] : [item]));
  };
  const clear = () => {
    setLines([]);
    setAccount(false);
    setAccountAmount(0);
    setOther(false);
    setOtherName("");
    setExpandedLine("");
    setQuery("");
    setCatalogOpen(false);
    setDiscount(0);
    setShipping("tienda");
    setDelivery({ address: "", cost: 0 });
    setCustomer(emptyCustomer);
    setCustomerQuery("");
    setCustomerType("generic");
    setCustomerView("lookup");
    setAdjustmentsOpen(false);
    setSellerId("");
    setSellerOpen(false);
    setPayment(emptyPayment);
    attempt.current = { body: "", id: "" };
    showStage("pick");
  };
  const reviewProblem = () => {
    if (account && !accountAmount) return "Escribe el valor de la cuenta.";
    const missing = lines.find((line) => !line.price);
    if (missing) return `Escribe el precio de ${missing.name}.`;
    if (discount > subtotal) return "El descuento supera el subtotal.";
    if (shipping === "envio" && !delivery.address.trim()) return "Escribe la dirección del envío.";
    if (total <= 0 || total > 100_000_000) return "Revisa el total de la venta.";
    return "";
  };
  const toCustomer = () => {
    const issue = reviewProblem();
    if (issue) {
      if (discount > subtotal || (shipping === "envio" && !delivery.address.trim())) setAdjustmentsOpen(true);
      setProblem(issue);
      return;
    }
    showStage("customer");
  };
  const empty = async () => {
    if (await ask({ title: "¿Vaciar la venta?", text: "Se quitarán los datos de esta venta.", action: "Vaciar", danger: true })) clear();
  };
  const startAccount = async () => {
    if (lines.length && !await ask({ title: "¿Cobrar solo el total?", text: "Las prendas seleccionadas se quitarán de esta venta.", action: "Continuar" })) return;
    setLines([]);
    setAccount(true);
    setDiscount(0);
    setShipping("tienda");
    setDelivery({ address: "", cost: 0 });
    showStage("review");
  };
    const contact = { name: customer.name.trim(), phone: cellDigits(customer.phone), email: customer.email.trim(), document: documentDigits(customer.document) };
  const contactIssue = customerType === "generic" ? "" : !contact.name ? "Escribe el nombre del cliente."
    : customer.phone.trim() && !/^3\d{9}$/.test(contact.phone) ? "Revisa el celular del cliente."
    : contact.email && !emailPattern.test(contact.email) ? "Revisa el correo del cliente."
    : contact.document && !/^\d{1,15}$/.test(contact.document) ? "Escribe la cédula en números." : "";
  const showContactIssue = () => {
    if (customerView === "lookup") {
      setProblem(!canSearch ? "Busca un cliente o elige Genérico." : suggestions.length ? "Selecciona un cliente de la lista." : "Toca Agregar datos para registrarlo.");
    } else {
      if (customerView === "selected") setCustomerView("edit");
      setProblem(contactIssue);
    }
  };
  const toPayment = () => {
    if (contactIssue) { showContactIssue(); return; }
    showStage("pay");
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving.current) return;
    const issue = reviewProblem();
    if (issue) { showStage("review"); if (discount > subtotal || (shipping === "envio" && !delivery.address.trim())) setAdjustmentsOpen(true); setProblem(issue); return; }
    if (!seller) { setSellerOpen(true); setProblem("Selecciona quién realizó la venta."); return; }
    if (contactIssue) { showStage("customer"); showContactIssue(); return; }
    const paymentIssue = paymentProblem(payment, total, false);
    if (paymentIssue) { setProblem(paymentIssue); return; }
    const sale = {
      sellerId: seller.id, accountAmount: account ? accountAmount : null,
      items: lines.map(({ product, name, price, quantity, size, color, categoryId }) => ({ name, price, quantity, size, color, categoryId, reference: product?.reference ?? null })),
      discount, customer: customerType === "generic" ? null : contact, delivery: shipping === "envio" ? delivery : null,
      payment: paymentPayload(payment, total, false),
    };
    const body = JSON.stringify(sale);
    if (attempt.current.body !== body) attempt.current = { body, id: crypto.randomUUID() };
    saving.current = true;
    setBusy(true);
    setProblem("");
    try {
      const result = await adminRequest<{ sale: Sale }>(password, "sale-create", { ...sale, requestId: attempt.current.id });
      clear();
      setFinished(result.sale);
      void reload();
    } catch (cause) {
      setProblem(errorText(cause));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const editCustomer = (key: keyof typeof emptyCustomer, value: string) => {
    setCustomer((current) => ({ ...current, [key]: value }));
    setProblem("");
  };
  const useCustomer = (item: Customer) => {
    setCustomer({ name: item.name, phone: item.phone, email: item.email ?? "", document: item.document ?? "" });
    setCustomerQuery("");
    setCustomerView(item.name ? "selected" : "lookup");
    setProblem("");
  };
  const addCustomer = () => {
    const draft = { ...emptyCustomer };
    if (numericSearch) {
      const phone = cellDigits(search);
      if ((search.startsWith("+57") || lookup.length === 10) && /^3\d{9}$/.test(phone)) draft.phone = phone;
      else if (/^\d{1,15}$/.test(documentDigits(search))) draft.document = documentDigits(search);
    } else {
      draft.name = search.slice(0, 120);
    }
    setCustomer(draft);
    setCustomerView("create");
    setProblem("");
    if (!draft.name) requestAnimationFrame(() => customerName.current?.focus({ preventScroll: true }));
  };

  if (finished) {
    const received = finished.payments[0]?.received;
    return <section className="adm-cash adm-cash__done" aria-label="Venta registrada">
      <span className="adm-cash__done-icon" aria-hidden="true"><Check size={64} strokeWidth={3} /></span>
      <h2 ref={heading} tabIndex={-1}>¡Venta registrada!</h2>
      <p className="adm-note">Venta {finished.number}</p>
      <b>{cop(finished.total)}</b>
      {received ? <p className="adm-change">Entrega de cambio <strong>{cop(received - finished.payments[0].amount)}</strong></p> : null}
      {balanceOf(finished) > 0 && <p>Saldo de {finished.customer?.name} · {cop(balanceOf(finished))}</p>}
      <div className="adm-actions">
        <button type="button" className="adm-btn adm-btn--primary adm-cash__done-next" onClick={() => { setFinished(null); showStage("pick"); }}>Nueva venta</button>
        <button type="button" className="adm-btn adm-btn--filled" onClick={() => setPrinting(true)}><Printer size={18} />Imprimir</button>
        {receiptLink(finished) && <a className="adm-btn adm-btn--filled" href={receiptLink(finished)} target="_blank" rel="noreferrer"><MessageCircle size={18} />WhatsApp</a>}
      </div>
      {printing && <Receipt sale={finished} onDone={() => setPrinting(false)} />}
    </section>;
  }

  const sellerPicker = <SellerPicker sellers={activeSellers} selected={seller} open={sellerOpen} disabled={busy} onToggle={() => setSellerOpen(!sellerOpen)} onSelect={selectSeller} saveSeller={saveSeller} />;
  const quickCategory = (category: (typeof categories)[number]) => {
    const selected = lines.filter((line) => line.categoryId === category.id).reduce((sum, line) => sum + line.quantity, 0);
    return <button className="adm-cash__tile" data-selected={selected > 0 || undefined} type="button" key={category.id} onClick={() => addLine({ categoryId: category.id, name: category.name, price: category.suggested, size: "", color: "" })}>
      <img src={category.image} alt="" />
      <strong>{category.name}</strong>
      {selected > 0 && <sup className="adm-cash__selected" aria-label={count(selected, "seleccionada", "seleccionadas")}>{selected}</sup>}
      <small>{category.suggested ? cop(category.suggested) : "Fijar precio"}</small>
    </button>;
  };
  const accountTile = <button className="adm-cash__tile adm-cash__tile--account" type="button" aria-label="Cobrar solo el total" onClick={() => void startAccount()}>
    <DollarSign size={25} aria-hidden="true" /><strong>Total</strong>
  </button>;
  const saleCount = account ? "Cuenta completa" : count(pieces, "prenda", "prendas");
  const actionLabel = !seller ? "Vendedor" : stage === "pay" ? busy ? "Registrando…" : "Registrar" : stage === "review" ? "Cliente" : "Cobrar";
  const actionName = !seller ? "Elegir vendedor" : stage === "pay" ? "Registrar venta" : stage === "review" ? "Continuar a cliente" : "Cobrar";
  const lineList = (review: boolean) => <ul className="adm-cash__lines" aria-label="Prendas de la venta">{lines.map((line) => <li key={line.key}>
    <div className="adm-cash__line">
      {review ? <button className="adm-cash__line-details" type="button" aria-label={`Detalles de ${line.name}`} aria-expanded={expandedLine === line.key} aria-controls={`line-extra-${line.key}`} onClick={() => setExpandedLine(expandedLine === line.key ? "" : line.key)}>
        <strong>{line.name}</strong><ChevronDown size={13} aria-hidden="true" />
      </button> : <div><strong>{line.name}</strong>{line.product && <small>{line.product.reference}</small>}</div>}
      <div className="adm-quantity" role="group" aria-label={`Cantidad de ${line.name}`}>
        <button type="button" aria-label={`Restar ${line.name}`} onClick={() => line.quantity === 1 ? removeLine(line.key) : editLine(line.key, { quantity: line.quantity - 1 })}><Minus size={16} /></button>
        <output>{line.quantity}</output>
        <button type="button" aria-label={`Sumar ${line.name}`} disabled={line.quantity === 999} onClick={() => editLine(line.key, { quantity: line.quantity + 1 })}><Plus size={16} /></button>
      </div>
      {review ? <div className="adm-cash__line-price">
        <MoneyInput label={`Precio por unidad de ${line.name}`} hideLabel value={line.price} invalid={Boolean(problem) && !line.price} onChange={(price) => editLine(line.key, { price })} />
      </div> : <span className="adm-cash__line-total">{line.price > 0 ? cop(line.quantity * line.price) : "Sin precio"}</span>}
    </div>
    {review && <div id={`line-extra-${line.key}`} className="adm-cash__line-extra" hidden={expandedLine !== line.key}>
      {line.product && <p className="adm-note">{line.product.reference}</p>}
        <div className="adm-pair">
          <div className="adm-field">
            <label htmlFor={`size-${line.key}`}>Talla</label>
            <input id={`size-${line.key}`} maxLength={40} value={line.size} list={line.product ? `sizes-${line.key}` : undefined} onChange={(event) => editLine(line.key, { size: event.target.value })} />
            {line.product && <datalist id={`sizes-${line.key}`}>{(line.product.sizes.length ? line.product.sizes : suggestedSizes(line.product.category)).map((size) => <option key={size} value={size} />)}</datalist>}
          </div>
          <div className="adm-field">
            <label htmlFor={`color-${line.key}`}>Color</label>
            <input id={`color-${line.key}`} maxLength={40} list={line.product ? `colors-${line.key}` : undefined} value={line.color} onChange={(event) => editLine(line.key, { color: event.target.value })} />
            {line.product && <datalist id={`colors-${line.key}`}>{line.product.colors.map((color) => <option key={color} value={color} />)}</datalist>}
          </div>
        </div>
      <div className="adm-actions">
        {line.quantity > 1 && <button type="button" className="adm-btn adm-btn--filled" aria-label={`Separar una unidad de ${line.name}`} disabled={lines.length >= 60} onClick={() => splitLine(line)}>Separar</button>}
        <button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" aria-label={`Quitar ${line.name}`} onClick={() => removeLine(line.key)}><Trash2 size={16} />Quitar</button>
      </div>
    </div>}
  </li>)}</ul>;


  const searchRow = <div className="adm-cash__search-row">
            <label className="adm-search adm-cash__search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar en el catálogo" placeholder="Buscar en el catálogo" value={query} onFocus={() => setCatalogOpen(true)} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} /></label>
            {catalogOpen && <button type="button" className="adm-btn adm-btn--filled" aria-label="Cerrar catálogo" onClick={() => { setCatalogOpen(false); setQuery(""); }}>Cerrar</button>}
          </div>;
  const productList = <>
            {matching.length ? <ul className="adm-pick">{matching.slice(0, limit).map((product) => {
              const price = book.prices[product.reference] || categories.find((item) => item.catalog === product.category)?.suggested || 0;
              return <li key={product.reference}><button type="button" onClick={() => addLine({ product, name: product.name, price, size: "", color: product.colors.length === 1 ? product.colors[0] : "" })}>
                <img src={product.image} alt="" loading="lazy" /><span><strong>{product.name}</strong>{product.reference}{price > 0 && <b>{cop(price)}</b>}</span><Plus size={18} aria-hidden="true" />
              </button></li>;
            })}</ul> : <p className="adm-note">No hay coincidencias.</p>}
            {matching.length > limit && <button type="button" className="adm-btn adm-btn--filled adm-btn--full" aria-label="Ver más prendas" onClick={() => setLimit(limit + PAGE)}>Más</button>}
  </>;
  const tiles = <div className="adm-cash__categories" role="group" aria-label="Categorías de caja">
            {categories.map(quickCategory)}
            {accountTile}
            <button className="adm-cash__tile" type="button" aria-label="Otra prenda" aria-expanded={other} onClick={() => setOther(!other)}><Plus size={24} aria-hidden="true" /><strong>Otra</strong></button>
          </div>;
  const otherField = <div className="adm-inline adm-field">
            <input aria-label="Nombre de la prenda" placeholder="Nombre de la prenda" maxLength={120} value={otherName} onChange={(event) => setOtherName(event.target.value)} />
            <button type="button" className="adm-btn adm-btn--filled" onClick={() => {
              addLine({ name: otherName.trim() || "Prenda", price: 0, size: "", color: "" });
              setOtherName(""); setOther(false);
            }}>Agregar</button>
          </div>;
  const adjustmentFields = <div id="cash-adjustments" className="adm-cash__fields" hidden={!adjustmentsOpen}>
            <Choice label="Entrega" value={shipping} options={[{ value: "tienda", label: "En tienda" }, { value: "envio", label: "Envío" }]} onChange={(value) => { setShipping(value); setProblem(""); }} />
            {shipping === "envio" && <div className="adm-field"><label htmlFor="sale-address">Dirección y barrio</label><input id="sale-address" maxLength={200} value={delivery.address} onChange={(event) => { setDelivery({ ...delivery, address: event.target.value }); setProblem(""); }} /></div>}
            <div className="adm-pair">
              <MoneyInput label="Descuento" value={discount} onChange={(value) => { setDiscount(value); setProblem(""); }} />
              {shipping === "envio" && <MoneyInput label="Valor del envío" value={delivery.cost} onChange={(cost) => { setDelivery({ ...delivery, cost }); setProblem(""); }} />}
            </div>
          </div>;
  const paymentFields = <PaymentFields draft={payment} due={total} partial={false} onChange={(value) => { setPayment(value); setProblem(""); }} />;
  const customerFields = <>
        <Choice label="Tipo de cliente" hideLabel value={customerType} options={[{ value: "generic", label: "Genérico" }, { value: "personal", label: "Personalizado" }]} onChange={(value) => { setCustomerType(value); setProblem(""); }} />
        {customerType === "generic" ? <p className="adm-note">Consumidor final</p> : <div className="adm-cash__customer">
          {customerView === "lookup" && <label className="adm-search adm-cash__search"><Search size={18} aria-hidden="true" />
            <input type="search" aria-label="Buscar cliente" placeholder="Cédula, celular o nombre" value={customerQuery} onChange={(event) => { setCustomerQuery(event.target.value); setProblem(""); }} />
          </label>}
          {suggestions.length > 0 && <ul className="adm-cash__people">{suggestions.map((item) => <li key={item.document || item.phone || item.email || item.name}>
            <button className="adm-cash__row" type="button" onClick={() => useCustomer(item)}>
              <span><strong>{item.name}</strong><small>{[item.document && `C.C. ••${item.document.slice(-4)}`, item.phone].filter(Boolean).join(" · ")}</small></span><ArrowRight size={17} aria-hidden="true" />
            </button>
          </li>)}</ul>}
          {customerView === "lookup" && canSearch && !suggestions.length && <>
            <p className="adm-note" role="status">No está registrado.</p>
            <button type="button" className="adm-btn adm-btn--filled adm-btn--full" onClick={addCustomer}><Plus size={16} />Agregar datos</button>
          </>}
          {customerView === "create" && <div className="adm-cash__customer-row">
            <strong>Cliente nuevo</strong>
            <button type="button" className="adm-btn adm-btn--filled" aria-label="Volver a buscar cliente" onClick={() => { setCustomer(emptyCustomer); setCustomerView("lookup"); setProblem(""); }}><Search size={16} />Buscar</button>
          </div>}
          {(customerView === "selected" || customerView === "edit") && <>
            <div><strong>{customer.name || "Cliente"}</strong>{customer.phone && <p className="adm-note">{customer.phone}</p>}</div>
            <div className="adm-actions">
              {customerView === "selected" && <button type="button" className="adm-btn adm-btn--filled" aria-label="Editar datos" onClick={() => setCustomerView("edit")}>Editar</button>}
              <button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" aria-label="Quitar cliente" onClick={() => useCustomer(emptyCustomer)}>Quitar</button>
            </div>
          </>}
          {(customerView === "create" || customerView === "edit") && <div className="adm-cash__contact">
              <div className="adm-field"><label htmlFor="cash-name">Nombre</label><input ref={customerName} id="cash-name" autoComplete="off" maxLength={120} value={customer.name} onChange={(event) => editCustomer("name", event.target.value)} /></div>
              <div className="adm-field"><label htmlFor="cash-document">Cédula</label><input id="cash-document" autoComplete="off" inputMode="numeric" maxLength={20} value={customer.document} onChange={(event) => editCustomer("document", event.target.value)} /></div>
              <div className="adm-field"><label htmlFor="cash-phone">Celular</label><input id="cash-phone" autoComplete="off" type="tel" maxLength={20} value={customer.phone} onChange={(event) => editCustomer("phone", event.target.value)} /></div>
              <div className="adm-field"><label htmlFor="cash-email">Correo</label><input id="cash-email" autoComplete="off" type="email" maxLength={254} value={customer.email} onChange={(event) => editCustomer("email", event.target.value)} /></div>
            </div>}
        </div>}
  </>;
  const submitForm = (event: FormEvent) => stage === "pay" || desk ? void save(event) : event.preventDefault();
  const ignoreEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement && ["text", "tel", "email", "search"].includes(event.target.type)) event.preventDefault();
  };

  // Computador: prendas a la izquierda y la venta completa, siempre a la vista, a la derecha.
  if (desk) return <form className="adm-cash" onSubmit={submitForm} onKeyDown={ignoreEnter} noValidate>
    <fieldset disabled={busy} className="adm-desk-columns adm-desk-sale">
      <div className="adm-desk-sale__pick">
        {searchRow}
        {!query.trim() && <>{tiles}{other && otherField}<h2>Del catálogo</h2></>}
        {productList}
      </div>
      <aside ref={ticket} className="adm-desk-side adm-desk-ticket" aria-label="Venta actual">
        <header className="adm-desk-side__head"><h2>Venta actual</h2>{hasSale && <button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" onClick={() => void empty()}>Vaciar</button>}</header>
        {active && sellerPicker}
        {hasSale ? <div className="adm-desk-ticket__body">
          {account ? <MoneyInput label="Valor de la cuenta" value={accountAmount} onChange={(value) => { setAccountAmount(value); setProblem(""); }} /> : <>
            {lineList(true)}
            <button type="button" className="adm-btn adm-btn--filled adm-btn--full" aria-expanded={adjustmentsOpen} aria-controls="cash-adjustments" onClick={() => setAdjustmentsOpen(!adjustmentsOpen)}>Descuento y entrega<ChevronDown size={15} aria-hidden="true" /></button>
            {adjustmentFields}
          </>}
          <section><h3>Cliente</h3>{customerFields}</section>
          <section>{paymentFields}</section>
        </div> : <p className="adm-desk-side__empty">Toca una prenda para empezar la venta.</p>}
        {hasSale && <footer className="adm-desk-ticket__foot">
          <p aria-live="polite"><span>{saleCount}</span><strong>{cop(total)}</strong></p>
          {problem && <p className="adm-problem" role="alert">{problem}</p>}
          {seller ? <button key="save" type="submit" className="adm-btn adm-btn--primary adm-btn--full">{busy ? "Registrando…" : "Registrar venta"}</button>
            : <button key="seller" type="button" className="adm-btn adm-btn--primary adm-btn--full" onClick={() => setSellerOpen(true)}>Elegir vendedor</button>}
        </footer>}
      </aside>
    </fieldset>
  </form>;

  return <form className={`adm-cash adm-cash--${stage} ${hasSale ? "adm-cash--with-footer" : ""}`} onSubmit={submitForm} onKeyDown={ignoreEnter} noValidate>
    <fieldset disabled={busy} className="adm-cash__body">
      <div className={`adm-cash__heading ${stage === "pick" && !account ? "adm-cash__heading--pick" : ""}`}>
        {stage !== "pick" && <button type="button" className="adm-btn adm-btn--filled adm-btn--icon" aria-label="Volver al paso anterior" onClick={() => showStage(previousStage[stage])}><ArrowLeft size={21} /></button>}
        <h2 tabIndex={-1} ref={heading}>{stage === "pick" ? "¿Qué vas a vender?" : stage === "pay" ? "Cobro" : stage === "customer" ? "Cliente" : account ? "Cuenta completa" : "Tu venta"}</h2>
        {hasSale && stage !== "pick" && <button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" onClick={() => void empty()}>Vaciar</button>}
      </div>
      {active && (mobile && header ? createPortal(sellerPicker, header) : sellerPicker)}
      {stage === "pick" && <>
        {!account && <>
          {searchRow}
          {catalogOpen ? <div>
            {productList}
          </div> : tiles}
          {other && !catalogOpen && otherField}
          {lines.length > 0 && <div className="adm-cash__current">
            <div className="adm-cash__current-head"><h3>Venta actual</h3><button type="button" className="adm-btn adm-btn--filled adm-btn--soft-danger" onClick={() => void empty()}>Vaciar</button></div>
            {lineList(false)}
          </div>}
        </>}
        {account && <div className="adm-actions">
          <button type="button" className="adm-btn adm-btn--filled" aria-label="Editar cuenta completa" onClick={() => showStage("review")}>Editar</button>
          <button type="button" className="adm-btn adm-btn--filled" aria-label="Volver a seleccionar prendas" onClick={() => { setAccount(false); setAccountAmount(0); }}>Prendas</button>
        </div>}
      </>}
      {stage === "review" && <>
        {account ? <MoneyInput label="Valor de la cuenta" value={accountAmount} onChange={(value) => { setAccountAmount(value); setProblem(""); }} /> : lineList(true)}
        {!account && <>
          <div className="adm-actions">
            <button type="button" className="adm-btn adm-btn--filled" aria-label="Agregar otra prenda" onClick={() => showStage("pick")}><Plus size={16} />Agregar</button>
            <button type="button" className="adm-btn adm-btn--filled" aria-label="Descuento y entrega" aria-expanded={adjustmentsOpen} aria-controls="cash-adjustments" onClick={() => setAdjustmentsOpen(!adjustmentsOpen)}>Ajustes<ChevronDown size={15} aria-hidden="true" /></button>
          </div>
          {adjustmentFields}
        </>}
      </>}
      {stage === "pay" && paymentFields}
      {stage === "customer" && customerFields}
    </fieldset>
    {hasSale && <footer className="adm-cash__footer">
      {problem && <p className="adm-problem" role="alert">{problem}</p>}
      <p className="adm-cash__footer-total" aria-live="polite"><strong>{cop(total)}</strong><small>{saleCount}</small></p>
      {stage === "pay" && seller ? <button key="save" type="submit" className="adm-btn adm-btn--primary adm-cash__action" aria-label={actionName} disabled={busy}>{actionLabel}</button>
        : <button key="continue" type="button" className="adm-btn adm-btn--primary adm-cash__action" aria-label={actionName} onClick={(event) => {
          event.preventDefault();
          if (!seller) setSellerOpen(true);
          else if (stage === "pick") showStage("review");
          else if (stage === "review") toCustomer();
          else toPayment();
        }}>{actionLabel}</button>}
    </footer>}
  </form>;
}
