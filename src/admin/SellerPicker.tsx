import { useId, useRef, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { errorText } from "./api";
import type { Seller } from "./sales";
import { Modal } from "./ui";

export default function SellerPicker({ sellers, selected, open, disabled, onToggle, onSelect, saveSeller }: {
  sellers: Seller[]; selected?: Seller; open: boolean; disabled: boolean; onToggle: () => void; onSelect: (id: string) => void;
  saveSeller: (seller: Seller, update: boolean) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const attempt = useRef<{ id: string; name: string } | null>(null);
  const save = async () => {
    const trimmed = name.trim();
    if (busy || !trimmed) return;
    if (attempt.current?.name !== trimmed) attempt.current = { id: crypto.randomUUID(), name: trimmed };
    const seller = { ...attempt.current, active: true };
    setBusy(true);
    setError("");
    try {
      await saveSeller(seller, false);
      onSelect(seller.id);
      setName("");
      setAdding(false);
      attempt.current = null;
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };
  return <div className="adm-cash__section adm-cash-seller">
    <button type="button" className="adm-cash__row adm-cash-seller__trigger" aria-label={selected ? `Vendedor: ${selected.name}` : "¿Quién vende?"} disabled={disabled} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={onToggle}>
      <span className="adm-cash-seller__initial" aria-hidden="true">{selected?.name.charAt(0).toUpperCase() || "?"}</span>
      <strong>{selected?.name || "Vendedor"}</strong><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && <Modal label="Elegir vendedor" className="adm-cash-seller__sheet" busy={busy} onClose={onToggle}>
      <header className="adm-cash-seller__sheet-head">
        <h2>¿Quién vende?</h2>
        <button className="adm-cash-icon" type="button" aria-label="Cerrar vendedores" disabled={busy} onClick={onToggle}><X size={21} /></button>
      </header>
      <fieldset id={id} className="adm-cash__fields adm-cash-seller__options" disabled={busy || disabled}>
        <div className="adm-cash__options" role="group" aria-label="Vendedores activos">
          {sellers.map((seller) => <button key={seller.id} type="button" className="adm-btn adm-btn--filled" aria-pressed={selected?.id === seller.id} onClick={() => onSelect(seller.id)}>{seller.name}</button>)}
          <button type="button" className="adm-btn adm-btn--filled" aria-label="Nuevo vendedor" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={17} />Nuevo</button>
        </div>
        {adding && <div className="adm-inline adm-field">
          <input aria-label="Nombre del vendedor" placeholder="Nombre del vendedor" value={name} maxLength={80} disabled={busy} onChange={(event) => { setName(event.target.value); setError(""); }} onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); void save(); }
          }} />
          <button className="adm-btn adm-btn--primary" type="button" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>}
        {error && <p className="adm-problem" role="alert">{error}</p>}
      </fieldset>
    </Modal>}
  </div>;
}
