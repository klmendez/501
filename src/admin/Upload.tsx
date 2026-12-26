import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, Star, Trash2, UploadCloud } from "lucide-react";
import type { Product } from "../data";
import { acceptedPhotos, AdminError, adminRequest, errorText, optimizedImage, splitPhotos, uploadPhoto, type Catalog } from "./api";
import type { Notify } from "./AdminApp";
import { count, formErrors, formPayload, type ProductForm } from "./fields";
import { readPhoto, type UploadPhoto } from "./photoGroups";
import { ProductFields, type Ask } from "./ui";

type Draft = { id: string; photoIds: string[]; form: ProductForm };
type Batch = { photos: UploadPhoto[]; drafts: Draft[] };
const BATCH = 50;
const NEW_GROUP = "nuevo";

function draftFromPhotos(photos: UploadPhoto[]): Draft {
  const label = photos[0].key;
  return {
    id: crypto.randomUUID(),
    photoIds: photos.map((photo) => photo.id),
    form: { name: label.charAt(0).toUpperCase() + label.slice(1), reference: "", brand: "501", category: "Jeans", gender: "Mujer", minimum: "1", sizes: [], colors: [], description: "", badge: "" },
  };
}

export default function Upload({ password, products, ask, notify, reload, onPending }: { password: string; products: Product[]; ask: Ask; notify: Notify; reload: () => Promise<Catalog | null>; onPending: (count: number) => void }) {
  const [batch, setBatch] = useState<Batch>({ photos: [], drafts: [] });
  const [progress, setProgress] = useState("");
  const [problem, setProblem] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [dragging, setDragging] = useState(false);
  const uploadedIds = useRef(new Map<string, string>());
  const photosRef = useRef<UploadPhoto[]>([]);
  const { photos, drafts } = batch;
  const busy = Boolean(progress);

  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.preview)), []);
  useEffect(() => { onPending(drafts.length); }, [drafts.length, onPending]);

  const photoById = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const published = useMemo(() => new Map(products.map((product) => [product.reference, product])), [products]);
  const brands = useMemo(() => [...new Set(products.map((product) => product.brand))].sort(), [products]);
  const references = drafts.map((draft) => draft.form.reference.trim());
  const checked = drafts.map((draft, index) => {
    const errors = formErrors(draft.form);
    if (!errors.reference && references.indexOf(references[index]) !== references.lastIndexOf(references[index])) errors.reference = "Otro producto de este lote usa la misma referencia.";
    const tooMany = draft.photoIds.length > 20;
    return { draft, errors, tooMany, ready: !Object.keys(errors).length && !tooMany, replaces: published.get(references[index]) };
  });
  const ready = checked.filter((item) => item.ready);

  const setDrafts = (change: (drafts: Draft[]) => Draft[]) => setBatch((current) => ({ ...current, drafts: change(current.drafts) }));
  const updateForm = (id: string, changes: Partial<ProductForm>) => setDrafts((current) => current.map((draft) => draft.id === id ? { ...draft, form: { ...draft.form, ...changes } } : draft));
  const without = (current: Draft[], photoId: string) => current.map((draft) => ({ ...draft, photoIds: draft.photoIds.filter((id) => id !== photoId) }));

  const addFiles = async (files: FileList | null) => {
    if (busy || !files?.length) return;
    const { valid, rejected } = splitPhotos(files);
    const created: UploadPhoto[] = [];
    setProblem("");
    for (const [index, file] of valid.entries()) {
      setProgress(`Analizando foto ${index + 1} de ${valid.length}…`);
      try {
        created.push(await readPhoto(file));
      } catch {
        rejected.push(file.name);
      }
    }
    // Parte del estado actual: se pudo escribir en las fichas durante el análisis.
    setBatch((current) => {
      const nextDrafts = current.drafts.map((draft) => ({ ...draft, photoIds: [...draft.photoIds] }));
      const keys = new Map([...current.photos, ...created].map((photo) => [photo.id, photo.key]));
      for (const photo of created) {
        const match = photo.key && nextDrafts.find((draft) => draft.photoIds.some((id) => keys.get(id) === photo.key));
        if (match) match.photoIds.push(photo.id);
        else nextDrafts.push(draftFromPhotos([photo]));
      }
      return { photos: [...current.photos, ...created], drafts: nextDrafts };
    });
    if (rejected.length) setProblem(`No se agregaron: ${rejected.join(", ")}. Usa JPG, PNG o WebP de hasta 15 MB que no estén dañados.`);
    setProgress("");
  };

  const movePhoto = (photoId: string, destination: string) => setBatch((current) => {
    const photo = current.photos.find((item) => item.id === photoId);
    if (!photo) return current;
    const moved = without(current.drafts, photoId).map((draft) => draft.id === destination ? { ...draft, photoIds: [...draft.photoIds, photoId] } : draft);
    if (destination === NEW_GROUP) moved.push(draftFromPhotos([photo]));
    return { ...current, drafts: moved.filter((draft) => draft.photoIds.length) };
  });
  const merge = (source: string, target: string) => setDrafts((current) => {
    const moved = current.find((draft) => draft.id === source)?.photoIds ?? [];
    return current.filter((draft) => draft.id !== source).map((draft) => draft.id === target ? { ...draft, photoIds: [...draft.photoIds, ...moved] } : draft);
  });
  const dropPhotos = (ids: Set<string>) => setBatch((current) => {
    current.photos.forEach((photo) => { if (ids.has(photo.id)) URL.revokeObjectURL(photo.preview); });
    return {
      photos: current.photos.filter((photo) => !ids.has(photo.id)),
      drafts: current.drafts.map((draft) => ({ ...draft, photoIds: draft.photoIds.filter((id) => !ids.has(id)) })).filter((draft) => draft.photoIds.length),
    };
  });
  const discard = async (draft: Draft, number: number) => {
    if (await ask({ title: `¿Quitar el producto ${number}?`, text: `Se quita del lote con ${count(draft.photoIds.length, "su foto", "sus fotos")}. No afecta la tienda.`, action: "Quitar", danger: true })) dropPhotos(new Set(draft.photoIds));
  };

  const uploadAll = async (ids: string[]) => {
    const queue = ids.filter((id) => !uploadedIds.current.has(id));
    const total = queue.length;
    let done = 0;
    let failure: unknown = null;
    if (total) setProgress(`Subiendo fotos: 0 de ${total}…`);
    await Promise.all(Array.from({ length: Math.min(3, total) }, async () => {
      while (queue.length && !failure) {
        const id = queue.shift()!;
        try {
          uploadedIds.current.set(id, (await uploadPhoto(password, photoById.get(id)!.file)).id);
          setProgress(`Subiendo fotos: ${++done} de ${total}…`);
        } catch (cause) { failure = cause; }
      }
    }));
    if (failure) throw failure;
  };

  const publish = async () => {
    if (!ready.length) {
      setShowErrors(true);
      setProblem("Completa nombre y referencia en al menos un producto.");
      return;
    }
    const chosen = ready.map((item) => item.draft);
    let replace = ready.filter((item) => item.replaces).map((item) => item.draft.form.reference.trim());
    const confirmReplace = (list: string[]) => ask({ title: list.length === 1 ? "Ya existe esa referencia" : `Ya existen ${list.length} referencias`, text: `${list.join(", ")} ya está en la tienda. Si continúas, se reemplazan sus datos y sus fotos por los de este lote.`, action: "Reemplazar", danger: true });
    if (replace.length && !await confirmReplace(replace)) return;
    setProblem("");
    let total = 0;
    try {
      for (let start = 0; start < chosen.length; start += BATCH) {
        const group = chosen.slice(start, start + BATCH);
        for (let attempt = 0; ; attempt++) {
          await uploadAll([...new Set(group.flatMap((draft) => draft.photoIds))]);
          setProgress("Publicando…");
          try {
            total += (await adminRequest<{ count: number }>(password, "publish", {
              products: group.map((draft) => ({ ...formPayload(draft.form), imageIds: draft.photoIds.map((id) => uploadedIds.current.get(id)) })),
              replace,
            })).count;
            break;
          } catch (cause) {
            if (!(cause instanceof AdminError) || attempt >= 2) throw cause;
            if (cause.code === "missing-photos") {
              for (const [local, remote] of uploadedIds.current) if (cause.ids.includes(remote)) uploadedIds.current.delete(local);
            } else if (cause.code === "existing") {
              if (!await confirmReplace(cause.references)) throw new Error("No se publicó. Cambia las referencias repetidas.");
              replace = [...replace, ...cause.references];
            } else if (cause.code !== "version") throw cause;
          }
        }
        // Lo publicado sale del lote: publicar después no debe deshacer ediciones.
        const sent = new Set(group.flatMap((draft) => draft.photoIds));
        sent.forEach((id) => uploadedIds.current.delete(id));
        dropPhotos(sent);
      }
      setShowErrors(false);
    } catch (cause) {
      setProblem(errorText(cause));
    }
    if (total) {
      await reload();
      notify(`${count(total, "producto publicado", "productos publicados")}. Ya se ${total === 1 ? "ve" : "ven"} en la tienda.`);
    }
    setProgress("");
  };

  const exportBatch = async () => {
    if (ready.length !== drafts.length) { setShowErrors(true); setProblem("Para guardar la copia, completa primero todos los productos."); return; }
    setProgress("Preparando la copia…");
    setProblem("");
    try {
      const output = [];
      for (const draft of drafts) {
        const images = [];
        for (const id of draft.photoIds) {
          const { file } = photoById.get(id)!;
          const blob = await optimizedImage(file);
          const data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}.`));
            reader.readAsDataURL(blob);
          });
          images.push({ name: file.name, data });
        }
        output.push({ ...formPayload(draft.form), images });
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, products: output })], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `lote-501-${new Date().toLocaleDateString("sv")}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      notify("Copia del lote descargada. Aún falta publicarlo.");
    } catch (cause) {
      setProblem(errorText(cause));
    }
    setProgress("");
  };

  return <>
    <div className="adm-head"><h1>Agregar productos</h1></div>
    <label className={`adm-drop ${dragging ? "adm-drop--over" : ""} ${drafts.length ? "adm-drop--small" : ""}`}
      onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
      onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files); }}>
      <ImagePlus size={drafts.length ? 24 : 40} aria-hidden="true" />
      <strong>{drafts.length ? "Agregar más fotos" : "Arrastra las fotos aquí o tócalo para elegirlas"}</strong>
      <span>JPG, PNG o WebP de hasta 15 MB. Si se llaman igual, como “chaqueta azul 1” y “chaqueta azul 2”, quedan en la misma prenda.</span>
      <input type="file" accept={acceptedPhotos} multiple disabled={busy} onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} />
    </label>
    {!drafts.length && <ol className="adm-steps">
      <li><strong>Sube las fotos</strong><p>Puedes elegir muchas a la vez, de varias prendas.</p></li>
      <li><strong>Revisa los grupos</strong><p>Une o separa fotos hasta que cada prenda tenga las suyas.</p></li>
      <li><strong>Completa y publica</strong><p>Aparecen en la tienda en el momento.</p></li>
    </ol>}
    {!drafts.length && (progress || problem) && <p className={problem ? "adm-problem" : "adm-note"} role="status">{progress || problem}</p>}
    <fieldset className="adm-drafts" disabled={busy}>{checked.map(({ draft, errors, tooMany, ready: complete, replaces }, index) => <section key={draft.id} className="adm-draft" aria-label={`Producto ${index + 1}`}>
      <header><h2>Producto {index + 1}</h2><span className={complete ? "adm-tag adm-tag--ok" : "adm-tag"}>{complete ? "Listo para publicar" : "Faltan datos"}</span>{drafts.length > 1 && <select aria-label={`Unir el producto ${index + 1} con otro`} value="" onChange={(event) => merge(draft.id, event.target.value)}>
        <option value="" disabled>Unir con…</option>
        {drafts.map((other, number) => other.id !== draft.id && <option value={other.id} key={other.id}>Producto {number + 1}{other.form.name && `: ${other.form.name}`}</option>)}
      </select>}<button type="button" className="adm-btn adm-btn--quiet-danger" onClick={() => void discard(draft, index + 1)}><Trash2 size={16} />Quitar</button></header>
      <div className="adm-draft__body">
        <div className="adm-photos">{draft.photoIds.map((id, position) => {
          const photo = photoById.get(id);
          if (!photo) return null;
          return <figure key={id}>
            <img src={photo.preview} alt={photo.file.name} title={photo.file.name} />
            {position === 0 && <figcaption>Portada</figcaption>}
            <div>
              {position > 0 && <button type="button" title="Usar como portada" aria-label={`Usar ${photo.file.name} como portada`} onClick={() => setDrafts((current) => current.map((item) => item.id === draft.id ? { ...item, photoIds: [id, ...item.photoIds.filter((other) => other !== id)] } : item))}><Star size={16} /></button>}
              <button type="button" title="Quitar foto" aria-label={`Quitar ${photo.file.name}`} onClick={() => dropPhotos(new Set([id]))}><Trash2 size={16} /></button>
            </div>
            {(drafts.length > 1 || draft.photoIds.length > 1) && <select aria-label={`Mover ${photo.file.name}`} value="" onChange={(event) => movePhoto(id, event.target.value)}>
              <option value="" disabled>Mover a…</option>
              {drafts.map((other, number) => other.id !== draft.id && <option value={other.id} key={other.id}>Producto {number + 1}{other.form.name && `: ${other.form.name}`}</option>)}
              {draft.photoIds.length > 1 && <option value={NEW_GROUP}>Producto nuevo</option>}
            </select>}
          </figure>;
        })}{tooMany && <p className="adm-problem">Cada prenda admite hasta 20 fotos.</p>}</div>
        <ProductFields form={draft.form} errors={showErrors ? errors : errors.reference && draft.form.reference.trim() ? { reference: errors.reference } : {}} brands={brands}
          warning={replaces && `Ya existe: ${replaces.name}. Al publicar la reemplazarás.`}
          usedReferences={[...published.keys(), ...references]} onChange={(changes) => updateForm(draft.id, changes)} />
      </div>
    </section>)}</fieldset>
    {drafts.length > 0 && <div className="adm-publish">
      <div><strong>{ready.length} de {count(drafts.length, "producto listo", "productos listos")}</strong><p role="status" className={progress ? "adm-publish__busy" : problem ? "adm-problem" : ""}>{progress || problem || (ready.length < drafts.length ? "Los incompletos se quedan aquí hasta que los termines." : `${count(photos.length, "foto", "fotos")} en el lote.`)}</p></div>
      <div className="adm-actions">
        <button type="button" className="adm-btn" aria-label="Guardar copia del lote" disabled={busy} onClick={() => void exportBatch()}><Download size={18} />Guardar copia</button>
        <button type="button" className="adm-btn adm-btn--primary" disabled={busy} onClick={() => void publish()}><UploadCloud size={18} />{ready.length ? `Publicar ${ready.length}` : "Publicar"}</button>
      </div>
    </div>}
  </>;
}
