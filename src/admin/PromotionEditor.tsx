import { useState } from "react";
import { X } from "lucide-react";
import type { Product } from "../data";
import type { Promotion } from "../promotions";
import { adminRequest, errorText, type Catalog } from "./api";
import type { Notify } from "./AdminApp";
import { Modal, type Ask } from "./ui";

export type PromotionDraft = Omit<Promotion, "id"> & { id?: string };

export default function PromotionEditor({ password, initial, products, version, ask, notify, reload, onClose }: {
  password: string; initial: PromotionDraft; products: Product[]; version: string | null; ask: Ask; notify: Notify; reload: () => Promise<Catalog | null>; onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const product = products.find((item) => item.reference === draft.productReference);
  const update = (changes: Partial<PromotionDraft>) => setDraft((current) => ({ ...current, ...changes }));
  const close = async () => {
    if (JSON.stringify(draft) !== JSON.stringify(initial) && !await ask({ title: "¿Descartar la promoción?", text: "Los cambios no se han guardado.", action: "Descartar", danger: true })) return;
    onClose();
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!product && draft.active) { setError("Elige una prenda de la tienda."); return; }
    if (!draft.title.trim()) { setError("Escribe un título."); return; }
    setBusy(true);
    setError("");
    try {
      await adminRequest(password, "promotion-save", { version, promotion: draft });
      await reload();
      onClose();
      notify(draft.active ? "Promoción guardada." : "Promoción guardada y pausada.");
    } catch (cause) {
      await reload();
      setError(errorText(cause));
      setBusy(false);
    }
  };
  return <Modal label={initial.id ? "Editar promoción" : "Nueva promoción"} className="adm-dialog--wide" busy={busy} onClose={() => void close()}>
    <form onSubmit={(event) => void save(event)} noValidate>
      <header className="adm-dialog__head"><h2>{initial.id ? "Editar promoción" : "Nueva promoción"}</h2><button type="button" className="adm-btn adm-btn--icon" onClick={() => void close()} disabled={busy} aria-label="Cerrar"><X size={20} /></button></header>
      <fieldset className="adm-dialog__body adm-promo" disabled={busy}>
        <div className="adm-fields">
          <div className="adm-field adm-field--wide"><label htmlFor="promo-product">Prenda</label><select id="promo-product" value={product ? draft.productReference : ""} onChange={(event) => update({ productReference: event.target.value })}>
            <option value="" disabled>Elige una prenda</option>{products.map((item) => <option key={item.reference} value={item.reference}>{item.name} · {item.reference}</option>)}
          </select></div>
          <div className="adm-field adm-field--wide"><label htmlFor="promo-place">Lugar en la portada</label><select id="promo-place" value={draft.placement} onChange={(event) => update({ placement: event.target.value as Promotion["placement"] })}><option value="banner">Banner grande</option><option value="destacado">Prenda destacada</option></select></div>
          <div className="adm-field adm-field--wide"><label htmlFor="promo-title">Título</label><input id="promo-title" maxLength={80} value={draft.title} placeholder="Ej. Denim que destaca" onChange={(event) => update({ title: event.target.value })} /></div>
          <div className="adm-field adm-field--wide"><label htmlFor="promo-label">Etiqueta breve</label><input id="promo-label" maxLength={40} value={draft.label} onChange={(event) => update({ label: event.target.value })} /></div>
          <div className="adm-field adm-field--wide"><label htmlFor="promo-text">Texto de apoyo</label><textarea id="promo-text" maxLength={220} rows={3} value={draft.description} placeholder="Si lo dejas vacío, se usa el nombre de la prenda" onChange={(event) => update({ description: event.target.value })} /></div>
          <label className="adm-check"><input type="checkbox" checked={draft.active} onChange={(event) => update({ active: event.target.checked })} />Promoción activa</label>
        </div>
        <div className={`adm-preview adm-preview--${draft.placement}`} aria-label="Vista previa">
          {product ? <img src={product.image} alt="" /> : <span className="adm-preview__empty">Elige una prenda para ver su foto</span>}
          <div><h3>{draft.title || "Título de la promoción"}</h3><p>{[draft.label, draft.description || product?.name].filter(Boolean).join(" · ")}</p></div>
        </div>
      </fieldset>
      <footer className="adm-dialog__foot"><p role="alert">{error}</p><div className="adm-actions"><button type="button" className="adm-btn" onClick={() => void close()} disabled={busy}>Cancelar</button><button type="submit" className="adm-btn adm-btn--primary" disabled={busy}>{busy ? "Guardando…" : "Guardar promoción"}</button></div></footer>
    </form>
  </Modal>;
}
