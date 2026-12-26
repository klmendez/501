import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, ImagePlus, Megaphone, Star, Trash2, X } from "lucide-react";
import type { Product } from "../data";
import { acceptedPhotos, AdminError, adminRequest, errorText, splitPhotos, uploadPhoto, type Catalog } from "./api";
import type { Notify } from "./AdminApp";
import { formErrors, formFromProduct, formPayload } from "./fields";
import { Modal, ProductFields, type Ask } from "./ui";

type EditPhoto = { key: string; url: string; file?: File };
type Saved = { ok: true; promotions?: number; warning?: string };

export default function ProductEditor({ password, product, catalog, ask, notify, reload, onClose, onPromote }: {
  password: string; product: Product; catalog: Catalog; ask: Ask; notify: Notify; reload: () => Promise<Catalog | null>; onClose: () => void; onPromote: (product: Product) => void;
}) {
  const [form, setForm] = useState(() => formFromProduct(product));
  const [photos, setPhotos] = useState<EditPhoto[]>(() => (product.images?.length ? product.images : [product.image]).map((url) => ({ key: url, url })));
  const [initial] = useState(() => JSON.stringify([form, photos.map((photo) => photo.key)]));
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const uploaded = useRef(new Map<string, string>());
  const base = useRef(JSON.stringify(product));
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const others = useMemo(() => catalog.products.filter((item) => item.reference !== product.reference), [catalog, product.reference]);
  const brands = useMemo(() => [...new Set(catalog.products.map((item) => item.brand))].sort(), [catalog]);
  const errors = formErrors(form);
  if (!errors.reference && others.some((item) => item.reference === form.reference.trim())) errors.reference = "Otra prenda ya usa esta referencia.";
  const dirty = JSON.stringify([form, photos.map((photo) => photo.key)]) !== initial;

  const close = async () => {
    if (dirty && !await ask({ title: "¿Descartar los cambios?", text: `Lo que cambiaste en ${product.name} no se ha guardado.`, action: "Descartar", danger: true })) return;
    onClose();
  };
  const addPhotos = (files: FileList | null) => {
    if (!files?.length) return;
    const { valid, rejected } = splitPhotos(files);
    const room = Math.max(0, 20 - photos.length);
    setError([rejected.length && `Se omitieron ${rejected.join(", ")}: usa JPG, PNG o WebP de hasta 15 MB.`, valid.length > room && "Cada prenda admite hasta 20 fotos."].filter(Boolean).join(" "));
    const added = valid.slice(0, room).map((file) => ({ key: crypto.randomUUID(), url: URL.createObjectURL(file), file }));
    previews.current.push(...added.map((photo) => photo.url));
    setPhotos((current) => [...current, ...added]);
  };
  const move = (index: number, target: number) => setPhotos((current) => {
    const next = [...current];
    next.splice(target, 0, ...next.splice(index, 1));
    return next;
  });

  // Guarda con la versión vigente. Si otra ventana cambió otra prenda, reintenta sola;
  // si cambió esta misma prenda, avisa antes de reemplazar.
  const send = async (action: "update" | "delete", body: object) => {
    let version = catalog.version;
    for (let attempt = 0; ; attempt++) {
      try {
        return await adminRequest<Saved>(password, action, { ...body, originalReference: product.reference, version });
      } catch (cause) {
        if (!(cause instanceof AdminError) || cause.code !== "version" || attempt >= 3) throw cause;
        const latest = await reload();
        if (!latest) throw cause;
        const now = latest.products.find((item) => item.reference === product.reference);
        if (!now) throw new Error("Esta prenda ya no está en la tienda: se eliminó o cambió de referencia en otra ventana.");
        if (JSON.stringify(now) !== base.current) {
          base.current = JSON.stringify(now);
          throw new Error("Esta prenda se modificó en otra ventana. Si continúas otra vez, tus datos reemplazarán esos cambios.");
        }
        version = latest.version;
      }
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (Object.keys(errors).length || !photos.length) {
      setShowErrors(true);
      setError(photos.length ? "Revisa los campos marcados." : "La prenda necesita al menos una foto.");
      return;
    }
    setError("");
    setBusy("Guardando…");
    try {
      const images: string[] = [];
      for (const photo of photos) {
        if (photo.file && !uploaded.current.has(photo.key)) {
          setBusy("Subiendo fotos…");
          uploaded.current.set(photo.key, (await uploadPhoto(password, photo.file)).url);
        }
        images.push(uploaded.current.get(photo.key) ?? photo.url);
      }
      setBusy("Guardando…");
      const result = await send("update", { product: { ...formPayload(form), images } });
      await reload();
      onClose();
      notify(result.warning || "Cambios guardados. Ya se ven en la tienda.", result.warning ? "error" : "ok");
    } catch (cause) {
      if (cause instanceof AdminError && cause.code === "missing-photos") uploaded.current.clear();
      setError(errorText(cause));
      setBusy("");
    }
  };
  const remove = async () => {
    if (!await ask({ title: `¿Eliminar ${product.name}?`, text: "Sale de la tienda y se borran las fotos que subiste desde el panel. Si tiene promociones, quedan pausadas. No se puede deshacer.", action: "Eliminar", danger: true })) return;
    setBusy("Eliminando…");
    setError("");
    try {
      const result = await send("delete", {});
      await reload();
      onClose();
      notify(result.warning || `${product.name} salió de la tienda.${result.promotions ? " Su promoción quedó pausada." : ""}`, result.warning ? "error" : "ok");
    } catch (cause) {
      setError(errorText(cause));
      setBusy("");
    }
  };

  return <Modal label={`Editar ${product.name}`} className="adm-dialog--drawer" busy={Boolean(busy)} onClose={() => void close()}>
    <form onSubmit={(event) => void save(event)} noValidate>
      <header className="adm-dialog__head"><div><h2>{product.name}</h2><p>{product.reference}</p></div><button type="button" className="adm-btn adm-btn--icon" onClick={() => void close()} disabled={Boolean(busy)} aria-label="Cerrar"><X size={20} /></button></header>
      <fieldset className="adm-dialog__body" disabled={Boolean(busy)}>
        <div className="adm-photos">
          {photos.map((photo, index) => <figure key={photo.key}>
            <img src={photo.url} alt={`Foto ${index + 1}`} />
            {index === 0 && <figcaption>Portada</figcaption>}
            <div>
              {index > 0 && <button type="button" onClick={() => move(index, 0)} aria-label={`Usar la foto ${index + 1} como portada`} title="Usar como portada"><Star size={16} /></button>}
              <button type="button" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label={`Mover la foto ${index + 1} antes`}><ArrowLeft size={16} /></button>
              <button type="button" onClick={() => move(index, index + 1)} disabled={index === photos.length - 1} aria-label={`Mover la foto ${index + 1} después`}><ArrowRight size={16} /></button>
              <button type="button" onClick={() => setPhotos((current) => current.filter((item) => item.key !== photo.key))} aria-label={`Quitar la foto ${index + 1}`} title="Quitar"><Trash2 size={16} /></button>
            </div>
          </figure>)}
          <label className="adm-photos__add"><ImagePlus size={24} /><span>Agregar fotos</span><input type="file" accept={acceptedPhotos} multiple onChange={(event) => { addPhotos(event.target.files); event.target.value = ""; }} /></label>
        </div>
        <ProductFields form={form} errors={showErrors ? errors : errors.reference && form.reference !== product.reference ? { reference: errors.reference } : {}} brands={brands} usedReferences={others.map((item) => item.reference)}
          warning={form.reference.trim() !== product.reference ? "Cambiar la referencia cambia el enlace de la prenda. Los enlaces que ya enviaste dejarán de abrirla." : undefined}
          onChange={(changes) => setForm((current) => ({ ...current, ...changes }))} />
        <div className="adm-extras">
          <a className="adm-btn" href={`/catalogo?producto=${encodeURIComponent(product.reference)}`} target="_blank" rel="noreferrer"><ExternalLink size={16} />Ver en la tienda</a>
          <button type="button" className="adm-btn" onClick={async () => { if (!dirty || await ask({ title: "¿Descartar los cambios?", text: "Para crear la promoción se cierra esta ficha sin guardar.", action: "Descartar", danger: true })) onPromote(product); }}><Megaphone size={16} />Promocionar</button>
          <button type="button" className="adm-btn adm-btn--quiet-danger" onClick={() => void remove()}><Trash2 size={16} />Eliminar prenda</button>
        </div>
      </fieldset>
      <footer className="adm-dialog__foot">
        <p role="alert">{error}</p>
        <div className="adm-actions"><button type="button" className="adm-btn" onClick={() => void close()} disabled={Boolean(busy)}>Cancelar</button><button type="submit" className="adm-btn adm-btn--primary" disabled={Boolean(busy) || !dirty}>{busy || "Guardar cambios"}</button></div>
      </footer>
    </form>
  </Modal>;
}
