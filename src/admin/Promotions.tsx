import { useState } from "react";
import { ArrowUp, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import type { Product } from "../data";
import { FEATURED_LIMIT, visiblePromotions, type Promotion } from "../promotions";
import { adminRequest, errorText, type Campaigns, type Catalog } from "./api";
import type { Notify } from "./AdminApp";
import type { PromotionDraft } from "./PromotionEditor";
import type { Ask } from "./ui";

export default function Promotions({ password, products, campaigns, ask, notify, reload, onEdit, onNew }: {
  password: string; products: Product[]; campaigns: Campaigns; ask: Ask; notify: Notify; reload: () => Promise<Catalog | null>; onEdit: (draft: PromotionDraft) => void; onNew: (placement: Promotion["placement"]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const { promotions, version } = campaigns;
  const { banner, featured } = visiblePromotions(promotions, products);
  const shown = new Set([banner, ...featured].map((item) => item?.promotion.id));
  const waiting = promotions.filter((promotion) => !shown.has(promotion.id));

  const run = async (action: string, body: object, message: string) => {
    setBusy(true);
    try {
      await adminRequest(password, action, { version, ...body });
      notify(message);
    } catch (cause) {
      notify(errorText(cause), "error");
    }
    await reload();
    setBusy(false);
  };
  const remove = async (promotion: Promotion) => {
    if (await ask({ title: `¿Eliminar “${promotion.title}”?`, text: "La prenda sigue en la tienda; solo se borra la promoción.", action: "Eliminar", danger: true })) await run("promotion-delete", { id: promotion.id }, "Promoción eliminada.");
  };
  const place = (promotion: Promotion) => promotion.placement === "banner" ? "Banner" : "Destacado";
  const controls = (promotion: Promotion, visible: boolean) => {
    const available = products.some((product) => product.reference === promotion.productReference);
    return <div className="adm-actions">
      {!visible && promotion.active && available && <button type="button" className="adm-btn" disabled={busy} onClick={() => void run("promotion-save", { promotion, first: true }, "Listo: ahora ocupa el primer lugar.")}><ArrowUp size={16} />Mostrar primero</button>}
      {(promotion.active || available) && <button type="button" className="adm-btn" disabled={busy} onClick={() => void run("promotion-save", { promotion: { ...promotion, active: !promotion.active } }, promotion.active ? "Promoción pausada." : "Promoción activada.")}>{promotion.active ? <><Pause size={16} />Pausar</> : <><Play size={16} />Activar</>}</button>}
      <button type="button" className="adm-btn" disabled={busy} onClick={() => onEdit(promotion)}><Pencil size={16} />Editar</button>
      <button type="button" className="adm-btn adm-btn--icon adm-btn--quiet-danger" disabled={busy} onClick={() => void remove(promotion)} aria-label={`Eliminar ${promotion.title}`}><Trash2 size={16} /></button>
    </div>;
  };
  return <div className="adm-cash adm-promos">
    <div className="adm-head"><h1>Promociones</h1><button type="button" className="adm-btn adm-btn--primary" disabled={!products.length} onClick={() => onNew("banner")}><Plus size={18} />Nueva promoción</button></div>
    <section>
      <h2>Banner de portada</h2>
      {banner ? <ul className="adm-waiting"><li><img src={banner.product.image} alt="" /><div><h3>{banner.promotion.title}</h3><p>{[banner.promotion.label, banner.promotion.description || banner.product.name].filter(Boolean).join(" · ")}</p></div>{controls(banner.promotion, true)}</li></ul>
        : <button type="button" className="adm-btn" disabled={!products.length} onClick={() => onNew("banner")}><Plus size={16} />Crear banner</button>}
    </section>
    <section>
      <h2>Destacados</h2>
      <ul className="adm-waiting">
        {featured.map(({ promotion, product }) => <li key={promotion.id}><img src={product.image} alt="" /><div><h3>{promotion.title}</h3><p>{[promotion.label, promotion.description || product.name].filter(Boolean).join(" · ")}</p></div>{controls(promotion, true)}</li>)}
      </ul>
      {featured.length < FEATURED_LIMIT && <button type="button" className="adm-btn" disabled={!products.length} onClick={() => onNew("destacado")}><Plus size={16} />Destacar prenda</button>}
    </section>
    {waiting.length > 0 && <section>
      <h2>No se ven en la tienda</h2>
      <ul className="adm-waiting">{waiting.map((promotion) => {
        const product = products.find((item) => item.reference === promotion.productReference);
        const reason = !product ? "Su prenda ya no está en la tienda. Edítala para elegir otra." : !promotion.active ? "Pausada" : promotion.placement === "banner" ? "En espera: ya hay otro banner" : `En espera: ya hay ${FEATURED_LIMIT} destacados`;
        return <li key={promotion.id}>{product ? <img src={product.image} alt="" /> : <span className="adm-waiting__none" aria-hidden="true" />}<div><h3>{promotion.title}</h3><p>{place(promotion)} · {reason}</p></div>{controls(promotion, false)}</li>;
      })}</ul>
    </section>}
  </div>;
}
