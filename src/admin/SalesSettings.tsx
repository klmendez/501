import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { acceptedPhotos, errorText, uploadPhoto } from "./api";
import { cashCategories, type CashCategory } from "./cashCategories";
import { cop, type SaleCategory, type SalesBook, type Seller } from "./sales";
import { MoneyInput } from "./ui";

export function Sellers({ sellers, save }: { sellers: Seller[]; save: (seller: Seller, update: boolean) => Promise<void> }) {
  const [edit, setEdit] = useState<(Seller & { update: boolean }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!edit || busy || !edit.name.trim()) return;
    setBusy(true);
    setProblem("");
    try { await save({ id: edit.id, name: edit.name, active: edit.active }, edit.update); setEdit(null); }
    catch (cause) { setProblem(errorText(cause)); }
    finally { setBusy(false); }
  };
  return <div className="adm-cash">
    <div className="adm-head">
      <h1>Vendedores</h1>
      <button className="adm-btn adm-btn--filled" type="button" aria-label="Nuevo vendedor" disabled={busy} onClick={() => { setProblem(""); setEdit({ id: crypto.randomUUID(), name: "", active: true, update: false }); }}><Plus size={18} />Nuevo</button>
    </div>
    {!sellers.length && !edit && <p className="adm-note">Agrega un vendedor para elegirlo al registrar una venta.</p>}
    {edit && !edit.update && <form className="adm-cash__edit" onSubmit={(event) => void submit(event)}>
      <div className="adm-field"><label htmlFor="new-seller">Nombre</label><input id="new-seller" maxLength={80} required value={edit.name} disabled={busy} onChange={(event) => setEdit({ ...edit, name: event.target.value })} /></div>
      {problem && <p className="adm-problem" role="alert">{problem}</p>}
      <div className="adm-actions"><button className="adm-btn adm-btn--primary" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button><button className="adm-btn" type="button" disabled={busy} onClick={() => setEdit(null)}>Cancelar</button></div>
    </form>}
    <ul className="adm-cash__people adm-desk-cards">{sellers.map((seller) => <li key={seller.id}>
      <div className="adm-cash__row">
        <span><strong>{seller.name}</strong><small>{seller.active ? "Activo" : "Inactivo"}</small></span>
        <button type="button" className="adm-btn adm-btn--filled" disabled={busy} onClick={() => { setProblem(""); setEdit(edit?.id === seller.id ? null : { ...seller, update: true }); }}>Editar<span className="adm-hidden"> {seller.name}</span></button>
        <Link className="adm-btn adm-btn--filled" to={`/admin?vendedor=${encodeURIComponent(seller.id)}#historial`}>Historial <ArrowRight size={16} aria-hidden="true" /><span className="adm-hidden"> de {seller.name}</span></Link>
      </div>
      {edit?.id === seller.id && <form className="adm-cash__edit" onSubmit={(event) => void submit(event)}>
        <div className="adm-field"><label htmlFor="edit-seller">Nombre</label><input id="edit-seller" required maxLength={80} value={edit.name} disabled={busy} onChange={(event) => setEdit({ ...edit, name: event.target.value })} /></div>
        <label className="adm-check"><input type="checkbox" checked={edit.active} disabled={busy} onChange={(event) => setEdit({ ...edit, active: event.target.checked })} />Disponible en caja</label>
        {problem && <p className="adm-problem" role="alert">{problem}</p>}
        <div className="adm-actions"><button className="adm-btn adm-btn--primary" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button><button className="adm-btn" type="button" disabled={busy} onClick={() => setEdit(null)}>Cancelar</button></div>
      </form>}
    </li>)}</ul>
  </div>;
}

export function CashCategorySettings({ book, password, save }: { book: SalesBook; password: string; save: (id: string, category: SaleCategory) => Promise<void> }) {
  const [edit, setEdit] = useState<CashCategory | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const uploaded = useRef<{ file: File; url: string } | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!edit || busy) return;
    setBusy(true);
    setError("");
    try {
      if (photo && uploaded.current?.file !== photo) {
        if (photo.size > 15 * 1024 * 1024) throw new Error("La foto debe pesar menos de 15 MB.");
        uploaded.current = { file: photo, url: (await uploadPhoto(password, photo)).url };
      }
      await save(edit.id, { name: edit.name, price: edit.price, image: photo && uploaded.current ? uploaded.current.url : edit.image });
      setEdit(null);
      setPhoto(null);
      uploaded.current = null;
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };
  return <section className="adm-cash adm-cash__settings">
    <div className="adm-head"><h1>Categorías de caja</h1><Link className="adm-btn" to="/admin#productos">Productos</Link></div>
    <ul className="adm-cash__people adm-desk-cards">{cashCategories(book).map((category) => <li key={category.id}>
      <div className="adm-cash__row">
        {category.image && <img className="adm-cash__thumb" src={category.image} alt="" />}
        <span><strong>{category.name}</strong><small>{category.price ? `Precio sugerido ${cop(category.price)}` : category.suggested ? `Último precio ${cop(category.suggested)}` : "Precio por confirmar"}</small></span>
        <button type="button" className="adm-btn adm-btn--filled" disabled={busy} onClick={() => { setEdit(edit?.id === category.id ? null : category); setPhoto(null); setError(""); }}>Editar<span className="adm-hidden"> {category.name}</span></button>
      </div>
      {edit?.id === category.id && <form className="adm-cash__edit" onSubmit={(event) => void submit(event)}>
        <fieldset className="adm-cash__fields" disabled={busy}>
          <div className="adm-field"><label htmlFor="cash-category-name">Nombre</label><input id="cash-category-name" required maxLength={60} value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} /></div>
          <MoneyInput label="Precio sugerido (opcional)" value={edit.price} onChange={(price) => setEdit({ ...edit, price })} />
          <div className="adm-field"><label htmlFor="cash-category-photo">Subir foto</label><input key={edit.id} id="cash-category-photo" type="file" accept={acceptedPhotos} onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} /></div>
          {edit.image !== edit.defaultImage && <button className="adm-btn adm-btn--filled adm-cash__add" type="button" aria-label="Restaurar foto original" onClick={() => setEdit({ ...edit, image: edit.defaultImage })}>Restaurar</button>}
          {error && <p className="adm-problem" role="alert">{error}</p>}
          <div className="adm-actions"><button className="adm-btn adm-btn--primary">{busy ? "Guardando…" : "Guardar"}</button><button className="adm-btn" type="button" onClick={() => setEdit(null)}>Cancelar</button></div>
        </fieldset>
      </form>}
    </li>)}</ul>
  </section>;
}
