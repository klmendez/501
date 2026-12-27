import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Contact, Ellipsis, ExternalLink, Eye, EyeOff, LayoutDashboard, LogOut, Megaphone, Package, ReceiptText, RefreshCw, Store, UsersRound, X } from "lucide-react";
import type { Product } from "../data";
import type { Promotion } from "../promotions";
import { adminRequest, errorText, type Campaigns, type Catalog } from "./api";
import Clients from "./Clients";
import Overview from "./Overview";
import Products, { type Filters } from "./Products";
import ProductEditor from "./ProductEditor";
import PromotionEditor, { type PromotionDraft } from "./PromotionEditor";
import Promotions from "./Promotions";
import SaleForm from "./SaleForm";
import { bogotaDay, periodRange, type SaleCategory, type SalesBook, type SalesSettings, type Seller } from "./sales";
import SalesHistory from "./SalesHistory";
import { CashCategorySettings, Sellers } from "./SalesSettings";
import Upload from "./Upload";
import { useConfirm } from "./ui";
import "./admin.css";
import "./cash.css";
import "./desk.css";
import { useKeyboard } from "./useKeyboard";

export type Notify = (text: string, tone?: "ok" | "error") => void;

const sections = [
  { hash: "", label: "Resumen", icon: LayoutDashboard },
  { hash: "#ventas", label: "Ventas", icon: ReceiptText },
  { hash: "#productos", label: "Productos", icon: Package },
  { hash: "#vendedores", label: "Vendedores", icon: UsersRound },
  { hash: "#mas", label: "Más", icon: Ellipsis },
];
// En el celular estas secciones se abren desde "Más"; en computador tienen su lugar en el menú.
const extraSections = [
  { hash: "#clientes", label: "Clientes", icon: Contact },
  { hash: "#promociones", label: "Promociones", icon: Megaphone },
  { hash: "#tienda", label: "Tienda", icon: Store },
];

function Login({ onEnter }: { onEnter: (password: string) => void }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const key = password.trim();
    if (/[^\x21-\x7e]/.test(key)) { setError("La clave no lleva espacios, tildes ni eñes. Revísala."); return; }
    setBusy(true);
    setError("");
    try {
      await adminRequest(key, "status");
      onEnter(key);
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  };
  return <main className="adm adm-login">
    <div className="adm-login__photo" aria-hidden="true"><span>501</span></div>
    <div className="adm-login__panel">
      <form onSubmit={(event) => void submit(event)}>
        <h1>Entra al panel</h1>
        <p>Gestiona las prendas, las fotos y la portada de la tienda.</p>
        <div className={`adm-field ${error ? "adm-field--error" : ""}`}>
          <label htmlFor="adm-password">Clave de administrador</label>
          <div className="adm-inline">
            <input id="adm-password" type={visible ? "text" : "password"} autoComplete="current-password" autoFocus required value={password} aria-invalid={Boolean(error)} aria-describedby={error ? "adm-login-error" : undefined} onChange={(event) => setPassword(event.target.value)} />
            <button type="button" className="adm-btn adm-btn--icon" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar clave" : "Mostrar clave"}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          {error && <small id="adm-login-error" role="alert">{error}</small>}
        </div>
        <button type="submit" className="adm-btn adm-btn--primary adm-btn--full" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
        <a href="/">Volver a la tienda</a>
      </form>
    </div>
  </main>;
}

export default function AdminApp() {
  useKeyboard();
  const local = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const [password, setPassword] = useState<string | null>(local ? "" : null);
  useEffect(() => {
    const title = document.title;
    document.title = "Administrador 501";
    const robots = document.head.appendChild(Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" }));
    return () => { document.title = title; robots.remove(); };
  }, []);
  return password === null ? <Login onEnter={setPassword} /> : <Panel password={password} onLogout={local ? undefined : () => setPassword(null)} />;
}

function Panel({ password, onLogout }: { password: string; onLogout?: () => void }) {
  const { hash, search } = useLocation();
  const history = hash === "#historial" || hash === "#por-cobrar";
  const activeSection = history ? "#ventas" : ["#agregar", "#categorias-caja"].includes(hash) ? "#productos"
    : extraSections.some((item) => item.hash === hash) ? "#mas" : hash;
  const current = sections.find((item) => item.hash === activeSection) ?? sections[0];
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [campaigns, setCampaigns] = useState<Campaigns | null>(null);
  const [sales, setSales] = useState<{ day: string; book: SalesBook } | null>(null);
  const book = sales?.book ?? null;
  const [openSale, setOpenSale] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<Filters>({ query: "", category: "", gap: "" });
  const [editing, setEditing] = useState<Product | null>(null);
  const [campaign, setCampaign] = useState<PromotionDraft | null>(null);
  const [pendingDrafts, setPendingDrafts] = useState(0);
  const [cashHeader, setCashHeader] = useState<HTMLDivElement | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "error"; key: number } | null>(null);
  const [ask, confirmation] = useConfirm();
  const lastLoad = useRef(0);

  const notify = useCallback<Notify>((text, tone = "ok") => setToast({ text, tone, key: Date.now() }), []);
  const reload = useCallback(async () => {
    const turn = ++lastLoad.current;
    setLoading(true);
    try {
      const { from, until } = periodRange(bogotaDay(new Date()), "dia");
      const [nextCatalog, nextCampaigns, nextBook] = await Promise.all([adminRequest<Catalog>(password, "list"), adminRequest<Campaigns>(password, "promotions"), adminRequest<SalesBook>(password, `sales&from=${from}&until=${until}`)]);
      if (turn === lastLoad.current) { setCatalog(nextCatalog); setCampaigns(nextCampaigns); setSales({ day: from, book: nextBook }); setLoadError(""); }
      return nextCatalog;
    } catch (cause) {
      if (turn === lastLoad.current) setLoadError(errorText(cause));
      return null;
    } finally {
      if (turn === lastLoad.current) setLoading(false);
    }
  }, [password]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [hash]);
  useEffect(() => {
    if (toast?.tone !== "ok") return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const unsaved = pendingDrafts > 0 || openSale || Boolean(editing) || Boolean(campaign);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const logout = async () => {
    if ((pendingDrafts || openSale) && !await ask({ title: "¿Salir sin terminar?", text: openSale ? "Se perderá la venta que estás registrando." : "Se perderán los productos que estás preparando en Agregar.", action: "Salir", danger: true })) return;
    onLogout?.();
  };
  const newCampaign = (product?: Product, placement: Promotion["placement"] = "banner") => setCampaign({ title: "", label: "Selección 501", description: "", productReference: product?.reference || "", placement, active: true });
  const saveSalesSettings = async (action: string, data: object) => {
    const settings = await adminRequest<SalesSettings>(password, action, data);
    setSales((current) => current && { ...current, book: { ...current.book, ...settings } });
    void reload();
  };
  const saveSeller = (seller: Seller, update: boolean) => saveSalesSettings("seller-save", { ...seller, update });

  const products = catalog?.products ?? [];
  const promotions = campaigns?.promotions ?? [];
  const ready = catalog && campaigns && book;
  const cashRoute = current.hash === "#ventas";
  const showCashHeader = Boolean(ready && hash === "#ventas");
  return <div className={`adm adm-shell ${cashRoute ? "adm-shell--cash" : ""}`}>
    <header className="adm-rail">
      <Link to="/admin" className="adm-rail__brand" aria-label="501, ir al resumen">501{cashRoute && <span className="adm-rail__cash-label" aria-hidden="true">Caja</span>}</Link>
      {showCashHeader && <div className="adm-rail__cash-seller" ref={setCashHeader} />}
      <nav aria-label="Secciones del administrador">{[...sections, ...extraSections].map((item) => <Link key={item.label} to={`/admin${item.hash}`} className={item.hash === "#mas" ? "adm-nav-phone" : extraSections.includes(item) ? "adm-nav-desk" : undefined} aria-current={item === current || item.hash === hash ? "page" : undefined}>
        <item.icon size={20} /><span>{item.label}</span>{item.hash === "#productos" && pendingDrafts > 0 && <b aria-label={`${pendingDrafts} sin publicar`}>{pendingDrafts}</b>}
      </Link>)}</nav>
      <div className={`adm-rail__foot ${showCashHeader ? "adm-rail__foot--cash" : ""}`}>
        <a href="/" target="_blank" rel="noreferrer" aria-label="Ver tienda en otra pestaña"><ExternalLink size={18} /><span>Ver tienda</span></a>
        <button type="button" onClick={() => void reload()} disabled={loading} aria-label="Actualizar datos"><RefreshCw size={18} className={loading ? "adm-spin" : ""} /><span>Actualizar</span></button>
        {onLogout && <button type="button" onClick={() => void logout()} aria-label="Cerrar sesión"><LogOut size={18} /><span>Cerrar sesión</span></button>}
      </div>
    </header>
    <main className="adm-main">
      {loadError && <div className="adm-alert" role="alert"><p>{loadError}</p><button type="button" className="adm-btn" onClick={() => void reload()} disabled={loading}>Reintentar</button></div>}
      {!ready && !loadError && <p className="adm-loading" role="status">Cargando la tienda…</p>}
      {ready && current.hash === "" && <SalesHistory key="summary" password={password} ask={ask} notify={notify} reload={reload} dailyBook={sales} summary />}
      {ready && hash === "#tienda" && <Overview products={products} promotions={promotions} onEdit={setEditing} onFilter={setFilters} />}
      {ready && current.hash === "#ventas" && <>
        <div className="adm-head adm-head--tabs adm-cash-nav"><h1>{history ? "Historial de ventas" : "Caja 501"}</h1>
        <nav className="adm-cash-nav__tabs" aria-label="Ventas"><Link className="adm-btn adm-btn--filled" to="/admin#ventas" aria-current={history ? undefined : "page"}>Venta</Link><Link className="adm-btn adm-btn--filled" to="/admin#historial" aria-current={history ? "page" : undefined}>Historial</Link></nav></div>
        {history && <SalesHistory key={`${hash}${search}`} password={password} ask={ask} notify={notify} reload={reload} dailyBook={sales} initialFilter={hash === "#por-cobrar" ? "cobrar" : "todas"} initialSeller={new URLSearchParams(search).get("vendedor") ?? ""} />}
      </>}
      {/* También sigue montada: la venta en curso no se pierde al consultar otra sección. */}
      {ready && <div hidden={!showCashHeader}><SaleForm password={password} products={products} book={book} ask={ask} reload={reload} onPending={setOpenSale} saveSeller={saveSeller} header={cashHeader} active={showCashHeader} /></div>}
      {ready && hash === "#productos" && <Products products={products} filters={filters} onFilters={setFilters} onEdit={setEditing} />}
      {ready && hash === "#categorias-caja" && <CashCategorySettings book={book} password={password} save={(id: string, category: SaleCategory) => saveSalesSettings("sale-category-save", { id, ...category })} />}
      {ready && hash === "#vendedores" && <Sellers sellers={book.sellers ?? []} save={saveSeller} />}
      {ready && hash === "#clientes" && <Clients password={password} ask={ask} notify={notify} reload={reload} />}
      {ready && hash === "#mas" && <section className="adm-cash"><h1>Más</h1><div className="adm-cash__people">
        <Link className="adm-cash__row" to="/admin#clientes"><strong>Clientes</strong><ArrowRight size={18} aria-hidden="true" /></Link>
        <Link className="adm-cash__row" to="/admin#promociones"><strong>Promociones</strong><ArrowRight size={18} aria-hidden="true" /></Link>
        <Link className="adm-cash__row" to="/admin#tienda"><strong>Estado de la tienda</strong><ArrowRight size={18} aria-hidden="true" /></Link>
      </div></section>}
      {ready && hash === "#promociones" && <Promotions password={password} products={products} campaigns={campaigns} ask={ask} notify={notify} reload={reload} onEdit={setCampaign} onNew={(placement) => newCampaign(undefined, placement)} />}
      {/* Sigue montada para conservar el lote al cambiar de sección. */}
      <div hidden={!ready || hash !== "#agregar"}><Upload password={password} products={products} ask={ask} notify={notify} reload={reload} onPending={setPendingDrafts} /></div>
    </main>
    {editing && catalog && <ProductEditor key={editing.reference} password={password} product={editing} catalog={catalog} ask={ask} notify={notify} reload={reload} onClose={() => setEditing(null)} onPromote={(product) => { setEditing(null); newCampaign(product); }} />}
    {campaign && campaigns && <PromotionEditor password={password} initial={campaign} products={products} version={campaigns.version} ask={ask} notify={notify} reload={reload} onClose={() => setCampaign(null)} />}
    {confirmation}
    <div className="adm-toasts" role="status">{toast && <div key={toast.key} className={`adm-toast adm-toast--${toast.tone}`}><p>{toast.text}</p><button type="button" onClick={() => setToast(null)} aria-label="Cerrar aviso"><X size={18} /></button></div>}</div>
  </div>;
}
