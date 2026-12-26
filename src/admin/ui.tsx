import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { X } from "lucide-react";
import { categories, type Category, type Gender } from "../data";
import { swatchBackground } from "../productColors";
import { badges, suggestedColors, suggestedSizes, suggestReference, type FormErrors, type ProductForm } from "./fields";

export function Modal({ label, className = "", busy = false, onClose, children }: { label: string; className?: string; busy?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressed = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={`adm-dialog ${className}`} aria-label={label}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onMouseDown={(event) => { pressed.current = event.target === event.currentTarget; }}
    onClick={(event) => { if (pressed.current && event.target === event.currentTarget && !busy) onClose(); }}>
    {children}
  </dialog>;
}

type Question = { title: string; text: string; action: string; danger?: boolean };
export type Ask = (question: Question) => Promise<boolean>;
export function useConfirm(): [Ask, ReactNode] {
  const [pending, setPending] = useState<(Question & { resolve: (answer: boolean) => void }) | null>(null);
  const ask = useCallback<Ask>((question) => new Promise((resolve) => setPending({ ...question, resolve })), []);
  const answer = (value: boolean) => { pending?.resolve(value); setPending(null); };
  return [ask, pending && <Modal label={pending.title} className="adm-dialog--ask" onClose={() => answer(false)}>
    <h2>{pending.title}</h2>
    <p>{pending.text}</p>
    <div className="adm-actions">
      <button type="button" className="adm-btn" onClick={() => answer(false)}>Cancelar</button>
      <button type="button" className={`adm-btn ${pending.danger ? "adm-btn--danger" : "adm-btn--primary"}`} onClick={() => answer(true)}>{pending.action}</button>
    </div>
  </Modal>];
}

// Muestra $ 89.000 mientras se escribe y entrega el número entero.
export function MoneyInput({ label, hideLabel = false, value, invalid = false, big = false, inputRef, onChange }: { label: string; hideLabel?: boolean; value: number; invalid?: boolean; big?: boolean; inputRef?: Ref<HTMLInputElement>; onChange: (value: number) => void }) {
  const id = useId();
  return <div className={`adm-field ${invalid ? "adm-field--error" : ""}`}>
    <label className={hideLabel ? "adm-hidden" : ""} htmlFor={id}>{label}</label>
    <div className={`adm-money ${big ? "adm-money--big" : ""}`}><span aria-hidden="true">$</span><input id={id} ref={inputRef} inputMode="numeric" autoComplete="off" placeholder="0" aria-invalid={invalid} value={value ? value.toLocaleString("es-CO") : ""} onChange={(event) => onChange(Number(event.target.value.replace(/\D/g, "").slice(0, 9)))} /></div>
  </div>;
}

export function Choice<T extends string>({ label, hideLabel = false, value, options, onChange }: { label: string; hideLabel?: boolean; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  const name = useId();
  return <fieldset className="adm-choice"><legend className={hideLabel ? "adm-hidden" : ""}>{label}</legend><div>{options.map((option) => <label key={option.value}>
    <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} /><span>{option.label}</span>
  </label>)}</div></fieldset>;
}

function ChipsInput({ label, values, suggestions, swatches = false, placeholder, onChange }: { label: string; values: string[]; suggestions: string[]; swatches?: boolean; placeholder: string; onChange: (values: string[]) => void }) {
  const [text, setText] = useState("");
  const id = useId();
  const has = (value: string) => values.some((item) => item.toLowerCase() === value.toLowerCase());
  const add = (raw: string[]) => {
    const next = [...values];
    for (const value of raw.map((item) => item.trim().slice(0, 40))) {
      if (value && !next.some((item) => item.toLowerCase() === value.toLowerCase())) next.push(value);
    }
    if (next.length !== values.length) onChange(next.slice(0, 30));
  };
  const commit = () => { add([text]); setText(""); };
  const swatch = (value: string) => swatches && <i style={{ background: swatchBackground(value) }} aria-hidden="true" />;
  const available = suggestions.filter((value) => !has(value));
  return <div className="adm-field adm-field--wide">
    <label htmlFor={id}>{label}</label>
    <div className="adm-chips">
      {values.map((value) => <span className="adm-chip" key={value}>{swatch(value)}{value}
        <button type="button" onClick={() => onChange(values.filter((item) => item !== value))} aria-label={`Quitar ${value}`}><X size={14} /></button>
      </span>)}
      <input id={id} value={text} placeholder={values.length ? "Agregar otra" : placeholder} autoComplete="off"
        onChange={(event) => {
          const parts = event.target.value.split(",");
          setText(parts.pop()!.trimStart());
          if (parts.length) add(parts);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); commit(); }
          else if (event.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
        }}
        onBlur={commit} />
    </div>
    {available.length > 0 && <div className="adm-suggest" role="group" aria-label={`Sugerencias de ${label.toLowerCase()}`}>
      {available.map((value) => <button type="button" key={value} onClick={() => add([value])}>{swatch(value)}{value}</button>)}
    </div>}
  </div>;
}

export function ProductFields({ form, errors, warning, usedReferences, brands, onChange }: {
  form: ProductForm; errors: FormErrors; warning?: string; usedReferences: string[]; brands: string[]; onChange: (changes: Partial<ProductForm>) => void;
}) {
  const id = useId();
  const field = (key: keyof ProductForm, label: string, control: ReactNode, note?: ReactNode, wide = false) => <div className={`adm-field ${wide ? "adm-field--wide" : ""} ${errors[key] ? "adm-field--error" : ""}`}>
    <label htmlFor={`${id}-${key}`}>{label}</label>
    {control}
    {errors[key] ? <small id={`${id}-${key}-error`}>{errors[key]}</small> : note}
  </div>;
  const attributes = (key: keyof ProductForm) => ({ id: `${id}-${key}`, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined });
  return <div className="adm-fields">
    {field("name", "Nombre", <input {...attributes("name")} maxLength={120} value={form.name} placeholder="Ej. Camiseta azul con franjas" onChange={(event) => onChange({ name: event.target.value })} />, undefined, true)}
    {field("reference", "Referencia única", <div className="adm-inline">
      <input {...attributes("reference")} maxLength={60} value={form.reference} placeholder="Ej. 501-CAM-120" autoComplete="off" spellCheck={false} onChange={(event) => onChange({ reference: event.target.value })} />
      {!form.reference.trim() && <button type="button" className="adm-btn" onClick={() => onChange({ reference: suggestReference(form.category, usedReferences) })}>Sugerir</button>}
    </div>, warning && <small className="adm-warn">{warning}</small>)}
    {field("brand", "Marca", <><input {...attributes("brand")} maxLength={80} value={form.brand} list={`${id}-brands`} onChange={(event) => onChange({ brand: event.target.value })} /><datalist id={`${id}-brands`}>{brands.map((brand) => <option key={brand} value={brand} />)}</datalist></>)}
    {field("category", "Categoría", <select {...attributes("category")} value={form.category} onChange={(event) => onChange({ category: event.target.value as Category })}>{categories.map((item) => <option key={item.name}>{item.name}</option>)}</select>)}
    {field("gender", "Para", <select {...attributes("gender")} value={form.gender} onChange={(event) => onChange({ gender: event.target.value as Gender })}><option>Mujer</option><option>Hombre</option><option>Unisex</option></select>)}
    <ChipsInput label="Tallas" values={form.sizes} suggestions={suggestedSizes(form.category)} placeholder="Si la dejas vacía, la tienda dice “por confirmar”" onChange={(sizes) => onChange({ sizes })} />
    <ChipsInput label="Colores" values={form.colors} suggestions={suggestedColors} swatches placeholder="Ej. Azul marino" onChange={(colors) => onChange({ colors })} />
    {field("minimum", "Mínimo mayorista", <input {...attributes("minimum")} type="number" inputMode="numeric" min="1" max="9999" value={form.minimum} onChange={(event) => onChange({ minimum: event.target.value })} />)}
    {field("badge", "Etiqueta en la tienda", <select {...attributes("badge")} value={form.badge} onChange={(event) => onChange({ badge: event.target.value })}><option value="">Sin etiqueta</option>{badges.map((badge) => <option key={badge}>{badge}</option>)}</select>)}
    {field("description", "Descripción", <textarea {...attributes("description")} rows={3} maxLength={1000} value={form.description} onChange={(event) => onChange({ description: event.target.value })} />, undefined, true)}
  </div>;
}
